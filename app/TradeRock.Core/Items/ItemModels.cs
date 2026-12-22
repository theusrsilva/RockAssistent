using TradeRock.Core.Dex;

namespace TradeRock.Core.Items;

/// <summary>
/// Um cartão da lista da Itemdex. <see cref="Located"/>: sabemos ao menos um lugar (ou um selvagem que segura) no jogo.
/// <see cref="Move"/> e <see cref="Type"/>: o golpe do TM no jogo. <see cref="Games"/>: jogos que têm o item, só na lista sem jogo.
/// <see cref="Sprite"/>: nome em <c>/api/sprites/items</c>; nulo = sem sprite.
/// </summary>
public sealed record ItemSummary(string Slug, string Name, string Category, string Status, bool Located, string? Sprite,
    string? Move = null, string? Type = null, IReadOnlyList<string>? Games = null);

/// <summary>
/// Texto do jogo sobre o item, em inglês. <see cref="Exact"/> falso: o PokeAPI não tem o texto deste jogo e este é o do
/// jogo mais próximo (<see cref="VersionGroup"/>).
/// </summary>
public sealed record ItemFlavor(string Text, string VersionGroup, bool Exact);

/// <summary>Lugar com o nome da nossa área; o resto é como em <see cref="GameData.ItemLocation"/>.</summary>
public sealed record ItemPlace(string Method, string? AreaId, string? Area, string? Place, string? Condition, int? Cost, int Count,
    IReadOnlyList<string>? Versions);

/// <summary>Selvagem que segura o item. <see cref="FormId"/>: id da forma na Pokédex; nulo na padrão. Chance nula = não sabemos.</summary>
public sealed record ItemHolderInfo(int SpeciesId, int? FormId, string Name, int? Chance);

/// <summary>Item que os selvagens de uma espécie seguram no jogo.</summary>
public sealed record HeldItem(string Slug, string Name, string? Sprite, int? Chance);

/// <summary>Quem evolui com o item no jogo, com os jeitos que pedem o item (os mesmos da ficha da Pokédex, D44).</summary>
public sealed record ItemEvolution(int FromId, int? FromFormId, string FromName, int ToId, int? ToFormId, string ToName, IReadOnlyList<EvolutionWay> Ways);

public sealed record ItemMachine(int MoveId, string Move, string Type, string? Class, int? Power, int? Accuracy, int? Pp);

/// <summary>
/// A ficha do item num jogo. <see cref="InGame"/> falso: o jogo não tem o item (a ficha mostra só o que é geral).
/// <see cref="Price"/>: preço no próprio jogo; <see cref="ReferencePrice"/>: o do PokeAPI, dos jogos mais novos, quando não temos o do jogo.
/// </summary>
public sealed record ItemPage(string Slug, int? ItemId, string Name, string? Category, string Status, bool InGame, bool Verified,
    string? Sprite, ItemFlavor? Flavor, string? Effect, int? Price, int? ReferencePrice, int? FlingPower, ItemMachine? Machine,
    IReadOnlyList<ItemPlace> Locations, IReadOnlyList<ItemHolderInfo> Holders, IReadOnlyList<ItemEvolution> Evolutions,
    IReadOnlyList<string> Games);
