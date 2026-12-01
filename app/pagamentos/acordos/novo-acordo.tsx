"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { criarAcordo } from "@/app/actions/acordos"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { INTERVALOS_ACORDO, MAX_PARCELAS, ROTULO_INTERVALO, gerarParcelas, type IntervaloAcordo } from "@/lib/acordos"
import { formatMoney } from "@/lib/utils"

export type MensalidadeDoAcordo = { id: number; mesReferencia: string; vencimento: string; restante: number }

function hojeIso(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())
}

function somarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T00:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

const dataBr = (iso: string) => iso.split("-").reverse().join("/")

export function NovoAcordo({
  alunoId,
  alunoNome,
  mensalidades,
  onClose,
}: {
  alunoId: number
  alunoNome: string
  mensalidades: MensalidadeDoAcordo[]
  onClose: () => void
}) {
  const router = useRouter()
  const [escolhidas, setEscolhidas] = useState<Set<number>>(() => new Set(mensalidades.map((m) => m.id)))
  const [parcelas, setParcelas] = useState("3")
  const [primeira, setPrimeira] = useState(() => somarDias(hojeIso(), 7))
  const [intervalo, setIntervalo] = useState<IntervaloAcordo>("mensal")
  const [observacao, setObservacao] = useState("")
  const [erro, setErro] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const total = useMemo(() => Math.round(mensalidades.filter((m) => escolhidas.has(m.id)).reduce((s, m) => s + m.restante, 0) * 100) / 100, [mensalidades, escolhidas])
  const plano = useMemo(
    () => (total > 0 && /^\d{4}-\d{2}-\d{2}$/.test(primeira) ? gerarParcelas({ total, parcelas: Number(parcelas), primeiroVencimento: primeira, intervalo }) : []),
    [total, parcelas, primeira, intervalo],
  )

  function alternar(id: number) {
    setEscolhidas((atual) => {
      const novo = new Set(atual)
      if (novo.has(id)) novo.delete(id)
      else novo.add(id)
      return novo
    })
  }

  function salvar(event: React.FormEvent) {
    event.preventDefault()
    setErro(null)
    startTransition(async () => {
      const r = await criarAcordo({
        alunoId,
        pagamentoIds: [...escolhidas],
        parcelas: Number(parcelas),
        primeiroVencimento: primeira,
        intervalo,
        observacao: observacao.trim() || undefined,
      })
      if ("error" in r) {
        setErro(r.error)
        return
      }
      toast.success("Acordo criado.")
      onClose()
      router.refresh()
    })
  }

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Fazer acordo</DialogTitle>
          <DialogDescription>
            {alunoNome}. Enquanto as parcelas estiverem em dia, a família não é cobrada pelo atraso. O pagamento é registrado normalmente em cada mensalidade.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={salvar} className="space-y-4" noValidate>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">Mensalidades incluídas</legend>
            {mensalidades.map((m) => (
              <label key={m.id} className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                <span className="flex items-center gap-2">
                  <input type="checkbox" checked={escolhidas.has(m.id)} onChange={() => alternar(m.id)} className="size-4 accent-[var(--color-brand-600)]" />
                  {m.mesReferencia} <span className="text-muted-foreground">vence em {dataBr(m.vencimento)}</span>
                </span>
                <strong className="tabular-nums">{formatMoney(m.restante)}</strong>
              </label>
            ))}
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="ac-parcelas">Parcelas</Label>
              <Select value={parcelas} onValueChange={(v) => setParcelas(v ?? "3")}>
                <SelectTrigger id="ac-parcelas" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: MAX_PARCELAS }, (_, i) => i + 1).map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n}x
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ac-primeira">Primeira parcela</Label>
              <Input id="ac-primeira" type="date" min={hojeIso()} value={primeira} onChange={(e) => setPrimeira(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ac-intervalo">Repetir</Label>
              <Select value={intervalo} onValueChange={(v) => setIntervalo((v ?? "mensal") as IntervaloAcordo)}>
                <SelectTrigger id="ac-intervalo" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INTERVALOS_ACORDO.map((i) => (
                    <SelectItem key={i} value={i}>
                      {ROTULO_INTERVALO[i]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {plano.length > 0 && (
            <div className="rounded-lg bg-muted/50 p-3 text-sm" aria-live="polite">
              <p className="font-medium text-foreground">
                Total {formatMoney(total)} em {plano.length}x
              </p>
              <ul className="mt-1.5 space-y-0.5 text-muted-foreground">
                {plano.map((p) => (
                  <li key={p.numero} className="flex justify-between gap-3">
                    <span>
                      {p.numero}ª parcela · {dataBr(p.vencimento)}
                    </span>
                    <span className="tabular-nums">{formatMoney(p.valor)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="ac-obs">Observação (opcional)</Label>
            <Textarea id="ac-obs" rows={2} maxLength={300} value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="O que ficou combinado com a família" />
          </div>
          {erro && (
            <p id="acordo-erro" role="alert" className="text-sm text-destructive">
              {erro}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending || escolhidas.size === 0}>
              {pending ? "Salvando…" : "Criar acordo"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
