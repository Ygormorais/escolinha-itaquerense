import { expect, test } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"
import { db } from "@/lib/db"
import { loginAsAdmin } from "./helpers"

const TURMA = "E2E Acordos"
const NOVO = "E2E Aluno Acordo Novo"
const QUEBRADO = "E2E Aluno Acordo Quebrado"

function sp(dias: number): string {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + dias)
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d)
}

const utc = (iso: string) => new Date(`${iso}T00:00:00.000Z`)

const base = {
  turma: TURMA,
  horario: "Ter/Qui",
  dataNascimento: new Date("2015-01-01"),
  responsavel: "E2E Acordos",
  telefone: "(11) 98888-7777",
  email: "acordos@e2e.test",
  dataMatricula: new Date("2025-01-01"),
  mensalidade: 150,
}

let novoId: number
let quebradoId: number

test.beforeAll(async () => {
  await db.aluno.deleteMany({ where: { turma: TURMA } })
  const novo = await db.aluno.create({ data: { ...base, nome: NOVO, pagamentos: { create: [{ mesReferencia: sp(-60).slice(0, 7), dataVencimento: utc(sp(-60)), valorDevido: 150 }, { mesReferencia: sp(-30).slice(0, 7), dataVencimento: utc(sp(-30)), valorDevido: 150 }] } } })
  novoId = novo.id
  const quebrado = await db.aluno.create({ data: { ...base, nome: QUEBRADO, pagamentos: { create: [{ mesReferencia: sp(-60).slice(0, 7), dataVencimento: utc(sp(-60)), valorDevido: 150 }] } }, include: { pagamentos: true } })
  quebradoId = quebrado.id
  const pagamento = await db.pagamento.findFirstOrThrow({ where: { alunoId: quebradoId } })
  // Acordo antigo: primeira parcela venceu há 5 dias e nada foi pago.
  await db.acordoPagamento.create({
    data: {
      alunoId: quebradoId,
      total: 150,
      criadoPor: "admin_e2e",
      itens: { create: [{ pagamentoId: pagamento.id, restanteNoAcordo: 150 }] },
      parcelas: { create: [{ numero: 1, vencimento: utc(sp(-5)), valor: 75 }, { numero: 2, vencimento: utc(sp(25)), valor: 75 }] },
    },
  })
})

test.afterAll(async () => {
  await db.aluno.deleteMany({ where: { turma: TURMA } })
})

test.describe("Acordos de pagamento", () => {
  test("cria acordo pela cobrança do dia, a família sai da fila e o acordo acompanha o pagamento", async ({ page }) => {
    await loginAsAdmin(page)
    await page.goto("/pagamentos/cobranca", { waitUntil: "networkidle" })

    const item = page.getByTestId("item-cobranca").filter({ hasText: NOVO })
    await expect(item).toContainText("Atraso grave")
    await item.getByRole("button", { name: "Fazer acordo" }).click()

    const dialog = page.getByRole("dialog")
    await expect(dialog.getByText("Total R$ 300,00 em 3x")).toBeVisible()
    await expect(dialog.getByRole("listitem").filter({ hasText: "1ª parcela" })).toContainText("R$ 100,00")
    await dialog.getByRole("button", { name: "Criar acordo" }).click()
    await expect(dialog).not.toBeVisible()

    // As mensalidades cobertas saem da cobrança comum: nada mais a cobrar dessa família hoje.
    await page.getByRole("tab", { name: /Todos/ }).click()
    await expect(page.getByTestId("item-cobranca").filter({ hasText: NOVO })).toHaveCount(0)

    await page.goto("/pagamentos/acordos", { waitUntil: "networkidle" })
    const acordo = page.getByTestId("item-acordo").filter({ hasText: NOVO })
    await expect(acordo).toContainText("Em dia")
    await expect(acordo).toContainText("Pago R$ 0,00 de R$ 300,00")
    await expect(acordo).toContainText("Próxima: 1ª parcela de R$ 100,00")

    // O pagamento é a baixa normal da mensalidade; o acordo acompanha sozinho.
    const primeira = await db.pagamento.findFirstOrThrow({ where: { alunoId: novoId }, orderBy: { dataVencimento: "asc" } })
    await db.pagamento.update({ where: { id: primeira.id }, data: { dataPagamento: new Date(), valorRecebido: 150, formaPagamento: "PIX" } })
    await page.reload({ waitUntil: "networkidle" })
    const depois = page.getByTestId("item-acordo").filter({ hasText: NOVO })
    await expect(depois).toContainText("Pago R$ 150,00 de R$ 300,00")
    await expect(depois).toContainText("1 de 3 quitadas")
  })

  test("acordo não cumprido volta para a cobrança do dia e pode ser cancelado", async ({ page }) => {
    await loginAsAdmin(page)
    await page.goto("/pagamentos/cobranca", { waitUntil: "networkidle" })
    const item = page.getByTestId("item-cobranca").filter({ hasText: QUEBRADO })
    await expect(item).toContainText("Acordo não cumprido")

    await page.goto("/pagamentos/acordos", { waitUntil: "networkidle" })
    await page.getByRole("tab", { name: /Não cumpridos/ }).click()
    const acordo = page.getByTestId("item-acordo").filter({ hasText: QUEBRADO })
    await expect(acordo).toContainText("Não cumprido")
    await expect(acordo).toContainText("Faltam R$ 75,00")

    await acordo.getByRole("button", { name: "Cancelar acordo" }).click()
    await page.getByRole("dialog").getByRole("button", { name: "Cancelar acordo" }).click()
    await expect(page.getByRole("dialog")).not.toBeVisible()
    expect((await db.acordoPagamento.findFirstOrThrow({ where: { alunoId: quebradoId } })).status).toBe("cancelado")
  })

  test("acessibilidade sem problemas críticos", async ({ page }) => {
    await loginAsAdmin(page)
    await page.goto("/pagamentos/acordos", { waitUntil: "networkidle" })
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()
    expect(r.violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => v.id)).toEqual([])
  })
})
