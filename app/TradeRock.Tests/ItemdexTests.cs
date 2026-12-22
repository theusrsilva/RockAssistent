using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using TradeRock.App;
using TradeRock.Core;
using TradeRock.Core.GameData;
using TradeRock.Core.Games;
using TradeRock.Core.Dex;
using TradeRock.Core.Items;

namespace TradeRock.Tests;

/// <summary>Itemdex (D46): os arquivos de itens, as fontes do PKHeX e a API.</summary>
public sealed class ItemdexTests : IAsyncLifetime
{
    private readonly SessionToken _token = SessionToken.Generate();
    private readonly string _dir = Directory.CreateTempSubdirectory("traderock-itemdex-").FullName;
    private WebApplication _app = null!;
    private HttpClient _client = null!;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public async ValueTask InitializeAsync()
    {
        _app = TradeRockServer.Create(["--data-dir", _dir], _token, b => b.WebHost.UseTestServer());
        await _app.StartAsync();
        _client = _app.GetTestClient();
        _client.BaseAddress = new Uri("http://127.0.0.1/");
        _client.DefaultRequestHeaders.Add(SessionAuthMiddleware.HeaderName, _token.Value);
    }

    public async ValueTask DisposeAsync()
    {
        await _app.DisposeAsync();
        SqliteConnection.ClearAllPools();
        try { Directory.Delete(_dir, true); } catch (IOException) { }
    }

    private DexService Dex => _app.Services.GetRequiredService<DexService>();
    private ItemService Items => _app.Services.GetRequiredService<ItemService>();

    private async Task<ItemPage> Page(string key, string game)
    {
        var page = await Items.GetAsync(key, game, Ct);
        Assert.NotNull(page);
        return page;
    }

    public static TheoryData<string> Games => [.. GameVersions.All.Select(g => g.Key)];

    [Theory]
    [MemberData(nameof(Games))]
    public void O_arquivo_tem_os_itens_que_o_PKHeX_diz_que_o_jogo_tem(string game)
    {
        var ours = _app.Services.GetRequiredService<GameDataStore>().Items(game);
        var theirs = PkhexItems.Of(game);
        Assert.Equal(theirs.Select(i => i.Id).Order(), ours.SelectMany(i => i.PkhexIds).Order());
        var released = theirs.Where(i => i.Released).Select(i => i.Id).ToHashSet();
        // O que o PKHeX não libera nunca é obtível; o que ele libera só sai da lista (pela tabela da Serebii) sem nenhum lugar.
        Assert.All(ours.Where(i => !i.PkhexIds.Any(released.Contains)), i => Assert.Equal("unreleased", i.Status));
        Assert.All(ours.Where(i => i.PkhexIds.Any(released.Contains) && i.Status == "unreleased"), i =>
        {
            Assert.Empty(i.Locations);
            Assert.Null(i.Holders);
            Assert.NotEqual("key", i.Category);
            Assert.DoesNotContain(game, new[] { "sv", "za" });
        });
    }

    [Fact]
    public void O_validador_recusa_metodo_area_e_versao_errados()
    {
        var files = new Dictionary<string, string>(GameDataStore.EmbeddedFiles())
        {
            ["items/frlg.json"] = """
                { "source": ["https://example.org"], "items": [ { "slug": "potion", "name": "Potion", "item_id": 17, "pkhex_ids": [13],
                  "category": "medicine", "status": "normal", "verified": true,
                  "locations": [ { "method": "magia", "area": "lugar-nenhum", "versions": ["gold"] } ] } ] }
                """,
        };
        var error = Assert.ThrowsAny<Exception>(() => new GameDataStore(files, null, NullLogger.Instance));
        Assert.Contains("magia", error.Message);
        Assert.Contains("lugar-nenhum", error.Message);
        Assert.Contains("gold", error.Message);
    }

    [Fact]
    public async Task Master_Ball_do_FireRed_vem_de_presente_na_Silph_Co()
    {
        var page = await Page("master-ball", "frlg");
        Assert.True(page is { InGame: true, Verified: true, Status: "normal" });
        Assert.Contains(page.Locations, l => l.Method == "gift" && l.Area!.Contains("Silph"));
    }

    [Fact]
    public async Task Evolucao_e_a_do_jogo()
    {
        // O Eevee vira Leafeon com a Leaf Stone só da Gen 8 em diante; no Diamond é a Moss Rock.
        Assert.DoesNotContain((await Page("leaf-stone", "dp")).Evolutions, e => e.ToId == 470);
        Assert.Contains((await Page("leaf-stone", "swsh")).Evolutions, e => e is { FromId: 133, ToId: 470, Ways: [{ Method: "item" }] });
        Assert.Contains((await Page("fire-stone", "rb")).Evolutions, e => e is { FromId: 133, ToId: 136 });
        // Metal Coat: troca nos outros jogos; no Arceus se usa direto.
        Assert.Contains((await Page("metal-coat", "gs")).Evolutions, e => e is { FromId: 95, ToId: 208, Ways: [{ Method: "trade" }] });
        Assert.Contains((await Page("metal-coat", "pla")).Evolutions, e => e is { FromId: 95, ToId: 208, Ways: [{ Method: "item" }] });
        // Forma regional: o Slowpoke de Galar usa a Galarica Cuff.
        Assert.Contains((await Page("galarica-cuff", "swsh")).Evolutions, e => e is { FromId: 79, FromFormId: > 10000, ToId: 80 });
    }

    [Theory]
    [MemberData(nameof(Games))]
    public async Task Pokedex_e_Itemdex_dizem_as_mesmas_evolucoes(string game)
    {
        // Ida: todo item que a cadeia da Pokédex pede no jogo tem a evolução na ficha dele.
        var pages = new Dictionary<int, ItemPage>();
        for (var species = 1; species <= 1025; species++)
        {
            var mon = await Dex.GetAsync(species, game, "en", Ct);
            if (mon is not { ExistsInGame: true })
                continue;
            foreach (var step in mon.EvolutionChain.Where(s => s.SpeciesId == species && s.FromSpeciesId is not null))
                foreach (var id in step.Ways.SelectMany(w => new[] { w.ItemId, w.HeldItemId }).OfType<int>())
                {
                    if (!pages.TryGetValue(id, out var page))
                        pages[id] = page = (await Items.GetAsync(id.ToString(), game, Ct))!;
                    Assert.True(page.InGame, $"{page.Slug} ({game})");
                    Assert.Contains(page.Evolutions, e => e.FromId == step.FromSpeciesId && e.ToId == species);
                }
        }
    }

    [Theory]
    [InlineData(2, 5, 0, 0, "5:23")]
    [InlineData(2, 5, 5, 0, "5:100")]
    [InlineData(4, 5, 6, 0, "5:50 6:5")]
    [InlineData(5, 5, 6, 5, "5:51 6:5")]
    [InlineData(7, 0, 6, 7, "6:5 7:1")]
    [InlineData(3, 0, 0, 0, "")]
    public void Chance_do_item_segurado(int generation, int first, int second, int third, string expected) =>
        Assert.Equal(expected, string.Join(' ', ItemService.Chances(generation, first, second, third).Select(c => $"{c.Item}:{c.Chance}")));

    [Fact]
    public async Task Selvagens_que_seguram()
    {
        // Chansey do FireRed: Lucky Egg em 5%; ninguém segura nada na Gen 1.
        Assert.Contains((await Page("lucky-egg", "frlg")).Holders, h => h is { SpeciesId: 113, Chance: 5 });
        Assert.Empty((await Page("nugget", "rb")).Holders);
    }

    [Theory]
    [InlineData("ice-stone", "bdsp", "unreleased")] // o PKHeX não a libera e a Serebii não a dá no BDSP
    [InlineData("ice-stone", "sm", "normal")]
    [InlineData("greet-mail", "dp", "unreleased")] // carta da Gen 5, só nos arquivos do DP
    [InlineData("light-ball", "pt", "normal")] // sem lugar, mas o Pikachu selvagem segura
    public async Task Item_que_o_jogo_nao_entrega_fica_a_parte(string slug, string game, string status)
    {
        Assert.Equal(status, (await Page(slug, game)).Status);
        Assert.Equal(status, (await Items.ListAsync(game, Ct)).Single(i => i.Slug == slug).Status);
    }

    [Fact]
    public void Itens_que_a_especie_segura_no_jogo()
    {
        var chansey = Assert.Single(Items.HeldBy(113, null, "frlg"));
        Assert.Equal(("lucky-egg", 5), (chansey.Slug, chansey.Chance));
        Assert.Contains(Items.HeldBy(48, null, "sv"), h => h.Slug == "venonat-fang" && h.Chance is null);
        Assert.Empty(Items.HeldBy(906, null, "frlg"));
    }

    [Fact]
    public async Task TM_traz_o_golpe_do_jogo()
    {
        Assert.Equal("Mega Punch", (await Page("tm01", "rb")).Machine?.Move);
        var sv = await Page("tm01", "sv");
        Assert.Equal("Take Down", sv.Machine?.Move);
        Assert.Equal("tm-normal", sv.Sprite);
    }

    [Fact]
    public async Task Item_de_outro_jogo_abre_avisando_que_nao_existe_neste()
    {
        var page = await Page("tera-orb", "rb");
        Assert.False(page.InGame);
        Assert.Empty(page.Locations);
        Assert.Contains("sv", page.Games);
    }

    [Fact]
    public async Task Rotas_da_Itemdex()
    {
        var frlg = await _client.GetFromJsonAsync<JsonElement>("/api/dex/itemdex?game=frlg", Ct);
        var potion = frlg.EnumerateArray().Single(i => i.GetProperty("slug").GetString() == "potion");
        Assert.Equal("medicine", potion.GetProperty("category").GetString());
        Assert.Equal("potion", potion.GetProperty("sprite").GetString());
        var all = await _client.GetFromJsonAsync<JsonElement>("/api/dex/itemdex", Ct);
        Assert.True(all.GetArrayLength() > 2000);
        Assert.Equal(GameVersions.All.Count, all.EnumerateArray().Single(i => i.GetProperty("slug").GetString() == "potion").GetProperty("games").GetArrayLength());

        // O link da cadeia de evolução usa o id do PokeAPI; a lista usa o identificador.
        var byId = await _client.GetFromJsonAsync<JsonElement>("/api/dex/itemdex/82?game=frlg", Ct);
        Assert.Equal("fire-stone", byId.GetProperty("slug").GetString());
        foreach (var (url, status) in new[]
                 {
                     ("/api/dex/itemdex?game=zz", HttpStatusCode.BadRequest), ("/api/dex/itemdex/potion", HttpStatusCode.BadRequest),
                     ("/api/dex/itemdex/nada?game=frlg", HttpStatusCode.NotFound), ("/api/sprites/items/potion", HttpStatusCode.OK),
                     ("/api/sprites/items/tm-fire", HttpStatusCode.OK), ("/api/sprites/items/nada", HttpStatusCode.NotFound),
                 })
            Assert.Equal(status, (await _client.GetAsync(url, Ct)).StatusCode);
    }

    [Theory]
    [MemberData(nameof(Games))]
    public async Task Toda_ficha_do_jogo_abre(string game)
    {
        foreach (var item in await Items.ListAsync(game, Ct))
        {
            var page = await Page(item.Slug, game);
            Assert.True(page.InGame);
            Assert.Equal(item.Located, page.Locations.Count > 0 || page.Holders.Count > 0);
        }
    }
}
