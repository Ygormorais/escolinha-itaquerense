import { expect, test } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"
import { db } from "@/lib/db"
import { RESP_TESTE } from "./test-credentials"

const RESP_STORAGE = "e2e/.auth/responsavel.json"
const NOME = "E2E Aluno Conta Família"
const TURMA = "E2E Conta Família"

function sp(dias: number): string {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + dias)
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d)
}

const utc = (iso: string) => new Date(`${iso}T00:00:00.000Z`)

test.describe("Portal — conta da família", () => {
  test.use({ storageState: RESP_STORAGE })
  test.describe.configure({ mode: "serial" })

  test.beforeAll(async () => {
    await db.aluno.deleteMany({ where: { turma: TURMA } })
    const resp = await db.responsavel.findUniqueOrThrow({ where: { email: RESP_TESTE.email } })
    const aluno = await db.aluno.create({
      data: {
        nome: NOME,
        turma: TURMA,
        horario: "Ter/Qui",
        dataNascimento: new Date("2015-01-01"),
        responsavel: "E2E Conta",
        telefone: "11999990000",
        email: "conta@e2e.test",
        dataMatricula: new Date("2025-01-01"),
        mensalidade: 150,
        responsavelId: resp.id,
        pagamentos: {
          create: [
            { mesReferencia: sp(-70).slice(0, 7), dataVencimento: utc(sp(-70)), valorDevido: 150 },
            { mesReferencia: sp(-40).slice(0, 7), dataVencimento: utc(sp(-40)), valorDevido: 150 },
          ],
        },
        beneficios: { create: { tipo: "parceria", modo: "percentual", valor: 20, motivo: "Convênio com a empresa do responsável", aprovadoPor: "admin_e2e", inicio: utc(sp(-90)) } },
      },
      include: { pagamentos: { orderBy: { dataVencimento: "asc" } } },
    })
    // Acordo só sobre a mais antiga; a outra segue vencida e fora do acordo.
    await db.acordoPagamento.create({
      data: {
        alunoId: aluno.id,
        total: 150,
        criadoPor: "admin_e2e",
        itens: { create: [{ pagamentoId: aluno.pagamentos[0].id, restanteNoAcordo: 150 }] },
        parcelas: { create: [{ numero: 1, vencimento: utc(sp(5)), valor: 75 }, { numero: 2, vencimento: utc(sp(35)), valor: 75 }] },
      },
    })
  })

  test.afterAll(async () => {
    await db.aluno.deleteMany({ where: { turma: TURMA } })
  })

  test("mostra o que está vencido, o que está em acordo e como pagar", async ({ page }) => {
    await page.goto("/responsavel/mensalidades", { waitUntil: "networkidle" })
    const conta = page.getByTestId("conta-familia")
    await expect(conta).toBeVisible()

    const itens = conta.getByRole("list", { name: "Itens em aberto" })
    const vencida = itens.getByRole("listitem").filter({ hasText: NOME }).filter({ hasText: "Vencida" })
    await expect(vencida).toContainText("R$ 150,00")
    const noAcordo = itens.getByRole("listitem").filter({ hasText: NOME }).filter({ hasText: "No acordo" })
    await expect(noAcordo).toContainText("R$ 150,00")

    await expect(conta.getByText("fale com a secretaria")).toBeVisible()
    await expect(conta.getByRole("button", { name: /Copiar chave PIX/ })).toBeVisible()
    const whatsapp = conta.getByRole("link", { name: "Falar com a secretaria" })
    expect(await whatsapp.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/\d+\?text=/)
  })

  test("o aluno mostra o acordo com a próxima parcela e a bolsa ou desconto", async ({ page }) => {
    await page.goto("/responsavel/mensalidades", { waitUntil: "networkidle" })
    const cartao = page.locator("[id^='aluno-']").filter({ hasText: NOME })
    const acordo = cartao.getByTestId("acordo-portal")
    await expect(acordo).toContainText("Em dia")
    await expect(acordo).toContainText("Pago R$ 0,00 de R$ 150,00")
    await expect(acordo).toContainText("Próxima parcela: R$ 75,00")
    await expect(cartao.getByLabel("Bolsas e descontos")).toContainText("Parceria ou convênio: 20% da mensalidade")
    // A mensalidade coberta aparece como "No acordo", não como atrasada.
    await expect(cartao.getByText("No acordo", { exact: true }).first()).toBeVisible()
  })

  test("sem problemas críticos de acessibilidade", async ({ page }) => {
    await page.goto("/responsavel/mensalidades", { waitUntil: "networkidle" })
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()
    expect(r.violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => v.id)).toEqual([])
  })
})
