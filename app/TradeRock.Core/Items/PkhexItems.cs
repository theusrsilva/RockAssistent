using PKHeX.Core;
using TradeRock.Core.Games;

namespace TradeRock.Core.Items;

/// <summary>
/// Um item da bolsa de um jogo, pelo PKHeX. <see cref="Released"/> falso: o item está nos dados do jogo, mas nunca foi
/// possível conseguir (ou só por evento), pela lista "Unreleased" do PKHeX.
/// </summary>
public sealed record PkhexItem(int Id, string Name, string Pouch, bool Released);

/// <summary>
/// Os itens que cabem na bolsa de cada jogo, pelas tabelas do PKHeX (<see cref="IItemStorage"/>). É daqui que sai a lista
/// da Itemdex (<c>assets/data/items</c>, gerada por <c>scripts/build-items.py</c>); os testes conferem que os dois batem.
/// </summary>
public static class PkhexItems
{
    public static IItemStorage Storage(string game) => game switch
    {
        "rb" or "y" => ItemStorage1.Instance,
        "gs" => ItemStorage2.InstanceGS,
        "c" => ItemStorage2.InstanceC,
        "rs" => ItemStorage3RS.Instance,
        "e" => ItemStorage3E.Instance,
        "frlg" => ItemStorage3FRLG.Instance,
        "dp" => ItemStorage4DP.Instance,
        "pt" => ItemStorage4Pt.Instance,
        "hgss" => ItemStorage4HGSS.Instance,
        "bw" => ItemStorage5BW.Instance,
        "b2w2" => ItemStorage5B2W2.Instance,
        "xy" => ItemStorage6XY.Instance,
        "oras" => ItemStorage6AO.Instance,
        "sm" => ItemStorage7SM.Instance,
        "usum" => ItemStorage7USUM.Instance,
        "lgpe" => ItemStorage7GG.Instance,
        "swsh" => ItemStorage8SWSH.Instance,
        "bdsp" => ItemStorage8BDSP.Instance,
        "pla" => ItemStorage8LA.Instance,
        "sv" => ItemStorage9SV.Instance,
        "za" => ItemStorage9ZA.Instance,
        _ => throw new KeyNotFoundException($"Jogo desconhecido: {game}"),
    };

    /// <summary>Os itens do jogo, em ordem de bolsa e de número, sem repetir (o PC da Gen 1 a 3 guarda os mesmos).</summary>
    public static IReadOnlyList<PkhexItem> Of(string game)
    {
        var storage = Storage(game);
        var names = Names(game);
        var seen = new HashSet<int>();
        var result = new List<PkhexItem>();
        foreach (var type in Enum.GetValues<InventoryType>().Where(t => t != InventoryType.PCItems).Distinct())
        {
            ushort[] items;
            try
            {
                items = storage.GetItems(type).ToArray();
            }
            catch (ArgumentOutOfRangeException)
            {
                continue; // bolsa que o jogo não tem
            }
            foreach (var id in items)
                if (id > 0 && seen.Add(id))
                    result.Add(new PkhexItem(id, id < names.Length ? names[id] : "", type.ToString(), storage.IsLegal(type, id, 1)));
        }
        return result;
    }

    private static string[] Names(string game)
    {
        var context = Storage(game) switch
        {
            ItemStorage1 => EntityContext.Gen1,
            ItemStorage2 => EntityContext.Gen2,
            ItemStorage3RS or ItemStorage3E or ItemStorage3FRLG => EntityContext.Gen3,
            _ => EntityContext.Gen9, // da Gen 4 em diante a numeração é uma só
        };
        return Builder.BuilderData.Strings.GetItemStrings(context).ToArray();
    }
}
