import { db } from "@/lib/db"
import { hojeNoClube } from "@/lib/datas-clube"
import {
  beneficioValendo,
  descontoDoBeneficio,
  descontoTotal,
  resumirSubsidio,
  situacaoDoBeneficio,
  type ModoBeneficio,
  type ResumoSubsidio,
  type SituacaoBeneficio,
  type TipoBeneficio,
} from "@/lib/beneficios"

/**
 * Mantém `Aluno.desconto` igual à soma dos benefícios valendo hoje:
 *  - aluno com desconto antigo e nenhum benefício ganha um benefício "legado" (valor fixo), para o desconto
 *    passar a ter registro;
 *  - aluno com benefícios tem o desconto recalculado (benefício que venceu deixa de valer).
 * Só mexe em quem tem benefício ou desconto; devolve quantos alunos mudaram.
 */
export async function reconciliarDescontos(alunoId?: number, agora: Date = new Date()): Promise<number> {
  const hoje = hojeNoClube(agora)
  const alunos = await db.aluno.findMany({
    where: { ...(alunoId ? { id: alunoId } : {}), OR: [{ desconto: { gt: 0 } }, { beneficios: { some: {} } }] },
    select: {
      id: true,
      mensalidade: true,
      desconto: true,
      dataMatricula: true,
      beneficios: { select: { modo: true, valor: true, inicio: true, fim: true, encerradoEm: true } },
    },
  })
  let alterados = 0
  for (const a of alunos) {
    let lista = a.beneficios as { modo: ModoBeneficio; valor: number; inicio: Date; fim: Date | null; encerradoEm: Date | null }[]
    if (lista.length === 0) {
      if (a.desconto <= 0) continue
      // Um índice único (aluno, aprovado por "sistema") impede dois legados quando duas conferências correm juntas.
      const legado = await db.beneficio
        .create({
          data: {
            alunoId: a.id,
            tipo: "outro",
            modo: "valor",
            valor: a.desconto,
            motivo: "Desconto cadastrado antes do controle de bolsas e descontos",
            aprovadoPor: "sistema",
            inicio: a.dataMatricula,
          },
          select: { modo: true, valor: true, inicio: true, fim: true, encerradoEm: true },
        })
        .catch(async (e: unknown) => {
          if (typeof e === "object" && e !== null && "code" in e && (e as { code?: string }).code === "P2002") {
            return db.beneficio.findFirstOrThrow({ where: { alunoId: a.id, aprovadoPor: "sistema" }, select: { modo: true, valor: true, inicio: true, fim: true, encerradoEm: true } })
          }
          throw e
        })
      lista = [legado as (typeof lista)[number]]
    }
    const novo = descontoTotal(lista, a.mensalidade, hoje)
    if (Math.abs(novo - a.desconto) >= 0.005) {
      await db.aluno.update({ where: { id: a.id }, data: { desconto: novo } })
      alterados++
    }
  }
  return alterados
}

export type BeneficioLinha = {
  id: number
  alunoId: number
  alunoNome: string
  turma: string
  mensalidade: number
  alunoAtivo: boolean
  tipo: TipoBeneficio
  modo: ModoBeneficio
  valor: number
  /** Quanto abate hoje da mensalidade do aluno. */
  desconto: number
  motivo: string
  aprovadoPor: string
  inicio: Date
  fim: Date | null
  encerradoEm: Date | null
  encerradoMotivo: string | null
  situacao: SituacaoBeneficio
  diasParaFim: number | null
}

export async function carregarBeneficios(agora: Date = new Date()): Promise<{ linhas: BeneficioLinha[]; resumo: ResumoSubsidio }> {
  const hoje = hojeNoClube(agora)
  const registros = await db.beneficio.findMany({
    orderBy: [{ createdAt: "desc" }],
    include: { aluno: { select: { nome: true, turma: true, mensalidade: true, status: true } } },
  })
  const linhas: BeneficioLinha[] = registros.map((b) => {
    const situacao = situacaoDoBeneficio(b as never, hoje)
    return {
      id: b.id,
      alunoId: b.alunoId,
      alunoNome: b.aluno.nome,
      turma: b.aluno.turma,
      mensalidade: b.aluno.mensalidade,
      alunoAtivo: b.aluno.status === "Ativo",
      tipo: b.tipo as TipoBeneficio,
      modo: b.modo as ModoBeneficio,
      valor: b.valor,
      desconto: beneficioValendo(b as never, hoje) ? descontoDoBeneficio({ modo: b.modo as ModoBeneficio, valor: b.valor }, b.aluno.mensalidade) : 0,
      motivo: b.motivo,
      aprovadoPor: b.aprovadoPor,
      inicio: b.inicio,
      fim: b.fim,
      encerradoEm: b.encerradoEm,
      encerradoMotivo: b.encerradoMotivo,
      situacao,
      diasParaFim: b.fim ? Math.round((new Date(`${b.fim.toISOString().slice(0, 10)}T00:00:00.000Z`).getTime() - new Date(`${hoje}T00:00:00.000Z`).getTime()) / 86_400_000) : null,
    }
  })
  const resumo = resumirSubsidio(
    linhas.filter((l) => l.alunoAtivo && l.desconto > 0).map((l) => ({ alunoId: l.alunoId, tipo: l.tipo, desconto: l.desconto, mensalidade: l.mensalidade })),
  )
  return { linhas, resumo }
}
