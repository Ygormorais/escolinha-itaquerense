"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { requireAuth } from "@/lib/auth"
import { db } from "@/lib/db"
import { hojeNoClube } from "@/lib/datas-clube"
import { CANAIS_CONTATO, RESULTADOS_CONTATO, ROTULO_RESULTADO } from "@/lib/regua-cobranca"
import { registrarLog } from "./log"

export type ResultadoCobranca = { success: true } | { error: string }

const contatoSchema = z.object({
  alunoId: z.number().int().positive(),
  canal: z.enum(CANAIS_CONTATO),
  resultado: z.enum(RESULTADOS_CONTATO),
  etapa: z.enum(["lembrete", "acordo", "atraso_leve", "atraso_medio", "atraso_grave"]).optional(),
  observacao: z.string().trim().max(500, "A observação pode ter até 500 caracteres.").optional(),
  /** AAAA-MM-DD: quando retomar. */
  proximoContatoEm: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data de retomada inválida.")
    .optional(),
})

/** Registra que a secretaria procurou a família e o que ficou combinado. */
export async function registrarContatoCobranca(input: z.input<typeof contatoSchema>): Promise<ResultadoCobranca> {
  const { user } = await requireAuth(["admin", "secretaria"])
  const parsed = contatoSchema.safeParse(input)
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Confira os dados do contato." }
  const dados = parsed.data

  const proximo = dados.proximoContatoEm?.trim() || undefined
  if (proximo && Number.isNaN(new Date(`${proximo}T00:00:00.000Z`).getTime())) return { error: "Data de retomada inválida." }
  if (proximo && proximo < hojeNoClube()) return { error: "A data de retomada não pode estar no passado." }
  if (dados.resultado === "prometeu" && !proximo) return { error: "Informe até quando a família prometeu pagar." }

  const aluno = await db.aluno.findUnique({ where: { id: dados.alunoId }, select: { id: true, nome: true, status: true } })
  if (!aluno) return { error: "Aluno não encontrado." }

  await db.contatoCobranca.create({
    data: {
      alunoId: aluno.id,
      canal: dados.canal,
      resultado: dados.resultado,
      etapa: dados.etapa ?? null,
      observacao: dados.observacao || null,
      // "Já pagou" e "número errado" não têm retomada combinada: a fila decide pela cadência.
      proximoContatoEm: proximo && dados.resultado !== "pagou" ? new Date(`${proximo}T00:00:00.000Z`) : null,
      criadoPor: user,
    },
  })
  void registrarLog("cobranca_contato", `Contato de cobrança: ${aluno.nome} — ${ROTULO_RESULTADO[dados.resultado]}`, { alunoId: aluno.id })
  revalidatePath("/pagamentos/cobranca")
  revalidatePath("/pagamentos")
  return { success: true }
}
