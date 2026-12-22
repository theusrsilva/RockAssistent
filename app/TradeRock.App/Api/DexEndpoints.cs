using TradeRock.App.Server;
using TradeRock.Core.Dex;
using TradeRock.Core.GameData;
using TradeRock.Core.Games;
using TradeRock.Core.Items;
using TradeRock.Core.Storage;

namespace TradeRock.App.Api;

/// <summary>Pokédex offline (dados do PokeAPI). Só leitura: no modo servidor, valem para quem estiver logado.</summary>
public static class DexEndpoints
{
    private const string DefaultLang = "pt-BR";

    public static void MapDex(this IEndpointRouteBuilder api)
    {
        var group = api.MapGroup("/dex");

        group.MapGet("/games", () => Results.Ok(GameVersions.All));

        group.MapGet("/species", async (DexService dex, string? text, string? type, int? generation, string? game,
            int? offset, int? limit, bool? forms, bool? otherForms, bool? manyForms, bool? genderForms, CancellationToken ct) =>
        {
            if (game is not null && !KnownGame(game))
                return UnknownGame();
            return Results.Ok(await dex.ListAsync(new DexQuery(text, type, generation, game, offset ?? 0, limit ?? 100, forms ?? false, otherForms ?? false,
                manyForms ?? false, genderForms ?? false), ct));
        });

        // Coleção ("tenho"): as marcações da visão (geral ou de um jogo) e o que está no cofre agora.
        group.MapGet("/collection", async (string? scope, DexCollectionStore store, CancellationToken ct) =>
            DexCollectionStore.ValidScope(scope ?? "") ? Results.Ok(await store.GetAsync(scope ?? "", ct)) : UnknownGame());

        group.MapPut("/collection", async (CollectionMarkDto body, DexCollectionStore store, CancellationToken ct) =>
        {
            var scope = body.Scope ?? "";
            if (!DexCollectionStore.ValidScope(scope))
                return UnknownGame();
            return await store.SetAsync(scope, new DexOwned(body.SpeciesId, body.FormId, body.Shiny), body.Owned, ct)
                ? Results.NoContent()
                : Results.NotFound(new { error = "not_listed" });
        });

        // Pokémon fixados (barra no canto do PC, bolinha no celular): por conta, na ordem em que foram fixados, até 12.
        group.MapGet("/pins", async (SettingsStore settings, CancellationToken ct) =>
            Results.Ok(await settings.GetAsync(UserSettings.Key(PinsKey), new List<DexPin>(), ct)));

        group.MapPut("/pins", async (List<DexPin>? body, SettingsStore settings, CancellationToken ct) =>
        {
            if (body is null || body.Count > MaxPins)
                return Results.BadRequest(new { error = "too_many_pins" });
            var pins = body.Select(p => p with { Name = p.Name?.Trim() ?? "" }).ToList();
            if (!ValidPins(pins))
                return Results.BadRequest(new { error = "invalid_pin" });
            await settings.SetAsync(UserSettings.Key(PinsKey), pins, ct);
            return Results.Ok(pins);
        });

        // Importa marcações de uma vez (arquivo exportado de uma lista de living dex): soma às da visão.
        group.MapPost("/collection/import", async (CollectionImportDto body, DexCollectionStore store, CancellationToken ct) =>
        {
            var scope = body.Scope ?? "";
            if (!DexCollectionStore.ValidScope(scope))
                return UnknownGame();
            if (body.Marks is not { Count: > 0 and <= MaxImportMarks })
                return Results.BadRequest(new { error = "invalid_import" });
            return Results.Ok(await store.ImportAsync(scope, [.. body.Marks.Select(m => new DexOwned(m.SpeciesId, m.FormId, m.Shiny))], ct));
        });

        // form: id de uma forma da ficha (Grimer de Alola); a ficha vem com os dados dela. formIndex: a forma pela
        // posição dos nossos dados (encontros, chefes, Nuzlocke; 0 = a padrão).
        group.MapGet("/species/{id:int}", async (int id, string? game, string? lang, int? form, int? formIndex, DexService dex,
            GameDataStore data, CancellationToken ct) =>
        {
            if (game is null || !KnownGame(game))
                return UnknownGame();
            if (form is null && formIndex is > 0)
                form = dex.FormPokemonId(id, formIndex.Value);
            if (await dex.GetAsync(id, game, lang ?? DefaultLang, form, ct) is not { } detail)
                return Results.NotFound();
            // "Onde achar": os nossos encontros juntos com os do PokeAPI (BDSP, Arceus, SV e Z-A: só os nossos).
            var merged = data.MergedSpeciesEncounters(game, id, detail.Encounters, detail.EncounterForm);
            detail = detail with { Encounters = merged, ExistsInGame = detail.ExistsInGame || merged.Count > 0 };
            // Sem encontro próprio (vem de evolução ou de ovo): de qual parente dá para conseguir neste jogo.
            if (detail.Encounters.Count == 0)
                detail = detail with { RelatedSources = dex.RelatedSources(id, game, data.Encounters, ct) };
            return Results.Ok(detail);
        });

        // Cartões de chefe: tipos e status de "espécie-forma" e tipo/poder dos golpes (identificadores), no jogo.
        group.MapGet("/battle-info", async (string? game, string? mons, string? moves, DexService dex, CancellationToken ct) =>
        {
            if (game is null || !KnownGame(game))
                return UnknownGame();
            var pokemon = (mons ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .Select(m => m.Split('-')).Where(p => p.Length == 2 && int.TryParse(p[0], out _) && int.TryParse(p[1], out _))
                .Select(p => (int.Parse(p[0]), int.Parse(p[1]))).Take(60).ToList();
            var moveIds = (moves ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Take(240).ToList();
            return Results.Ok(await dex.BattleInfoAsync(game, pokemon, moveIds, ct));
        });

        group.MapGet("/species/{id:int}/availability", async (int id, DexService dex, GameDataStore data, CancellationToken ct) =>
            Results.Ok(await dex.AvailabilityAsync(id, data.Encounters, ct)));

        group.MapGet("/moves/{id:int}", async (int id, string? game, DexService dex, CancellationToken ct) =>
        {
            if (game is null || !KnownGame(game))
                return UnknownGame();
            return await dex.GetMoveAsync(id, game, ct) is { } move ? Results.Ok(move) : Results.NotFound();
        });

        // TMs/HMs/TRs do jogo (bloco :::tms dos guias).
        group.MapGet("/machines", async (string? game, DexService dex, CancellationToken ct) =>
        {
            if (game is null || !KnownGame(game))
                return UnknownGame();
            return Results.Ok(await dex.MachinesAsync(game, ct));
        });

        group.MapGet("/abilities/{id:int}", async (int id, DexService dex, CancellationToken ct) =>
            await dex.GetAbilityAsync(id, ct) is { } ability ? Results.Ok(ability) : Results.NotFound());

        group.MapGet("/items/{id:int}", async (int id, DexService dex, CancellationToken ct) =>
            await dex.GetItemAsync(id, ct) is { } item ? Results.Ok(item) : Results.NotFound());

        // Itemdex (D46): a lista do jogo (ou de todos) e a ficha, pelo identificador ("fire-stone") ou pelo id do PokeAPI.
        group.MapGet("/itemdex", async (string? game, ItemService items, CancellationToken ct) =>
            game is not null && !KnownGame(game) ? UnknownGame()
                : Results.Ok((await items.ListAsync(game, ct)).Select(i => i with { Sprite = AppEndpoints.KnownItemSprite(i.Sprite) })));

        group.MapGet("/itemdex/{key}", async (string key, string? game, ItemService items, CancellationToken ct) =>
        {
            if (game is null || !KnownGame(game))
                return UnknownGame();
            return await items.GetAsync(key, game, ct) is { } page
                ? Results.Ok(page with { Sprite = AppEndpoints.KnownItemSprite(page.Sprite) })
                : Results.NotFound();
        });

        // O caminho inverso: o que os selvagens da espécie (na forma) seguram no jogo.
        group.MapGet("/species/{id:int}/held-items", (int id, string? game, int? form, ItemService items) =>
            game is null || !KnownGame(game) ? UnknownGame()
                : Results.Ok(items.HeldBy(id, form, game).Select(i => i with { Sprite = AppEndpoints.KnownItemSprite(i.Sprite) })));

        group.MapGet("/types", async (int? generation, DexService dex, CancellationToken ct) =>
        {
            var gen = generation ?? 9;
            if (gen is < 1 or > 9)
                return Results.BadRequest(new { error = "invalid_generation" });
            return Results.Ok(await dex.GetTypeChartAsync(gen, ct));
        });
    }

    public static bool ValidPins(IReadOnlyCollection<DexPin> pins) => pins.Count <= MaxPins
        && pins.All(p => p is { Species: >= 1 and <= MaxPinSpecies, FormId: null or > 0, Name: { Length: > 0 and <= 60 } name } && name.Trim() == name
            && KnownGame(p.Game ?? ""))
        && pins.DistinctBy(p => (p.Species, p.FormId)).Count() == pins.Count;

    public const string PinsKey = "dex-pins";

    /// <summary>Quantos Pokémon cabem nos fixados (decisão do autor).</summary>
    public const int MaxPins = 12;

    private const int MaxPinSpecies = 1025;

    /// <summary>
    /// Um Pokémon fixado: espécie, forma da ficha (<see cref="SpeciesDetail.Forms"/>; nula na padrão), o jogo em que foi
    /// fixado e o nome que aparece (o da ficha, com a forma).
    /// </summary>
    public sealed record DexPin(int Species, int? FormId, string? Game, string? Name);

    private sealed record CollectionMarkDto(string? Scope, int SpeciesId, int FormId, bool Shiny, bool Owned);

    /// <summary>Limite de linhas de uma importação: bem acima da lista inteira (normal e shiny, com todas as formas).</summary>
    private const int MaxImportMarks = 20_000;

    private sealed record CollectionImportDto(string? Scope, List<CollectionImportMark>? Marks);

    private sealed record CollectionImportMark(int SpeciesId, int FormId, bool Shiny);

    private static bool KnownGame(string key) => GameVersions.All.Any(g => g.Key == key);

    private static IResult UnknownGame() => Results.BadRequest(new { error = "unknown_game" });
}
