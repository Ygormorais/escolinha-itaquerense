import { describe, expect, it } from "vitest"
import {
  diasEntre,
  etapaPorAtraso,
  linkWhatsappDaFila,
  mensagemDaEtapa,
  montarFila,
  type AlunoFila,
  type UltimoContato,
} from "../regua-cobranca"

const HOJE = "2026-12-10"

function aluno(id: number, vencimentos: string[], restante = 100): AlunoFila {
  return {
    id,
    nome: `Aluno ${id} Silva`,
    turma: "Sub-11",
    responsavel: `Responsável ${id} Souza`,
    telefone: "(11) 98888-7777",
    mensalidades: vencimentos.map((v) => ({ mesReferencia: v.slice(0, 7), dataVencimento: `${v}T00:00:00.000Z`, restante })),
  }
}

const SEM_CONTATOS = new Map<number, UltimoContato>()

describe("etapaPorAtraso", () => {
  it("1 a 6 dias é curto, 7 a 14 é médio, 15 ou mais é grave", () => {
    expect(etapaPorAtraso(1)).toBe("atraso_leve")
    expect(etapaPorAtraso(6)).toBe("atraso_leve")
    expect(etapaPorAtraso(7)).toBe("atraso_medio")
    expect(etapaPorAtraso(14)).toBe("atraso_medio")
    expect(etapaPorAtraso(15)).toBe("atraso_grave")
    expect(etapaPorAtraso(90)).toBe("atraso_grave")
  })
})

describe("diasEntre", () => {
  it("conta dias inteiros, inclusive na virada de mês", () => {
    expect(diasEntre("2026-11-30", "2026-12-02")).toBe(2)
    expect(diasEntre("2026-12-10", "2026-12-10")).toBe(0)
    expect(diasEntre("2026-12-10", "2026-12-05")).toBe(-5)
  })
})

describe("montarFila", () => {
  it("o dia do vencimento ainda está no prazo", () => {
    const fila = montarFila([aluno(1, ["2026-12-10"])], SEM_CONTATOS, HOJE)
    expect(fila[0].etapa).toBe("lembrete")
  })

  it("vencida há 3 dias é atraso curto", () => {
    const fila = montarFila([aluno(1, ["2026-12-07"])], SEM_CONTATOS, HOJE)
    expect(fila[0].etapa).toBe("atraso_leve")
    expect(fila[0].diasAtraso).toBe(3)
  })

  it("a etapa vem da mensalidade vencida mais antiga", () => {
    const fila = montarFila([aluno(1, ["2026-12-07", "2026-11-25"])], SEM_CONTATOS, HOJE)
    expect(fila).toHaveLength(1)
    expect(fila[0].etapa).toBe("atraso_grave")
    expect(fila[0].meses).toEqual(["2026-11", "2026-12"])
  })

  it("atraso de 15 dias já é grave e soma só as vencidas", () => {
    const a = aluno(1, ["2026-11-25", "2026-12-25"])
    const fila = montarFila([a], SEM_CONTATOS, HOJE)
    expect(fila[0].etapa).toBe("atraso_grave")
    expect(fila[0].diasAtraso).toBe(15)
    expect(fila[0].totalRestante).toBe(100)
    expect(fila[0].meses).toEqual(["2026-11"])
  })

  it("lembrete só nos 3 dias antes do vencimento", () => {
    expect(montarFila([aluno(1, ["2026-12-13"])], SEM_CONTATOS, HOJE)).toHaveLength(1)
    expect(montarFila([aluno(1, ["2026-12-14"])], SEM_CONTATOS, HOJE)).toHaveLength(0)
  })

  it("ignora quem não deve nada", () => {
    expect(montarFila([aluno(1, ["2026-11-01"], 0)], SEM_CONTATOS, HOJE)).toHaveLength(0)
  })

  it("quem nunca foi cobrado entra na fila de hoje", () => {
    const [item] = montarFila([aluno(1, ["2026-12-01"])], SEM_CONTATOS, HOJE)
    expect(item.paraHoje).toBe(true)
    expect(item.motivo).toBe("Nunca foi cobrado")
  })

  it("respeita a cadência: atraso curto volta a cada 3 dias", () => {
    const contato = (dias: number): Map<number, UltimoContato> =>
      new Map([[1, { criadoEm: `2026-12-${String(10 - dias).padStart(2, "0")}T12:00:00.000Z`, resultado: "enviado", proximoContatoEm: null }]])
    const a = aluno(1, ["2026-12-05"])
    expect(montarFila([a], contato(1), HOJE)[0].paraHoje).toBe(false)
    expect(montarFila([a], contato(2), HOJE)[0].paraHoje).toBe(false)
    expect(montarFila([a], contato(3), HOJE)[0].paraHoje).toBe(true)
  })

  it("retomada combinada vale mais que a cadência", () => {
    const a = aluno(1, ["2026-12-01"])
    const futuro = new Map<number, UltimoContato>([[1, { criadoEm: "2026-12-01T12:00:00.000Z", resultado: "prometeu", proximoContatoEm: "2026-12-12T00:00:00.000Z" }]])
    const item = montarFila([a], futuro, HOJE)[0]
    expect(item.paraHoje).toBe(false)
    expect(item.motivo).toBe("Retomar em 12/12/2026")
    const chegou = new Map<number, UltimoContato>([[1, { criadoEm: "2026-12-01T12:00:00.000Z", resultado: "prometeu", proximoContatoEm: "2026-12-10T00:00:00.000Z" }]])
    expect(montarFila([a], chegou, HOJE)[0].paraHoje).toBe(true)
  })

  it("lembrete já enviado não volta", () => {
    const c = new Map<number, UltimoContato>([[1, { criadoEm: "2026-12-09T12:00:00.000Z", resultado: "enviado", proximoContatoEm: null }]])
    expect(montarFila([aluno(1, ["2026-12-12"])], c, HOJE)[0].paraHoje).toBe(false)
  })

  it("contato de uma mensalidade anterior não conta como aviso da nova", () => {
    // Contatado em 01/12 por outra mensalidade; a nova vence em 12/12 (lembrete abre em 09/12).
    const antigo = new Map<number, UltimoContato>([[1, { criadoEm: "2026-12-01T12:00:00.000Z", resultado: "enviado", proximoContatoEm: null }]])
    const item = montarFila([aluno(1, ["2026-12-12"])], antigo, HOJE)[0]
    expect(item.paraHoje).toBe(true)
    expect(item.ultimoContato).toBeNull()
    // Mas contato feito dentro da janela do lembrete continua valendo.
    const recente = new Map<number, UltimoContato>([[1, { criadoEm: "2026-12-09T12:00:00.000Z", resultado: "enviado", proximoContatoEm: null }]])
    expect(montarFila([aluno(1, ["2026-12-12"])], recente, HOJE)[0].paraHoje).toBe(false)
  })

  it("informa o vencimento mais antigo", () => {
    expect(montarFila([aluno(1, ["2026-12-07", "2026-11-25"])], SEM_CONTATOS, HOJE)[0].vencimento).toBe("2026-11-25")
  })

  it("ordena: para hoje primeiro, depois mais atrasado, depois maior valor", () => {
    const contatado = new Map<number, UltimoContato>([[3, { criadoEm: "2026-12-10T08:00:00.000Z", resultado: "enviado", proximoContatoEm: null }]])
    const fila = montarFila(
      [aluno(1, ["2026-12-08"], 50), aluno(2, ["2026-11-01"], 100), aluno(3, ["2026-10-01"], 500), aluno(4, ["2026-12-08"], 200)],
      contatado,
      HOJE,
    )
    expect(fila.map((i) => i.alunoId)).toEqual([2, 4, 1, 3])
  })
})

describe("mensagemDaEtapa", () => {
  const base = { responsavel: "Maria das Dores", nome: "Pedro Henrique", meses: ["2026-10", "2026-11"], vencimento: "2026-10-10" }
  const opcoes = { clube: "E.C. Itaquerense", pix: "pix@clube.com", valorFormatado: "R$ 240,00" }

  it("preenche nome, meses e valor", () => {
    const msg = mensagemDaEtapa({ ...base, etapa: "atraso_medio" }, opcoes)
    expect(msg).toContain("Maria")
    expect(msg).toContain("Pedro")
    expect(msg).toContain("2026-10 e 2026-11")
    expect(msg).toContain("R$ 240,00")
    expect(msg).toContain("pix@clube.com")
    expect(msg).not.toMatch(/\{[a-z]+\}/)
  })

  it("o tom muda com a etapa e o grave oferece parcelamento", () => {
    expect(mensagemDaEtapa({ ...base, etapa: "lembrete" }, opcoes)).toContain("vence em breve")
    expect(mensagemDaEtapa({ ...base, etapa: "atraso_grave" }, opcoes)).toContain("parcelas")
  })

  it("aceita {vencimento} no texto personalizado", () => {
    const msg = mensagemDaEtapa({ ...base, vencimento: "2026-11-25", etapa: "atraso_leve" }, { ...opcoes, modelos: { atraso_leve: "Venceu em {vencimento}" } })
    expect(msg).toBe("Venceu em 25/11/2026")
  })

  it("usa o texto personalizado da etapa quando houver", () => {
    const msg = mensagemDaEtapa({ ...base, etapa: "lembrete" }, { ...opcoes, modelos: { lembrete: "Oi {responsavel}, pague {valor}" } })
    expect(msg).toBe("Oi Maria, pague R$ 240,00")
  })
})

describe("linkWhatsappDaFila", () => {
  it("monta o link com a mensagem e recusa telefone inválido", () => {
    expect(linkWhatsappDaFila("(11) 98888-7777", "Oi")).toBe("https://wa.me/5511988887777?text=Oi")
    expect(linkWhatsappDaFila("123", "Oi")).toBeNull()
  })
})
