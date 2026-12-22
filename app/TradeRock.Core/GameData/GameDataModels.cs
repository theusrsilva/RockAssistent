namespace TradeRock.Core.GameData;

// Dados dos jogos embutidos em assets/data (JSON em snake_case). Cada arquivo tem "source" (URLs e decompilações
// consultadas) e "items"; os mapas têm "region", "grid", "terrain", "places", "routes" e "unmapped" no lugar de "items".

/// <summary>Um método de caça de shiny. As odds são o denominador: 4096 quer dizer 1/4096.</summary>
/// <remarks>
/// <para><c>Odds</c> de um modificador ou degrau é a odd do método só com ele (o valor para mostrar sozinho).</para>
/// <para>Para combinar modificadores, use as rolagens: com <see cref="BaseRolls"/> e <see cref="RollOdds"/>
/// preenchidos, a odd final é <c>1 / (1 - (1 - 1/RollOdds)^(BaseRolls + Σ Rolls))</c>, com a soma das
/// <c>Rolls</c> dos toggles ligados e do degrau escolhido de cada <c>steps</c> (<see cref="Hunts.ShinyOdds.FromRolls"/>).</para>
/// <para>Método com <see cref="BaseRolls"/> nulo não segue rolagens (Ovo Estranho, Dynamax Adventure, Ultra
/// Wormhole, Tera Raid, Poké Radar, DexNav...): mostre a <c>Odds</c> do modificador ou degrau como está e
/// <b>nunca combine</b>. Num método com rolagens, todo modificador e degrau tem <c>Rolls</c>.</para>
/// </remarks>
public sealed record ShinyMethod(
    string Id,
    string Name,
    string NameEn,
    string Description,
    double BaseOdds,
    int? BaseRolls,
    double? RollOdds,
    IReadOnlyList<ShinyModifier> Modifiers,
    IReadOnlyList<string> Games,
    string? Notes,
    bool Verified);

/// <summary>
/// Modificador: <c>toggle</c> (liga/desliga, com <see cref="Odds"/>) ou <c>steps</c> (degraus).
/// <see cref="Rolls"/>: rolagens a mais sobre a base (só toggle). <see cref="Counter"/>: o <c>steps</c> que segue o
/// contador da hunt (no máximo um por método). <see cref="Games"/>: jogos em que vale (nulo = todos os do método).
/// </summary>
public sealed record ShinyModifier(
    string Id,
    string Name,
    string NameEn,
    string Kind,
    IReadOnlyList<ShinyStep>? Steps,
    double? Odds,
    int? Rolls,
    bool Counter,
    IReadOnlyList<string>? Games);

/// <summary>
/// Um degrau de um modificador (contagem de <see cref="Min"/> até <see cref="Max"/>; sem máximo = em diante).
/// <see cref="Rolls"/>: rolagens a mais sobre a base.
/// </summary>
public sealed record ShinyStep(string Label, int Min, int? Max, double Odds, int? Rolls);

/// <summary>Batalha importante (líder, rival, equipe do mal, Elite 4, campeão).</summary>
/// <remarks>
/// <para><see cref="Versions"/>: versões do PokeAPI em que a batalha existe (ex.: <c>["ruby"]</c>); nulo = todas as do jogo.</para>
/// <para><see cref="Variants"/>: times que dependem do inicial escolhido pelo jogador (rivais, alguns amigos e campeões).
/// <see cref="Party"/> e <see cref="LevelCap"/> continuam como o time padrão (o que aparece sem inicial escolhido).
/// Nulo ou ausente no JSON = um time só. Use <see cref="ForStarter"/> para o time de uma run.</para>
/// <para><see cref="Optional"/>: luta que não dá o level cap (revanche, pós-jogo, luta extra). As outras seguem a divisão
/// de lutas grandes do nuzlocketracker.org (D42).</para>
/// <para><see cref="Cap"/>: se a luta dá o level cap do Nuzlocke. No JSON só aparece para mudar o padrão (o chefe principal da
/// equipe do mal ganha <c>true</c>); o <c>GameDataStore</c> preenche o valor de cada luta com <see cref="GivesCap"/>.</para>
/// <para><see cref="Sprite"/>: id do sprite do treinador em <c>trainer-sprites.json</c> (ex.: <c>nt/gs-falkner</c>); nulo nas
/// lutas contra Pokémon (Totem, Titan, Nobre, Mega Rogue...) e em quem não tem sprite: a tela mostra o primeiro Pokémon (D43).</para>
/// </remarks>
public sealed record BossBattle(
    string Id,
    string Kind,
    string Name,
    string? Title,
    string? Location,
    int Order,
    string? Badge,
    IReadOnlyList<BossPokemon> Party,
    int LevelCap,
    bool Verified,
    string? Notes,
    IReadOnlyList<string>? Versions,
    IReadOnlyList<BossVariant>? Variants = null,
    bool Optional = false,
    string? Sprite = null,
    bool? Cap = null)
{
    /// <summary>Jogos sem ginásio (Arceus e Legends Z-A): toda luta não opcional dá o cap.</summary>
    public static readonly IReadOnlySet<string> GamesWithoutGyms = new HashSet<string> { "pla", "za" };

    /// <summary>Tipos que dão o cap por padrão: líderes (e trials, kahunas), rivais, Elite 4 e campeão.</summary>
    public static readonly IReadOnlySet<string> CapKinds = new HashSet<string> { "gym", "rival", "elite", "champion" };

    /// <summary>
    /// Se a luta dá o level cap: opcional nunca; senão o <see cref="Cap"/> do JSON, se houver; senão pelo tipo
    /// (<see cref="CapKinds"/>), com todas valendo nos jogos sem ginásio. Lutas de história e comandantes da equipe do mal
    /// ficam na lista de etapas sem mexer no cap.
    /// </summary>
    public bool GivesCap(string gameKey) =>
        !Optional && (Cap ?? (CapKinds.Contains(Kind) || GamesWithoutGyms.Contains(gameKey)));

    /// <summary>A variante do inicial dado (identificador do PokeAPI); nula sem inicial ou sem variante dele.</summary>
    public BossVariant? VariantFor(string? starter) =>
        starter is null ? null : Variants?.FirstOrDefault(v => v.Starter == starter);

    /// <summary>
    /// A batalha com o time do inicial dado no lugar do padrão (e sem as variantes, que já foram escolhidas). Sem
    /// variante do inicial, a batalha como está.
    /// </summary>
    public BossBattle ForStarter(string? starter) =>
        VariantFor(starter) is { } v ? this with { Party = v.Party, LevelCap = v.LevelCap, Verified = v.Verified, Variants = null } : this;
}

/// <summary>
/// Time de um chefe para quem escolheu o inicial <see cref="Starter"/> (identificador do PokeAPI do inicial do
/// <b>jogador</b>, ex.: <c>chikorita</c>; ver <see cref="Games.GameStarters"/>). <see cref="LevelCap"/> = maior nível do time.
/// </summary>
public sealed record BossVariant(string Starter, IReadOnlyList<BossPokemon> Party, int LevelCap, bool Verified);

/// <summary>Pokémon de um time. Golpes com os identificadores do PokeAPI.</summary>
public sealed record BossPokemon(
    int Species,
    int Form,
    int Level,
    IReadOnlyList<string> Moves,
    string? Ability,
    string? Item,
    string? TeraType);

/// <summary>Treinador comum (não chefe) de uma área.</summary>
/// <remarks><see cref="Versions"/>: versões do PokeAPI em que o treinador existe (ex.: Team Magma só no Ruby); nulo = todas.
/// <see cref="Sprite"/>: sprite da classe (ou do personagem) em <c>trainer-sprites.json</c>; nulo = sem sprite (D43).</remarks>
public sealed record TrainerBattle(
    string Id,
    string Area,
    string Class,
    string Name,
    IReadOnlyList<BossPokemon> Party,
    bool Verified,
    IReadOnlyList<string>? Versions,
    string? Sprite = null);

/// <summary>
/// Um sprite de treinador embutido em <c>assets/sprites/trainers/&lt;id&gt;.png</c> (D43). <see cref="Id"/> começa pela
/// fonte: <c>nt/</c> (nuzlocketracker.org) ou <c>sd/</c> (Pokémon Showdown). <see cref="Author"/> e <see cref="Link"/>:
/// quem desenhou (fan art); nulos = sprite dos jogos.
/// </summary>
public sealed record TrainerSprite(string Id, string Source, string? Author, string? Link);

/// <summary>Uma área do jogo, em ordem de progressão.</summary>
public sealed record GameArea(
    string Id,
    string Name,
    string Kind,
    int Order,
    string? MapNode,
    int? PokeApiLocationId,
    IReadOnlyList<string> BossesBefore);

/// <summary>
/// Encontro escrito por nós (o PokeAPI não cobre tudo). <see cref="Alpha"/> só nos jogos Legends. <see cref="Supplement"/>:
/// a linha completa a área sem tirar as do PokeAPI (<see cref="EncounterSources"/>).
/// </summary>
public sealed record OwnEncounter(
    string Area,
    int Species,
    int Form,
    string Method,
    int MinLevel,
    int MaxLevel,
    string? Chance,
    string? Conditions,
    IReadOnlyList<string> Versions,
    bool Alpha,
    bool Verified,
    bool Supplement = false);

/// <summary>
/// Um item da Itemdex (D46), no jogo do arquivo. <see cref="Slug"/>: o identificador do PokeAPI, ou o nome em minúsculas
/// quando o PokeAPI não tem o item; <see cref="ItemId"/>: o id no PokeAPI (<c>dex.sqlite</c>); <see cref="PkhexIds"/>: os números do item
/// no jogo (o PKHeX separa versões do mesmo item, como as três metades de um objeto).
/// </summary>
/// <remarks>
/// <para><see cref="Status"/>: <c>normal</c>, <c>event</c> (só por distribuição) ou <c>unreleased</c> (está no jogo, mas não dá
/// para conseguir). <see cref="Price"/>: preço de compra no próprio jogo; nulo = não sabemos.</para>
/// <para><see cref="Verified"/>: os lugares vêm da decompilação do jogo ou de duas fontes. Sem lugar = <see cref="Locations"/>
/// vazio, e a tela avisa. <see cref="Holders"/>: selvagens que seguram o item, só onde o PKHeX não tem a tabela (Arceus, SV e Z-A).</para>
/// </remarks>
public sealed record GameItem(
    string Slug,
    string Name,
    int? ItemId,
    IReadOnlyList<int> PkhexIds,
    string Category,
    string Status,
    bool Verified,
    IReadOnlyList<ItemLocation> Locations,
    int? Price = null,
    IReadOnlyList<ItemHolder>? Holders = null);

/// <summary>
/// Um jeito de conseguir o item. <see cref="Area"/>: id da nossa área; <see cref="Place"/>: o ponto dentro dela (ou o lugar,
/// quando não temos a área), com o nome em inglês do jogo. <see cref="Method"/> e <see cref="Condition"/> são códigos com texto na
/// interface. <see cref="Cost"/>: preço na moeda do método (dinheiro, fichas, BP...). <see cref="Count"/>: quantos há ali.
/// <see cref="Versions"/>: versões do PokeAPI em que vale; nulo = todas as do jogo.
/// </summary>
public sealed record ItemLocation(
    string Method,
    string? Area = null,
    string? Place = null,
    string? Condition = null,
    int? Cost = null,
    int Count = 1,
    IReadOnlyList<string>? Versions = null);

/// <summary>Selvagem que segura o item. <see cref="Chance"/>: porcentagem; nula = não sabemos.</summary>
public sealed record ItemHolder(int Species, int Form, int? Chance = null);

/// <summary>
/// Mapa da região em estilo metrô (<c>assets/data/maps/&lt;região&gt;.json</c>; manual em
/// <c>.superpowers/sdd/2026-11-05-rockassistent/mapas-manual.md</c>). Coordenadas inteiras numa grade de
/// <see cref="MapGrid.Cols"/> × <see cref="MapGrid.Rows"/> (y para baixo). Lugares são pontos; rotas são linhas só
/// horizontais e verticais entre lugares. A área do jogo cai no lugar ou na rota de id <c>map_node ?? id</c>, ou fica em
/// <see cref="Unmapped"/> com o motivo.
/// </summary>
public sealed record MapGraph(
    string Region,
    MapGrid Grid,
    IReadOnlyList<MapTerrain> Terrain,
    IReadOnlyList<MapPlace> Places,
    IReadOnlyList<MapRoute> Routes,
    IReadOnlyList<MapUnmapped> Unmapped);

public sealed record MapGrid(int Cols, int Rows);

/// <summary>Área do fundo (<c>land</c>, <c>sea</c>, <c>mountain</c>, <c>sand</c>), desenhada na ordem do arquivo.</summary>
public sealed record MapTerrain(string Kind, IReadOnlyList<IReadOnlyList<double>> Polygon);

/// <summary>
/// Cidade (quadrado), lugar (círculo: caverna, floresta, ilha...) ou construção (quadrado pequeno). <see cref="Label"/>:
/// lado do rótulo (<c>n s e w ne nw se sw</c>); <see cref="LabelOffset"/>: ajuste fino [dx, dy] em unidades da grade.
/// <see cref="Games"/> nulo = todos os jogos da região.
/// </summary>
public sealed record MapPlace(
    string Id,
    string Name,
    string Kind,
    int X,
    int Y,
    string Label,
    IReadOnlyList<string>? Games,
    IReadOnlyList<double>? LabelOffset = null);

/// <summary>
/// Rota: linha grossa pelos pontos de <see cref="Path"/> (segmentos só horizontais ou verticais), com
/// <see cref="Number"/> escrito no maior segmento (nulo = sem etiqueta). Sem área com o mesmo id, é só uma ligação.
/// </summary>
public sealed record MapRoute(
    string Id,
    string Name,
    string? Number,
    bool Water,
    IReadOnlyList<IReadOnlyList<int>> Path,
    IReadOnlyList<string>? Games);

/// <summary>Área do jogo que fica fora do mapa (prédio sem lugar próprio, ilha de evento...), com o motivo.</summary>
public sealed record MapUnmapped(string Id, string Reason);

/// <summary>Formato de um arquivo de lista.</summary>
internal sealed record DataFile<T>(IReadOnlyList<string> Source, IReadOnlyList<T> Items);

/// <summary>Formato de um arquivo de mapa.</summary>
internal sealed record MapFile(
    IReadOnlyList<string> Source,
    string Region,
    MapGrid Grid,
    IReadOnlyList<MapTerrain> Terrain,
    IReadOnlyList<MapPlace> Places,
    IReadOnlyList<MapRoute> Routes,
    IReadOnlyList<MapUnmapped> Unmapped);

