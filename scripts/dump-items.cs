#!/usr/bin/env dotnet
#:project ../app/TradeRock.Core/TradeRock.Core.csproj
#:property PublishAot=false
// Os itens da bolsa de cada jogo pelo PKHeX, em JSON (usado por scripts/build-items.py): dotnet run scripts/dump-items.cs
using System.Text.Encodings.Web;
using System.Text.Json;
using TradeRock.Core.Games;
using TradeRock.Core.Items;

using var output = new Utf8JsonWriter(Console.OpenStandardOutput(), new JsonWriterOptions { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping });
output.WriteStartObject();
foreach (var game in GameVersions.All)
{
    output.WriteStartArray(game.Key);
    foreach (var item in PkhexItems.Of(game.Key))
    {
        output.WriteStartObject();
        output.WriteNumber("id", item.Id);
        output.WriteString("name", item.Name);
        output.WriteString("pouch", item.Pouch);
        output.WriteBoolean("released", item.Released);
        output.WriteEndObject();
    }
    output.WriteEndArray();
}
output.WriteEndObject();
