using TradeRock.Core.Dex;
using TradeRock.Core.Games;

namespace TradeRock.Tests;

/// <summary>Evolução no jogo escolhido (D44): só as regras do jogo, com as formas certas.</summary>
public sealed class EvolutionRulesTests(DexFixture fx) : IClassFixture<DexFixture>
{
    private static readonly EvolutionWay Level = new("level");

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private int? Form(int species, string? identifier) => identifier is null ? null
        : fx.Service.FormPokemonId(species, fx.Service.PokemonForms(species).ToList().IndexOf(identifier));

    private async Task<IReadOnlyList<EvolutionStep>> Chain(int species, string game, string? form = null) =>
        (await fx.Service.GetAsync(species, game, "en", Form(species, form), Ct))!.EvolutionChain;

    /// <summary>A etapa <paramref name="evolved"/> na ficha de quem evolui.</summary>
    private async Task<EvolutionStep> Step(int species, string game, int evolved, string? form = null, string? evolvedForm = null) =>
        (await Chain(species, game, form)).Single(s => s.SpeciesId == evolved && s.FormId == Form(evolved, evolvedForm));

    private static void Same(EvolutionStep step, params EvolutionWay[] ways)
    {
        Assert.Equal(EvolutionStatus.Here, step.Status);
        Assert.Equal(ways.Select(w => w.Key), step.Ways.Select(w => w.Key));
    }

    [Fact]
    public async Task Amizade_muda_com_a_geracao()
    {
        Same(await Step(42, "gs", 169), Level with { Friendship = 220 });
        Same(await Step(42, "usum", 169), Level with { Friendship = 220 });
        Same(await Step(42, "bdsp", 169), Level with { Friendship = 160 });
        Same(await Step(52, "sm", 53, "meowth-alola", "persian-alola"), Level with { Friendship = 220 });
    }

    [Fact]
    public async Task Troca_vira_item_no_arceus()
    {
        Same(await Step(64, "frlg", 65), new EvolutionWay("trade"));
        Same(await Step(64, "pla", 65), new("trade"), new("item", Item: "Linking Cord"));
        Same(await Step(123, "gs", 212), new EvolutionWay("trade", HeldItem: "Metal Coat"));
        Same(await Step(123, "pla", 212), new EvolutionWay("item", Item: "Metal Coat"));
        Same(await Step(79, "gs", 199), new EvolutionWay("trade", HeldItem: "King's Rock"));
    }

    [Fact]
    public async Task Item_traz_o_id_da_ficha_dele()
    {
        var stone = (await Step(25, "frlg", 26)).Ways.Single();
        Assert.Equal("thunder-stone", (await fx.Service.GetItemAsync(stone.ItemId!.Value, Ct))!.Identifier);
        // Na Gen 3 chama Up-Grade; na ficha, Upgrade.
        var upgrade = (await Step(137, "e", 233)).Ways.Single();
        Assert.Equal("up-grade", (await fx.Service.GetItemAsync(upgrade.HeldItemId!.Value, Ct))!.Identifier);
    }

    [Fact]
    public async Task Lugar_so_o_do_jogo_e_com_a_pedra_quando_ela_vale()
    {
        Same(await Step(133, "dp", 470), Level with { Place = "moss_rock", Locations = ["Eterna Forest"] });
        Same(await Step(133, "xy", 470), Level with { Place = "moss_rock", Locations = ["Route 20"] });
        Same(await Step(133, "bdsp", 470), new("item", Item: "Leaf Stone"), Level with { Place = "moss_rock", Locations = ["Eterna Forest"] });
        Same(await Step(133, "swsh", 470), new EvolutionWay("item", Item: "Leaf Stone"));
        Same(await Step(82, "b2w2", 462), Level with { Place = "magnetic_field", Locations = ["Chargestone Cave"] });
        Same(await Step(82, "sv", 462), new EvolutionWay("item", Item: "Thunder Stone"));
        Same(await Step(133, "pla", 470), Level with { Place = "moss_rock", Locations = ["Heartwood, Obsidian Fieldlands"], Menu = true },
            new("item", Item: "Leaf Stone"));
        Same(await Step(739, "usum", 740), Level with { Place = "summit", Locations = ["Mount Lanakila"] });
        Same(await Step(739, "sv", 740), new EvolutionWay("item", Item: "Ice Stone"));
    }

    [Theory]
    [InlineData("frlg", 133, 196, "no_clock")]
    [InlineData("frlg", 349, 350, "no_beauty")]
    [InlineData("hgss", 133, 470, "no_moss_rock")]
    [InlineData("hgss", 133, 471, "no_ice_rock")]
    [InlineData("hgss", 82, 462, "no_magnetic_field")]
    [InlineData("hgss", 299, 476, "no_magnetic_field")]
    [InlineData("lgpe", 808, 809, "go_only")]
    [InlineData("sv", 123, 900, "no_method")]
    public async Task Existe_mas_nao_da_para_evoluir_no_jogo(string game, int species, int evolved, string reason)
    {
        var step = await Step(species, game, evolved);
        Assert.Equal((EvolutionStatus.Blocked, reason), (step.Status, step.Reason));
        Assert.Empty(step.Ways);
        Assert.Equal(reason == "go_only", step.Others.Count == 0);
    }

    [Fact]
    public async Task Travada_mostra_so_os_jogos_que_trocam_com_ele()
    {
        // No FireRed: levar ao Ruby/Sapphire/Emerald e trazer de volta.
        Assert.Equal(["rs", "e"], (await Step(133, "frlg", 196)).Others.Single().Games);
        Assert.Equal(["dp", "pt"], (await Step(133, "hgss", 470)).Others.Single().Games);
    }

    [Fact]
    public async Task O_que_nao_existe_no_jogo_diz_onde_e()
    {
        var sylveon = await Step(133, "frlg", 700);
        Assert.Equal(EvolutionStatus.Elsewhere, sylveon.Status);
        Assert.Equal([["xy", "oras", "sm", "usum"], ["swsh", "sv"], ["pla", "za"]], sylveon.Others.Select(o => o.Games));
        Assert.Equal(2, sylveon.Others[0].Ways.Single().Affection);
        // Sem o bebê no jogo, o Pikachu começa a linha.
        var pikachu = await Step(25, "rb", 25);
        Assert.Equal(EvolutionStatus.Here, pikachu.Status);
        Assert.Empty(pikachu.Ways);
        Assert.Equal(EvolutionStatus.Elsewhere, (await Step(25, "rb", 172)).Status);
    }

    [Fact]
    public async Task Forma_regional_do_destino_no_jogo()
    {
        // Sun/Moon: Raichu só o de Alola; Ultra Sun/Moon: o de Kanto no Ultra Space.
        Assert.DoesNotContain(await Chain(25, "sm"), s => s.SpeciesId == 26 && s.FormId is null);
        Same(await Step(25, "sm", 26, null, "raichu-alola"), new EvolutionWay("item", Item: "Thunder Stone"));
        Same(await Step(25, "usum", 26), new EvolutionWay("item", Item: "Thunder Stone", Place: "ultra_space"));
        Assert.Equal("other_form", (await Step(26, "sm", 26)).Reason);
        Same(await Step(110, "swsh", 110, "weezing-galar", "weezing-galar"), Level with { Level = 35 });
        Same(await Step(83, "swsh", 865, "farfetchd-galar"), new EvolutionWay("critical_hits", Count: 3));
        Same(await Step(562, "swsh", 867, "yamask-galar"),
            new EvolutionWay("damage_taken", Count: 49, Place: "stone_arch", Locations: ["Dusty Bowl"]));
        Same(await Step(156, "pla", 157, null, "typhlosion-hisui"), Level with { Level = 36 });
        // A forma normal também não existe no Arceus (só o Growlithe de Hisui).
        Assert.Equal(EvolutionStatus.Elsewhere, (await Step(58, "pla", 59)).Status);
        Same(await Step(999, "sv", 1000, "gimmighoul-roaming"), new EvolutionWay("coins", Count: 999));
    }

    [Fact]
    public async Task Versao_do_par_e_as_duas_formas_do_lycanroc()
    {
        Same(await Step(744, "sm", 745), Level with { Level = 25, Time = "day", Version = "sun" });
        Same(await Step(744, "sm", 745, null, "lycanroc-midnight"), Level with { Level = 25, Time = "night", Version = "moon" });
        Same(await Step(744, "usum", 745, "rockruff-own-tempo", "lycanroc-dusk"), Level with { Level = 25, Time = "dusk" });
        Same(await Step(744, "sv", 745), Level with { Level = 25, Time = "day" });
    }

    [Fact]
    public async Task Mesmo_pokemon_com_regra_diferente_em_cada_jogo()
    {
        Same(await Step(349, "rs", 350), Level with { Beauty = 170 });
        Same(await Step(349, "oras", 350), new("trade", HeldItem: "Prism Scale"), Level with { Beauty = 170 });
        Same(await Step(349, "bw", 350), new EvolutionWay("trade", HeldItem: "Prism Scale"));
        Same(await Step(290, "rs", 292), new EvolutionWay("shed", Level: 20));
        Same(await Step(290, "dp", 292), new EvolutionWay("shed", Level: 20, NeedsBall: true));
        Same(await Step(155, "frlg", 156), Level with { Level = 14, NationalDex = true });
        Same(await Step(705, "xy", 706), Level with { Level = 50, Rain = true });
        Same(await Step(211, "pla", 904, "qwilfish-hisui"), new EvolutionWay("strong_move", Move: "Barb Barrage", Count: 20));
        Same(await Step(211, "sv", 904, "qwilfish-hisui"), Level with { Move = "Barb Barrage" });
        Same(await Step(215, "pla", 903, "sneasel-hisui"), new EvolutionWay("item", Item: "Razor Claw", Time: "day"));
    }

    [Fact]
    public async Task Nos_legends_evolui_pelo_menu()
    {
        Same(await Step(133, "pla", 196), Level with { Friendship = 160, Time = "day", Menu = true });
        Same(await Step(133, "za", 197), Level with { Friendship = 160, Time = "night", Menu = true });
        Same(await Step(57, "za", 979), new EvolutionWay("use_move", Move: "Rage Fist", Count: 20, Menu: true));
        Same(await Step(57, "sv", 979), new EvolutionWay("use_move", Move: "Rage Fist", Count: 20));
        Same(await Step(562, "za", 867, "yamask-galar"),
            new EvolutionWay("damage_taken", Count: 49, Place: "bridge", Locations: ["Coulant Waterway, Wild Zone 17"]));
    }

    [Fact]
    public async Task Milotic_no_hgss_pelas_massagens_da_daisy() =>
        Same(await Step(349, "hgss", 350), Level with { Beauty = 170, Place = "daisy_oak", Locations = ["Pallet Town"] });

    /// <summary>
    /// Todas as espécies em todos os jogos: nenhum método do PKHeX sem tradução, nenhum lugar vazio e nenhuma travada
    /// além das conhecidas (as sem método são só as de Hisui no Scarlet/Violet).
    /// </summary>
    [Fact]
    public async Task Todos_os_jogos_e_especies()
    {
        var noMethod = new HashSet<string>();
        foreach (var game in GameVersions.All)
            for (var id = 1; id <= 1025; id++)
                foreach (var s in (await Chain(id, game.Key)).Where(s => s.FromSpeciesId == id))
                {
                    Assert.All(s.Ways, w => Assert.True(w.Place is null or "ultra_space" || w.Locations is { Count: > 0 }, $"{game.Key} {id}"));
                    // Todo item tem ficha para abrir.
                    Assert.All(s.Ways, w => Assert.Equal((w.Item is null, w.HeldItem is null), (w.ItemId is null, w.HeldItemId is null)));
                    Assert.Equal(s.Status == EvolutionStatus.Blocked, s.Reason is not null);
                    if (s.Reason == "no_method")
                        noMethod.Add($"{game.Key} {s.Name}");
                }
        Assert.Equal(["sv Kleavor", "sv Ursaluna", "sv Wyrdeer"], noMethod.Order());
    }
}
