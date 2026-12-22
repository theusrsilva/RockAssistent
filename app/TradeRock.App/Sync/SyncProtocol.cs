namespace TradeRock.App.Sync;

// As mensagens entre o app do PC e a versão online (D47). Mudou o formato de um item ou destas mensagens: aumente o Version,
// e o lado mais antigo pede para atualizar em vez de perder dados.

public sealed record ExchangeRequest(int Protocol, Guid PushId, long Cursor, List<PushItem> Items)
{
    public const int Version = 1;
    public const int MaxItems = 5000;
}

/// <param name="Base">Como o item estava quando os dois lados concordaram; null = não existia.</param>
/// <param name="Value">Como está agora no PC; null = apagado.</param>
public sealed record PushItem(string Kind, string Key, string? Base, string? Value);

public sealed record ExchangeResponse(int Protocol, long Cursor, List<PullItem> Items, List<RejectedItem> Rejected, List<SyncKey> Conflicts);

public sealed record PullItem(string Kind, string Key, string? Value);

public sealed record RejectedItem(string Kind, string Key, string Error);

public sealed record SyncCounts(int Marks, int Pins, int Prefs, int Hunts, int Runs, int Builds)
{
    public static SyncCounts Of(IEnumerable<SyncKey> keys, string? pins)
    {
        var counts = keys.CountBy(k => k.Kind).ToDictionary();
        return new(counts.GetValueOrDefault(SyncData.Mark), SyncData.Parse<List<Api.DexEndpoints.DexPin>>(pins)?.Count ?? 0,
            counts.GetValueOrDefault(SyncData.Pref), counts.GetValueOrDefault(SyncData.Hunt), counts.GetValueOrDefault(SyncData.Run),
            counts.GetValueOrDefault(SyncData.Build));
    }
}

public sealed record SyncSummary(int Protocol, Guid AccountId, string? AccountName, SyncCounts Counts);
