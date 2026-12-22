using System.Net;

namespace TradeRock.App.Online;

/// <summary>A página de entrada da versão online, para quem ainda não entrou ou não tem a permissão. O login é o do Amigues.</summary>
public static class LoginPage
{
    public static Task WriteAsync(HttpContext context, ServerOptions options)
    {
        var english = context.Request.Headers.AcceptLanguage.ToString().TrimStart().StartsWith("en", StringComparison.OrdinalIgnoreCase);
        var enter = WebUtility.HtmlEncode(options.AmiguesUrl.TrimEnd('/') + "/rock-assistent/entrar");
        var (lang, text, button, note) = english
            ? ("en", "Pokédex, guides, Nuzlocke, shiny hunt counter and VGC, wherever you are.", "Sign in",
                "The account is the Amigues one. If you signed in and came back here, ask for access to RockAssistent.")
            : ("pt-BR", "Pokédex, guias, Nuzlocke, contador de shiny e VGC, onde você estiver.", "Entrar",
                "A conta é a do Amigues. Se você entrou e voltou para cá, peça a liberação do RockAssistent.");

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
              :root { color-scheme: light dark; }
              body { margin: 0; min-height: 100dvh; display: grid; place-items: center; padding: 24px; box-sizing: border-box;
                font: 16px/1.5 system-ui, sans-serif; background: light-dark(#f4f4f6, #131316); color: light-dark(#1c1c21, #ececf1); }
              main { width: 100%; max-width: 360px; text-align: center; }
              img { width: 72px; height: 72px; }
              h1 { font-size: 26px; margin: 12px 0 4px; }
              p { margin: 0 0 24px; }
              small { display: block; margin-top: 20px; opacity: .7; }
              a { display: block; padding: 14px; border-radius: 10px; background: #c8322b; color: #fff; font-weight: 600; text-decoration: none; }
              a:focus-visible { outline: 3px solid currentColor; outline-offset: 3px; }
            </style>
            <main>
              <img src="/icon.svg" alt="">
              <h1>RockAssistent</h1>
              <p>{{text}}</p>
              <a href="{{enter}}">{{button}}</a>
              <small>{{note}}</small>
            </main>
            </html>
            """);
    }
}
