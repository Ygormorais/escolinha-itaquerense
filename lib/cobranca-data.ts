import { subDays } from "date-fns"
import { db } from "@/lib/db"
import { carregarCentral } from "@/lib/central-pagamentos"
import { hojeNoClube } from "@/lib/datas-clube"
import {
  montarFila,
  type AlunoFila,
  type ItemFila,
  type ResultadoContato,
  type UltimoContato,
} from "@/lib/regua-cobranca"

export type HistoricoContato = {
  id: number
  canal: string
  resultado: ResultadoContato
  observacao: string | null
  criadoPor: string
  criadoEm: Date
}

/** Fila de cobrança de hoje: quem a secretaria deve procurar, na ordem de prioridade. */
export async function carregarFilaDeCobranca(agora: Date = new Date()): Promise<ItemFila[]> {
  const devedores = await carregarCentral(db, agora)
  const alunos: AlunoFila[] = devedores.map((d) => ({
    id: d.id,
    nome: d.nome,
    turma: d.turma,
    responsavel: d.responsavel,
    telefone: d.telefone,
    mensalidades: d.mensalidades.map((m) => ({ mesReferencia: m.mesReferencia, dataVencimento: m.dataVencimento, restante: m.restante })),
  }))
  const ids = alunos.map((a) => a.id)
  const contatos = new Map<number, UltimoContato>()
  if (ids.length > 0) {
    const recentes = await db.contatoCobranca.findMany({
      // Contato antigo só vale se ainda tem retomada combinada pela frente.
      where: { alunoId: { in: ids }, OR: [{ createdAt: { gte: subDays(agora, 120) } }, { proximoContatoEm: { gte: new Date(`${hojeNoClube(agora)}T00:00:00.000Z`) } }] },
      orderBy: { createdAt: "desc" },
      select: { alunoId: true, resultado: true, proximoContatoEm: true, createdAt: true },
    })
    for (const c of recentes) {
      if (contatos.has(c.alunoId)) continue
      contatos.set(c.alunoId, { criadoEm: c.createdAt, resultado: c.resultado as ResultadoContato, proximoContatoEm: c.proximoContatoEm })
    }
  }
  return montarFila(alunos, contatos, hojeNoClube(agora))
}

/** Últimos contatos de um aluno, do mais recente para o mais antigo. */
export async function carregarHistoricoDeContatos(alunoId: number, limite = 10): Promise<HistoricoContato[]> {
  const linhas = await db.contatoCobranca.findMany({
    where: { alunoId },
    orderBy: { createdAt: "desc" },
    take: limite,
    select: { id: true, canal: true, resultado: true, observacao: true, criadoPor: true, createdAt: true },
  })
  return linhas.map((l) => ({
    id: l.id,
    canal: l.canal,
    resultado: l.resultado as ResultadoContato,
    observacao: l.observacao,
    criadoPor: l.criadoPor,
    criadoEm: l.createdAt,
  }))
}
