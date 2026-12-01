import { EmptyState } from "@/components/ui/empty-state"
import { PAGINA_ADMIN } from "@/components/layout/pagina"
import { db } from "@/lib/db"
import { formatMoney } from "@/lib/utils"
import { Tag } from "lucide-react"
import { PageHeader } from "@/components/layout/page-header"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import Link from "next/link"
import { requireAuth } from "@/lib/auth"

export const metadata = { title: "Descontos — Escolinha Itaquerense" }

export default async function DescontosPage() {
  // O proxy só confere o cookie; aqui o perfil vem do banco.
  await requireAuth(["admin"])
  const alunosComDesconto = await db.aluno.findMany({
    where: { desconto: { gt: 0 }, status: "Ativo" },
    select: { id: true, nome: true, turma: true, mensalidade: true, desconto: true },
    orderBy: { desconto: "desc" },
  })

  const totalDescontos = alunosComDesconto.reduce((s, a) => s + a.desconto, 0)
  const totalMensalidades = alunosComDesconto.reduce((s, a) => s + a.mensalidade, 0)

  return (
    <div className={PAGINA_ADMIN}>
      <PageHeader
        title="Descontos"
        description="Alunos com desconto na mensalidade"
        action={
          <Link href="/pagamentos/beneficios" className="text-sm font-semibold text-brand-800 hover:underline">
            Gerenciar bolsas e descontos →
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Alunos com Desconto</p>
          <p data-numeric className="mt-1 text-3xl font-extrabold tracking-tight text-warning-600">{alunosComDesconto.length}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Total Descontos</p>
          <p data-numeric className="mt-1 text-3xl font-extrabold tracking-tight text-danger-600">{formatMoney(totalDescontos)}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">% Média Desconto</p>
          <p data-numeric className="mt-1 text-3xl font-extrabold tracking-tight text-foreground">
            {totalMensalidades > 0 ? ((totalDescontos / totalMensalidades) * 100).toFixed(1) : 0}%
          </p>
        </div>
      </div>

      <div className="grid gap-3 md:hidden">
        {alunosComDesconto.length === 0 && <EmptyState icon={Tag} title="Nenhum aluno com desconto" description="Descontos e bolsas cadastrados no aluno aparecem aqui." />}
        {alunosComDesconto.map((a) => { const pct = (a.desconto / a.mensalidade) * 100; return <article key={a.id} className="rounded-xl border bg-card p-4"><div className="flex justify-between gap-3"><div><Link href={`/alunos/${a.id}`} className="font-semibold text-brand-800 hover:underline">{a.nome}</Link><p className="mt-1 text-sm text-muted-foreground">{a.turma}</p></div><Badge variant={pct > 50 ? "destructive" : pct > 25 ? "outline" : "secondary"}>{pct.toFixed(0)}%</Badge></div><dl className="mt-3 grid grid-cols-3 gap-2 border-t pt-3 text-center text-sm"><div><dt className="text-xs text-muted-foreground">Mensal.</dt><dd>{formatMoney(a.mensalidade)}</dd></div><div><dt className="text-xs text-muted-foreground">Desconto</dt><dd className="text-danger-600">− {formatMoney(a.desconto)}</dd></div><div><dt className="text-xs text-muted-foreground">A pagar</dt><dd className="font-semibold">{formatMoney(a.mensalidade - a.desconto)}</dd></div></dl></article> })}
      </div>
      <div className="hidden overflow-x-auto rounded-xl border bg-card md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Aluno</TableHead>
              <TableHead>Turma</TableHead>
              <TableHead>Mensalidade</TableHead>
              <TableHead>Desconto</TableHead>
              <TableHead>% Desconto</TableHead>
              <TableHead>Valor Pago</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {alunosComDesconto.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6}>
                  <div className="flex flex-col items-center gap-2 py-10 text-center">
                    <Tag className="size-8 text-muted-foreground/30" />
                    <p className="text-sm text-muted-foreground">Nenhum aluno com desconto cadastrado.</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              alunosComDesconto.map((a) => {
                const pct = (a.desconto / a.mensalidade) * 100
                return (
                  <TableRow key={a.id}>
                    <TableCell className="font-medium">
                      <Link href={`/alunos/${a.id}`} className="hover:underline text-brand-800">{a.nome}</Link>
                    </TableCell>
                    <TableCell>{a.turma}</TableCell>
                    <TableCell>{formatMoney(a.mensalidade)}</TableCell>
                    <TableCell className="text-danger-600 font-medium">— {formatMoney(a.desconto)}</TableCell>
                    <TableCell>
                      <Badge variant={pct > 50 ? "destructive" : pct > 25 ? "outline" : "secondary"}>
                        {pct.toFixed(0)}%
                      </Badge>
                    </TableCell>
                    <TableCell className="font-medium">{formatMoney(a.mensalidade - a.desconto)}</TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
