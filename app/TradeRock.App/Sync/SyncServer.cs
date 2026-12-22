using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using TradeRock.App.Server;
using TradeRock.Core.Dex;
using TradeRock.Core.GameData;
using TradeRock.Core.Storage;

namespace TradeRock.App.Sync;

/// <summary>
/// O lado online da sincronização (D47). Cada envio olha o que mudou aqui desde o último (pela página ou por outro PC),
/// junta com o que o PC mandou e devolve tudo o que ele ainda não viu.
/// </summary>
public sealed class SyncServer(IDbContextFactory<TradeRockDb> dbFactory, GameDataStore games, DexService dex, TimeProvider time)
{
    // Relógio adiantado no PC: a preferência (ou a montagem) dele ganharia para sempre.
    private static readonly TimeSpan ClockSlack = TimeSpan.FromMinutes(5);

    private readonly ConcurrentDictionary<Guid, SemaphoreSlim> _locks = new();

    public async Task<SyncSummary> SummaryAsync(Caller caller, CancellationToken ct)
    {
        await using var db = await dbFactory.CreateDbContextAsync(ct);
        var live = await new SyncData(db, games, dex).LoadAsync(ct);
        return new(ExchangeRequest.Version, caller.UserId, caller.Username, SyncCounts.Of(live.Keys, live.GetValueOrDefault(new(SyncData.Pins, ""))));
    }

    /// <returns>A resposta em JSON, ou o código do erro.</returns>
    public async Task<(string? Json, string? Error)> ExchangeAsync(string device, ExchangeRequest request, CancellationToken ct)
    {
        var gate = _locks.GetOrAdd(OwnerScope.Current, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(ct);
        try
        {
            await using var db = await dbFactory.CreateDbContextAsync(ct);
            await using var transaction = await db.Database.BeginTransactionAsync(ct);

            // A resposta se perdeu no caminho e o PC mandou de novo: devolve a mesma, sem somar outra vez.
            if (await db.SyncPushes.AsNoTracking().FirstOrDefaultAsync(p => p.PushId == request.PushId, ct) is { } repeated)
                return (repeated.ResponseJson, null);

            var state = await db.SyncStates.SingleOrDefaultAsync(ct);
            if (state is null)
                db.SyncStates.Add(state = new SyncState { OwnerId = db.Owner });
            // O PC já viu mudanças que este banco não tem (voltou de uma cópia): ele recomeça do zero.
            if (request.Cursor > state.Cursor)
                return (null, "resync");

            var now = time.GetUtcNow();
            var data = new SyncData(db, games, dex);
            var live = await data.LoadAsync(ct);
            var stored = await db.SyncItems.ToDictionaryAsync(i => new SyncKey(i.Kind, i.Key), ct);

            void Record(SyncKey key, string? json)
            {
                if (!stored.TryGetValue(key, out var item))
                    db.SyncItems.Add(stored[key] = item = new SyncItem { OwnerId = db.Owner, Kind = key.Kind, Key = key.Key });
                item.Json = json;
                item.Version = ++state.Cursor;
            }

            foreach (var key in live.Keys.Union(stored.Keys).ToList())
            {
                if (stored.GetValueOrDefault(key)?.Json != live.GetValueOrDefault(key))
                    Record(key, live.GetValueOrDefault(key));
            }

            var rejected = new List<RejectedItem>();
            var conflicts = new List<SyncKey>();
            var seen = new HashSet<SyncKey>();
            foreach (var item in request.Items.OrderBy(i => Array.IndexOf(SyncData.Kinds, i.Kind)))
            {
                var key = new SyncKey(item.Kind, item.Key);
                var error = seen.Add(key) ? await data.CheckAsync(key, item.Value, ct) : "invalid";
                if (error is not null)
                {
                    rejected.Add(new(item.Kind, item.Key, error));
                    continue;
                }
                var current = live.GetValueOrDefault(key);
                var merged = SyncMerge.Merge(item.Kind, item.Base, current, OnTime(item.Kind, item.Value, now));
                if (merged.Conflict)
                {
                    conflicts.Add(key);
                }
                else if (merged.Value != current)
                {
                    await data.WriteAsync(key, merged.Value, now, ct);
                    if (merged.Value is null)
                        live.Remove(key);
                    else
                        live[key] = merged.Value;
                    Record(key, merged.Value);
                }
            }

            var refused = rejected.Select(r => new SyncKey(r.Kind, r.Key)).ToHashSet();
            var items = stored.Values.Where(i => i.Version > request.Cursor).Select(i => new SyncKey(i.Kind, i.Key)).Union(seen).Except(refused)
                .OrderBy(k => Array.IndexOf(SyncData.Kinds, k.Kind)).Select(k => new PullItem(k.Kind, k.Key, live.GetValueOrDefault(k))).ToList();
            state.LastSyncAt = now;
            var json = SyncData.ToJson(new ExchangeResponse(ExchangeRequest.Version, state.Cursor, items, rejected, conflicts));

            var last = await db.SyncPushes.SingleOrDefaultAsync(p => p.DeviceId == device, ct);
            if (last is null)
                db.SyncPushes.Add(last = new SyncPush { OwnerId = db.Owner, DeviceId = device, ResponseJson = json });
            (last.PushId, last.ResponseJson) = (request.PushId, json);

            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            return (json, null);
        }
        finally
        {
            gate.Release();
        }
    }

    private static string? OnTime(string kind, string? json, DateTimeOffset now) =>
        kind == SyncData.Pref && SyncData.Parse<Preference>(json) is { } value && value.UpdatedAt > now + ClockSlack
            ? SyncData.ToJson(value with { UpdatedAt = now })
            : kind == SyncData.Build && SyncData.Parse<BuildDoc>(json) is { } build && build.UpdatedAt > now + ClockSlack
                ? SyncData.ToJson(build with { UpdatedAt = now })
                : json;
}

public static class SyncEndpoints
{
    public const int MaxBody = 8 * 1024 * 1024;

    /// <summary>Só na versão online, e só com o token de um app do PC (<c>OnlineAuthMiddleware</c>).</summary>
    public static void MapSync(this IEndpointRouteBuilder api)
    {
        api.MapGet("/sync/summary", async (HttpContext context, SyncServer sync, CancellationToken ct) =>
            Results.Json(await sync.SummaryAsync(Caller.Of(context), ct), SyncData.Json));

        api.MapPost("/sync/exchange", async (HttpContext context, SyncServer sync, CancellationToken ct) =>
        {
            ExchangeRequest? request;
            try
            {
                request = await context.Request.ReadFromJsonAsync<ExchangeRequest>(SyncData.Json, ct);
            }
            catch (Exception ex) when (ex is System.Text.Json.JsonException or InvalidOperationException)
            {
                return Results.BadRequest(new { error = "invalid_request" });
            }
            if (request is { Protocol: not ExchangeRequest.Version })
                return Results.Conflict(new { error = request.Protocol < ExchangeRequest.Version ? "app_outdated" : "online_outdated" });
            if (request is not { Cursor: >= 0, Items.Count: <= ExchangeRequest.MaxItems } || request.PushId == Guid.Empty
                || request.Items.Any(i => i is not { Kind: not null, Key.Length: <= 200 }))
                return Results.BadRequest(new { error = "invalid_request" });
            var device = context.Request.Headers[Online.OnlineAuthMiddleware.DeviceHeader].ToString();
            var (json, error) = await sync.ExchangeAsync(device.Length > 64 ? device[..64] : device, request, ct);
            return error is null ? Results.Text(json!, "application/json") : Results.Conflict(new { error });
        }).WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(MaxBody));
    }
}
