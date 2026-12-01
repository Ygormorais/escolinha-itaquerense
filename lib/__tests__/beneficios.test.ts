import { describe, expect, it } from "vitest"
import {
  beneficioSchema,
  beneficioValendo,
  descontoDoBeneficio,
  descontoTotal,
  descreverBeneficio,
  resumirSubsidio,
  situacaoDoBeneficio,
  type BeneficioBase,
} from "../beneficios"

const HOJE = "2026-12-10"
const ativo = (over: Partial<BeneficioBase> = {}): BeneficioBase => ({
  modo: "valor",
  valor: 50,
  inicio: "2026-01-01T00:00:00.000Z",
  fim: null,
  encerradoEm: null,
  ...over,
})

describe("descontoDoBeneficio", () => {
  it("integral isenta a mensalidade toda", () => {
    expect(descontoDoBeneficio({ modo: "integral", valor: 0 }, 180)).toBe(180)
  })
  it("percentual e valor fixo, sem passar da mensalidade", () => {
    expect(descontoDoBeneficio({ modo: "percentual", valor: 30 }, 150)).toBe(45)
    expect(descontoDoBeneficio({ modo: "percentual", valor: 150 }, 150)).toBe(150)
    expect(descontoDoBeneficio({ modo: "valor", valor: 50 }, 150)).toBe(50)
    expect(descontoDoBeneficio({ modo: "valor", valor: 500 }, 150)).toBe(150)
  })
  it("arredonda em centavos e ignora mensalidade zerada", () => {
    expect(descontoDoBeneficio({ modo: "percentual", valor: 33.333 }, 100)).toBe(33.33)
    expect(descontoDoBeneficio({ modo: "integral", valor: 0 }, 0)).toBe(0)
  })
})

describe("situacaoDoBeneficio", () => {
  it("agendado, ativo, vence em breve, expirado e encerrado", () => {
    expect(situacaoDoBeneficio(ativo({ inicio: "2026-12-11T00:00:00.000Z" }), HOJE)).toBe("agendado")
    expect(situacaoDoBeneficio(ativo(), HOJE)).toBe("ativo")
    expect(situacaoDoBeneficio(ativo({ fim: "2026-12-31T00:00:00.000Z" }), HOJE)).toBe("vence_em_breve")
    expect(situacaoDoBeneficio(ativo({ fim: "2027-03-01T00:00:00.000Z" }), HOJE)).toBe("ativo")
    expect(situacaoDoBeneficio(ativo({ fim: "2026-12-09T00:00:00.000Z" }), HOJE)).toBe("expirado")
    expect(situacaoDoBeneficio(ativo({ encerradoEm: "2026-12-01T00:00:00.000Z" }), HOJE)).toBe("encerrado")
  })
  it("o dia do fim ainda vale", () => {
    expect(beneficioValendo(ativo({ fim: "2026-12-10T00:00:00.000Z" }), HOJE)).toBe(true)
  })
  it("exatamente 30 dias antes do fim já avisa; 31 não", () => {
    expect(situacaoDoBeneficio(ativo({ fim: "2027-01-09T00:00:00.000Z" }), HOJE)).toBe("vence_em_breve")
    expect(situacaoDoBeneficio(ativo({ fim: "2027-01-10T00:00:00.000Z" }), HOJE)).toBe("ativo")
  })
})

describe("descontoTotal", () => {
  it("soma só os benefícios valendo", () => {
    const lista = [ativo({ valor: 50 }), ativo({ modo: "percentual", valor: 10 }), ativo({ fim: "2026-11-01T00:00:00.000Z" }), ativo({ encerradoEm: "2026-12-01T00:00:00.000Z" })]
    expect(descontoTotal(lista, 200, HOJE)).toBe(70)
  })
  it("nunca passa da mensalidade", () => {
    expect(descontoTotal([ativo({ modo: "integral" }), ativo({ valor: 80 })], 150, HOJE)).toBe(150)
  })
  it("sem benefícios, zero", () => {
    expect(descontoTotal([], 150, HOJE)).toBe(0)
  })
})

describe("resumirSubsidio", () => {
  it("conta alunos uma vez, soma por tipo e calcula o percentual da receita cheia", () => {
    const r = resumirSubsidio([
      { alunoId: 1, tipo: "bolsa_social", desconto: 150, mensalidade: 150 },
      { alunoId: 2, tipo: "irmao", desconto: 30, mensalidade: 150 },
      { alunoId: 2, tipo: "patrocinio", desconto: 20, mensalidade: 150 },
    ])
    expect(r.alunos).toBe(2)
    expect(r.totalMensal).toBe(200)
    expect(r.receitaCheia).toBe(300)
    expect(r.percentual).toBe(66.7)
    expect(r.porTipo[0]).toEqual({ tipo: "bolsa_social", alunos: 1, total: 150 })
  })
  it("limita o subsídio de cada aluno à mensalidade quando os benefícios somam mais", () => {
    const r = resumirSubsidio([
      { alunoId: 1, tipo: "bolsa_social", desconto: 80, mensalidade: 100 },
      { alunoId: 1, tipo: "patrocinio", desconto: 80, mensalidade: 100 },
    ])
    expect(r.totalMensal).toBe(100)
    expect(r.percentual).toBe(100)
    expect(r.porTipo.map((t) => t.total)).toEqual([50, 50])
  })

  it("vazio dá zeros", () => {
    expect(resumirSubsidio([])).toMatchObject({ alunos: 0, totalMensal: 0, percentual: 0, porTipo: [] })
  })
})

describe("beneficioSchema", () => {
  const base = { alunoId: 1, tipo: "bolsa_social", modo: "integral", motivo: "Família sem renda fixa", inicio: "2026-12-01" } as const
  it("aceita bolsa integral sem valor", () => {
    expect(beneficioSchema.safeParse(base).success).toBe(true)
  })
  it("exige valor fora do integral e limita o percentual a 100", () => {
    expect(beneficioSchema.safeParse({ ...base, modo: "valor", valor: 0 }).success).toBe(false)
    expect(beneficioSchema.safeParse({ ...base, modo: "percentual", valor: 101 }).success).toBe(false)
    expect(beneficioSchema.safeParse({ ...base, modo: "percentual", valor: 30 }).success).toBe(true)
  })
  it("motivo curto e fim antes do início são recusados", () => {
    expect(beneficioSchema.safeParse({ ...base, motivo: "ok" }).success).toBe(false)
    expect(beneficioSchema.safeParse({ ...base, fim: "2026-11-30" }).success).toBe(false)
    expect(beneficioSchema.safeParse({ ...base, fim: "2027-06-30" }).success).toBe(true)
  })
})

describe("descreverBeneficio", () => {
  it("descreve cada modo", () => {
    expect(descreverBeneficio({ modo: "integral", valor: 0 })).toBe("Mensalidade integral")
    expect(descreverBeneficio({ modo: "percentual", valor: 30 })).toBe("30% da mensalidade")
    expect(descreverBeneficio({ modo: "valor", valor: 50 })).toMatch(/R\$\s?50,00 por mês/)
  })
})
