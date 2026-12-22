using System.Collections.Concurrent;
using Microsoft.Data.Sqlite;
using PKHeX.Core;
using TradeRock.Core.Dex;
using TradeRock.Core.GameData;
using TradeRock.Core.Games;

namespace TradeRock.Core.Items;

/// <summary>
/// A Itemdex (D46): junta a lista de itens e lugares de cada jogo (<c>assets/data/items</c>), o texto, o efeito e o preço do PokeAPI
/// (<c>dex.sqlite</c>) e, do PKHeX, o que os selvagens seguram e quem evolui com o item naquele jogo.
/// </summary>
public sealed class ItemService(DexDatabase db, DexService dex, GameDataStore data)
{
    private readonly ConcurrentDictionary<string, IReadOnlyDictionary<string, GameItem>> _bySlug = new();
    private readonly ConcurrentDictionary<string, IReadOnlyList<ItemSummary>> _lists = new();
    private readonly ConcurrentDictionary<string, ILookup<int, ItemHolderInfo>> _holders = new();
    private readonly ConcurrentDictionary<string, ILookup<int, ItemEvolution>> _evolutions = new();

    /// <summary>Os itens do jogo ou, sem jogo, os de todos (cada um uma vez, com o nome do jogo mais novo).</summary>
    public async Task<IReadOnlyList<ItemSummary>> ListAsync(string? game, CancellationToken ct)
    {
        if (_lists.TryGetValue(game ?? "", out var known))
            return known;
        IReadOnlyList<ItemSummary> list;
        if (game is null)
        {
            var games = GameVersions.All.Select(g => g.Key).Where(k => data.Items(k).Count > 0).ToList();
            var where = games.SelectMany(g => data.Items(g).Select(i => (i.Slug, Game: g))).ToLookup(p => p.Slug, p => p.Game);
            var latest = new Dictionary<string, ItemSummary>();
            foreach (var g in games)
                foreach (var item in await ListAsync(g, ct))
                {
                    var before = latest.GetValueOrDefault(item.Slug);
                    // Dá para conseguir em algum jogo = aparece como item comum; o golpe do TM muda de jogo para jogo.
                    var status = before?.Status == "normal" ? "normal" : item.Status;
                    latest[item.Slug] = item with
                    {
                        Status = status,
                        Located = item.Located || before?.Located == true,
                        Move = null,
                        Type = null,
                        Games = [.. where[item.Slug]],
                    };
                }
            list = [.. latest.Values];
        }
        else
        {
            var machines = await MachinesAsync(game, ct);
            var holders = Holders(game);
            list = [.. data.Items(game).Select(i =>
            {
                var machine = machines.GetValueOrDefault(i.Slug);
                return new ItemSummary(i.Slug, i.Name, i.Category, i.Status,
                    i.Locations.Count > 0 || i.Holders is { Count: > 0 } || i.PkhexIds.Any(holders.Contains),
                    Sprite(i, machine), machine?.MoveName, machine?.Type);
            })];
        }
        return _lists.GetOrAdd(game ?? "", list);
    }

    /// <summary>
    /// A ficha do item no jogo. <paramref name="key"/> é o identificador (<c>fire-stone</c>) ou o id do PokeAPI, que os links da
    /// Pokédex usam. Item que o jogo não tem sai com <see cref="ItemPage.InGame"/> falso; nulo só quando não existe em lugar nenhum.
    /// </summary>
    public async Task<ItemPage?> GetAsync(string key, string game, CancellationToken ct)
    {
        using var c = db.Open();
        var slug = int.TryParse(key, out var number) ? SlugOf(c, number) : Plain(key);
        if (slug is null)
            return null;
        var games = GameVersions.All.Select(g => g.Key).Where(g => Items(g).ContainsKey(slug)).ToList();
        var item = Items(game).GetValueOrDefault(slug);
        var known = item ?? (games.Count > 0 ? Items(games[^1])[slug] : null);
        var row = PokeApi(c, slug, known?.ItemId);
        if (known is null && row is null)
            return null;
        var machine = item is null ? null : (await MachinesAsync(game, ct)).GetValueOrDefault(slug);
        var areas = data.Areas(game).ToDictionary(a => a.Id, a => a.Name);
        IReadOnlyList<ItemHolderInfo> holders = item is null ? [] : [.. HoldersOf(item, game)];
        return new ItemPage(slug, known?.ItemId ?? row?.Id, known?.Name ?? row!.Name, known?.Category, item?.Status ?? "normal", item is not null,
            item?.Verified ?? false, known is null ? null : Sprite(known, machine),
            row is null ? null : Flavor(c, row.Id, game), row?.Effect, item?.Price, item is { Price: null, Category: not ("key" or "machines") } ? row?.Cost : null,
            GameVersions.ByKey(game).Generation >= 4 ? row?.Fling : null,
            machine is null ? null : new ItemMachine(machine.MoveId, machine.MoveName, machine.Type, machine.DamageClass, machine.Power, machine.Accuracy, machine.Pp),
            [.. (item?.Locations ?? []).Select(l => new ItemPlace(l.Method, l.Area, l.Area is null ? null : areas.GetValueOrDefault(l.Area),
                l.Place, l.Condition, l.Cost, l.Count, l.Versions))],
            holders, item is null ? [] : Evolutions(c, game, item), games);
    }

    /// <summary>
    /// O que a espécie selvagem segura no jogo, do mais comum ao mais raro. Forma sem linha própria (segura o mesmo que a
    /// padrão) mostra os da padrão.
    /// </summary>
    public IReadOnlyList<HeldItem> HeldBy(int species, int? formId, string game)
    {
        var found = data.Items(game).SelectMany(i => HoldersOf(i, game).Where(h => h.SpeciesId == species).Select(h => (Item: i, Holder: h))).ToList();
        var own = found.Where(f => f.Holder.FormId == formId).ToList();
        return [.. (own.Count > 0 ? own : found.Where(f => f.Holder.FormId is null)).OrderByDescending(f => f.Holder.Chance)
            .Select(f => new HeldItem(f.Item.Slug, f.Item.Name, f.Item.Slug, f.Holder.Chance))];
    }

    private IEnumerable<ItemHolderInfo> HoldersOf(GameItem item, string game) => item.Holders is { } own
        ? own.Select(h => new ItemHolderInfo(h.Species, dex.FormPokemonId(h.Species, h.Form), Name(h.Species), h.Chance))
        : item.PkhexIds.SelectMany(id => Holders(game)[id]).OrderByDescending(h => h.Chance).ThenBy(h => h.SpeciesId);

    private IReadOnlyDictionary<string, GameItem> Items(string game) =>
        _bySlug.GetOrAdd(game, g => data.Items(g).ToDictionary(i => i.Slug));

    /// <summary>Os cristais Z do PokeAPI têm dois itens (<c>--held</c> e <c>--bag</c>); a Itemdex mostra um.</summary>
    private static string Plain(string identifier) => identifier.Split("--")[0];

    /// <summary>TMs do jogo pelo identificador do item ("TM001" e "TM01" viram <c>tm01</c>).</summary>
    private async Task<Dictionary<string, MachineInfo>> MachinesAsync(string game, CancellationToken ct) =>
        (await dex.MachinesAsync(game, ct)).GroupBy(m => $"{m.Machine[..2].ToLowerInvariant()}{int.Parse(m.Machine[2..]):00}")
            .ToDictionary(g => g.Key, g => g.First());

    private static string? Sprite(GameItem item, MachineInfo? machine) =>
        item.Category != "machines" ? item.Slug : machine is null ? null : $"tm-{machine.Type}";

    private string Name(int species) => dex.SpeciesName(species) ?? $"#{species}";

    // ---- PokeAPI ----

    private sealed record Row(int Id, string Name, int? Cost, string? Effect, int? Fling);

    private static string? SlugOf(SqliteConnection c, int id)
    {
        using var cmd = Command(c, "SELECT identifier FROM items WHERE id = $i", ("$i", id));
        return cmd.ExecuteScalar() is string s ? Plain(s) : null;
    }

    private static Row? PokeApi(SqliteConnection c, string slug, int? id)
    {
        using var cmd = Command(c, """
            SELECT id, coalesce(name_en, identifier), cost, effect_en, fling_power FROM items
            WHERE id = $i OR ($i IS NULL AND identifier IN ($s, $s || '--held')) LIMIT 1
            """, ("$i", id), ("$s", slug));
        using var r = cmd.ExecuteReader();
        return r.Read()
            ? new Row(r.GetInt32(0), r.GetString(1), r.IsDBNull(2) || r.GetInt32(2) == 0 ? null : r.GetInt32(2), r.IsDBNull(3) ? null : r.GetString(3),
                r.IsDBNull(4) ? null : r.GetInt32(4))
            : null;
    }

    /// <summary>O texto do jogo; sem ele, o do jogo mais perto na ordem de lançamento (empate: o mais novo).</summary>
    private static ItemFlavor? Flavor(SqliteConnection c, int item, string game)
    {
        var group = GameVersions.ByKey(game).PokeApiVersionGroup;
        using var cmd = Command(c, """
            SELECT f.text, g.identifier FROM item_flavor f JOIN version_groups g ON g.id = f.version_group_id
            WHERE f.item_id = $i
            ORDER BY abs(g."order" - (SELECT "order" FROM version_groups WHERE identifier = $g)), g."order" DESC LIMIT 1
            """, ("$i", item), ("$g", group));
        using var r = cmd.ExecuteReader();
        return r.Read() ? new ItemFlavor(r.GetString(0), r.GetString(1), r.GetString(1) == group) : null;
    }

    private static SqliteCommand Command(SqliteConnection c, string sql, params (string Name, object? Value)[] values)
    {
        var cmd = c.CreateCommand();
        cmd.CommandText = sql;
        foreach (var (name, value) in values)
            cmd.Parameters.AddWithValue(name, value ?? DBNull.Value);
        return cmd;
    }

    // ---- PKHeX ----

    private static IPersonalTable Table(string game) => game switch
    {
        "gs" => PersonalTable.GS,
        "c" => PersonalTable.C,
        "rs" => PersonalTable.RS,
        "e" => PersonalTable.E,
        "frlg" => PersonalTable.FR,
        "dp" => PersonalTable.DP,
        "pt" => PersonalTable.Pt,
        "hgss" => PersonalTable.HGSS,
        "bw" => PersonalTable.BW,
        "b2w2" => PersonalTable.B2W2,
        "xy" => PersonalTable.XY,
        "oras" => PersonalTable.AO,
        "sm" => PersonalTable.SM,
        "usum" => PersonalTable.USUM,
        "lgpe" => PersonalTable.GG,
        "swsh" => PersonalTable.SWSH,
        "bdsp" => PersonalTable.BDSP,
        "pla" => PersonalTable.LA,
        "sv" => PersonalTable.SV,
        "za" => PersonalTable.ZA,
        "y" => PersonalTable.Y,
        _ => PersonalTable.RB,
    };

    /// <summary>
    /// Os itens que os selvagens seguram pelo PKHeX. Nada na Gen 1 e no Let's Go, que não têm item segurado; nem no Arceus, no
    /// Scarlet/Violet e no Z-A, onde a tabela não diz isso.
    /// </summary>
    private static (int, int, int) Held(string game, PersonalInfo info) => info switch
    {
        PersonalInfo2 p => (p.Item1, p.Item2, 0),
        PersonalInfo3 p => (p.Item1, p.Item2, 0),
        PersonalInfo4 p => (p.Item1, p.Item2, 0),
        PersonalInfo5BW p => (p.Item1, p.Item2, p.Item3),
        PersonalInfo5B2W2 p => (p.Item1, p.Item2, p.Item3),
        PersonalInfo6XY p => (p.Item1, p.Item2, p.Item3),
        PersonalInfo6AO p => (p.Item1, p.Item2, p.Item3),
        PersonalInfo7 p when game is "sm" or "usum" => (p.Item1, p.Item2, p.Item3),
        PersonalInfo8SWSH p => (p.Item1, p.Item2, p.Item3),
        PersonalInfo8BDSP p => (p.Item1, p.Item2, p.Item3),
        _ => default,
    };

    /// <summary>
    /// Chance de cada item: 50%, 5% e 1% (23% e 2% na Gen 2); os dois primeiros iguais = sempre. Itens repetidos somam.
    /// </summary>
    internal static IEnumerable<(int Item, int Chance)> Chances(int generation, int first, int second, int third)
    {
        if (first != 0 && first == second)
            return [(first, 100)];
        var (a, b) = generation == 2 ? (23, 2) : (50, 5);
        return new[] { (Item: first, Chance: a), (Item: second, Chance: b), (Item: third, Chance: 1) }.Where(i => i.Item != 0)
            .GroupBy(i => i.Item).Select(g => (g.Key, g.Sum(i => i.Chance)));
    }

    /// <summary>Número do item no jogo → quem segura, só com as espécies que aparecem selvagens nele.</summary>
    private ILookup<int, ItemHolderInfo> Holders(string game) => _holders.GetOrAdd(game, key =>
    {
        var generation = GameVersions.ByKey(key).Generation;
        var found = new List<(int Item, ItemHolderInfo Holder)>();
        foreach (var species in PkhexAvailability.ForGame(key).Where(k => k.Value == AvailabilityKind.Encounter).Select(k => k.Key).Order())
            foreach (var (form, info) in Forms(key, species))
            {
                var (first, second, third) = Held(key, info);
                foreach (var (item, chance) in Chances(generation, first, second, third))
                {
                    // Forma com o mesmo item e a mesma chance da padrão não repete.
                    var holder = new ItemHolderInfo(species, form, Name(species), chance);
                    if (!found.Contains((item, holder with { FormId = null })))
                        found.Add((item, holder));
                }
            }
        return found.ToLookup(f => f.Item, f => f.Holder);
    });

    /// <summary>A forma padrão e as que a Pokédex lista (id da forma), com a linha do PKHeX no jogo.</summary>
    private IEnumerable<(int? FormId, PersonalInfo Info)> Forms(string game, int species)
    {
        var table = Table(game);
        if (!table.IsSpeciesInGame((ushort)species))
            yield break;
        yield return (null, table[(ushort)species, 0]);
        var count = table[(ushort)species, 0].FormCount;
        for (byte form = 1; form < count; form++)
            if (table.IsPresentInGame((ushort)species, form) && FormId(game, species, form) is { } id)
                yield return (id, table[(ushort)species, form]);
    }

    private int? FormId(string game, int species, int form) =>
        dex.ListFormId(species, form, PkhexAvailability.Games[game].Context) is > 0 and var id ? id : null;

    private IReadOnlyList<ItemEvolution> Evolutions(SqliteConnection c, string game, GameItem item)
    {
        var found = item.PkhexIds.SelectMany(id => _evolutions.GetOrAdd(game, EvolutionsOf)[id]).Distinct().ToList();
        // Na Gen 2 o PKHeX só diz "por troca"; o item segurado vem do PokeAPI (as trocas de lá não mudaram).
        if (GameVersions.ByKey(game).Generation == 2 && item.ItemId is { } number)
        {
            using var cmd = Command(c, """
                SELECT DISTINCT s.evolves_from_species_id, s.id FROM evolution e JOIN species s ON s.id = e.evolved_species_id
                WHERE e.held_item_id = $i AND e.evolution_trigger = 'trade' AND s.id <= 251
                """, ("$i", number));
            using var r = cmd.ExecuteReader();
            while (r.Read())
                found.Add(new ItemEvolution(r.GetInt32(0), null, Name(r.GetInt32(0)), r.GetInt32(1), null, Name(r.GetInt32(1)), "trade"));
        }
        return found;
    }

    /// <summary>Número do item → evoluções que pedem ele, pela tabela de evoluções do PKHeX do jogo.</summary>
    private ILookup<int, ItemEvolution> EvolutionsOf(string game)
    {
        var context = PkhexAvailability.Games[game].Context;
        var tree = EvolutionTree.GetEvolutionTree(context);
        var table = Table(game);
        var found = new List<(int Item, ItemEvolution Evolution)>();
        for (ushort species = 1; species <= table.MaxSpeciesID; species++)
            for (byte form = 0; form < Math.Max((byte)1, table[species, 0].FormCount); form++)
            {
                if (!table.IsPresentInGame(species, form))
                    continue;
                var fromForm = FormId(game, species, form);
                if (form > 0 && fromForm is null)
                    continue;
                foreach (var m in tree.Forward.GetForward(species, form).Span)
                {
                    if (m.Species == 0 || m.Argument == 0 || Kind(m.Method) is not { } kind || !table.IsSpeciesInGame(m.Species))
                        continue;
                    found.Add((m.Argument, new ItemEvolution(species, fromForm, Name(species), m.Species,
                        FormId(game, m.Species, m.GetDestinationForm(form)), Name(m.Species), kind)));
                }
            }
        return found.ToLookup(f => f.Item, f => f.Evolution);
    }

    private static string? Kind(EvolutionType method) => method switch
    {
        EvolutionType.TradeHeldItem => "trade",
        _ when method.ToString().StartsWith("UseItem", StringComparison.Ordinal) => "use",
        _ when method.ToString().Contains("HeldItem", StringComparison.Ordinal) => "hold",
        _ => null,
    };
}
