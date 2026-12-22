using TradeRock.Core.Competitive;

namespace TradeRock.App.Api;

/// <summary>
/// Aba Competitivo da Pokédex: o que a espécie pode ter em cada formato (só leitura) e as montagens salvas, por conta.
/// Erros: 400 <c>{error}</c>, 404 <c>not_in_format</c> e <c>build_not_found</c>.
/// </summary>
public static class CompetitiveEndpoints
{
    public static void MapCompetitive(this IEndpointRouteBuilder api)
    {
        var group = api.MapGroup("/dex/competitive");

        group.MapGet("/{species:int}/formats", (int species, CompetitiveService service) => Results.Ok(service.Formats(species)));

        group.MapGet("/{species:int}", async (int species, string? format, CompetitiveService service, CancellationToken ct) =>
        {
            if (!CompetitiveService.KnownFormat(format))
                return Results.BadRequest(new { error = "unknown_format" });
            return await service.GetAsync(species, format!, ct) is { } kit ? Results.Ok(kit) : Results.NotFound(new { error = "not_in_format" });
        });

        group.MapGet("/catalog", (string? format, CompetitiveService service) =>
            CompetitiveService.KnownFormat(format) ? Results.Ok(service.Catalog(format!)) : Results.BadRequest(new { error = "unknown_format" }));

        // A calculadora de dano: quem existe no formato e as montagens salvas dele, de qualquer espécie.
        group.MapGet("/species", (string? format, CompetitiveService service) =>
            CompetitiveService.KnownFormat(format) ? Results.Ok(service.Species(format!)) : Results.BadRequest(new { error = "unknown_format" }));
        group.MapGet("/builds", async (string? format, CompetitiveBuildStore store, CancellationToken ct) =>
            CompetitiveService.KnownFormat(format) ? Results.Ok(await store.ListByFormatAsync(format!, ct)) : Results.BadRequest(new { error = "unknown_format" }));

        group.MapGet("/{species:int}/builds", (int species, CompetitiveBuildStore store, CancellationToken ct) =>
            Run(async () => Results.Ok(await store.ListAsync(species, ct))));
        group.MapPost("/{species:int}/builds", (int species, BuildInput body, CompetitiveBuildStore store, CancellationToken ct) =>
            Run(async () => Results.Ok(await store.CreateAsync(species, body, ct))));
        group.MapPut("/builds/{id:guid}", (Guid id, BuildInput body, CompetitiveBuildStore store, CancellationToken ct) =>
            Run(async () => Results.Ok(await store.UpdateAsync(id, body, ct))));
        group.MapDelete("/builds/{id:guid}", (Guid id, CompetitiveBuildStore store, CancellationToken ct) =>
            Run(async () =>
            {
                await store.DeleteAsync(id, ct);
                return Results.NoContent();
            }));
    }

    private static async Task<IResult> Run(Func<Task<IResult>> action)
    {
        try
        {
            return await action();
        }
        catch (BuildException ex)
        {
            var body = new { error = ex.Code };
            return ex.Code == "build_not_found" ? Results.NotFound(body) : Results.BadRequest(body);
        }
    }
}
