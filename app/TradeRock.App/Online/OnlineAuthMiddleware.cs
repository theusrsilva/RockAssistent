using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.FileProviders;
using TradeRock.App.Server;
using TradeRock.Core.Storage;

namespace TradeRock.App.Online;

/// <summary>
/// Quem pode falar com a versão online (D47). O container só escuta atrás do nginx, que pergunta ao Amigues quem é a pessoa
/// (<c>auth_request</c>) e manda a resposta em cabeçalhos:
/// <list type="bullet">
/// <item><c>X-Rock-Gate</c>: segredo entre o nginx e este servidor. Sem ele, nada além do <c>/api/health</c> responde.</item>
/// <item><c>X-Rock-User</c> e <c>X-Rock-Name</c>: a conta do Amigues (UUID e nome). Vazio = ninguém entrou.</item>
/// <item><c>X-Rock-Device</c>: veio o token de um app do PC, que só serve para as rotas de sincronização.</item>
/// </list>
/// Aqui ninguém é "o PC": todo mundo é uma conta comum e só vê os próprios dados (<see cref="OwnerScope"/>).
/// </summary>
public sealed class OnlineAuthMiddleware(RequestDelegate next, ServerOptions options, IFileProvider frontend, TimeProvider time)
{
    public const string GateHeader = "X-Rock-Gate";
    public const string UserHeader = "X-Rock-User";
    public const string NameHeader = "X-Rock-Name";
    public const string DeviceHeader = "X-Rock-Device";

    /// <summary>Prova de login só para os sprites: a lista pede dezenas por tela e o nginx não consulta o Amigues em cada um.</summary>
    public const string SpriteCookie = "rock_sprites";
    private static readonly TimeSpan SpriteCookieLife = TimeSpan.FromDays(7);

    private static readonly PathString SyncPath = "/api/sync";
    private static readonly PathString SpritesPath = "/api/sprites";

    private readonly byte[] _secret = Encoding.UTF8.GetBytes(options.GateSecret!);

    public async Task InvokeAsync(HttpContext context)
    {
        var request = context.Request;
        var isApi = request.Path.StartsWithSegments("/api");
        var headers = context.Response.Headers;
        headers.XFrameOptions = "DENY";
        headers.XContentTypeOptions = "nosniff";
        headers["Referrer-Policy"] = "same-origin";

        if (request.Path == "/api/health")
        {
            await next(context);
            return;
        }
        if (!CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(request.Headers[GateHeader].ToString()), _secret))
        {
            await DenyAsync(context, StatusCodes.Status401Unauthorized, "unauthorized");
            return;
        }

        var caller = ReadCaller(request);
        var device = request.Headers[DeviceHeader].ToString().Length > 0;

        if (!isApi)
        {
            if (IsAsset(request.Path))
            {
                headers.CacheControl = request.Path.StartsWithSegments("/assets") ? "public, max-age=31536000, immutable" : "public, max-age=86400";
                await next(context);
                return;
            }
            // A página muda com o login: nunca fica guardada no navegador.
            headers.CacheControl = "no-store";
            if (caller is null || device)
            {
                await LoginPage.WriteAsync(context, options);
                return;
            }
            await RunAsync(context, caller);
            return;
        }

        if (request.Path.StartsWithSegments(SpritesPath) && AccessPolicy.IsSafeMethod(request.Method)
            && !device && (caller is not null || SpriteCookieValid(request.Cookies[SpriteCookie])))
        {
            await RunAsync(context, caller ?? new Caller(Guid.Empty, null, UserRole.User, IsLocal: false));
            return;
        }
        if (caller is null)
        {
            await DenyAsync(context, StatusCodes.Status401Unauthorized, "online_login_required");
            return;
        }
        // O token do app do PC só sincroniza; a página não usa as rotas de sincronização.
        if (device != request.Path.StartsWithSegments(SyncPath))
        {
            await DenyAsync(context, StatusCodes.Status403Forbidden, "device_scope");
            return;
        }
        // Alteração vinda de outra página: o navegador manda o Origin em todo POST, PUT e DELETE.
        if (!device && !AccessPolicy.IsSafeMethod(request.Method) && !SameOrigin(request))
        {
            await DenyAsync(context, StatusCodes.Status403Forbidden, "csrf");
            return;
        }
        if (!device && request.Path == "/api/auth/me")
            IssueSpriteCookie(context);
        headers.CacheControl = "no-store";
        await RunAsync(context, caller);
    }

    private async Task RunAsync(HttpContext context, Caller caller)
    {
        context.Items[typeof(Caller)] = caller;
        using (OwnerScope.Use(caller.UserId))
            await next(context);
    }

    private static Caller? ReadCaller(HttpRequest request)
    {
        // O dono do PC tem um id fixo: aceitá-lo aqui daria a alguém os dados "locais".
        if (!Guid.TryParseExact(request.Headers[UserHeader].ToString(), "D", out var id) || id == Guid.Empty || id == OwnerScope.LocalOwner)
            return null;
        var name = Uri.UnescapeDataString(request.Headers[NameHeader].ToString());
        return new Caller(id, name.Length > 80 ? name[..80] : name, UserRole.User, IsLocal: false);
    }

    private bool IsAsset(PathString path) =>
        path.Value is { Length: > 1 } value && value != "/index.html" && frontend.GetFileInfo(value) is { Exists: true, IsDirectory: false };

    private static bool SameOrigin(HttpRequest request) =>
        Uri.TryCreate(request.Headers.Origin.ToString(), UriKind.Absolute, out var origin)
        && string.Equals(origin.Authority, request.Host.ToString(), StringComparison.OrdinalIgnoreCase);

    private void IssueSpriteCookie(HttpContext context)
    {
        var expires = time.GetUtcNow().Add(SpriteCookieLife);
        var stamp = expires.ToUnixTimeSeconds().ToString(System.Globalization.CultureInfo.InvariantCulture);
        context.Response.Cookies.Append(SpriteCookie, $"{stamp}.{Sign(stamp)}", new CookieOptions
        {
            HttpOnly = true, Secure = true, SameSite = SameSiteMode.Strict, Path = SpritesPath, Expires = expires, IsEssential = true,
        });
    }

    private bool SpriteCookieValid(string? cookie) =>
        cookie?.Split('.') is [var stamp, var signature]
        && CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(signature), Encoding.ASCII.GetBytes(Sign(stamp)))
        && long.TryParse(stamp, out var seconds) && seconds > time.GetUtcNow().ToUnixTimeSeconds();

    private string Sign(string stamp) => Convert.ToHexStringLower(HMACSHA256.HashData(_secret, Encoding.UTF8.GetBytes("sprites:" + stamp)));

    private static Task DenyAsync(HttpContext context, int status, string code)
    {
        context.Response.StatusCode = status;
        context.Response.Headers.CacheControl = "no-store";
        return context.Response.WriteAsJsonAsync(new { error = code });
    }
}
