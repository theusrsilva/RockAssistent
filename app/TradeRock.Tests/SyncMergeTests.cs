using TradeRock.App.Api;
using TradeRock.App.Sync;

namespace TradeRock.Tests;

public sealed class SyncMergeTests
{
    private static readonly DateTimeOffset Start = new(2026, 12, 1, 0, 0, 0, TimeSpan.Zero);

    private static HuntDoc Hunt(int count, long elapsed = 0) => new(25, 0, "sv", "masuda", "{}", count, elapsed, Start, null, false, null);
    private static string J<T>(T value) => SyncData.ToJson(value);
    private static HuntDoc MergeHunt(HuntDoc? b, HuntDoc s, HuntDoc c) =>
        SyncData.Parse<HuntDoc>(SyncMerge.Merge(SyncData.Hunt, b is null ? null : J(b), J(s), J(c)).Value)!;
    private static string Pref(string value, int minutes) => $$"""{"value":"{{value}}","updatedAt":"{{Start.AddMinutes(minutes):O}}"}""";

    [Theory]
    [InlineData("b", "b", "c", "c")] // só o PC mudou
    [InlineData("b", "s", "b", "s")] // só o online mudou
    [InlineData("b", "x", "x", "x")] // os dois mudaram para o mesmo
    [InlineData("b", "b", null, null)] // apagado no PC
    [InlineData("b", null, "b", null)] // apagado online
    [InlineData("b", null, "c", "c")] // apagado online e mexido no PC: não se perde
    [InlineData("b", "s", null, "s")]
    [InlineData(null, null, "c", "c")]
    [InlineData(null, "s", null, "s")]
    public void So_um_lado_mudou_ou_mexido_vence_apagado(string? b, string? s, string? c, string? expected)
    {
        foreach (var kind in SyncData.Kinds)
            Assert.Equal(new MergeResult(expected), SyncMerge.Merge(kind, b, s, c));
    }

    [Fact]
    public void Hunt_soma_o_que_cada_lado_andou()
    {
        var merged = MergeHunt(Hunt(100, 600), Hunt(130, 900), Hunt(107, 660));
        Assert.Equal((137, 960), (merged.Count, merged.Elapsed));
        // Zerou no PC enquanto o celular somava 5.
        Assert.Equal(5, MergeHunt(Hunt(100), Hunt(105), Hunt(0)).Count);
        Assert.Equal(0, MergeHunt(Hunt(100), Hunt(10), Hunt(0)).Count);
    }

    [Fact]
    public void Hunt_sem_base_fica_com_o_maior_em_vez_de_contar_em_dobro() => Assert.Equal(130, MergeHunt(null, Hunt(130), Hunt(107)).Count);

    [Fact]
    public void Hunt_terminada_de_um_lado_fica_terminada_e_os_campos_mexidos_de_cada_lado_entram()
    {
        var end = Start.AddDays(1);
        var merged = MergeHunt(Hunt(10), Hunt(12) with { Notes = "do celular" }, Hunt(11) with { EndedAt = end, Found = true });
        Assert.Equal((13, end, true, "do celular"), (merged.Count, merged.EndedAt!.Value, merged.Found, merged.Notes));
    }

    [Fact]
    public void Preferencia_mais_nova_vence()
    {
        Assert.Equal(Pref("dark", 5), SyncMerge.Merge(SyncData.Pref, Pref("system", 0), Pref("dark", 5), Pref("light", 3)).Value);
        Assert.Equal(Pref("light", 9), SyncMerge.Merge(SyncData.Pref, null, Pref("dark", 5), Pref("light", 9)).Value);
    }

    [Fact]
    public void Fixados_juntam_o_que_entrou_e_tiram_o_que_saiu()
    {
        static string Pins(params int[] species) => J(species.Select(s => new DexEndpoints.DexPin(s, null, "sv", $"P{s}")).ToList());
        static int[] Read(string? json) => SyncData.Parse<List<DexEndpoints.DexPin>>(json)!.Select(p => p.Species).ToArray();
        // Online tirou o 1 e pôs o 4; o PC tirou o 2 e pôs o 5.
        Assert.Equal([3, 4, 5], Read(SyncMerge.Merge(SyncData.Pins, Pins(1, 2, 3), Pins(2, 3, 4), Pins(1, 3, 5)).Value));
        Assert.Equal(12, Read(SyncMerge.Merge(SyncData.Pins, null, Pins([.. Enumerable.Range(1, 8)]), Pins([.. Enumerable.Range(20, 8)])).Value).Length);
    }

    [Fact]
    public void Run_mexida_nos_dois_lados_e_conflito()
    {
        Assert.True(SyncMerge.Merge(SyncData.Run, "b", "s", "c").Conflict);
        Assert.True(SyncMerge.Merge(SyncData.Run, null, "s", "c").Conflict);
    }

    [Theory]
    [InlineData("http://rockassistent.example")]
    [InlineData("ftp://x")]
    public void Endereco_sem_https_e_recusado(string url) => Assert.Throws<InvalidOperationException>(() => new CloudOptions(url));
}
