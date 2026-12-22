# Calculadora de dano na aba Competitivo (entrega 38, D49)

## Para quê

Responder "quanto este golpe tira?" para a montagem aberta na aba Competitivo, contra um adversário, nos dois sentidos.

## Tela

- Um seletor "Montar | Calcular dano" abaixo do formato. No modo de dano, o resultado vem primeiro e cabe num iPhone 15
  sem abrir nada: os dois Pokémon, quem ataca primeiro e quatro golpes com % do PS, barra e chance de nocaute.
- Tocar num golpe abre os valores possíveis, a chance em 1, 2, 3... golpes e o que entrou no nocaute. Golpe múltiplo tem o
  seletor de acertos.
- No celular, "Meus golpes" e "Golpes dele" alternam; no PC ficam lado a lado.
- Tera, Mega e Dynamax ficam no cartão de cada Pokémon. Abaixo, as condições: clima, terreno, dupla, crítico, PS atual,
  status, estágios, Reflect, Light Screen, Aurora Veil, Tailwind, Helping Hand e habilidades que dependem de algo já ter
  acontecido. Só aparece o que existe no formato.
- O adversário se edita com as mesmas etapas da montagem, e tem pontos de partida: sem investimento, máx. PS e Defesa, máx.
  PS e Def. Esp., máx. ataque e velocidade.

## Partes

| Arquivo | Papel |
| --- | --- |
| `lib/competitive/battle.ts` | Estado, o que cada formato tem, pontos de partida, leitura da preferência. Leve |
| `lib/competitive/damage.ts` | Traduz para o `@smogon/calc` e devolve dano, avisos e motivos. Só por `import()` |
| `lib/competitive/knockout.ts` | Chance de nocaute, uso a uso |
| `pages/dex/competitive/{DamageCalc,MoveDamage,Conditions,FoePicker,StepEditor}.tsx` | Tela |
| `GET /api/dex/competitive/species` e `/builds` | Pokémon do formato e montagens salvas do formato |

## Conferência

Valores publicados nos testes do próprio `damage-calc` (Gens 1 a 9), contas à mão pela fórmula (exemplo da Bulbapedia,
Emerald, Let's Go, Scarlet/Violet e Champions), e comparação em massa com a chamada direta do pacote e com a versão ainda
não publicada dele para o Champions.

## Fora

Legends: Arceus, Legends: Z-A, golpes Z, precisão, crítico por sorte, efeitos com chance e o aliado na dupla.
