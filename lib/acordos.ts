import { z } from "zod"

/**
 * Acordo de pagamento: a família combina quitar mensalidades atrasadas em parcelas.
 * Funções puras. O que foi pago NÃO é marcado à mão: vem das próprias mensalidades cobertas
 * (a baixa normal reduz o que falta), e as parcelas só dizem quanto já deveria ter sido pago até cada data.
 */

export const INTERVALOS_ACORDO = ["mensal", "quinzenal", "semanal"] as const
export type IntervaloAcordo = (typeof INTERVALOS_ACORDO)[number]
export const ROTULO_INTERVALO: Record<IntervaloAcordo, string> = { mensal: "Todo mês", quinzenal: "A cada 15 dias", semanal: "Toda semana" }

export const MAX_PARCELAS = 12
/** Quantos dias antes da parcela a secretaria é lembrada de procurar a família. */
export const DIAS_AVISO_PARCELA = 3

export type ParcelaPlano = { numero: number; vencimento: string; valor: number }

function arredondar(n: number): number {
  return Math.round(n * 100) / 100
}

function somarDias(isoDia: string, dias: number): string {
  const d = new Date(`${isoDia}T00:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

/** Soma meses mantendo o dia; se o mês não tem o dia (31 em abril), cai no último dia dele. */
function somarMeses(isoDia: string, meses: number): string {
  const [a, m, d] = isoDia.split("-").map(Number)
  const alvo = new Date(Date.UTC(a, m - 1 + meses, 1))
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate()
  alvo.setUTCDate(Math.min(d, ultimo))
  return alvo.toISOString().slice(0, 10)
}

/** Divide o total em parcelas iguais em centavos; as primeiras levam o centavo que sobrar. */
export function gerarParcelas(input: { total: number; parcelas: number; primeiroVencimento: string; intervalo: IntervaloAcordo }): ParcelaPlano[] {
  const { total, parcelas, primeiroVencimento, intervalo } = input
  const n = Math.max(1, Math.min(MAX_PARCELAS, Math.floor(parcelas)))
  const centavos = Math.round(total * 100)
  const base = Math.floor(centavos / n)
  const resto = centavos - base * n
  return Array.from({ length: n }, (_, i) => ({
    numero: i + 1,
    vencimento: intervalo === "mensal" ? somarMeses(primeiroVencimento, i) : somarDias(primeiroVencimento, i * (intervalo === "quinzenal" ? 15 : 7)),
    valor: (base + (i < resto ? 1 : 0)) / 100,
  }))
}

export type SituacaoAcordo = "em_dia" | "quebrado" | "cumprido" | "cancelado"

export type AvaliacaoAcordo = {
  situacao: SituacaoAcordo
  pago: number
  restante: number
  /** Quanto já deveria ter sido pago pelas parcelas vencidas antes de hoje. */
  devidoVencido: number
  /** Quanto falta para estar em dia com as parcelas vencidas (0 se em dia). */
  emFalta: number
  /** Primeira parcela ainda não coberta pelo que foi pago. */
  proxima: (ParcelaPlano & { aPagar: number; diasParaVencer: number }) | null
  parcelasQuitadas: number
}

export function diasEntre(a: string, b: string): number {
  return Math.round((new Date(`${b}T00:00:00.000Z`).getTime() - new Date(`${a}T00:00:00.000Z`).getTime()) / 86_400_000)
}

/**
 * `restanteCoberto` = quanto ainda falta pagar, hoje, nas mensalidades cobertas pelo acordo.
 * Parcela do dia ainda está no prazo: só quebra quando vence antes de hoje.
 */
export function avaliarAcordo(
  acordo: { total: number; status: string; parcelas: ParcelaPlano[] },
  restanteCoberto: number,
  hoje: string,
): AvaliacaoAcordo {
  const total = arredondar(acordo.total)
  const restante = arredondar(Math.max(0, Math.min(total, restanteCoberto)))
  const pago = arredondar(total - restante)
  const parcelas = [...acordo.parcelas].sort((a, b) => a.numero - b.numero)
  const devidoVencido = arredondar(parcelas.filter((p) => p.vencimento < hoje).reduce((s, p) => s + p.valor, 0))
  const emFalta = arredondar(Math.max(0, devidoVencido - pago))

  let acumulado = 0
  let proxima: AvaliacaoAcordo["proxima"] = null
  let quitadas = 0
  for (const p of parcelas) {
    acumulado = arredondar(acumulado + p.valor)
    if (acumulado <= pago + 0.004) {
      quitadas++
      continue
    }
    if (!proxima) proxima = { ...p, aPagar: arredondar(acumulado - pago), diasParaVencer: diasEntre(hoje, p.vencimento) }
  }

  let situacao: SituacaoAcordo
  if (acordo.status === "cancelado") situacao = "cancelado"
  else if (restante <= 0.004) situacao = "cumprido"
  else if (emFalta > 0.004) situacao = "quebrado"
  else situacao = "em_dia"

  return { situacao, pago, restante, devidoVencido, emFalta, proxima: restante <= 0.004 ? null : proxima, parcelasQuitadas: quitadas }
}

// --- Validação (servidor) ----------------------------------------------------------------------

const DATA = /^\d{4}-\d{2}-\d{2}$/

export const acordoSchema = z.object({
  alunoId: z.number().int().positive(),
  pagamentoIds: z.array(z.number().int().positive()).min(1, "Escolha pelo menos uma mensalidade.").max(24),
  parcelas: z.number().int().min(1, "Use ao menos 1 parcela.").max(MAX_PARCELAS, `No máximo ${MAX_PARCELAS} parcelas.`),
  primeiroVencimento: z.string().regex(DATA, "Data da primeira parcela inválida."),
  intervalo: z.enum(INTERVALOS_ACORDO),
  observacao: z.string().trim().max(300, "A observação pode ter até 300 caracteres.").optional(),
})

export type EntradaAcordo = z.input<typeof acordoSchema>
