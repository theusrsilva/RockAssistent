using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using PKHeX.Core;
using TradeRock.App;
using TradeRock.Core;
using TradeRock.Core.Competitive;
using TradeRock.Core.Dex;
using TradeRock.Core.Games;
using TradeRock.Core.Storage;

namespace TradeRock.Tests;

/// <summary>O que cada formato da aba Competitivo oferece (D48).</summary>
public sealed class CompetitiveServiceTests(DexFixture fx) : IClassFixture<DexFixture>
{
    private readonly CompetitiveService _service = new(fx.Service);
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private async Task<CompetitiveKit> Kit(int species, string format) =>
        await _service.GetAsync(species, format, Ct) ?? throw new Xunit.Sdk.XunitException($"{species} não existe em {format}");

    private static bool Has(CompetitiveKit kit, string move, int form = 0) =>
        kit.Moves.SingleOrDefault(m => m.Name == move) is { } m && kit.Forms[form].Moves.Contains(m.Id);

    [Fact]
    public async Task Champions_tem_os_numeros_de_la()
    {
        var kit = await Kit(460, "champions"); // Abomasnow
        Assert.Equal((StatSystem.Champions, 50, 66, 32), (kit.Rules.Stats, kit.Rules.FixedLevel!.Value, kit.Rules.PointsTotal!.Value, kit.Rules.PointsPerStat));
        Assert.Equal([90, 92, 75, 92, 85, 60], kit.Forms[0].Stats);
        Assert.Equal(["grass", "ice"], kit.Forms[0].Types);
        Assert.Equal(["Snow Warning", "Soundproof"], kit.Forms[0].Abilities.Select(a => kit.Abilities.Single(t => t.Id == a.Id).Name));
        var mega = Assert.Single(kit.Forms, f => f.Mega);
        Assert.Equal([0], mega.From);
        Assert.Equal(["abomasite"], mega.Items);
        Assert.True(Has(kit, "Blizzard") && Has(kit, "Aurora Veil"));
        var gigaDrain = kit.Moves.Single(m => m.Name == "Giga Drain");
        Assert.Equal(("grass", "special", 75, 100), (gigaDrain.Type, gigaDrain.Class, gigaDrain.Power!.Value, gigaDrain.Accuracy!.Value));
        Assert.Contains(kit.Items, i => i is { Id: "abomasite", Name: "Abomasite" });
        Assert.DoesNotContain(kit.Items, i => i.Id == "assaultvest" && i.Effect.Length == 0);
    }

    [Fact]
    public async Task Fora_do_formato_nao_ha_o_que_montar()
    {
        Assert.Null(await _service.GetAsync(460, "frlg", Ct));
        Assert.Null(await _service.GetAsync(10, "champions", Ct)); // Caterpie
        var formats = _service.Formats(460).Where(f => f.Available).Select(f => f.Key).ToList();
        Assert.Equal("champions", formats[0]);
        Assert.DoesNotContain("frlg", formats);
        Assert.Contains("dp", formats);
        Assert.Equal(GameVersions.All.Count + 1, _service.Formats(460).Count);
    }

    [Fact]
    public async Task Cada_geracao_tem_as_suas_regras()
    {
        var gen1 = await Kit(6, "rb"); // Charizard
        Assert.Equal((StatSystem.Classic, false, false, false), (gen1.Rules.Stats, gen1.Rules.Items, gen1.Rules.Abilities, gen1.Rules.Shiny));
        Assert.Equal([78, 84, 78, 85, 85, 100], gen1.Forms[0].Stats);
        Assert.Empty(gen1.Items);
        Assert.Empty(gen1.Forms[0].Abilities);

        var gen2 = await Kit(6, "gs");
        Assert.Contains(gen2.Items, i => i.Id == "leftovers");
        Assert.Equal("dark", gen2.Types.Single(t => t == "dark"));

        var gen3 = await Kit(94, "frlg"); // Gengar: Levitate, sem oculta; Shadow Ball físico na Gen 3
        Assert.Equal([26], gen3.Forms[0].Abilities.Select(a => a.Id));
        Assert.Equal("physical", gen3.Moves.Single(m => m.Name == "Shadow Ball").Class);
        Assert.Equal("special", (await Kit(94, "dp")).Moves.Single(m => m.Name == "Shadow Ball").Class);

        var hidden = await Kit(6, "bw");
        Assert.Equal([(66, false), (94, true)], hidden.Forms[0].Abilities.Select(a => (a.Id, a.Hidden)));

        Assert.Equal(StatSystem.Awakening, (await Kit(6, "lgpe")).Rules.Stats);
        Assert.Equal(StatSystem.Effort, (await Kit(157, "pla")).Rules.Stats);
        var sv = await Kit(6, "sv");
        Assert.True(sv.Rules.Tera && !sv.Rules.Dynamax);
        var swsh = await Kit(6, "swsh");
        Assert.True(swsh.Rules.Dynamax && swsh.Forms[0].Gigantamax);
    }

    [Fact]
    public async Task Golpes_vem_de_ovo_da_pre_evolucao_e_de_jogo_mais_antigo()
    {
        var gyarados = await Kit(130, "sv");
        Assert.True(Has(gyarados, "Splash")); // do Magikarp
        Assert.True(Has(await Kit(6, "swsh"), "Dragon Dance")); // de ovo
        Assert.True(Has(await Kit(25, "sv"), "Volt Tackle"));
        var tutor = await Kit(65, "pt"); // Alakazam: Seismic Toss só no tutor do Emerald/FRLG
        var toss = tutor.Moves.Single(m => m.Name == "Seismic Toss");
        Assert.DoesNotContain(toss.Id, tutor.Forms[0].Moves);
        Assert.Contains(toss.Id, tutor.Forms[0].OlderMoves);
    }

    [Fact]
    public async Task Formas_de_item_de_batalha_e_regionais()
    {
        var charizard = await Kit(6, "xy");
        Assert.Equal(["Charizard", "Charizard-Mega-X", "Charizard-Mega-Y"], charizard.Forms.Select(f => f.Name));
        Assert.Equal(["charizarditex"], charizard.Forms[1].Items);
        Assert.Equal([0], charizard.Forms[1].From);
        Assert.Contains(charizard.Items, i => i.Id == "charizarditex");
        Assert.DoesNotContain((await Kit(6, "sv")).Forms, f => f.Mega);

        var rotom = await Kit(479, "sv");
        Assert.Equal(6, rotom.Forms.Count);
        var wash = rotom.Forms.Single(f => f.Name == "Rotom-Wash");
        Assert.Equal((10009, "electric", "water"), (wash.FormId, wash.Types[0], wash.Types[1]));
        Assert.Contains(rotom.Moves.Single(m => m.Name == "Hydro Pump").Id, wash.Moves);

        var grimer = await Kit(88, "usum");
        Assert.Equal(["Grimer", "Grimer-Alola"], grimer.Forms.Select(f => f.Name));
        Assert.Empty(grimer.Forms[1].OlderMoves);
        Assert.Equal(2, (await Kit(681, "usum")).Forms.Count); // Aegislash e a forma de ataque
    }

    /// <summary>O tipo destas formas sai da habilidade: nas tabelas do jogo todas ficam como Normal até a Gen 7.</summary>
    [Fact]
    public async Task Arceus_Silvally_e_Castform_tem_o_tipo_da_forma()
    {
        async Task<string> Type(int species, string format, string form) => string.Join('/', (await Kit(species, format)).Forms.Single(f => f.Name == form).Types);
        Assert.Equal("fire", await Type(493, "hgss", "Arceus-Fire"));
        Assert.Equal("fairy", await Type(493, "usum", "Arceus-Fairy"));
        Assert.Equal("normal", await Type(493, "dp", "Arceus"));
        Assert.Equal("steel", await Type(773, "sm", "Silvally-Steel"));
        Assert.Equal("water", await Type(351, "pt", "Castform-Rainy"));
        Assert.Equal("normal", await Type(351, "hgss", "Castform"));
        Assert.Equal("fire", await Type(493, "bdsp", "Arceus-Fire"));
    }

    [Fact]
    public async Task Golpe_de_forca_variavel_nao_mostra_1()
    {
        Assert.Null((await Kit(6, "e")).Moves.Single(m => m.Name == "Hidden Power").Power);
        Assert.Equal(60, (await Kit(6, "oras")).Moves.Single(m => m.Name == "Hidden Power").Power);
        Assert.Null((await Kit(1003, "sv")).Moves.Single(m => m.Name == "Ruination").Power);
    }

    [Fact]
    public async Task Lista_de_adversarios_bate_com_os_kits()
    {
        foreach (var format in (string[])["champions", "rb", "hgss", "sv"])
        {
            var list = _service.Species(format);
            Assert.True(list.Count >= 80);
            Assert.Equal(list.Count, list.Select(s => (s.SpeciesId, s.FormId)).Distinct().Count());
            foreach (var species in list.Select(s => s.SpeciesId).Distinct().Where(s => s % 40 == 0))
                Assert.Equal((await Kit(species, format)).Forms.Where(f => f.From.Count == 0).Select(f => (f.FormId, f.Name)),
                    list.Where(s => s.SpeciesId == species).Select(s => (s.FormId, s.Name)));
        }
        Assert.Contains(_service.Species("sv"), s => s is { SpeciesId: 479, FormId: 10009, Key: "rotomwash" });
        Assert.DoesNotContain(_service.Species("xy"), s => s.Name == "Charizard-Mega-X");
        Assert.DoesNotContain(_service.Species("rb"), s => s.SpeciesId > 151);
    }

    /// <summary>Todo Pokémon de todo formato abre: forma, tipo, status e golpes; todo item e golpe tem nome.</summary>
    [Fact]
    public async Task Todo_pokemon_de_todo_formato_tem_o_que_montar()
    {
        var problems = new List<string>();
        var dump = new Dictionary<string, object>();
        foreach (var format in GameVersions.All.Select(g => g.Key).Prepend("champions"))
        {
            var count = 0;
            for (var species = 1; species <= 1025; species++)
            {
                if (await _service.GetAsync(species, format, Ct) is not { } kit)
                    continue;
                count++;
                if (Environment.GetEnvironmentVariable("COMPETITIVE_DUMP") is not null)
                    dump[$"{format}/{species}"] = new { kit.Forms, items = species == 25 ? kit.Items.Select(i => i.Id) : null, moves = kit.Moves.Select(m => new { m.Id, m.Type, m.Class, m.Power, m.Accuracy, m.Pp }) };
                foreach (var f in kit.Forms)
                    if (f.Types.Count == 0 || f.Stats.Any(s => s <= 0) || f.From.Count == 0 && f.Moves.Count == 0 || kit.Rules.Abilities && f.Abilities.Count == 0)
                        problems.Add($"{format} {f.Name}");
                if (kit.Forms.All(f => f.From.Count > 0) || kit.Forms.Select(f => f.FormId).Distinct().Count() != kit.Forms.Count)
                    problems.Add($"{format} {species}: formas");
                var known = kit.Moves.Select(m => m.Id).ToHashSet();
                problems.AddRange(kit.Forms.SelectMany(f => f.Moves).Where(m => !known.Contains(m)).Select(m => $"{format} {species}: golpe {m}"));
                problems.AddRange(kit.Moves.Where(m => m.Effect.Length == 0).Select(m => $"golpe sem texto: {m.Name}"));
                problems.AddRange(kit.Abilities.Where(a => a.Name[0] == '#').Select(a => $"habilidade {a.Id}"));
            }
            if (count < 80)
                problems.Add($"{format}: só {count} espécies");
        }
        if (Environment.GetEnvironmentVariable("COMPETITIVE_DUMP") is { } path)
            await File.WriteAllTextAsync(path, JsonSerializer.Serialize(dump, JsonSerializerOptions.Web), Ct);
        Assert.True(problems.Count == 0, string.Join("; ", problems.Distinct().Take(60)));
    }
}

/// <summary>As montagens salvas da aba Competitivo, pela API.</summary>
public sealed class CompetitiveBuildApiTests : IAsyncLifetime
{
    private readonly SessionToken _token = SessionToken.Generate();
    private readonly string _dir = Directory.CreateTempSubdirectory("traderock-competitive-").FullName;
    private WebApplication _app = null!;
    private HttpClient _client = null!;

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public async ValueTask InitializeAsync()
    {
        _app = TradeRockServer.Create(["--data-dir", _dir], _token, b => b.WebHost.UseTestServer());
        await _app.StartAsync(Ct);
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

    internal static object Spec(int level = 50, string? item = "abomasite", int[]? points = null, int[]? moves = null) => new
    {
        nickname = "Neve", level, shiny = true, gender = "female", item, ability = 117, moves = moves ?? [59, 0, 0, 0],
        points = points ?? [32, 0, 0, 32, 2, 0], ivs = new[] { 31, 31, 31, 31, 31, 31 }, nature = "modest", tera = (string?)null,
        dynamaxLevel = (int?)null, gigantamax = false,
    };

    internal static object Body(string name = "Nevasca", string format = "champions", object? build = null) =>
        new { name, format, formId = 0, build = build ?? Spec() };

    private Task<JsonElement> ListAsync(int species = 460) => _client.GetFromJsonAsync<JsonElement>($"/api/dex/competitive/{species}/builds", Ct);

    [Fact]
    public async Task Cria_muda_duplica_e_apaga_so_na_logica()
    {
        var created = await (await _client.PostAsJsonAsync("/api/dex/competitive/460/builds", Body(), Ct)).Content.ReadFromJsonAsync<JsonElement>(Ct);
        var id = created.GetProperty("id").GetGuid();
        Assert.Equal("Neve", created.GetProperty("build").GetProperty("nickname").GetString());
        Assert.Equal(created.GetProperty("createdAt").GetDateTimeOffset(), created.GetProperty("updatedAt").GetDateTimeOffset());

        var updated = await _client.PutAsJsonAsync($"/api/dex/competitive/builds/{id}", Body("Tanque", "dp", Spec(100, "leftovers")), Ct);
        Assert.Equal(HttpStatusCode.OK, updated.StatusCode);
        Assert.True((await _client.PostAsJsonAsync("/api/dex/competitive/460/builds", Body("Cópia"), Ct)).IsSuccessStatusCode);
        var list = await ListAsync();
        Assert.Equal(["Tanque", "Cópia"], list.EnumerateArray().Select(b => b.GetProperty("name").GetString()!));
        Assert.Equal(("dp", 100), (list[0].GetProperty("format").GetString(), list[0].GetProperty("build").GetProperty("level").GetInt32()));
        Assert.Equal(0, (await ListAsync(6)).GetArrayLength());

        Assert.Equal(HttpStatusCode.NoContent, (await _client.DeleteAsync($"/api/dex/competitive/builds/{id}", Ct)).StatusCode);
        Assert.Equal(1, (await ListAsync()).GetArrayLength());
        Assert.Equal(HttpStatusCode.NotFound, (await _client.DeleteAsync($"/api/dex/competitive/builds/{id}", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.PutAsJsonAsync($"/api/dex/competitive/builds/{id}", Body(), Ct)).StatusCode);

        await using var db = await _app.Services.GetRequiredService<IDbContextFactory<TradeRockDb>>().CreateDbContextAsync(Ct);
        var row = await db.CompetitiveBuilds.AsNoTracking().SingleAsync(b => b.Id == id, Ct);
        Assert.NotNull(row.DeletedAt);
        Assert.Equal(row.DeletedAt, row.UpdatedAt);
        Assert.Equal(0, await db.Pokemon.CountAsync(p => p.Species == 460, Ct)); // só simulação
    }

    [Fact]
    public async Task Guarda_combinacao_incomum_e_recusa_o_que_nao_e_montagem()
    {
        Assert.True((await _client.PostAsJsonAsync("/api/dex/competitive/460/builds", Body(build: Spec(moves: [150, 150, 1, 2])), Ct)).IsSuccessStatusCode);
        foreach (var (body, error) in new[]
        {
            (Body(" "), "invalid_name"), (Body(new string('a', 41)), "invalid_name"), (Body(format: "nada"), "unknown_format"),
            (Body(build: Spec(0)), "invalid_build"), (Body(build: Spec(item: "<b>")), "invalid_build"),
            (Body(build: Spec(points: [1, 2])), "invalid_build"), (Body(build: Spec(points: [-1, 0, 0, 0, 0, 0])), "invalid_build"),
            (Body(build: Spec(moves: [1, 2, 3])), "invalid_build"), (new { name = "x", format = "sv", formId = 0 }, "invalid_build"),
            (Body(build: new { level = 50 }), "invalid_build"),
        })
        {
            var response = await _client.PostAsJsonAsync("/api/dex/competitive/460/builds", body, Ct);
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            Assert.Equal(error, (await response.Content.ReadFromJsonAsync<JsonElement>(Ct)).GetProperty("error").GetString());
        }
        for (var i = 1; i < CompetitiveBuildStore.MaxPerSpecies; i++)
            Assert.True((await _client.PostAsJsonAsync("/api/dex/competitive/460/builds", Body($"n{i}"), Ct)).IsSuccessStatusCode);
        Assert.Contains("too_many_builds", await (await _client.PostAsJsonAsync("/api/dex/competitive/460/builds", Body(), Ct)).Content.ReadAsStringAsync(Ct));
    }

    [Fact]
    public async Task Adversarios_salvos_do_formato_e_lista_de_especies()
    {
        (await _client.PostAsJsonAsync("/api/dex/competitive/460/builds", Body("Da neve"), Ct)).EnsureSuccessStatusCode();
        (await _client.PostAsJsonAsync("/api/dex/competitive/445/builds", Body("Chomp"), Ct)).EnsureSuccessStatusCode();
        (await _client.PostAsJsonAsync("/api/dex/competitive/6/builds", Body("Antigo", "dp"), Ct)).EnsureSuccessStatusCode();
        var saved = await _client.GetFromJsonAsync<JsonElement>("/api/dex/competitive/builds?format=champions", Ct);
        Assert.Equal([(445, "Chomp"), (460, "Da neve")], saved.EnumerateArray().Select(b => (b.GetProperty("speciesId").GetInt32(), b.GetProperty("name").GetString()!)));
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.GetAsync("/api/dex/competitive/builds?format=nada", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.GetAsync("/api/dex/competitive/species", Ct)).StatusCode);
        var species = await _client.GetFromJsonAsync<JsonElement>("/api/dex/competitive/species?format=e", Ct);
        Assert.Contains(species.EnumerateArray(), s => s.GetProperty("name").GetString() == "Salamence" && s.GetProperty("formId").GetInt32() == 0);
    }

    [Fact]
    public async Task Formatos_e_dados_pela_api()
    {
        Assert.SkipUnless(DexDatabase.ResourceExists, "Falta o dex.sqlite embutido.");
        var formats = await _client.GetFromJsonAsync<JsonElement>("/api/dex/competitive/460/formats", Ct);
        Assert.True(formats[0].GetProperty("available").GetBoolean());
        var kit = await _client.GetFromJsonAsync<JsonElement>("/api/dex/competitive/460?format=champions", Ct);
        Assert.Equal("champions", kit.GetProperty("rules").GetProperty("stats").GetString());
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync("/api/dex/competitive/460?format=frlg", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.GetAsync("/api/dex/competitive/460", Ct)).StatusCode);

        // Catálogo: tudo o que existe no formato, para o texto importado com combinação incomum.
        var catalog = await _client.GetFromJsonAsync<JsonElement>("/api/dex/competitive/catalog?format=frlg", Ct);
        var names = catalog.GetProperty("moves").EnumerateArray().Select(m => m.GetProperty("name").GetString()).ToList();
        Assert.Contains("Spore", names);
        Assert.DoesNotContain("Scald", names);
        Assert.Contains(catalog.GetProperty("abilities").EnumerateArray(), a => a.GetProperty("name").GetString() == "Huge Power");
    }
}

/// <summary>
/// Os vetores que o Vitest usa para conferir a conta dos atributos (<c>frontend/src/lib/competitive</c>): cada linha é
/// uma conta de verdade do PKHeX. Para refazer o arquivo: COMPETITIVE_VECTORS=1 neste teste.
/// </summary>
public sealed class CompetitiveStatVectorsTests
{
    private sealed record Vector(string Stats, int Generation, int[] Base, int Level, int[] Points, int[] Ivs, int Nature, int[] Expected);

    [Fact]
    public void Vetores_da_conta_sao_os_do_PKHeX()
    {
        var random = new Random(48);
        var vectors = new List<Vector>();
        (string, int, IPersonalTable, Func<PKM>)[] kinds =
        [
            ("classic", 1, PersonalTable.RB, () => new PK1()), ("classic", 2, PersonalTable.C, () => new PK2()),
            ("modern", 3, PersonalTable.E, () => new PK3()), ("modern", 5, PersonalTable.B2W2, () => new PK5()),
            ("modern", 7, PersonalTable.USUM, () => new PK7()), ("modern", 9, PersonalTable.SV, () => new PK9()),
            ("awakening", 7, PersonalTable.GG, () => new PB7()), ("effort", 8, PersonalTable.LA, () => new PA8()),
        ];
        foreach (var (stats, generation, table, make) in kinds)
            for (var n = 0; n < 24; n++)
            {
                var pk = make();
                ushort species;
                do species = n == 0 && generation is 3 or 5 or 7 && stats == "modern" ? (ushort)292 : (ushort)random.Next(1, table.MaxSpeciesID + 1);
                while (!table.IsPresentInGame(species, 0));
                var pi = table.GetFormEntry(species, 0);
                var level = n % 4 == 0 ? 50 : n % 4 == 1 ? 100 : random.Next(1, 101);
                var ivMax = stats == "classic" ? 15 : 31;
                int[] ivs = [.. Enumerable.Range(0, 6).Select(_ => n % 3 == 0 ? ivMax : random.Next(ivMax + 1))];
                int[] points = [.. Enumerable.Range(0, 6).Select(_ => stats switch
                {
                    "classic" => n % 3 == 0 ? 65535 : random.Next(65536), "awakening" => random.Next(201), "effort" => random.Next(11), _ => random.Next(253),
                })];
                var nature = stats == "classic" ? 0 : random.Next(25);
                pk.Species = species;
                pk.CurrentLevel = (byte)level;
                if (stats == "classic")
                {
                    // O DV de HP vem dos outros; os dois Especiais são um só.
                    (ivs[4], points[4]) = (ivs[3], points[3]);
                    ivs[0] = (ivs[1] & 1) << 3 | (ivs[2] & 1) << 2 | (ivs[5] & 1) << 1 | ivs[3] & 1;
                }
                else if (pk is PK3)
                    pk.PID = (uint)nature; // na Gen 3 a natureza sai do PID
                else
                    pk.Nature = pk.StatAlignment = (Nature)nature; // da Gen 8 em diante, a segunda é a que vale na conta
                if (stats == "effort")
                    ivs = [0, 0, 0, 0, 0, 0]; // no Arceus o IV só diz o nível de esforço inicial
                (pk.IV_ATK, pk.IV_DEF, pk.IV_SPA, pk.IV_SPD, pk.IV_SPE) = (ivs[1], ivs[2], ivs[3], ivs[4], ivs[5]);
                if (stats != "classic")
                    pk.IV_HP = ivs[0];
                if (pk is PB7 b)
                {
                    (b.AV_HP, b.AV_ATK, b.AV_DEF, b.AV_SPA, b.AV_SPD, b.AV_SPE) =
                        ((byte)points[0], (byte)points[1], (byte)points[2], (byte)points[3], (byte)points[4], (byte)points[5]);
                    b.OriginalTrainerFriendship = b.HandlingTrainerFriendship = 255;
                }
                else if (pk is PA8 a)
                    (a.GV_HP, a.GV_ATK, a.GV_DEF, a.GV_SPA, a.GV_SPD, a.GV_SPE) =
                        ((byte)points[0], (byte)points[1], (byte)points[2], (byte)points[3], (byte)points[4], (byte)points[5]);
                else
                    (pk.EV_HP, pk.EV_ATK, pk.EV_DEF, pk.EV_SPA, pk.EV_SPD, pk.EV_SPE) = (points[0], points[1], points[2], points[3], points[4], points[5]);
                var r = new ushort[6];
                pk.LoadStats(pi, r); // HP, Atk, Def, Spe, SpA, SpD
                vectors.Add(new Vector(stats, generation, [pi.HP, pi.ATK, pi.DEF, pi.SPA, pi.SPD, pi.SPE], level, points, ivs, nature,
                    [r[0], r[1], r[2], r[4], r[5], r[3]]));
            }

        var json = "[\n" + string.Join(",\n", vectors.Select(v => JsonSerializer.Serialize(v, JsonSerializerOptions.Web))) + "\n]\n";
        var file = Path.Combine(RepoRoot(), "frontend", "src", "lib", "competitive", "stat-vectors.json");
        if (Environment.GetEnvironmentVariable("COMPETITIVE_VECTORS") is not null)
            File.WriteAllText(file, json);
        Assert.SkipUnless(File.Exists(file), "Só no repositório.");
        Assert.Equal(json, File.ReadAllText(file).ReplaceLineEndings("\n"));
    }

    private static string RepoRoot()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
            if (File.Exists(Path.Combine(dir.FullName, "CLAUDE.md")))
                return dir.FullName;
        return AppContext.BaseDirectory;
    }
}
