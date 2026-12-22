using System.Threading.Channels;
using TradeRock.App.Server;
using TradeRock.Core.Storage;

namespace TradeRock.App.Sync;

/// <summary>
/// Sincroniza sozinho depois de conectado: ao abrir, pouco depois de cada mudança, de tempos em tempos e ao fechar. Sempre em
/// segundo plano: nenhuma tela espera, e sem internet o app segue igual. Desconectado, só dorme.
/// </summary>
public sealed class CloudSyncWorker(CloudSync sync, TimeProvider time) : BackgroundService
{
    private static readonly TimeSpan AfterChange = TimeSpan.FromSeconds(5);
    private static readonly TimeSpan Between = TimeSpan.FromMinutes(5);
    private static readonly TimeSpan MaxWait = TimeSpan.FromMinutes(30);
    private static readonly TimeSpan OnExit = TimeSpan.FromSeconds(4);

    private readonly Channel<bool> _touched = Channel.CreateBounded<bool>(new BoundedChannelOptions(1) { FullMode = BoundedChannelFullMode.DropWrite });
    private volatile bool _dirty;

    /// <summary>Algo que se sincroniza mudou neste PC.</summary>
    public void Touch()
    {
        if (!sync.IsOn)
            return;
        _dirty = true;
        _touched.Writer.TryWrite(true);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var scope = OwnerScope.Use(OwnerScope.LocalOwner);
        try
        {
            await Task.Delay(AfterChange, time, stoppingToken);
            var failures = 0;
            while (!stoppingToken.IsCancellationRequested)
            {
                if (sync.IsOn)
                {
                    _dirty = false;
                    failures = await sync.SyncAsync(stoppingToken) ? 0 : failures + 1;
                    if (failures > 0)
                        _dirty = true;
                }
                if (failures > 0)
                {
                    // Sem internet: tenta cada vez mais devagar, sem um pedido a cada clique.
                    var wait = TimeSpan.FromSeconds(Math.Min(MaxWait.TotalSeconds, 30 * Math.Pow(2, Math.Min(failures, 8))));
                    await Task.Delay(wait, time, stoppingToken);
                    continue;
                }
                using var timer = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
                timer.CancelAfter(Between);
                try
                {
                    await _touched.Reader.ReadAsync(timer.Token);
                    // Junta os cliques seguidos num envio só.
                    await Task.Delay(AfterChange, time, stoppingToken);
                    _touched.Reader.TryRead(out _);
                }
                catch (OperationCanceledException) when (!stoppingToken.IsCancellationRequested)
                {
                    // passou o intervalo: vê se há novidade do outro lado
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            // fechando
        }
    }

    public override async Task StopAsync(CancellationToken cancellationToken)
    {
        await base.StopAsync(cancellationToken);
        if (!_dirty || !sync.IsOn)
            return;
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        limit.CancelAfter(OnExit);
        try
        {
            using (OwnerScope.Use(OwnerScope.LocalOwner))
                await sync.SyncAsync(limit.Token);
        }
        catch (OperationCanceledException)
        {
            // não deu tempo: vai na próxima abertura
        }
    }
}

public static class CloudEndpoints
{
    private static readonly string[] Watched = ["/api/dex/collection", "/api/dex/pins", "/api/dex/competitive", "/api/hunts", "/api/nuzlocke", "/api/settings/preferences"];

    /// <summary>Depois de uma mudança do dono do PC nos dados que se sincronizam, avisa o trabalho em segundo plano.</summary>
    public static void UseCloudSyncSignal(this WebApplication app)
    {
        var worker = app.Services.GetRequiredService<CloudSyncWorker>();
        app.Use(async (context, next) =>
        {
            await next(context);
            if (!AccessPolicy.IsSafeMethod(context.Request.Method) && context.Response.StatusCode < 400
                && Caller.Find(context)?.UserId == OwnerScope.LocalOwner && Watched.Any(p => context.Request.Path.StartsWithSegments(p)))
                worker.Touch();
        });
    }

    public sealed record ResolveDto(string? Keep, string? CopySuffix);

    public static void MapCloud(this IEndpointRouteBuilder api)
    {
        var cloud = api.MapGroup("/cloud");
        cloud.MapGet("", async (CloudSync sync, CancellationToken ct) => Results.Ok(await sync.StatusAsync(ct)));

        cloud.MapPost("/pair", (CloudSync sync, CancellationToken ct) => Run(sync, () => sync.StartPairingAsync(ct), ct));
        cloud.MapPost("/pair/check", async (CloudSync sync, CancellationToken ct) =>
        {
            try
            {
                return Results.Ok(new { status = await sync.CheckPairingAsync(ct) });
            }
            catch (CloudException ex)
            {
                return Error(ex);
            }
        });
        cloud.MapDelete("/pair", (CloudSync sync, CancellationToken ct) => Run(sync, () =>
        {
            sync.CancelPairing();
            return Task.CompletedTask;
        }, ct));
        cloud.MapPost("/preview", async (CloudSync sync, CancellationToken ct) =>
        {
            try
            {
                return Results.Ok(await sync.PreviewAsync(ct));
            }
            catch (CloudException ex)
            {
                return Error(ex);
            }
        });
        cloud.MapPost("/confirm", (CloudSync sync, CancellationToken ct) => Run(sync, () => sync.ConfirmAsync(ct), ct));
        cloud.MapPost("/sync", (CloudSync sync, CancellationToken ct) => Run(sync, () => sync.SyncAsync(ct), ct));
        cloud.MapDelete("", (CloudSync sync, CancellationToken ct) => Run(sync, () => sync.DisconnectAsync(ct), ct));
        cloud.MapPost("/conflicts/{run:guid}", (Guid run, ResolveDto body, CloudSync sync, CloudSyncWorker worker, CancellationToken ct) =>
        {
            if (body.Keep is not ("pc" or "online") || body.CopySuffix is not { Length: > 0 and <= 20 } suffix)
                return Task.FromResult(Results.BadRequest(new { error = "invalid_choice" }));
            return Run(sync, async () =>
            {
                await sync.ResolveAsync(run, body.Keep == "pc", suffix, ct);
                worker.Touch();
            }, ct);
        });
    }

    private static async Task<IResult> Run(CloudSync sync, Func<Task> action, CancellationToken ct)
    {
        try
        {
            await action();
            return Results.Ok(await sync.StatusAsync(ct));
        }
        catch (CloudException ex)
        {
            return Error(ex);
        }
    }

    private static IResult Error(CloudException ex) => Results.Json(new { error = $"cloud_{ex.Code}" }, statusCode: ex.Code switch
    {
        "conflict_not_found" => StatusCodes.Status404NotFound,
        "already_connected" or "preview_first" => StatusCodes.Status409Conflict,
        _ => StatusCodes.Status502BadGateway,
    });
}
