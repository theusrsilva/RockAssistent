using Microsoft.EntityFrameworkCore;
using TradeRock.Core;
using TradeRock.Core.Dex;
using TradeRock.Core.GameData;
using TradeRock.Core.Storage;

namespace TradeRock.App.Sync;

/// <param name="State"><c>off</c>, <c>pairing</c>, <c>preview</c> ou <c>on</c>.</param>
/// <param name="Changes">Sobe quando algo que veio de fora entra nos dados deste PC: a tela aberta relê.</param>
/// <param name="Skipped">Itens que um dos lados não aceitou (ficam só onde estão).</param>
public sealed record CloudStatus(string State, string Url, string? Account, string? UserCode, string? PairUrl, DateTimeOffset? ExpiresAt, int? Interval,
    bool Syncing, DateTimeOffset? LastSyncAt, string? LastError, int Changes, int Skipped, IReadOnlyList<CloudConflict> Conflicts);

public sealed record CloudConflict(string Id, string Name, string Game, CloudRunSide Pc, CloudRunSide Online);

public sealed record CloudRunSide(string Name, string Status, int Caught, int Dead, int Events, DateTimeOffset? LastEventAt);

public sealed record CloudPreview(string? Account, SyncCounts Pc, SyncCounts Online);

/// <summary>
/// O lado do PC da sincronização (D47): ligar com o código do Amigues, conferir a prévia, e trocar mudanças com a versão
/// online. Só os dados do dono do PC, e só os de <see cref="SyncData"/>. Desligada, não faz pedido nenhum.
/// </summary>
public sealed class CloudSync(IDbContextFactory<TradeRockDb> dbFactory, CloudClient client, CloudOptions options, GameDataStore games, DexService dex,
    AppPaths paths, TimeProvider time, ILogger<CloudSync> logger)
{
    private const int BatchItems = 2000;
    private const int BatchLength = 3_000_000;
    private const int MaxRounds = 100;
    private const int KeepBackups = 5;

    private readonly SemaphoreSlim _gate = new(1, 1);
    private (PairStart Start, DateTimeOffset ExpiresAt)? _pairing;
    private SyncSummary? _preview;
    private int _changes;
    private int _skipped;
    private volatile bool _syncing;

    private SyncData Data(TradeRockDb db) => new(db, games, dex);

    private static async Task<SyncState> StateAsync(TradeRockDb db, CancellationToken ct)
    {
        var state = await db.SyncStates.SingleOrDefaultAsync(ct);
        if (state is null)
            db.SyncStates.Add(state = new SyncState { OwnerId = db.Owner });
        return state;
    }

    public async Task<CloudStatus> StatusAsync(CancellationToken ct)
    {
        await using var db = await dbFactory.CreateDbContextAsync(ct);
        var state = await db.SyncStates.AsNoTracking().SingleOrDefaultAsync(ct);
        var pairing = _pairing is { } p && p.ExpiresAt > time.GetUtcNow() ? _pairing : null;
        var name = client.HasToken ? state?.Confirmed == true ? "on" : "preview" : pairing is not null ? "pairing" : "off";
        var conflicts = new List<CloudConflict>();
        if (name == "on" && await db.SyncConflicts.AsNoTracking().OrderBy(c => c.At).ToListAsync(ct) is { Count: > 0 } rows)
        {
            var live = await Data(db).LoadAsync(ct);
            foreach (var row in rows)
            {
                if (SyncData.Parse<RunDoc>(row.ServerJson) is { } online && SyncData.Parse<RunDoc>(live.GetValueOrDefault(new(row.Kind, row.Key))) is { } pc)
                    conflicts.Add(new(row.Key, pc.Name, pc.Game, Side(pc), Side(online)));
            }
        }
        return new(name, options.Url.ToString().TrimEnd('/'), state?.AccountName, pairing?.Start.UserCode, pairing?.Start.Url, pairing?.ExpiresAt,
            pairing?.Start.Interval, _syncing, state?.LastSyncAt, state?.LastError, _changes, _skipped, conflicts);
    }

    private static CloudRunSide Side(RunDoc run) => new(run.Name, run.Status, run.Mons.Count(m => m.Status is "party" or "box"),
        run.Mons.Count(m => m.Status == "dead"), run.Events.Count, run.Events.Count == 0 ? null : run.Events.Max(e => e.At));

    // ---- Ligar ----

    public async Task StartPairingAsync(CancellationToken ct)
    {
        if (client.HasToken)
            throw new CloudException("already_connected");
        // Sem o nome do computador: só o sistema, para a pessoa reconhecer o aparelho na lista do Amigues.
        var system = OperatingSystem.IsWindows() ? "Windows" : OperatingSystem.IsMacOS() ? "Mac" : "Linux";
        var start = await client.StartPairingAsync($"RockAssistent no {system}", ct);
        _pairing = (start, time.GetUtcNow().AddSeconds(start.ExpiresIn));
    }

    /// <returns><c>pending</c>, <c>connected</c>, <c>denied</c> ou <c>expired</c>.</returns>
    public async Task<string> CheckPairingAsync(CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            if (client.HasToken)
                return "connected";
            if (_pairing is not { } pairing || pairing.ExpiresAt <= time.GetUtcNow())
                return "expired";
            var status = await client.CheckPairingAsync(pairing.Start.DeviceCode, ct);
            if (status.Status == "pending")
                return "pending";
            _pairing = null;
            if (status.Status != "connected" || string.IsNullOrEmpty(status.Token))
                return status.Status == "denied" ? "denied" : "expired";
            client.SaveToken(status.Token);
            return "connected";
        }
        finally
        {
            _gate.Release();
        }
    }

    public void CancelPairing() => _pairing = null;

    /// <summary>O que há de cada lado, antes de juntar.</summary>
    public async Task<CloudPreview> PreviewAsync(CancellationToken ct)
    {
        var online = await client.SummaryAsync(ct);
        _preview = online;
        await using var db = await dbFactory.CreateDbContextAsync(ct);
        var live = await Data(db).LoadAsync(ct);
        return new(online.AccountName, SyncCounts.Of(live.Keys, live.GetValueOrDefault(new(SyncData.Pins, ""))), online.Counts);
    }

    /// <summary>A pessoa viu a prévia: guarda uma cópia do banco e junta os dois lados pela primeira vez.</summary>
    public async Task ConfirmAsync(CancellationToken ct)
    {
        var account = _preview ?? throw new CloudException("preview_first");
        await _gate.WaitAsync(ct);
        try
        {
            await BackupAsync(ct);
            await using var db = await dbFactory.CreateDbContextAsync(ct);
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            var state = await StateAsync(db, ct);
            // Outra conta: o que combinava com a anterior não vale para ela.
            if (state.AccountId != account.AccountId)
                await ForgetAsync(db, state, ct);
            (state.AccountId, state.AccountName, state.Confirmed, state.LastError) = (account.AccountId, account.AccountName, true, null);
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
        }
        finally
        {
            _gate.Release();
        }
        await SyncAsync(ct);
    }

    /// <summary>Desliga: cancela o token no Amigues (se der) e apaga o daqui. Os dados dos dois lados ficam como estão.</summary>
    public async Task DisconnectAsync(CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            _pairing = null;
            _preview = null;
            if (client.HasToken)
            {
                try
                {
                    await client.RevokeAsync(ct);
                }
                catch (CloudException ex)
                {
                    logger.LogInformation("O aparelho não foi cancelado no Amigues ({Code}); dá para cancelar pela página.", ex.Code);
                }
                client.DeleteToken();
            }
            await using var db = await dbFactory.CreateDbContextAsync(ct);
            await db.SyncStates.ExecuteUpdateAsync(s => s.SetProperty(x => x.Confirmed, false).SetProperty(x => x.LastError, (string?)null), ct);
        }
        finally
        {
            _gate.Release();
        }
    }

    private static async Task ForgetAsync(TradeRockDb db, SyncState state, CancellationToken ct)
    {
        await db.SyncItems.ExecuteDeleteAsync(ct);
        await db.SyncConflicts.ExecuteDeleteAsync(ct);
        (state.Cursor, state.PendingJson) = (0, null);
    }

    private async Task BackupAsync(CancellationToken ct)
    {
        var folder = Directory.CreateDirectory(Path.Combine(paths.DataDir, "sync-backups")).FullName;
        var file = Path.Combine(folder, $"antes-de-sincronizar-{time.GetUtcNow():yyyyMMdd-HHmmss-fff}.db");
        await using (var db = await dbFactory.CreateDbContextAsync(ct))
            await db.Database.ExecuteSqlAsync($"VACUUM INTO {file}", ct);
        foreach (var old in Directory.GetFiles(folder, "antes-de-sincronizar-*.db").OrderDescending().Skip(KeepBackups))
            File.Delete(old);
    }

    // ---- Sincronizar ----

    public bool IsOn => client.HasToken;

    /// <summary>Troca as mudanças com a versão online. Sem conexão ou sem confirmação, não faz nada. O erro fica no estado.</summary>
    public async Task<bool> SyncAsync(CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        _syncing = true;
        try
        {
            if (!client.HasToken)
                return false;
            await using (var db = await dbFactory.CreateDbContextAsync(ct))
            {
                if (await db.SyncStates.AsNoTracking().SingleOrDefaultAsync(ct) is not { Confirmed: true })
                    return false;
            }
            string? error = null;
            try
            {
                await RoundsAsync(ct);
            }
            catch (CloudException ex)
            {
                error = ex.Code;
                logger.LogInformation("Sincronização não concluída: {Code}", ex.Code);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                error = "failed";
                logger.LogError(ex, "Falha na sincronização.");
            }
            await using (var db = await dbFactory.CreateDbContextAsync(ct))
            {
                var now = time.GetUtcNow();
                await db.SyncStates.ExecuteUpdateAsync(s => s.SetProperty(x => x.LastError, error)
                    .SetProperty(x => x.LastSyncAt, x => error == null ? now : x.LastSyncAt), ct);
            }
            return error is null;
        }
        finally
        {
            _syncing = false;
            _gate.Release();
        }
    }

    private async Task RoundsAsync(CancellationToken ct)
    {
        var skip = new HashSet<SyncKey>();
        var resynced = false;
        for (var round = 0; round < MaxRounds; round++)
        {
            var (json, request) = await PrepareAsync(skip, ct);
            if (round > 0 && request.Items.Count == 0)
                break;
            ExchangeResponse response;
            try
            {
                response = await client.ExchangeAsync(json, ct);
            }
            catch (CloudException ex) when (ex.Code == "resync" && !resynced)
            {
                resynced = true;
                await using var db = await dbFactory.CreateDbContextAsync(ct);
                await ForgetAsync(db, await StateAsync(db, ct), ct);
                await db.SaveChangesAsync(ct);
                continue;
            }
            if (response is not { Protocol: ExchangeRequest.Version, Items: not null, Rejected: not null, Conflicts: not null })
                throw new CloudException("app_outdated");
            await ApplyAsync(request, response, skip, ct);
        }
        _skipped = skip.Count;
    }

    /// <summary>
    /// O próximo envio: o que mudou aqui desde a base. Fica guardado antes de sair: se a resposta se perder, vai o mesmo de novo
    /// e o servidor reconhece.
    /// </summary>
    private async Task<(string Json, ExchangeRequest Request)> PrepareAsync(HashSet<SyncKey> skip, CancellationToken ct)
    {
        await using var db = await dbFactory.CreateDbContextAsync(ct);
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var state = await StateAsync(db, ct);
        if (SyncData.Parse<ExchangeRequest>(state.PendingJson) is { Protocol: ExchangeRequest.Version } pending)
            return (state.PendingJson!, pending);

        var live = await Data(db).LoadAsync(ct);
        var bases = await db.SyncItems.AsNoTracking().ToDictionaryAsync(i => new SyncKey(i.Kind, i.Key), i => i.Json, ct);
        var waiting = new HashSet<SyncKey>();
        foreach (var conflict in await db.SyncConflicts.ToListAsync(ct))
        {
            var key = new SyncKey(conflict.Kind, conflict.Key);
            if (live.ContainsKey(key))
            {
                waiting.Add(key);
                continue;
            }
            // Apagou a run daqui em vez de escolher: não há mais o que escolher, e ela sai dos dois lados.
            bases[key] = conflict.ServerJson;
            db.SyncConflicts.Remove(conflict);
        }
        var items = new List<PushItem>();
        var length = 0;
        foreach (var key in live.Keys.Union(bases.Keys).OrderBy(k => Array.IndexOf(SyncData.Kinds, k.Kind)))
        {
            var (before, now) = (bases.GetValueOrDefault(key), live.GetValueOrDefault(key));
            if (before == now || skip.Contains(key) || waiting.Contains(key))
                continue;
            var size = (before?.Length ?? 0) + (now?.Length ?? 0) + 200;
            if (size > SyncData.MaxValueLength)
            {
                skip.Add(key);
                continue;
            }
            if (items.Count > 0 && (items.Count >= BatchItems || length + size > BatchLength))
                break;
            items.Add(new(key.Kind, key.Key, before, now));
            length += size;
        }
        var request = new ExchangeRequest(ExchangeRequest.Version, Guid.CreateVersion7(), state.Cursor, items);
        var json = SyncData.ToJson(request);
        state.PendingJson = items.Count > 0 ? json : null;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return (json, request);
    }

    private async Task ApplyAsync(ExchangeRequest request, ExchangeResponse response, HashSet<SyncKey> skip, CancellationToken ct)
    {
        await using var db = await dbFactory.CreateDbContextAsync(ct);
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var now = time.GetUtcNow();
        var state = await StateAsync(db, ct);
        var data = Data(db);
        var live = await data.LoadAsync(ct);
        var bases = await db.SyncItems.ToDictionaryAsync(i => new SyncKey(i.Kind, i.Key), ct);
        var waiting = await db.SyncConflicts.ToDictionaryAsync(c => new SyncKey(c.Kind, c.Key), ct);
        var pushed = request.Items.ToDictionary(i => new SyncKey(i.Kind, i.Key));
        var clashes = response.Conflicts.ToHashSet();
        var changed = false;

        void SetBase(SyncKey key, string? json)
        {
            if (bases.TryGetValue(key, out var item))
            {
                if (json is not null)
                    item.Json = json;
                else if (bases.Remove(key))
                    db.SyncItems.Remove(item);
            }
            else if (json is not null)
            {
                db.SyncItems.Add(bases[key] = new SyncItem { OwnerId = db.Owner, Kind = key.Kind, Key = key.Key, Json = json });
            }
        }

        foreach (var item in response.Items)
        {
            var key = new SyncKey(item.Kind, item.Key);
            var mine = live.GetValueOrDefault(key);
            if (await data.CheckAsync(key, item.Value, ct) is not null)
            {
                skip.Add(key);
                continue;
            }
            if (waiting.TryGetValue(key, out var conflict))
            {
                // A pessoa ainda não escolheu: só atualiza o lado de lá.
                if (item.Value is not null && mine is not null && item.Value != mine)
                {
                    conflict.ServerJson = item.Value;
                    continue;
                }
                db.SyncConflicts.Remove(conflict);
            }
            // O servidor já juntou o que foi enviado: a partir daí, só conta o que mudou aqui enquanto a resposta vinha.
            var before = pushed.TryGetValue(key, out var sent) && !clashes.Contains(key) ? sent.Value : bases.GetValueOrDefault(key)?.Json;
            var merged = SyncMerge.Merge(item.Kind, before, item.Value, mine);
            if (merged.Conflict)
            {
                db.SyncConflicts.Add(new SyncConflict { OwnerId = db.Owner, Kind = key.Kind, Key = key.Key, ServerJson = item.Value!, At = now });
                continue;
            }
            if (merged.Value != mine)
            {
                await data.WriteAsync(key, merged.Value, now, ct);
                changed = true;
            }
            SetBase(key, item.Value);
        }

        foreach (var item in response.Rejected)
        {
            var key = new SyncKey(item.Kind, item.Key);
            skip.Add(key);
            // O id já é de outra conta (este PC já sincronizou com outra pessoa): a daqui ganha um id novo e vai no próximo envio.
            if (item.Error != "id_taken" || live.GetValueOrDefault(key) is not { } json || item.Kind is not (SyncData.Hunt or SyncData.Run or SyncData.Build))
                continue;
            var id = Guid.CreateVersion7();
            var step = new SyncKey(SyncData.Pref, Server.PreferenceStore.HuntStep(Guid.Parse(item.Key)));
            await data.WriteAsync(key, null, now, ct);
            await db.SaveChangesAsync(ct);
            await data.WriteAsync(new(item.Kind, id.ToString()), item.Kind == SyncData.Run ? SyncData.WithNewIds(json, "") : json, now, ct);
            if (live.GetValueOrDefault(step) is { } saved)
                await data.WriteAsync(new(SyncData.Pref, Server.PreferenceStore.HuntStep(id)), saved, now, ct);
            SetBase(key, null);
            changed = true;
        }

        state.Cursor = response.Cursor;
        state.PendingJson = null;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        if (changed)
            Interlocked.Increment(ref _changes);
    }

    /// <summary>
    /// Run mexida nos dois lados: a escolhida fica no lugar e a outra vira uma cópia, também sincronizada. Nada se perde.
    /// </summary>
    public async Task ResolveAsync(Guid run, bool keepPc, string copySuffix, CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            await using var db = await dbFactory.CreateDbContextAsync(ct);
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            var key = new SyncKey(SyncData.Run, run.ToString());
            var conflict = await db.SyncConflicts.SingleOrDefaultAsync(c => c.Kind == key.Kind && c.Key == key.Key, ct)
                ?? throw new CloudException("conflict_not_found");
            var data = Data(db);
            var now = time.GetUtcNow();
            if ((await data.LoadAsync(ct)).GetValueOrDefault(key) is { } mine)
            {
                if (!keepPc)
                    await data.WriteAsync(key, conflict.ServerJson, now, ct);
                await data.WriteAsync(new(SyncData.Run, Guid.CreateVersion7().ToString()),
                    SyncData.WithNewIds(keepPc ? conflict.ServerJson : mine, copySuffix), now, ct);
            }
            var item = await db.SyncItems.SingleOrDefaultAsync(i => i.Kind == key.Kind && i.Key == key.Key, ct);
            if (item is null)
                db.SyncItems.Add(item = new SyncItem { OwnerId = db.Owner, Kind = key.Kind, Key = key.Key });
            item.Json = conflict.ServerJson;
            db.SyncConflicts.Remove(conflict);
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);
            Interlocked.Increment(ref _changes);
        }
        finally
        {
            _gate.Release();
        }
    }
}
