using System.Collections.Concurrent;
using PKHeX.Core;
using TradeRock.Core.Builder;
using TradeRock.Core.Dex;
using TradeRock.Core.Games;

namespace TradeRock.Core.Competitive;

/// <summary>
/// O que cada Pokémon pode ter em cada formato da aba Competitivo da Pokédex (D48). Os jogos saem das tabelas do
/// PKHeX.Core (status base, tipos, habilidades, golpes e itens de cada geração) com os números dos golpes do PokeAPI; o
/// Pokémon Champions, dos dados do Showdown (<see cref="ShowdownData"/>). Só leitura: não cria Pokémon.
/// </summary>
public sealed class CompetitiveService(DexService dex)
{
    public const string Champions = "champions";
    private const int ChampionsGeneration = 9;

    private static readonly IReadOnlyDictionary<string, int> Generations = GameVersions.All.ToDictionary(g => g.Key, g => g.Generation);

    public static bool KnownFormat(string? key) => key == Champions || key is not null && Generations.ContainsKey(key);

    public static CompetitiveRules Rules(string format) => format switch
    {
        Champions => new(StatSystem.Champions, 50, 32, 66, 0, true, true, true, true, true, false, false, true),
        "rb" or "y" => new(StatSystem.Classic, null, 65535, null, 15, false, false, false, false, false, false, false, true),
        "gs" or "c" => new(StatSystem.Classic, null, 65535, null, 15, false, false, true, true, false, false, false, true),
        "lgpe" => new(StatSystem.Awakening, null, 200, null, 31, true, false, false, true, true, false, false, true),
        "pla" => new(StatSystem.Effort, null, 10, null, 0, true, false, false, true, true, false, false, true),
        "za" => new(StatSystem.Modern, null, 252, 510, 31, true, false, true, true, true, false, false, false),
        // Até a Gen 5 um atributo guarda 255, mas só 252 contam (a conta divide por 4): o limite é o mesmo.
        _ => new(StatSystem.Modern, null, 252, 510, 31, true, true, true, true, true, format == "sv", format == "swsh", true),
    };

    /// <summary>Os formatos na ordem do seletor: Champions e os jogos.</summary>
    public IReadOnlyList<CompetitiveFormat> Formats(int species) =>
    [
        new(Champions, ChampionsGeneration, ShowdownData.Instance.Champions[species].Any()),
        .. GameVersions.All.Select(g => new CompetitiveFormat(g.Key, g.Generation, GameTables.For(g.Key).Exists(species))),
    ];

    private static readonly ConcurrentDictionary<string, IReadOnlyList<CompetitiveSpecies>> SpeciesLists = new();

    /// <summary>Todo Pokémon do formato, com as formas que se montam direto: a busca do adversário na calculadora de dano.</summary>
    public IReadOnlyList<CompetitiveSpecies> Species(string format) => SpeciesLists.GetOrAdd(format, key =>
    {
        if (key == Champions)
            return [.. ShowdownData.Instance.Champions.OrderBy(g => g.Key).SelectMany(rows =>
            {
                var present = rows.Select(r => r.Id).ToHashSet();
                return rows.Select(r => ShowdownData.Instance.Form(r.Id)!).Where(f => From(f, present, rows.Key).Count == 0).Select(f => Row(rows.Key, f));
            })];
        var tables = GameTables.For(key);
        return [.. Enumerable.Range(1, tables.MaxSpecies).SelectMany(s => tables.Own(s).Select(f => Row(s, f)))];

        static CompetitiveSpecies Row(int species, ShowdownData.Forme f) => new(species, FormId(f.Pokemon, species), f.Id, f.Name);
    });

    /// <summary>Nulo quando a espécie não existe no formato.</summary>
    public async Task<CompetitiveKit?> GetAsync(int species, string format, CancellationToken ct)
    {
        if (dex.SpeciesName(species) is not { } name)
            return null;
        return format == Champions ? await ChampionsKitAsync(species, name, ct) : await GameKitAsync(species, name, format, ct);
    }

    /// <summary>Todo golpe e habilidade do formato: o texto importado pode ter uma combinação que a espécie não teria.</summary>
    public CompetitiveCatalog Catalog(string format)
    {
        var generation = format == Champions ? ChampionsGeneration : Generations[format];
        return new CompetitiveCatalog(format == Champions ? ChampionsMoves(null) : GameMoves(null, format),
            Rules(format).Abilities ? ShowdownData.Instance.AllAbilities(generation, format == Champions) : []);
    }

    private static List<CompetitiveMove> ChampionsMoves(IReadOnlySet<int>? ids) =>
        [.. ShowdownData.Instance.ChampionsMoves.Where(m => ids?.Contains(m.Key) != false).Select(m =>
        {
            var text = ShowdownData.Instance.Move(m.Key, ChampionsGeneration, champions: true)!.Value;
            int? At(int i) => m.Value[i].ValueKind == System.Text.Json.JsonValueKind.Null ? null : m.Value[i].GetInt32();
            return new CompetitiveMove(m.Key, text.Name, m.Value[0].GetString()!, m.Value[1].GetString()!, Known(At(2)), At(3), At(4), At(5) ?? 0, text.Effect);
        }).OrderBy(m => m.Name, StringComparer.Ordinal)];

    private List<CompetitiveMove> GameMoves(IReadOnlySet<int>? ids, string format)
    {
        var generation = Generations[format];
        return [.. dex.MoveNumbers(ids, format).Select(m =>
        {
            var (power, pp) = BeforeGen9(m, generation);
            return new CompetitiveMove(m.Id, m.Name, m.Type, ClassAt(m, generation), Known(power), m.Accuracy is 0 ? null : m.Accuracy, pp,
                m.Priority, ShowdownData.Instance.Move(m.Id, generation)?.Effect ?? "");
        }).OrderBy(m => m.Name, StringComparer.Ordinal)];
    }

    /// <summary>Força 0 ou 1 quer dizer "varia" (Hidden Power, Ruination): a tela mostra um traço.</summary>
    private static int? Known(int? power) => power is > 1 ? power : null;

    private async Task<CompetitiveKit?> ChampionsKitAsync(int species, string name, CancellationToken ct)
    {
        var data = ShowdownData.Instance;
        var rows = data.Champions[species].ToList();
        if (rows.Count == 0)
            return null;
        var present = rows.Select(r => r.Id).ToHashSet();
        var forms = rows.Select(r =>
        {
            var forme = data.Form(r.Id)!;
            var genders = r.Gender switch { "N" => (string[])[], "M" => ["male"], "F" => ["female"], _ => ["male", "female"] };
            var abilities = r.Abilities.OrderBy(a => a.Key == "H" ? 9 : a.Key[0] - '0').Select(a => new CompetitiveAbility(a.Value, a.Key == "H")).ToList();
            return new CompetitiveForm(FormId(r.Pokemon, species), r.Id, forme.Name, r.Types, r.Stats, abilities, genders, r.Moves, [],
                forme.Items ?? [], forme.Mega, From(forme, present, species), false);
        }).ToList();

        var used = forms.SelectMany(f => f.Moves).ToHashSet();
        return await KitAsync(Champions, ChampionsGeneration, species, name, forms, ChampionsMoves(used), data.ChampionsItems, canEvolve: EvolvesInChampions(species), ct);
    }

    /// <summary>No Champions só entram espécies que não evoluem mais, fora exceções: vale a árvore da Gen 9.</summary>
    private static bool EvolvesInChampions(int species) =>
        EvolutionTree.GetEvolutionTree(EntityContext.Gen9).Forward.GetForward((ushort)species, 0).Length > 0;

    private async Task<CompetitiveKit?> GameKitAsync(int species, string name, string format, CancellationToken ct)
    {
        var tables = GameTables.For(format);
        var forms = tables.Forms(species);
        if (forms.Count == 0)
            return null;
        var generation = Generations[format];
        var moves = GameMoves(forms.SelectMany(f => f.Moves.Concat(f.OlderMoves)).ToHashSet(), format);
        return await KitAsync(format, generation, species, name, forms, moves, tables.Items, tables.CanEvolve(species), ct);
    }

    private async Task<CompetitiveKit> KitAsync(string format, int generation, int species, string name, List<CompetitiveForm> forms,
        List<CompetitiveMove> moves, IEnumerable<string> items, bool canEvolve, CancellationToken ct)
    {
        var data = ShowdownData.Instance;
        var champions = format == Champions;
        var rules = Rules(format);
        var chart = await dex.GetTypeChartAsync(generation, ct);
        var itemRows = !rules.Items ? [] : items.Select(id => (Id: id, Text: data.Item(id, generation, champions)))
            .Where(i => i.Text is not null)
            .Select(i => new CompetitiveItem(i.Id, i.Text!.Value.Name, i.Text.Value.Effect))
            .OrderBy(i => i.Name, StringComparer.Ordinal).ToList();
        var abilities = forms.SelectMany(f => f.Abilities).Select(a => a.Id).Distinct()
            .Select(id => (Id: id, Text: data.Ability(id, generation, champions)))
            .Select(a => new CompetitiveAbilityText(a.Id, a.Text?.Name ?? $"#{a.Id}", a.Text?.Effect ?? "")).ToList();
        return new CompetitiveKit(format, generation, species, name, canEvolve, rules, forms, moves, itemRows, abilities, chart.Types, chart.Factors);
    }

    /// <summary>
    /// Mudanças da Gen 9 que o histórico do PokeAPI não tem (conferidas com o Showdown): os golpes de recuperar tinham
    /// 10 PP, e quatro golpes tinham outra força.
    /// </summary>
    private static (int? Power, int? Pp) BeforeGen9(MoveNumbers m, int generation) => generation > 8 ? (m.Power, m.Pp) : m.Id switch
    {
        105 or 135 or 156 or 208 or 303 or 355 or 659 => (m.Power, m.Id == 105 && generation < 4 ? 20 : 10),
        295 => (70, m.Pp),  // Luster Purge
        803 => (70, m.Pp),  // Grassy Glide
        817 => (80, m.Pp),  // Wicked Blow
        824 => (130, m.Pp), // Glacial Lance
        _ => (m.Power, m.Pp),
    };

    /// <summary>Até a Gen 3, físico ou especial vem do tipo do golpe.</summary>
    private static string ClassAt(MoveNumbers move, int generation)
    {
        if (move.Id == 594 && generation == 6)
            return "physical"; // Water Shuriken: especial só desde a Gen 7
        if (generation > 3 || move.Class == "status")
            return move.Class;
        return move.Type is "normal" or "fighting" or "flying" or "poison" or "ground" or "rock" or "bug" or "ghost" or "steel"
            ? "physical" : "special";
    }

    internal static int FormId(int pokemon, int species) => pokemon == species ? 0 : pokemon;

    /// <summary>As formas do formato de onde esta sai na batalha; a Mega sem "battleOnly" vem da forma de base.</summary>
    internal static List<int> From(ShowdownData.Forme forme, IReadOnlySet<string> present, int species)
    {
        var from = forme.BattleOnly ?? (forme.Mega && forme.Base is not null ? [forme.Base] : []);
        return [.. from.Where(present.Contains).Select(id => FormId(ShowdownData.Instance.Form(id)!.Pokemon, species))];
    }
}
