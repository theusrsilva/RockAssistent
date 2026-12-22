using System.Text.Json;
using System.Text.Json.Serialization;

namespace TradeRock.Core.Competitive;

/// <summary>
/// Os dados do Pokémon Showdown embutidos (<c>assets/competitive/showdown.json</c>, de <c>scripts/build-competitive.py</c>):
/// o que existe no Pokémon Champions, o nome de cada forma e o efeito curto dos golpes, itens e habilidades.
/// </summary>
internal sealed class ShowdownData
{
    private static readonly Lazy<ShowdownData> Lazy = new(Load);

    public static ShowdownData Instance => Lazy.Value;

    private readonly Dictionary<string, Forme> _formes;
    private readonly ILookup<int, Forme> _bySpecies;
    private readonly File _file;

    private ShowdownData(File file)
    {
        _file = file;
        _formes = file.Formes.ToDictionary(f => f.Id);
        _bySpecies = file.Formes.ToLookup(f => f.Num);
        Champions = file.Champions.Species.ToLookup(s => _formes[s.Id].Num);
        ChampionsItems = file.Champions.Items.ToHashSet();
    }

    public ILookup<int, ChampionsSpecies> Champions { get; }
    public IReadOnlySet<string> ChampionsItems { get; }
    public IReadOnlyDictionary<int, JsonElement[]> ChampionsMoves => _file.Champions.Moves;

    public Forme? Form(string id) => _formes.GetValueOrDefault(id);

    /// <summary>A forma padrão da espécie (sem forma de base).</summary>
    public Forme? Default(int species) => _bySpecies[species].FirstOrDefault(f => f.Base is null);

    public (string Name, string Effect)? Move(int id, int generation, bool champions = false) => Read(_file.Moves, id, generation, champions);
    public (string Name, string Effect)? Item(string id, int generation, bool champions = false) => Read(_file.Items, id, generation, champions);
    public (string Name, string Effect)? Ability(int id, int generation, bool champions = false) => Read(_file.Abilities, id, generation, champions);

    public IReadOnlyList<CompetitiveAbilityText> AllAbilities(int generation, bool champions) =>
        [.. _file.Abilities.Keys.Select(id => (Id: id, Text: Ability(id, generation, champions)!.Value))
            .Select(a => new CompetitiveAbilityText(a.Id, a.Text.Name, a.Text.Effect))];

    /// <summary>O id do Showdown de um nome: só letras e números, em minúsculas.</summary>
    public static string Slug(string name) => new([.. name.ToLowerInvariant().Where(c => c is (>= 'a' and <= 'z') or (>= '0' and <= '9'))]);

    /// <summary>[nome, efeito, {geração: efeito}]: a chave N vale para os jogos até a geração N; "c" é o Champions.</summary>
    private static (string, string)? Read<TKey>(Dictionary<TKey, JsonElement[]> table, TKey key, int generation, bool champions) where TKey : notnull
    {
        if (!table.TryGetValue(key, out var row))
            return null;
        var effect = row[1].GetString()!;
        if (row.Length > 2)
        {
            if (champions)
                effect = row[2].TryGetProperty("c", out var c) ? c.GetString()! : effect;
            else
                for (var g = generation; g <= 9; g++)
                    if (row[2].TryGetProperty(g.ToString(System.Globalization.CultureInfo.InvariantCulture), out var old))
                    {
                        effect = old.GetString()!;
                        break;
                    }
        }
        return (row[0].GetString()!, effect);
    }

    private static ShowdownData Load()
    {
        using var stream = typeof(ShowdownData).Assembly.GetManifestResourceStream("competitive/showdown.json")
            ?? throw new InvalidOperationException("Falta o recurso competitive/showdown.json (scripts/build-competitive.py).");
        return new ShowdownData(JsonSerializer.Deserialize<File>(stream, JsonSerializerOptions.Web)!);
    }

    /// <param name="Pokemon">Pokemon do PokeAPI (o id da forma na Pokédex).</param>
    /// <param name="Items">Itens que a forma exige.</param>
    internal sealed record Forme(string Id, string Name, int Num, int Pokemon, string? Base, string[]? Items, bool Mega, string[]? BattleOnly);

    internal sealed record ChampionsSpecies(string Id, int Pokemon, string[] Types, int[] Stats, Dictionary<string, int> Abilities,
        string? Gender, int[] Moves);

    private sealed record ChampionsFile(ChampionsSpecies[] Species, Dictionary<int, JsonElement[]> Moves, string[] Items);

    private sealed record File(ChampionsFile Champions, Forme[] Formes, Dictionary<int, JsonElement[]> Moves,
        Dictionary<string, JsonElement[]> Items, Dictionary<int, JsonElement[]> Abilities);
}
