using System.Text.Json.Serialization;

namespace TradeRock.Core.Dex;

/// <summary>
/// Um jeito de evoluir num jogo, em partes (a tela monta a frase nos locales). <see cref="Method"/>: <c>level</c>,
/// <c>trade</c>, <c>item</c>, ou um especial (<c>shed</c>, <c>spin</c>, <c>critical_hits</c>, <c>damage_taken</c>,
/// <c>recoil</c>, <c>tower_darkness</c>, <c>tower_waters</c>, <c>walk</c>, <c>union_circle</c>, <c>in_battle</c>,
/// <c>coins</c>, <c>defeat_bisharp</c>, <c>use_move</c>, <c>agile_move</c>, <c>strong_move</c>). O que não vale fica nulo.
/// Nomes de itens, golpes e lugares em inglês.
/// </summary>
/// <param name="Time"><c>day</c>, <c>night</c>, <c>dusk</c> ou <c>full_moon</c>.</param>
/// <param name="Friendship">Amizade mínima (0 a 255) no jogo.</param>
/// <param name="Affection">Corações de afeição (Gen 6 e 7).</param>
/// <param name="Stats"><c>attack_higher</c>, <c>defense_higher</c> ou <c>equal</c>.</param>
/// <param name="Place"><c>moss_rock</c>, <c>ice_rock</c>, <c>magnetic_field</c>, <c>summit</c>,
/// <c>stone_arch</c>, <c>bridge</c> ou <c>daisy_oak</c> (as massagens que sobem a Beleza no HGSS).</param>
/// <param name="Locations">Onde fica o <paramref name="Place"/> no jogo.</param>
/// <param name="Count">Vezes, passos, moedas ou HP do método especial.</param>
/// <param name="Version">Só nesta versão do par (<c>sun</c>).</param>
/// <param name="Chance"><c>half</c> (metade para cada lado) ou <c>rare</c> (1 em 100).</param>
/// <param name="NationalDex">Só depois da National Dex.</param>
/// <param name="Menu">Arceus e Z-A: não precisa subir de nível, evolui pelo menu da equipe quando a condição vale.</param>
/// <param name="ItemId">Id de <paramref name="Item"/> na Pokédex (<c>/pokedex/item/{id}</c>); o mesmo para o segurado.</param>
public sealed record EvolutionWay(
    string Method,
    int? Level = null,
    string? Item = null,
    string? HeldItem = null,
    string? Time = null,
    string? Gender = null,
    string? Move = null,
    string? MoveType = null,
    int? Friendship = null,
    int? Affection = null,
    int? Beauty = null,
    string? Stats = null,
    string? PartySpecies = null,
    string? PartyType = null,
    string? TradeFor = null,
    bool Rain = false,
    bool UpsideDown = false,
    string? Place = null,
    IReadOnlyList<string>? Locations = null,
    int? Count = null,
    string? Version = null,
    string? Nature = null,
    string? Chance = null,
    bool NeedsBall = false,
    bool NationalDex = false,
    bool Menu = false,
    int? ItemId = null,
    int? HeldItemId = null)
{
    /// <summary>Igualdade pelo conteúdo (a lista de lugares entra pelo valor; os ids vêm dos nomes).</summary>
    [JsonIgnore]
    internal string Key => (this with { Locations = null, ItemId = null, HeldItemId = null }) + "|" + string.Join(",", Locations ?? []);
}

/// <summary>Como a evolução acontece em outros jogos (os que têm as mesmas regras, juntos).</summary>
public sealed record EvolutionElsewhere(IReadOnlyList<string> Games, IReadOnlyList<EvolutionWay> Ways);
