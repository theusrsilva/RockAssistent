using System.Collections.Concurrent;
using System.Runtime.CompilerServices;
using TradeRock.Core.Dex;
using TradeRock.Core.GameData;
using TradeRock.Core.Storage;

namespace TradeRock.Core.Nuzlocke;

/// <summary>
/// Uma etapa da run. <see cref="Kind"/>: <c>area</c> (decidir o encontro da área) ou <c>boss</c> (luta que dá o level
/// cap). <see cref="Id"/>: <c>area:&lt;id&gt;</c> ou <c>boss:&lt;id&gt;</c>. <see cref="LevelCap"/>: só nas lutas (com o
/// time do inicial da run). <see cref="Done"/>: área com encontro decidido (captura, perda ou sem encontro; o encontro
/// pulado por cláusula não conta), área sem encontros já deixada para trás, ou luta vencida.
/// </summary>
/// <remarks>Nas lutas, <see cref="Sprite"/> é o sprite do treinador (D43) e <see cref="Species"/> o primeiro Pokémon do time,
/// que a tela mostra quando não há sprite (lutas contra Pokémon).</remarks>
public sealed record RunStep(string Id, string Kind, string RefId, string Name, string? Location, int? LevelCap, bool Done,
    string? Sprite = null, int? Species = null);

/// <summary>
/// A run etapa a etapa (D42). As áreas seguem o <c>order</c>; cada luta que dá o cap entra logo antes da área em cujo
/// <c>bosses_before</c> ela está (a primeira área depois da luta), e as que não estão em nenhum vão para o fim, pelo
/// <c>order</c>. Áreas sem encontro e sem treinador não viram etapa. As lutas opcionais não são etapa: ficam na etapa de
/// área anterior a elas.
/// </summary>
public static class RunSteps
{
    public const string AreaKind = "area";
    public const string BossKind = "boss";

    public static string AreaStepId(string areaId) => $"{AreaKind}:{areaId}";
    public static string BossStepId(string bossId) => $"{BossKind}:{bossId}";

    /// <summary>Esqueleto das etapas: (área ou chefe) na ordem, antes de saber o que foi feito.</summary>
    internal sealed record Slot(GameArea? Area, BossBattle? Boss, IReadOnlyList<BossBattle> OptionalBosses, bool HasEncounters);

    internal static IReadOnlyList<Slot> Build(IReadOnlyList<GameArea> areas, IReadOnlyList<BossBattle> bosses, string? version,
        string? starter, IReadOnlySet<string> areasWithEncounters, IReadOnlySet<string> areasWithTrainers)
    {
        var inVersion = bosses.Where(b => RunProgress.InVersion(b.Versions, version)).Select(b => b.ForStarter(starter)).ToList();
        var ordered = areas.OrderBy(a => a.Order).ToList();
        var areaOf = new Dictionary<string, string>();
        foreach (var a in ordered)
            foreach (var id in a.BossesBefore)
                areaOf.TryAdd(id, a.Id);

        var slots = new List<Slot>();
        var pendingOptional = new List<BossBattle>();
        foreach (var a in ordered)
        {
            var here = inVersion.Where(b => areaOf.GetValueOrDefault(b.Id) == a.Id).OrderBy(b => b.Order).ToList();
            // A luta opcional aconteceu antes desta área: fica na etapa de área anterior (ou nesta, se for a primeira).
            var optional = here.Where(b => b.Optional).ToList();
            var lastArea = slots.FindLastIndex(s => s.Area is not null);
            if (lastArea >= 0)
                slots[lastArea] = slots[lastArea] with { OptionalBosses = [.. slots[lastArea].OptionalBosses, .. optional] };
            else
                pendingOptional.AddRange(optional);

            slots.AddRange(here.Where(b => !b.Optional).Select(b => new Slot(null, b, [], false)));
            var hasEncounters = areasWithEncounters.Contains(a.Id);
            if (hasEncounters || areasWithTrainers.Contains(a.Id))
            {
                slots.Add(new Slot(a, null, pendingOptional.ToList(), hasEncounters));
                pendingOptional.Clear();
            }
        }

        var orphans = inVersion.Where(b => !areaOf.ContainsKey(b.Id)).OrderBy(b => b.Order).ToList();
        slots.AddRange(orphans.Where(b => !b.Optional).Select(b => new Slot(null, b, [], false)));
        var lastSlot = slots.FindLastIndex(s => s.Area is not null);
        var leftover = pendingOptional.Concat(orphans.Where(b => b.Optional)).ToList();
        if (leftover.Count > 0 && lastSlot >= 0)
            slots[lastSlot] = slots[lastSlot] with { OptionalBosses = [.. slots[lastSlot].OptionalBosses, .. leftover] };
        return slots;
    }

    /// <summary>Id da etapa de cada esqueleto.</summary>
    internal static string IdOf(Slot s) => s.Area is { } a ? AreaStepId(a.Id) : BossStepId(s.Boss!.Id);

    /// <summary>
    /// A etapa atual: a última escolhida (evento <c>step_changed</c>) que ainda existe; senão a da área atual (runs de
    /// antes das etapas); senão a primeira.
    /// </summary>
    internal static string? Current(IReadOnlyList<Slot> slots, IReadOnlyList<NuzlockeEvent> events, string? currentAreaId)
    {
        var ids = slots.Select(IdOf).ToHashSet();
        var chosen = events.Where(e => e.Kind == NuzlockeEvents.StepChanged).OrderBy(e => e.At)
            .Select(e => RunProgress.ReadString(e, "stepId")).LastOrDefault(id => id is not null && ids.Contains(id));
        if (chosen is not null)
            return chosen;
        if (currentAreaId is not null && ids.Contains(AreaStepId(currentAreaId)))
            return AreaStepId(currentAreaId);
        return slots.Count > 0 ? IdOf(slots[0]) : null;
    }

    /// <summary>As etapas com o estado de cada uma.</summary>
    internal static IReadOnlyList<RunStep> Steps(IReadOnlyList<Slot> slots, string? current, IReadOnlyCollection<string> defeated,
        IReadOnlyList<NuzlockeMon> mons)
    {
        var decided = slots.Where(s => s.Area is not null)
            .Where(s => mons.Any(m => m.AreaId == s.Area!.Id && NuzlockeStore.UsesArea(m, s.Area))).Select(s => s.Area!.Id).ToHashSet();
        var currentIndex = current is null ? -1 : slots.ToList().FindIndex(s => IdOf(s) == current);
        return slots.Select((s, i) => s.Area is { } a
                ? new RunStep(IdOf(s), AreaKind, a.Id, a.Name, null, null, decided.Contains(a.Id) || (!s.HasEncounters && i < currentIndex))
                : new RunStep(IdOf(s), BossKind, s.Boss!.Id, s.Boss.Name, s.Boss.Location, s.Boss.Cap == false ? null : s.Boss.LevelCap, defeated.Contains(s.Boss.Id),
                    s.Boss.Sprite, s.Boss.Party.Count > 0 ? s.Boss.Party[0].Species : null))
            .ToList();
    }

    /// <summary>A etapa seguinte à dada (null na última ou se ela não existe).</summary>
    internal static string? After(IReadOnlyList<Slot> slots, string stepId)
    {
        var i = slots.ToList().FindIndex(s => IdOf(s) == stepId);
        return i >= 0 && i + 1 < slots.Count ? IdOf(slots[i + 1]) : null;
    }

    private static readonly ConditionalWeakTable<GameDataStore, ConcurrentDictionary<(string, string?), Lazy<Task<HashSet<string>>>>> Cache = new();

    /// <summary>
    /// Áreas do jogo com algum encontro (na versão, ou em qualquer uma sem versão). Os dados são embutidos: a conta é
    /// feita uma vez por jogo e versão.
    /// </summary>
    internal static Task<HashSet<string>> AreasWithEncountersAsync(string gameKey, string? version, GameDataStore data, DexService dex,
        CancellationToken ct)
    {
        var perStore = Cache.GetValue(data, _ => new());
        var lazy = perStore.GetOrAdd((gameKey, version), _ => new Lazy<Task<HashSet<string>>>(async () =>
        {
            var set = new HashSet<string>();
            foreach (var area in data.Areas(gameKey))
                if ((await RunProgress.AreaEncountersAsync(gameKey, version, area, data, dex, CancellationToken.None)).Count > 0)
                    set.Add(area.Id);
            return set;
        }));
        return lazy.Value.WaitAsync(ct);
    }

    internal static async Task<IReadOnlyList<Slot>> BuildAsync(NuzlockeRun run, GameDataStore data, DexService dex, CancellationToken ct)
    {
        var withEncounters = await AreasWithEncountersAsync(run.GameKey, run.Version, data, dex, ct);
        var withTrainers = data.Trainers(run.GameKey).Where(t => RunProgress.InVersion(t.Versions, run.Version)).Select(t => t.Area)
            .ToHashSet();
        return Build(data.Areas(run.GameKey), data.Bosses(run.GameKey), run.Version, run.Starter, withEncounters, withTrainers);
    }
}
