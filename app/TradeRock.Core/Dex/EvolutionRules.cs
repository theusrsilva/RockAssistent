using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.Data.Sqlite;
using PKHeX.Core;
using TradeRock.Core.Builder;
using TradeRock.Core.Games;

namespace TradeRock.Core.Dex;

/// <summary>
/// Como cada espécie evolui em cada jogo (D44). A tabela de evoluções do PKHeX do jogo diz quem vira quem, a forma do
/// destino e o método; o PokeAPI dá os lugares, as contagens e as regras da Gen 2 (que o PKHeX não detalha); e o
/// <c>assets/data/evolution-rules.json</c> traz o que nenhum dos dois diz (valor da amizade, lugares do Arceus, jogos sem
/// relógio ou sem Moss Rock).
/// </summary>
internal sealed class EvolutionRules(DexDatabase db)
{
    internal const string FileName = "evolution-rules.json";

    /// <summary>Destino de uma evolução: a forma é a posição em <see cref="DexService.PokemonForms"/> (0 = a padrão).</summary>
    /// <param name="Reason">Por que não dá para fazer neste jogo, quando <paramref name="Ways"/> está vazio.</param>
    internal sealed record Target(int Species, int Form, IReadOnlyList<EvolutionWay> Ways, string? Reason);

    private sealed record FriendshipRule(int FromGeneration, int Value);

    private sealed record BlockedRule(string Game, string Need, string Reason);

    private sealed record RulesFile(IReadOnlyList<FriendshipRule> Friendship,
        IReadOnlyDictionary<string, IReadOnlyDictionary<string, IReadOnlyList<string>>> Places,
        IReadOnlyDictionary<string, string> SamePlaces, IReadOnlyList<string> BeautyGames,
        IReadOnlyDictionary<string, int> NationalDex, IReadOnlyList<BlockedRule> Blocked, IReadOnlyList<int> GoOnly);

    /// <summary>Linha do PokeAPI (<c>evolution</c>) com o que usamos dela.</summary>
    private sealed record Row(string Trigger, string Group, int? Level, string? Held, string? Item, string? Time, int? Happiness,
        int? Relative, string? Location, int? Uses, int? Damage);

    private sealed record FormInfo(string Species, IReadOnlyList<string> Forms);

    private static readonly RulesFile Rules = Load();
    private readonly Lazy<ILookup<int, Row>> _rows = new(() => LoadRows(db));
    private readonly Lazy<Dictionary<string, int>> _items = new(() => LoadItems(db));
    private readonly ConcurrentDictionary<int, FormInfo> _forms = new();
    private readonly ConcurrentDictionary<(string Game, int Species, int Form), IReadOnlyList<Target>> _cache = new();

    /// <summary>As evoluções diretas da forma no jogo, inclusive as que ele não deixa fazer (com o motivo).</summary>
    public IReadOnlyList<Target> From(string gameKey, int species, int form) =>
        _cache.GetOrAdd((gameKey, species, form), k => Build(k.Game, k.Species, k.Form));

    /// <summary>
    /// Jogos entre os quais dá para levar o Pokémon e trazer de volta: serve para dizer onde evoluir quando o jogo não deixa.
    /// </summary>
    public static bool SamePool(string a, string b)
    {
        static int Pool(string key) => key == "lgpe" ? 0 : GameVersions.ByKey(key).Generation switch { <= 2 => 2, >= 8 => 8, var g => g };
        return a != b && Pool(a) == Pool(b);
    }

    private List<Target> Build(string gameKey, int species, int form)
    {
        if (!PkhexAvailability.Games.TryGetValue(gameKey, out var game) || species is < 1 or > ushort.MaxValue)
            return [];
        var context = game.Context;
        var pkForm = ToPkhexForm(context, species, form);
        var found = new List<(int Species, int Form, List<EvolutionWay> Ways, string? Reason)>();
        foreach (var m in EvolutionTree.GetEvolutionTree(context).Forward.GetForward((ushort)species, pkForm).Span)
        {
            if (m.Species == 0)
                continue;
            var destination = FromPkhexForm(context, m.Species, m.GetDestinationForm(pkForm));
            var index = found.FindIndex(f => f.Species == m.Species && f.Form == destination);
            if (index < 0)
            {
                index = found.Count;
                found.Add((m.Species, destination, [], null));
            }
            var (ways, reason) = Ways(gameKey, context, m);
            foreach (var way in ways.Select(w => w with { ItemId = ItemId(w.Item), HeldItemId = ItemId(w.HeldItem) }))
                if (!found[index].Ways.Any(w => w.Key == way.Key))
                    found[index].Ways.Add(way);
            if (reason is not null)
                found[index] = found[index] with { Reason = reason };
        }
        return [.. found.Select(f => new Target(f.Species, f.Form, f.Ways, f.Ways.Count > 0 ? null : f.Reason))];
    }

    /// <summary>Evoluções que só acontecem no Pokémon GO (o Meltan).</summary>
    public static bool GoOnly(int evolved) => Rules.GoOnly.Contains(evolved);

    private (IReadOnlyList<EvolutionWay> Ways, string? Reason) Ways(string gameKey, EntityContext context, EvolutionMethod m)
    {
        var generation = GameVersions.ByKey(gameKey).Generation;
        var rows = _rows.Value[m.Species];
        // Na Gen 2 o PKHeX só diz "por nível" ou "por troca": as regras dela vêm do PokeAPI.
        if (generation == 2 && rows.Where(r => r.Group == "gold-silver").ToList() is { Count: > 0 } second)
            return ([.. second.Select(FromRow)], null);

        var way = FromPkhex(gameKey, context, generation, m, rows.ToList());
        if (way is null)
            return ([], null);
        var needs = new[] { way.Time is null ? null : "time", way.Beauty is null ? null : "beauty", way.Place };
        if (Rules.Blocked.FirstOrDefault(b => b.Game == gameKey && needs.Contains(b.Need)) is { } blocked)
            return ([], blocked.Reason);
        // Nos Legends nada evolui sozinho ao subir de nível: sem nível mínimo, é só escolher Evoluir no menu.
        if (gameKey is "pla" or "za" && way is { Level: null, Method: "level" or "use_move" or "coins" or "walk" or "defeat_bisharp" })
            way = way with { Menu = true };
        if (Rules.NationalDex.TryGetValue(gameKey, out var last) && m.Species > last)
            way = way with { NationalDex = true };
        return ([way], null);
    }

    private static EvolutionWay FromRow(Row r) => new(
        r.Trigger switch { "trade" => "trade", "use-item" => "item", _ => "level" },
        Level: r.Level,
        Item: r.Trigger == "use-item" && r.Item is { } item ? Plain(item) : null,
        HeldItem: r.Held is { } held ? Plain(held) : null,
        Time: r.Time,
        Friendship: r.Happiness is null ? null : FriendshipIn(2),
        Stats: r.Relative switch { 1 => "attack_higher", -1 => "defense_higher", 0 => "equal", _ => null });

    /// <summary>Um método do PKHeX em partes; nulo quando o jogo não tem mais aquele jeito (a tabela dele guarda os antigos).</summary>
    private EvolutionWay? FromPkhex(string gameKey, EntityContext context, int generation, EvolutionMethod m, List<Row> rows)
    {
        string Item() => ItemName(context, m.Argument);
        string Move() => BuilderData.Strings.Move[m.Argument];
        EvolutionWay Level() => new("level", Level: m.Level > 0 ? m.Level : null);
        EvolutionWay? At(string place) => PlacesOf(gameKey, place, rows) is { Count: > 0 } where
            ? Level() with { Place = place, Locations = where }
            : Rules.Blocked.Any(b => b.Game == gameKey && b.Need == place) ? Level() with { Place = place } : null;
        // Vezes ou HP: o argumento do PKHeX ou, se ele não traz (Arceus), o do PokeAPI.
        int? Times() => m.Argument > 0 ? m.Argument : rows.Select(r => r.Uses).FirstOrDefault(u => u is not null);

        switch (m.Method)
        {
            case EvolutionType.LevelUp: // o Goodra pede chuva em todos os jogos; na Gen 6 o PKHeX só diz o nível
                return Level() with { Rain = m.Species == (int)Species.Goodra };
            case EvolutionType.LevelUpWeather: return Level() with { Rain = true };
            case EvolutionType.LevelUpFriendship: return Level() with { Friendship = FriendshipIn(generation) };
            case EvolutionType.LevelUpFriendshipMorning: return Level() with { Friendship = FriendshipIn(generation), Time = "day" };
            case EvolutionType.LevelUpFriendshipNight: return Level() with { Friendship = FriendshipIn(generation), Time = "night" };
            case EvolutionType.LevelUpMorning: return Level() with { Time = "day" };
            case EvolutionType.LevelUpNight: return Level() with { Time = "night" };
            case EvolutionType.LevelUpDusk: return Level() with { Time = "dusk" };
            case EvolutionType.LevelUpVersion: return Level() with { Version = VersionName(gameKey, m.Argument) };
            case EvolutionType.LevelUpVersionDay: return Level() with { Version = VersionName(gameKey, m.Argument), Time = "day" };
            case EvolutionType.LevelUpVersionNight: return Level() with { Version = VersionName(gameKey, m.Argument), Time = "night" };
            case EvolutionType.Trade: return new("trade");
            case EvolutionType.TradeHeldItem: return new("trade", HeldItem: Item());
            case EvolutionType.TradeShelmetKarrablast:
                return new("trade", TradeFor: m.Species == (int)Species.Escavalier ? "Shelmet" : "Karrablast");
            case EvolutionType.UseItem: return new("item", Item: Item());
            case EvolutionType.UseItemMale: return new("item", Item: Item(), Gender: "male");
            case EvolutionType.UseItemFemale: return new("item", Item: Item(), Gender: "female");
            case EvolutionType.UseItemFullMoon: return new("item", Item: Item(), Time: "full_moon");
            // As formas de Kanto no USUM: evoluir no Ultra Space.
            case EvolutionType.UseItemWormhole: return gameKey == "usum" ? new("item", Item: Item(), Place: "ultra_space") : null;
            case EvolutionType.LevelUpWormhole: return gameKey == "usum" ? Level() with { Place = "ultra_space" } : null;
            case EvolutionType.LevelUpATK: return Level() with { Stats = "attack_higher" };
            case EvolutionType.LevelUpDEF: return Level() with { Stats = "defense_higher" };
            case EvolutionType.LevelUpAeqD: return Level() with { Stats = "equal" };
            case EvolutionType.LevelUpECl5 or EvolutionType.LevelUpECgeq5: return Level() with { Chance = "half" };
            case EvolutionType.LevelUpNinjask: return Level();
            case EvolutionType.LevelUpShedinja: return new("shed", Level: m.Level, NeedsBall: generation >= 4);
            case EvolutionType.LevelUpBeauty when gameKey == "hgss": // sem concursos: as massagens da Daisy Oak sobem a Beleza
                return Level() with { Beauty = m.Argument, Place = "daisy_oak", Locations = PlacesOf(gameKey, "daisy_oak", rows) };
            case EvolutionType.LevelUpBeauty: return Rules.BeautyGames.Contains(gameKey) || gameKey == "frlg" ? Level() with { Beauty = m.Argument } : null;
            case EvolutionType.LevelUpHeldItemDay: return Level() with { HeldItem = Item(), Time = "day" };
            case EvolutionType.LevelUpHeldItemNight: return Level() with { HeldItem = Item(), Time = "night" };
            case EvolutionType.LevelUpKnowMove or EvolutionType.LevelUpKnowMoveECElse: return Level() with { Move = Move() };
            case EvolutionType.LevelUpKnowMoveEC100: return Level() with { Move = Move(), Chance = "rare" };
            case EvolutionType.LevelUpWithTeammate: return Level() with { PartySpecies = BuilderData.Strings.Species[m.Argument] };
            case EvolutionType.LevelUpMale: return Level() with { Gender = "male" };
            case EvolutionType.LevelUpFemale or EvolutionType.LevelUpFormFemale1: return Level() with { Gender = "female" };
            case EvolutionType.LevelUpElectric: return At("magnetic_field");
            case EvolutionType.LevelUpForest: return At("moss_rock");
            case EvolutionType.LevelUpCold: return At("ice_rock");
            case EvolutionType.LevelUpSummit: return At("summit");
            case EvolutionType.LevelUpInverted: return Level() with { UpsideDown = true };
            // Afeição na Gen 6 e 7; amizade comum desde o Sword/Shield.
            case EvolutionType.LevelUpAffection50MoveType:
                return Level() with
                {
                    MoveType = ((MoveType)m.Argument).ToString().ToLowerInvariant(),
                    Affection = generation < 8 ? 2 : null,
                    Friendship = generation < 8 ? null : FriendshipIn(generation),
                };
            case EvolutionType.LevelUpMoveType: return Level() with { PartyType = "dark" };
            case EvolutionType.LevelUpNatureAmped: return Level() with { Nature = "amped" };
            case EvolutionType.LevelUpNatureLowKey: return Level() with { Nature = "low_key" };
            case EvolutionType.CriticalHitsInBattle: return new("critical_hits", Count: m.Argument);
            case EvolutionType.HitPointsLostInBattle:
                return gameKey switch
                {
                    "swsh" => new("damage_taken", Count: m.Argument, Place: "stone_arch", Locations: ["Dusty Bowl"]),
                    "za" => new("damage_taken", Count: m.Argument, Place: "bridge", Locations: PlacesOf(gameKey, "bridge", rows)),
                    _ => new("damage_taken", Count: m.Argument),
                };
            case EvolutionType.Spin: return new("spin");
            // No Arceus os valores 48 e 49 são "usar o item de dia" e "de noite"; no SwSh, as torres do Kubfu.
            case EvolutionType.TowerOfDarkness when context == EntityContext.Gen8a: return new("item", Item: Item(), Time: "day");
            case EvolutionType.TowerOfWaters when context == EntityContext.Gen8a: return new("item", Item: Item(), Time: "night");
            case EvolutionType.TowerOfDarkness: return gameKey == "swsh" ? new("tower_darkness") : null;
            case EvolutionType.TowerOfWaters: return gameKey == "swsh" ? new("tower_waters") : null;
            case EvolutionType.LevelUpWalkStepsWith: return new("walk", Count: m.Argument);
            case EvolutionType.LevelUpUnionCircle: return new("union_circle", Level: m.Level);
            case EvolutionType.LevelUpInBattleEC100: return new("in_battle", Level: m.Level, Chance: "rare");
            case EvolutionType.LevelUpInBattleECElse: return new("in_battle", Level: m.Level);
            case EvolutionType.LevelUpCollect999: return new("coins", Count: m.Argument);
            case EvolutionType.LevelUpDefeatEquals: return new("defeat_bisharp", Count: m.Argument);
            case EvolutionType.LevelUpUseMoveSpecial: return new("use_move", Move: "Rage Fist", Count: m.Argument);
            case EvolutionType.UseMoveBarbBarrage: return new("use_move", Move: "Barb Barrage", Count: m.Argument);
            case EvolutionType.UseMoveStrongStyle: return new("strong_move", Move: "Barb Barrage", Count: Times());
            case EvolutionType.UseMoveAgileStyle: return new("agile_move", Move: "Psyshield Bash", Count: Times());
            case EvolutionType.LevelUpRecoilDamageMale or EvolutionType.LevelUpRecoilDamageFemale:
                return new("recoil", Count: m.Argument > 0 ? m.Argument : rows.Select(r => r.Damage).FirstOrDefault(d => d is not null),
                    Gender: m.Method == EvolutionType.LevelUpRecoilDamageMale ? "male" : "female");
            default:
                throw new NotSupportedException($"Método de evolução do PKHeX sem tradução: {m.Method} ({gameKey}, {m.Species}).");
        }
    }

    private static int FriendshipIn(int generation) => Rules.Friendship.Last(f => f.FromGeneration <= generation).Value;

    /// <summary>Onde fica a pedra (ou o campo) no jogo: o nosso arquivo ou as linhas do PokeAPI do jogo de mesmo mapa.</summary>
    private static List<string> PlacesOf(string gameKey, string place, List<Row> rows)
    {
        if (Rules.Places.GetValueOrDefault(gameKey)?.GetValueOrDefault(place) is { } own)
            return [.. own];
        if (place == "summit")
            return [];
        var group = GameVersions.ByKey(Rules.SamePlaces.GetValueOrDefault(gameKey) ?? gameKey).PokeApiVersionGroup;
        return [.. rows.Where(r => r.Group == group).Select(r => r.Location).OfType<string>().Distinct()];
    }

    private static string ItemName(EntityContext context, int item) => Plain(BuilderData.Strings.GetItemStrings(context)[item])
        .Replace("DeepSea", "Deep Sea ", StringComparison.Ordinal);

    /// <summary>O item na Pokédex pelo identificador, só com letras ("Up-Grade" e "Upgrade" são o mesmo).</summary>
    private int? ItemId(string? name) => name is not null && _items.Value.TryGetValue(Letters(name), out var id) ? id : null;

    private static string Letters(string s) => new([.. s.Where(char.IsLetter).Select(char.ToLowerInvariant)]);

    private static string Plain(string name) => name.Replace('’', '\'');

    /// <summary>A versão do par com o jogo certo: a tabela da Gen 7 só fala em Ultra Sun e Ultra Moon.</summary>
    private static string VersionName(string gameKey, int version)
    {
        var second = (GameVersion)version is GameVersion.MN or GameVersion.UM or GameVersion.SH or GameVersion.VL;
        return GameVersions.ByKey(gameKey).PokeApiVersions[second ? 1 : 0];
    }

    // ---- formas: posição no PokeAPI <-> índice do PKHeX ----

    /// <summary>
    /// A forma do PokeAPI (posição em <see cref="DexService.PokemonForms"/>) como índice do PKHeX, pelo sufixo do
    /// identificador (<c>meowth-galar</c> → "Galar"); sem par no PKHeX, 0.
    /// </summary>
    private byte ToPkhexForm(EntityContext context, int species, int form)
    {
        var info = Forms(species);
        if (form < 0 || form >= info.Forms.Count || (form == 0 && species != (int)Species.Maushold))
            return 0;
        var names = PkhexFormNames(species, context);
        for (var i = 0; i < names.Length; i++)
            if (SameForm(species, i, names[i], Suffix(info, form)))
                return (byte)i;
        return 0;
    }

    private int FromPkhexForm(EntityContext context, int species, byte pkForm)
    {
        var info = Forms(species);
        var names = PkhexFormNames(species, context);
        if (pkForm >= names.Length)
            return 0;
        for (var i = 1; i < info.Forms.Count; i++)
            if (SameForm(species, pkForm, names[pkForm], Suffix(info, i)))
                return i;
        return 0;
    }

    private static string[] PkhexFormNames(int species, EntityContext context) =>
        FormConverter.GetFormList((ushort)species, BuilderData.Strings.types, BuilderData.Strings.forms, context);

    private static string Suffix(FormInfo info, int form) =>
        info.Forms[form].StartsWith(info.Species + "-", StringComparison.Ordinal) ? info.Forms[form][(info.Species.Length + 1)..] : "";

    /// <summary>"Galarian" e <c>galar</c>, "White" e <c>white-striped</c>: um começa com o outro (só letras, minúsculas).</summary>
    private static bool SameForm(int species, int pkForm, string pkhexName, string suffix)
    {
        if (pkhexName == "♀")
            return suffix == "female";
        switch ((Species)species)
        {
            case Species.Rockruff: return pkForm == 1 && suffix == "own-tempo";
            case Species.Maushold: return suffix == (pkForm == 0 ? "family-of-three" : "family-of-four"); // o PKHeX põe a de três na 0
        }
        if (pkForm == 0)
            return false;
        var a = Letters(pkhexName);
        var b = Letters(suffix);
        return a.Length > 0 && b.Length > 0 && (a.StartsWith(b, StringComparison.Ordinal) || b.StartsWith(a, StringComparison.Ordinal));
    }

    private FormInfo Forms(int species) => _forms.GetOrAdd(species, id =>
    {
        using var c = db.Open();
        using var cmd = c.CreateCommand();
        cmd.CommandText = """
            SELECT s.identifier, p.identifier FROM pokemon p JOIN species s ON s.id = p.species_id WHERE s.id = $s
            ORDER BY p.is_default DESC, p.form_order IS NULL, p.form_order, p.id
            """;
        cmd.Parameters.AddWithValue("$s", id);
        using var r = cmd.ExecuteReader();
        var name = "";
        var forms = new List<string>();
        while (r.Read())
        {
            name = r.GetString(0);
            forms.Add(r.GetString(1));
        }
        return new FormInfo(name, forms);
    });

    // ---- carga ----

    private static ILookup<int, Row> LoadRows(DexDatabase db)
    {
        using var c = db.Open();
        using var cmd = c.CreateCommand();
        cmd.CommandText = """
            SELECT e.evolved_species_id, e.evolution_trigger, g.identifier, e.minimum_level, h.name_en, i.name_en, e.time_of_day,
                   e.minimum_happiness, e.relative_physical_stats, coalesce(l.name_en, l.identifier), e.minimum_move_count,
                   e.minimum_damage_taken
            FROM evolution e
            LEFT JOIN version_groups g ON g.id = e.version_group_id
            LEFT JOIN items h ON h.id = e.held_item_id
            LEFT JOIN items i ON i.id = e.trigger_item_id
            LEFT JOIN locations l ON l.id = e.location_id
            """;
        using var r = cmd.ExecuteReader();
        var rows = new List<(int Species, Row Row)>();
        string? Text(int i) => r.IsDBNull(i) ? null : r.GetString(i);
        int? Number(int i) => r.IsDBNull(i) ? null : r.GetInt32(i);
        while (r.Read())
            rows.Add((r.GetInt32(0), new Row(Text(1) ?? "level-up", Text(2) ?? "", Number(3), Text(4), Text(5), Text(6), Number(7),
                Number(8), Text(9), Number(10), Number(11))));
        return rows.ToLookup(x => x.Species, x => x.Row);
    }

    private static Dictionary<string, int> LoadItems(DexDatabase db)
    {
        using var c = db.Open();
        using var cmd = c.CreateCommand();
        cmd.CommandText = "SELECT id, identifier FROM items ORDER BY id";
        using var r = cmd.ExecuteReader();
        var items = new Dictionary<string, int>();
        while (r.Read())
            items.TryAdd(Letters(r.GetString(1)), r.GetInt32(0));
        return items;
    }

    private static RulesFile Load()
    {
        using var stream = typeof(EvolutionRules).Assembly.GetManifestResourceStream("data/" + FileName)
            ?? throw new InvalidOperationException($"Recurso ausente: {FileName}");
        return JsonSerializer.Deserialize<RulesFile>(stream, GameData.GameDataStore.Json)!;
    }
}
