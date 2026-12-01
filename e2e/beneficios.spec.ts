import { expect, test } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"
import { db } from "@/lib/db"
import { loginAsAdmin } from "./helpers"

const TURMA = "E2E Bolsas"
const NOVO = "E2E Aluno Bolsa Nova"
const LEGADO = "E2E Aluno Desconto Antigo"

const base = {
  turma: TURMA,
  horario: "Ter/Qui",
  dataNascimento: new Date("2015-01-01"),
  responsavel: "E2E Bolsas",
  telefone: "11999990000",
  email: "bolsas@e2e.test",
  dataMatricula: new Date("2025-01-01"),
}

test.beforeAll(async () => {
  await db.aluno.deleteMany({ where: { turma: TURMA } })
  await db.aluno.create({ data: { ...base, nome: NOVO, mensalidade: 200 } })
  await db.aluno.create({ data: { ...base, nome: LEGADO, mensalidade: 150, desconto: 30 } })
})

test.afterAll(async () => {
  await db.aluno.deleteMany({ where: { turma: TURMA } })
})

test.describe("Bolsas e descontos", () => {
  test("concede percentual, o desconto do aluno acompanha, e encerrar volta ao valor cheio", async ({ page }) => {
    await loginAsAdmin(page)
    await page.goto("/pagamentos/beneficios", { waitUntil: "networkidle" })

    await page.getByRole("button", { name: "Novo benefício" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.getByLabel("Aluno").click()
    await page.getByRole("option", { name: new RegExp(NOVO) }).click()
    await dialog.getByLabel("Como abate").click()
    await page.getByRole("option", { name: "Percentual" }).click()
    await dialog.getByLabel("Percentual (%)").fill("25")
    await expect(dialog.getByText(/família paga/)).toContainText("R$ 150,00")

    // Motivo é obrigatório.
    await dialog.getByRole("button", { name: "Conceder benefício" }).click()
    await expect(dialog.getByRole("alert")).toContainText("motivo")

    await dialog.getByLabel("Motivo").fill("Família com renda reduzida, avaliada pela coordenação")
    await dialog.getByRole("button", { name: "Conceder benefício" }).click()
    await expect(dialog).not.toBeVisible()

    const item = page.getByTestId("item-beneficio").filter({ hasText: NOVO })
    await expect(item).toContainText("Bolsa social")
    await expect(item).toContainText("25% da mensalidade")
    await expect(item).toContainText("R$ 50,00")
    expect((await db.aluno.findFirstOrThrow({ where: { nome: NOVO, turma: TURMA } })).desconto).toBe(50)

    await item.getByRole("button", { name: "Encerrar" }).click()
    await page.getByRole("dialog").getByRole("button", { name: "Encerrar benefício" }).click()
    await expect(page.getByRole("dialog")).not.toBeVisible()
    expect((await db.aluno.findFirstOrThrow({ where: { nome: NOVO, turma: TURMA } })).desconto).toBe(0)

    await page.getByRole("tab", { name: /Encerrados/ }).click()
    await expect(page.getByTestId("item-beneficio").filter({ hasText: NOVO })).toContainText("Encerrado")
  })

  test("desconto antigo do aluno ganha registro de benefício e continua valendo", async ({ page }) => {
    await loginAsAdmin(page)
    await page.goto("/pagamentos/beneficios", { waitUntil: "networkidle" })
    const item = page.getByTestId("item-beneficio").filter({ hasText: LEGADO })
    await expect(item).toContainText("antes do controle")
    await expect(item).toContainText("R$ 30,00")
    expect((await db.aluno.findFirstOrThrow({ where: { nome: LEGADO, turma: TURMA } })).desconto).toBe(30)
  })

  test("acessibilidade sem problemas críticos", async ({ page }) => {
    await loginAsAdmin(page)
    await page.goto("/pagamentos/beneficios", { waitUntil: "networkidle" })
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()
    expect(r.violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => v.id)).toEqual([])
  })
})
