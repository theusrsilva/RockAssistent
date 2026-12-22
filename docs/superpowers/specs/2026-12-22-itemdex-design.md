# Itemdex: desenho

**Pedido do autor (22/12/2026):** um menu Itemdex que funcione como o da Pokédex e ajude a ver os itens que tem no jogo e
onde encontrar, com filtro por jogo; os lugares de todos os jogos de uma vez; e ligação com a Pokédex nos dois
sentidos, voltando para onde a pessoa estava. Decisão: D46.

## Telas

- **Lista** (`/itemdex?jogo=&q=&categoria=`): busca pelo nome (ou pelo golpe do TM), jogo e categoria. O jogo é o mesmo que
  a Pokédex lembra (`loadDexGame`/`saveDexGame`). Os itens de evento e os que não dá para conseguir ficam atrás de uma caixa.
- **Ficha** (`/itemdex/:id?game=`; `:id` é o identificador ou o número do PokeAPI): para que serve (texto do jogo, em inglês,
  com aviso), preço, o que o TM ensina, quem evolui com ele, onde encontrar (área, jeito, nota curta, versão), quem
  segura ou deixa o item, e os outros jogos em que existe.
- **Ida e volta:** item citado na Pokédex (evolução, segurado, TM) abre a ficha no mesmo jogo. O botão "Voltar" usa o
  histórico; aberta direto, vai para a lista. `/pokedex/item/:id` redireciona com `replace`, guardando a consulta e o estado.

## Dados

| O quê | De onde |
| --- | --- |
| Itens de cada jogo e quais não dá para conseguir | PKHeX executado (`scripts/dump-items.cs`, `ItemStorage`) e a tabela "Attainable In" da Serebii |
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
| gs | 217 | 215 | 193 (90%) | 191 |
| c | 221 | 219 | 197 (90%) | 195 |
| rs | 281 | 278 | 253 (91%) | 244 |
| e | 284 | 281 | 255 (91%) | 249 |
| frlg | 284 | 280 | 204 (73%) | 200 |
| dp | 440 | 425 | 336 (79%) | 45 |
| pt | 444 | 429 | 356 (83%) | 61 |
| hgss | 451 | 436 | 398 (91%) | 56 |
| bw | 490 | 468 | 390 (83%) | 78 |
| b2w2 | 496 | 479 | 436 (91%) | 72 |
| xy | 540 | 504 | 406 (81%) | 95 |
| oras | 574 | 536 | 495 (92%) | 86 |
| sm | 606 | 548 | 479 (87%) | 100 |
| usum | 638 | 580 | 545 (94%) | 98 |
| lgpe | 279 | 278 | 265 (95%) | 52 |
| swsh | 657 | 638 | 599 (94%) | 98 |
| bdsp | 472 | 437 | 426 (97%) | 72 |
| pla | 281 | 274 | 268 (98%) | 0 |
| sv | 1096 | 1075 | 977 (91%) | 30 |
| za | 524 | 520 | 513 (99%) | 7 |

O resto são itens que o jogo guarda mas não entrega (vêm por troca ou transferência), sem lugar nas nossas fontes, ou de aparência
no SV. Nada foi preenchido por suposição.
