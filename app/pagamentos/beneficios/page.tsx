import { PAGINA_ADMIN } from "@/components/layout/pagina"
import { PageHeader } from "@/components/layout/page-header"
import { requireAuth } from "@/lib/auth"
import { db } from "@/lib/db"
import { carregarBeneficios, reconciliarDescontos } from "@/lib/beneficios-data"
import { BeneficiosClient, type BeneficioCliente } from "./beneficios-client"

export const metadata = { title: "Bolsas e descontos — Escolinha Itaquerense" }

export default async function BeneficiosPage() {
  await requireAuth(["admin"])
  // Antes de mostrar: descontos antigos ganham registro e benefícios vencidos deixam de valer.
  await reconciliarDescontos()
  const [{ linhas, resumo }, alunos] = await Promise.all([
    carregarBeneficios(),
    db.aluno.findMany({ where: { status: "Ativo" }, select: { id: true, nome: true, turma: true, mensalidade: true }, orderBy: { nome: "asc" } }),
  ])

  const itens: BeneficioCliente[] = linhas.map((l) => ({
    id: l.id,
    alunoId: l.alunoId,
    alunoNome: l.alunoNome,
    turma: l.turma,
    alunoAtivo: l.alunoAtivo,
    tipo: l.tipo,
    modo: l.modo,
    valor: l.valor,
    desconto: l.desconto,
    mensalidade: l.mensalidade,
    motivo: l.motivo,
    aprovadoPor: l.aprovadoPor,
    inicio: l.inicio.toISOString().slice(0, 10),
    fim: l.fim ? l.fim.toISOString().slice(0, 10) : null,
    encerradoMotivo: l.encerradoMotivo,
    situacao: l.situacao,
    diasParaFim: l.diasParaFim,
  }))

  return (
    <div data-page="beneficios" className={PAGINA_ADMIN}>
      <PageHeader
        title="Bolsas e descontos"
        description="Quem recebe bolsa ou desconto, por quê, até quando e quanto a escolinha subsidia por mês."
      />
      <BeneficiosClient itens={itens} resumo={resumo} alunos={alunos} />
    </div>
  )
}
