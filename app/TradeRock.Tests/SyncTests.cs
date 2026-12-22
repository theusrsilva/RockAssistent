using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using TradeRock.App;
using TradeRock.App.Sync;
using TradeRock.Core;
using TradeRock.Core.Storage;

namespace TradeRock.Tests;

/// <summary>
/// O caminho entre o PC e a versão online: faz o papel do nginx e do Amigues (código de conexão e token → cabeçalhos).
/// </summary>
public sealed class FakeGate(OnlineServer online) : HttpMessageHandler
{
    public readonly Dictionary<string, string> Tokens = [];
    public readonly List<string> Bodies = [];
    public readonly List<string> Paths = [];
    public string User = Guid.NewGuid().ToString();
    public bool Offline;
    public bool LoseNextResponse;

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        var path = request.RequestUri!.AbsolutePath;
        Assert.Equal("https", request.RequestUri.Scheme);
        Paths.Add($"{request.Method} {path}");
        if (Offline)
            throw new HttpRequestException("sem rede");
        var body = request.Content is null ? "" : await request.Content.ReadAsStringAsync(ct);
        Bodies.Add(body);
        if (path == "/api/pair")
            return Json(HttpStatusCode.Created, """{"device_code":"dc","user_code":"ABCD-1234","url":"https://amigues.example/rock-assistent/conectar?codigo=ABCD-1234","expires_in":600,"interval":5}""");
        if (path == "/api/pair/token")
        {
            var token = "token-" + Guid.NewGuid().ToString("N");
            Tokens[token] = User;
            return Json(HttpStatusCode.OK, $$"""{"status":"connected","token":"{{token}}","name":"Ana"}""");
        }
        var bearer = request.Headers.Authorization?.Parameter ?? "";
        if (path == "/api/pair/device")
        {
            Tokens.Remove(bearer);
            return new(HttpStatusCode.NoContent);
        }
        Assert.StartsWith("/api/sync/", path);
        var client = online.Client(Tokens.GetValueOrDefault(bearer), device: Tokens.ContainsKey(bearer) ? bearer : null, origin: null);
        using var forward = new HttpRequestMessage(request.Method, path);
        if (body.Length > 0)
            forward.Content = new StringContent(body, Encoding.UTF8, "application/json");
        var response = await client.SendAsync(forward, ct);
        if (LoseNextResponse)
        {
            LoseNextResponse = false;
            throw new HttpRequestException("caiu antes da resposta");
        }
        return response;
    }

    private static HttpResponseMessage Json(HttpStatusCode status, string body) => new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
}

public sealed class SyncTests : IAsyncLifetime
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;
    private const string Rules = """{"firstEncounterOnly":true,"nicknameRequired":false,"faintIsDeath":true,"speciesClause":false,"shinyClause":false,"dupesClause":false,"levelCapRequired":false,"custom":null}""";

    private sealed class Pc(FakeGate gate) : IAsyncDisposable
    {
        public readonly string Dir = Directory.CreateTempSubdirectory("traderock-pc-").FullName;
        public readonly SessionToken Token = SessionToken.Generate();
        public WebApplication App = null!;
        public HttpClient Http = null!;

        public async Task<Pc> StartAsync()
        {
            App = TradeRockServer.Create(["--data-dir", Dir, "--Sync:Url=https://rockassistent.example"], Token, b =>
            {
                b.WebHost.UseTestServer();
                b.Services.AddHttpClient(CloudClient.HttpName).ConfigurePrimaryHttpMessageHandler(() => gate).SetHandlerLifetime(Timeout.InfiniteTimeSpan);
            });
            await App.StartAsync();
            Http = App.GetTestClient();
            Http.DefaultRequestHeaders.Add("X-TradeRock-Token", Token.Value);
            return this;
        }

        public async Task<JsonElement> Send(HttpMethod method, string path, object? body = null, HttpStatusCode expected = HttpStatusCode.OK) =>
            await SyncTests.Send(Http, method, path, body, expected);

        public async Task ConnectAsync()
        {
            await Send(HttpMethod.Post, "/api/cloud/pair");
            Assert.Equal("connected", (await Send(HttpMethod.Post, "/api/cloud/pair/check")).GetProperty("status").GetString());
            await Send(HttpMethod.Post, "/api/cloud/preview");
            await SyncAsync("/api/cloud/confirm");
        }

        public async Task<JsonElement> SyncAsync(string path = "/api/cloud/sync", string? error = null)
        {
            var status = await Send(HttpMethod.Post, path);
            Assert.Equal(error, status.GetProperty("lastError").GetString());
            return status;
        }

        public async ValueTask DisposeAsync()
        {
            await App.DisposeAsync();
            try { Directory.Delete(Dir, recursive: true); } catch (IOException) { }
        }
    }

    private OnlineServer _online = null!;
    private FakeGate _gate = null!;
    private Pc _pc = null!;
    private HttpClient _web = null!;

    public async ValueTask InitializeAsync()
    {
        _online = await OnlineServer.StartAsync();
        _gate = new FakeGate(_online);
        _pc = await new Pc(_gate).StartAsync();
        _web = _online.Client(_gate.User);
    }

    public async ValueTask DisposeAsync()
    {
        await _pc.DisposeAsync();
        await _online.DisposeAsync();
    }

    private static async Task<JsonElement> Send(HttpClient http, HttpMethod method, string path, object? body = null, HttpStatusCode expected = HttpStatusCode.OK)
    {
        using var request = new HttpRequestMessage(method, path);
        if (body is not null)
            request.Content = body is string text ? new StringContent(text, Encoding.UTF8, "application/json") : JsonContent.Create(body);
        var response = await http.SendAsync(request, Ct);
        var content = await response.Content.ReadAsStringAsync(Ct);
        Assert.True(expected == response.StatusCode, $"{method} {path}: {(int)response.StatusCode} {content}");
        return content.Length == 0 ? default : JsonSerializer.Deserialize<JsonElement>(content);
    }

    private Task<JsonElement> Web(HttpMethod method, string path, object? body = null, HttpStatusCode expected = HttpStatusCode.OK) =>
        Send(_web, method, path, body, expected);

    private static Task Mark(HttpClient http, int species, bool owned = true) => Send(http, HttpMethod.Put, "/api/dex/collection",
        new { scope = "", speciesId = species, formId = 0, shiny = false, owned }, HttpStatusCode.NoContent);

    private static async Task<int[]> Marks(HttpClient http) => (await Send(http, HttpMethod.Get, "/api/dex/collection")).GetProperty("marks")
        .EnumerateArray().Select(m => m.GetProperty("speciesId").GetInt32()).ToArray();

    private static async Task AssertMarks(HttpClient http, int[] expected)
    {
        var marks = await Marks(http);
        Assert.Equal(expected, marks);
    }

    private static async Task<string> NewHunt(HttpClient http) => (await Send(http, HttpMethod.Post, "/api/hunts",
        new { species = 906, form = 0, gameKey = "sv", methodId = "masuda" })).GetProperty("id").GetString()!;

    private static async Task<(int, long)> Hunt(HttpClient http, string id)
    {
        var hunt = await Send(http, HttpMethod.Get, $"/api/hunts/{id}");
        return (hunt.GetProperty("count").GetInt32(), hunt.GetProperty("elapsedSeconds").GetInt64());
    }

    private static Task Count(HttpClient http, string id, int delta) => Send(http, HttpMethod.Post, $"/api/hunts/{id}/increment", new { delta });

    private static async Task<string> NewRun(HttpClient http, string name) => (await Send(http, HttpMethod.Post, "/api/nuzlocke",
        $$"""{"gameKey":"e","version":"emerald","name":"{{name}}","rules":{{Rules}},"starter":"mudkip"}""")).GetProperty("run").GetProperty("id").GetString()!;

    private static async Task<Dictionary<string, string>> Runs(HttpClient http) => (await Send(http, HttpMethod.Get, "/api/nuzlocke")).EnumerateArray()
        .ToDictionary(r => r.GetProperty("id").GetString()!, r => r.GetProperty("name").GetString()!);

    private static Task Rename(HttpClient http, string id, string name) => Send(http, HttpMethod.Put, $"/api/nuzlocke/{id}", new { name });

    [Fact]
    public async Task Desligada_por_padrao_e_sem_nenhum_pedido()
    {
        await Mark(_pc.Http, 1);
        var status = await _pc.SyncAsync();
        Assert.Equal("off", status.GetProperty("state").GetString());
        Assert.Empty(_gate.Paths);
    }

    [Fact]
    public async Task Primeira_vez_mostra_a_previa_guarda_uma_copia_e_junta_os_dois_lados()
    {
        await Mark(_pc.Http, 1);
        await Mark(_pc.Http, 4);
        await Mark(_web, 4);
        await Mark(_web, 7);
        var hunt = await NewHunt(_pc.Http);
        var run = await NewRun(_web, "Do celular");

        var pairing = await _pc.Send(HttpMethod.Post, "/api/cloud/pair");
        Assert.Equal("ABCD-1234", pairing.GetProperty("userCode").GetString());
        await _pc.Send(HttpMethod.Post, "/api/cloud/pair/check");
        // Conectado, mas sem confirmar: nada foi enviado.
        Assert.Equal("preview", (await _pc.SyncAsync()).GetProperty("state").GetString());
        Assert.DoesNotContain("POST /api/sync/exchange", _gate.Paths);

        var preview = await _pc.Send(HttpMethod.Post, "/api/cloud/preview");
        Assert.Equal((2, 1, 0), (preview.GetProperty("pc").GetProperty("marks").GetInt32(), preview.GetProperty("pc").GetProperty("hunts").GetInt32(), preview.GetProperty("pc").GetProperty("runs").GetInt32()));
        Assert.Equal((2, 0, 1), (preview.GetProperty("online").GetProperty("marks").GetInt32(), preview.GetProperty("online").GetProperty("hunts").GetInt32(), preview.GetProperty("online").GetProperty("runs").GetInt32()));

        var status = await _pc.SyncAsync("/api/cloud/confirm");
        Assert.Equal("on", status.GetProperty("state").GetString());
        Assert.Single(Directory.GetFiles(Path.Combine(_pc.Dir, "sync-backups")));
        await AssertMarks(_pc.Http, [1, 4, 7]);
        await AssertMarks(_web, [1, 4, 7]);
        Assert.Equal((0, 0), await Hunt(_web, hunt));
        // A run chega inteira: o inicial e os eventos também.
        var there = await Web(HttpMethod.Get, $"/api/nuzlocke/{run}");
        var here = await _pc.Send(HttpMethod.Get, $"/api/nuzlocke/{run}");
        Assert.Equal(there.GetRawText(), here.GetRawText());
    }

    [Fact]
    public async Task Marcar_e_desmarcar_dos_dois_lados()
    {
        await Mark(_pc.Http, 1);
        await Mark(_pc.Http, 4);
        await _pc.ConnectAsync();
        await Mark(_pc.Http, 1, owned: false);
        await Mark(_web, 4, owned: false);
        await Mark(_web, 7);
        await _pc.SyncAsync();
        await AssertMarks(_pc.Http, [7]);
        await AssertMarks(_web, [7]);
        // Parado, não há mais o que mandar.
        _gate.Bodies.Clear();
        await _pc.SyncAsync();
        Assert.Contains("\"items\":[]", Assert.Single(_gate.Bodies));
    }

    [Fact]
    public async Task Hunt_contada_nos_dois_lados_soma_e_resposta_perdida_nao_conta_em_dobro()
    {
        var hunt = await NewHunt(_pc.Http);
        await Count(_pc.Http, hunt, 100);
        await _pc.ConnectAsync();
        await Count(_pc.Http, hunt, 7);
        await Send(_pc.Http, HttpMethod.Put, $"/api/hunts/{hunt}", new { addElapsedSeconds = 60 });
        await Count(_web, hunt, 30);
        await Send(_web, HttpMethod.Put, $"/api/hunts/{hunt}", new { addElapsedSeconds = 15 });

        _gate.LoseNextResponse = true;
        await _pc.SyncAsync(error: "offline");
        Assert.Equal((137, 75), await Hunt(_web, hunt)); // o servidor recebeu
        await Count(_pc.Http, hunt, 2); // e a pessoa seguiu contando
        await Count(_web, hunt, 1);
        await _pc.SyncAsync();
        Assert.Equal((140, 75), await Hunt(_web, hunt));
        Assert.Equal((140, 75), await Hunt(_pc.Http, hunt));
    }

    [Fact]
    public async Task Dois_pcs_da_mesma_conta()
    {
        await using var other = await new Pc(_gate).StartAsync();
        var hunt = await NewHunt(_pc.Http);
        await _pc.ConnectAsync();
        await other.ConnectAsync();
        await Count(_pc.Http, hunt, 5);
        await Count(other.Http, hunt, 3);
        await _pc.SyncAsync();
        await other.SyncAsync();
        await _pc.SyncAsync();
        foreach (var http in new[] { _pc.Http, other.Http, _web })
            Assert.Equal((8, 0), await Hunt(http, hunt));
        await _pc.Send(HttpMethod.Delete, $"/api/hunts/{hunt}", expected: HttpStatusCode.NoContent);
        await _pc.SyncAsync();
        await other.SyncAsync();
        await other.Send(HttpMethod.Get, $"/api/hunts/{hunt}", expected: HttpStatusCode.NotFound);
    }

    [Theory]
    [InlineData("pc", "No PC", "No celular (cópia)")]
    [InlineData("online", "No celular", "No PC (cópia)")]
    public async Task Run_mexida_nos_dois_lados_a_pessoa_escolhe_e_a_outra_vira_copia(string keep, string kept, string copy)
    {
        var run = await NewRun(_pc.Http, "Emerald");
        await _pc.ConnectAsync();
        await Rename(_pc.Http, run, "No PC");
        await Rename(_web, run, "No celular");
        var status = await _pc.SyncAsync();
        var conflict = Assert.Single(status.GetProperty("conflicts").EnumerateArray());
        Assert.Equal(("No PC", "No celular"), (conflict.GetProperty("pc").GetProperty("name").GetString(), conflict.GetProperty("online").GetProperty("name").GetString()));

        // Sem escolher, cada lado segue com a sua, e o resto continua sincronizando.
        await Mark(_pc.Http, 25);
        await _pc.SyncAsync();
        await AssertMarks(_web, [25]);
        Assert.Equal("No PC", (await Runs(_pc.Http))[run]);
        Assert.Equal("No celular", (await Runs(_web))[run]);

        var resolved = await _pc.Send(HttpMethod.Post, $"/api/cloud/conflicts/{run}", new { keep, copySuffix = " (cópia)" });
        Assert.Empty(resolved.GetProperty("conflicts").EnumerateArray());
        await _pc.SyncAsync();
        foreach (var http in new[] { _pc.Http, _web })
        {
            var runs = await Runs(http);
            Assert.Equal(kept, runs[run]);
            var id = Assert.Single(runs, r => r.Key != run);
            Assert.Equal(copy, id.Value);
            // A cópia é uma run de verdade: tem o inicial e aceita mudanças.
            Assert.Contains("mudkip", (await Send(http, HttpMethod.Get, $"/api/nuzlocke/{id.Key}")).GetRawText());
            await Rename(http, id.Key, copy);
        }
    }

    [Fact]
    public async Task Run_em_conflito_apagada_no_pc_sai_dos_dois_lados()
    {
        var run = await NewRun(_pc.Http, "Emerald");
        await _pc.ConnectAsync();
        await Rename(_pc.Http, run, "No PC");
        await Rename(_web, run, "No celular");
        await _pc.SyncAsync();
        await _pc.Send(HttpMethod.Delete, $"/api/nuzlocke/{run}", expected: HttpStatusCode.NoContent);
        Assert.Empty((await _pc.SyncAsync()).GetProperty("conflicts").EnumerateArray());
        Assert.Empty(await Runs(_web));
    }

    [Fact]
    public async Task Preferencia_mais_nova_vence_e_a_da_hunt_apagada_nao_volta()
    {
        var hunt = await NewHunt(_pc.Http);
        await Send(_pc.Http, HttpMethod.Put, "/api/settings/preferences",
            new Dictionary<string, object> { ["theme"] = "light", [$"hunt.step.{hunt}"] = 5, ["pins.dock"] = new { right = 1, bottom = 2 } });
        await _pc.ConnectAsync();
        var there = await Web(HttpMethod.Get, "/api/settings/preferences");
        Assert.Equal("light", there.GetProperty("theme").GetProperty("value").GetString());
        Assert.Equal(5, there.GetProperty($"hunt.step.{hunt}").GetProperty("value").GetInt32());
        Assert.False(there.TryGetProperty("pins.dock", out _)); // a posição é de cada tela

        await Send(_pc.Http, HttpMethod.Put, "/api/settings/preferences", new { theme = "system" });
        await Send(_web, HttpMethod.Put, "/api/settings/preferences", new { theme = "dark" });
        await _web.DeleteAsync($"/api/hunts/{hunt}", Ct);
        await _pc.SyncAsync();
        await _pc.SyncAsync();
        foreach (var http in new[] { _pc.Http, _web })
        {
            var prefs = await Send(http, HttpMethod.Get, "/api/settings/preferences");
            Assert.Equal("dark", prefs.GetProperty("theme").GetProperty("value").GetString());
            Assert.False(prefs.TryGetProperty($"hunt.step.{hunt}", out _));
        }
        Assert.Equal(1, (await _pc.Send(HttpMethod.Get, "/api/settings/preferences")).GetProperty("pins.dock").GetProperty("value").GetProperty("right").GetInt32());
    }

    [Fact]
    public async Task Fixados_vao_juntos()
    {
        static object Pin(int s) => new { species = s, formId = (int?)null, game = "sv", name = $"P{s}" };
        await Send(_pc.Http, HttpMethod.Put, "/api/dex/pins", new[] { Pin(1), Pin(2) });
        await _pc.ConnectAsync();
        await Send(_web, HttpMethod.Put, "/api/dex/pins", new[] { Pin(2), Pin(3) });
        await Send(_pc.Http, HttpMethod.Put, "/api/dex/pins", new[] { Pin(1), Pin(2), Pin(4) });
        await _pc.SyncAsync();
        var pins = (await _pc.Send(HttpMethod.Get, "/api/dex/pins")).GetRawText();
        Assert.Equal(pins, (await Web(HttpMethod.Get, "/api/dex/pins")).GetRawText());
        Assert.Equal([2, 3, 4], JsonSerializer.Deserialize<JsonElement>(pins).EnumerateArray().Select(p => p.GetProperty("species").GetInt32()));
    }

    [Fact]
    public async Task Montagens_do_competitivo_vao_juntas_e_a_salva_por_ultimo_vence()
    {
        const string path = "/api/dex/competitive/460/builds";
        async Task<string> Names(HttpClient http) =>
            string.Join(',', (await Send(http, HttpMethod.Get, path)).EnumerateArray().Select(b => b.GetProperty("name").GetString()).Order(StringComparer.OrdinalIgnoreCase));
        var id = (await Send(_pc.Http, HttpMethod.Post, path, CompetitiveBuildApiTests.Body("Do PC"))).GetProperty("id").GetString();
        await Send(_web, HttpMethod.Post, path, CompetitiveBuildApiTests.Body("Do celular"));
        await _pc.ConnectAsync();
        Assert.Equal("Do celular,Do PC", await Names(_pc.Http));
        Assert.Equal("Do celular,Do PC", await Names(_web));

        // Salva nos dois lados: fica a última.
        await Send(_pc.Http, HttpMethod.Put, $"/api/dex/competitive/builds/{id}", CompetitiveBuildApiTests.Body("Antes"));
        await Task.Delay(20, Ct);
        await Send(_web, HttpMethod.Put, $"/api/dex/competitive/builds/{id}", CompetitiveBuildApiTests.Body("Depois"));
        await _pc.SyncAsync();
        Assert.Equal("Depois,Do celular", await Names(_pc.Http));
        Assert.Equal("Depois,Do celular", await Names(_web));

        // Apagada online: some do PC, e não volta.
        await Send(_web, HttpMethod.Delete, $"/api/dex/competitive/builds/{id}", null, HttpStatusCode.NoContent);
        await _pc.SyncAsync();
        await _pc.SyncAsync();
        Assert.Equal("Do celular", await Names(_pc.Http));
        Assert.Equal("Do celular", await Names(_web));
    }

    [Fact]
    public async Task Sem_internet_o_app_segue_e_junta_quando_voltar()
    {
        await _pc.ConnectAsync();
        _gate.Offline = true;
        await Mark(_pc.Http, 25);
        await _pc.SyncAsync(error: "offline");
        await Mark(_pc.Http, 26);
        await AssertMarks(_pc.Http, [25, 26]);
        _gate.Offline = false;
        await _pc.SyncAsync();
        await AssertMarks(_web, [25, 26]);
    }

    [Fact]
    public async Task Token_cancelado_para_de_sincronizar_e_religar_nao_duplica_nada()
    {
        var hunt = await NewHunt(_pc.Http);
        await Count(_pc.Http, hunt, 10);
        await _pc.ConnectAsync();
        _gate.Tokens.Clear();
        await Count(_pc.Http, hunt, 1);
        await _pc.SyncAsync(error: "denied");
        Assert.Equal((10, 0), await Hunt(_web, hunt));

        await _pc.Send(HttpMethod.Delete, "/api/cloud");
        Assert.False(File.Exists(Path.Combine(_pc.Dir, "sync.token")));
        Assert.Equal((11, 0), await Hunt(_pc.Http, hunt));
        await _pc.ConnectAsync();
        Assert.Equal((11, 0), await Hunt(_web, hunt));
    }

    [Fact]
    public async Task Trocar_de_conta_do_Amigues_nao_mistura_nem_perde()
    {
        var run = await NewRun(_pc.Http, "Emerald");
        var hunt = await NewHunt(_pc.Http);
        await Send(_pc.Http, HttpMethod.Put, "/api/settings/preferences", new Dictionary<string, object> { [$"hunt.step.{hunt}"] = 3 });
        await _pc.ConnectAsync();
        await _pc.Send(HttpMethod.Delete, "/api/cloud");
        _gate.User = Guid.NewGuid().ToString();
        var other = _online.Client(_gate.User);
        await _pc.ConnectAsync();
        // Os ids já são da primeira conta neste servidor: na segunda, entram com ids novos.
        Assert.Equal("Emerald", Assert.Single(await Runs(other)).Value);
        var copied = Assert.Single((await Send(other, HttpMethod.Get, "/api/hunts")).EnumerateArray()).GetProperty("id").GetString();
        Assert.Equal(3, (await Send(other, HttpMethod.Get, "/api/settings/preferences")).GetProperty($"hunt.step.{copied}").GetProperty("value").GetInt32());
        Assert.Equal(run, Assert.Single(await Runs(_web)).Key); // a primeira conta não mudou
        Assert.Single(await Runs(_pc.Http));
    }

    [Fact]
    public async Task Servidor_que_voltou_de_uma_copia_junta_de_novo()
    {
        await Mark(_pc.Http, 1);
        await _pc.ConnectAsync();
        await using (var db = await _online.App.Services.GetRequiredService<IDbContextFactory<TradeRockDb>>().CreateDbContextAsync(Ct))
        {
            await db.SyncItems.IgnoreQueryFilters().ExecuteDeleteAsync(Ct);
            await db.SyncStates.IgnoreQueryFilters().ExecuteDeleteAsync(Ct);
            await db.DexMarks.IgnoreQueryFilters().ExecuteDeleteAsync(Ct);
        }
        await Mark(_web, 4);
        await _pc.SyncAsync();
        await AssertMarks(_pc.Http, [1, 4]);
        await AssertMarks(_web, [1, 4]);
    }

    [Fact]
    public async Task Nada_do_pc_vai_junto()
    {
        // Tudo o que nunca pode sair, com um texto fácil de achar.
        const string secret = "NAO-PODE-SAIR";
        File.WriteAllText(Path.Combine(_pc.Dir, "keys", "prod.keys"), secret);
        File.WriteAllText(Path.Combine(_pc.Dir, "logs", "x.log"), secret);
        await using (var db = await _pc.App.Services.GetRequiredService<IDbContextFactory<TradeRockDb>>().CreateDbContextAsync(Ct))
        {
            db.Settings.Add(new SettingEntry { Key = "save-folders-teste", Json = $"\"/home/{secret}\"" });
            db.TrainerPresets.Add(new TrainerPreset { Name = secret, Label = secret });
            db.Tags.Add(new Tag { Name = secret, Color = "red" });
            await db.SaveChangesAsync(Ct);
        }
        await Mark(_pc.Http, 1);
        await NewRun(_pc.Http, "Emerald");
        await NewHunt(_pc.Http);
        await _pc.ConnectAsync();
        await _pc.SyncAsync();

        var sent = string.Join('\n', _gate.Bodies);
        Assert.DoesNotContain(secret, sent);
        Assert.DoesNotContain(_pc.Dir, sent);
        Assert.DoesNotContain(Environment.MachineName, sent);
        Assert.DoesNotContain(Environment.UserName + "\"", sent);
        var kinds = _gate.Bodies.Where(b => b.Contains("\"items\"")).SelectMany(b => JsonSerializer.Deserialize<JsonElement>(b).GetProperty("items").EnumerateArray())
            .Select(i => i.GetProperty("kind").GetString()).Distinct();
        Assert.Subset(SyncData.Kinds.ToHashSet(), kinds.ToHashSet()!);

        // O token: arquivo só do usuário, fora do banco, da cópia, dos logs e da API.
        var token = await File.ReadAllTextAsync(Path.Combine(_pc.Dir, "sync.token"), Ct);
        if (!OperatingSystem.IsWindows())
            Assert.Equal(UnixFileMode.UserRead | UnixFileMode.UserWrite, File.GetUnixFileMode(Path.Combine(_pc.Dir, "sync.token")));
        Assert.DoesNotContain(token, (await _pc.Send(HttpMethod.Get, "/api/cloud")).GetRawText());
        foreach (var file in Directory.GetFiles(_pc.Dir, "*", SearchOption.AllDirectories).Where(f => !f.EndsWith("sync.token")))
        {
            await using var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            using var reader = new StreamReader(stream, Encoding.Latin1);
            Assert.False((await reader.ReadToEndAsync(Ct)).Contains(token), file);
        }
    }

    [Fact]
    public async Task O_servidor_confere_tudo_o_que_chega()
    {
        await NewRun(_web, "Da Ana");
        var stolen = Assert.Single(await Runs(_web)).Key;
        var bia = _online.Client(Guid.NewGuid().ToString(), device: "d1", origin: null);
        var id = Guid.NewGuid();
        var hunt = SyncData.ToJson(new HuntDoc(25, 0, "sv", "masuda", "{}", 1, 1, DateTimeOffset.UnixEpoch, null, false, null));
        PushItem[] bad =
        [
            new("vault", "x", null, "{}"), new("mark", "/99999/99999/0", null, "true"), new("mark", "/1/0/0", null, "\"x\""), new("mark", "../1/1/0", null, "true"),
            new("pref", "my-trainer", null, """{"value":"x","updatedAt":"2026-01-01T00:00:00Z"}"""), new("pref", "theme", null, """{"value":"roxo","updatedAt":"2026-01-01T00:00:00Z"}"""),
            new("pref", "theme", null, "não é json"), new("pins", "", null, "[{\"species\":0}]"), new("pins", "outra", null, null),
            new("hunt", id.ToString("N"), null, hunt), new("hunt", id.ToString(), null, hunt.Replace("\"count\":1", "\"count\":-1")),
            new("hunt", Guid.NewGuid().ToString(), null, hunt.Replace("masuda", "inventado")), new("run", id.ToString(), null, "{}"),
            new("run", stolen, null, null),
            new("build", Guid.NewGuid().ToString(), null, SyncData.ToJson(new BuildDoc(460, 0, "champions", "Nome", "{}", DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch))),
            new("build", Guid.NewGuid().ToString(), null, "{}"),
        ];
        var response = await Send(bia, HttpMethod.Post, "/api/sync/exchange", new ExchangeRequest(1, Guid.NewGuid(), 0, [.. bad]));
        Assert.Equal(bad.Length, response.GetProperty("rejected").GetArrayLength());
        Assert.Equal("id_taken", response.GetProperty("rejected").EnumerateArray().Single(r => r.GetProperty("key").GetString() == stolen).GetProperty("error").GetString());
        Assert.Equal(0, response.GetProperty("items").GetArrayLength());
        Assert.Equal("Da Ana", (await Runs(_web))[stolen]);

        // Relógio adiantado não trava a preferência para sempre.
        await Send(bia, HttpMethod.Post, "/api/sync/exchange", new ExchangeRequest(1, Guid.NewGuid(), 0, [new("pref", "theme", null, """{"value":"dark","updatedAt":"2099-01-01T00:00:00+00:00"}""")]));
        var summary = await Send(bia, HttpMethod.Get, "/api/sync/summary");
        Assert.Equal(1, summary.GetProperty("counts").GetProperty("prefs").GetInt32());
        await using var db = await _online.App.Services.GetRequiredService<IDbContextFactory<TradeRockDb>>().CreateDbContextAsync(Ct);
        Assert.DoesNotContain("2099", (await db.Settings.SingleAsync(s => s.Key.StartsWith("pref:theme@"), Ct)).Json);
    }

    [Fact]
    public async Task Pedido_invalido_ou_de_outra_versao_e_recusado()
    {
        var device = _online.Client(_gate.User, device: "d1", origin: null);
        await Send(device, HttpMethod.Post, "/api/sync/exchange", "{", HttpStatusCode.BadRequest);
        await Send(device, HttpMethod.Post, "/api/sync/exchange", "null", HttpStatusCode.BadRequest);
        await Send(device, HttpMethod.Post, "/api/sync/exchange", """{"protocol":1,"pushId":"00000000-0000-0000-0000-000000000000","cursor":0,"items":[]}""", HttpStatusCode.BadRequest);
        await Send(device, HttpMethod.Post, "/api/sync/exchange", $$"""{"protocol":1,"pushId":"{{Guid.NewGuid()}}","cursor":0,"items":[null]}""", HttpStatusCode.BadRequest);
        var old = await Send(device, HttpMethod.Post, "/api/sync/exchange", $$"""{"protocol":0,"pushId":"{{Guid.NewGuid()}}","cursor":0,"items":[]}""", HttpStatusCode.Conflict);
        Assert.Equal("app_outdated", old.GetProperty("error").GetString());
    }
}
