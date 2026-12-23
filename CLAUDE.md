# RockAssistent (repositório TradeRock): instruções para o Claude Code

App desktop (.NET 10 + React), com público leigo: assistente Pokémon offline de todos os jogos da série principal
(Pokédex, Guias, Boxes com saves por pasta, Nuzlocke, Contador Hunt, Histórico) que também troca Pokémon com os jogos
do Switch via wireless local (LDN). O nome visível é **RockAssistent**; namespaces, pastas, scripts, pacotes, binário
`traderock`, worker e pasta de dados continuam **TradeRock** (D33). Especificação original da troca:
[docs/spec.md](docs/spec.md) (o projeto se chamava "FRLG Trade Studio"); do RockAssistent:
[docs/superpowers/specs/2026-11-05-rockassistent-design.md](docs/superpowers/specs/2026-11-05-rockassistent-design.md).
Decisões técnicas: [docs/decisions.md](docs/decisions.md) (D1–D52).

## Regras de trabalho (pedidas pelo autor, valem sempre)

- **Antes de cada entrega, apresente o plano e as dúvidas** e espere a resposta. Só então implemente.
- **Não invente APIs** do PKHeX, da biblioteca LDN (kinnay/LDN), do pokeldn, do firmware ESP32 ou do
  Photino. Consulte o código-fonte, que está nos submódulos de `engines/` ou no
  pacote NuGet. Se algo não existir, diga.
- Converse em **português**. Os textos da interface ficam em `frontend/src/locales/{pt-BR,en}.json`
  e os textos explicativos em `content/{pt-BR,en}/**/*.md`. Explique tudo de forma simples.
- **Commits:** cada trabalho na própria branch, criada a partir da `main` e levada à `main` por PR, com o
  trailer `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Commite quando o autor pedir;
  o padrão combinado é commitar cada entrega ao terminá-la. Antes de commitar, confira a branch atual
  (o autor faz merge e troca de branch pelo VS Code).
- **Tags de versão:** sempre na `main` do GitHub (`git tag -a vX origin/main`), com a versão que o autor
  disser (nunca escolha nem sugira o número). O autor gera a tag com `make tag` (`scripts/tag.sh`): o script busca a
  `origin/main`, mostra os commits desde a última tag, pergunta o tipo (Atualização, Feature, Fix ou versão digitada)
  e o pré-lançamento, monta as Novidades com os commits (sem `chore`/`docs`/`test`) e envia a tag. A mensagem da tag vira as "Novidades" do Release; a marca
  `[pré-lançamento]` só quando o autor pedir (versões com sufixo, como `v1.0.0-rc.1`, também saem
  como pré-lançamento). O CI roda só nas tags `v*` e publica o Release com o texto de
  `packaging/release-notes.md` e a lista automática do GitHub.
- Rode `scripts/ci.sh` antes de commitar. Ele roda os testes dos scripts e o `build-dex.py`, o `check-guides.py`,
  typecheck, testes e build do frontend, os testes do worker (Python `unittest`), os testes do pokeldn
  (`scripts/test-pokeldn.sh`, ~5 min) e o build e os testes do .NET. Por padrão é rápido: cada parte guarda uma impressão
  digital dos arquivos de que depende (`~/.cache/traderock/ci-stamps`) e é pulada se nada mudou desde a última vez que
  passou; worker, pokeldn e .NET rodam em paralelo. `scripts/ci.sh --full` roda tudo (o CI do GitHub usa o `--full`).
- **Dados e guias:** fatos do jogo podem ser pesquisados em qualquer site e escritos no nosso formato; texto corrido
  (guias, mitologia) é sempre escrito do zero, nunca copiado. Dado sem fonte conferida leva `"verified": false` e entra
  em `docs/superpowers/data-doubts.md`.

## Segurança (inegociável)

- Este repositório é **público**: nada de endereço, pastas, portas ou configuração do servidor do autor em docs, comentários,
  commits ou PRs. Isso fica no repositório privado do servidor.
- **prod.keys:** nunca exibir valores, logar, enviar pela rede nem incluir em backups, exportações ou
  relatórios. O arquivo fica com permissão 600. O app nunca baixa chaves nem sugere fontes ("só use
  as extraídas do seu próprio console").
- Nunca distribuir prod.keys nem ROMs.
- O app principal **nunca** roda como root e nunca pede nem guarda senha. O root fica isolado no
  worker (pkexec + polkit, D15).
- **O que pode sair do PC** (exceção aprovada pelo autor em 22/12/2026, D47): só pela sincronização com a versão online,
  desligada por padrão, e só a coleção, os fixados, as preferências, as hunts, as runs de Nuzlocke e as montagens do Competitivo do dono do PC. A lista é
  fechada em `SyncData`. **Nunca saem:** prod.keys, saves, cofre, logs, caminhos de pastas e o que é do rádio. Só HTTPS, com
  token revogável (`sync.token`, 600). Nenhuma tela espera a rede.
- Rota nova na API: classifique em `OnlineRoutes` (só do PC ou liberada online), senão o teste reprova.
- Sem telemetria. Fora a sincronização, as consultas à internet são a procura de atualizações no GitHub (D29; na versão online, a página "Baixar", D50) e, só quando a pessoa liga
  nas Configurações, as duas da internet opcional (D32: estatísticas do Smogon e pokepast.es); nenhuma envia nada do
  PC. Todo o resto funciona offline (dados embutidos). O pokeldn continua sem internet.

## Decisões do autor (resumo)

| Tema | Decisão |
| --- | --- |
| Runtime | .NET 10, não .NET 8 (o PKHeX.Core 26.8.26 só suporta net10.0) |
| Motores externos | Submódulos do upstream, sem fork. Ajustes via wrapper/patches nossos (`engines/patches`) |
| Placas sem teste | Entram no catálogo com o aviso "não testado" |
| Sprites | PokeAPI (distribuição só entre amigos por enquanto). Treinadores: nuzlocketracker.org e Pokémon Showdown embutidos, com os artistas da fan art nos créditos; comuns pela classe; luta contra Pokémon mostra o Pokémon (D43) |
| Ilustrações | SVG em vez de fotos |
| Trocas por sessão | Até 6 |
| Trocas pelo pokeldn | O recebido é guardado assim que o pokeldn o grava (o Z-A e o Arceus gravam depois do `[done]`: o worker espera o arquivo). Troca feita conta mesmo se o console encerrar, a conexão cair ou o processo sair com erro. A sala espera 240 s. Cancelar manda `stop` pela entrada (saída educada também no Windows). Tela ao vivo com o fluxo do anfitrião (D30) |
| Mini IA das raids | Dynamax Adventure e Max Raid em que o TradeRock entra (SwSh): escolhe o aluguel e o golpe de cada batalha "no papel" (tipo, força, STAB, precisão), com a tabela de golpes do PokeAPI. Sem decisão turno a turno nem Dynamax (D31) |
| Testes E2E | Só pela API |
| Construtor | Modo automático (AutoMod) por padrão e modo avançado. OT padrão = perfil "Meu treinador". Mensagens do PKHeX traduzidas só as da Gen 3. Nomes de golpes e itens em inglês |
| Cofre | Caixas de 30 posições com Caixa de entrada. Lixeira recuperável. Injeção em `.sav` sobrescreve, com backup. Exportação padrão: .pk3 de 100 bytes |
| Logs | Aba Logs nas Configurações (só na janela do PC). Arquivo por dia na pasta de dados, 7 dias, sem chaves nem dados (D28) |
| Assistente | RTL8821CE também recomendada. Seletor de simulação só em desenvolvimento. Desde a Entrega 12 é a lista de Configurações → Conexão (`/configurar` redireciona) |
| Worker | Em Python (runtime embutido). Canal por stdin/stdout em vez de socket Unix. Polkit `auth_admin_keep`. Patches do FRLG-LDN-Trade-Console aplicados. `iw` e `ip` estáticos embutidos (o autor não quer mandar a pessoa instalar pré-requisitos) |
| Pacotes | .deb e AppImage. Tag `v*` publica o Release direto. Tela Sobre com créditos e oferta do código-fonte |
| Atualização | Procura no GitHub ao abrir (1×/dia, desligável), sem pré-lançamentos. Baixa, confere o SHA256SUMS e instala: Windows pelo instalador silencioso (UAC), AppImage troca o arquivo, .deb pelo pkexec (D29) |
| Nomes no Release | Só `RockAssistent-*` (decisão do autor de 07/11/2026): sem cópias `TradeRock-*`. As instalações antigas baixam o RockAssistent uma vez pelo GitHub; o app continua aceitando os dois nomes (D33) |
| Teste com o Switch | Até 30 s. Sessão de outro jogo decifrada não aprova. Vale até mudar a placa ou o prod.keys (não expira). Opcional desde a D28: a troca libera sem ele |
| Modo servidor | HTTP (só rede de casa, com aviso). Argon2id (Konscious). Fila começa a troca sozinha. Conta nova com os Pokémon de demonstração. Porta 8337. Começa desligado a cada abertura. Pelo celular, administradores usam tudo do PC (conexão, Boxes, atividades, logs, atualização, internet opcional, desligar o servidor, fechar o app; pastas pelo navegador de pastas `/api/fs/folders`); só na janela: enviar/apagar o prod.keys, instalar worker e atualização (senha do PC), diálogos nativos e ligar o servidor. Página e sprites fora do limite de 600/min (D41) |
| Windows | Só ESP32. Instalador Inno Setup com administrador (regra do firewall só em redes privadas). Sem assinatura digital por enquanto. Dados em `%LOCALAPPDATA%` com ACL só do usuário. Sem WebView2: abre no navegador |
| Jogos do Switch | Todos os jogos com troca local (FRLG, Let's Go, SwSh, BDSP, Arceus, SV, Z-A) pelo pokeldn (submódulo, D21). Escopo todo (troca, raids, Mystery Gift, Union Circle). ESP32 passa a usar o firmware do pokeldn. Python embutido no Windows. Modo LAN só no SwSh. Legalidade avisa e não bloqueia nos jogos novos. Cofre único com filtro por jogo. "Meu treinador" por jogo. Mover entre jogos como o HOME (D22) |
| Internet opcional | Estatísticas do Smogon (formato do Champions, só ao clicar em Atualizar) e links do pokepast.es. Desligadas por padrão, só GET, mudar só na janela do PC (D32) |
| Versão online e sincronização | Mesmo app num container (`--online`), com login, e a conta é criada em `/conta/*` no próprio endereço, sem citar outro site (D52); sem nada do PC (Boxes, trocas, cofre, conexão). Sincronização desligada por padrão, ligada por código; hunts somam; run mexida nos dois lados: a pessoa escolhe e a outra vira cópia; posição dos fixados não vai. A tag `v*` também atualiza a versão online; pré-lançamento não; falha nisso não derruba o Release (D47) |
| Página "Baixar" | Só na versão online, com login: os instaladores do último Release do GitHub (nunca pré-lançamento), com o sistema de quem abriu em destaque; os botões apontam direto para o GitHub, nada é copiado para o servidor. O servidor consulta o GitHub no máximo a cada 10 minutos e fica com a última resposta se ele cair (D50) |
| Linha da conta | Rodapé do menu: quem usa, sincronizar e sair, em ícones; o tema fica ao lado da logo, sem texto. Na versão online o ícone só relê o que o PC já enviou ("Atualizar"): a página não alcança o PC. Na janela do PC não há sair; sem conta, "Conectar conta" (D51) |
| RockAssistent | Nome só visível. Menu: Início, Pokédex, Guias, Boxes, Trocas, Mystery Gift, Nuzlocke, Contador Hunt, Histórico, Configurações, Sobre (celular: Início, Pokédex, Boxes, Trocas + "Mais"). Pokédex do PokeAPI (`dex.sqlite` gerado no build). Dados nossos em `assets/data` (JSON estrito, validador). Boxes com saves de pastas (backup automático; Gen 1/2 compactam caixas; mover entre gerações com aviso; clone só em saves). Hunt com odds por rolagens e atalho global opcional (Windows, X11). Nuzlocke com versão obrigatória nos jogos duplos (o mapa SVG saiu na D42). Histórico unificado (`ActivityRecord`) (D33) |
| macOS | Só Apple Silicon (M1+, macOS 14+), só ESP32 (e o LAN do SwSh), como no Windows. `.app` assinado ad-hoc (sem conta da Apple nem notarização) num `.dmg` `RockAssistent-<versão>-macOS-arm64.dmg`. Atualização troca o `.app` pelo do `.dmg`. Modo servidor vai junto. Atalho global desligado no Mac por enquanto. Um amigo do autor testa (D35) |
| Pokédex: formas e coleção | Lista inteira numa busca, 60 cartões por vez ao descer. Formas regionais (Alola, Galar, Hisui, Paldea) sempre, cada uma no seu cartão depois da espécie; três caixas desligadas por padrão: "Outras formas" (Rotom, Deoxys, flores, estações...), "Fêmeas diferentes" e "Unown, Vivillon e Alcremie"; Mega, Gigantamax, Totem, só de batalha, fusões e as de item só na página da espécie, que mostra todas as formas, inclusive as cosméticas e a fêmea (sprites em `assets/sprites/cosmetic` e `female`, `scripts/fetch-sprites.sh --cosmetic`). O índice de forma dos nossos dados conta na ordem de `DexService.PokemonForms`, com as formas sem ordem no PokeAPI no fim. Coleção: "tenho" e "tenho shiny" por linha, tudo marcável; coleção geral e uma por jogo; "Contar o que está no cofre" lê o cofre na hora, sem virar marcação; guardada no banco, por conta (D38) |
| Cofre de todas as gerações | Formato próprio do cofre (pk1 a pa9), separado do catálogo de troca. Gen 1, 2 e 4 a 7 ficam no cofre, mas não trocam nem se editam. "Adaptar para…" segue os caminhos oficiais (VC, Pal Park, Poké Transfer, Poké Transporter, Bank, HOME) com as regras de cada etapa; o original fica e a cópia vai para a Caixa de entrada (D34) |
| Encontros | Os nossos arquivos (`assets/data/encounters`, Serebii) completam e corrigem o PokeAPI: área com linhas nossas troca as selvagens do PokeAPI; fixos, presentes e trocas continuam. BDSP, Arceus, SV e Z-A: só os nossos. `verified` pela conferência com o PKHeX (D39) |
| Mover entre jogos e cópia | A lista de destinos ensaia a conversão de verdade: só mostra "pode" quando o mover funciona, e erro do PKHeX vira recusa. Nascido num jogo mais novo que o destino (ex.: Z-A → Sword/Shield) recusa com `origin_not_accepted`. Quem nasceu num jogo antigo, foi ao Z-A e volta continua podendo, sem aviso (o HOME oficial não deixa; decisão do autor de 10/11/2026). A ida ao Sword/Shield de quem nasceu no BDSP, no Arceus ou no Scarlet/Violet perde o encontro: o cofre guarda o original de antes da ida e a saída parte dele, com as mudanças feitas no Sword/Shield reaplicadas só enquanto o resultado continuar legal ou não verificável (notas `original_kept`, `original_restored`, `change_dropped_*`; D37). Sem original guardado (veio de arquivo, save ou troca, ou o registro virou outro Pokémon), não sai mais de lá (`origin_lost_in_swsh`). Um Pokémon válido nunca sai inválido do mover: forma que depende do item volta à normal (`form_reverted`), os golpes de relembrar são refeitos pelo encontro e, se ainda assim o PKHeX reprovar (Tera Type de evento, dados de evento do Arceus...), a recusa é `illegal_after_move`. O nível Dynamax de raid e Max Lair volta ao mínimo do encontro (`dynamax_level_reset`); fundidos (Kyurem, Necrozma, Calyrex) não vão: `fused_form`, como no HOME. Nas recusas `origin_not_accepted`, `no_route`, `origin_lost_in_swsh` e `illegal_after_move`, o botão "Copiar para ser válido no {jogo}" cria, depois de uma confirmação, um Pokémon novo nascido no destino (construtor/AutoMod, encontro real do jogo, "Meu treinador" de lá); o original fica e a cópia vai para a Caixa de entrada. Só no cofre: as Boxes não têm o botão (D36, D37) |
| Nuzlocke por etapas | Uma decisão por vez: áreas e lutas que dão o cap na ordem do jogo, faixa com setas e lista para voltar e corrigir; vitória desfazível. Cap = próxima luta não `optional` que dá cap: ginásios, trials e kahunas, rivais, Elite 4, campeão e o chefe principal da equipe do mal (`"cap": true` no JSON; também Titãs do SV, Champion Cup e DLC do SwSh, Korrina, Wally e Ultra Necrozma); lutas de história e comandantes ficam nas etapas sem cap; no Arceus e no Z-A toda luta dá (`BossBattle.GivesCap`). Divisão das lutas do nuzlocketracker.org (conferida, nunca acessada pelo app). Cartões do adversário no estilo do site; equipe e caixa ao lado; sem mapa. Treinadores comuns fechados por padrão; Arceus e Z-A sem eles (D42) |
| Evolução por jogo | Só o que vale no jogo da ficha, com "ou" entre os jeitos; o número da amizade fica num "i". Existe mas o jogo não deixa (FRLG sem relógio, HGSS sem Moss Rock...): diz o motivo. O resto atrás de "Ver evoluções de outros jogos (N)". PKHeX para quem evolui, forma e método; PokeAPI para lugares e Gen 2; exceções em `evolution-rules.json` (D44) |
| Preferências | No banco, por conta, iguais no PC e no celular (a janela muda de porta a cada abertura e perde o localStorage). Preferência nova entra na lista fechada de `PreferenceStore` e em `lib/preferences.ts`, nunca direto no localStorage. A Pokédex abre no último jogo; o endereço (`?jogo=`, `?game=`) vence (D45) |
| Aba Competitivo | Na ficha da Pokédex: montar uma versão por etapas (item, habilidade, golpes, pontos, detalhes) e ver se ela funciona (atributos finais, fraquezas, cobertura, avisos), comparar duas lado a lado e trocar texto com o Showdown. Abre no jogo da Pokédex; Champions (66 pontos, sem IVs, nível 50) é um formato do seletor. Só simulação; combinação incomum avisa, não bloqueia. Montagens por conta (`CompetitiveBuild`, GUID e exclusão lógica, pronta para sincronizar) (D48) |
| Calculadora de dano | Na aba Competitivo, modo "Calcular dano". Conta do `@smogon/calc` com os nossos atributos; o que não dá para modelar aparece como "não calculado", nunca com número aproximado (D49) |
| Itemdex | Itens de cada jogo pelo PKHeX; lugares por script (`build-items.py`): pret nas Gens 1 a 3, Serebii no resto, só fatos em listas fechadas; `verified` com decompilação ou duas fontes. Evento e não obtíveis à parte. Quem segura calculado pelo PKHeX; quem evolui, pelo `EvolutionRules` (D44). Descrição em inglês. O jogo é o que a Pokédex lembra. `/pokedex/item/:id` redireciona para `/itemdex/:id`; Voltar usa o histórico (D46) |

## Estado das entregas

| # | Entrega | Estado |
| --- | --- | --- |
| 1 | Monorepo, servidor local, janela Photino | feita |
| 2 | FakeEngine + assistente de troca de ponta a ponta | feita |
| 3 | Construtor + legalidade (PKHeX + AutoMod) | feita |
| 4 | Cofre (caixas, tags, lixeira, exportação, injeção em .sav) | feita |
| 5 | Catálogo de hardware + assistente de primeira execução (7 etapas) | feita |
| 6 | Worker privilegiado + polkit + PythonLdnEngine + fluxo de teste no host | feita, **sem teste com hardware real** |
| 7 | Teste do beacon com a placa Wi-Fi (etapa 6 do assistente) | feita, **sem teste com hardware real** |
| 8 | Empacotamento Linux (AppImage e .deb) e CI | feita; AppImage com FUSE, pkexec e janela **não testados** |
| 9 | Esp32SerialEngine + gravação de firmware + validações ESP32 + beacon com ESP32 | feita, **sem placa real** |
| 10 | Modo servidor na rede (contas, cofre por conta, fila) | feita, **sem celular real** |
| 11 | Build e instalador Windows (só ESP32) | feita, **sem ESP32 real no Windows** |
| 12 | Nova interface (protótipo "TradeRock v2" do Claude Design, visual A claro/escuro, celular). O assistente de 7 etapas virou a lista de Configurações → Conexão; edição no painel do cofre (`POST /api/vault/pokemon/{id}/replace`) | feita |
| 13 | Integração do pokeldn (submódulo, patch do modo TradeRock, trava de rede, testes no CI, D21) | feita |
| 14 | Base multijogo: catálogo, cofre e construtor por jogo, "Meu treinador" por jogo, mover entre jogos (HOME), sprites até a Gen 9 (D22) | feita; troca real com os jogos novos só na 15 |
| 15 | Motor pokeldn: ESP32 com o firmware do pokeldn (todos os jogos, Linux e Windows) e placa Wi-Fi (jogos novos pelo worker); o TradeRock é sempre o anfitrião (D23) | feita, **sem placa nem console reais** |
| 16 | Modo LAN do Sword/Shield pela rede de casa: motor `lan`, cartão em Conexão, regra UDP no firewall do Windows (D24) | feita, **sem console real** |
| 17 | Sem o motor e o submódulo do easyworld; catálogo de ESP32 com os dados do pokeldn; teste do modo AP da placa Wi-Fi (D25) | feita, **AP sem placa real** |
| 18 | Outras atividades (D26): 18a Mystery Gift do FRLG e do SwSh (tela Atividades); 18b raids do SwSh (Max Raid e Dynamax Adventure, também pela rede de casa) e Tera Raid do SV, com as raids de evento embutidas; 18c Union Circle do SV (missões e encontros) | feita, **sem console real** |
| 19 | Modo servidor com os jogos novos: troca de qualquer jogo pela fila, "Meu treinador" por jogo e por conta; outras atividades só na janela do PC (D27) | feita, **sem celular real** |
| 20 | RockAssistent: rebranding visível, menu novo, Pokédex offline, Guias dos 22 jogos, Boxes com saves por pasta, Contador Hunt, Nuzlocke, VGC Champions, Histórico unificado, Início, internet opcional (D32, D33) | feita (PR #14), **sem hardware real** |
| 21 | Rodadas de ajuste do RockAssistent (PRs #15–#18): Pokédex com PokeAPI ∪ JSON ∪ PKHeX e travas de shiny; time do rival por inicial; mapas do Nuzlocke em estilo metrô; fonte pixel só na logo; guia → Pokédex no jogo do guia e busca no guia; inicial já capturado no Nuzlocke (conta a área só em cidade), botão evoluir e setas de área; cofre com Gen 1–9 e "Adaptar para…" (D34) | feita, tag `v02.00.02` |
| 22 | Versão para macOS: `MacProbe`, dados no Application Support, `.app`/`.dmg` (`scripts/package-macos.sh`), atualização `MacApp`, job `macos` no CI, roteiro [docs/macos-teste.md](docs/macos-teste.md) (D35) | feita, **sem Mac real** |
| 23 | Mover entre jogos conferindo a origem (e recusando a saída do Sword/Shield de quem perdeu o encontro lá) e "Copiar para ser válido no {jogo}" (`GameCopy`, `POST /api/vault/pokemon/{id}/copy-for-game`); o histórico da troca é gravado antes de a sessão aparecer como terminada (D36) | feita (PR #26), **telas sem navegador** |
| 24 | O cofre guarda o original de antes da ida ao Sword/Shield e sai de lá a partir dele, atualizado (`KeptOriginal`, `StoredPokemon.OriginalSha256`/`OriginalFormat`, migration `KeptOriginal`, avisos no diálogo de mover) (D37); matriz ampliada do mover e da cópia (`HomeTransferMatrixTests`: shiny, alfa, eventos, formas, ovo, item; 5.634 movimentos e 308 cópias) | feita (PR #26), **telas sem navegador** |
| 25 | Pokédex: a lista continua sozinha ao descer; formas regionais em cartões próprios e "Outras formas" opcionais; coleção "tenho" e "tenho shiny" por linha, com visão geral e por jogo, o cofre contando sozinho (opção, reconhecendo forma e gênero) e progresso e filtro na lista; formas cosméticas e fêmeas diferentes na página da espécie e na lista; ordem das formas corrigida (`DexCollectionStore`, `DexMark`, migration `DexMarks`, `GET/PUT /api/dex/collection`) (D38) | feita, **telas sem navegador** |
| 26 | Pokédex: importar marcações da coleção de um arquivo ou texto exportado (lista de living dex do autor): soma à visão aberta, ignora o que a lista não tem (`DexCollectionStore.ImportAsync`, `POST /api/dex/collection/import`, botão "Importar marcações") | feita, **build e testes do .NET não rodados** (sem SDK na sessão); **telas sem navegador** |
| 27 | Encontros completos: arquivos próprios do ORAS, BW, B2W2, XY, SM e USUM pelo Serebii (conferidos com o PKHeX), juntados com o PokeAPI por área; DexNav, Swarms, White Forest e Poké Pelago; chances do HGSS somadas sem "rádio desligado" (D39) | feita |
| 28 | Contador Hunt: seletor "Somar por vez" (1 a 10, PR #32) e mini janela (a janela encolhe e fica sempre na frente com o contador; botão na hunt e ao minimizar; `MiniWindow`, `WindowBridge.SetMiniAsync`, `GET/PUT /api/app/mini-window`) (D40) | feita, **mini janela nunca vista numa janela de verdade** |
| 29 | Tudo pelo celular no modo servidor: níveis de acesso (qualquer conta, administradores, dono do PC, só na janela), navegador de pastas do PC, fechar o app e desligar o servidor pelo celular, página e sprites fora do limite de requisições, abas das Configurações em pílulas e área de toque maior no celular (`usePcAccess`, `FolderBrowser`, `touch-hit`) (D41) | feita, **vista só no Chromium emulando celular (360 e 390 px), sem celular real** |
| 30 | Nuzlocke por etapas como o nuzlocketracker.org: faixa de etapas com lista para voltar (`RunSteps`, `PUT /api/nuzlocke/{id}/step`), desfazer vitória, lutas `optional` fora do cap, cartões do adversário (`BattleTeam`, `GET /api/dex/battle-info`), sem o mapa; encontros e caps conferidos com o site e o PKHeX (`supplement`); treinadores comuns de xy, oras, sm, usum, lgpe, swsh, bdsp e sv pela Serebii (D42) | feita, **tela vista só no Chromium** |
| 31 | Sprites dos treinadores: 934 embutidos (`assets/sprites/trainers`, manifesto `trainer-sprites.json` com fonte e autor), `sprite` nos chefes e treinadores, `GET /api/sprites/trainers/...`; no Nuzlocke (luta, lista de etapas, opcionais, treinadores da área) e nos guias; créditos na tela Sobre (D43) | feita, **tela vista só no Chromium** |
| 32 | Pokédex por forma: os links de guias, Nuzlocke, lutas, cofre e Boxes abrem a ficha no jogo de onde vieram e na forma (`speciesHref`, `?forma=<id>` ou `?formaN=<posição>`); a ficha da forma traz tipos, status, habilidades, golpes, altura, peso, fraquezas, locais (nas espécies com forma regional) e a cadeia de evolução na linha da forma (Grimer de Alola → Muk de Alola; Meowth de Galar → Perrserker; `GET /api/dex/species/{id}?form=&formIndex=`, `EvolutionStep.FormId`); sprites dos chefes e encontros na forma (`/api/sprites/{id}?formIndex=`); no Nuzlocke, os cartões da equipe começam fechados e abrem um por um (o navegador lembra, por run) e o evoluir mostra só "Evoluir para X", com a condição num "i"; Pokémon fixados (até 12, guardados na conta: `GET/PUT /api/dex/pins`, botão "Fixar" na ficha, `lib/pins.ts`, `PinnedPokemon`): no PC, barra arrastável que lembra a posição; no celular, bolinha arrastável que gruda na borda e abre a lista; no Nuzlocke, "Desfazer registro" (na área e no editar: `DELETE /api/nuzlocke/{id}/mon/{monId}`, evento `encounter_undone`, a etapa não muda) e troca da área do encontro no editar (`areaId`, recusa área já usada); "Reabrir run" nas runs terminadas (wipe ou campeão: `POST /api/nuzlocke/{id}/reopen`, evento `run_reopened`) | feita, **tela vista só no Chromium** |
| 33 | Evolução no jogo escolhido: condições em partes (`EvolutionRules`, `EvolutionWay`, `assets/data/evolution-rules.json`), um tradutor só (`lib/evolution.ts`) para a ficha e o Nuzlocke, motivo quando o jogo não deixa evoluir, "Ver evoluções de outros jogos (N)" e o item como link para a ficha dele (D44) | feita, **tela vista só no Chromium** |
| 34 | Preferências da interface no banco, por conta: último jogo da Pokédex (lista e ficha, com "Todos"), tema, idioma, "contar o cofre", somar por vez, inicial dos guias, cartões do Nuzlocke, "Minha equipe" do VGC e posição dos fixados (`PreferenceStore`, `GET/PUT /api/settings/preferences`, `lib/preferences.ts`); o localStorage é só cópia (D45) | feita, **vista só no Chromium** |
| 35 | Itemdex: lista com busca, jogo e categoria; ficha com descrição, preço, TM, evoluções, onde encontrar e quem segura nos 22 jogos (`Core/Items`, `assets/data/items`, `GET /api/dex/itemdex`, `/api/dex/species/{id}/held-items`); ida e volta com a Pokédex; PokeAPI no commit `acf7a9d` (D46) | feita, **tela vista só no Chromium** |
| 36 | Versão online e sincronização: modo `--online` sem as rotas do PC, imagem Docker e atualização pela tag (`deploy-online`, com cópia dos dados e volta à versão anterior), telas online de 360 a 1280 px, aba Sincronização no PC (código, prévia com cópia local, conflitos), migration `SyncTables`, `GET/POST/DELETE /api/cloud*` no PC e `/api/sync/*` online; o login fica no serviço de contas do servidor (D47) | feita, **conferida em localhost e no Chromium; sem servidor nem celular reais** |
| 37 | Aba Competitivo na ficha da Pokédex: 22 jogos e Champions, etapas livres, resumo na hora, montagens salvas por conta, comparar, copiar e importar o texto do Showdown (`CompetitiveService`, `CompetitiveBuildStore`, migration `CompetitiveBuilds`, `/api/dex/competitive/...`, `scripts/build-competitive.py`) (D48) | feita, **tela vista só no Chromium** |
| 38 | Calculadora de dano na aba Competitivo: a montagem contra um adversário (busca, montagem salva ou texto do Showdown), nos dois sentidos, com % do PS, chance de nocaute, velocidade e condições da luta; Gens 1 a 9, Let's Go, BDSP e Champions pelo `@smogon/calc` (MIT, baixado só ao abrir), Arceus e Z-A como "não calculado"; último adversário na preferência `dex.calc` (`lib/competitive/{battle,damage,knockout}.ts`, `DamageCalc`, `GET /api/dex/competitive/{species,builds}`) (D49) | feita, **tela vista só no Chromium** |
| 39 | Página "Baixar" na versão online: instaladores do último Release (`LatestRelease`, `GET /api/downloads`, `DownloadPage`) (D50) | feita, **tela vista só no Chromium** |
| 40 | Linha da conta no menu (`AccountBar`, `lib/accountBar.ts`): nome, sincronizar e sair em ícones no rodapé (no celular, no fim do "Mais"); botão do tema ao lado da logo (D51) | feita, **tela vista só no Chromium** |
| 41 | Conta na própria versão online: "Entrar" e "Criar conta" na página de entrada, sair e código do PC em `/conta/*` (o nginx manda ao serviço de contas do servidor) (D52) | feita, **conferida em localhost no Chromium; sem servidor real** |

As entregas até a 24 estão na `main` (até o PR #26); a 25 espera o PR. Dois `scripts/ci.sh` ao mesmo tempo (em worktrees) brigam pelo cache do pokeldn em `~/.cache/traderock/pokeldn-test`: rode um por vez. O primeiro pré-lançamento foi a tag `v0.00.01`; a última tag é a
`v02.00.02` (09/11/2026). As branches das entregas foram apagadas depois do merge.

## Pendências já combinadas

- **Nunca verificado de verdade:**
  - janela nativa do Photino no Linux (WebKitGTK) e os diálogos de arquivo nos dois sistemas (no
    Windows, a janela abriu com o WebView2);
  - `.sav` real e o formato de save NSO do Switch;
  - troca com Switch real nos outros jogos (o Legends: Z-A pelo ESP32-S3 no Windows funcionou em 01/11/2026,
    v01.02.00, D30);
  - teste com o Switch (Entrega 7, D16);
  - ESP32 real no Linux (no Windows, o ESP32-S3 do autor gravou o firmware, passou no teste com o Switch e trocou
    com o Z-A);
  - teste da placa com root;
  - AppImage montado por FUSE, instalação do worker pelo pkexec (diálogo) e a janela a partir dos pacotes.
  - modo servidor com um celular de verdade na rede (Entrega 10, D19);
  - ESP32 com conversor CH340/CP210x no Windows (o ESP32-S3 usa a USB nativa). O app, a janela, o instalador e os
    testes foram verificados num Windows 11 real, pelo WSL.
  - Entrega 22 (macOS): tudo. O primeiro teste é o job `macos` do CI; depois o roteiro de
    [docs/macos-teste.md](docs/macos-teste.md) no Mac do amigo do autor (janela, Gatekeeper, ESP32, servidor, atualização).
  - Entrega 23: o botão de copiar e a confirmação num navegador (o fluxo só foi exercitado pela API).
  - Entrega 29: celular de verdade (Android e Safari do iPhone) com conta de administrador; as ações com rádio real pelo celular.
  - Entrega 36: o servidor e o job `deploy-online` de verdade; a sincronização pela internet e num celular de verdade.
  - Entrega 20: as telas novas num navegador (vistas no Chromium em largura de celular na Entrega 29; na largura do PC, não); o atalho global com tecla apertada de verdade no
    Windows e no X11 (só o grab no WSLg); saves reais de emulador nas Boxes; Smogon e pokepast.es com rede real (só o
    arquivo do Smogon de 2026-10 foi baixado e lido).
- Dados e guias: as dúvidas dos JSON e o que foi decidido estão em
  [docs/superpowers/data-doubts.md](docs/superpowers/data-doubts.md) e
  [docs/superpowers/data-decisions.md](docs/superpowers/data-decisions.md). Regra do autor para dados: vale o que
  tiver mais fontes; o **Serebii** pesa mais e desempata.

  O roteiro de teste no host está em [docs/dev-host.md](docs/dev-host.md).

## Mapa rápido do código

| Pasta | Conteúdo |
| --- | --- |
| `app/TradeRock.App` | ASP.NET Core + Photino (API em `Api/`, DI em `ServiceSetup.cs`, modo servidor em `Server/`: contas, logins, `AccessPolicy`, liga/desliga; atalho global do contador em `Hotkeys/`: Windows, X11) |
| `app/TradeRock.Core` | Domínio: `Games/` (catálogo dos jogos do Switch, IDs de treinador, `GameVersions` com os 22 jogos), `Trading/`, `Engines/` (Fake, PythonLdn, `Pokeldn/` com ESP32 e LAN, `Worker/`), `Esp32/` (firmware, serial, esptool), `Pokemon/`, `Builder/`, `Storage/` (EF Core + SQLite, `HistoryFeed`), `Saves/` (`SaveFileAccess`, `SaveFolders`, `SaveLibrary` das Boxes), `Setup/` (catálogo, probe do Linux, verificações, prod.keys), `Dex/` (`DexService` sobre o `dex.sqlite`), `Items/` (`ItemService`, Itemdex), `GameData/` (`GameDataStore` e validador dos JSON de `assets/data`), `Competitive/` (aba Competitivo: formatos, o que cada Pokémon pode ter, montagens salvas), `Hunts/` (`ShinyOdds`, `HuntStore`), `Nuzlocke/` (runs, regras, `RunProgress`), `Vgc/` (regulamentação, times, análise, Smogon, pokepast.es), `Activities/`, `Updates/` |
| `app/TradeRock.Tests` | xUnit v3; worker falso em `FakeWorker.cs`, pokeldn falso em `FakePokeldn` (`Esp32Tests.cs`) |
| `worker/` | Worker Python: `traderock_worker/` (server, radio, trade_child, card_child, beacon_child, esp32_flash, events, protocol) e `tests/` (dublês de trio/ldn em `fake_ldn`) |
| `app/TradeRock.App/{Online,Sync}` | Versão online (`OnlineRoutes`, `OnlineAuthMiddleware`: segredo e identidade do nginx) e sincronização (`SyncData` o que vai, `SyncMerge` como junta, `SyncServer` o lado online, `CloudSync` e `CloudSyncWorker` o lado do PC) (D47) |
| `packaging/online/` | `Dockerfile`, `docker-compose.yml` e `deploy.sh` da versão online; `scripts/package-online.sh`. O guia do servidor fica fora deste repositório, que é público |
| `frontend/` | React + Vite + TS + Tailwind; o build vai para `app/TradeRock.App/wwwroot`. Cores do tema em `src/index.css` (tokens `bg-surface`, `text-muted`, `bg-accent`...); componentes base em `src/components/ui.tsx`; fontes e ícones embutidos (`src/assets/fonts`) |
| `catalog/hardware-catalog.json` | Catálogo de placas |
| `assets/` | Sprites 1–1025 do PokeAPI (`sprites/`, com `shiny/` e `forms/`; `scripts/fetch-sprites.sh`), sprites de treinador (`sprites/trainers/nt` e `sd`, D43), de itens (`sprites/items`, D46), Pokémon de demonstração (`demo/`), firmware do ESP32 (`firmware/pokeldn/`) e dados (`data/`: `dex.sqlite` gerado e git-ignorado; nossos `bosses/`, `trainers/`, `areas/`, `encounters/`, `items/`, `maps/`, `vgc/` e `shiny-methods.json`) |
| `assets/competitive/showdown.json` | Champions, formas de batalha e efeitos curtos do Pokémon Showdown (MIT), gerado por `scripts/build-competitive.py` (`--check` confere) |
| `content/*/guides` | Guias em markdown (`index.json`, `games/<jogo>/`, `mechanics/`, `vgc/`, `mythology/`) com diretivas `:::bosses`, `:::boss`, `:::encounters`, `:::tms`, `:::shiny-methods`, `:::vgc-*` |
| `docs/superpowers/` | Spec e plano do RockAssistent, `data-doubts.md` e `sources/` (fatos tirados dos detonados do autor, nunca a prosa) |
| `engines/` | Submódulos (frlg-ldn-trade, pokeldn, PKHeX-Plugins) e `patches/` |
| `scripts/` | `ci.sh`, `build-dex.py` (Pokédex do PokeAPI), `build-competitive.py` (dados do Showdown para a aba Competitivo), `check-guides.py` (`--strict`), `build-items.py` (Itemdex; `dump-items.cs`, `fetch-item-pages.py`, `fetch-item-sprites.py`, `itemdata/`), `dev-host.sh`, `build-worker.sh`, `stage-pokeldn.sh`, `test-pokeldn.sh`, `build-nettools.sh`, `install-worker.sh`, `package-linux.sh`, `smoke-linux.sh`, `package-windows.sh`, `smoke-windows.ps1`, `package-macos.sh`, `smoke-macos.sh` |
| `packaging/linux/` | Atalho, ícone e `worker-setup.sh` (instalação do worker do AppImage como root) |
| `packaging/windows/` | `traderock.iss` (Inno Setup), `traderock.ico` e `make-icon.py` |
| `packaging/macos/` | `Info.plist` do `.app`, `traderock.icns` e `make-icns.py` |

## Ambiente

- `git submodule update --init --recursive` antes de tudo.
- .NET 10 SDK, Node 24 e Python 3.12 (para os testes do worker).
- `python3 -I scripts/build-dex.py` gera `assets/data/dex.sqlite` (git-ignorado; o build do Core falha sem ele). Os
  CSVs do PokeAPI ficam em `~/.cache/traderock/pokeapi`; o `ci.sh` roda o script sozinho.
- `scripts/build-worker.sh` baixa o Python embutido e o Zig. A primeira vez leva alguns minutos; o
  resultado fica em `~/.cache/traderock`.
- JSON dos enums: snake_case. xUnit v3 com Microsoft.Testing.Platform:
  `dotnet test --project app/TradeRock.Tests`.
- Windows a partir do WSL: o WSL roda `.exe` do Windows. `scripts/package-windows.sh --installer` acha o
  Inno Setup 6 instalado no Windows (winget, escopo do usuário) e dá para rodar o app, os testes
  publicados para `win-x64` e `scripts/smoke-windows.ps1` (pede o UAC) pelo `powershell.exe`.
