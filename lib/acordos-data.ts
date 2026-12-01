import { db } from "@/lib/db"
import { hojeNoClube } from "@/lib/datas-clube"
import { restanteDoPagamento } from "@/lib/valor-devido"
import { avaliarAcordo, type AvaliacaoAcordo, type ParcelaPlano } from "@/lib/acordos"

export type AcordoCompleto = {
  id: number
  alunoId: number
  alunoNome: string
  turma: string
  responsavel: string
  telefone: string
  total: number
  status: string
  observacao: string | null
  criadoPor: string
  criadoEm: Date
  canceladoEm: Date | null
  parcelas: ParcelaPlano[]
  /** Mensalidades cobertas, com o que ainda falta de cada uma. */
  mensalidades: { id: number; mesReferencia: string; restante: number }[]
  avaliacao: AvaliacaoAcordo
  /** Ids de mensalidade cobertos (para tirar da cobrança comum). */
  pagamentoIds: number[]
}

const dia = (d: Date) => d.toISOString().slice(0, 10)

/** Acordos (todos os status) com a situação calculada pelas mensalidades que cobrem. */
export async function carregarAcordos(opcoes: { apenasAtivos?: boolean; alunoId?: number; alunoIds?: number[] } = {}, agora: Date = new Date()): Promise<AcordoCompleto[]> {
  const hoje = hojeNoClube(agora)
  const registros = await db.acordoPagamento.findMany({
    where: { ...(opcoes.apenasAtivos ? { status: "ativo" } : {}), ...(opcoes.alunoId ? { alunoId: opcoes.alunoId } : {}), ...(opcoes.alunoIds ? { alunoId: { in: opcoes.alunoIds } } : {}) },
    orderBy: { createdAt: "desc" },
    include: {
      aluno: { select: { nome: true, turma: true, responsavel: true, telefone: true, responsavelRef: { select: { nome: true } } } },
      parcelas: { orderBy: { numero: "asc" } },
      itens: { include: { pagamento: { select: { id: true, mesReferencia: true, dataPagamento: true, valorDevido: true, valorRecebido: true, aluno: { select: { mensalidade: true, desconto: true } } } } } },
    },
  })
  return registros.map((a) => {
    const mensalidades = a.itens.map((i) => ({
      id: i.pagamento.id,
      mesReferencia: i.pagamento.mesReferencia,
      restante: i.pagamento.dataPagamento ? 0 : Math.round(restanteDoPagamento(i.pagamento) * 100) / 100,
    }))
    const parcelas = a.parcelas.map((p) => ({ numero: p.numero, vencimento: dia(p.vencimento), valor: p.valor }))
    const restante = mensalidades.reduce((s, m) => s + m.restante, 0)
    return {
      id: a.id,
      alunoId: a.alunoId,
      alunoNome: a.aluno.nome,
      turma: a.aluno.turma,
      responsavel: a.aluno.responsavelRef?.nome ?? a.aluno.responsavel,
      telefone: a.aluno.telefone,
      total: a.total,
      status: a.status,
      observacao: a.observacao,
      criadoPor: a.criadoPor,
      criadoEm: a.createdAt,
      canceladoEm: a.canceladoEm,
      parcelas,
      mensalidades,
      avaliacao: avaliarAcordo({ total: a.total, status: a.status, parcelas }, restante, hoje),
      pagamentoIds: mensalidades.map((m) => m.id),
    }
  })
}
