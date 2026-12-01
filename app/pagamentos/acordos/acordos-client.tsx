"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { AlertTriangle, CheckCircle2, Handshake, Wallet } from "lucide-react"
import { toast } from "sonner"
import { cancelarAcordo } from "@/app/actions/acordos"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { EmptyState } from "@/components/ui/empty-state"
import { Label } from "@/components/ui/label"
import { StatCard } from "@/components/ui/stat-card"
import { Textarea } from "@/components/ui/textarea"
import type { ParcelaPlano, SituacaoAcordo } from "@/lib/acordos"
import { cn, formatMoney, plural } from "@/lib/utils"

export type AcordoCliente = {
  id: number
  alunoId: number
  alunoNome: string
  turma: string
  responsavel: string
  total: number
  observacao: string | null
  criadoPor: string
  criadoEm: string
  parcelas: ParcelaPlano[]
  mensalidades: string[]
  situacao: SituacaoAcordo
  pago: number
  restante: number
  emFalta: number
  parcelasQuitadas: number
  proxima: (ParcelaPlano & { aPagar: number; diasParaVencer: number }) | null
}

const ROTULO: Record<SituacaoAcordo, string> = { em_dia: "Em dia", quebrado: "Não cumprido", cumprido: "Cumprido", cancelado: "Cancelado" }
const VARIANTE: Record<SituacaoAcordo, "success" | "destructive" | "info" | "secondary"> = {
  em_dia: "info",
  quebrado: "destructive",
  cumprido: "success",
  cancelado: "secondary",
}

type Aba = "andamento" | "quebrados" | "encerrados" | "todos"

const dataBr = (iso: string) => iso.split("-").reverse().join("/")

export function AcordosClient({ itens }: { itens: AcordoCliente[] }) {
  const [aba, setAba] = useState<Aba>("andamento")
  const [cancelando, setCancelando] = useState<AcordoCliente | null>(null)

  const andamento = itens.filter((i) => i.situacao === "em_dia")
  const quebrados = itens.filter((i) => i.situacao === "quebrado")
  const encerrados = itens.filter((i) => i.situacao === "cumprido" || i.situacao === "cancelado")
  const aReceber = [...andamento, ...quebrados].reduce((s, i) => s + i.restante, 0)
  const lista = { andamento, quebrados, encerrados, todos: itens }[aba]

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Em andamento" value={andamento.length} description="parcelas em dia" icon={Handshake} variant="brand" />
        <StatCard title="A receber em acordos" value={formatMoney(aReceber)} description="ainda falta pagar" icon={Wallet} variant="warning" />
        <StatCard title="Não cumpridos" value={quebrados.length} description="voltam para a cobrança do dia" icon={AlertTriangle} variant={quebrados.length > 0 ? "danger" : "default"} />
      </div>

      <div role="tablist" aria-label="Filtro de acordos" className="flex gap-1 border-b border-border">
        {(
          [
            ["andamento", `Em andamento (${andamento.length})`],
            ["quebrados", `Não cumpridos (${quebrados.length})`],
            ["encerrados", `Encerrados (${encerrados.length})`],
            ["todos", `Todos (${itens.length})`],
          ] as const
        ).map(([valor, rotulo]) => (
          <button
            key={valor}
            type="button"
            role="tab"
            aria-selected={aba === valor}
            onClick={() => setAba(valor)}
            className={cn(
              "-mb-px border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors",
              aba === valor ? "border-brand-600 text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {lista.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="Nenhum acordo aqui"
          description="Para fazer um acordo, abra a Cobrança do dia e use “Fazer acordo” na família que combinou pagar em parcelas."
        />
      ) : (
        <ul className="space-y-3" aria-label="Acordos de pagamento">
          {lista.map((a) => {
            const percentual = a.total > 0 ? Math.min(100, Math.round((a.pago / a.total) * 100)) : 0
            return (
              <li key={a.id} data-testid="item-acordo" className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/alunos/${a.alunoId}`} className="font-semibold text-foreground hover:underline">
                        {a.alunoNome}
                      </Link>
                      <span className="text-sm text-muted-foreground">{a.turma}</span>
                      <Badge variant={VARIANTE[a.situacao]}>{ROTULO[a.situacao]}</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Responsável: {a.responsavel} · mensalidades {a.mensalidades.join(", ")}
                    </p>

                    <div>
                      <div className="flex items-baseline justify-between text-sm">
                        <span>
                          Pago <strong className="tabular-nums">{formatMoney(a.pago)}</strong> de {formatMoney(a.total)}
                        </span>
                        <span className="text-muted-foreground">{percentual}%</span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={percentual} aria-valuemin={0} aria-valuemax={100} aria-label={`Acordo pago: ${percentual}%`}>
                        <div className={cn("h-full rounded-full", a.situacao === "quebrado" ? "bg-danger-600" : "bg-brand-600")} style={{ width: `${percentual}%` }} />
                      </div>
                    </div>

                    {a.situacao === "quebrado" && (
                      <p className="text-sm font-medium text-danger-600">
                        Faltam {formatMoney(a.emFalta)} das parcelas já vencidas. A família voltou para a cobrança do dia.
                      </p>
                    )}
                    {a.situacao === "em_dia" && a.proxima && (
                      <p className="text-sm text-foreground">
                        Próxima: {a.proxima.numero}ª parcela de {formatMoney(a.proxima.aPagar)} em {dataBr(a.proxima.vencimento)}
                        <span className="text-muted-foreground">
                          {" "}
                          ({a.proxima.diasParaVencer === 0 ? "hoje" : `em ${plural(a.proxima.diasParaVencer, "dia", "dias")}`})
                        </span>
                      </p>
                    )}

                    <details className="text-sm">
                      <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Parcelas ({a.parcelasQuitadas} de {a.parcelas.length} quitadas)</summary>
                      <ul className="mt-2 space-y-1">
                        {a.parcelas.map((p, i) => (
                          <li key={p.numero} className="flex justify-between gap-3">
                            <span className={i < a.parcelasQuitadas ? "text-success-600" : ""}>
                              {i < a.parcelasQuitadas ? "✓ " : ""}
                              {p.numero}ª · {dataBr(p.vencimento)}
                            </span>
                            <span className="tabular-nums">{formatMoney(p.valor)}</span>
                          </li>
                        ))}
                      </ul>
                    </details>
                    <p className="text-xs text-muted-foreground">
                      Feito em {dataBr(a.criadoEm)} por {a.criadoPor}
                      {a.observacao ? ` · ${a.observacao}` : ""}
                    </p>
                  </div>

                  {(a.situacao === "em_dia" || a.situacao === "quebrado") && (
                    <Button variant="outline" size="sm" onClick={() => setCancelando(a)}>
                      Cancelar acordo
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {cancelando && <CancelarAcordo item={cancelando} onClose={() => setCancelando(null)} />}
    </div>
  )
}

function CancelarAcordo({ item, onClose }: { item: AcordoCliente; onClose: () => void }) {
  const router = useRouter()
  const [motivo, setMotivo] = useState("")
  const [erro, setErro] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function confirmar() {
    setErro(null)
    startTransition(async () => {
      const r = await cancelarAcordo({ id: item.id, motivo: motivo.trim() || undefined })
      if ("error" in r) {
        setErro(r.error)
        return
      }
      toast.success("Acordo cancelado.")
      onClose()
      router.refresh()
    })
  }

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cancelar acordo</DialogTitle>
          <DialogDescription>
            {item.alunoNome}. As mensalidades voltam a ser cobradas normalmente, com o que ainda falta de cada uma. O que já foi pago continua registrado.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="ac-canc-motivo">Motivo (opcional)</Label>
          <Textarea id="ac-canc-motivo" rows={2} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        </div>
        {erro && (
          <p role="alert" className="text-sm text-destructive">
            {erro}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Manter acordo
          </Button>
          <Button type="button" variant="destructive" onClick={confirmar} disabled={pending}>
            {pending ? "Cancelando…" : "Cancelar acordo"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
