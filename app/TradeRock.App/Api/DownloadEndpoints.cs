using TradeRock.Core.Updates;

namespace TradeRock.App.Api;

/// <summary>
/// Só na versão online (D50). <c>GET /api/downloads</c>: os instaladores do último Release, com o endereço de cada um no GitHub.
/// Sem resposta do GitHub: 503 <c>downloads_unavailable</c>.
/// </summary>
public static class DownloadEndpoints
{
    public static void MapDownloads(this IEndpointRouteBuilder api) =>
        api.MapGet("/downloads", async (LatestRelease latest, CancellationToken ct) =>
            await latest.GetAsync(ct) is { } list
                ? Results.Ok(list)
                : Results.Json(new { error = "downloads_unavailable" }, statusCode: StatusCodes.Status503ServiceUnavailable));
}
