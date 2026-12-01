# Secretária financeira: cobrança, bolsas, acordos e conta da família

## Intenção e por quê

A secretaria não dá conta de cobrar todas as famílias. O pai atrasa, esquece ou não tem como pagar, a
dívida acumula e vira inadimplência, enquanto o atleta segue treinando. O pai também não sabe direito o
que deve (mensalidade, uniforme, rateio de ônibus). Há bolsistas carentes subsidiados pela escolinha e
pais que patrocinam, sem regra registrada. O objetivo é uma "secretária" que corre atrás disso: diz todo dia
quem cobrar, com a mensagem certa, registra o que foi combinado e mostra ao pai, com clareza, o que ele deve.

## Metas

- Fila diária de cobrança, ordenada por prioridade, com mensagem pronta por etapa de atraso.
- Registro de cada contato (o que foi dito, o que o pai prometeu, quando retomar).
- Bolsas e descontos com tipo, motivo, validade e aprovador; relatório de quanto a escolinha subsidia.
- Acordos de pagamento (parcelamento do atrasado, promessa com data) que pausam a cobrança e aparecem na central.
- "Conta da família" no portal: tudo o que a família deve, por item, com total e PIX.
- Tudo pronto para o envio automático (régua) ser ligado quando houver WhatsApp integrado, sem refazer.

## Não metas e antimetas

- Não bloquear atleta por inadimplência: o sistema só mostra o atraso na chamada; a decisão é humana.
- Não ligar patrocínio à escalação. Patrocinador é parceiro, separado da parte esportiva.
- Sem IA decidindo quem cobrar nem prometendo acordo. A IA, quando entrar, só explica a conta e propõe acordos
  dentro de limites definidos pela escolinha.
- Sem pagamento online nem maquininha (decisão anterior).
- Envio automático e IA no WhatsApp ficam fora desta entrega; o desenho os deixa encaixáveis.

## Como a família paga (fatos dados pelo dono)

| | Escolinha | Federado |
| --- | --- | --- |
| Mensalidade | sim | não |
| Uniforme | sim | sim |
| Inscrição de campeonato | sim, paga pelo pai | não para o atleta (o clube paga) |
| Arbitragem | sim, em dinheiro no jogo, cerca de R$ 20 por jogo | não |
| Ônibus | às vezes, rateado entre os pais | às vezes, rateado entre os pais |
| Material | não cobrado à parte (pode estar embutido) | não cobrado à parte |

## Abordagens consideradas

- **A. Fila do dia com um clique** (escolhida): o sistema monta a lista e a mensagem, a secretaria abre o
  WhatsApp com a mensagem pronta (link wa.me, padrão que o sistema já usa) e registra o resultado. Sem custo, sem
  risco de bloqueio de número.
- **B. Régua automática com IA nas respostas:** envio sozinho por integração de WhatsApp. Depende de Evolution
  (não oficial, risco de bloqueio) ou da API oficial (paga por conversa), mais custo de IA. Preparada, não ligada.
- **C. IA decide tudo:** rejeitada; dinheiro e famílias carentes exigem regras explicáveis.

Escolha do dono: A, deixando B pronta.

## Entregas, em fases (cada uma vira PR)

1. **Fila do dia e registro de contatos.** Regra pura de régua (etapas por dias de atraso, cadência por etapa),
   modelo `ContatoCobranca`, tela `/pagamentos/cobranca`, mensagem por etapa, ação de registrar contato.
2. **Bolsas e descontos com regra.** Modelo `Beneficio` (tipo, valor ou percentual, motivo, validade, aprovador),
   `Aluno.desconto` passa a ser a soma dos benefícios ativos (o resto do sistema continua lendo o mesmo campo),
   tela no aluno, aviso de vencimento do benefício, relatório de subsídio mensal.
3. **Acordos de pagamento.** Modelo `AcordoPagamento` (mensalidades cobertas, parcelas, datas), pausa a cobrança
   enquanto em dia, selo na central, quebra de acordo volta para a fila.
4. **Conta da família no portal.** Mensalidades, acordo, rateios e uniforme em uma tela, por item. Rateio de
   ônibus e lista de arbitragem do jogo entram quando a frente de Competições for feita.

## Restrições

- SQLite com migrations Prisma (nunca editar migration antiga). Fuso do clube (`hojeNoClube`).
- Regras de dinheiro em funções puras com testes. Telas seguem o desenho do admin atual.
- Permissões: cobrança e acordos para admin e secretaria; técnico não vê.

## Fica para quem constrói

Texto das mensagens por etapa (propostas, editáveis em Configurações pelo modelo existente), limites exatos da
cadência (padrão: lembrete 3 dias antes, depois a cada 3, 5 e 7 dias conforme a gravidade), layout das telas.
