using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using TradeRock.App.Api;
using TradeRock.App.Server;
using TradeRock.Core.Competitive;
using TradeRock.Core.Dex;
using TradeRock.Core.GameData;
using TradeRock.Core.Games;
using TradeRock.Core.Hunts;
using TradeRock.Core.Nuzlocke;
using TradeRock.Core.Storage;

namespace TradeRock.App.Sync;

public readonly record struct SyncKey(string Kind, string Key);

/// <summary>Uma hunt inteira (a chave do item é o id dela).</summary>
public sealed record HuntDoc(int Species, int Form, string Game, string Method, string Modifiers, int Count, long Elapsed,
    DateTimeOffset StartedAt, DateTimeOffset? EndedAt, bool Found, string? Notes);

/// <summary>Uma run inteira, com os Pokémon e os eventos: só faz sentido junta.</summary>
public sealed record RunDoc(string Name, string Game, string? Version, string? Starter, string Rules, string Status,
    DateTimeOffset StartedAt, DateTimeOffset? EndedAt, string? Area, List<RunMonDoc> Mons, List<RunEventDoc> Events);

public sealed record RunMonDoc(Guid Id, string Area, int Species, int Form, string? Nickname, int Level, string Status, bool Shiny,
    string? DeathCause, DateTimeOffset CaughtAt, DateTimeOffset? DiedAt, bool Starter, string Moves);

public sealed record RunEventDoc(Guid Id, DateTimeOffset At, string Kind, string Json);

/// <summary>Uma montagem da aba Competitivo (D48); <paramref name="Build"/> é o JSON dela.</summary>
public sealed record BuildDoc(int Species, int Form, string Format, string Name, string Build, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt);

/// <summary>
/// O que a sincronização (D47) lê e grava, para o dono atual: coleção, fixados, preferências, hunts, runs e
/// montagens do Competitivo. É a lista fechada do
/// que pode sair do PC: cofre, saves, prod.keys, logs, pastas e rádio não passam por aqui.
/// </summary>
public sealed class SyncData(TradeRockDb db, GameDataStore games, DexService dex)
{
    public const string Mark = "mark", Pins = "pins", Pref = "pref", Hunt = "hunt", Run = "run", Build = "build";

    /// <summary>Ordem de gravação: a preferência de uma hunt só entra se a hunt existir.</summary>
    public static readonly string[] Kinds = [Mark, Pins, Hunt, Run, Build, Pref];

    public const int MaxValueLength = 4_000_000;
    private const int MaxHunts = 5000, MaxRuns = 500, MaxMons = 2000, MaxEvents = 20_000, MaxEventLength = 8000;

    /// <summary>Formato do item: igual nos dois lados, para comparar texto com texto.</summary>
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    private Dictionary<string, DexMark> _marks = [];
    private Dictionary<Guid, ShinyHunt> _hunts = [];
    private Dictionary<Guid, NuzlockeRun> _runs = [];
    private Dictionary<Guid, CompetitiveBuild> _builds = []; // com as apagadas: apagar é lógico
    private Dictionary<string, (SettingEntry Row, Preference Value)> _prefs = [];

    public static string ToJson<T>(T value) => JsonSerializer.Serialize(value, Json);

    public static T? Parse<T>(string? json) where T : class
    {
        try
        {
            return json is null ? null : JsonSerializer.Deserialize<T>(json, Json);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    public async Task<Dictionary<SyncKey, string>> LoadAsync(CancellationToken ct)
    {
        var all = new Dictionary<SyncKey, string>();
        _marks = await db.DexMarks.ToDictionaryAsync(m => $"{m.Scope}/{m.SpeciesId}/{m.FormId}/{(m.Shiny ? 1 : 0)}", ct);
        foreach (var key in _marks.Keys)
            all[new(Mark, key)] = "true";

        var pinsKey = UserSettings.Key(DexEndpoints.PinsKey);
        if (await db.Settings.AsNoTracking().SingleOrDefaultAsync(s => s.Key == pinsKey, ct) is { } row
            && Parse<List<DexEndpoints.DexPin>>(row.Json) is { Count: > 0 } pins && DexEndpoints.ValidPins(pins))
            all[new(Pins, "")] = ToJson(pins);

        _hunts = await db.Hunts.ToDictionaryAsync(h => h.Id, ct);
        foreach (var h in _hunts.Values)
        {
            all[new(Hunt, h.Id.ToString())] = ToJson(new HuntDoc(h.Species, h.Form, h.GameKey, h.MethodId, h.ModifiersJson, h.Count,
                h.ElapsedSeconds, h.StartedAt, h.EndedAt, h.Found, h.Notes));
        }

        _runs = await db.NuzlockeRuns.ToDictionaryAsync(r => r.Id, ct);
        var ids = db.NuzlockeRuns.Select(r => r.Id);
        var mons = (await db.NuzlockeMons.AsNoTracking().Where(m => ids.Contains(m.RunId)).ToListAsync(ct)).ToLookup(m => m.RunId);
        var events = (await db.NuzlockeEvents.AsNoTracking().Where(e => ids.Contains(e.RunId)).ToListAsync(ct)).ToLookup(e => e.RunId);
        foreach (var r in _runs.Values)
        {
            all[new(Run, r.Id.ToString())] = ToJson(new RunDoc(r.Name, r.GameKey, r.Version, r.Starter, r.RulesJson, r.Status, r.StartedAt, r.EndedAt,
                r.CurrentAreaId,
                mons[r.Id].OrderBy(m => m.Id.ToString(), StringComparer.Ordinal).Select(m => new RunMonDoc(m.Id, m.AreaId, m.Species, m.Form, m.Nickname,
                    m.Level, m.Status, m.Shiny, m.DeathCause, m.CaughtAt, m.DiedAt, m.IsStarter, m.MovesJson)).ToList(),
                events[r.Id].OrderBy(e => e.Id.ToString(), StringComparer.Ordinal).Select(e => new RunEventDoc(e.Id, e.At, e.Kind, e.Json)).ToList()));
        }

        _builds = await db.CompetitiveBuilds.ToDictionaryAsync(b => b.Id, ct);
        foreach (var b in _builds.Values.Where(b => b.DeletedAt is null))
            all[new(Build, b.Id.ToString())] = ToJson(new BuildDoc(b.SpeciesId, b.FormId, b.Format, b.Name, b.BuildJson, b.CreatedAt, b.UpdatedAt));

        _prefs = await PreferenceStore.LoadAsync(db, ct);
        foreach (var (key, (_, value)) in _prefs)
        {
            if (PreferenceStore.IsSynced(key) && (PreferenceStore.HuntOf(key) is not { } hunt || _hunts.ContainsKey(hunt)))
                all[new(Pref, key)] = ToJson(value);
        }
        return all;
    }

    /// <summary>
    /// Grava um item (null apaga). Só entra o que passa em <see cref="CheckAsync"/>. O <c>SaveChanges</c> é de quem chama.
    /// </summary>
    public async Task WriteAsync(SyncKey key, string? json, DateTimeOffset now, CancellationToken ct)
    {
        switch (key.Kind)
        {
            case Mark:
                var mark = _marks.GetValueOrDefault(key.Key);
                if (json is null && mark is not null)
                {
                    db.DexMarks.Remove(mark);
                    _marks.Remove(key.Key);
                }
                else if (json is not null && mark is null)
                {
                    var parts = key.Key.Split('/');
                    db.DexMarks.Add(_marks[key.Key] = new DexMark
                    {
                        Scope = parts[0], SpeciesId = int.Parse(parts[1]), FormId = int.Parse(parts[2]), Shiny = parts[3] == "1", MarkedAt = now,
                    });
                }
                break;

            case Pins:
                await SetSettingAsync(UserSettings.Key(DexEndpoints.PinsKey), json, ct);
                break;

            case Pref:
                if (PreferenceStore.HuntOf(key.Key) is { } owner && !_hunts.ContainsKey(owner))
                    break; // a hunt foi apagada: a preferência não volta sozinha
                var value = json is null ? null : JsonSerializer.Deserialize<Preference>(json, Json);
                var saved = _prefs.GetValueOrDefault(key.Key).Row;
                if (value is null)
                {
                    if (saved is not null)
                        db.Settings.Remove(saved);
                    _prefs.Remove(key.Key);
                    break;
                }
                var row = PreferenceStore.Row(key.Key, value);
                await SetSettingAsync(row.Key, row.Json, ct);
                break;

            case Hunt:
                var huntId = Guid.Parse(key.Key);
                var hunt = _hunts.GetValueOrDefault(huntId);
                if (json is null)
                {
                    if (hunt is not null)
                        db.Hunts.Remove(hunt);
                    _hunts.Remove(huntId);
                    if (_prefs.Remove(PreferenceStore.HuntStep(huntId), out var step))
                        db.Settings.Remove(step.Row);
                    break;
                }
                var h = Parse<HuntDoc>(json)!;
                if (hunt is null)
                    db.Hunts.Add(_hunts[huntId] = hunt = new ShinyHunt { Id = huntId, GameKey = h.Game, MethodId = h.Method, ModifiersJson = h.Modifiers });
                (hunt.Species, hunt.Form, hunt.GameKey, hunt.MethodId, hunt.ModifiersJson) = (h.Species, h.Form, h.Game, h.Method, h.Modifiers);
                (hunt.Count, hunt.ElapsedSeconds, hunt.StartedAt, hunt.EndedAt, hunt.Found, hunt.Notes) =
                    (h.Count, h.Elapsed, h.StartedAt, h.EndedAt, h.Found, h.Notes);
                break;

            case Run:
                var runId = Guid.Parse(key.Key);
                var run = _runs.GetValueOrDefault(runId);
                await db.NuzlockeMons.Where(m => m.RunId == runId).ExecuteDeleteAsync(ct);
                await db.NuzlockeEvents.Where(e => e.RunId == runId).ExecuteDeleteAsync(ct);
                if (json is null)
                {
                    if (run is not null)
                        db.NuzlockeRuns.Remove(run);
                    _runs.Remove(runId);
                    var expanded = UserSettings.Key(PreferenceStore.Prefix + PreferenceStore.NuzlockeExpanded(runId));
                    await db.Settings.Where(s => s.Key == expanded).ExecuteDeleteAsync(ct);
                    break;
                }
                var r = Parse<RunDoc>(json)!;
                if (run is null)
                {
                    db.NuzlockeRuns.Add(_runs[runId] = run = new NuzlockeRun
                    {
                        Id = runId, Name = r.Name, GameKey = r.Game, RulesJson = r.Rules, Status = r.Status,
                    });
                }
                (run.Name, run.GameKey, run.Version, run.Starter, run.RulesJson) = (r.Name, r.Game, r.Version, r.Starter, r.Rules);
                (run.Status, run.StartedAt, run.EndedAt, run.CurrentAreaId) = (r.Status, r.StartedAt, r.EndedAt, r.Area);
                db.NuzlockeMons.AddRange(r.Mons.Select(m => new NuzlockeMon
                {
                    Id = m.Id, RunId = runId, AreaId = m.Area, Species = m.Species, Form = m.Form, Nickname = m.Nickname, Level = m.Level,
                    Status = m.Status, Shiny = m.Shiny, DeathCause = m.DeathCause, CaughtAt = m.CaughtAt, DiedAt = m.DiedAt, IsStarter = m.Starter,
                    MovesJson = m.Moves,
                }));
                db.NuzlockeEvents.AddRange(r.Events.Select(e => new NuzlockeEvent { Id = e.Id, RunId = runId, At = e.At, Kind = e.Kind, Json = e.Json }));
                break;

            case Build:
                var buildId = Guid.Parse(key.Key);
                var build = _builds.GetValueOrDefault(buildId);
                if (json is null)
                {
                    if (build is not null)
                        build.DeletedAt ??= now;
                    break;
                }
                var doc = Parse<BuildDoc>(json)!;
                if (build is null)
                {
                    db.CompetitiveBuilds.Add(_builds[buildId] = build = new CompetitiveBuild
                    {
                        Id = buildId, Format = doc.Format, Name = doc.Name, BuildJson = doc.Build,
                    });
                }
                (build.SpeciesId, build.FormId, build.Format, build.Name, build.BuildJson) = (doc.Species, doc.Form, doc.Format, doc.Name, doc.Build);
                (build.CreatedAt, build.UpdatedAt, build.DeletedAt) = (doc.CreatedAt, doc.UpdatedAt, null);
                break;
        }
    }

    private async Task SetSettingAsync(string key, string? json, CancellationToken ct)
    {
        var entry = await db.Settings.FindAsync([key], ct);
        if (json is null && entry is not null)
            db.Settings.Remove(entry);
        else if (json is not null && entry is null)
            db.Settings.Add(new SettingEntry { Key = key, Json = json });
        else if (json is not null)
            entry!.Json = json;
    }

    /// <summary>
    /// Confere um item que veio do outro lado, com as mesmas regras das telas. Null = pode gravar; senão, o código do motivo
    /// (<c>invalid</c>, <c>too_many</c>, ou <c>id_taken</c>: o id já é de outra conta deste servidor).
    /// </summary>
    public async Task<string?> CheckAsync(SyncKey key, string? json, CancellationToken ct)
    {
        if (json is { Length: > MaxValueLength })
            return "invalid";
        try
        {
            switch (key.Kind)
            {
                case Mark:
                    return key.Key.Split('/') is [var scope, var species, var form, "0" or "1"] && DexCollectionStore.ValidScope(scope)
                        && int.TryParse(species, out var s) && int.TryParse(form, out var f) && $"{s}/{f}" == $"{species}/{form}"
                        && json is null or "true" && dex.IsListed(s, f) ? null : "invalid";

                case Pins:
                    return key.Key == "" && (json is null || Canonical<List<DexEndpoints.DexPin>>(json) is { } pins && DexEndpoints.ValidPins(pins))
                        ? null : "invalid";

                case Pref:
                    return PreferenceStore.IsSynced(key.Key) && (json is null || JsonSerializer.Deserialize<Preference>(json, Json) is { } pref
                        && (pref.Value is not { } value || PreferenceStore.IsValid(key.Key, value))) ? null : "invalid";

                case Hunt:
                    if (!IsId(key.Key, out var huntId))
                        return "invalid";
                    if (await db.Hunts.IgnoreQueryFilters().AnyAsync(h => h.Id == huntId && h.OwnerId != db.Owner, ct))
                        return "id_taken";
                    if (json is null)
                        return null;
                    if (!_hunts.ContainsKey(huntId) && _hunts.Count >= MaxHunts)
                        return "too_many";
                    return Canonical<HuntDoc>(json) is { } hunt && ValidHunt(hunt) ? null : "invalid";

                case Run:
                    if (!IsId(key.Key, out var runId))
                        return "invalid";
                    if (await db.NuzlockeRuns.IgnoreQueryFilters().AnyAsync(r => r.Id == runId && r.OwnerId != db.Owner, ct))
                        return "id_taken";
                    if (json is null)
                        return null;
                    if (!_runs.ContainsKey(runId) && _runs.Count >= MaxRuns)
                        return "too_many";
                    if (Canonical<RunDoc>(json) is not { } run || !ValidRun(run))
                        return "invalid";
                    var mons = run.Mons.Select(m => m.Id).ToList();
                    var events = run.Events.Select(e => e.Id).ToList();
                    return await db.NuzlockeMons.AnyAsync(m => mons.Contains(m.Id) && m.RunId != runId, ct)
                        || await db.NuzlockeEvents.AnyAsync(e => events.Contains(e.Id) && e.RunId != runId, ct) ? "id_taken" : null;

                case Build:
                    if (!IsId(key.Key, out var buildId))
                        return "invalid";
                    if (await db.CompetitiveBuilds.IgnoreQueryFilters().AnyAsync(b => b.Id == buildId && b.OwnerId != db.Owner, ct))
                        return "id_taken";
                    if (json is null)
                        return null;
                    if (!_builds.ContainsKey(buildId) && _builds.Values.Count(b => b.DeletedAt is null) >= CompetitiveBuildStore.MaxPerAccount)
                        return "too_many";
                    return Canonical<BuildDoc>(json) is { } doc
                        && CompetitiveBuildStore.IsCanonical(doc.Species, doc.Form, doc.Format, doc.Name, doc.Build) ? null : "invalid";

                default:
                    return "invalid";
            }
        }
        catch (Exception ex) when (ex is JsonException or NotSupportedException or InvalidOperationException)
        {
            return "invalid";
        }
    }

    // Só o texto exato que este lado também escreveria: outro formato apareceria como mudança para sempre.
    private static T? Canonical<T>(string json) where T : class => Parse<T>(json) is { } value && ToJson(value) == json ? value : null;

    private static bool IsId(string text, out Guid id) => Guid.TryParseExact(text, "D", out id) && id != Guid.Empty && id.ToString() == text;

    private static bool Text(string? text, int max) => text is null || text.Length <= max;

    private bool ValidHunt(HuntDoc h) =>
        h is { Species: >= 1 and <= HuntStore.MaxSpecies, Form: >= 0 and < 1000, Count: >= 0, Elapsed: >= 0, Game: not null, Method: not null, Modifiers: not null }
        && games.ShinyMethods.Any(m => m.Id == h.Method && m.Games.Contains(h.Game)) && Text(h.Notes, HuntStore.MaxNotesLength)
        && h.Modifiers.Length <= 2000 && Parse<Dictionary<string, string>>(h.Modifiers) is { } modifiers && modifiers.Values.All(v => v is not null);

    private static bool ValidRun(RunDoc r)
    {
        if (r.Name is not { Length: > 0 and <= NuzlockeStore.MaxNameLength } || GameVersions.All.FirstOrDefault(g => g.Key == r.Game) is not { } game
            || r.Version is not null && !game.PokeApiVersions.Contains(r.Version) || !Text(r.Starter, 60) || !Text(r.Area, 200)
            || r.Status is not ("active" or "paused" or "champion" or "wipe")
            || r.Rules is not { Length: <= 20_000 } || JsonSerializer.Deserialize<NuzlockeRules>(r.Rules, RunProgress.Json) is null
            || r.Mons is not { Count: <= MaxMons } || r.Events is not { Count: <= MaxEvents }
            || r.Mons.DistinctBy(m => m.Id).Count() != r.Mons.Count || r.Events.DistinctBy(e => e.Id).Count() != r.Events.Count)
            return false;
        return r.Mons.All(m => m.Id != Guid.Empty && m.Area is { Length: > 0 and <= 200 } && m.Species is >= 0 and <= NuzlockeStore.MaxSpecies
                && m.Form is >= 0 and < 1000 && m.Level is >= 0 and <= 100 && Text(m.Nickname, NuzlockeStore.MaxNicknameLength)
                && Text(m.DeathCause, NuzlockeStore.MaxDeathCauseLength)
                && m.Status is NuzlockeStatus.Party or NuzlockeStatus.Box or NuzlockeStatus.Dead or NuzlockeStatus.Missed or NuzlockeStatus.Failed
                && m.Moves is { Length: <= 400 } && Parse<List<string>>(m.Moves) is { Count: <= NuzlockeStore.MaxMoves } moves && moves.All(x => x is not null))
            && r.Events.All(e => e.Id != Guid.Empty && e.Kind is NuzlockeEvents.RunStarted or NuzlockeEvents.AreaChanged or NuzlockeEvents.Encounter
                    or NuzlockeEvents.MonUpdated or NuzlockeEvents.EncounterUndone or NuzlockeEvents.BossDefeated or NuzlockeEvents.BossUndone
                    or NuzlockeEvents.StepChanged or NuzlockeEvents.RunFinished or NuzlockeEvents.RunReopened
                && e.Json is { Length: <= MaxEventLength } && JsonSerializer.Deserialize<JsonElement>(e.Json).ValueKind == JsonValueKind.Object);
    }

    /// <summary>A run com ids novos (a cópia de um conflito, ou a que tem um id de outra conta).</summary>
    public static string WithNewIds(string json, string nameSuffix)
    {
        var run = Parse<RunDoc>(json)!;
        var ids = run.Mons.ToDictionary(m => m.Id.ToString(), _ => Guid.CreateVersion7());
        var name = run.Name.EndsWith(nameSuffix, StringComparison.Ordinal) ? run.Name : run.Name[..Math.Min(run.Name.Length, NuzlockeStore.MaxNameLength - nameSuffix.Length)] + nameSuffix;
        return ToJson(run with
        {
            Name = name,
            Mons = run.Mons.Select(m => m with { Id = ids[m.Id.ToString()] }).OrderBy(m => m.Id.ToString(), StringComparer.Ordinal).ToList(),
            // Os eventos citam os Pokémon pelo id.
            Events = run.Events.Select(e => e with
            {
                Id = Guid.CreateVersion7(), Json = ids.Aggregate(e.Json, (text, id) => text.Replace(id.Key, id.Value.ToString(), StringComparison.Ordinal)),
            }).OrderBy(e => e.Id.ToString(), StringComparer.Ordinal).ToList(),
        });
    }
}
