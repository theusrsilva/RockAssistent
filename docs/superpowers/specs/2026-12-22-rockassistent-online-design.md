# RockAssistent online e sincronização: desenho

Data: 22/12/2026. Entrega 36, decisão D47. Aprovado pelo autor (arquitetura A: o mesmo app .NET num container, atrás do
login do Amigues).

## Objetivo

Usar o RockAssistent em `rockassistent.matheusrocha.tech` com o PC desligado, no celular ou em outro computador, e manter o
PC e a versão online iguais. O app do PC segue 100% offline.

## Peças

```
navegador ─> nginx do CloudPanel ─ pergunta quem é ─> Amigues (Laravel, 127.0.0.1:8002)
                    └─ UUID + segredo ─> RockAssistent online (container, 127.0.0.1:8338, volume rockassistent-data)

app do PC ─ código de conexão ─> Amigues
          ─ token, HTTPS ─> /api/sync/* ─> RockAssistent online
```

## Modo online

| Tem | Não tem |
| --- | --- |
| Pokédex e coleção, Guias, VGC, Nuzlocke, Contador Hunt, Histórico, preferências, Sobre com a oferta do código (AGPL) | Trocas, Mystery Gift, raids, Boxes, cofre, saves, conexão, prod.keys, logs, atualização, modo servidor, atalho global, mini janela, Smogon e pokepast.es |

- As rotas do PC respondem 404. Todas são classificadas em `OnlineRoutes` e um teste reprova rota nova sem classificação.
- **Identidade:** `X-Rock-Gate` (segredo, comparado em tempo constante), `X-Rock-User` (UUID), `X-Rock-Name`. O nginx sempre
  reescreve esses cabeçalhos. Sem segredo com 32 caracteres, o processo não abre.
- Os dados de cada conta ficam separados pelo UUID, com o mesmo filtro por dono do modo servidor.
- Sem login: a página mostra "Entrar"; `/api` responde 401 em JSON.
- Sprites não consultam o Laravel (são dezenas por tela): pedem um cookie assinado que só quem entrou recebe.

## Sincronização

**Ligar.** Configurações → Sincronização → Conectar mostra um código. A pessoa confirma no Amigues. O app mostra a prévia
(quanto há de cada lado), guarda uma cópia do banco em `sync-backups` e só então junta.

**Quando.** Ao abrir, pouco depois de cada mudança, de tempos em tempos, ao fechar e no botão. Sempre em segundo plano. Sem
internet, tenta cada vez mais devagar.

**O que vai** (lista fechada em `SyncData`): coleção, fixados, preferências (menos a posição dos fixados, que é de cada
aparelho), hunts e runs.

**Como junta** (`SyncMerge`), partindo da última versão em que os dois concordaram:

| Item | Regra |
| --- | --- |
| Coleção, fixados | entra o que cada lado pôs, sai o que cada lado tirou |
| Preferências | a mais nova (a hora do PC não passa da do servidor) |
| Montagens do Competitivo | fica a salva por último |
| Hunts | contador e tempo somam o que cada lado andou; terminada de um lado, terminada |
| Runs | mudou só de um lado: vale essa. Dos dois: a pessoa escolhe e a outra vira cópia |
| Mexido × apagado | fica o mexido |

**Falhas.** O envio fica guardado antes de sair; se a resposta se perder, vai o mesmo de novo e o servidor reconhece, sem
somar duas vezes. O servidor confere cada item com as mesmas regras das telas; o que não passa fica só no PC e aparece como
"não aceito". Versões diferentes do formato pedem para atualizar em vez de gravar errado.

**Segurança.** Só HTTPS, sem seguir redirecionamento. O token só serve para `/api/sync/*`, fica no PC em `sync.token` (600),
fora do banco e das cópias, e no Amigues só como hash. Desconectar de qualquer lado cancela na hora; perder a permissão
também.

## Publicação

A tag `v*` publica o Release e, depois, o job `deploy-online` monta a imagem e a manda para a VPS por SSH. O `deploy.sh`
copia os dados, troca a versão, espera o app responder e, se não responder, volta a versão e os dados. Pré-lançamento não
atualiza. Falha na VPS não mexe no Release. Sem os segredos cadastrados, o job avisa e não faz nada.

## Testes

- .NET: rotas classificadas, identidade forjada, segredo ausente ou errado, contas separadas, cada regra de junção, conflito,
  resposta perdida, token cancelado, troca de conta.
- Laravel: gate, permissão, revogação, código vencido, usado ou recusado, token só uma vez.
- Ponta a ponta em localhost: app do PC, nginx com o vhost de exemplo, Laravel e o container, pelo Chromium, em 360, 390, 768
  e 1280 px.
