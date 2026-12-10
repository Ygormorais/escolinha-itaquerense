"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { requireAuth } from "@/lib/auth"
import { db } from "@/lib/db"
import { hojeNoClube } from "@/lib/datas-clube"
import { acordoSchema, avaliarAcordo, gerarParcelas, type EntradaAcordo } from "@/lib/acordos"
import { restanteDoPagamento } from "@/lib/valor-devido"
import { registrarLog } from "./log"

export type ResultadoAcordo = { success: true } | { error: string }

class ConflitoDeAcordo extends Error {}

const meiaNoiteUtc = (dia: string) => new Date(`${dia}T00:00:00.000Z`)
const arredondar = (n: number) => Math.round(n * 100) / 100

function revalidar() {
  revalidatePath("/pagamentos/acordos")
  revalidatePath("/pagamentos/cobranca")
  revalidatePath("/pagamentos")
  revalidatePath("/responsavel/mensalidades")
}

/**
 * Cria o acordo: as mensalidades escolhidas passam a ser cobradas pelas parcelas combinadas.
 * Uma mensalidade só entra em um acordo por vez; se o acordo anterior já foi quebrado, ele é cancelado
 * e substituído por este. Acordo em dia não pode ser trocado por outro.
 */
export async function criarAcordo(input: EntradaAcordo): Promise<ResultadoAcordo> {
  const { user } = await requireAuth(["admin", "secretaria"])
  const parsed = acordoSchema.safeParse(input)
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Confira os dados do acordo." }
  const d = parsed.data
  const hoje = hojeNoClube()
  if (d.primeiroVencimento < hoje) return { error: "A primeira parcela não pode estar no passado." }

  const ids = [...new Set(d.pagamentoIds)]
  const pagamentos = await db.pagamento.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      alunoId: true,
      mesReferencia: true,
      dataPagamento: true,
      valorDevido: true,
      valorRecebido: true,
      aluno: { select: { nome: true, mensalidade: true, desconto: true } },
      acordoItens: { where: { acordo: { status: "ativo" } }, select: { acordoId: true } },
    },
  })
  if (pagamentos.length !== ids.length) return { error: "Alguma mensalidade não foi encontrada." }
  if (pagamentos.some((p) => p.alunoId !== d.alunoId)) return { error: "As mensalidades precisam ser do mesmo aluno." }
  if (pagamentos.some((p) => p.dataPagamento)) return { error: "Uma das mensalidades já está paga." }

  const restantes = pagamentos.map((p) => ({ p, restante: arredondar(restanteDoPagamento(p)) }))
  if (restantes.some((r) => r.restante <= 0)) return { error: "Uma das mensalidades não tem valor a pagar." }
  const total = arredondar(restantes.reduce((s, r) => s + r.restante, 0))
  if (total < d.parcelas * 0.01) return { error: "O total é pequeno demais para essa quantidade de parcelas." }

  // Acordos ativos que já cobrem alguma dessas mensalidades.
  const acordosAtivos = [...new Set(pagamentos.flatMap((p) => p.acordoItens.map((i) => i.acordoId)))]
  const substituir: number[] = []
  if (acordosAtivos.length > 0) {
    const existentes = await db.acordoPagamento.findMany({
      where: { id: { in: acordosAtivos } },
      include: {
        parcelas: true,
        itens: { include: { pagamento: { select: { dataPagamento: true, valorDevido: true, valorRecebido: true, aluno: { select: { mensalidade: true, desconto: true } } } } } },
      },
    })
    for (const a of existentes) {
      const restante = a.itens.reduce((s, i) => s + (i.pagamento.dataPagamento ? 0 : restanteDoPagamento(i.pagamento)), 0)
      const situacao = avaliarAcordo(
        { total: a.total, status: a.status, parcelas: a.parcelas.map((p) => ({ numero: p.numero, vencimento: p.vencimento.toISOString().slice(0, 10), valor: p.valor })) },
        restante,
        hoje,
      ).situacao
      if (situacao === "em_dia") return { error: "Uma dessas mensalidades já está em um acordo em dia. Cancele o acordo antes de fazer outro." }
      substituir.push(a.id)
    }
  }

  const plano = gerarParcelas({ total, parcelas: d.parcelas, primeiroVencimento: d.primeiroVencimento, intervalo: d.intervalo })
  const nomeAluno = pagamentos[0].aluno.nome

  try {
    await db.$transaction(async (tx) => {
    // Confere de novo dentro da transação: outra sessão pode ter coberto essas mensalidades depois da checagem acima.
    const jaCobertas = await tx.acordoItem.count({ where: { pagamentoId: { in: ids }, acordo: { status: "ativo", id: { notIn: substituir } } } })
    if (jaCobertas > 0) throw new ConflitoDeAcordo()
    if (substituir.length > 0) {
      await tx.acordoPagamento.updateMany({ where: { id: { in: substituir } }, data: { status: "cancelado", canceladoEm: new Date() } })
    }
    await tx.acordoPagamento.create({
      data: {
        alunoId: d.alunoId,
        total,
        observacao: d.observacao || (substituir.length > 0 ? "Substitui um acordo não cumprido" : null),
        criadoPor: user,
        itens: { create: restantes.map((r) => ({ pagamentoId: r.p.id, restanteNoAcordo: r.restante })) },
        parcelas: { create: plano.map((p) => ({ numero: p.numero, vencimento: meiaNoiteUtc(p.vencimento), valor: p.valor })) },
      },
    })
    // O combinado entra no histórico de contatos: a fila só volta a procurar perto da primeira parcela.
    await tx.contatoCobranca.create({
      data: {
        alunoId: d.alunoId,
        canal: "outro",
        resultado: "prometeu",
        observacao: `Acordo em ${plano.length} ${plano.length === 1 ? "parcela" : "parcelas"}`,
        proximoContatoEm: meiaNoiteUtc(d.primeiroVencimento),
        criadoPor: user,
      },
    })
    })
  } catch (e) {
    if (e instanceof ConflitoDeAcordo) return { error: "Outra pessoa acabou de fazer um acordo para uma dessas mensalidades. Recarregue a página." }
    throw e
  }

  void registrarLog("acordo_criado", `Acordo de pagamento — ${nomeAluno}: ${plano.length}x, total ${total.toFixed(2)}`, { alunoId: d.alunoId, parcelas: plano.length, total })
  revalidar()
  return { success: true }
}

const cancelarSchema = z.object({
  id: z.number().int().positive(),
  motivo: z.string().trim().max(300, "O motivo pode ter até 300 caracteres.").optional(),
})

/** Cancela o acordo; as mensalidades voltam à cobrança comum. */
export async function cancelarAcordo(input: z.input<typeof cancelarSchema>): Promise<ResultadoAcordo> {
  const { user } = await requireAuth(["admin", "secretaria"])
  const parsed = cancelarSchema.safeParse(input)
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." }
  const acordo = await db.acordoPagamento.findUnique({ where: { id: parsed.data.id }, include: { aluno: { select: { nome: true } } } })
  if (!acordo) return { error: "Acordo não encontrado." }
  if (acordo.status === "cancelado") return { error: "Este acordo já foi cancelado." }

  await db.acordoPagamento.update({
    where: { id: acordo.id },
    data: { status: "cancelado", canceladoEm: new Date(), ...(parsed.data.motivo ? { observacao: [acordo.observacao, `Cancelado: ${parsed.data.motivo}`].filter(Boolean).join(" · ") } : {}) },
  })
  void registrarLog("acordo_cancelado", `Acordo cancelado — ${acordo.aluno.nome} (por ${user})`, { alunoId: acordo.alunoId, acordoId: acordo.id })
  revalidar()
  return { success: true }
}
