"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { BellRing, CalendarClock, CheckCircle2, Handshake, MessageCircle, PhoneCall, Wallet } from "lucide-react"
import { toast } from "sonner"
import { registrarContatoCobranca } from "@/app/actions/contato-cobranca"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { EmptyState } from "@/components/ui/empty-state"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { NovoAcordo } from "@/app/pagamentos/acordos/novo-acordo"
import { StatCard } from "@/components/ui/stat-card"
import { Textarea } from "@/components/ui/textarea"
import {
  CANAIS_CONTATO,
  RESULTADOS_CONTATO,
  ROTULO_ETAPA,
  ROTULO_RESULTADO,
  type CanalContato,
  type EtapaCobranca,
  type ResultadoContato,
} from "@/lib/regua-cobranca"
import { cn, formatMoney, plural } from "@/lib/utils"

export type ItemFilaCliente = {
  alunoId: number
  nome: string
  turma: string
  responsavel: string
  etapa: EtapaCobranca
  diasAtraso: number
  totalRestante: number
  meses: string[]
  paraHoje: boolean
  motivo: string
  ultimoContato: { resultado: ResultadoContato; em: string } | null
  whatsappHref: string | null
  emAberto: { id: number; mesReferencia: string; vencimento: string; restante: number }[]
  acordoQuebrado: boolean
}

const ROTULO_CANAL: Record<CanalContato, string> = { whatsapp: "WhatsApp", ligacao: "Ligação", presencial: "Pessoalmente", outro: "Outro" }

const VARIANTE_ETAPA: Record<EtapaCobranca, "info" | "warning" | "destructive"> = {
  lembrete: "info",
  acordo: "info",
  atraso_leve: "warning",
  atraso_medio: "warning",
  atraso_grave: "destructive",
}

function hojeIso(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())
}

function somarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T00:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

function dataCurta(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" })
}

export function FilaCobrancaClient({ itens }: { itens: ItemFilaCliente[] }) {
  const [aba, setAba] = useState<"hoje" | "todos">("hoje")
  const [registrando, setRegistrando] = useState<{ item: ItemFilaCliente; resultadoInicial: ResultadoContato } | null>(null)
  const [fazendoAcordo, setFazendoAcordo] = useState<ItemFilaCliente | null>(null)

  const paraHoje = itens.filter((i) => i.paraHoje)
  const aguardando = itens.filter((i) => !i.paraHoje)
  const valorHoje = paraHoje.reduce((s, i) => s + i.totalRestante, 0)
  const lista = aba === "hoje" ? paraHoje : itens

  return (
    <div className="space-y-6">
      <p className="rounded-xl border border-border bg-card p-3 text-sm text-muted-foreground sm:hidden">
        <strong className="text-foreground">{plural(paraHoje.length, "família", "famílias")}</strong> para procurar hoje ·{" "}
        <strong className="text-foreground">{formatMoney(valorHoje)}</strong> em aberto · {aguardando.length} aguardando retorno
      </p>
      <div className="hidden gap-4 sm:grid sm:grid-cols-3">
        <StatCard title="Para procurar hoje" value={paraHoje.length} description={plural(paraHoje.length, "família", "famílias")} icon={BellRing} variant="brand" />
        <StatCard title="Valor dessas famílias" value={formatMoney(valorHoje)} description="em aberto" icon={Wallet} variant="warning" />
        <StatCard title="Aguardando retorno" value={aguardando.length} description="já procuradas ou com data combinada" icon={CalendarClock} />
      </div>

      <div role="tablist" aria-label="Filtro da fila" className="flex gap-1 border-b border-border">
        {(
          [
            ["hoje", `Para hoje (${paraHoje.length})`],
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
          title={aba === "hoje" ? "Ninguém para procurar hoje" : "Nenhuma mensalidade pedindo cobrança"}
          description={
            aba === "hoje"
              ? "Todas as famílias com mensalidade em atraso ou perto de vencer já foram procuradas dentro do prazo."
              : "Não há mensalidade vencida nem vencendo nos próximos 3 dias."
          }
        />
      ) : (
        <ul className="space-y-3" aria-label="Famílias a procurar">
          {lista.map((item) => (
            <li key={item.alunoId} data-testid="item-cobranca" className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/pagamentos?aluno=${item.alunoId}`} className="font-semibold text-foreground hover:underline">
                      {item.nome}
                    </Link>
                    <span className="text-sm text-muted-foreground">{item.turma}</span>
                    <Badge variant={VARIANTE_ETAPA[item.etapa]}>
                      {ROTULO_ETAPA[item.etapa]}
                      {item.diasAtraso > 0 ? ` · ${item.diasAtraso} dias` : ""}
                    </Badge>
                    {item.acordoQuebrado && <Badge variant="destructive">Acordo não cumprido</Badge>}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Responsável: {item.responsavel} · {item.meses.join(", ")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {item.ultimoContato
                      ? `Último contato em ${dataCurta(item.ultimoContato.em)}: ${ROTULO_RESULTADO[item.ultimoContato.resultado]}. `
                      : ""}
                    {item.motivo}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-3 lg:justify-end">
                  <p className="text-lg font-bold tabular-nums text-foreground">{formatMoney(item.totalRestante)}</p>
                  {item.whatsappHref ? (
                    <a
                      href={item.whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setRegistrando({ item, resultadoInicial: "enviado" })}
                      className={buttonVariants({ size: "sm" })}
                    >
                      <MessageCircle className="size-4" aria-hidden /> WhatsApp
                    </a>
                  ) : (
                    <span className="text-xs text-muted-foreground">Sem telefone válido</span>
                  )}
                  <Button variant="outline" size="sm" onClick={() => setRegistrando({ item, resultadoInicial: "sem_resposta" })}>
                    <PhoneCall className="size-4" aria-hidden /> Registrar contato
                  </Button>
                  {item.emAberto.length > 0 && item.etapa !== "acordo" && (
                    <Button variant="outline" size="sm" onClick={() => setFazendoAcordo(item)}>
                      <Handshake className="size-4" aria-hidden /> Fazer acordo
                    </Button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {fazendoAcordo && (
        <NovoAcordo
          key={fazendoAcordo.alunoId}
          alunoId={fazendoAcordo.alunoId}
          alunoNome={fazendoAcordo.nome}
          mensalidades={fazendoAcordo.emAberto}
          onClose={() => setFazendoAcordo(null)}
        />
      )}

      {registrando && (
        <RegistrarContato
          key={`${registrando.item.alunoId}-${registrando.resultadoInicial}`}
          item={registrando.item}
          resultadoInicial={registrando.resultadoInicial}
          onClose={() => setRegistrando(null)}
        />
      )}
    </div>
  )
}

function RegistrarContato({ item, resultadoInicial, onClose }: { item: ItemFilaCliente; resultadoInicial: ResultadoContato; onClose: () => void }) {
  const router = useRouter()
  const [resultado, setResultado] = useState<ResultadoContato>(resultadoInicial)
  const [canal, setCanal] = useState<CanalContato>("whatsapp")
  const [retomar, setRetomar] = useState("")
  const [observacao, setObservacao] = useState("")
  const [erro, setErro] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const hoje = hojeIso()

  function salvar(event: React.FormEvent) {
    event.preventDefault()
    setErro(null)
    startTransition(async () => {
      const r = await registrarContatoCobranca({
        alunoId: item.alunoId,
        canal,
        resultado,
        etapa: item.etapa,
        observacao: observacao.trim() || undefined,
        proximoContatoEm: retomar || undefined,
      })
      if ("error" in r) {
        setErro(r.error)
        return
      }
      toast.success("Contato registrado.")
      onClose()
      router.refresh()
    })
  }

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Registrar contato</DialogTitle>
          <DialogDescription>
            {item.nome} · {item.responsavel}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={salvar} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="cob-resultado">Como foi</Label>
            <Select value={resultado} onValueChange={(v) => setResultado(v as ResultadoContato)}>
              <SelectTrigger id="cob-resultado" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RESULTADOS_CONTATO.map((r) => (
                  <SelectItem key={r} value={r}>
                    {ROTULO_RESULTADO[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cob-canal">Canal</Label>
              <Select value={canal} onValueChange={(v) => setCanal(v as CanalContato)}>
                <SelectTrigger id="cob-canal" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CANAIS_CONTATO.map((c) => (
                    <SelectItem key={c} value={c}>
                      {ROTULO_CANAL[c]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cob-retomar">{resultado === "prometeu" ? "Prometeu pagar até" : "Retomar em (opcional)"}</Label>
              <Input id="cob-retomar" type="date" min={hoje} value={retomar} onChange={(e) => setRetomar(e.target.value)} />
            </div>
          </div>
          <div className="flex flex-wrap gap-2" aria-label="Atalhos de data">
            {[
              ["Amanhã", 1],
              ["Em 3 dias", 3],
              ["Em 7 dias", 7],
            ].map(([rotulo, dias]) => (
              <button
                key={rotulo}
                type="button"
                onClick={() => setRetomar(somarDias(hoje, dias as number))}
                className="rounded-full border border-border px-3 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {rotulo}
              </button>
            ))}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cob-obs">Observação (opcional)</Label>
            <Textarea id="cob-obs" rows={3} maxLength={500} value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="O que ficou combinado" />
          </div>
          {erro && (
            <p id="cobranca-erro" role="alert" className="text-sm text-destructive">
              {erro}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Salvando…" : "Salvar contato"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
