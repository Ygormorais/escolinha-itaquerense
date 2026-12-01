import { subDays } from "date-fns"
import { db } from "@/lib/db"
import { carregarAcordos } from "@/lib/acordos-data"
import { carregarCentral } from "@/lib/central-pagamentos"
import { hojeNoClube } from "@/lib/datas-clube"
import {
  itemDaParcela,
  montarFila,
  ordenarFila,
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

/**
 * Fila de cobrança de hoje: quem a secretaria deve procurar, na ordem de prioridade.
 *  - Mensalidade coberta por acordo em dia sai da cobrança comum; perto de cada parcela, o aluno volta como "Parcela do acordo".
 *  - Acordo quebrado devolve as mensalidades à cobrança comum, com o aviso.
 */
export async function carregarFilaDeCobranca(agora: Date = new Date()): Promise<ItemFila[]> {
  const hoje = hojeNoClube(agora)
  const [devedores, acordos] = await Promise.all([carregarCentral(db, agora), carregarAcordos({ apenasAtivos: true }, agora)])

  const cobertasEmDia = new Set<number>()
  const quebrados = new Set<number>()
  for (const a of acordos) {
    if (a.avaliacao.situacao === "em_dia") a.pagamentoIds.forEach((id) => cobertasEmDia.add(id))
    if (a.avaliacao.situacao === "quebrado") quebrados.add(a.alunoId)
  }

  const alunos: AlunoFila[] = devedores.map((d) => ({
    id: d.id,
    nome: d.nome,
    turma: d.turma,
    responsavel: d.responsavel,
    telefone: d.telefone,
    acordoQuebrado: quebrados.has(d.id),
    mensalidades: d.mensalidades
      .filter((m) => !cobertasEmDia.has(m.id))
      .map((m) => ({ id: m.id, mesReferencia: m.mesReferencia, dataVencimento: m.dataVencimento, restante: m.restante })),
  }))

  const ids = [...new Set([...alunos.map((a) => a.id), ...acordos.map((a) => a.alunoId)])]
  const contatos = new Map<number, UltimoContato>()
  if (ids.length > 0) {
    const recentes = await db.contatoCobranca.findMany({
      // Contato antigo só vale se ainda tem retomada combinada pela frente.
      where: { alunoId: { in: ids }, OR: [{ createdAt: { gte: subDays(agora, 120) } }, { proximoContatoEm: { gte: new Date(`${hoje}T00:00:00.000Z`) } }] },
      orderBy: { createdAt: "desc" },
      select: { alunoId: true, resultado: true, proximoContatoEm: true, createdAt: true },
    })
    for (const c of recentes) {
      if (contatos.has(c.alunoId)) continue
      contatos.set(c.alunoId, { criadoEm: c.createdAt, resultado: c.resultado as ResultadoContato, proximoContatoEm: c.proximoContatoEm })
    }
  }

  const fila = montarFila(alunos, contatos, hoje)
  const comCobranca = new Set(fila.map((i) => i.alunoId))
  for (const a of acordos) {
    if (a.avaliacao.situacao !== "em_dia" || !a.avaliacao.proxima || comCobranca.has(a.alunoId)) continue
    const p = a.avaliacao.proxima
    const item = itemDaParcela(
      { id: a.alunoId, nome: a.alunoNome, turma: a.turma, responsavel: a.responsavel, telefone: a.telefone },
      { numero: p.numero, total: a.parcelas.length, vencimento: p.vencimento, aPagar: p.aPagar },
      contatos.get(a.alunoId) ?? null,
      hoje,
    )
    if (item) fila.push(item)
  }
  return ordenarFila(fila)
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
