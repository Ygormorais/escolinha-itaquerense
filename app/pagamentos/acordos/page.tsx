import { PAGINA_ADMIN } from "@/components/layout/pagina"
import { PageHeader } from "@/components/layout/page-header"
import { requireAuth } from "@/lib/auth"
import { carregarAcordos } from "@/lib/acordos-data"
import { AcordosClient, type AcordoCliente } from "./acordos-client"

export const metadata = { title: "Acordos de pagamento — Escolinha Itaquerense" }

export default async function AcordosPage() {
  await requireAuth(["admin", "secretaria"])
  const acordos = await carregarAcordos()
  const itens: AcordoCliente[] = acordos.map((a) => ({
    id: a.id,
    alunoId: a.alunoId,
    alunoNome: a.alunoNome,
    turma: a.turma,
    responsavel: a.responsavel,
    total: a.total,
    observacao: a.observacao,
    criadoPor: a.criadoPor,
    criadoEm: a.criadoEm.toISOString().slice(0, 10),
    parcelas: a.parcelas,
    mensalidades: a.mensalidades.map((m) => m.mesReferencia),
    situacao: a.avaliacao.situacao,
    pago: a.avaliacao.pago,
    restante: a.avaliacao.restante,
    emFalta: a.avaliacao.emFalta,
    parcelasQuitadas: a.avaliacao.parcelasQuitadas,
    proxima: a.avaliacao.proxima,
  }))

  return (
    <div data-page="acordos" className={PAGINA_ADMIN}>
      <PageHeader
        title="Acordos de pagamento"
        description="Famílias que combinaram pagar o atraso em parcelas: quanto já pagaram, a próxima parcela e quem não cumpriu."
      />
      <AcordosClient itens={itens} />
    </div>
  )
}
