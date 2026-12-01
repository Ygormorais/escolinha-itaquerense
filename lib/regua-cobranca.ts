import { preencherModelo, whatsappHrefPara } from "@/lib/whatsapp-modelos"

/**
 * Régua de cobrança: a regra que diz, todo dia, quem a secretaria deve procurar, em que tom e quando
 * voltar a procurar. Funções puras; as consultas ficam na página e as gravações na action.
 *
 * Etapas, pelo atraso da mensalidade vencida mais antiga ainda em aberto:
 *   lembrete      — vence em até 3 dias (ainda não venceu);
 *   atraso_leve   — 1 a 6 dias de atraso, retomar a cada 3 dias;
 *   atraso_medio  — 7 a 14 dias, a cada 5 dias;
 *   atraso_grave  — 15 dias ou mais, a cada 7 dias.
 */

export type EtapaCobranca = "lembrete" | "acordo" | "atraso_leve" | "atraso_medio" | "atraso_grave"

export const DIAS_LEMBRETE_ANTES = 3
export const CADENCIA_DIAS: Record<Exclude<EtapaCobranca, "lembrete" | "acordo">, number> = {
  atraso_leve: 3,
  atraso_medio: 5,
  atraso_grave: 7,
}

export const RESULTADOS_CONTATO = ["enviado", "sem_resposta", "prometeu", "pagou", "recusou", "numero_errado"] as const
export type ResultadoContato = (typeof RESULTADOS_CONTATO)[number]
export const CANAIS_CONTATO = ["whatsapp", "ligacao", "presencial", "outro"] as const
export type CanalContato = (typeof CANAIS_CONTATO)[number]

export const ROTULO_RESULTADO: Record<ResultadoContato, string> = {
  enviado: "Mensagem enviada",
  sem_resposta: "Sem resposta",
  prometeu: "Prometeu pagar",
  pagou: "Disse que já pagou",
  recusou: "Não pode pagar agora",
  numero_errado: "Número errado",
}

export const ROTULO_ETAPA: Record<EtapaCobranca, string> = {
  lembrete: "Lembrete",
  acordo: "Parcela do acordo",
  atraso_leve: "Atraso curto",
  atraso_medio: "Atraso médio",
  atraso_grave: "Atraso grave",
}

export type MensalidadeFila = { id?: number; mesReferencia: string; dataVencimento: Date | string; restante: number }

export type AlunoFila = {
  id: number
  nome: string
  turma: string
  responsavel: string
  telefone: string
  mensalidades: MensalidadeFila[]
  /** O aluno tinha um acordo de pagamento e a parcela venceu sem ser paga. */
  acordoQuebrado?: boolean
}

export type UltimoContato = {
  criadoEm: Date | string
  resultado: ResultadoContato
  /** Quando a pessoa combinou de retomar (ex.: "prometeu pagar sexta"). */
  proximoContatoEm: Date | string | null
}

export type ItemFila = {
  alunoId: number
  nome: string
  turma: string
  responsavel: string
  telefone: string
  etapa: EtapaCobranca
  /** Dias desde o vencimento da mensalidade vencida mais antiga; 0 no lembrete. */
  diasAtraso: number
  /** Vencimento da mensalidade mais antiga da cobrança (AAAA-MM-DD). */
  vencimento: string
  /** Soma do que falta pagar nas mensalidades da cobrança. */
  totalRestante: number
  meses: string[]
  ultimoContato: UltimoContato | null
  /** Mensalidades em aberto do aluno (para fazer acordo), com o que falta de cada uma. */
  emAberto: { id: number; mesReferencia: string; vencimento: string; restante: number }[]
  /** Acordo de pagamento que não foi cumprido. */
  acordoQuebrado: boolean
  /** Hoje é dia de procurar a família? */
  paraHoje: boolean
  /** Motivo curto, para a secretaria entender por que está (ou não) na fila de hoje. */
  motivo: string
}

function dia(d: Date | string): string {
  return (typeof d === "string" ? d : d.toISOString()).slice(0, 10)
}

function ptData(isoDia: string): string {
  return isoDia.split("-").reverse().join("/")
}

/** Diferença em dias inteiros entre duas datas AAAA-MM-DD (b - a). */
export function diasEntre(a: string, b: string): number {
  const ms = new Date(`${b}T00:00:00.000Z`).getTime() - new Date(`${a}T00:00:00.000Z`).getTime()
  return Math.round(ms / 86_400_000)
}

function somarDias(isoDia: string, dias: number): string {
  const d = new Date(`${isoDia}T00:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

export function etapaPorAtraso(diasAtraso: number): Exclude<EtapaCobranca, "lembrete"> {
  if (diasAtraso >= 15) return "atraso_grave"
  if (diasAtraso >= 7) return "atraso_medio"
  return "atraso_leve"
}

function decidirParaHoje(
  etapa: EtapaCobranca,
  hoje: string,
  contato: UltimoContato | null,
): { paraHoje: boolean; motivo: string } {
  if (contato?.proximoContatoEm) {
    const retomada = dia(contato.proximoContatoEm)
    return hoje >= retomada
      ? { paraHoje: true, motivo: "Chegou o dia combinado para retomar" }
      : { paraHoje: false, motivo: `Retomar em ${ptData(retomada)}` }
  }
  if (!contato) return { paraHoje: true, motivo: etapa === "lembrete" || etapa === "acordo" ? "Ainda não foi avisado" : "Nunca foi cobrado" }
  if (etapa === "lembrete" || etapa === "acordo") return { paraHoje: false, motivo: "Já avisado" }
  const desdeContato = diasEntre(dia(contato.criadoEm), hoje)
  const cadencia = CADENCIA_DIAS[etapa]
  if (desdeContato >= cadencia) return { paraHoje: true, motivo: `Último contato há ${desdeContato} dias` }
  const falta = cadencia - desdeContato
  return { paraHoje: false, motivo: `Contatado há ${desdeContato} ${desdeContato === 1 ? "dia" : "dias"}; voltar em ${falta} ${falta === 1 ? "dia" : "dias"}` }
}

/**
 * Monta a fila a partir dos alunos com mensalidade em aberto (restante > 0).
 * Quem não tem nada vencido e nada vencendo em até 3 dias fica de fora.
 * `contatos` traz o último contato por aluno.
 */
export function montarFila(alunos: AlunoFila[], contatos: Map<number, UltimoContato>, hoje: string): ItemFila[] {
  const itens: ItemFila[] = []
  for (const aluno of alunos) {
    const abertas = aluno.mensalidades.filter((m) => m.restante > 0)
    const vencidas = abertas.filter((m) => dia(m.dataVencimento) < hoje)
    let etapa: EtapaCobranca
    let diasAtraso = 0
    let cobradas: MensalidadeFila[]
    if (vencidas.length > 0) {
      const maisAntiga = vencidas.map((m) => dia(m.dataVencimento)).sort()[0]
      diasAtraso = diasEntre(maisAntiga, hoje)
      etapa = etapaPorAtraso(diasAtraso)
      cobradas = vencidas
    } else {
      cobradas = abertas.filter((m) => diasEntre(hoje, dia(m.dataVencimento)) <= DIAS_LEMBRETE_ANTES)
      if (cobradas.length === 0) continue
      etapa = "lembrete"
    }
    const ordenadas = [...cobradas].sort((a, b) => dia(a.dataVencimento).localeCompare(dia(b.dataVencimento)))
    // Contato feito antes de a cobrança atual começar (outra mensalidade, já paga) não conta como aviso desta.
    const inicioDoCiclo = somarDias(dia(ordenadas[0].dataVencimento), -DIAS_LEMBRETE_ANTES)
    const contato = contatos.get(aluno.id) ?? null
    const ultimoContato = contato && dia(contato.criadoEm) >= inicioDoCiclo ? contato : null
    const { paraHoje, motivo } = decidirParaHoje(etapa, hoje, ultimoContato)
    itens.push({
      alunoId: aluno.id,
      nome: aluno.nome,
      turma: aluno.turma,
      responsavel: aluno.responsavel,
      telefone: aluno.telefone,
      etapa,
      diasAtraso,
      vencimento: dia(ordenadas[0].dataVencimento),
      totalRestante: Math.round(ordenadas.reduce((s, m) => s + m.restante, 0) * 100) / 100,
      meses: ordenadas.map((m) => m.mesReferencia),
      emAberto: abertas
        .filter((m) => m.id !== undefined)
        .map((m) => ({ id: m.id as number, mesReferencia: m.mesReferencia, vencimento: dia(m.dataVencimento), restante: Math.round(m.restante * 100) / 100 })),
      acordoQuebrado: aluno.acordoQuebrado === true,
      ultimoContato,
      paraHoje,
      motivo: aluno.acordoQuebrado ? `Acordo não cumprido. ${motivo}` : motivo,
    })
  }
  return ordenarFila(itens)
}

/**
 * Aviso de parcela de acordo que vence em até 3 dias. Acordo em dia não é cobrado como atraso:
 * a secretaria só é lembrada de procurar a família perto de cada parcela.
 */
export function itemDaParcela(
  aluno: Pick<AlunoFila, "id" | "nome" | "turma" | "responsavel" | "telefone">,
  parcela: { numero: number; total: number; vencimento: string; aPagar: number },
  contato: UltimoContato | null,
  hoje: string,
): ItemFila | null {
  if (diasEntre(hoje, parcela.vencimento) > DIAS_LEMBRETE_ANTES) return null
  const inicioDoCiclo = somarDias(parcela.vencimento, -DIAS_LEMBRETE_ANTES)
  const valido = contato && dia(contato.criadoEm) >= inicioDoCiclo ? contato : null
  const { paraHoje, motivo } = decidirParaHoje("acordo", hoje, valido)
  return {
    alunoId: aluno.id,
    nome: aluno.nome,
    turma: aluno.turma,
    responsavel: aluno.responsavel,
    telefone: aluno.telefone,
    etapa: "acordo",
    diasAtraso: 0,
    vencimento: parcela.vencimento,
    totalRestante: Math.round(parcela.aPagar * 100) / 100,
    meses: [`parcela ${parcela.numero} de ${parcela.total}`],
    emAberto: [],
    acordoQuebrado: false,
    ultimoContato: valido,
    paraHoje,
    motivo,
  }
}

/** Primeiro quem é para hoje; dentro disso, o mais atrasado e o maior valor. */
export function ordenarFila(itens: ItemFila[]): ItemFila[] {
  return [...itens].sort(
    (a, b) =>
      Number(b.paraHoje) - Number(a.paraHoje) ||
      b.diasAtraso - a.diasAtraso ||
      b.totalRestante - a.totalRestante ||
      a.nome.localeCompare(b.nome, "pt-BR"),
  )
}

// --- Mensagens --------------------------------------------------------------------------------

export const MODELOS_ETAPA: Record<EtapaCobranca, string> = {
  lembrete:
    "Olá, {responsavel}! Tudo bem? Aqui é da {clube}. Passando para lembrar que a mensalidade de {aluno} ({meses}) vence em breve, no valor de {valor}. Para pagar por PIX: {pix}. Se já pagou, desconsidere. Qualquer dúvida é só responder aqui.",
  acordo:
    "Olá, {responsavel}! Tudo bem? Aqui é da {clube}. Passando para lembrar da {meses} do nosso acordo de {aluno}, que vence em {vencimento}, no valor de {valor}. PIX: {pix}. Se tiver qualquer imprevisto, responda aqui que a gente conversa.",
  atraso_leve:
    "Olá, {responsavel}! Tudo bem? Aqui é da {clube}. Notamos que a mensalidade de {aluno} ({meses}) ainda está em aberto, no valor de {valor}. Para pagar por PIX: {pix}. Se já pagou, desconsidere; se precisar de uma segunda via, é só pedir.",
  atraso_medio:
    "Olá, {responsavel}! Aqui é da {clube}. A mensalidade de {aluno} ({meses}) segue em aberto: {valor} no total. Sabemos que a rotina aperta. Se estiver difícil pagar agora, responda esta mensagem que conversamos e combinamos um jeito. PIX: {pix}.",
  atraso_grave:
    "Olá, {responsavel}! Aqui é da {clube}. Queremos continuar com {aluno} na escolinha, e por isso precisamos acertar as mensalidades em aberto ({meses}), {valor} no total. Podemos combinar o pagamento em parcelas. Responda esta mensagem ou fale com a secretaria. PIX: {pix}.",
}

function listaDeMeses(meses: string[]): string {
  if (meses.length <= 1) return meses[0] ?? ""
  return `${meses.slice(0, -1).join(", ")} e ${meses[meses.length - 1]}`
}

function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? nome
}

export function mensagemDaEtapa(
  item: Pick<ItemFila, "etapa" | "responsavel" | "nome" | "meses" | "vencimento">,
  opcoes: { clube: string; pix: string; valorFormatado: string; modelos?: Partial<Record<EtapaCobranca, string>> | null },
): string {
  const texto = opcoes.modelos?.[item.etapa]?.trim() || MODELOS_ETAPA[item.etapa]
  return preencherModelo(texto, {
    responsavel: primeiroNome(item.responsavel),
    aluno: primeiroNome(item.nome),
    clube: opcoes.clube,
    meses: listaDeMeses(item.meses),
    vencimento: ptData(item.vencimento),
    valor: opcoes.valorFormatado,
    pix: opcoes.pix || "(chave PIX na secretaria)",
  })
}

export function linkWhatsappDaFila(telefone: string, mensagem: string): string | null {
  return whatsappHrefPara(telefone, mensagem)
}
