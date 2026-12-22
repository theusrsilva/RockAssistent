using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using TradeRock.App;
using TradeRock.App.Online;
using TradeRock.Core;
using TradeRock.Core.Storage;

namespace TradeRock.Tests;

/// <summary>Versão online em memória, com os cabeçalhos que o nginx mandaria.</summary>
public sealed class OnlineServer : IAsyncDisposable
{
    public const string Secret = "segredo-de-teste-0123456789abcdef0123456789";
    public const string Host = "rockassistent.example";
    private readonly string _dataDir = Directory.CreateTempSubdirectory("traderock-online-").FullName;

    public WebApplication App { get; private set; } = null!;

    public static string[] Args(string dataDir) =>
        ["--online", "--data-dir", dataDir, "--bind", "0.0.0.0", "--allowed-hosts", $"{Host};127.0.0.1", $"--Server:GateSecret={Secret}"];

    public static async Task<OnlineServer> StartAsync(Action<WebApplicationBuilder>? configure = null)
    {
        var server = new OnlineServer();
        server.App = TradeRockServer.Create(Args(server._dataDir), configure: b =>
        {
            b.WebHost.UseTestServer();
            configure?.Invoke(b);
        });
        await server.App.StartAsync();
        return server;
    }

    /// <param name="user">Null = o Amigues disse que ninguém entrou.</param>
    public HttpClient Client(string? user, string? device = null, string? secret = Secret, string? origin = "https://" + Host)
    {
        var client = App.GetTestClient();
        client.BaseAddress = new Uri($"https://{Host}/");
        if (secret is not null)
            client.DefaultRequestHeaders.Add(OnlineAuthMiddleware.GateHeader, secret);
        if (user is not null)
            client.DefaultRequestHeaders.Add(OnlineAuthMiddleware.UserHeader, user);
        client.DefaultRequestHeaders.Add(OnlineAuthMiddleware.NameHeader, "Jos%C3%A9");
        if (device is not null)
            client.DefaultRequestHeaders.Add(OnlineAuthMiddleware.DeviceHeader, device);
        if (origin is not null)
            client.DefaultRequestHeaders.Add("Origin", origin);
        return client;
    }

    public async ValueTask DisposeAsync()
    {
        await App.DisposeAsync();
        try { Directory.Delete(_dataDir, recursive: true); } catch (IOException) { }
    }
}

public sealed class OnlineRoutesTests
{
    private static List<string> Keys(WebApplication app) => ((IEndpointRouteBuilder)app).DataSources
        .SelectMany(s => s.Endpoints).OfType<RouteEndpoint>()
        .SelectMany(OnlineRoutes.Keys).Where(k => k.Contains(" /api")).Distinct().ToList();

    [Fact]
    public async Task Toda_rota_do_app_esta_classificada_como_online_ou_so_no_pc()
    {
        var dir = Directory.CreateTempSubdirectory("traderock-routes-").FullName;
        await using var app = TradeRockServer.Create(["--data-dir", dir], SessionToken.Generate(), b => b.WebHost.UseTestServer());
        var keys = Keys(app);
        Assert.True(keys.Count > 100, $"só {keys.Count} rotas encontradas");

        Assert.Equal([], keys.Where(k => !OnlineRoutes.Allowed.Contains(k) && !OnlineRoutes.IsLocalOnly(k)));
        // Nas duas listas, a permissão venceria sem ninguém perceber.
        Assert.Equal([], OnlineRoutes.Allowed.Where(OnlineRoutes.IsLocalOnly));
        // Regra que não acha rota nenhuma: nome trocado.
        Assert.Equal([], OnlineRoutes.LocalOnly.Where(rule => !keys.Any(k => rule[0] == '/'
            ? k[(k.IndexOf(' ') + 1)..] is var path && (path == rule || path.StartsWith(rule + "/")) : k == rule)));
    }

    [Fact]
    public async Task Online_so_registra_as_rotas_permitidas()
    {
        await using var server = await OnlineServer.StartAsync();
        Assert.Equal(OnlineRoutes.Allowed.Order(), Keys(server.App).Order());
    }

    [Fact]
    public void Rota_sem_classificacao_impede_de_abrir()
    {
        var app = WebApplication.CreateBuilder().Build();
        var routes = new OnlineRouteBuilder(app);
        routes.MapGet("/api/nova", () => "x");
        Assert.Contains("/api/nova", Assert.Throws<InvalidOperationException>(routes.Publish).Message);
    }
}

public sealed class OnlineModeTests : IAsyncLifetime
{
    private static readonly string Ana = Guid.NewGuid().ToString();
    private static readonly string Bia = Guid.NewGuid().ToString();
    private static CancellationToken Ct => TestContext.Current.CancellationToken;
    private OnlineServer _server = null!;

    public async ValueTask InitializeAsync() => _server = await OnlineServer.StartAsync();
    public ValueTask DisposeAsync() => _server.DisposeAsync();

    private static async Task<string> Error(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>(Ct)).GetProperty("error").GetString()!;

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("curto")]
    public void Sem_segredo_o_servidor_nao_abre(string? secret)
    {
        var dir = Directory.CreateTempSubdirectory("traderock-online-").FullName;
        Assert.Throws<InvalidOperationException>(() => TradeRockServer.Create(["--online", "--data-dir", dir, $"--Server:GateSecret={secret}"]));
    }

    [Fact]
    public async Task Sem_o_segredo_do_nginx_so_a_saude_responde()
    {
        foreach (var secret in new[] { null, "", "errado", OnlineServer.Secret + "x" })
        {
            var client = _server.Client(Ana, secret: secret);
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/health", Ct)).StatusCode);
            foreach (var path in new[] { "/", "/icon.svg", "/api/hunts", "/api/auth/me", "/api/sprites/25" })
                Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(path, Ct)).StatusCode);
        }
    }

    [Fact]
    public async Task Sem_login_a_api_responde_json_401_e_a_pagina_mostra_o_botao_de_entrar()
    {
        var client = _server.Client(null);
        var api = await client.GetAsync("/api/hunts", Ct);
        Assert.Equal(HttpStatusCode.Unauthorized, api.StatusCode);
        Assert.Equal("online_login_required", await Error(api));

        var page = await client.GetAsync("/pokedex", Ct);
        Assert.Equal(HttpStatusCode.Unauthorized, page.StatusCode);
        Assert.Contains("https://amigues.matheusrocha.tech/rock-assistent/entrar", await page.Content.ReadAsStringAsync(Ct));
        Assert.Contains("no-store", page.Headers.CacheControl!.ToString());
    }

    [Theory]
    [InlineData("00000000-0000-0000-0000-000000000001")] // o dono do PC
    [InlineData("00000000-0000-0000-0000-000000000000")]
    [InlineData("admin")]
    [InlineData("{6f9619ff-8b86-d011-b42d-00cf4fc964ff}")]
    public async Task Identidade_invalida_ou_do_dono_do_pc_e_recusada(string user) =>
        Assert.Equal(HttpStatusCode.Unauthorized, (await _server.Client(user).GetAsync("/api/hunts", Ct)).StatusCode);

    [Fact]
    public async Task Ninguem_e_o_pc_nem_administrador()
    {
        var me = await _server.Client(Ana).GetFromJsonAsync<JsonElement>("/api/auth/me", Ct);
        Assert.False(me.GetProperty("local").GetBoolean());
        Assert.Equal("user", me.GetProperty("role").GetString());
        Assert.Equal("José", me.GetProperty("username").GetString());
        Assert.Equal("https://amigues.matheusrocha.tech/rock-assistent/sair", me.GetProperty("online").GetProperty("logoutUrl").GetString());
    }

    [Fact]
    public async Task Rotas_do_pc_nao_existem()
    {
        var client = _server.Client(Ana);
        foreach (var path in new[] { "/api/vault", "/api/boxes", "/api/setup", "/api/setup/keys", "/api/logs", "/api/fs/folders", "/api/server",
                     "/api/trades", "/api/engines", "/api/update", "/api/hunts/events", "/api/settings/trade", "/api/settings/save-folders" })
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(path, Ct)).StatusCode);
        foreach (var path in new[] { "/api/app/close", "/api/vgc/usage/refresh", "/api/vgc/paste/fetch", "/api/auth/login" })
            Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsJsonAsync(path, new { }, Ct)).StatusCode);
    }

    [Fact]
    public async Task Servicos_do_pc_nao_sao_registrados()
    {
        var services = _server.App.Services;
        Assert.Null(services.GetService<TradeRock.Core.Setup.ProdKeys>());
        Assert.Null(services.GetService<TradeRock.Core.Trading.TradeCoordinator>());
        Assert.Null(services.GetService<TradeRock.Core.Updates.UpdateService>());
        Assert.Null(services.GetService<TradeRock.Core.Storage.PokemonStore>());
        await Task.CompletedTask;
    }

    [Fact]
    public async Task Cada_conta_so_ve_os_proprios_dados()
    {
        var (ana, bia) = (_server.Client(Ana), _server.Client(Bia));
        var created = await ana.PostAsJsonAsync("/api/hunts", new { species = 25, form = 0, gameKey = "sv", methodId = "sv_wild" }, Ct);
        if (created.StatusCode != HttpStatusCode.OK)
        {
            var games = await ana.GetFromJsonAsync<JsonElement>("/api/hunts/species/25/games", Ct);
            var game = games[0];
            created = await ana.PostAsJsonAsync("/api/hunts", new { species = 25, form = 0, gameKey = game.GetProperty("gameKey").GetString(),
                methodId = game.GetProperty("methods")[0].GetProperty("id").GetString() }, Ct);
        }
        var id = (await created.EnsureSuccessStatusCode().Content.ReadFromJsonAsync<JsonElement>(Ct)).GetProperty("id").GetString();
        await ana.PutAsJsonAsync("/api/dex/collection", new { scope = "", speciesId = 25, formId = 0, shiny = false, owned = true }, Ct);
        await ana.PutAsJsonAsync("/api/dex/pins", new[] { new { species = 25, name = "Pikachu", game = "sv" } }, Ct);

        Assert.Equal(HttpStatusCode.NotFound, (await bia.GetAsync($"/api/hunts/{id}", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await bia.DeleteAsync($"/api/hunts/{id}", Ct)).StatusCode);
        Assert.Equal(0, (await bia.GetFromJsonAsync<JsonElement>("/api/hunts", Ct)).GetArrayLength());
        Assert.Equal(0, (await bia.GetFromJsonAsync<JsonElement>("/api/dex/pins", Ct)).GetArrayLength());
        Assert.Equal(1, (await ana.GetFromJsonAsync<JsonElement>("/api/hunts", Ct)).GetArrayLength());
        Assert.Equal(1, (await ana.GetFromJsonAsync<JsonElement>("/api/dex/pins", Ct)).GetArrayLength());
    }

    [Theory]
    [InlineData("https://outro.example")]
    [InlineData("null")]
    [InlineData(null)]
    public async Task Alteracao_de_outra_origem_e_recusada(string? origin)
    {
        var response = await _server.Client(Ana, origin: origin).PutAsJsonAsync("/api/dex/pins", Array.Empty<object>(), Ct);
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal("csrf", await Error(response));
    }

    [Fact]
    public async Task Token_do_app_do_pc_so_abre_a_sincronizacao_e_a_pagina_nao_sincroniza()
    {
        var device = _server.Client(Ana, device: Guid.NewGuid().ToString(), origin: null);
        foreach (var path in new[] { "/api/hunts", "/api/auth/me", "/api/sprites/25" })
            Assert.Equal(HttpStatusCode.Forbidden, (await device.GetAsync(path, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await device.GetAsync("/", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await _server.Client(Ana).GetAsync("/api/sync/summary", Ct)).StatusCode);
    }

    [Fact]
    public async Task Sprites_pedem_o_cookie_assinado_que_so_quem_entrou_recebe()
    {
        var anonymous = _server.Client(null);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/sprites/25", Ct)).StatusCode);

        var me = await _server.Client(Ana).GetAsync("/api/auth/me", Ct);
        var setCookie = Assert.Single(me.Headers.GetValues("Set-Cookie"));
        Assert.Contains("httponly", setCookie);
        Assert.Contains("secure", setCookie);
        Assert.Contains("samesite=strict", setCookie);
        var cookie = setCookie.Split(';')[0];

        async Task<HttpStatusCode> Get(string path, string value)
        {
            var request = new HttpRequestMessage(HttpMethod.Get, path);
            request.Headers.Add("Cookie", value);
            return (await anonymous.SendAsync(request, Ct)).StatusCode;
        }
        Assert.Equal(HttpStatusCode.OK, await Get("/api/sprites/25", cookie));
        Assert.Equal(HttpStatusCode.Unauthorized, await Get("/api/hunts", cookie));
        Assert.Equal(HttpStatusCode.Unauthorized, await Get("/api/sprites/25", cookie[..^1] + (cookie[^1] == '0' ? '1' : '0')));
        Assert.Equal(HttpStatusCode.Unauthorized, await Get("/api/sprites/25", $"{OnlineAuthMiddleware.SpriteCookie}=9999999999.abc"));
    }

    [Fact]
    public async Task Limite_de_pedidos_e_por_conta()
    {
        var ana = _server.Client(Ana);
        HttpStatusCode last = default;
        for (var i = 0; i <= OnlineSetup.RequestsPerMinute; i++)
            last = (await ana.GetAsync("/api/auth/me", Ct)).StatusCode;
        Assert.Equal(HttpStatusCode.TooManyRequests, last);
        Assert.Equal(HttpStatusCode.OK, (await _server.Client(Bia).GetAsync("/api/auth/me", Ct)).StatusCode);
    }

    [Fact]
    public async Task Host_desconhecido_e_recusado()
    {
        var client = _server.Client(Ana);
        client.BaseAddress = new Uri("https://outro.example/");
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/auth/me", Ct)).StatusCode);
    }
}
