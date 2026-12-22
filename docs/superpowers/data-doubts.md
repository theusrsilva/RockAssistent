# Dúvidas dos dados dos jogos

Lista consolidada (Entrega 20, RockAssistent) do que ficou incerto nos dados embutidos (`assets/data/`) e nos guias
(`content/*/guides/`). Em 07/11/2026 as dúvidas de fato foram decididas pela maioria das fontes, com peso maior para o
Serebii (regra do autor); cada decisão está em [data-decisions.md](data-decisions.md) para o autor conferir. Aqui ficam
só o que nenhuma fonte cobre e as convenções nossas.

## Sem fonte (continuam em aberto)

| jogo | item | dúvida | fontes tentadas |
| --- | --- | --- | --- |
| usum | `bosses/usum.json` hau-4 (variante Popplio) | Nível do Eevee: Serebii e um guia dizem 16; Pokewiki e Gamer Guides dizem 14. Ficou 16 (Serebii vence empate), `verified: false`. | serebii, pokewiki, gamerguides |
| za | bosses (Floette Hyperrogue) | Nível da luta final contra a Floette Hyperrogue: nenhuma fonte dá (a Serebii só dá 25.000 de HP). Fica fora de bosses/za.json, e o teste do Z-A segue sem campeão. | serebii operationprotectlumiose; gmtreks missão 38; deltiasgaming; sportskeeda; game8 (busca) |
| pla | encounters/pla.json (Celestica Ruins) | Nível do Bronzor e do Bronzong na sub-área (ficou a faixa da área, 21–63). | serebii celesticaruins e celesticatrail (não listam os dois); pokemondb (nível "—") |
| sv | encounters/sv.json (Gimmighoul forma de baú) | Nível do baú em South Province Area Two (10) e Three (10), East Province Area Three (25), South Province Area Six (40), Glaseado Mountain (35) e North Province Area One (50): a Serebii dá 25 baús com nível (5 a 50), mas os marcadores cobrem Paldea inteira e não dizem a área. Também não entraram, sem nível por área, os fixos e Tera que a Serebii lista e o JSON não tem: Dragonite (Casseroya Lake, North Province Area Two), Spiritomb (Casseroya, Dalizapa Passage, North Province Area One, Socarrat Trail), Tsareena (Casseroya) e Eelektross (North Province Area One). | serebii pokearth/paldea e spawntable 6124–6430; pokemondb |
| vgc | vgc/regulation.json (roster) | Não é dúvida de fato: o roster completo do M-C está em texto na Serebii (280 entradas com as formas, sem Megas), mas o `VgcRegulation` não tem campo para ele. Guardar o roster precisa de mudança de código; o JSON guarda só as adições do M-C. | serebii.net/pokemonchampions/recruit/regularrosterm-c.shtml; victoryroad (só imagens) |

## Encontros do Serebii que divergem do PKHeX (D39, 12/11/2026)

Os arquivos de encontros do ORAS, BW, B2W2, XY, SM e USUM vêm das páginas de área do Serebii e foram conferidos por
script com as tabelas do PKHeX. As linhas abaixo ficaram com o valor do Serebii e `"verified": false`.

| jogo | item | dúvida |
| --- | --- | --- |
| oras | surf (13 linhas) | Wingull nível 25 em 11 rotas (PKHeX: 20) e Surskit nível 15 nas rotas 102 e 117 (PKHeX: 20). |
| oras | pacifidlog-town, shoal-cave, route-134 | Pelipper nível 20 (PKHeX: 25–35); Vara Velha da Shoal Cave com os níveis de Tentacool e Magikarp aparentemente trocados; Tentacruel nível 30 na Rota 134 (PKHeX: Wingull 20). |
| oras | soaring (7 linhas) | Bandos no céu: o PKHeX não tem tabela para conferir. |
| oras | dewford-town, sealed-chamber, route-120 | O Serebii não lista os selvagens de Dewford (Tentacool, Magikarp, Wingull, Pelipper, Wailmer), a pesca da Sealed Chamber nem o Goldeen da Rota 120, que o PKHeX tem. Ficaram de fora. |
| oras | rock_smash (4 linhas) | Geodude (route-111, rusturf-tunnel) e Graveler (lilycove-city, seafloor-cavern) vêm do PKHeX; o Serebii não lista. Sem chance. |
| xy | route-7 (Flabébé) | Serebii: grama nível 7–8; PKHeX e PokeAPI: 12–14. Ficou o Serebii. |
| xy | pesca, surf e Rock Smash (cerca de 30 linhas) | Níveis diferentes do PKHeX em Frost Cavern, Couriway Town, Rota 19, Pokémon Village, Rota 21, Victory Road, Rota 8 e Ambrette. |
| xy | hordas | Um nível de diferença ou versão trocada nas Rotas 7, 10, 18, 19 e na Victory Road; o Drapion da horda da Rota 19 não existe no PKHeX. |
| xy | lixeiras (lost-hotel, pokemon-village) | O Serebii não dá nível; ficaram os do PokeAPI. Rotom (terça) e Banette (quinta) entraram sem a condição do dia. |
| xy | níveis sem fonte no Serebii | Moitas das Rotas 6 e 18, árvores de frutas, emboscadas de teto e céu e a horda de Floatzel da Victory Road: níveis do PKHeX. |
| bw | chances que somam mais de 100 | Super Vara do Abundant Shrine e da Rota 11 (Goldeen 70 + Basculin 40; pelo PKHeX o Basculin é 30) e pesca borbulhando do Giant Chasm (soma 105). Ficou o que a página mostra. |
| bw | lostlorn-forest, black-city | Seaking na pesca borbulhando não existe no PKHeX; o Lotad da White Forest está no surf no Serebii e na grama no PKHeX. |
| b2w2 | Swarms (23 linhas) | Serebii: nível 15–55; PKHeX: 40–55. |
| b2w2 | chances | Celestial Tower 4F soma 90; Frillish no surf da Rota 21 do Black 2 mostra 70% (White 2 e PKHeX: 65%). |
| b2w2 | abundant-shrine, route-19 | Azumarill na grama que balança não existe no PKHeX; na água borbulhando da Rota 19 do Black 2 gravamos o Basculin de listra azul (dado do jogo), a página mostra o vermelho. |
| b2w2 | Hidden Grottos de Funfest Mission | Chansey, Vaporeon, Jolteon, Flareon, Espeon, Umbreon, Leafeon, Glaceon, Togetic, Shelgon, Glameow e Stunky não estão nas páginas de área: ficaram sem "Onde achar". |
| sm, usum | island_scan (28 linhas por jogo) | O PKHeX não tem o Island Scan nas tabelas de área. |
| sm, usum | berry-fields, mount-lanakila | O Serebii não tem a tabela de Berry Fields (Crabrawler; continua o PokeAPI) nem o Vanillite de SOS do Mount Lanakila no USUM. |
| usum | haina-desert, route-16 | SOS de clima nível 28–31 e surf/SOS da Rota 16 (Tentacruel, Finneon, Lumineon) não cruzam com o PKHeX. |
| sm, usum | emboscadas | `grass`, `bush`, `sand` e `ground` são leitura nossa de "Rustling Spots" e "Shaking Plants Spots". |

## Conferência com o nuzlocketracker.org (D42, 17/12/2026)

Lista completa em [sources/nuzlocketracker-conferencia.md](sources/nuzlocketracker-conferencia.md). Ficaram os nossos
valores (Serebii, Pokéwiki, decomp) onde o site diverge; as espécies que o site lista e o PKHeX confirma entraram nos
encontros (`supplement` quando a área continua vindo do PokeAPI).

| jogo | item | dúvida |
| --- | --- | --- |
| gs | Eusine (Cianwood) | O site põe a luta no Gold/Silver (máx. 27); nós só temos no Crystal (máx. 25). |
| e | Grunts do Magma no Mt. Chimney | O site marca como luta grande opcional; não temos. |
| b2w2 | Driftveil Tournament (Hugh e Cheren, nível 25) | O site tem as duas rodadas do PWT da história; não temos. |
| oras | Aarune (Fortree) | O site tem (Flygon 23); não temos. |
| usum | Ryuki (Malie, nível 29) | O site tem a luta do Kantonian Gym; nós só temos o Ryuki da Title Defense. |
| usum | Capitães no pós-Necrozma | O site põe Nanu (máx. 52) no Ultra Sun e Mallow/Sophocles em versões diferentes das nossas (`mallow-2` e `sophocles-2` só no Ultra Sun, `nanu-2` só no Ultra Moon, máx. 53). |
| rs, hgss, b2w2, sm, swsh, sv | nível máximo (±1 ou 2) | Wally Mauville 16 (site 17), Drake 55 (54), Silver Underground 32 (34), Petrel 32 (33), Colress 23 (25), Olivia 27 (26), Avery 63 (62), Poppy 59 (58). |
| todos | espécies do site sem confirmação | O site lista espécies que o PKHeX não tem na área (rádio do HGSS, Wild Area por bioma, pesca de áreas vizinhas). Não entraram. |

## Sprites dos treinadores (D43, 17/12/2026)

Escolhas por aproximação, sem fonte que diga o sprite certo. Lista completa dos sprites em
`assets/data/trainer-sprites.json`.

| jogo | item | dúvida |
| --- | --- | --- |
| todos | treinadores comuns de classe mista | Sem o gênero do treinador nas fontes; vale o sprite padrão da classe (em geral o masculino). |
| xy | Battle Château (Baron, Duke, Marquis...) | Sem sprite por título: Gentleman ou Lady. Gym Trainer, Gym Challenger, Coach Trainer, Rotation Girl e Eevee Users usam Ace Trainer. |
| frlg | Admins do Rocket Warehouse | Sprite de Grunt (homem na 1ª luta, mulher na 2ª): o Showdown não tem o Admin do FRLG e a ordem dos gêneros não foi conferida. |
| xy | Admins da Team Flare (Power Plant, Poké Ball Factory) | Sprite de Grunt da Flare. |
| bw | Striaton Trio | Um sprite só (Cilan) para a luta que depende do inicial. |
| usum | Tristan, Kagetora, Eevee Users, Aristo | Ace Trainer ou Veteran do Showdown; Tristan ficou sem. |
| todos | 33 lutas e 14 treinadores sem sprite | Morimoto e a Game Freak, Honey, Tristan, personagens do Z-A, Winstrates, Harrington: sem sprite no site e no Showdown. |
| swsh | Marnie e Bede da Champion Cup | O arquivo do site (`swsh-marnie-2`, `swsh-bede-2`) dá 404; ficaram os do Showdown. |

## Evolução por jogo (D44, 22/12/2026)

| jogo | item | dúvida |
| --- | --- | --- |
| bdsp | Glaceon | O Serebii lista a Ice Stone além da Ice Rock (Route 217); o PKHeX não aceita a Ice Stone no BDSP e outras páginas também não. Ficou só a Ice Rock. |
| hgss | Milotic | O Serebii diz "Evolve Feebas" sem explicar; páginas de fãs dizem que a massagem da Daisy Oak sobe a Beleza. Ficou a evolução por Beleza. |
| bdsp | amizade | O Serebii e o Bulbapedia dão 160 desde a Gen 8; alguns guias do BDSP repetem 220. Ficou 160. |
| za | Runerigus, Overqwil, Annihilape e Gholdengo | Regras só do PKHeX; o que é preciso fazer depois (subir 1 nível, passar por um lugar) não foi conferido. |
| pla | Leafeon e Glaceon | Lugares da Moss Rock (Obsidian Fieldlands) e da Ice Rock (Alabaster Icelands) por páginas da web, sem a página do Serebii. |

## Convenções (não são dúvidas de fato)

Escolhas nossas de estrutura e método. Não se pesquisam; o autor pode querer mudar.

### Por jogo

| jogo | item | convenção | fontes |
| --- | --- | --- | --- |
| rs | trainers/rs.json (versões) | Os grunts da Magma (Ruby) e da Aqua (Sapphire) e o Collector Hector (times diferentes) vêm de `constants/version.inc`; levam `versions`. Para isso `TrainerBattle` ganhou `versions` (como os chefes). | pokeruby |
| e | bosses (Frontier Brains) | O nível ficou 50 (categoria Lv. 50); no Open Level o jogo usa o nível do seu Pokémon mais forte (mínimo 60). O Noland (Battle Factory) não entrou: usa Pokémon alugados, sem time fixo na decompilação. | pret/pokeemerald src/frontier_util.c; times dos 6 Brains conferidos em altissimo1.github.io (RSE); Open Level = maior nível do time, mínimo 60 (FRONTIER_MIN_LEVEL_OPEN). Fica a escolha do autor (nível 50 ou 60) |
| frlg | areas (Sevii) | Acrescentados Cape Brink, Water Path, Ruin Valley, Green Path, Outcast Island, Pattern Bush, Altering Cave, Canyon Entrance, Five Isle Meadow, Memorial Pillar, Water Labyrinth, Resort Gorgeous, Lost Cave e as 7 câmaras de Tanoby (locais do PokeAPI com encontros que as notas não citavam). A ordem das ilhas foi decidida (data-decisions.md); a ordem dentro de cada ilha é nossa. | pokeapi.co |
| dp | trainers/dp.json | Os eventos do DP na decomp (`zone_event_release` + `map_header.c`, script 3000+id) não batem com os times (ex.: Clarice Lv. 54 e Deandre Lv. 56 na Eterna Forest, Psychics Lv. 15 na Victory Road). Por isso o lugar vem do Platinum, pelo mesmo índice e nome (os índices do DP e do Pt batem: 840 de 850 nomes iguais; eventos e `scripts.s`, que trazem também as lutas de script). `verified: true` só quando os eventos do DP dão a mesma área (196 de 433). Os 6 sem lugar no Pt ficam na área dos eventos do DP, com `verified: false`. Classe pelo nome do Pt. Objetos `TRAINER_DUMMY_*` (um Rattata Lv. 5, "Mickey"/"Angelica") ficaram fora. Conferido: nenhum treinador fica mais de 14 níveis acima da mediana da área, salvo Veteran Grant e Hiker Alexander (acesso tardio, o Pt também os põe ali). | pokediamond / pokeplatinum; sem fonte nova (é convenção de método, não um fato a conferir) |
| hgss | trainers/hgss.json | Lutas de script de todos os `scr_seq_<n>_<mapa>.s` do mapa (Fuchsia Gym, ginásio do Blaine nas Seafoam Islands, Route 24, 25 e 34...). Goldenrod Tunnel (MAPSEC Goldenrod City) → goldenrod-underground. (O Bug Catcher Wayne saiu: ver data-decisions.md.) | pokeheartgold; serebii pokearth ilexforest (sem lista de treinadores); strategywiki HGSS Ilex Forest; Bulbapedia por busca (só o Wayne do Crystal) |
| b2w2 | bosses (Modo Desafio e Modo Fácil) | O time do Modo Desafio dos líderes, da Elite 4 e da Iris está nas notas (espécies da decompilação, níveis da Serebii). Nos outros treinadores o jogo só sobe os níveis (de 1 a 5); no Modo Fácil, baixa. Esses níveis não foram listados. | fuddlesworth/pokebw2 res/trainers/data; serebii.net/black2white2/easychallengemode.shtml |
| b2w2 | bosses (fora) | PWT, Black Tower/White Treehollow (Benga e Boss Trainers), Charles (motoqueiro) e Grunts não entraram. A decompilação usada (fuddlesworth/pokebw2) é um projeto novo e não da pret. | fuddlesworth/pokebw2; notas da Pokémon Mythology |
| oras | areas | Rotas juntas das notas (105–108, 129–131, 132–134) separadas; Route 115 e os 11 lugares de Mirage (Mirage Spots, Crescent Isle, Fabled Cave...) acrescentados, todos no nó `mirage-spots`. Team Hideout segue sem location (como o RS na Task 12). | pokeapi.co |
| lgpe | bosses/lgpe.json (Megas, archer-2) | As Megas não têm marcação (o esquema não tem campo): ficam na nota. A parceira do Archer (Grunt, Muk/Raticate 34) fica na nota, como o faba-1-multi do sm. | serebii lgpe teamrocket |
| swsh | bosses (Champion Cup) | O Sword/Shield não tem Elite 4: a final da Champion Cup (Nessa, Bea/Allister, Raihan) é `other` com title "Champion Cup"; as semifinais (Marnie, Hop) e o Bede são `rival`. | serebii.net/swordshield/championcup.shtml |
| swsh | areas | `wild-area` virou as 17 sub-áreas do PokeAPI + Meetup Spot; sub-áreas do Isle of Armor e da Crown Tundra acrescentadas (ordem dentro de cada DLC aproximada). Tower of Darkness / Tower of Waters numa área só, apontando para `tower-of-darkness`. | pokeapi.co |
| swsh | bosses/swsh.json (fora) | eternatus-max, dmax-vespiquen/greedent (Max Raids), leon-tower (Battle Tower), star-tournament (parceiros sorteados), calyrex/steed (captura) e yell-motostoke (Grunts comuns lv 9) ficam fora; as variantes do inicial de leon e hop-* ficam nas notas. | serebii.net/swordshield |
| bdsp | areas/bdsp | Grand Underground e Ramanas Park sem location no PokeAPI nem nó no mapa; o PokeAPI não tem encontros do BDSP (ids só pelo nome do local). | pokeapi.co |
| usum | bosses (Red/Blue na Battle Tree) | Red e Blue estão na seção Battle Tree do guia, e o `bosses_before` deles também em `battle-tree`; pela convenção iriam na área anterior. Ajustar se o autor quiser. | areas/usum.json |
| pla | bosses (estrutura) | Sem ginásios: Nobres são `other` (title "Noble"), guardiões `other` (title "Warden"), Miss Fortune Sisters `evil`. O "campeão" é o Palkia Origem (lado do Adaman; Dialga Origem do lado da Irida), como nas notas; nível só no detonado. | notas; serebii.net/legendsarceus/noblepokemon.shtml |
| pla | areas | Jubilife Village foi para o primeiro lugar (as notas começam na Prelude Beach); Tidal Passage e Turnback Cave (esta no fim, pós-jogo) acrescentadas. Regiões e acampamentos não têm location no PokeAPI. | pokeapi.co |
| pla | encounters/pla.json | Chance pela maior porcentagem do Serebii. Clima só quando a espécie aparece em parte dos climas daquele horário (`conditions` = horário,clima). (Psyduck do Mass Outbreak decidido: ver data-decisions.md.) | serebii.net/pokearth/hisui |
| pla | encounters/pla.json (Celestica Ruins) | Alphas da seção "Alpha Spawn" da Serebii viram `fixed` com nível único (ex.: Luxray 55, Glalie 62, Abomasnow 68). | serebii.net |
| sv | bosses (ordem e rotas) | `order` segue o nível recomendado do detonado, intercalando as três rotas. Starmobile entra no time do chefe da Team Star (Revavroom com a forma da equipe). Titans ficam com um Pokémon (as duas fases são o mesmo). Os golpes do Teal Mask são os do pós-jogo (o DLC antes do fim da história usa times mais fracos, na nota). | serebii.net/scarletviolet; pokewiki.de |
| sv | encounters/sv.json (regra de nível) | Regra para o Nuzlocke: uma linha por bioma do pokemondb (`conditions` com o bioma: grass, flower_patch, lake...), com a faixa daquele bioma; teto da área = maior nível dos Tera selvagens fixos da área (serebii.net/scarletviolet/wildteratypepokemon.shtml; no Kitakami vale o 1º nível, o de antes do fim da história) ou, sem Tera, o maior nível dos treinadores da página da área no Serebii; sem treinadores, o maior nível dos Pokémon fixos da página (1º nível no Kitakami; ex.: Oni's Maw 19); a Inleth Grotto, sem nada disso, usa o teto da South Province (Area One), por onde se entra (12); `max_level` <= teto + 5 (e `min_level` <= `max_level`). Linhas sem o pokemondb (só Serebii ou só notas, sem chance) ficam com min = max = teto e `verified: false`. Linhas do pokemondb sem a espécie na área no Serebii ou nas notas foram tiradas (1775). Tera Raid não entrou (as notas não dizem quais espécies só aparecem em raid). | pokemondb.net; serebii.net |
| sv | encounters/sv.json (Kitakami e Terarium) | As linhas confirmadas pela Serebii estão `verified: true`, mas o nível continua sendo o teto da área (regra de nível acima), não o nível real. | serebii.net |
| za | areas | As notas não têm tabela de áreas: a lista (distritos, Wild Zones, esgotos, prédios) e a ordem por missão foram montadas aqui. Distritos, avenidas e bulevares apontam para `lumiose-city`, a estação para `lumiose-station`; as Wild Zones não têm location. A posição de cada Wild Zone no mapa segue o distrito citado nas notas. | serebii.net/pokearth/lumiosecity |
| za | encounters/za.json (cidade) | Os raros da cidade estão agregados por distrito: a Serebii lista os setores, mas as páginas de distrito juntam tudo, e a lista "raros por setor" das notas também foi somada no distrito. Só os Alphas garantidos têm `alpha: true`; dia/noite vem das notas. Hyperspace (DLC) e Diancie (Mystery Gift) ficaram de fora. | serebii.net/pokearth/lumiosecity |
| za | encounters/za.json (Flabébé/Floette/Florges) | Formas pelas cores da Serebii (sufixos r/y/o/b/w = 0–4); as notas só citam algumas cores por zona. Florges da WZ16 nas formas 0/3/4 e Pumpkaboo da WZ15 nos 4 tamanhos (0 Average e 1 Small de dia, 2 Large e 3 Super à noite) pelas notas. | za-pokemythology-notes.md |
| za | bosses (estrutura) | As partidas de promoção são `gym` (title "Promotion Match", badge = rank alcançado; o Vinnie leva do V direto ao F, então são 10). Partidas de recompensa 2–20 do Infinite Z-A Royale entram como `other`. Zygarde (uma luta, lv 84) fica fora como captura. | serebii.net/legendsz-a/mainmissions |
| vgc | vgc/teams.json | Times nossos com os Pokémon e os sets mais usados no M-C (Pikalytics, sem data na página). Os pastes usam EVs (252 ≈ 32 SP) e espécies/itens que o PKHeX conhece; ficaram de fora Mega Raichu, Mega Garchomp Z, Floette Eternal e Mega Golisopod (fortes no M-C) para os 6 existirem no SV, que é onde a análise e a importação rodam (o GameDataTests confere). Poder e PP de alguns golpes mudam no Champions (ex.: Wish e Strength Sap com 8 PP); a análise usa os valores do SV. | pikalytics.com/pokedex/championstournaments |

### Vários jogos

| jogos | item | convenção | fontes |
| --- | --- | --- | --- |
| gs, c | bosses (ordem de Kanto) | A ordem dos 8 ginásios de Kanto no pós-jogo é livre; usamos Vermilion, Saffron, Celadon, Fuchsia, Cerulean, Pewter, Seafoam, Viridian. Os times estão confirmados (decompilação). | pret/pokecrystal, pret/pokegold |
| rb, y, gs, c, rs, e, frlg, dp, pt, hgss, bw, b2w2 | bosses (golpes) | Times "golpes padrão do nível" (rivais do começo, Kimono Girls etc.) ficaram com `moves: []` (o jogo tira os golpes do learnset no nível). Falta derivar os golpes do learnset de cada geração. | decompilações (pret, pokebw2) |
| dp, pt, hgss | bosses (Battle Tower/Frontier) | Tower Tycoon Palmer e os Frontier Brains (Pt/HGSS) não entraram: os times ficam nos dados da Frontier (vários conjuntos por série, Thorton e Argenta aleatórios). | pret/pokeplatinum res/trainers/frontier |
| xy, oras, sm, usum, lgpe, swsh, bdsp, pla, sv, za | bosses (fontes) | Não há decompilação dos jogos de 3DS e Switch. Cada luta veio da Serebii (golpes, itens, habilidades, Tera) ou da Pokéwiki alemã (`Team/Zeile`, com número da Dex); `verified: true` quando duas das três fontes (Serebii, Pokéwiki, notas da Pokémon Mythology) batem em espécie e nível. Golpes e habilidades em alemão foram traduzidos pela tabela do PokeAPI. | serebii.net; pokewiki.de (action=raw); notas da Pokémon Mythology |
| xy, oras, sm, usum, lgpe, swsh, bdsp, pla, sv, za | bosses (Mega, Gigantamax, Tera) | Mega Evolução e Gigantamax ficam na forma base (`form` 0) com a pedra no `item` e uma nota ("X megaevolui", "X usa Gigantamax"). `tera_type` só no Pokémon que terastaliza; na BB League do SV todos têm Tera Type (nota). | serebii.net; pokewiki.de |
| xy, oras, sm, usum, swsh, bdsp, pla, sv, za | bosses (fora) | Capturas e encontros fixos (lendários, Snorlax, Zygarde, Tapus, Ultra Beasts da captura), Battle Maison/Tree/Tower/Chateau, Champion Cup de revanche e Galarian Star Tournament (adversários sorteados), Max Raids, Tera Raids de Area Zero, Titanic do Teal Mask, Master Trainers, Perrin, Cyrano e o DLC Mega Dimension do Z-A não entraram. Exceção pedida na revisão: no usum entraram necrozma-capture (65) e os quatro Tapus (60). | notas da Pokémon Mythology; serebii.net |
| sm, usum | bosses (trials) | Cada trial é uma entrada `gym` com o capitão no `name`, title "Captain" e o Totem (com os aliados) no time; o "badge" é o cristal Z. O trial do Kommo-o não tem capitão (name "Totem Kommo-o"). No Sun/Moon a Mina só tem trial no pós-jogo (other); no Ultra Sun/Moon são 8 trials (com a Mina e o Kommo-o). Defesas do título são `other` (title "Title Defense"). | serebii.net/sunmoon/islandtrials.shtml; serebii.net/ultrasunultramoon/islandtrials.shtml |
| sm, usum | bosses (Hau no Aether Paradise) | O Hau (A-Raichu 38, Vaporeon 38, Decidueye 39 no SM; 42/41/43 no USUM) luta do seu lado nas duplas contra os funcionários da Aether, não contra você, por isso não entrou. A dupla Faba + funcionário entrou (faba-1-multi). | serebii.net/sunmoon/hau.shtml, aetherfoundation.shtml |
| todos | areas/*.json bosses_before | Convenção: cada chefe aparece uma vez, na primeira área da lista alcançada depois da luta (a união das áreas visitadas = chefes já vencidos), com um ponteiro que só anda para a frente na ordem da história (chefe lutado numa área que já ficou para trás vai para a área seguinte à do chefe anterior). Ordem da lista = ordem de liberação das notas, não a de visita. Nos jogos abertos (SV, Z-A, PLA) muitos chefes caem juntos na mesma área e as recompensas do pós-jogo do Z-A ficam na última área; chefes opcionais, revanches e lutas sem local ficaram sem área (ex.: rogue-absol e os chefes da missão 37 do Z-A). | docs/superpowers/sources/*-pokemythology-notes.md |
| gs, c, hgss | maps/johto.json | O mapa da região do jogo é o de Johto (o validador usa `game.Region`), então a metade de Kanto desses jogos está no próprio `johto.json`, à direita. O `kanto.json` fica para rb/y/frlg/lgpe. | GameDataValidator.cs |
| gs, c, hgss | areas (Kanto) | As notas juntavam rotas (Routes 12–15, 24–25, Cycling Road 16–18) ou não citavam algumas (1, 3, 4, 5, 6, 8, 9, 10, 19, 43): foram separadas/acrescentadas para casar com os locais do PokeAPI que têm encontros. | pokeapi.co |
| todos | maps/*.json | Coordenadas esquemáticas de 0 a 1 (o validador usa 0..1; o brief dizia 0–100), só vizinhança e direção aproximada. | GameDataValidator.cs |
| sm, usum | areas | `player-house` saiu (a primeira área é Iki Town). Áreas juntas das notas foram separadas para casar com o PokeAPI: Routes 16/17, Lake of the Sunne/Moone, Altar of the Sunne/Moone (sm), Routes 14/15 (usum). Acrescentadas: Route 5, Kala'e Bay, Hano Beach e Berry Fields (sm), Route 13 e Rainbow Rocket Castle (usum). `route-11-hokulani-road` virou `route-11`. | pokeapi.co |
| bw, b2w2 | areas | Guidance Chamber (dentro da Mistralton Cave) e Trial Chamber (Victory Road, bw) acrescentadas; as três câmaras das Underground Ruins (b2w2) também. Badge Check Gates, Castelia Park, PWT e Battle Institute sem location. | pokeapi.co |
| todos | maps (unova, kalos, alola, galar, hisui, paldea, lumiose) | Cidades fixadas à mão; os outros nós são posicionados pelos vizinhos (média + repulsão), então a direção é aproximada. Algumas ligações são suposições (ex.: Kala'e Bay pela Route 3, Reverse World pelo Altar of the Moone, Chamber of Emptiness pela Pokémon Village). | bulbapedia.bulbagarden.net |
| todos | maps (galar, unova, hisui) | Crown Tundra no sul/sudoeste, abaixo de Postwick; Pokémon League de Unova é o nó mais ao norte (Opelucid → Route 10 → Victory Road → League); Jubilife Village a oeste do Obsidian Fieldlands. | bulbapedia.bulbagarden.net |
| todos | trainers/*.json (golpes) | Treinador sem golpes na fonte (`NoItemDefaultMoves`, `TRAINERTYPE_NORMAL`, golpes vazios no DS) ficou com `moves: []` = golpes padrão do nível. Não derivamos do learnset (mesmo critério das Tasks 9–11). | decompilações pret / pokebw2 |
| todos | trainers/*.json (o que ficou fora) | Revanches (Match Call, VS Seeker, Pokégear, `loadtrainer` de telefone), instalações de batalha (Frontier, Trainer Hill/Tower, Battle Tower, Big Stadium/Small Court do BW e do B2W2 com o Waiter Clint, PWT, Black Tower/White Treehollow) e o Modo Desafio do B2W2. As Kimono Girls do HGSS já estão em bosses/. Há treinadores bem acima da mediana da área que são de verdade (acesso tardio ou pós-jogo): Trick House (rs, e), Veteran Grant (Oreburgh Gate) e Hiker Alexander (Route 208) no dp/pt, Super Nerd Hugh (Mt. Mortar) no c/hgss, Pokéfan Alex (Route 13) no hgss e os de pós-jogo do bw/b2w2. | decompilações; serebii.net |
| todos | trainers/*.json (mapa → área) | Prédios, andares, ginásios e salas contam na área que os contém (ex.: ginásio → cidade, MossdeepCity_SpaceCenter → mossdeep-space-center no e e mossdeep-city no rs, que não tem essa área). Gen 4: MAPSEC do cabeçalho do mapa (dp, hgss) ou o nome da pasta (pt); Restaurant (Hotel Grand Lake) → valor-lakefront, Cafe → route-210-south, Trainers' School → jubilife-city, Wise Trio's Room (c) → ecruteak-city. | decompilações |
| rb, y | trainers/rb.json, y.json | A Gen 1 não dá nome aos treinadores: `name` = classe (o id fica `<classe>-<área>`). Jr. Trainer ♂/♀ e Swimmer ♂/♀ ficam com a classe sem o símbolo (em todos os jogos). | pokered / pokeyellow |
| gs, c | trainers/gs.json, c.json (itens) | `BERRY` da Gen 2 virou `oran-berry` e `PINK_BOW` virou `silk-scarf` (o PokeAPI não tem os itens da Gen 2; mesmo efeito). | pokegold / pokecrystal |
| xy, oras, sm, usum, lgpe, swsh, bdsp, sv | trainers/*.json (fonte) | Fonte única: as páginas de local da Serebii (Pokéarth), seção de treinadores de cada jogo; não há decompilação dos jogos de 3DS e Switch. `verified: true` porque a Serebii decide quando é a única fonte (como no bw); nenhum time foi conferido com uma segunda fonte. Ficaram fora: revanches, VS Seeker, pós-jogo, Master Trainers (lgpe), parceiros de batalha, lutas que dependem do inicial (rivais) e quem já está em bosses/ (mesmo nome com espécie em comum). Notas "Ruby"/"Sapphire", "Sword Only" etc. viram versions. Gerado em 17/12/2026 (D42). | serebii.net/pokearth |
| xy, oras, sm, usum, lgpe, swsh, bdsp, sv | trainers/*.json (página → área) | Página da Serebii → área pelo nome; à mão: Flare Cafe → lumiose-city, Team Flare HQ → team-flare-secret-hq (xy); Aqua/Magma Hideout → team-hideout (oras); Aether House → route-15 e Shady House → po-town (sm); Route 206 → cycling-road, Routes 219–221 → route-219-221, 226–227 → route-226-227, Galactic Warehouse e Veilstone Galactic Building → galactic-hq (bdsp); Naranja/Uva Academy → naranja-uva-academy (sv); Wyndon Stadium → wyndon (swsh). Fora: Rainbow Rocket Castle e Ultra Forest (usum), Tower of Darkness/Waters (swsh). Ilhas Sevii, Routes 26/27 e tabelas de jogos antigos na mesma página da Serebii não entram no lgpe/oras/bdsp. | serebii.net/pokearth |
| xy, oras, sm, usum, lgpe, swsh, bdsp, sv | trainers/*.json (formas) | A forma vem do sufixo da imagem da Serebii (-a Alola, -g Galar, -h Hisui, -p Paldea, -e East Sea, -gi Gigantamax = forma 0...), convertida para o número do PKHeX à mão (Meowth e Darmanitan de Galar = 2, Tauros de Paldea 1/2/3, Rotom, Oricorio, Lycanroc, Silvally, Furfrou, Flabébé, Alcremie). | serebii.net |
| pla, za | trainers (sem arquivo) | Sem treinadores comuns: no Arceus as lutas são de história (ficam em bosses/) e as da Path of Tenacity; no Z-A os adversários das Battle Zones são sorteados pelo rank do Z-A Royale, sem time fixo por área. | serebii.net/pokearth/hisui, serebii.net/legendsz-a/z-aroyale.shtml |

## Notas

Notas dos detonados do autor que estão erradas (o JSON já está certo, nada a mudar): Totem Mimikyu 35, Kommo-o 49,
Scizor 46 e Noivern 48 (usum); Crobat do Gladion (sm, usum); josee-1 10/11 e rogue-ampharos 48 (za); Dubwool 69 do
hop-final (swsh); Tulip 44/45, jacq-aat 65/66 e as formas 2/3 do Tauros do dendra-aat (sv). Pelas decisões de 07/11/2026 também estão erradas nas notas: a ordem das ilhas Sevii
(frlg), Bug Catcher Wayne na Ilex Forest (hgss), luta do Barry na Route 201 (bdsp), Machop/Machoke na Celestica Ruins
e Thundurus na Tranquility Cove (pla), Lida com Vanillish, Rogue Mega Absol 34, Zygarde 33/57 na história e Talonflame
na WZ17 (za).

## Itemdex (D46)

Gerado por `scripts/build-items.py`; corrigir no script, não no JSON.

| jogos | arquivo | dúvida | fonte |
| --- | --- | --- | --- |
| dp a za | items/*.json | lugares com uma fonte só (`verified: false`), menos os TMs que batem com o nosso guia | Serebii |
| dp a za | items/*.json | o jeito de pegar vem da nota ao lado do lugar; sem nota fica "encontrado no lugar", que pode ser chão, escondido ou presente | Serebii |
| dp, pt, hgss | items/*.json | alguns TMs têm lugar com nome que não é o oficial ("Deserted Escape Path", "Forest Manor"): sem saber qual é, o lugar ficou de fora | Serebii |
| swsh, pla, za | items/*.json | um terço dos lugares não casa com uma área nossa (pontos dentro da Wild Area, das regiões e de Lumiose): fica só o nome do ponto | Serebii |
| gs a sv | items/*.json | habilidade Pickup sem nível nem chance | pret, Serebii |
| pla, sv, za | items/*.json | quem deixa o item, sem chance; nos materiais do SV sem página o Pokémon sai do nome do item | Serebii, nome do item |
| todos | items/*.json | itens sem lugar em nenhuma fonte: a ficha avisa (lista com `build-items.py --report`) | - |
