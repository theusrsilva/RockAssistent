using System.Text.Json;
using Microsoft.Extensions.Logging;

namespace TradeRock.Core.Updates;

/// <param name="Kind">Para qual computador é: o mesmo tipo da atualização (D29).</param>
public sealed record DownloadFile(InstallKind Kind, string Name, string Url, long Size);

/// <param name="News">As "Novidades" do Release, em markdown (vazio quando não há).</param>
public sealed record DownloadList(string Version, DateTimeOffset? PublishedAt, string PageUrl, string News, IReadOnlyList<DownloadFile> Files);

/// <summary>
/// O último Release do GitHub, para a página "Baixar" da versão online (D50). A resposta fica guardada por uns minutos: o GitHub
/// limita as consultas por endereço, e aqui elas são de todo mundo. Se ele não responder, vale a última que chegou.
/// </summary>
public sealed class LatestRelease(HttpClient http, TimeProvider time, UpdateOptions options, ILogger<LatestRelease> logger)
{
    public static readonly TimeSpan Fresh = TimeSpan.FromMinutes(10);
    public static readonly TimeSpan Retry = TimeSpan.FromMinutes(1);

    private static readonly InstallKind[] Kinds = [InstallKind.WindowsInstaller, InstallKind.MacApp, InstallKind.Deb, InstallKind.AppImage];

    private readonly SemaphoreSlim _gate = new(1, 1);
    private DownloadList? _last;
    private DateTimeOffset _next = DateTimeOffset.MinValue;

    /// <summary>Null = o GitHub ainda não respondeu nenhuma vez.</summary>
    public async Task<DownloadList?> GetAsync(CancellationToken ct)
    {
        await _gate.WaitAsync(ct);
        try
        {
            if (time.GetUtcNow() < _next)
                return _last;
            var ok = false;
            try
            {
                // Sem o cancelamento de quem pediu: a resposta serve para todos.
                using var response = await http.GetAsync($"https://api.github.com/repos/{options.Repository}/releases/latest", CancellationToken.None);
                response.EnsureSuccessStatusCode();
                var json = await response.Content.ReadAsStringAsync(CancellationToken.None);
                if (UpdateService.Parse(json, options.Repository, options.FormerRepositories) is { } release)
                {
                    _last = ToList(release);
                    ok = true;
                }
            }
            catch (Exception e) when (e is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException or InvalidOperationException)
            {
                logger.LogWarning("Baixar: o GitHub não respondeu. {Message}", e.Message);
            }
            _next = time.GetUtcNow() + (ok ? Fresh : Retry);
            return _last;
        }
        finally
        {
            _gate.Release();
        }
    }

    internal static DownloadList ToList(ReleaseInfo release) => new(release.Version, release.PublishedAt, release.Url, NewsOf(release.Notes),
        [.. Kinds.Select(k => (Kind: k, Asset: AppVersions.PickAsset(k, release.Version, release.Assets)))
            .Where(f => f.Asset is not null).Select(f => new DownloadFile(f.Kind, f.Asset!.Name, f.Asset.Url, f.Asset.Size))]);

    /// <summary>Só a parte "## Novidades" das notas: o resto explica qual arquivo baixar, e a página já faz isso.</summary>
    internal static string NewsOf(string notes)
    {
        var lines = notes.ReplaceLineEndings("\n").Split('\n');
        var start = Array.FindIndex(lines, l => l.Trim() == "## Novidades");
        return start < 0 ? "" : string.Join('\n', lines.Skip(start + 1).TakeWhile(l => !l.StartsWith("## ", StringComparison.Ordinal))).Trim();
    }
}
