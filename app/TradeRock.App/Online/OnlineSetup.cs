using System.Threading.RateLimiting;
using TradeRock.App.Api;
using TradeRock.App.Server;
using TradeRock.App.Sync;
using TradeRock.Core.Updates;

namespace TradeRock.App.Online;

/// <summary>Versão online (D47): o mesmo app sem o que depende do PC, atrás do login do Amigues.</summary>
public static class OnlineSetup
{
    public const int MinSecretLength = 32;
    public const int RequestsPerMinute = 600;

    /// <summary>Falha fechada: sem o segredo do nginx, o servidor não abre.</summary>
    public static void Validate(ServerOptions options)
    {
        if (options.GateSecret is not { Length: >= MinSecretLength })
            throw new InvalidOperationException(
                $"Versão online sem segredo: defina Server__GateSecret com pelo menos {MinSecretLength} caracteres (openssl rand -hex 32).");
        if (!Uri.TryCreate(options.AmiguesUrl, UriKind.Absolute, out var amigues) || (amigues.Scheme != Uri.UriSchemeHttps && !amigues.IsLoopback))
            throw new InvalidOperationException("Server__AmiguesUrl precisa ser um endereço https.");
    }

    public static void AddOnlineMode(this IServiceCollection services)
    {
        // Página "Baixar" (D50): só o GitHub, e só quando alguém abre a página.
        services.AddSingleton(new UpdateOptions { CurrentVersion = AppVersion.Current, DownloadDir = "" });
        services.AddHttpClient(nameof(LatestRelease), http =>
        {
            UpdateService.Configure(http, AppVersion.Current);
            http.Timeout = TimeSpan.FromSeconds(15);
        });
        services.AddSingleton(sp => ActivatorUtilities.CreateInstance<LatestRelease>(sp,
            sp.GetRequiredService<IHttpClientFactory>().CreateClient(nameof(LatestRelease))));
        services.AddSingleton<SyncServer>().AddRateLimiter(Limits);
    }

    private static void Limits(Microsoft.AspNetCore.RateLimiting.RateLimiterOptions o)
    {
        o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
        o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(context =>
        {
            if (ServiceSetup.IsStaticRequest(context.Request) || Caller.Find(context) is not { } caller)
                return RateLimitPartition.GetNoLimiter("static");
            return RateLimitPartition.GetFixedWindowLimiter(caller.UserId.ToString(), _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = RequestsPerMinute,
                Window = TimeSpan.FromMinutes(1),
            });
        });
    }

    public static void MapOnline(this WebApplication app, ServerOptions options)
    {
        var routes = new OnlineRouteBuilder(app);
        var api = routes.MapGroup("/api");
        api.MapGet("/health", () => Results.Ok(new { app = "RockAssistent", version = AppVersion.Current, os = "online", window = false }));
        api.MapGet("/auth/me", (HttpContext context) =>
        {
            var caller = Caller.Of(context);
            return Results.Ok(new ServerEndpoints.MeDto(true, false, caller.UserId, caller.Username, caller.Role, null, false,
                new ServerEndpoints.OnlineDto(options.AmiguesUrl.TrimEnd('/') + "/rock-assistent/sair")));
        });
        api.MapSprites();
        api.MapDex();
        api.MapGameData();
        api.MapVgc();
        api.MapAccountSettings();
        api.MapHunts();
        api.MapNuzlocke();
        api.MapCompetitive();
        api.MapHistory();
        api.MapDownloads();
        api.MapSync();
        routes.Publish();
    }
}
