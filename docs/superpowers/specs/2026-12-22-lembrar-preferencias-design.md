# Lembrar o último jogo e as preferências

Data: 22/12/2026. Decisão D45, entrega 34.

## Intenção

"Sempre que eu reabro o app volta pro FireRed e LeafGreen na Pokédex, ao invés do último." A janela abre numa porta livre
diferente a cada vez; para o navegador embutido é outro site, com o localStorage vazio. O mesmo apagava o tema, o idioma e a
"Minha equipe" do VGC.

## Objetivos

- Pokédex (lista e ficha) abre no último jogo, igual no PC e no celular da mesma conta. "Todos os jogos" também é lembrado.
- Tema, idioma, "contar o cofre", "somar por vez", inicial dos guias, cartões abertos do Nuzlocke, "Minha equipe" e posição
  dos fixados não se perdem mais.
- Base para a sincronização com a versão online: data por chave.

## Fora

- Sincronizar (outra entrega) e atualizar ao vivo uma tela aberta em dois aparelhos: vale ao abrir ou entrar.

## Abordagens

1. Porta fixa: pequena, mas com a porta ocupada tudo se perde de novo, e não serve para o celular nem para a sincronização.
2. **Preferências no banco, por conta (escolhida):** não depende de porta nem de navegador.
3. Só o jogo no banco: o resto continuaria se perdendo.

## Como fica

O formato, as chaves e as regras estão na D45 (`docs/decisions.md`).
