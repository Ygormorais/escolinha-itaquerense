import type { MesPortal } from "@/lib/portal-mensalidades"

/**
 * Conta da família: tudo o que a família deve, por item e por situação, em uma leitura só.
 * Funções puras; o portal só apresenta.
 */

export type SituacaoItemConta = "atrasado" | "a_vencer"

export type ItemConta = {
  alunoId: number
  alunoNome: string
  mes: string
  situacao: SituacaoItemConta
  /** Quanto falta pagar desta mensalidade. */
  restante: number
  /** AAAA-MM-DD; null se a mensalidade não tem vencimento gravado. */
  vencimento: string | null
  /** Está dentro de um acordo de pagamento ativo. */
  noAcordo: boolean
}

export type ContaFamilia = {
  itens: ItemConta[]
  /** Vencido e fora de acordo: é o que a família precisa resolver agora. */
  atrasado: number
  /** Ainda no prazo e fora de acordo. */
  aVencer: number
  /** O que falta pagar dentro de acordos (cobrado pelas parcelas, não como atraso). */
  emAcordo: number
  /** atrasado + aVencer + emAcordo. */
  total: number
}

function arredondar(n: number): number {
  return Math.round(n * 100) / 100
}

function dia(d: Date | string | null): string | null {
  if (!d) return null
  return (typeof d === "string" ? d : d.toISOString()).slice(0, 10)
}

export function montarConta(alunos: { id: number; nome: string; meses: Pick<MesPortal, "mes" | "situacao" | "restante" | "dataVencimento" | "noAcordo">[] }[], hoje: string): ContaFamilia {
  const itens: ItemConta[] = []
  for (const aluno of alunos) {
    for (const m of aluno.meses) {
      if (m.situacao === "pago" || m.situacao === "nao_gerada" || m.restante <= 0) continue
      const vencimento = dia(m.dataVencimento)
      // "Pago em parte" vence como qualquer outra: depende só da data.
      const vencida = vencimento !== null && vencimento < hoje
      itens.push({
        alunoId: aluno.id,
        alunoNome: aluno.nome,
        mes: m.mes,
        situacao: vencida ? "atrasado" : "a_vencer",
        restante: arredondar(m.restante),
        vencimento,
        noAcordo: m.noAcordo,
      })
    }
  }
  itens.sort((a, b) => Number(a.noAcordo) - Number(b.noAcordo) || (a.vencimento ?? "9999").localeCompare(b.vencimento ?? "9999") || a.alunoNome.localeCompare(b.alunoNome, "pt-BR"))
  const soma = (f: (i: ItemConta) => boolean) => arredondar(itens.filter(f).reduce((s, i) => s + i.restante, 0))
  return {
    itens,
    atrasado: soma((i) => !i.noAcordo && i.situacao === "atrasado"),
    aVencer: soma((i) => !i.noAcordo && i.situacao === "a_vencer"),
    emAcordo: soma((i) => i.noAcordo),
    total: soma(() => true),
  }
}

export type ParcelaPortal = { numero: number; vencimento: string; valor: number; quitada: boolean }

/** Parcelas com a marca de quitada, a partir de quantas já foram cobertas pelo que foi pago. */
export function marcarParcelas(parcelas: { numero: number; vencimento: string; valor: number }[], quitadas: number): ParcelaPortal[] {
  return [...parcelas].sort((a, b) => a.numero - b.numero).map((p, i) => ({ ...p, quitada: i < quitadas }))
}
