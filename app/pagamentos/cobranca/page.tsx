import { PAGINA_ADMIN } from "@/components/layout/pagina"
import { PageHeader } from "@/components/layout/page-header"
import { requireAuth } from "@/lib/auth"
import { getConfig } from "@/lib/config"
import { carregarFilaDeCobranca } from "@/lib/cobranca-data"
import { linkWhatsappDaFila, mensagemDaEtapa } from "@/lib/regua-cobranca"
import { formatMoney } from "@/lib/utils"
import { FilaCobrancaClient, type ItemFilaCliente } from "./fila-cobranca-client"

export const metadata = { title: "Cobrança do dia — Escolinha Itaquerense" }

export default async function CobrancaDoDiaPage() {
  await requireAuth(["admin", "secretaria"])
  const config = getConfig()
  const fila = await carregarFilaDeCobranca()
  // Se o clube personalizou a cobrança em Configurações, esse texto vale nas etapas de atraso
  // (o lembrete antes do vencimento mantém o texto próprio).
  const personalizado = config.modelosMensagem?.cobranca?.trim()
  const modelosConfigurados = personalizado ? { atraso_leve: personalizado, atraso_medio: personalizado, atraso_grave: personalizado } : null

  const itens: ItemFilaCliente[] = fila.map((item) => {
    const mensagem = mensagemDaEtapa(item, { clube: config.nome, pix: config.chavePix, valorFormatado: formatMoney(item.totalRestante), modelos: modelosConfigurados })
    return {
      alunoId: item.alunoId,
      nome: item.nome,
      turma: item.turma,
      responsavel: item.responsavel,
      etapa: item.etapa,
      diasAtraso: item.diasAtraso,
      totalRestante: item.totalRestante,
      meses: item.meses,
      paraHoje: item.paraHoje,
      motivo: item.motivo,
      ultimoContato: item.ultimoContato
        ? { resultado: item.ultimoContato.resultado, em: new Date(item.ultimoContato.criadoEm).toISOString() }
        : null,
      whatsappHref: linkWhatsappDaFila(item.telefone, mensagem),
      emAberto: item.emAberto,
      acordoQuebrado: item.acordoQuebrado,
    }
  })

  return (
    <div data-page="cobranca-do-dia" className={PAGINA_ADMIN}>
      <PageHeader
        title="Cobrança do dia"
        description="Quem procurar hoje, em que tom e o que já foi combinado. Abra o WhatsApp com a mensagem pronta e registre o resultado."
      />
      <FilaCobrancaClient itens={itens} />
    </div>
  )
}
