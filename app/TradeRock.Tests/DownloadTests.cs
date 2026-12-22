using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using TradeRock.App.Online;
using TradeRock.Core.Updates;

namespace TradeRock.Tests;

public sealed class DownloadTests
{
    private sealed class Clock : TimeProvider
    {
        private DateTimeOffset _now = new(2026, 12, 1, 0, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => _now;
        public void Advance(TimeSpan by) => _now += by;
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;
    private const string Latest = $"https://api.github.com/repos/{UpdateFixture.Repo}/releases/latest";

    private static byte[] Release(string version) => Encoding.UTF8.GetBytes(UpdateFixture.ReleaseJson("v" + version, ("SHA256SUMS", null),
        ($"RockAssistent-Setup-{version}.exe", null), ($"traderock_{version}_amd64.deb", null), ($"traderock-{version}-source.tar.gz", null),
        ($"RockAssistent-{version}-macOS-arm64.dmg", null), ($"RockAssistent-{version}-x86_64.AppImage", "https://exemplo.com/x")));

    [Fact]
    public async Task Pagina_baixar_mostra_os_instaladores_do_ultimo_release()
    {
        var github = new FakeGitHub();
        await using var server = await OnlineServer.StartAsync(b =>
            b.Services.AddHttpClient(nameof(LatestRelease)).ConfigurePrimaryHttpMessageHandler(() => github));
        Assert.Equal(HttpStatusCode.Unauthorized, (await server.Client(null).GetAsync("/api/downloads", Ct)).StatusCode);
        Assert.Empty(github.Requests);

        github.Routes[Latest] = (HttpStatusCode.OK, Release("03.00.00"));
        var json = await server.Client(Guid.NewGuid().ToString()).GetFromJsonAsync<JsonElement>("/api/downloads", Ct);
        Assert.Equal("03.00.00", json.GetProperty("version").GetString());
        Assert.Equal(["windows_installer", "mac_app", "deb"], json.GetProperty("files").EnumerateArray().Select(f => f.GetProperty("kind").GetString()));
        Assert.Equal(UpdateFixture.Download("v03.00.00", "RockAssistent-Setup-03.00.00.exe"), json.GetProperty("files")[0].GetProperty("url").GetString());
        Assert.Equal([Latest], github.Requests);
    }

    [Fact]
    public async Task Consulta_o_github_de_tempos_em_tempos_e_fica_com_a_ultima_resposta_se_ele_cair()
    {
        var github = new FakeGitHub();
        var time = new Clock();
        using var http = new HttpClient(github);
        UpdateService.Configure(http, "1.0.0");
        var latest = new LatestRelease(http, time, new UpdateOptions { CurrentVersion = "1.0.0", DownloadDir = "." }, NullLogger<LatestRelease>.Instance);

        Assert.Null(await latest.GetAsync(Ct)); // sem resposta
        Assert.Null(await latest.GetAsync(Ct)); // não insiste
        Assert.Single(github.Requests);

        github.Routes[Latest] = (HttpStatusCode.OK, Release("03.00.00"));
        time.Advance(LatestRelease.Retry);
        Assert.Equal("03.00.00", (await latest.GetAsync(Ct))!.Version);
        github.Routes[Latest] = (HttpStatusCode.OK, Release("03.00.01"));
        Assert.Equal("03.00.00", (await latest.GetAsync(Ct))!.Version);
        time.Advance(LatestRelease.Fresh);
        Assert.Equal("03.00.01", (await latest.GetAsync(Ct))!.Version);

        github.Routes[Latest] = (HttpStatusCode.Forbidden, "limite"u8.ToArray());
        time.Advance(LatestRelease.Fresh);
        Assert.Equal("03.00.01", (await latest.GetAsync(Ct))!.Version);
        Assert.Equal(4, github.Requests.Count);
    }

    [Theory]
    [InlineData("## Novidades\r\n\r\nVersão 3\r\n\r\n- a\r\n- b\r\n\r\n## Qual arquivo baixar\r\n\r\nx", "Versão 3\n\n- a\n- b")]
    [InlineData("Só um texto", "")]
    public void So_as_novidades(string notes, string expected) => Assert.Equal(expected, LatestRelease.NewsOf(notes));
}
