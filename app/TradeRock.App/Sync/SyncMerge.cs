using TradeRock.App.Api;
using TradeRock.App.Server;

namespace TradeRock.App.Sync;

/// <param name="Conflict">Mudou dos dois lados e não dá para juntar: a pessoa escolhe (só nas runs).</param>
public readonly record struct MergeResult(string? Value, bool Conflict = false);

/// <summary>
/// Junta um item que pode ter mudado dos dois lados desde a última vez que eles concordaram (<c>base</c>; null = nunca, ou não
/// existia). Null em <c>server</c> ou <c>client</c> = não existe daquele lado. Não consulta nada: só os três textos.
/// </summary>
public static class SyncMerge
{
    public static MergeResult Merge(string kind, string? @base, string? server, string? client)
    {
        if (server == client || client == @base)
            return new(server);
        if (server == @base)
            return new(client);
        // Mexido de um lado e apagado do outro: não se perde o que foi mexido.
        if (server is null || client is null)
            return new(server ?? client);
        return kind switch
        {
            SyncData.Pref => new(Preference(server, client)),
            // A versão salva por último.
            SyncData.Build => new(SyncData.Parse<BuildDoc>(client)!.UpdatedAt > SyncData.Parse<BuildDoc>(server)!.UpdatedAt ? client : server),
            SyncData.Pins => new(Pins(@base, server, client)),
            SyncData.Hunt => new(Hunt(@base, server, client)),
            SyncData.Run => new(server, Conflict: true),
            _ => new(server),
        };
    }

    // A escolha mais nova.
    private static string Preference(string server, string client) =>
        SyncData.Parse<Preference>(client)!.UpdatedAt > SyncData.Parse<Preference>(server)!.UpdatedAt ? client : server;

    // O que cada lado pôs entra e o que cada lado tirou sai, na ordem do servidor, até o limite.
    private static string? Pins(string? @base, string server, string client)
    {
        static (int, int?) Id(DexEndpoints.DexPin p) => (p.Species, p.FormId);
        var before = (SyncData.Parse<List<DexEndpoints.DexPin>>(@base) ?? []).Select(Id).ToHashSet();
        var theirs = SyncData.Parse<List<DexEndpoints.DexPin>>(server)!;
        var mine = SyncData.Parse<List<DexEndpoints.DexPin>>(client)!;
        var mineIds = mine.Select(Id).ToHashSet();
        var theirIds = theirs.Select(Id).ToHashSet();
        var result = theirs.Where(p => mineIds.Contains(Id(p)) || !before.Contains(Id(p)))
            .Concat(mine.Where(p => !theirIds.Contains(Id(p)) && !before.Contains(Id(p))))
            .Take(DexEndpoints.MaxPins).ToList();
        return result.Count == 0 ? null : SyncData.ToJson(result);
    }

    // Contador e tempo somam o que cada lado andou. Sem base (os mesmos dados religados), fica o maior: somar contaria em dobro.
    private static string Hunt(string? @base, string server, string client)
    {
        var s = SyncData.Parse<HuntDoc>(server)!;
        var c = SyncData.Parse<HuntDoc>(client)!;
        var b = SyncData.Parse<HuntDoc>(@base);

        T Pick<T>(Func<HuntDoc, T> field) => b is not null && !Equals(field(c), field(b)) ? field(c) : field(s);
        long Add(Func<HuntDoc, long> field) => b is null ? Math.Max(field(s), field(c)) : Math.Max(0, field(s) + field(c) - field(b));

        // Terminada de um lado: terminada.
        var end = c.EndedAt is not null && s.EndedAt is null ? c : s;
        return SyncData.ToJson(s with
        {
            Species = Pick(h => h.Species), Form = Pick(h => h.Form), Game = Pick(h => h.Game), Method = Pick(h => h.Method),
            Modifiers = Pick(h => h.Modifiers), Notes = Pick(h => h.Notes),
            Count = (int)Math.Min(int.MaxValue, Add(h => h.Count)), Elapsed = Add(h => h.Elapsed),
            EndedAt = end.EndedAt, Found = end.Found,
        });
    }
}
