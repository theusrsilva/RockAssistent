namespace TradeRock.App.Online;

/// <summary>
/// A página de entrada da versão online, para quem ainda não entrou ou não tem acesso. Entrar, criar conta e sair ficam em
/// <c>/conta/*</c> neste mesmo endereço: o nginx manda esses caminhos ao serviço de contas, e eles nunca chegam aqui (D52).
/// </summary>
public static class LoginPage
{
    public const string EnterPath = "/conta/entrar";
    public const string CreatePath = "/conta/criar";
    public const string LeavePath = "/conta/sair";

    public static Task WriteAsync(HttpContext context)
    {
        var english = context.Request.Headers.AcceptLanguage.ToString().TrimStart().StartsWith("en", StringComparison.OrdinalIgnoreCase);
        var (lang, text, enter, create) = english
            ? ("en", "Pokédex, guides, Nuzlocke, shiny hunt counter and VGC, wherever you are.", "Sign in", "Create account")
            : ("pt-BR", "Pokédex, guias, Nuzlocke, contador de shiny e VGC, onde você estiver.", "Entrar", "Criar conta");

        context.Response.StatusCode = StatusCodes.Status401Unauthorized;
        context.Response.ContentType = "text/html; charset=utf-8";
        return context.Response.WriteAsync($$"""
            <!doctype html>
            <html lang="{{lang}}">
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <title>RockAssistent</title>
            <link rel="icon" href="/icon.svg">
            <style>
              :root { color-scheme: light dark; --bg: #f3ebe0; --ink: #3a2a22; --field: #a38d7b; --accent: oklch(0.56 0.14 38); --accent-ink: #fff; }
              @media (prefers-color-scheme: dark) { :root { --bg: #211814; --ink: #f3e7dc; --field: #8a7363; --accent: oklch(0.7 0.13 45); --accent-ink: #1e140f; } }
              body { margin: 0; min-height: 100dvh; display: grid; place-items: center; padding: 24px; box-sizing: border-box;
                font: 16px/1.5 system-ui, sans-serif; background: var(--bg); color: var(--ink); }
              main { width: 100%; max-width: 360px; text-align: center; }
              img { width: 72px; height: 72px; }
              h1 { font-size: 26px; margin: 12px 0 4px; }
              p { margin: 0 0 24px; }
              a { display: block; margin-top: 10px; padding: 12px; border: 1px solid var(--accent); border-radius: 9px; background: var(--accent);
                color: var(--accent-ink); font-weight: 700; text-decoration: none; }
              a.second { background: transparent; border-color: var(--field); color: var(--ink); font-weight: 600; }
              a:focus-visible { outline: 3px solid var(--accent); outline-offset: 3px; }
            </style>
            <main>
              <img src="/icon.svg" alt="">
              <h1>RockAssistent</h1>
              <p>{{text}}</p>
              <a href="{{EnterPath}}">{{enter}}</a>
              <a class="second" href="{{CreatePath}}">{{create}}</a>
            </main>
            </html>
            """);
    }
}
