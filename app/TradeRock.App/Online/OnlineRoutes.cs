using System.Collections.Frozen;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Primitives;

namespace TradeRock.App.Online;

/// <summary>
/// Quais rotas existem na versão online (D47). A regra é a lista do que pode: o resto nem é registrado. Toda rota nova precisa
/// entrar em <see cref="Allowed"/> ou em <see cref="LocalOnly"/>; o teste <c>OnlineRoutesTests</c> reprova a que faltar.
/// </summary>
public static class OnlineRoutes
{
    /// <summary>Método e caminho das rotas que a versão online tem.</summary>
    public static readonly FrozenSet<string> Allowed = new[]
    {
        "GET /api/health",
        "GET /api/auth/me",
        "GET /api/downloads",
        "GET /api/sprites/{species}",
        "GET /api/sprites/trainers/{source}/{name}",
        "GET /api/sprites/items/{name}",
        "GET /api/dex/games",
        "GET /api/dex/species",
        "GET /api/dex/species/{id}",
        "GET /api/dex/species/{id}/availability",
        "GET /api/dex/collection",
        "PUT /api/dex/collection",
        "POST /api/dex/collection/import",
        "GET /api/dex/pins",
        "PUT /api/dex/pins",
        "GET /api/dex/battle-info",
        "GET /api/dex/itemdex",
        "GET /api/dex/itemdex/{key}",
        "GET /api/dex/species/{id}/held-items",
        "GET /api/dex/moves/{id}",
        "GET /api/dex/machines",
        "GET /api/dex/abilities/{id}",
        "GET /api/dex/items/{id}",
        "GET /api/dex/types",
        "GET /api/dex/competitive/{species}/formats",
        "GET /api/dex/competitive/{species}",
        "GET /api/dex/competitive/catalog",
        "GET /api/dex/competitive/species",
        "GET /api/dex/competitive/builds",
        "GET /api/dex/competitive/{species}/builds",
        "POST /api/dex/competitive/{species}/builds",
        "PUT /api/dex/competitive/builds/{id}",
        "DELETE /api/dex/competitive/builds/{id}",
        "GET /api/data/shiny-methods",
        "GET /api/data/trainer-sprites",
        "GET /api/data/maps/{region}",
        "GET /api/data/{game}/bosses",
        "GET /api/data/{game}/starters",
        "GET /api/data/{game}/trainers",
        "GET /api/data/{game}/areas",
        "GET /api/data/{game}/encounters",
        "GET /api/data/{game}/areas/{area}/encounters",
        "GET /api/vgc/teams",
        "GET /api/vgc/regulation",
        "GET /api/vgc/usage",
        "POST /api/vgc/analyze",
        "GET /api/settings/hotkeys",
        "PUT /api/settings/hotkeys",
        "GET /api/settings/internet",
        "GET /api/settings/preferences",
        "PUT /api/settings/preferences",
        "GET /api/hunts",
        "POST /api/hunts",
        "GET /api/hunts/{id}",
        "PUT /api/hunts/{id}",
        "DELETE /api/hunts/{id}",
        "POST /api/hunts/{id}/increment",
        "POST /api/hunts/{id}/finish",
        "GET /api/hunts/species/{id}/games",
        "GET /api/nuzlocke",
        "POST /api/nuzlocke",
        "GET /api/nuzlocke/{id}",
        "PUT /api/nuzlocke/{id}",
        "DELETE /api/nuzlocke/{id}",
        "PUT /api/nuzlocke/{id}/area",
        "PUT /api/nuzlocke/{id}/step",
        "POST /api/nuzlocke/{id}/encounter",
        "PUT /api/nuzlocke/{id}/mon/{monId}",
        "DELETE /api/nuzlocke/{id}/mon/{monId}",
        "GET /api/nuzlocke/{id}/mon/{monId}/learnset",
        "POST /api/nuzlocke/{id}/boss/{bossId}/defeated",
        "DELETE /api/nuzlocke/{id}/boss/{bossId}/defeated",
        "POST /api/nuzlocke/{id}/finish",
        "POST /api/nuzlocke/{id}/reopen",
        "GET /api/history",
        // Sincronização: só com o token de um app do PC.
        "GET /api/sync/summary",
        "POST /api/sync/exchange",
    }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>
    /// Só no PC. Área inteira ("/api/vault" cobre tudo o que está dentro) ou, com o método na frente, uma rota só.
    /// </summary>
    public static readonly IReadOnlyList<string> LocalOnly =
    [
        // Cofre, saves e arquivos do PC.
        "/api/vault", "/api/pokemon", "/api/builder", "/api/boxes", "/api/saves", "/api/fs", "/api/settings/save-folders",
        "/api/trainer-presets", "/api/settings/my-trainer",
        // Rádio, trocas e o que mexe no PC.
        "/api/trades", "/api/engines", "/api/activities", "/api/setup", "/api/worker", "/api/settings/trade",
        "/api/app", "/api/logs", "/api/update", "/api/hunts/events",
        // O lado do PC da sincronização.
        "/api/cloud",
        // Contas e modo servidor: online, quem cuida disso são as páginas de /conta.
        "/api/server", "/api/accounts", "/api/auth/login", "/api/auth/logout",
        // Internet opcional: o servidor não faz pedidos para fora.
        "PUT /api/settings/internet", "/api/vgc/usage/refresh", "/api/vgc/paste",
    ];

    /// <summary>"GET /api/hunts/{id}" (sem as restrições dos parâmetros), uma por método da rota.</summary>
    public static IEnumerable<string> Keys(RouteEndpoint endpoint)
    {
        var path = "/" + string.Join('/', endpoint.RoutePattern.PathSegments.Select(s => string.Concat(s.Parts.Select(p => p switch
        {
            Microsoft.AspNetCore.Routing.Patterns.RoutePatternParameterPart parameter => $"{{{parameter.Name}}}",
            Microsoft.AspNetCore.Routing.Patterns.RoutePatternLiteralPart literal => literal.Content,
            _ => "?",
        }))));
        return (endpoint.Metadata.GetMetadata<HttpMethodMetadata>()?.HttpMethods ?? ["*"]).Select(m => $"{m} {path}");
    }

    public static bool IsLocalOnly(string key)
    {
        var path = key[(key.IndexOf(' ') + 1)..];
        return LocalOnly.Any(rule => rule[0] == '/' ? path == rule || path.StartsWith(rule + "/", StringComparison.Ordinal) : key == rule);
    }
}

/// <summary>
/// Onde os módulos registram as rotas na versão online: só passam as de <see cref="OnlineRoutes.Allowed"/>. Rota que não está
/// em nenhuma das duas listas impede o servidor de abrir.
/// </summary>
public sealed class OnlineRouteBuilder(IEndpointRouteBuilder app) : IEndpointRouteBuilder
{
    public IServiceProvider ServiceProvider => app.ServiceProvider;
    public ICollection<EndpointDataSource> DataSources { get; } = [];
    public IApplicationBuilder CreateApplicationBuilder() => app.CreateApplicationBuilder();

    /// <summary>Entrega ao app só as rotas permitidas.</summary>
    public void Publish()
    {
        var allowed = new List<Endpoint>();
        foreach (var endpoint in DataSources.SelectMany(s => s.Endpoints))
        {
            if (endpoint is not RouteEndpoint route)
                throw new InvalidOperationException($"Rota desconhecida na versão online: {endpoint.DisplayName}");
            var keys = OnlineRoutes.Keys(route).ToList();
            if (keys.All(OnlineRoutes.Allowed.Contains))
                allowed.Add(route);
            else if (!keys.All(OnlineRoutes.IsLocalOnly))
                throw new InvalidOperationException($"Rota sem classificação em OnlineRoutes: {string.Join(", ", keys)}");
        }
        app.DataSources.Add(new FixedSource(allowed));
    }

    private sealed class FixedSource(IReadOnlyList<Endpoint> endpoints) : EndpointDataSource
    {
        public override IReadOnlyList<Endpoint> Endpoints => endpoints;
        public override IChangeToken GetChangeToken() => NullChangeToken.Singleton;
    }
}
