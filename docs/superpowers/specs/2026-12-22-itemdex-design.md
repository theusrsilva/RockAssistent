# Itemdex: desenho

**Pedido do autor (22/12/2026):** um menu Itemdex que funcione como o da Pokédex e ajude a ver os itens que tem no jogo e
onde encontrar, com filtro por jogo; os lugares de todos os jogos de uma vez; e ligação com a Pokédex nos dois
sentidos, voltando para onde a pessoa estava. Decisão: D46.

## Telas

- **Lista** (`/itemdex?jogo=&q=&categoria=`): busca pelo nome (ou pelo golpe do TM), jogo e categoria. O jogo é o mesmo que
  a Pokédex lembra (`loadDexGame`/`saveDexGame`). Os itens de evento e os que nunca saíram ficam atrás de uma caixa.
- **Ficha** (`/itemdex/:id?game=`; `:id` é o identificador ou o número do PokeAPI): para que serve (texto do jogo, em inglês,
  com aviso), preço, o que o TM ensina, quem evolui com ele, onde encontrar (área, jeito, nota curta, versão), quem
  segura ou deixa o item, e os outros jogos em que existe.
- **Ida e volta:** item citado na Pokédex (evolução, segurado, TM) abre a ficha no mesmo jogo. O botão "Voltar" usa o
  histórico; aberta direto, vai para a lista. `/pokedex/item/:id` redireciona com `replace`, guardando a consulta e o estado.

## Dados

| O quê | De onde |
| --- | --- |
| Itens de cada jogo e quais nunca saíram | PKHeX executado (`scripts/dump-items.cs`, `ItemStorage`) |
| Nome de hoje, categoria, descrição, preço de referência | PokeAPI (`dex.sqlite`, tabela `item_flavor`) |
| Lugares e preços das Gens 1 a 3 | decompilações da pret |
| Lugares da Gen 4 em diante | Itemdex e tabelas de TM da Serebii |
| Segunda fonte dos TMs | os nossos guias (`tms.md`) |
| Quem segura | PKHeX, na hora |
| Quem evolui | `EvolutionRules` (D44), o mesmo da Pokédex |

`scripts/fetch-item-pages.py` baixa (uma requisição por vez, com pausa, respeitando o robots.txt; para se o site recusar) e
`scripts/build-items.py` monta `assets/data/items/<jogo>.json` sem rede. Só entram fatos: área, jeito de pegar (lista
fechada), condição (lista fechada), preço, quantidade e nome curto do ponto. Nenhuma frase das páginas é guardada.

## Cobertura (medida pelo `build-items.py`)

"Com lugar" conta só o arquivo; quem segura o item, lido do PKHeX na hora, soma por cima. Item sem lugar mostra um aviso.

| Jogo | Itens | Obteníveis | Com lugar | Duas fontes ou decompilação |
| --- | --- | --- | --- | --- |
| rb | 124 | 124 | 124 (100%) | 124 |
| y | 124 | 124 | 124 (100%) | 124 |
| gs | 217 | 214 | 193 (90%) | 191 |
| c | 221 | 218 | 197 (90%) | 195 |
| rs | 281 | 274 | 253 (92%) | 244 |
| e | 284 | 278 | 255 (92%) | 249 |
| frlg | 284 | 275 | 204 (74%) | 200 |
| dp | 440 | 423 | 336 (79%) | 45 |
| pt | 444 | 428 | 356 (83%) | 61 |
| hgss | 451 | 438 | 398 (91%) | 56 |
| bw | 490 | 464 | 390 (84%) | 78 |
| b2w2 | 496 | 471 | 436 (93%) | 72 |
| xy | 540 | 488 | 406 (83%) | 95 |
| oras | 574 | 529 | 495 (94%) | 86 |
| sm | 606 | 514 | 479 (93%) | 100 |
| usum | 638 | 565 | 545 (96%) | 98 |
| lgpe | 279 | 278 | 265 (95%) | 52 |
| swsh | 657 | 630 | 599 (95%) | 98 |
| bdsp | 472 | 445 | 426 (96%) | 72 |
| pla | 281 | 275 | 268 (97%) | 0 |
| sv | 1096 | 1075 | 977 (91%) | 30 |
| za | 524 | 520 | 513 (99%) | 7 |

O resto são itens que o jogo guarda mas não entrega (vêm por troca ou transferência), sem lugar nas nossas fontes, ou de aparência
no SV. Nada foi preenchido por suposição.
