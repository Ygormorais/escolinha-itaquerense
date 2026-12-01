import { describe, it, expect, beforeEach, vi } from "vitest"

vi.mock("@/lib/db", () => {
  const db = {
    pagamento: {
      update: vi.fn(),
      updateMany: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      createMany: vi.fn(),
      delete: vi.fn(),
    },
    aluno: { findMany: vi.fn() },
    $transaction: vi.fn((fns: Promise<unknown>[]) => Promise.all(fns)),
  }
  return { db }
})

vi.mock("@/lib/beneficios-data", () => ({ reconciliarDescontos: vi.fn().mockResolvedValue(0) }))

vi.mock("@/lib/auth", () => ({
  requireAuth: vi.fn().mockResolvedValue({ user: "secretaria", role: "secretaria" }),
}))

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

vi.mock("@/app/actions/log", () => ({ registrarLog: vi.fn() }))

vi.mock("@/lib/baixa", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/baixa")>()),
  emitirReciboSeguro: vi.fn().mockResolvedValue({ id: 1, numero: "REC-1", codigoVerificacao: "COD1" }),
  cancelarRecibosDoPagamento: vi.fn().mockResolvedValue(1),
  encerrarCobrancaAtiva: vi.fn().mockResolvedValue(undefined),
}))

vi.mock("@/app/actions/cobranca", () => ({
  cancelarCobranca: vi.fn().mockResolvedValue({ success: true }),
}))

import {
  registrarPagamento,
  registrarBaixa,
  registrarPagamentosLote,
  gerarMensalidadesMes,
  deletePagamento,
  marcarComoPago,
} from "@/app/actions/pagamentos"
import { db } from "@/lib/db"
import { cancelarCobranca } from "@/app/actions/cobranca"
import { cancelarRecibosDoPagamento, emitirReciboSeguro, encerrarCobrancaAtiva } from "@/lib/baixa"

const m = db as unknown as {
  pagamento: {
    update: ReturnType<typeof vi.fn>
    updateMany: ReturnType<typeof vi.fn>
    findUnique: ReturnType<typeof vi.fn>
    findMany: ReturnType<typeof vi.fn>
    createMany: ReturnType<typeof vi.fn>
    delete: ReturnType<typeof vi.fn>
  }
  aluno: { findMany: ReturnType<typeof vi.fn> }
}

beforeEach(() => {
  vi.clearAllMocks()
  m.pagamento.update.mockResolvedValue({})
  m.pagamento.updateMany.mockResolvedValue({ count: 1 })
  // Mensalidade em aberto de R$ 200 (sem desconto nem baixa anterior).
  m.pagamento.findUnique.mockResolvedValue({
    id: 5, mesReferencia: "Junho/2026", dataPagamento: null, valorRecebido: null, valorDevido: 200, observacoes: null, externalId: null,
    aluno: { nome: "Aluno A", mensalidade: 200, desconto: 0 },
  })
  m.pagamento.findMany.mockResolvedValue([])
  m.pagamento.createMany.mockResolvedValue({ count: 0 })
  m.pagamento.delete.mockResolvedValue({})
  m.aluno.findMany.mockResolvedValue([])
})

describe("registrarPagamento", () => {
  it("atualiza o pagamento e retorna sucesso", async () => {
    const res = await registrarPagamento(5, {
      dataPagamento: "2026-06-10",
      formaPagamento: "PIX",
      valorRecebido: 200,
    })
    expect(res).toMatchObject({ success: true })
    const data = m.pagamento.updateMany.mock.calls[0][0].data
    expect(data).toMatchObject({
      formaPagamento: "PIX",
      valorRecebido: 200,
      canalPrevisto: "PIX",
      statusCobranca: "pago",
    })
    expect(data.dataPagamento).toBeInstanceOf(Date)
  })

  it("retorna erro amigável quando o update falha", async () => {
    m.pagamento.updateMany.mockRejectedValueOnce(new Error("constraint"))
    const res = await registrarPagamento(5, { dataPagamento: "2026-06-10", formaPagamento: "PIX", valorRecebido: 200 })
    expect(res).toEqual({ error: "constraint" })
  })
})

describe("marcarComoPago", () => {
  it("rejeita valor inválido (<= 0) sem tocar no banco", async () => {
    const res = await marcarComoPago(5, {
      dataPagamento: "2026-06-10",
      formaPagamento: "PIX",
      valorRecebido: 0,
    })
    expect(res).toEqual({ error: "Valor inválido" })
    expect(m.pagamento.updateMany).not.toHaveBeenCalled()
  })

  it("rejeita valor não-finito (NaN) sem tocar no banco", async () => {
    const res = await marcarComoPago(5, {
      dataPagamento: "2026-06-10",
      formaPagamento: "PIX",
      valorRecebido: Number.NaN,
    })
    expect(res).toEqual({ error: "Valor inválido" })
    expect(m.pagamento.updateMany).not.toHaveBeenCalled()
  })

  it("registra quando o valor é válido", async () => {
    const res = await marcarComoPago(5, {
      dataPagamento: "2026-06-10",
      formaPagamento: "PIX",
      valorRecebido: 200,
    })
    expect(res).toMatchObject({ success: true })
    expect(m.pagamento.updateMany.mock.calls[0][0].data.valorRecebido).toBe(200)
    expect(m.pagamento.updateMany.mock.calls[0][0].data.canalPrevisto).toBe("PIX")
    expect(m.pagamento.updateMany.mock.calls[0][0].data.statusCobranca).toBe("pago")
  })
})

describe("registrarPagamentosLote", () => {
  it("usa o valor devido (com desconto) de cada mensalidade como valor recebido", async () => {
    m.pagamento.findMany.mockResolvedValue([
      { id: 1, dataPagamento: null, valorDevido: 150, aluno: { nome: "A", mensalidade: 180, desconto: 30 } },
      { id: 2, dataPagamento: null, valorDevido: null, aluno: { nome: "B", mensalidade: 220, desconto: 0 } },
    ])
    const res = await registrarPagamentosLote([1, 2], { dataPagamento: "2026-06-10", formaPagamento: "Dinheiro" })
    expect(res).toMatchObject({ atualizados: 2 })
    expect(m.pagamento.updateMany).toHaveBeenCalledTimes(2)
    expect(m.pagamento.updateMany.mock.calls[0][0].data.valorRecebido).toBe(150)
    expect(m.pagamento.updateMany.mock.calls[1][0].data.valorRecebido).toBe(220)
    expect(m.pagamento.updateMany.mock.calls[0][0].data.canalPrevisto).toBe("Dinheiro")
    expect(m.pagamento.updateMany.mock.calls[0][0].data.statusCobranca).toBe("pago")
  })

  it("pula pagamentos que já estão pagos, sem quebrar o resto do lote (trava server-side)", async () => {
    m.pagamento.findMany.mockResolvedValue([
      { id: 1, dataPagamento: new Date("2026-05-01"), aluno: { nome: "A", mensalidade: 150 } },
      { id: 2, dataPagamento: null, aluno: { nome: "B", mensalidade: 220 } },
    ])
    const res = await registrarPagamentosLote([1, 2], { dataPagamento: "2026-06-10", formaPagamento: "Dinheiro" })
    expect(res).toMatchObject({ atualizados: 1 })
    expect(m.pagamento.updateMany).toHaveBeenCalledTimes(1)
    expect(m.pagamento.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 2, dataPagamento: null } })
    )
  })

  it("inclui dataPagamento: null no where do updateMany (trava contra corrida)", async () => {
    m.pagamento.findMany.mockResolvedValue([
      { id: 1, dataPagamento: null, aluno: { nome: "A", mensalidade: 150 } },
    ])
    await registrarPagamentosLote([1], { dataPagamento: "2026-06-10", formaPagamento: "Dinheiro" })
    expect(m.pagamento.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 1, dataPagamento: null } })
    )
  })

  it("conta como não atualizado quando o updateMany afeta 0 linhas (pagamento baixado entre a consulta e o update)", async () => {
    m.pagamento.findMany.mockResolvedValue([
      { id: 1, dataPagamento: null, aluno: { nome: "A", mensalidade: 150 } },
      { id: 2, dataPagamento: null, aluno: { nome: "B", mensalidade: 220 } },
    ])
    m.pagamento.updateMany
      .mockResolvedValueOnce({ count: 0 })
      .mockResolvedValueOnce({ count: 1 })
    const res = await registrarPagamentosLote([1, 2], { dataPagamento: "2026-06-10", formaPagamento: "Dinheiro" })
    expect(res).toMatchObject({ atualizados: 1 })
  })
})

describe("gerarMensalidadesMes", () => {
  it("cria mensalidades só para alunos ativos sem pagamento no mês", async () => {
    m.aluno.findMany.mockResolvedValue([{ id: 1 }, { id: 2 }, { id: 3 }])
    m.pagamento.findMany.mockResolvedValue([{ alunoId: 2 }]) // já tem pagamento
    const res = await gerarMensalidadesMes("2026-06")
    expect(res).toEqual({ criados: 2, ignorados: 1 })
    const criados = m.pagamento.createMany.mock.calls[0][0].data
    expect(criados.map((c: { alunoId: number }) => c.alunoId)).toEqual([1, 3])
    expect(criados[0]).toMatchObject({ mesReferencia: "2026-06" })
    expect(criados[0].dataVencimento).toBeInstanceOf(Date)
  })

  it("não chama createMany quando todos já têm pagamento", async () => {
    m.aluno.findMany.mockResolvedValue([{ id: 1 }])
    m.pagamento.findMany.mockResolvedValue([{ alunoId: 1 }])
    const res = await gerarMensalidadesMes("2026-06")
    expect(res).toEqual({ criados: 0, ignorados: 1 })
    expect(m.pagamento.createMany).not.toHaveBeenCalled()
  })

  it("corrida (unique P2002): retorna mensagem amigável, não erro cru", async () => {
    m.aluno.findMany.mockResolvedValue([{ id: 1 }])
    m.pagamento.findMany.mockResolvedValue([])
    m.pagamento.createMany.mockRejectedValueOnce(Object.assign(new Error("unique"), { code: "P2002" }))
    const res = await gerarMensalidadesMes("2026-06")
    expect(res).toEqual({ error: "As mensalidades deste mês já foram geradas (por outro processo). Recarregue a página." })
  })
})

describe("deletePagamento", () => {
  it("exclui e retorna sucesso", async () => {
    const res = await deletePagamento(9)
    expect(m.pagamento.delete).toHaveBeenCalledWith({ where: { id: 9 } })
    expect(res).toEqual({ success: true })
  })

  it("cancela a cobrança no MP antes de deletar quando externalId existe", async () => {
    m.pagamento.findUnique.mockResolvedValue({
      id: 3,
      externalId: "mp-789",
      aluno: { nome: "Carlos" },
      mesReferencia: "2026-06",
    })

    await deletePagamento(3)

    expect(cancelarCobranca).toHaveBeenCalledWith(3)
    expect(m.pagamento.delete).toHaveBeenCalledWith({ where: { id: 3 } })
  })
})

describe("marcarComoPago", () => {
  const base = { dataPagamento: "2026-06-10", formaPagamento: "PIX", valorRecebido: 200 }

  it("marca como pago com valor válido", async () => {
    const res = await marcarComoPago(1, base)
    expect(res).toMatchObject({ success: true })
    expect(m.pagamento.updateMany).toHaveBeenCalled()
    expect(m.pagamento.updateMany.mock.calls[0][0].data.canalPrevisto).toBe("PIX")
    expect(m.pagamento.updateMany.mock.calls[0][0].data.statusCobranca).toBe("pago")
  })

  it("rejeita data inválida sem gravar", async () => {
    const res = await marcarComoPago(1, { ...base, dataPagamento: "2026-13-99" })
    expect(res).toEqual({ error: "Data de pagamento inválida" })
    expect(m.pagamento.updateMany).not.toHaveBeenCalled()
  })

  it.each([0, -10, NaN, Infinity])("rejeita valorRecebido inválido (%s) sem gravar", async (valorRecebido) => {
    const res = await marcarComoPago(1, { ...base, valorRecebido })
    expect(res).toEqual({ error: "Valor inválido" })
    expect(m.pagamento.updateMany).not.toHaveBeenCalled()
  })
})

describe("recibo da baixa", () => {
  const emitir = emitirReciboSeguro as unknown as ReturnType<typeof vi.fn>
  const cancelar = cancelarRecibosDoPagamento as unknown as ReturnType<typeof vi.fn>

  it("registrar pagamento emite recibo com o valor recebido e devolve o código", async () => {
    const res = await registrarPagamento(5, { dataPagamento: "2026-06-10", formaPagamento: "PIX", valorRecebido: 200 })
    expect(emitir).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ pagamentoId: 5, valor: 200, formaPagamento: "PIX", emitidoPor: "secretaria" }))
    expect(res).toEqual({ success: true, recibo: { numero: "REC-1", codigoVerificacao: "COD1" } })
  })

  it("marcar como pago emite recibo", async () => {
    await marcarComoPago(5, { dataPagamento: "2026-06-10", formaPagamento: "PIX", valorRecebido: 200 })
    expect(emitir).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ pagamentoId: 5, valor: 200 }))
  })

  it("lote emite um recibo por mensalidade baixada, com o valor devido", async () => {
    m.pagamento.findMany.mockResolvedValue([
      { id: 1, dataPagamento: null, valorDevido: 150, aluno: { nome: "A", mensalidade: 180, desconto: 30 } },
      { id: 2, dataPagamento: null, valorDevido: 220, aluno: { nome: "B", mensalidade: 220, desconto: 0 } },
    ])
    m.pagamento.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 })
    await registrarPagamentosLote([1, 2], { dataPagamento: "2026-06-10", formaPagamento: "Dinheiro" })
    expect(emitir).toHaveBeenCalledTimes(1)
    expect(emitir).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ pagamentoId: 1, valor: 150, formaPagamento: "Dinheiro" }))
  })

  it("falha ao emitir recibo não desfaz a baixa", async () => {
    emitir.mockResolvedValueOnce(null)
    const res = await registrarPagamento(5, { dataPagamento: "2026-06-10", formaPagamento: "PIX", valorRecebido: 200 })
    expect(m.pagamento.updateMany).toHaveBeenCalled()
    expect(res).toEqual({ success: true, recibo: null })
  })

  it("excluir pagamento cancela os recibos dele antes de excluir", async () => {
    const ordem: string[] = []
    cancelar.mockImplementationOnce(async () => { ordem.push("cancelar"); return 1 })
    m.pagamento.delete.mockImplementationOnce(async () => { ordem.push("excluir"); return {} })
    await deletePagamento(9)
    expect(cancelar).toHaveBeenCalledWith(expect.anything(), 9, "secretaria")
    expect(ordem).toEqual(["cancelar", "excluir"])
  })

  it("segunda baixa da mesma mensalidade é recusada, sem sobrescrever nem emitir recibo", async () => {
    m.pagamento.findUnique.mockResolvedValueOnce({ id: 5, dataPagamento: new Date("2026-06-01"), valorRecebido: 200, valorDevido: 200, aluno: { nome: "A", mensalidade: 200, desconto: 0 } })
    const res = await registrarPagamento(5, { dataPagamento: "2026-06-10", formaPagamento: "PIX", valorRecebido: 200 })
    expect(res).toEqual({ error: "Esta mensalidade já está paga" })
    expect(m.pagamento.update).not.toHaveBeenCalled()
    expect(emitir).not.toHaveBeenCalled()
  })

  it("marcar como pago também recusa mensalidade já paga", async () => {
    m.pagamento.findUnique.mockResolvedValueOnce({ id: 5, dataPagamento: new Date("2026-06-01"), valorRecebido: 200, valorDevido: 200, aluno: { nome: "A", mensalidade: 200, desconto: 0 } })
    const res = await marcarComoPago(5, { dataPagamento: "2026-06-10", formaPagamento: "PIX", valorRecebido: 200 })
    expect(res).toEqual({ error: "Esta mensalidade já está paga" })
    expect(emitir).not.toHaveBeenCalled()
  })
})

describe("registrarBaixa (central)", () => {
  const emitir = emitirReciboSeguro as unknown as ReturnType<typeof vi.fn>
  const aberta = (over: Record<string, unknown> = {}) => ({
    id: 5, dataPagamento: null, valorRecebido: null, valorDevido: 120, observacoes: null,
    mesReferencia: "2026-06", aluno: { nome: "Ana", mensalidade: 120, desconto: 0 }, ...over,
  })

  it("baixa parcial deixa em aberto e acumula", async () => {
    m.pagamento.findUnique.mockResolvedValueOnce(aberta())
    const res = await registrarBaixa(5, { valor: 50, formaPagamento: "PIX", dataPagamento: "2026-06-10", observacao: "pagou metade" })
    expect(res).toMatchObject({ success: true, quitada: false })
    const { where, data } = m.pagamento.updateMany.mock.calls[0][0]
    expect(where).toEqual({ id: 5, dataPagamento: null, valorRecebido: null })
    expect(data).toMatchObject({ valorRecebido: 50, statusCobranca: "parcial" })
    expect(data.dataPagamento).toBeUndefined()
    expect(emitir).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ pagamentoId: 5, valor: 50 }))
  })

  it("segunda parcial que completa quita a mensalidade", async () => {
    m.pagamento.findUnique.mockResolvedValueOnce(aberta({ valorRecebido: 50, statusCobranca: "parcial" }))
    const res = await registrarBaixa(5, { valor: 70, formaPagamento: "PIX", dataPagamento: "2026-06-20" })
    expect(res).toMatchObject({ success: true, quitada: true })
    const { where, data } = m.pagamento.updateMany.mock.calls[0][0]
    expect(where).toEqual({ id: 5, dataPagamento: null, valorRecebido: 50 })
    expect(data).toMatchObject({ valorRecebido: 120, statusCobranca: "pago" })
    expect(data.dataPagamento).toBeInstanceOf(Date)
    expect(emitir).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ valor: 70 }))
  })

  it("valor acima do restante quita e registra o informado", async () => {
    m.pagamento.findUnique.mockResolvedValueOnce(aberta())
    const res = await registrarBaixa(5, { valor: 130, formaPagamento: "Dinheiro", dataPagamento: "2026-06-10", observacao: "multa" })
    expect(res).toMatchObject({ success: true, quitada: true })
    expect(m.pagamento.updateMany.mock.calls[0][0].data.valorRecebido).toBe(130)
  })

  it("baixa parcial com cobrança Pix/boleto ativa é recusada; quitação segue permitida", async () => {
    m.pagamento.findUnique.mockResolvedValueOnce(aberta({ externalId: "mp-1" }))
    const parcial = await registrarBaixa(5, { valor: 50, formaPagamento: "PIX", dataPagamento: "2026-06-10", observacao: "metade" })
    expect(parcial).toMatchObject({ error: expect.stringContaining("cobrança") })
    expect(m.pagamento.updateMany).not.toHaveBeenCalled()
    m.pagamento.findUnique.mockResolvedValueOnce(aberta({ externalId: "mp-1" }))
    const total = await registrarBaixa(5, { valor: 120, formaPagamento: "PIX", dataPagamento: "2026-06-10" })
    expect(total).toMatchObject({ success: true, quitada: true })
  })

  it("quitação com cobrança ativa cancela o Pix/boleto; parcial acumulada não sobrescreve", async () => {
    m.pagamento.findUnique.mockResolvedValueOnce(aberta({ externalId: "mp-1", valorRecebido: 50 }))
    await registrarBaixa(5, { valor: 70, formaPagamento: "PIX", dataPagamento: "2026-06-10" })
    expect(encerrarCobrancaAtiva).toHaveBeenCalledWith(expect.anything(), 5)
  })

  it("dinheiro: recebimento de R$ 10 numa mensalidade de R$ 200 exige motivo e fica parcial", async () => {
    const sem = await registrarPagamento(5, { dataPagamento: "2026-06-10", formaPagamento: "Dinheiro", valorRecebido: 10 })
    expect(sem).toEqual({ error: "Informe o motivo para um valor diferente do devido" })
    const com = await registrarPagamento(5, { dataPagamento: "2026-06-10", formaPagamento: "Dinheiro", valorRecebido: 10, observacoes: "entrada" })
    expect(com).toMatchObject({ success: true })
    expect(m.pagamento.updateMany.mock.calls[0][0].data).toMatchObject({ valorRecebido: 10, statusCobranca: "parcial" })
  })

  it("dinheiro: restante de mensalidade com parcial soma ao acumulado", async () => {
    m.pagamento.findUnique.mockResolvedValueOnce(aberta({ valorRecebido: 60, valorDevido: 120 }))
    await registrarPagamento(5, { dataPagamento: "2026-06-10", formaPagamento: "Dinheiro", valorRecebido: 60 })
    expect(m.pagamento.updateMany.mock.calls[0][0].data).toMatchObject({ valorRecebido: 120, statusCobranca: "pago" })
  })

  it("valor diferente do restante exige motivo", async () => {
    m.pagamento.findUnique.mockResolvedValueOnce(aberta())
    const res = await registrarBaixa(5, { valor: 50, formaPagamento: "PIX", dataPagamento: "2026-06-10" })
    expect(res).toEqual({ error: "Informe o motivo para um valor diferente do devido" })
    expect(m.pagamento.updateMany).not.toHaveBeenCalled()
  })

  it("mensalidade já paga é recusada", async () => {
    m.pagamento.findUnique.mockResolvedValueOnce(aberta({ dataPagamento: new Date("2026-06-01") }))
    const res = await registrarBaixa(5, { valor: 120, formaPagamento: "PIX", dataPagamento: "2026-06-10" })
    expect(res).toEqual({ error: "Esta mensalidade já está paga" })
  })

  it("acumulado mudou entre a leitura e a gravação: erro, sem recibo", async () => {
    m.pagamento.findUnique.mockResolvedValueOnce(aberta())
    m.pagamento.updateMany.mockResolvedValueOnce({ count: 0 })
    const res = await registrarBaixa(5, { valor: 120, formaPagamento: "PIX", dataPagamento: "2026-06-10" })
    expect(res).toEqual({ error: "A mensalidade mudou; recarregue e tente de novo" })
    expect(emitir).not.toHaveBeenCalled()
  })

  it("lote quita só o restante de mensalidade parcial e devolve os recibos", async () => {
    m.pagamento.findMany.mockResolvedValue([
      { id: 1, dataPagamento: null, valorDevido: 120, valorRecebido: 50, aluno: { nome: "A", mensalidade: 120, desconto: 0 } },
    ])
    const res = await registrarPagamentosLote([1], { dataPagamento: "2026-06-10", formaPagamento: "PIX" })
    expect(m.pagamento.updateMany.mock.calls[0][0].data.valorRecebido).toBe(120)
    expect(emitir).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ pagamentoId: 1, valor: 70 }))
    expect(res).toEqual({ atualizados: 1, recibos: [{ pagamentoId: 1, numero: "REC-1", codigoVerificacao: "COD1" }] })
  })
})
