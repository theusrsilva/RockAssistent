# Evolução no jogo escolhido (Entrega 33, D44)

**Problema.** A evolução misturava as regras de todos os jogos, em frases difíceis de ler.

**O que a pessoa vê**

- Na ficha: só as evoluções do jogo escolhido, em frases curtas ("Suba 1 nível com amizade alta, de dia."), com "ou"
  entre alternativas e os números num "i".
- Se o Pokémon existe no jogo mas não dá para evoluir nele, o cartão diz o motivo.
- "Ver evoluções de outros jogos (N)" abre a lista do que não dá neste jogo, com o nome de cada jogo e a regra dele.
- O nome do item abre a ficha do item; ao voltar, a ficha do Pokémon está como estava.
- No Nuzlocke, os botões de evoluir usam as mesmas regras e frases.

**API** (`GET /api/dex/species/{id}`, `evolutionChain[]`): `status` (`here`, `blocked`, `elsewhere`), `ways[]`
(`EvolutionWay`), `reason`, `others[]` (`games`, `ways`) e `formId`. No learnset do Nuzlocke, `evolutions[].ways[]`.
O campo `conditions` (frases em inglês) saiu dos dois.

**De onde vem cada dado:** PKHeX (quem, forma, método), PokeAPI (lugares, contagens, Gen 2) e
`assets/data/evolution-rules.json` (o resto). Conferências: Serebii (amizade, BDSP, Arceus, DP/HGSS) e o código do
pret/pokefirered (FRLG sem evolução por hora e National Dex). Dúvidas em `data-doubts.md`.

**Testes:** `EvolutionRulesTests` (casos difíceis e todas as espécies em todos os jogos), `NuzlockeStoreTests`,
`lib/evolution.test.ts` (frases nos dois idiomas, visão da ficha).
