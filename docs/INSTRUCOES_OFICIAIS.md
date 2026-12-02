# Instrucoes Oficiais - Campeonato de Basquete

Status: oficial em 01/12/2026. Este documento substitui o plano de trabalho para orientar a continuidade do projeto. Nao e necessario explicar novamente os itens ja decididos.

## Escopo tecnico

- O projeto sera somente front-end e back-end nesta fase. Supabase esta fora do escopo ate nova autorizacao explicita do usuario.
- Enquanto o jogo/servidor estiver aberto, o estado deve salvar automaticamente.
- Ao fechar o jogo/servidor, nada precisa permanecer gravado no disco. O salvamento persistente sera tratado em uma fase futura.
- Manter o projeto funcional sem depender de banco externo.

## Temporadas e carreira

- O modo se chama **Temporada**.
- A primeira temporada e o ano 2000.
- Todos os jogadores existentes comecam com 16 anos.
- A carreira vai ate 38 anos. Ao chegar nessa idade, o jogador se aposenta.
- A linha inicial de temporadas vai de 2000 ate 2022, quando essa geracao chega aos 38.
- Ao encerrar esse ciclo, finalizar o save e iniciar outro novo, mantendo o save anterior como registro enquanto o jogo estiver aberto.
- Todos os jogadores possuem a mesma chance de evoluir, sem vantagem pelo overall inicial.

## Jogadores

- Cada jogador deve ter: nome, posicao, numero da camisa, idade, overall e cinco caracteristicas.
- Posicoes: 1 armador, 2 ala-armador, 3 ala, 4 ala-pivo, 5 pivo.
- Caracteristicas: Arremesso de 3, Arremesso de 2/finalizacao, Defesa, Passe e Fisico/rebote.
- Overall inicial entre 70 e 85. O overall deve refletir as caracteristicas.
- Numeros de camisa devem ser aleatorios e editaveis manualmente quando houver conflito apos uma troca.
- Herik deve usar a camisa 10.
- O BKN, Ezequiel e Cebola foram cancelados: nao adicionar esse time nem esses jogadores.

## Treinadores e estilos

- Usar 32 treinadores, um por time, escolhidos por sorteio entre a lista registrada no plano original.
- Estilos disponiveis: Ritmo acelerado, Defesa forte, Bola de 3, Jogo interno e Equilibrado.
- Decidido em 01/12/2026: o estilo de jogo vem do treinador sorteado.

## Estrutura da temporada

- Existem duas conferencias, com 16 times em cada uma.
- Liga e Copa acontecem na mesma temporada, em datas intercaladas.
- A Copa deve terminar antes do fim da temporada regular.
- A Copa mantem o desenho ja existente: 8 grupos de 4 e mata-mata, com no maximo 7 partidas para um time campeao.
- A temporada regular tera playoffs com 8 classificados no total: os 4 melhores de cada conferencia.
- Cada serie de playoffs sera melhor de 5. Vence quem fizer 3 vitorias.
- Ordem de mando: casa da melhor campanha, fora, casa, fora e, se necessario, o quinto jogo em casa da melhor campanha.
- Decidido em 01/12/2026: temporada regular com 62 jogos por time (ida e volta contra os 31 adversarios).

## Bola de 3 e jogo assistido

- Aumentar a frequencia de arremessos de 3.
- Calibrar tentativa e acerto para medias realistas de basquete, sem fazer cada posse virar arremesso de 3.
- Caracteristicas do jogador, posicao, estilo e defesa devem influenciar as decisoes e o aproveitamento quando estiverem implementados.

## Historico, premios e estatisticas

- Registrar campeao, vice, MVP, DPOY, treinador do ano, cestinha da temporada e historico individual dos jogadores durante a sessao aberta.
- Registrar estatisticas individuais por partida e por temporada, inclusive pontos, roubos e bloqueios.
- Para cada premio, o sistema deve calcular e mostrar os 3 melhores candidatos. O usuario escolhe manualmente o vencedor.
- Cestinha deve considerar pontos totais. Os criterios de ranking para MVP, DPOY e tecnico do ano podem ser definidos pelo sistema, desde que os tres candidatos sejam coerentes com as estatisticas e o desempenho do time.
- Em partidas simuladas, distribuir estatisticas individuais de forma discreta e plausivel a partir do placar da equipe, ponderadas pelas caracteristicas. Evitar resultados artificiais.

## Mercado de transferencias

- Acontece no fim de cada temporada.
- O sistema pode propor uma reformulacao ampla, desde que cada troca seja 1 por 1 e entre jogadores da mesma posicao.
- Um mesmo time nao pode trocar varios jogadores com o mesmo adversario na mesma janela. Para uma reformulacao total, cada jogador deve negociar com um time diferente.
- O usuario aprova ou recusa cada proposta.

## Ordem de implementacao

1. Atualizar dados e modelos de jogadores, treinadores, estilos e configuracao de temporada.
2. Implementar calendario integrado de liga e copa, depois playoffs.
3. Implementar jogo assistido, bola de 3 e estatisticas individuais.
4. Implementar evolucao, envelhecimento, aposentadoria, historico, premios e mercado.

## Decisoes que ainda precisam do usuario

Nenhuma no momento.
