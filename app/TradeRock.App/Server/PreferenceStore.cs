using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using TradeRock.Core.Games;
using TradeRock.Core.Storage;

namespace TradeRock.App.Server;

/// <summary>Uma preferência guardada. <c>Value</c> null = apagada (a data continua valendo para a sincronização).</summary>
public sealed record Preference(JsonElement? Value, DateTimeOffset UpdatedAt);

/// <summary>
/// Preferências da interface, por conta (D45): lista fechada de chaves, uma linha de <c>Settings</c> para cada
/// (<c>pref:chave</c>, com o sufixo da conta), com a data UTC da última mudança. Ficam no banco porque a janela abre numa
/// porta diferente a cada vez e o navegador embutido perde o localStorage.
/// </summary>
public sealed partial class PreferenceStore(IDbContextFactory<TradeRockDb> dbFactory, TimeProvider time)
{
    public const string Prefix = "pref:";
    public const int MaxTeamBytes = 20 * 1024;
    public const int MaxDraftBytes = 4 * 1024;

    /// <summary>Teto de linhas por conta (há chaves por hunt e por run).</summary>
    public const int MaxKeys = 2000;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly SemaphoreSlim _write = new(1, 1);

    public async Task<SortedDictionary<string, Preference>> GetAllAsync(CancellationToken ct)
    {
        await using var db = await dbFactory.CreateDbContextAsync(ct);
        var result = new SortedDictionary<string, Preference>(StringComparer.Ordinal);
        foreach (var entry in await OfCaller(db).AsNoTracking().ToListAsync(ct))
        {
            var name = entry.Key[Prefix.Length..].Split('@')[0];
            // Linha estragada ou de uma versão que não existe mais: como se não houvesse.
            if (Read(entry.Json) is { } saved && (saved.Value is not { } value || IsValid(name, value)))
                result[name] = saved;
        }
        return result;
    }

    /// <summary>
    /// Grava só as chaves recebidas (null apaga). Tudo é conferido antes: com uma chave inválida, nada muda. O mesmo valor de
    /// novo não mexe na data.
    /// </summary>
    /// <returns>As chaves recebidas como ficaram, ou o código do erro.</returns>
    public async Task<(Dictionary<string, Preference>? Saved, string? Error)> SetAsync(
        IReadOnlyDictionary<string, JsonElement> changes, CancellationToken ct)
    {
        foreach (var (key, value) in changes)
        {
            if (!IsKnown(key))
                return (null, "preference_unknown");
            if (value.ValueKind != JsonValueKind.Null && !IsValid(key, value))
                return (null, "preference_invalid");
        }

        await _write.WaitAsync(ct);
        try
        {
            await using var db = await dbFactory.CreateDbContextAsync(ct);
            var current = await OfCaller(db).ToDictionaryAsync(s => s.Key, ct);
            var saved = new Dictionary<string, Preference>();
            foreach (var (key, raw) in changes)
            {
                var row = UserSettings.Key(Prefix + key);
                JsonElement? value = raw.ValueKind == JsonValueKind.Null ? null : raw.Clone();
                var entry = current.GetValueOrDefault(row);
                if (entry is not null && Read(entry.Json) is { } old && Same(old.Value, value))
                {
                    saved[key] = old;
                    continue;
                }
                var next = new Preference(value, time.GetUtcNow());
                var json = JsonSerializer.Serialize(next, Json);
                if (entry is null)
                    db.Settings.Add(current[row] = new SettingEntry { Key = row, Json = json });
                else
                    entry.Json = json;
                saved[key] = next;
            }
            if (current.Count > MaxKeys)
                return (null, "too_many_preferences");
            await db.SaveChangesAsync(ct);
            return (saved, null);
        }
        finally
        {
            _write.Release();
        }
    }

    /// <summary>A hunt ou a run foi apagada: a preferência dela não serve mais.</summary>
    public async Task RemoveAsync(string key, CancellationToken ct)
    {
        await using var db = await dbFactory.CreateDbContextAsync(ct);
        var row = UserSettings.Key(Prefix + key);
        await db.Settings.Where(s => s.Key == row).ExecuteDeleteAsync(ct);
    }

    /// <summary>
    /// O que acompanha a pessoa entre o PC e a versão online (D47). A posição dos fixados é de cada tela, e os cartões abertos
    /// da run são só o estado da página.
    /// </summary>
    public static bool IsSynced(string key) => IsKnown(key) && !key.StartsWith("pins.", StringComparison.Ordinal)
        && After(key, "nuzlocke.expanded.") is null;

    /// <summary>A hunt dona da preferência, quando ela é de uma hunt.</summary>
    public static Guid? HuntOf(string key) => After(key, "hunt.step.") is { } id && IsId(id) ? Guid.Parse(id) : null;

    /// <summary>
    /// Para a sincronização: as linhas da conta como estão no banco. Quem grava um valor que veio do outro lado mantém a data
    /// dele, para a mais nova continuar ganhando.
    /// </summary>
    public static async Task<Dictionary<string, (SettingEntry Row, Preference Value)>> LoadAsync(TradeRockDb db, CancellationToken ct)
    {
        var result = new Dictionary<string, (SettingEntry, Preference)>(StringComparer.Ordinal);
        foreach (var row in await OfCaller(db).ToListAsync(ct))
        {
            var name = row.Key[Prefix.Length..].Split('@')[0];
            if (Read(row.Json) is { } saved && IsKnown(name) && (saved.Value is not { } value || IsValid(name, value)))
                result[name] = (row, saved);
        }
        return result;
    }

    public static SettingEntry Row(string key, Preference value) =>
        new() { Key = UserSettings.Key(Prefix + key), Json = JsonSerializer.Serialize(value, Json) };

    public static string HuntStep(Guid hunt) => $"hunt.step.{hunt}";

    public static string NuzlockeExpanded(Guid run) => $"nuzlocke.expanded.{run}";

    // A chave não tem "@": o que vem depois dele é a conta. Sem "@" = o dono do PC (UserSettings).
    private static IQueryable<SettingEntry> OfCaller(TradeRockDb db)
    {
        var all = db.Settings.Where(s => s.Key.StartsWith(Prefix));
        if (OwnerScope.Current == OwnerScope.LocalOwner)
            return all.Where(s => !s.Key.Contains("@"));
        var suffix = UserSettings.Suffix(OwnerScope.Current);
        return all.Where(s => s.Key.EndsWith(suffix));
    }

    private static Preference? Read(string json)
    {
        try
        {
            return JsonSerializer.Deserialize<Preference>(json, Json);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static bool Same(JsonElement? a, JsonElement? b) =>
        a is { } x && b is { } y ? JsonElement.DeepEquals(x, y) : a is null && b is null;

    public static bool IsKnown(string key) => key is "theme" or "language" or "dex.game" or "dex.allGames" or "dex.countVault"
            or "dex.calc" or "vgc.myTeam" or "pins.dock" or "pins.bubble"
        || After(key, "dex.draft.") is { } species && SpeciesPattern().IsMatch(species)
        || (After(key, "hunt.step.") ?? After(key, "nuzlocke.expanded.")) is { } id && IsId(id)
        || After(key, "guides.starter.") is { } game && IsGame(game);

    /// <summary>O valor serve para a chave (que já passou por <see cref="IsKnown"/>).</summary>
    public static bool IsValid(string key, JsonElement value) => key switch
    {
        "theme" => Text(value) is "system" or "light" or "dark",
        "language" => Text(value) is "pt-BR" or "en",
        "dex.game" => IsGame(Text(value)),
        "dex.allGames" or "dex.countVault" => value.ValueKind is JsonValueKind.True or JsonValueKind.False,
        "vgc.myTeam" => Text(value) is { Length: > 0 } team && System.Text.Encoding.UTF8.GetByteCount(team) <= MaxTeamBytes,
        "pins.dock" or "pins.bubble" => value.ValueKind == JsonValueKind.Object && value.EnumerateObject().Count() == 2
            && IsDistance(value, "right") && IsDistance(value, "bottom"),
        _ when After(key, "hunt.step.") is not null =>
            value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var step) && step is >= 1 and <= 10,
        _ when After(key, "nuzlocke.expanded.") is not null =>
            value.ValueKind == JsonValueKind.Array && value.GetArrayLength() <= 500 && value.EnumerateArray().All(v => IsId(Text(v))),
        // O conteúdo é da tela, que confere ao ler; aqui só o tamanho.
        _ when key == "dex.calc" || After(key, "dex.draft.") is not null =>
            value.ValueKind == JsonValueKind.Object && System.Text.Encoding.UTF8.GetByteCount(value.GetRawText()) <= MaxDraftBytes,
        _ when After(key, "guides.starter.") is not null => Text(value) is { } slug && SlugPattern().IsMatch(slug),
        _ => false,
    };

    private static string? After(string key, string prefix) => key.StartsWith(prefix, StringComparison.Ordinal) ? key[prefix.Length..] : null;

    private static string? Text(JsonElement value) => value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static bool IsGame(string? key) => GameVersions.All.Any(g => g.Key == key);

    // Só a forma canônica: a mesma hunt em maiúsculas seria outra chave.
    private static bool IsId(string? id) => Guid.TryParseExact(id, "D", out var guid) && guid.ToString() == id;

    private static bool IsDistance(JsonElement spot, string name) =>
        spot.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetDouble(out var px) && px is >= 0 and <= 20000;

    [GeneratedRegex(@"\A[1-9][0-9]{0,3}\z")]
    private static partial Regex SpeciesPattern();

    [GeneratedRegex(@"\A[a-z0-9-]{1,40}\z")]
    private static partial Regex SlugPattern();
}
