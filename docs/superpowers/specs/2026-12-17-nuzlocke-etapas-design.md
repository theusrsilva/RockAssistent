# Nuzlocke por etapas, cartões no estilo do nuzlocketracker e treinadores comuns de todos os jogos

Data: 17/12/2026. Exemplo usado na conversa: Ultra Moon. Vale para **todos os 22 jogos**.

## Intenção

O autor gostou do [nuzlocketracker.org](https://nuzlocketracker.org/) (dados precisos de rotas, chefes e times) e quer
que o Nuzlocke do RockAssistent junte o melhor dos dois:

- **Do site:** a escolha do Pokémon capturado (lista com sprite) e os cartões do time do adversário (nível, habilidade,
  golpes com tipo e poder, status base). A estética agradou.
- **Do nosso:** a party atual e a caixa, com nível, ao lado.
- **Sem a rolagem longa do site:** a run anda **etapa a etapa**. "Estou na Rota 1: capturo ou perco. Depois vem o rival,
  com o level cap." Uma decisão por vez, para ficar simples.
- Poder **voltar** a qualquer etapa pela lista e corrigir o que foi marcado errado.
- O **mapa sai**.
- **Level cap** é sempre o do próximo treinador grande, seguindo a divisão do site (no USUM: provas, kahunas, rival...).
- **Treinadores comuns** de todos os jogos que ainda não têm, fechados por padrão (só abre quem quiser ver).
- Conferir os encontros e os caps com o site.

## Objetivos

1. Tela da run por etapas, com faixa de progresso, setas e uma lista de todas as etapas para pular/voltar.
2. Etapa de área: encontros disponíveis e a decisão (capturei / perdi / sem encontro / pular por agora).
3. Etapa de chefe: time no estilo do site e o level cap em destaque; "Venci!" leva à próxima etapa.
4. Só as lutas que "dão o cap" viram etapas; as opcionais e os treinadores comuns ficam fechados dentro da área.
5. Editar uma etapa passada: mudar a captura (já existe) e **desfazer uma vitória** (novo).
6. Treinadores comuns para XY, ORAS, SM, USUM, LGPE, SwSh, BDSP, Arceus, SV e Z-A.
7. Marca de "dá o cap" nos chefes dos 22 jogos, conferida com o site.

## Fora (não-objetivos)

- Rolagem com a run inteira aberta (é o que incomodou no site).
- Team builder "vs" e análise de cobertura do site.
- Natureza por Pokémon da run (o site tem; não foi pedido).
- Randomizer e ROM hacks.

## Anti-objetivos (falha mesmo que funcione)

- A tela voltar a ser uma página longa para rolar.
- Uma luta opcional (Tapus, Eevee Users, revanches) mudar o level cap.
- Dado de treinador sem fonte entrar como conferido.

## Abordagens consideradas

- **A. Etapa a etapa com faixa de progresso (escolhida pelo autor).** Mostra só a etapa atual; faixa compacta com as
  etapas vizinhas, setas e uma lista completa para voltar. Escolhida porque é uma decisão por vez.
- B. Lista sanfonada com só a etapa atual aberta. Mais perto do site, mas continua rolando. Descartada.

## Como fica (decidido)

### Etapas

O servidor monta a sequência de etapas do jogo (na versão da run):

- Uma etapa **área** por área em `areas/<jogo>.json`, na ordem de `order`.
- Uma etapa **chefe** por luta que dá o cap, colocada logo antes da área em cujo `bosses_before` ela está (a
  convenção atual: o chefe aparece na primeira área depois da luta). Lutas que não estão em nenhum `bosses_before`
  vão para o fim, na ordem de `order`.
- Com inicial escolhido, o chefe usa a variante dele (`ForStarter`), como hoje.

Cada etapa tem um estado: **feita** (área com encontro decidido, ou chefe vencido), **pulada** (área deixada para
depois) ou **pendente**. A **etapa atual** fica guardada na run e só muda quando a pessoa decide algo e avança, ou
quando escolhe outra etapa na lista.

### Tela da run

```
┌ Run "Ultra Moon" ─────────────────────────────── [Campeão] [Derrota] ┐
│ ‹  Rota 1  •  Hau (cap 6)  •  Arredores de Hau'oli  ›   [Todas ▾]     │  ← faixa de progresso
├──────────────────────────────────────────────┬────────────────────────┤
│ ETAPA: Rota 1                                │ Party (com nível)      │
│ Disponíveis: [sprites por método, nível...]  │ Caixa                  │
│ [Escolher o capturado ▾] [Perdi] [Sem enc.]  │ (TeamCard atual)       │
│ ▸ Treinadores da área (4)        (fechado)   │                        │
│ ▸ Lutas opcionais (0)            (fechado)   │                        │
│ Próximo chefe: Hau · cap 6                   │                        │
└──────────────────────────────────────────────┴────────────────────────┘
```

- **Faixa de progresso** (no lugar do mapa): etapa atual no meio, vizinhas dos lados, setas ‹ ›, e "Todas as etapas"
  abre a lista completa com o ícone de estado de cada uma. Escolher uma etapa passada abre ela para corrigir.
- **Etapa de área:** encontros agrupados por método (nível, versão), a escolha do capturado no estilo do site (busca com
  sprite, depois apelido e nível), e as ações perdi / sem encontro / pular por agora. Depois da decisão, a etapa
  seguinte abre sozinha. Embaixo, sempre visível, um resumo do próximo chefe com o cap.
- **Etapa de chefe:** cartões do time no estilo do site (sprite, nível, habilidade, item, Tera, golpes com tipo e
  poder no jogo da run, barrinhas de status base e total). Level cap em destaque, "Venci!" e, se já vencido,
  "Desfazer vitória".
- **Treinadores da área** e **Lutas opcionais:** blocos fechados por padrão dentro da etapa de área, com o mesmo cartão
  de Pokémon (os treinadores comuns sem golpes mostram só sprite e nível).
- **Party e caixa:** o `TeamCard` atual, ao lado (embaixo no celular). Cemitério e estatísticas continuam nas abas.

### Level cap

- Nova propriedade nos chefes: `"optional": true` para a luta que **não** dá o cap. Sem a propriedade = dá o cap.
- Cap = o da próxima luta **não opcional** ainda não vencida (hoje é a próxima de qualquer tipo).
- A marca segue a divisão do nuzlocketracker em cada jogo; onde o site não cobrir o jogo, segue o critério "luta
  obrigatória da história" e vai para `data-decisions.md`.

### Desfazer vitória

- `DELETE /api/nuzlocke/{id}/boss/{bossId}/defeated` grava o evento `boss_undone`; os chefes vencidos passam a ser
  calculados pela soma dos eventos (vitória e desfazer, em ordem).

### Mapa

- Saem da run o `RegionMap`, o `regionMapModel` (e o teste) e os dados de `assets/data/maps/nuzlocke`, se nada mais os
  usar. As setas de área viram as setas da faixa.

### Treinadores comuns (Gen 6+)

- Arquivos novos `assets/data/trainers/<jogo>.json` no formato que já existe (`area`, `class`, `name`, `party`,
  `verified`, `versions`). Fonte: páginas de área do Serebii (desempata), conferidas com outra fonte quando houver.
- Ordem das entregas: USUM, SM, XY, ORAS, SwSh, BDSP, SV, LGPE, Arceus, Z-A. Um commit por jogo.
- `GamesWithTrainers` passa a incluir cada jogo quando o arquivo chega.

### Conferência com o site

- Para cada jogo que o site cobre: comparar as espécies por área e a lista de chefes/caps. Diferenças vão para
  `data-doubts.md`; vale o que tiver mais fontes, o Serebii desempata. Baixar os dados do site depende de liberação
  de acesso de rede (o primeiro download foi barrado e depois liberado só para um comando).

## Restrições

- Offline: tudo vem dos dados embutidos; o site só é lido durante o desenvolvimento, nunca pelo app.
- Texto da interface em `frontend/src/locales/{pt-BR,en}.json`. Golpes e itens em inglês.
- Dados novos: JSON estrito, validador (`GameDataValidator`), `verified: false` sem fonte conferida.
- `scripts/ci.sh` antes de cada commit.

## Deixado para quem implementar

- Onde guardar a etapa atual (coluna nova com migration ou reaproveitar `CurrentAreaId`) e o formato do id da etapa.
- Como a lista "Todas as etapas" aparece no celular (folha de baixo ou página).
- Quais componentes do `AreaCard` e do `BossCard` reaproveitar.
- Se a área sem nenhum encontro no jogo (ex.: cidade) vira etapa ou é pulada sozinha.

## Como ficou (17/12/2026)

- Etapas montadas no servidor (`RunSteps`): áreas sem encontros e sem treinadores não viram etapa; a etapa aberta é o
  último evento `step_changed` ainda válido (sem migration). Decidir a etapa aberta (captura, perda, sem encontro,
  vitória) passa para a seguinte. `PUT /api/nuzlocke/{id}/step` e `DELETE /api/nuzlocke/{id}/boss/{bossId}/defeated`.
- Tela: faixa de etapas (`StepBar`) com setas e a lista "Todas as etapas" (busca e filtro Todas/Faltam/Lutas); etapa de
  luta (`BossStep`) e de área (`AreaCard`, com "Qual Pokémon apareceu?", "Pular por agora" e as partes fechadas: o que
  aparece, encontros perdidos, treinadores e lutas opcionais). Cartões do adversário em `BattleTeam`, com tipos, status
  e golpes pelo `GET /api/dex/battle-info`. O mapa saiu da tela (os `maps/*.json` e o validador ficaram).
- `optional: true` nos chefes que não dão o cap (todos os 22 jogos); encontros conferidos com o site e o PKHeX
  (`supplement`), relatório em `docs/superpowers/sources/nuzlocketracker-conferencia.md`.
- Treinadores comuns novos: xy, oras, sm, usum, lgpe, swsh, bdsp e sv (Serebii, cerca de 2.700). **Arceus e Z-A
  ficaram sem**: não têm treinadores fixos por área (ver `data-doubts.md`).
