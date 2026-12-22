# Aba Competitivo na ficha da Pokédex (entrega 37, D48)

## Para quê

Responder, dentro da ficha, "este Pokémon funciona no competitivo?": montar uma versão dele por etapas, ver o resultado
na hora, guardar várias e comparar duas. É simulação: não cria Pokémon no cofre nem mexe em saves.

## Formato

- Abre no jogo escolhido na Pokédex. Se o Pokémon não existe nele, abre no primeiro formato em que existe e diz isso.
  Montagem salva abre no formato dela. **Champions** é uma opção do seletor, no topo.
- As regras seguem o jogo: DVs e Stat Exp (Gens 1 e 2), EVs/IVs/natureza (3 em diante), AVs (Let's Go), níveis de
  esforço (Arceus), sem habilidades (Let's Go, Arceus, Z-A), Tera (SV), Dynamax (SwSh), Mega (onde há a pedra), 66 pontos
  sem IVs no nível 50 (Champions).
- Trocar de formato tira só o que não existe no novo, e a tela diz o que saiu.

## Etapas e resumo

Item → habilidade → golpes → pontos (com IVs e natureza) → detalhes (apelido, nível, shiny, gênero, forma, Tera, Dynamax).
Dá para pular e voltar. O resumo fica sempre à vista: atributos finais com barras, efeito da natureza e do item (Choice
Scarf, Assault Vest...), fraquezas e resistências (com Tera, Mega e habilidade), cobertura dos golpes (bate forte, sem
resposta) e uma lista do que vale conferir. Copia e importa o texto do Showdown; combinação incomum avisa, não bloqueia.

## Dados

- Jogos: PKHeX.Core (status base, tipos, habilidades, golpes e itens de cada jogo) com os números dos golpes do PokeAPI.
- Champions e os efeitos curtos: dados do Pokémon Showdown (MIT), por `scripts/build-competitive.py` →
  `assets/competitive/showdown.json`, num commit fixo.
- A conta dos atributos fica no frontend e é conferida com vetores calculados pelo PKHeX (`stat-vectors.json`); a do
  Champions, com a do Showdown e com os números da tela dele (Abomasnow 165/112/95/112/105/80).

## Guardar

Tabela `CompetitiveBuilds` por conta (`OwnerId`), com GUID, `CreatedAt`/`UpdatedAt` em UTC e exclusão lógica
(`DeletedAt`), pronta para sincronizar depois. Rotas em `/api/dex/competitive/...`. O rascunho é uma preferência da
conta por Pokémon (`dex.draft.<nº>`, D45).

## Fora desta entrega

Calculadora de dano contra um adversário (veio depois, na D49). O `Kit` já traz força, categoria e tabela de tipos, e `battleStats` devolve os
atributos finais, que é o que ela vai precisar.
