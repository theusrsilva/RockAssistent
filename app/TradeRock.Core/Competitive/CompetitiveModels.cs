namespace TradeRock.Core.Competitive;

/// <summary>Como os atributos são treinados e calculados no formato (a conta em si fica no frontend, <c>lib/competitive</c>).</summary>
public enum StatSystem
{
    /// <summary>Gens 1 e 2: DVs (0–15) e Stat Exp, sem natureza.</summary>
    Classic,

    /// <summary>Da Gen 3 em diante: EVs, IVs e natureza.</summary>
    Modern,

    /// <summary>Let's Go: AVs (0–200) somados no fim, IVs e natureza.</summary>
    Awakening,

    /// <summary>Legends: Arceus: níveis de esforço (0–10) e natureza.</summary>
    Effort,

    /// <summary>Champions: 66 pontos (até 32 por atributo), sem IVs, sempre no nível 50.</summary>
    Champions,
}

/// <summary>O que dá para escolher no formato. <paramref name="PointsTotal"/> nulo = sem limite de soma.</summary>
public sealed record CompetitiveRules(StatSystem Stats, int? FixedLevel, int PointsPerStat, int? PointsTotal, int IvMax,
    bool Natures, bool Abilities, bool Items, bool Shiny, bool Genders, bool Tera, bool Dynamax, bool Pp);

/// <summary>Um formato do seletor. <paramref name="Available"/> = a espécie existe nele.</summary>
public sealed record CompetitiveFormat(string Key, int Generation, bool Available);

/// <param name="Id">Id da habilidade (o mesmo no PKHeX, no PokeAPI e no Showdown).</param>
public sealed record CompetitiveAbility(int Id, bool Hidden);

/// <summary>Uma forma da espécie no formato.</summary>
/// <param name="FormId">0 = a forma padrão; senão, o pokemon do PokeAPI (o mesmo da Pokédex e dos sprites).</param>
/// <param name="Stats">HP, Ataque, Defesa, Ataque Especial, Defesa Especial, Velocidade.</param>
/// <param name="Genders"><c>male</c> e <c>female</c>; vazio = sem gênero.</param>
/// <param name="Moves">Golpes que ela aprende no formato (ids nacionais).</param>
/// <param name="OlderMoves">Só vindo transferida de um jogo mais antigo.</param>
/// <param name="Items">Itens que a forma exige (pedra da Mega, prato do Arceus...); basta um deles.</param>
/// <param name="From">Formas de onde ela vem só na batalha (Mega, Aegislash em ataque...); vazio = dá para montar direto.</param>
public sealed record CompetitiveForm(int FormId, string Key, string Name, IReadOnlyList<string> Types, IReadOnlyList<int> Stats,
    IReadOnlyList<CompetitiveAbility> Abilities, IReadOnlyList<string> Genders, IReadOnlyList<int> Moves,
    IReadOnlyList<int> OlderMoves, IReadOnlyList<string> Items, bool Mega, IReadOnlyList<int> From, bool Gigantamax);

public sealed record CompetitiveMove(int Id, string Name, string Type, string Class, int? Power, int? Accuracy, int? Pp,
    int Priority, string Effect);

public sealed record CompetitiveItem(string Id, string Name, string Effect);

public sealed record CompetitiveAbilityText(int Id, string Name, string Effect);

/// <summary>Uma forma que se monta direto num formato, para a busca. <paramref name="Key"/> = id do Showdown.</summary>
public sealed record CompetitiveSpecies(int SpeciesId, int FormId, string Key, string Name);

/// <summary>Todo golpe e habilidade que existe no formato, para o que é importado de fora da lista da espécie.</summary>
public sealed record CompetitiveCatalog(IReadOnlyList<CompetitiveMove> Moves, IReadOnlyList<CompetitiveAbilityText> Abilities);

/// <summary>Tudo o que a aba Competitivo precisa para montar a espécie num formato.</summary>
/// <param name="CanEvolve">Ainda evolui no formato (o Eviolite só funciona assim).</param>
/// <param name="TypeChart">Atacante → defensor → fator, como na Pokédex, da geração do formato.</param>
public sealed record CompetitiveKit(string Format, int Generation, int SpeciesId, string SpeciesName, bool CanEvolve, CompetitiveRules Rules,
    IReadOnlyList<CompetitiveForm> Forms, IReadOnlyList<CompetitiveMove> Moves, IReadOnlyList<CompetitiveItem> Items,
    IReadOnlyList<CompetitiveAbilityText> Abilities, IReadOnlyList<string> Types,
    IReadOnlyDictionary<string, IReadOnlyDictionary<string, double>> TypeChart);
