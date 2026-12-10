import { beforeEach, describe, expect, it, vi } from "vitest"

const tx = {
  acordoItem: { count: vi.fn() },
  acordoPagamento: { create: vi.fn(), updateMany: vi.fn() },
  contatoCobranca: { create: vi.fn() },
}

vi.mock("@/lib/db", () => ({
  db: {
    pagamento: { findMany: vi.fn() },
    acordoPagamento: { findMany: vi.fn() },
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  },
}))
vi.mock("@/lib/auth", () => ({ requireAuth: vi.fn().mockResolvedValue({ user: "secretaria", role: "secretaria" }) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/app/actions/log", () => ({ registrarLog: vi.fn() }))
vi.mock("@/lib/datas-clube", () => ({ hojeNoClube: () => "2026-12-10" }))

import { criarAcordo } from "@/app/actions/acordos"
import { db } from "@/lib/db"

const m = db as unknown as {
  pagamento: { findMany: ReturnType<typeof vi.fn> }
}

const pagamento = (id: number) => ({
  id,
  alunoId: 1,
  mesReferencia: "2026-10",
  dataPagamento: null,
  valorDevido: 150,
  valorRecebido: null,
  aluno: { nome: "Pedro", mensalidade: 150, desconto: 0 },
  acordoItens: [],
})

const entrada = { alunoId: 1, pagamentoIds: [10], parcelas: 3, primeiroVencimento: "2026-12-15", intervalo: "mensal" as const }

beforeEach(() => {
  vi.clearAllMocks()
  m.pagamento.findMany.mockResolvedValue([pagamento(10)])
  tx.acordoItem.count.mockResolvedValue(0)
  tx.acordoPagamento.create.mockResolvedValue({})
  tx.contatoCobranca.create.mockResolvedValue({})
})

describe("criarAcordo", () => {
  it("cria o acordo com parcelas que somam o total e registra a promessa", async () => {
    const r = await criarAcordo(entrada)
    expect(r).toEqual({ success: true })
    const dados = tx.acordoPagamento.create.mock.calls[0][0].data
    expect(dados.total).toBe(150)
    expect(dados.parcelas.create.map((p: { valor: number }) => p.valor)).toEqual([50, 50, 50])
    expect(tx.contatoCobranca.create.mock.calls[0][0].data.resultado).toBe("prometeu")
  })

  it("recusa se outra sessão cobriu a mensalidade entre a checagem e a gravação", async () => {
    tx.acordoItem.count.mockResolvedValue(1)
    const r = await criarAcordo(entrada)
    expect(r).toEqual({ error: "Outra pessoa acabou de fazer um acordo para uma dessas mensalidades. Recarregue a página." })
    expect(tx.acordoPagamento.create).not.toHaveBeenCalled()
  })

  it("recusa primeira parcela no passado, mensalidade paga e mensalidade de outro aluno", async () => {
    expect(await criarAcordo({ ...entrada, primeiroVencimento: "2026-12-09" })).toEqual({ error: "A primeira parcela não pode estar no passado." })
    m.pagamento.findMany.mockResolvedValue([{ ...pagamento(10), dataPagamento: new Date() }])
    expect(await criarAcordo(entrada)).toEqual({ error: "Uma das mensalidades já está paga." })
    m.pagamento.findMany.mockResolvedValue([{ ...pagamento(10), alunoId: 2 }])
    expect(await criarAcordo(entrada)).toEqual({ error: "As mensalidades precisam ser do mesmo aluno." })
  })
})
