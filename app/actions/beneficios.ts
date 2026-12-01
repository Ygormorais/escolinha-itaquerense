"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { requireAuth } from "@/lib/auth"
import { db } from "@/lib/db"
import { beneficioSchema, ROTULO_TIPO, type EntradaBeneficio } from "@/lib/beneficios"
import { reconciliarDescontos } from "@/lib/beneficios-data"
import { registrarLog } from "./log"

export type ResultadoBeneficio = { success: true } | { error: string }

const meiaNoiteUtc = (dia: string) => new Date(`${dia}T00:00:00.000Z`)

function revalidar() {
  revalidatePath("/pagamentos/beneficios")
  revalidatePath("/pagamentos")
  revalidatePath("/alunos")
  revalidatePath("/caixa/descontos")
  revalidatePath("/pendencias")
}

/**
 * Concede bolsa ou desconto. Só o administrador aprova: é dinheiro que a escolinha deixa de receber.
 * O desconto vale para as mensalidades geradas daqui em diante (as já geradas mantêm o valor).
 */
export async function criarBeneficio(input: EntradaBeneficio): Promise<ResultadoBeneficio> {
  const { user } = await requireAuth(["admin"])
  const parsed = beneficioSchema.safeParse(input)
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Confira os dados do benefício." }
  const d = parsed.data
  const aluno = await db.aluno.findUnique({ where: { id: d.alunoId }, select: { id: true, nome: true } })
  if (!aluno) return { error: "Aluno não encontrado." }

  await db.beneficio.create({
    data: {
      alunoId: aluno.id,
      tipo: d.tipo,
      modo: d.modo,
      valor: d.modo === "integral" ? 0 : d.valor,
      motivo: d.motivo,
      aprovadoPor: user,
      inicio: meiaNoiteUtc(d.inicio),
      fim: d.fim ? meiaNoiteUtc(d.fim) : null,
    },
  })
  await reconciliarDescontos(aluno.id)
  void registrarLog("beneficio_criado", `${ROTULO_TIPO[d.tipo]} concedido(a) — ${aluno.nome}`, { alunoId: aluno.id, modo: d.modo, valor: d.valor })
  revalidar()
  return { success: true }
}

const encerrarSchema = z.object({
  id: z.number().int().positive(),
  motivo: z.string().trim().max(300, "O motivo pode ter até 300 caracteres.").optional(),
})

export async function encerrarBeneficio(input: z.input<typeof encerrarSchema>): Promise<ResultadoBeneficio> {
  const { user } = await requireAuth(["admin"])
  const parsed = encerrarSchema.safeParse(input)
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." }
  const atual = await db.beneficio.findUnique({ where: { id: parsed.data.id }, include: { aluno: { select: { id: true, nome: true } } } })
  if (!atual) return { error: "Benefício não encontrado." }
  if (atual.encerradoEm) return { error: "Este benefício já foi encerrado." }

  await db.beneficio.update({
    where: { id: atual.id },
    data: { encerradoEm: new Date(), encerradoMotivo: parsed.data.motivo || null },
  })
  await reconciliarDescontos(atual.alunoId)
  void registrarLog("beneficio_encerrado", `Benefício encerrado — ${atual.aluno.nome} (por ${user})`, { alunoId: atual.alunoId, beneficioId: atual.id })
  revalidar()
  return { success: true }
}
