import { redirect } from "next/navigation"
import { db } from "@/lib/db"
import { getResponsavelSession } from "@/lib/responsavel-session"
import { getConfig } from "@/lib/config"
import { carregarAcordos } from "@/lib/acordos-data"
import { beneficioValendo, descontoDoBeneficio, descreverBeneficio, ROTULO_TIPO, type ModoBeneficio, type TipoBeneficio } from "@/lib/beneficios"
import { hojeNoClube } from "@/lib/datas-clube"
import { marcarParcelas, montarConta } from "@/lib/conta-familia"
import { montarMesesDoAluno } from "@/lib/portal-mensalidades"
import { MensalidadesClient } from "./mensalidades-client"

export const metadata = { title: "Mensalidades — Escolinha Itaquerense" }

export default async function MensalidadesPage() {
  const session = await getResponsavelSession()
  if (!session.authenticated || session.responsavelId == null) redirect("/responsavel/login")

  const agora = new Date()
  const ano = agora.getFullYear()

  const responsavel = await db.responsavel.findUnique({
    where: { id: session.responsavelId },
    select: {
      nome: true,
      alunos: {
        where: { status: "Ativo" },
        orderBy: { nome: "asc" },
        select: {
          id: true,
          nome: true,
          turma: true,
          mensalidade: true,
          desconto: true,
          pagamentos: {
            // Ano atual + qualquer mensalidade antiga ainda em aberto — evita payload histórico
            where: { OR: [{ mesReferencia: { gte: `${ano}-01` } }, { dataPagamento: null }] },
            select: {
              id: true,
              mesReferencia: true,
              dataVencimento: true,
              dataPagamento: true,
              valorRecebido: true,
              valorDevido: true,
              formaPagamento: true,
              recibos: {
                where: { canceladoAt: null },
                select: { id: true, numero: true, valor: true, dataPagamento: true },
              },
            },
          },
        },
      },
    },
  })

  if (!responsavel) redirect("/responsavel/login")

  const alunoIds = responsavel.alunos.map((a) => a.id)
  const hoje = hojeNoClube(agora)
  const config = getConfig()
  const [acordosTodos, beneficios] = await Promise.all([
    alunoIds.length > 0 ? carregarAcordos({ apenasAtivos: true, alunoIds }, agora) : Promise.resolve([]),
    alunoIds.length > 0 ? db.beneficio.findMany({ where: { alunoId: { in: alunoIds }, encerradoEm: null }, select: { alunoId: true, tipo: true, modo: true, valor: true, inicio: true, fim: true, encerradoEm: true } }) : Promise.resolve([]),
  ])
  const acordos = acordosTodos.filter((a) => a.avaliacao.situacao === "em_dia" || a.avaliacao.situacao === "quebrado")
  const cobertas = new Set(acordos.filter((a) => a.avaliacao.situacao === "em_dia").flatMap((a) => a.pagamentoIds))

  const alunos = responsavel.alunos.map((a) => ({
    id: a.id,
    nome: a.nome,
    turma: a.turma,
    mensalidade: a.mensalidade,
    desconto: a.desconto,
    meses: montarMesesDoAluno(a, a.pagamentos, ano, agora, cobertas),
    beneficios: beneficios
      .filter((b) => b.alunoId === a.id && beneficioValendo(b, hoje))
      .map((b) => ({
        rotulo: ROTULO_TIPO[b.tipo as TipoBeneficio] ?? "Desconto",
        descricao: descreverBeneficio({ modo: b.modo as ModoBeneficio, valor: b.valor }),
        abate: descontoDoBeneficio({ modo: b.modo as ModoBeneficio, valor: b.valor }, a.mensalidade),
        ate: b.fim ? b.fim.toISOString().slice(0, 10) : null,
      })),
  }))

  const conta = montarConta(alunos, hoje)
  const acordosPortal = acordos.map((a) => ({
    id: a.id,
    alunoId: a.alunoId,
    alunoNome: a.alunoNome,
    situacao: a.avaliacao.situacao as "em_dia" | "quebrado",
    total: a.total,
    pago: a.avaliacao.pago,
    restante: a.avaliacao.restante,
    emFalta: a.avaliacao.emFalta,
    parcelas: marcarParcelas(a.parcelas, a.avaliacao.parcelasQuitadas),
    proxima: a.avaliacao.proxima ? { numero: a.avaliacao.proxima.numero, vencimento: a.avaliacao.proxima.vencimento, aPagar: a.avaliacao.proxima.aPagar, diasParaVencer: a.avaliacao.proxima.diasParaVencer } : null,
  }))

  return (
    <MensalidadesClient
      responsavelNome={responsavel.nome}
      ano={ano}
      alunos={alunos}
      conta={conta}
      acordos={acordosPortal}
      pix={config.chavePix}
      whatsapp={config.whatsapp}
      clube={config.nome}
    />
  )
}
