import { z } from "zod"

/**
 * Bolsas e descontos: quanto cada benefício vale, quando está valendo e quanto a escolinha subsidia.
 * Funções puras; as consultas ficam em lib/beneficios-data e as gravações em app/actions/beneficios.
 *
 * O desconto total do aluno é a soma dos benefícios ativos, nunca acima da mensalidade.
 */

export const TIPOS_BENEFICIO = ["bolsa_social", "irmao", "patrocinio", "parceria", "merito", "outro"] as const
export type TipoBeneficio = (typeof TIPOS_BENEFICIO)[number]
export const MODOS_BENEFICIO = ["integral", "percentual", "valor"] as const
export type ModoBeneficio = (typeof MODOS_BENEFICIO)[number]

export const ROTULO_TIPO: Record<TipoBeneficio, string> = {
  bolsa_social: "Bolsa social",
  irmao: "Desconto irmão",
  patrocinio: "Patrocínio",
  parceria: "Parceria ou convênio",
  merito: "Mérito esportivo",
  outro: "Outro",
}

export const ROTULO_MODO: Record<ModoBeneficio, string> = {
  integral: "Mensalidade integral",
  percentual: "Percentual",
  valor: "Valor fixo por mês",
}

/** Antecedência do aviso de benefício que vai terminar. */
export const DIAS_AVISO_FIM = 30

export type BeneficioBase = {
  modo: ModoBeneficio
  valor: number
  inicio: Date | string
  fim: Date | string | null
  encerradoEm: Date | string | null
}

function dia(d: Date | string): string {
  return (typeof d === "string" ? d : d.toISOString()).slice(0, 10)
}

function arredondar(n: number): number {
  return Math.round(n * 100) / 100
}

/** Quanto este benefício abate de uma mensalidade (nunca mais que a própria mensalidade). */
export function descontoDoBeneficio(b: Pick<BeneficioBase, "modo" | "valor">, mensalidade: number): number {
  if (mensalidade <= 0) return 0
  if (b.modo === "integral") return arredondar(mensalidade)
  if (b.modo === "percentual") return arredondar(Math.min(mensalidade, (mensalidade * Math.max(0, b.valor)) / 100))
  return arredondar(Math.min(mensalidade, Math.max(0, b.valor)))
}

export type SituacaoBeneficio = "agendado" | "ativo" | "vence_em_breve" | "expirado" | "encerrado"

export function situacaoDoBeneficio(b: Pick<BeneficioBase, "inicio" | "fim" | "encerradoEm">, hoje: string): SituacaoBeneficio {
  if (b.encerradoEm) return "encerrado"
  if (dia(b.inicio) > hoje) return "agendado"
  if (b.fim) {
    const fim = dia(b.fim)
    if (fim < hoje) return "expirado"
    if (diasEntre(hoje, fim) <= DIAS_AVISO_FIM) return "vence_em_breve"
  }
  return "ativo"
}

/** Está valendo hoje (ativo ou perto de vencer). */
export function beneficioValendo(b: Pick<BeneficioBase, "inicio" | "fim" | "encerradoEm">, hoje: string): boolean {
  const s = situacaoDoBeneficio(b, hoje)
  return s === "ativo" || s === "vence_em_breve"
}

export function diasEntre(a: string, b: string): number {
  return Math.round((new Date(`${b}T00:00:00.000Z`).getTime() - new Date(`${a}T00:00:00.000Z`).getTime()) / 86_400_000)
}

/** Desconto total do aluno: soma dos benefícios valendo, limitada à mensalidade. */
export function descontoTotal(beneficios: BeneficioBase[], mensalidade: number, hoje: string): number {
  const soma = beneficios.filter((b) => beneficioValendo(b, hoje)).reduce((s, b) => s + descontoDoBeneficio(b, mensalidade), 0)
  return arredondar(Math.min(mensalidade, soma))
}

export type LinhaSubsidio = { tipo: TipoBeneficio; desconto: number; mensalidade: number }

export type ResumoSubsidio = {
  alunos: number
  /** Quanto a escolinha deixa de receber por mês. */
  totalMensal: number
  /** Receita mensal que existiria sem benefícios (mensalidade cheia dos beneficiados). */
  receitaCheia: number
  /** totalMensal / receitaCheia, em %. */
  percentual: number
  porTipo: { tipo: TipoBeneficio; alunos: number; total: number }[]
}

/** Uma linha por benefício valendo. Alunos contam uma vez no total e uma vez em cada tipo. */
export function resumirSubsidio(entrada: (LinhaSubsidio & { alunoId: number })[]): ResumoSubsidio {
  // O desconto real de um aluno nunca passa da mensalidade (ver descontoTotal): se os benefícios somam mais,
  // reduz cada linha na mesma proporção para o resumo bater com o que de fato deixa de ser cobrado.
  const somaPorAluno = new Map<number, number>()
  for (const l of entrada) somaPorAluno.set(l.alunoId, (somaPorAluno.get(l.alunoId) ?? 0) + l.desconto)
  const linhas = entrada.map((l) => {
    const soma = somaPorAluno.get(l.alunoId) ?? 0
    return soma > l.mensalidade && soma > 0 ? { ...l, desconto: (l.desconto * l.mensalidade) / soma } : l
  })
  const alunosUnicos = new Set(linhas.map((l) => l.alunoId))
  const mensalidadePorAluno = new Map<number, number>()
  for (const l of linhas) mensalidadePorAluno.set(l.alunoId, l.mensalidade)
  const receitaCheia = [...mensalidadePorAluno.values()].reduce((s, m) => s + m, 0)
  const totalMensal = arredondar(linhas.reduce((s, l) => s + l.desconto, 0))
  const tipos = new Map<TipoBeneficio, { alunos: Set<number>; total: number }>()
  for (const l of linhas) {
    const atual = tipos.get(l.tipo) ?? { alunos: new Set<number>(), total: 0 }
    atual.alunos.add(l.alunoId)
    atual.total += l.desconto
    tipos.set(l.tipo, atual)
  }
  return {
    alunos: alunosUnicos.size,
    totalMensal,
    receitaCheia: arredondar(receitaCheia),
    percentual: receitaCheia > 0 ? Math.round((totalMensal / receitaCheia) * 1000) / 10 : 0,
    porTipo: [...tipos.entries()]
      .map(([tipo, v]) => ({ tipo, alunos: v.alunos.size, total: arredondar(v.total) }))
      .sort((a, b) => b.total - a.total),
  }
}

// --- Validação (servidor) ----------------------------------------------------------------------

const DATA = /^\d{4}-\d{2}-\d{2}$/

export const beneficioSchema = z
  .object({
    alunoId: z.number().int().positive(),
    tipo: z.enum(TIPOS_BENEFICIO),
    modo: z.enum(MODOS_BENEFICIO),
    valor: z.number().min(0).max(100_000).default(0),
    motivo: z.string().trim().min(5, "Explique o motivo em pelo menos 5 letras.").max(300, "O motivo pode ter até 300 caracteres."),
    inicio: z.string().regex(DATA, "Data de início inválida."),
    fim: z.string().regex(DATA, "Data de fim inválida.").optional(),
  })
  .superRefine((b, ctx) => {
    if (b.modo !== "integral" && b.valor <= 0) ctx.addIssue({ code: "custom", path: ["valor"], message: "Informe o valor do benefício." })
    if (b.modo === "percentual" && b.valor > 100) ctx.addIssue({ code: "custom", path: ["valor"], message: "O percentual vai até 100." })
    if (b.fim && b.fim < b.inicio) ctx.addIssue({ code: "custom", path: ["fim"], message: "O fim não pode ser antes do início." })
  })

export type EntradaBeneficio = z.input<typeof beneficioSchema>

/** Texto curto do que o benefício faz: "100% da mensalidade", "30%", "R$ 50,00 por mês". */
export function descreverBeneficio(b: Pick<BeneficioBase, "modo" | "valor">): string {
  if (b.modo === "integral") return "Mensalidade integral"
  if (b.modo === "percentual") return `${b.valor.toLocaleString("pt-BR")}% da mensalidade`
  return `${b.valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} por mês`
}
