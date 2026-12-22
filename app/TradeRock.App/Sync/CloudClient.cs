using System.Net;
using System.Text;
using System.Text.Json;
using TradeRock.Core;

namespace TradeRock.App.Sync;

/// <summary>Endereço da versão online. Só muda pela configuração (<c>Sync:Url</c>), e só aceita https (http, só neste PC).</summary>
public sealed class CloudOptions
{
    public const string DefaultUrl = "https://rockassistent.matheusrocha.tech";

    public CloudOptions(string? url = null)
    {
        Url = new Uri((string.IsNullOrWhiteSpace(url) ? DefaultUrl : url).TrimEnd('/') + "/", UriKind.Absolute);
        if (!IsSafe(Url))
            throw new InvalidOperationException("Sync:Url precisa ser um endereço https.");
    }

    public Uri Url { get; }

    public static bool IsSafe(Uri url) => url.Scheme == Uri.UriSchemeHttps || url.Scheme == Uri.UriSchemeHttp && url.IsLoopback;
}

/// <summary>
/// Falha ao falar com a versão online: <c>offline</c>, <c>denied</c> (token cancelado ou sem a permissão), <c>unavailable</c>,
/// <c>resync</c>, <c>app_outdated</c>, <c>online_outdated</c>...
/// </summary>
public sealed class CloudException(string code) : Exception(code)
{
    public string Code { get; } = code;
}

public sealed record PairStart(string DeviceCode, string UserCode, string Url, int ExpiresIn, int Interval);

public sealed record PairStatus(string Status, string? Token, string? Name);

/// <summary>
/// Os pedidos à versão online, e o token deste PC. O token fica num arquivo próprio só do usuário (fora do banco e das cópias
/// dele) e nunca aparece em log, tela ou exportação.
/// </summary>
public sealed class CloudClient(IHttpClientFactory http, CloudOptions options, AppPaths paths)
{
    public const string HttpName = "cloud";
    private const long MaxResponse = 64 * 1024 * 1024;
    private static readonly JsonSerializerOptions Snake = new() { PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower };

    private string TokenPath => Path.Combine(paths.DataDir, "sync.token");

    public static void Configure(HttpClient client)
    {
        client.Timeout = TimeSpan.FromSeconds(60);
        client.MaxResponseContentBufferSize = MaxResponse;
        client.DefaultRequestHeaders.UserAgent.ParseAdd("RockAssistent");
        client.DefaultRequestHeaders.Accept.ParseAdd("application/json");
    }

    // Sem seguir redirecionamentos: o token nunca vai para outro endereço.
    public static HttpMessageHandler CreateHandler() => new SocketsHttpHandler
    {
        AllowAutoRedirect = false, UseCookies = false, ConnectTimeout = TimeSpan.FromSeconds(10),
        AutomaticDecompression = DecompressionMethods.All,
    };

    public bool HasToken => File.Exists(TokenPath);

    public void SaveToken(string token)
    {
        var temp = TokenPath + ".tmp";
        File.Delete(temp);
        var create = new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.Write };
        if (!OperatingSystem.IsWindows())
            create.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
        using (var file = new StreamWriter(temp, Encoding.ASCII, create))
            file.Write(token);
        File.Move(temp, TokenPath, overwrite: true);
    }

    public void DeleteToken() => File.Delete(TokenPath);

    public async Task<PairStart> StartPairingAsync(string deviceName, CancellationToken ct)
    {
        var start = await SendAsync<PairStart>(HttpMethod.Post, "api/pair", JsonSerializer.Serialize(new { device_name = deviceName }), false, Snake, ct);
        // O endereço que a pessoa vai abrir vem do servidor: só https.
        if (start is not { DeviceCode.Length: > 0, UserCode.Length: > 0, Url: not null } || !Uri.TryCreate(start.Url, UriKind.Absolute, out var url)
            || !CloudOptions.IsSafe(url))
            throw new CloudException("unavailable");
        return start;
    }

    public Task<PairStatus> CheckPairingAsync(string deviceCode, CancellationToken ct) =>
        SendAsync<PairStatus>(HttpMethod.Post, "api/pair/token", JsonSerializer.Serialize(new { device_code = deviceCode }), false, Snake, ct);

    public Task RevokeAsync(CancellationToken ct) => SendAsync<JsonElement?>(HttpMethod.Delete, "api/pair/device", null, true, Snake, ct);

    public Task<SyncSummary> SummaryAsync(CancellationToken ct) => SendAsync<SyncSummary>(HttpMethod.Get, "api/sync/summary", null, true, SyncData.Json, ct);

    public Task<ExchangeResponse> ExchangeAsync(string requestJson, CancellationToken ct) =>
        SendAsync<ExchangeResponse>(HttpMethod.Post, "api/sync/exchange", requestJson, true, SyncData.Json, ct);

    private async Task<T> SendAsync<T>(HttpMethod method, string path, string? body, bool withToken, JsonSerializerOptions json, CancellationToken ct)
    {
        using var request = new HttpRequestMessage(method, new Uri(options.Url, path));
        if (body is not null)
            request.Content = new StringContent(body, Encoding.UTF8, "application/json");
        if (withToken)
        {
            if (!HasToken)
                throw new CloudException("denied");
            request.Headers.Authorization = new("Bearer", (await File.ReadAllTextAsync(TokenPath, ct)).Trim());
        }
        try
        {
            using var response = await http.CreateClient(HttpName).SendAsync(request, ct);
            var text = await response.Content.ReadAsStringAsync(ct);
            if (response.IsSuccessStatusCode)
                return text.Length == 0 ? default! : JsonSerializer.Deserialize<T>(text, json) ?? throw new CloudException("unavailable");
            throw new CloudException(response.StatusCode switch
            {
                HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden => "denied",
                HttpStatusCode.Conflict => ErrorOf(text) ?? "unavailable",
                HttpStatusCode.TooManyRequests => "busy",
                _ => "unavailable",
            });
        }
        catch (Exception ex) when (ex is HttpRequestException or IOException || ex is OperationCanceledException && !ct.IsCancellationRequested)
        {
            throw new CloudException("offline");
        }
        catch (JsonException)
        {
            // Página no lugar do JSON (Wi-Fi com login, servidor em manutenção).
            throw new CloudException("unavailable");
        }
    }

    private static string? ErrorOf(string text)
    {
        try
        {
            return JsonSerializer.Deserialize<JsonElement>(text) is { ValueKind: JsonValueKind.Object } o && o.TryGetProperty("error", out var e)
                && e.GetString() is "resync" or "app_outdated" or "online_outdated" ? e.GetString() : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
