import { expect, test } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"
import { db } from "@/lib/db"
import { loginAsAdmin } from "./helpers"

const TURMA = "E2E Cobrança fila"
const NOME = "E2E Aluno Cobrança Atrasado"

function hojeSp(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())
}

function somarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T00:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

let alunoId: number

test.beforeAll(async () => {
  await db.aluno.deleteMany({ where: { nome: NOME, turma: TURMA } })
  const vencimento = somarDias(hojeSp(), -20)
  const aluno = await db.aluno.create({
    data: {
      nome: NOME,
      turma: TURMA,
      horario: "Ter/Qui",
      dataNascimento: new Date("2015-01-01"),
      responsavel: "Maria E2E Cobrança",
      telefone: "(11) 98888-7777",
      email: "cobranca@e2e.test",
      dataMatricula: new Date("2025-01-01"),
      mensalidade: 150,
      pagamentos: { create: { mesReferencia: vencimento.slice(0, 7), dataVencimento: new Date(`${vencimento}T00:00:00.000Z`), valorDevido: 150 } },
    },
  })
  alunoId = aluno.id
})

test.afterAll(async () => {
  await db.contatoCobranca.deleteMany({ where: { alunoId } })
  await db.aluno.deleteMany({ where: { nome: NOME, turma: TURMA } })
})

test.describe("Cobrança do dia", () => {
  test("mostra o atraso, abre o WhatsApp com mensagem pronta e registra a promessa", async ({ page }) => {
    await loginAsAdmin(page)
    await page.goto("/pagamentos/cobranca", { waitUntil: "networkidle" })

    const item = page.getByTestId("item-cobranca").filter({ hasText: NOME })
    await expect(item).toBeVisible()
    await expect(item).toContainText("Atraso grave")
    await expect(item).toContainText("20 dias")
    await expect(item).toContainText("R$")

    const whatsapp = item.getByRole("link", { name: /WhatsApp/ })
    const href = await whatsapp.getAttribute("href")
    expect(href).toMatch(/^https:\/\/wa\.me\/5511988887777\?text=/)
    expect(decodeURIComponent(href ?? "")).toContain("parcelas")

    await item.getByRole("button", { name: "Registrar contato" }).click()
    const dialog = page.getByRole("dialog")
    await dialog.getByLabel("Como foi").click()
    await page.getByRole("option", { name: "Prometeu pagar" }).click()
    // Sem data o servidor recusa a promessa.
    await dialog.getByRole("button", { name: "Salvar contato" }).click()
    await expect(dialog.getByRole("alert")).toContainText("até quando")

    await dialog.getByRole("button", { name: "Em 3 dias" }).click()
    await dialog.getByLabel("Observação (opcional)").fill("Pai disse que recebe na sexta")
    await dialog.getByRole("button", { name: "Salvar contato" }).click()
    await expect(dialog).not.toBeVisible()

    // Com data combinada, sai de "Para hoje" e aparece em "Todos" com a data de retomada.
    await expect(page.getByTestId("item-cobranca").filter({ hasText: NOME })).toHaveCount(0)
    await page.getByRole("tab", { name: /Todos/ }).click()
    const depois = page.getByTestId("item-cobranca").filter({ hasText: NOME })
    await expect(depois).toContainText("Prometeu pagar")
    await expect(depois).toContainText("Retomar em")
  })

  test("página sem problemas críticos de acessibilidade", async ({ page }) => {
    await loginAsAdmin(page)
    await page.goto("/pagamentos/cobranca", { waitUntil: "networkidle" })
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()
    expect(r.violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => v.id)).toEqual([])
  })
})
