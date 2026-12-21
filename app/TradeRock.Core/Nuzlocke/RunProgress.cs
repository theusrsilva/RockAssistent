using System.Text.Json;
using TradeRock.Core.Dex;
using TradeRock.Core.GameData;
using TradeRock.Core.Games;
using TradeRock.Core.Storage;

namespace TradeRock.Core.Nuzlocke;

/// <summary>Dados da run como vão para a API (regras como objeto).</summary>
public sealed record RunInfo(
    Guid Id,
    string Name,
    string GameKey,
    string? Version,
    string? Starter,
    NuzlockeRules Rules,
    string Status,
    DateTimeOffset StartedAt,
    DateTimeOffset? EndedAt,
    string? CurrentAreaId);

/// <summary>
/// Pokémon da run como vai para a API. <see cref="Moves"/>: identificadores do PokeAPI. <see cref="IsStarter"/>: o inicial
/// que a run pôs sozinha (só usa a área quando ela é uma cidade). <see cref="Form"/>: posição da forma no PokeAPI (0 = a
/// padrão); <see cref="FormId"/>: o id do <c>pokemon</c> dela, para o sprite (null na padrão).
/// </summary>
public sealed record MonInfo(
    Guid Id,
    string AreaId,
    int Species,
    int Form,
    string? Nickname,
    int Level,
    string Status,
    string? DeathCause,
    DateTimeOffset CaughtAt,
    DateTimeOffset? DiedAt,
    IReadOnlyList<string> Moves,
    bool Shiny,
    bool IsStarter = false,
    int? FormId = null);

/// <summary>
/// Uma espécie que aparece na área, com os métodos, as versões e a faixa de nível juntados. <see cref="FormId"/>: id do
/// <c>pokemon</c> da forma, para o sprite (null na padrão).
/// </summary>
public sealed record SpeciesEncounterOption(
    int Species,
    int Form,
    string Name,
    IReadOnlyList<string> Methods,
    int MinLevel,
    int MaxLevel,
    IReadOnlyList<string> Versions,
    int? FormId = null);

/// <summary>
/// A tela da run. <see cref="CurrentArea"/>: a área atual (a primeira do jogo se a run ainda não mudou; null só se o
/// jogo não tem áreas). <see cref="LevelCap"/>: o do próximo chefe. <see cref="OverCap"/>: quem da equipe passou dele.
/// <see cref="Lost"/>: encontros perdidos (<c>missed</c> e <c>failed</c>). <see cref="VisitedAreas"/> e
/// <see cref="DefeatedBosses"/> servem ao cartão do chefe. <see cref="Steps"/>: a run etapa a etapa (<see cref="RunSteps"/>);
/// <see cref="CurrentStep"/>: o id da etapa aberta; <see cref="StepBoss"/>: a luta dela, quando é luta (time do inicial);
/// <see cref="OptionalBosses"/>: lutas que não dão o cap, mostradas na etapa da área atual.
/// </summary>
public sealed record RunView(
    RunInfo Run,
    GameArea? CurrentArea,
    BossBattle? NextBoss,
    int? LevelCap,
    IReadOnlyList<SpeciesEncounterOption> AreaEncounters,
    IReadOnlyList<TrainerBattle> AreaTrainers,
    bool TrainersAvailable,
    IReadOnlyList<MonInfo> Party,
    IReadOnlyList<MonInfo> Box,
    IReadOnlyList<MonInfo> Graveyard,
    IReadOnlyList<MonInfo> OverCap,
    IReadOnlyList<MonInfo> Lost,
    IReadOnlyList<string> DefeatedBosses,
    IReadOnlyList<string> VisitedAreas,
    IReadOnlyList<RunStep> Steps,
    string? CurrentStep,
    BossBattle? StepBoss,
    IReadOnlyList<BossBattle> OptionalBosses);

/// <summary>Linha da lista de runs.</summary>
public sealed record RunSummary(
    Guid Id,
    string Name,
    string GameKey,
    string? Version,
    string Status,
    DateTimeOffset StartedAt,
    DateTimeOffset? EndedAt,
    string? CurrentAreaId,
    int PartyCount,
    int DeadCount,
    int BossesDefeated);

/// <summary>Calcula a tela da run a partir da run, dos Pokémon, dos eventos e dos dados dos jogos.</summary>
public static class RunProgress
{
    internal static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static async Task<RunView> ComputeAsync(NuzlockeRun run, IReadOnlyList<NuzlockeMon> mons, IReadOnlyList<NuzlockeEvent> events,
        GameDataStore data, DexService dex, CancellationToken ct)
    {
        var areas = data.Areas(run.GameKey);
        var area = CurrentArea(areas, run.CurrentAreaId);
        var defeated = DefeatedBosses(events);
        var boss = NextBoss(data.Bosses(run.GameKey), defeated, run.Version, run.Starter);
        int? cap = boss is { LevelCap: > 0 } ? boss.LevelCap : null;

        var all = mons.OrderBy(m => m.CaughtAt).Select(Info)
            .Select(m => m.Form > 0 && DexDatabase.ResourceExists ? m with { FormId = dex.FormPokemonId(m.Species, m.Form) } : m).ToList();
        var party = all.Where(m => m.Status == NuzlockeStatus.Party).ToList();
        var trainersAvailable = data.GamesWithTrainers.Contains(run.GameKey);
        var trainers = area is null || !trainersAvailable
            ? []
            : data.Trainers(run.GameKey).Where(t => t.Area == area.Id && InVersion(t.Versions, run.Version)).ToList();
        var encounters = area is null ? [] : await AreaEncountersAsync(run.GameKey, run.Version, area, data, dex, ct);

        var visited = new List<string>();
        void Visit(string? id)
        {
            if (id is not null && !visited.Contains(id))
                visited.Add(id);
        }
        Visit(areas.MinBy(a => a.Order)?.Id);
        foreach (var e in events.OrderBy(e => e.At).Where(e => e.Kind == NuzlockeEvents.AreaChanged))
            Visit(Read(e, "areaId"));
        foreach (var m in all)
            Visit(m.AreaId);
        Visit(area?.Id);

        var slots = await RunSteps.BuildAsync(run, data, dex, ct);
        var current = RunSteps.Current(slots, events, run.CurrentAreaId);
        var steps = RunSteps.Steps(slots, current, defeated, mons);
        var slot = slots.FirstOrDefault(s => RunSteps.IdOf(s) == current);
        var optional = slots.FirstOrDefault(s => s.Area is not null && s.Area.Id == area?.Id)?.OptionalBosses ?? [];

        return new RunView(
            RunInfo(run),
            area,
            boss,
            cap,
            encounters,
            trainers,
            trainersAvailable,
            party,
            all.Where(m => m.Status == NuzlockeStatus.Box).ToList(),
            all.Where(m => m.Status == NuzlockeStatus.Dead).OrderBy(m => m.DiedAt).ToList(),
            OverCap(party, cap),
            all.Where(m => m.Status is NuzlockeStatus.Missed or NuzlockeStatus.Failed).ToList(),
            defeated,
            visited,
            steps,
            current,
            slot?.Boss,
            optional);
    }

    /// <summary>A área com o id dado, senão a primeira do jogo (menor <c>Order</c>).</summary>
    public static GameArea? CurrentArea(IReadOnlyList<GameArea> areas, string? areaId) =>
        areas.FirstOrDefault(a => a.Id == areaId) ?? areas.MinBy(a => a.Order);

    /// <summary>
    /// O chefe de menor <c>Order</c> ainda não vencido entre os que dão o cap (sem <see cref="BossBattle.Optional"/> e com
    /// <see cref="BossBattle.Cap"/>, que o <c>GameDataStore</c> preenche). Com versão escolhida, só os chefes dela (os sem
    /// <c>Versions</c> valem para todas); sem versão, todos. Com inicial, o time (e o cap) da variante dele, quando
    /// a batalha tem uma (<see cref="BossBattle.ForStarter"/>); sem, o time padrão.
    /// </summary>
    public static BossBattle? NextBoss(IReadOnlyList<BossBattle> bosses, IReadOnlyCollection<string> defeated, string? version,
        string? starter = null) =>
        bosses.Where(b => b is { Optional: false, Cap: not false } && !defeated.Contains(b.Id) && InVersion(b.Versions, version))
            .MinBy(b => b.Order)?.ForStarter(starter);

    /// <summary>Quem da equipe está acima do cap (sem cap, ninguém).</summary>
    public static IReadOnlyList<MonInfo> OverCap(IReadOnlyList<MonInfo> party, int? cap) =>
        cap is { } c ? party.Where(m => m.Level > c).ToList() : [];

    public static RunInfo RunInfo(NuzlockeRun run) => new(run.Id, run.Name, run.GameKey, run.Version, run.Starter, Rules(run), run.Status,
        run.StartedAt, run.EndedAt, run.CurrentAreaId);

    public static NuzlockeRules Rules(NuzlockeRun run) =>
        JsonSerializer.Deserialize<NuzlockeRules>(run.RulesJson, Json) ?? NuzlockeRules.Default;

    public static MonInfo Info(NuzlockeMon m) => new(m.Id, m.AreaId, m.Species, m.Form, m.Nickname, m.Level, m.Status,
        m.DeathCause, m.CaughtAt, m.DiedAt, JsonSerializer.Deserialize<List<string>>(m.MovesJson, Json) ?? [], m.Shiny, m.IsStarter);

    /// <summary>Chefes vencidos, na ordem da vitória: as vitórias menos as desfeitas depois (<c>boss_undone</c>).</summary>
    public static IReadOnlyList<string> DefeatedBosses(IReadOnlyList<NuzlockeEvent> events)
    {
        var defeated = new List<string>();
        foreach (var e in events.OrderBy(e => e.At))
        {
            if (e.Kind is not (NuzlockeEvents.BossDefeated or NuzlockeEvents.BossUndone) || Read(e, "bossId") is not { } id)
                continue;
            defeated.Remove(id);
            if (e.Kind == NuzlockeEvents.BossDefeated)
                defeated.Add(id);
        }
        return defeated;
    }

    internal static string? ReadString(NuzlockeEvent e, string property) => Read(e, property);

    /// <summary>Vale na versão? (sem versão escolhida ou sem lista = vale.)</summary>
    public static bool InVersion(IReadOnlyList<string>? versions, string? version) =>
        version is null || versions is null || versions.Contains(version);

    private static string? Read(NuzlockeEvent e, string property)
    {
        using var doc = JsonDocument.Parse(e.Json);
        return doc.RootElement.TryGetProperty(property, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
    }

    /// <summary>
    /// Encontros da área, uma linha por espécie e forma: os nossos (<c>assets/data/encounters</c>) e os do PokeAPI pelo
    /// <c>PokeApiLocationId</c> da área, juntados pela regra de <see cref="EncounterSources"/>, nas versões do jogo (ou só
    /// na escolhida).
    /// </summary>
    internal static async Task<IReadOnlyList<SpeciesEncounterOption>> AreaEncountersAsync(string gameKey, string? version, GameArea area,
        GameDataStore data, DexService dex, CancellationToken ct)
    {
        var rows = new List<(int Species, int Form, string Method, int Min, int Max, IReadOnlyList<string> Versions)>();
        foreach (var e in data.Encounters(gameKey).Where(e => e.Area == area.Id))
            rows.Add((e.Species, e.Form, e.Method, e.MinLevel, e.MaxLevel, e.Versions));
        var ownOnly = EncounterSources.OwnOnly(gameKey) && data.Encounters(gameKey).Count > 0;
        if (!ownOnly && area.PokeApiLocationId is { } location && DexDatabase.ResourceExists)
        {
            var keep = EncounterSources.PokeApiFilter(gameKey, data);
            foreach (var e in await dex.LocationEncountersAsync(location, gameKey, ct))
                if (keep(location, e.Version, e.Method, e.Species))
                    rows.Add((e.Species, e.Form, e.Method, e.MinLevel, e.MaxLevel, [e.Version]));
        }

        var order = GameVersions.ByKey(gameKey).PokeApiVersions.ToList();
        return rows
            .Select(r => r with { Versions = version is null ? r.Versions : r.Versions.Where(v => v == version).ToList() })
            .Where(r => r.Versions.Count > 0)
            .GroupBy(r => (r.Species, r.Form))
            .Select(g => new SpeciesEncounterOption(
                g.Key.Species,
                g.Key.Form,
                (DexDatabase.ResourceExists ? dex.SpeciesName(g.Key.Species) : null) ?? $"#{g.Key.Species}",
                g.Select(r => r.Method).Distinct().ToList(),
                g.Min(r => r.Min),
                g.Max(r => r.Max),
                g.SelectMany(r => r.Versions).Distinct().OrderBy(v => order.IndexOf(v) is var i and >= 0 ? i : int.MaxValue).ToList(),
                g.Key.Form > 0 && DexDatabase.ResourceExists ? dex.FormPokemonId(g.Key.Species, g.Key.Form) : null))
            .OrderBy(o => o.Species)
            .ThenBy(o => o.Form)
            .ToList();
    }
}
