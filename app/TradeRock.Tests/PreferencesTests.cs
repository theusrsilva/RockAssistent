using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.Sqlite;
using TradeRock.App;
using TradeRock.App.Server;
using TradeRock.Core;

namespace TradeRock.Tests;

/// <summary>Preferências no banco (D45): sobrevivem a fechar e abrir o app, que muda de porta a cada vez.</summary>
public sealed class PreferencesTests : IAsyncLifetime
{
    private const string Path = "/api/settings/preferences";
    private readonly string _dir = Directory.CreateTempSubdirectory("traderock-prefs-").FullName;
    private WebApplication _app = null!;
    private HttpClient _client = null!;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public async ValueTask InitializeAsync() => await OpenAsync();

    private async Task OpenAsync()
    {
        var token = SessionToken.Generate();
        _app = TradeRockServer.Create(["--data-dir", _dir], token, b => b.WebHost.UseTestServer());
        await _app.StartAsync(Ct);
        _client = _app.GetTestClient();
        _client.BaseAddress = new Uri("http://127.0.0.1/");
        _client.DefaultRequestHeaders.Add(SessionAuthMiddleware.HeaderName, token.Value);
    }

    public async ValueTask DisposeAsync()
    {
        await _app.DisposeAsync();
        SqliteConnection.ClearAllPools();
        try { Directory.Delete(_dir, true); } catch (IOException) { }
    }

    private Task<HttpResponseMessage> PutAsync(string json) =>
        _client.PutAsync(Path, new StringContent(json, System.Text.Encoding.UTF8, "application/json"), Ct);

    private Task<JsonElement> GetAsync() => _client.GetFromJsonAsync<JsonElement>(Path, Ct);

    [Fact]
    public async Task Continuam_depois_de_fechar_e_abrir_o_app()
    {
        Assert.Equal("{}", (await GetAsync()).ToString());
        (await PutAsync("""{"dex.game":"sv","dex.allGames":false,"theme":"dark","vgc.myTeam":"Pikachu","pins.dock":{"right":12.5,"bottom":0},"dex.calc":{"foe":null}}""")).EnsureSuccessStatusCode();
        await _app.DisposeAsync();
        await OpenAsync();
        var saved = await GetAsync();
        Assert.Equal("sv", saved.GetProperty("dex.game").GetProperty("value").GetString());
        Assert.Equal("Pikachu", saved.GetProperty("vgc.myTeam").GetProperty("value").GetString());
        Assert.Equal("""{"foe":null}""", saved.GetProperty("dex.calc").GetProperty("value").GetRawText());
        Assert.Equal(12.5, saved.GetProperty("pins.dock").GetProperty("value").GetProperty("right").GetDouble());
        Assert.Equal(TimeSpan.Zero, saved.GetProperty("theme").GetProperty("updatedAt").GetDateTimeOffset().Offset);
    }

    [Fact]
    public async Task Cada_chave_tem_a_sua_data_e_o_mesmo_valor_nao_mexe_nela()
    {
        (await PutAsync("""{"theme":"dark","language":"en"}""")).EnsureSuccessStatusCode();
        var before = await GetAsync();
        await Task.Delay(20, Ct);
        (await PutAsync("""{"theme":"dark"}""")).EnsureSuccessStatusCode();
        Assert.Equal(before.ToString(), (await GetAsync()).ToString());

        (await PutAsync("""{"theme":null}""")).EnsureSuccessStatusCode();
        var after = await GetAsync();
        var theme = after.GetProperty("theme");
        Assert.Equal(JsonValueKind.Null, theme.GetProperty("value").ValueKind);
        Assert.True(theme.GetProperty("updatedAt").GetDateTimeOffset() > before.GetProperty("theme").GetProperty("updatedAt").GetDateTimeOffset());
        Assert.Equal(before.GetProperty("language").ToString(), after.GetProperty("language").ToString());
    }

    [Theory]
    [InlineData("nada", "1", "preference_unknown")]
    [InlineData("theme@x", "\"dark\"", "preference_unknown")]
    [InlineData("guides.starter.zz", "\"charmander\"", "preference_unknown")]
    [InlineData("hunt.step.1", "2", "preference_unknown")]
    [InlineData("dex.draft.abc", "{}", "preference_unknown")]
    [InlineData("dex.draft.460", "[]", "preference_invalid")]
    [InlineData("dex.calc", "1", "preference_invalid")]
    [InlineData("theme", "\"rosa\"", "preference_invalid")]
    [InlineData("language", "\"fr\"", "preference_invalid")]
    [InlineData("dex.game", "\"\"", "preference_invalid")]
    [InlineData("dex.allGames", "1", "preference_invalid")]
    [InlineData("guides.starter.frlg", "\"<b>\"", "preference_invalid")]
    [InlineData("pins.dock", "{\"right\":-1,\"bottom\":0}", "preference_invalid")]
    [InlineData("hunt.step.0198c1a2-0000-7000-8000-000000000001", "11", "preference_invalid")]
    [InlineData("nuzlocke.expanded.0198c1a2-0000-7000-8000-000000000001", "[\"x\"]", "preference_invalid")]
    public async Task Recusa_o_desconhecido_e_o_invalido_sem_gravar_nada(string key, string value, string error)
    {
        var response = await PutAsync($$"""{"dex.countVault":false,"{{key}}":{{value}}}""");
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Contains(error, await response.Content.ReadAsStringAsync(Ct));
        Assert.Equal("{}", (await GetAsync()).ToString());
    }

    [Fact]
    public async Task Equipe_tem_limite_de_tamanho_em_bytes()
    {
        var max = PreferenceStore.MaxTeamBytes;
        (await PutAsync(JsonSerializer.Serialize(new Dictionary<string, string> { ["vgc.myTeam"] = new('a', max) }))).EnsureSuccessStatusCode();
        var big = await PutAsync(JsonSerializer.Serialize(new Dictionary<string, string> { ["vgc.myTeam"] = new('é', max / 2 + 1) }));
        Assert.Equal(HttpStatusCode.BadRequest, big.StatusCode);
    }

    [Fact]
    public async Task Gravacoes_ao_mesmo_tempo_nao_se_perdem()
    {
        var hunts = Enumerable.Range(0, 20).Select(_ => Guid.NewGuid()).ToList();
        var responses = await Task.WhenAll(hunts.Select(h => PutAsync($$"""{"hunt.step.{{h}}":5,"theme":"dark"}""")));
        Assert.All(responses, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        Assert.Equal(21, (await GetAsync()).EnumerateObject().Count());
    }

    [Fact]
    public async Task Apagar_a_hunt_leva_a_preferencia_dela()
    {
        var created = await _client.PostAsJsonAsync("/api/hunts", new { species = 906, form = 0, gameKey = "sv", methodId = "masuda" }, Ct);
        var id = (await created.Content.ReadFromJsonAsync<JsonElement>(Ct)).GetProperty("id").GetGuid();
        (await PutAsync($$"""{"hunt.step.{{id}}":5}""")).EnsureSuccessStatusCode();
        (await _client.DeleteAsync($"/api/hunts/{id}", Ct)).EnsureSuccessStatusCode();
        Assert.Equal("{}", (await GetAsync()).ToString());
    }
}
