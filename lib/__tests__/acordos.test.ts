import { describe, expect, it } from "vitest"
import { acordoSchema, avaliarAcordo, gerarParcelas, type ParcelaPlano } from "../acordos"

describe("gerarParcelas", () => {
  it("divide em centavos sem perder nem criar dinheiro", () => {
    const p = gerarParcelas({ total: 100, parcelas: 3, primeiroVencimento: "2026-12-15", intervalo: "mensal" })
    expect(p.map((x) => x.valor)).toEqual([33.34, 33.33, 33.33])
    expect(Math.round(p.reduce((s, x) => s + x.valor, 0) * 100)).toBe(10000)
  })

  it("mensal mantém o dia e cai no fim do mês quando o dia não existe", () => {
    const p = gerarParcelas({ total: 300, parcelas: 4, primeiroVencimento: "2026-12-31", intervalo: "mensal" })
    expect(p.map((x) => x.vencimento)).toEqual(["2026-12-31", "2027-01-31", "2027-02-28", "2027-03-31"])
  })

  it("quinzenal e semanal somam dias", () => {
    expect(gerarParcelas({ total: 90, parcelas: 3, primeiroVencimento: "2026-12-10", intervalo: "quinzenal" }).map((x) => x.vencimento)).toEqual(["2026-12-10", "2026-12-25", "2027-01-09"])
    expect(gerarParcelas({ total: 90, parcelas: 2, primeiroVencimento: "2026-12-10", intervalo: "semanal" }).map((x) => x.vencimento)).toEqual(["2026-12-10", "2026-12-17"])
  })

  it("limita entre 1 e 12 parcelas", () => {
    expect(gerarParcelas({ total: 100, parcelas: 0, primeiroVencimento: "2026-12-10", intervalo: "mensal" })).toHaveLength(1)
    expect(gerarParcelas({ total: 1200, parcelas: 99, primeiroVencimento: "2026-12-10", intervalo: "mensal" })).toHaveLength(12)
  })
})

describe("avaliarAcordo", () => {
  const plano: ParcelaPlano[] = [
    { numero: 1, vencimento: "2026-12-10", valor: 100 },
    { numero: 2, vencimento: "2027-01-10", valor: 100 },
    { numero: 3, vencimento: "2027-02-10", valor: 100 },
  ]
  const acordo = { total: 300, status: "ativo", parcelas: plano }

  it("antes da primeira parcela: em dia, próxima é a 1", () => {
    const a = avaliarAcordo(acordo, 300, "2026-12-01")
    expect(a.situacao).toBe("em_dia")
    expect(a.proxima).toMatchObject({ numero: 1, aPagar: 100, diasParaVencer: 9 })
  })

  it("parcela do dia ainda está no prazo", () => {
    expect(avaliarAcordo(acordo, 300, "2026-12-10").situacao).toBe("em_dia")
  })

  it("parcela vencida e não paga quebra o acordo", () => {
    const a = avaliarAcordo(acordo, 300, "2026-12-11")
    expect(a.situacao).toBe("quebrado")
    expect(a.emFalta).toBe(100)
    expect(a.devidoVencido).toBe(100)
  })

  it("pagamento parcial conta e a próxima parcela mostra só o que falta dela", () => {
    const a = avaliarAcordo(acordo, 250, "2026-12-05")
    expect(a.pago).toBe(50)
    expect(a.parcelasQuitadas).toBe(0)
    expect(a.proxima).toMatchObject({ numero: 1, aPagar: 50 })
  })

  it("pagar adiantado cobre parcelas futuras", () => {
    const a = avaliarAcordo(acordo, 100, "2026-12-20")
    expect(a.situacao).toBe("em_dia")
    expect(a.parcelasQuitadas).toBe(2)
    expect(a.proxima).toMatchObject({ numero: 3, aPagar: 100 })
  })

  it("tudo pago é cumprido, mesmo com parcelas vencidas", () => {
    const a = avaliarAcordo(acordo, 0, "2027-06-01")
    expect(a.situacao).toBe("cumprido")
    expect(a.proxima).toBeNull()
  })

  it("acordo cancelado fica cancelado", () => {
    expect(avaliarAcordo({ ...acordo, status: "cancelado" }, 300, "2026-12-20").situacao).toBe("cancelado")
  })

  it("restante maior que o total (mensalidade reaberta) não passa do total", () => {
    expect(avaliarAcordo(acordo, 999, "2026-12-01").pago).toBe(0)
  })
})

describe("acordoSchema", () => {
  const base = { alunoId: 1, pagamentoIds: [10, 11], parcelas: 3, primeiroVencimento: "2026-12-15", intervalo: "mensal" } as const
  it("aceita um acordo válido", () => {
    expect(acordoSchema.safeParse(base).success).toBe(true)
  })
  it("recusa sem mensalidade, parcelas demais ou data inválida", () => {
    expect(acordoSchema.safeParse({ ...base, pagamentoIds: [] }).success).toBe(false)
    expect(acordoSchema.safeParse({ ...base, parcelas: 13 }).success).toBe(false)
    expect(acordoSchema.safeParse({ ...base, primeiroVencimento: "15/12/2026" }).success).toBe(false)
  })
})
