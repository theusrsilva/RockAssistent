O RockAssistent é um assistente offline para os jogos principais de Pokémon: Pokédex, guias de todos
os jogos, Boxes com os seus saves, Contador Hunt, Nuzlocke e VGC. Também troca Pokémon com o seu Switch
pelo wireless local do jogo: o seu PC (ou um ESP32) faz o papel de outro console. Antes, o app se chamava
TradeRock e só fazia as trocas.

É **software livre**, sob a **GNU AGPL-3.0**: você pode usar, estudar, modificar e redistribuir, desde
que mantenha a mesma licença e ofereça o código-fonte. Ele não vem com garantia nenhuma.

**Código-fonte.** Cada versão publicada traz, junto com os pacotes, o código-fonte completo
(`traderock-<versão>-source.tar.gz`, com os motores e plugins usados) e o código-fonte das ferramentas
de rede embutidas no componente de rede (`traderock-<versão>-nettools-src.tar.gz`: o `ip` do iproute2,
GPL-2.0, e o `iw` com a libnl, LGPL-2.1).

O RockAssistent **nunca** distribui, baixa ou indica onde conseguir `prod.keys`, chaves do Switch ou
ROMs. Use só as chaves extraídas do seu próprio console. Sem a sincronização,
ele não envia dados para lugar nenhum. Se você ligar a sincronização (Configurações → Sincronização), a
coleção, os fixados, as preferências, as hunts, as runs e as montagens do Competitivo vão para a versão online, na sua conta. Chaves,
saves e o cofre nunca saem do PC.

Pokémon, FireRed e LeafGreen são marcas da Nintendo, Game Freak e The Pokémon Company. O RockAssistent
não é afiliado a eles nem aprovado por eles.
