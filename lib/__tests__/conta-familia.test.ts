import { describe, expect, it } from "vitest"
import { marcarParcelas, montarConta } from "../conta-familia"

const HOJE = "2026-12-10"
const mes = (m: string, situacao: "pago" | "parcial" | "atrasado" | "a_vencer" | "nao_gerada", restante: number, venc: string | null, noAcordo = false) => ({
  mes: m,
  situacao,
  restante,
  dataVencimento: venc ? new Date(`${venc}T00:00:00.000Z`) : null,
  noAcordo,
})

describe("montarConta", () => {
  it("separa atrasado, a vencer e em acordo", () => {
    const conta = montarConta(
      [
        {
          id: 1,
          nome: "Pedro",
          meses: [
            mes("2026-09", "atrasado", 150, "2026-09-10", true),
            mes("2026-11", "atrasado", 150, "2026-11-10"),
            mes("2026-12", "a_vencer", 150, "2026-12-10"),
            mes("2026-10", "pago", 0, "2026-10-10"),
            mes("2027-01", "nao_gerada", 150, null),
          ],
        },
      ],
      HOJE,
    )
    expect(conta.atrasado).toBe(150)
    expect(conta.aVencer).toBe(150)
    expect(conta.emAcordo).toBe(150)
    expect(conta.total).toBe(450)
    expect(conta.itens.map((i) => i.mes)).toEqual(["2026-11", "2026-12", "2026-09"])
  })

  it("o dia do vencimento ainda está no prazo", () => {
    const conta = montarConta([{ id: 1, nome: "Ana", meses: [mes("2026-12", "a_vencer", 100, HOJE)] }], HOJE)
    expect(conta.itens[0].situacao).toBe("a_vencer")
    expect(conta.atrasado).toBe(0)
  })

  it("pago em parte vencido conta o que falta como atrasado", () => {
    const conta = montarConta([{ id: 1, nome: "Ana", meses: [mes("2026-11", "parcial", 40, "2026-11-10")] }], HOJE)
    expect(conta.atrasado).toBe(40)
  })

  it("vários alunos somam e ordenam por vencimento", () => {
    const conta = montarConta(
      [
        { id: 1, nome: "Zeca", meses: [mes("2026-11", "atrasado", 100, "2026-11-20")] },
        { id: 2, nome: "Ana", meses: [mes("2026-10", "atrasado", 80, "2026-10-20")] },
      ],
      HOJE,
    )
    expect(conta.total).toBe(180)
    expect(conta.itens.map((i) => i.alunoNome)).toEqual(["Ana", "Zeca"])
  })

  it("sem dívida, tudo zero", () => {
    expect(montarConta([{ id: 1, nome: "Ana", meses: [mes("2026-12", "pago", 0, "2026-12-10")] }], HOJE)).toMatchObject({ total: 0, atrasado: 0, aVencer: 0, emAcordo: 0, itens: [] })
  })
})

describe("marcarParcelas", () => {
  it("marca as primeiras como quitadas", () => {
    const p = marcarParcelas(
      [
        { numero: 2, vencimento: "2027-01-10", valor: 100 },
        { numero: 1, vencimento: "2026-12-10", valor: 100 },
        { numero: 3, vencimento: "2027-02-10", valor: 100 },
      ],
      1,
    )
    expect(p.map((x) => [x.numero, x.quitada])).toEqual([[1, true], [2, false], [3, false]])
  })
})
