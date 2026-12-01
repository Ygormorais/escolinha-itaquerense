"use client"

import { useMemo, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { CalendarClock, HeartHandshake, Percent, Plus, Wallet } from "lucide-react"
import { toast } from "sonner"
import { criarBeneficio, encerrarBeneficio } from "@/app/actions/beneficios"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { EmptyState } from "@/components/ui/empty-state"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { StatCard } from "@/components/ui/stat-card"
import { Textarea } from "@/components/ui/textarea"
import {
  MODOS_BENEFICIO,
  ROTULO_MODO,
  ROTULO_TIPO,
  TIPOS_BENEFICIO,
  descontoDoBeneficio,
  descreverBeneficio,
  type ModoBeneficio,
  type ResumoSubsidio,
  type SituacaoBeneficio,
  type TipoBeneficio,
} from "@/lib/beneficios"
import { cn, formatMoney, plural } from "@/lib/utils"

export type BeneficioCliente = {
  id: number
  alunoId: number
  alunoNome: string
  turma: string
  alunoAtivo: boolean
  tipo: TipoBeneficio
  modo: ModoBeneficio
  valor: number
  desconto: number
  mensalidade: number
  motivo: string
  aprovadoPor: string
  inicio: string
  fim: string | null
  encerradoMotivo: string | null
  situacao: SituacaoBeneficio
  diasParaFim: number | null
}

type AlunoOpcao = { id: number; nome: string; turma: string; mensalidade: number }

const ROTULO_SITUACAO: Record<SituacaoBeneficio, string> = {
  agendado: "Começa em breve",
  ativo: "Valendo",
  vence_em_breve: "Vence em breve",
  expirado: "Expirado",
  encerrado: "Encerrado",
}

const VARIANTE_SITUACAO: Record<SituacaoBeneficio, "success" | "warning" | "secondary" | "info"> = {
  agendado: "info",
  ativo: "success",
  vence_em_breve: "warning",
  expirado: "secondary",
  encerrado: "secondary",
}

type Aba = "valendo" | "vencendo" | "encerrados" | "todos"

function dataBr(iso: string): string {
  return iso.split("-").reverse().join("/")
}

function hojeIso(): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())
}

export function BeneficiosClient({ itens, resumo, alunos }: { itens: BeneficioCliente[]; resumo: ResumoSubsidio; alunos: AlunoOpcao[] }) {
  const [aba, setAba] = useState<Aba>("valendo")
  const [novo, setNovo] = useState(false)
  const [encerrando, setEncerrando] = useState<BeneficioCliente | null>(null)

  const valendo = itens.filter((i) => i.situacao === "ativo" || i.situacao === "vence_em_breve" || i.situacao === "agendado")
  const vencendo = itens.filter((i) => i.situacao === "vence_em_breve")
  const encerrados = itens.filter((i) => i.situacao === "encerrado" || i.situacao === "expirado")
  const lista = { valendo, vencendo, encerrados, todos: itens }[aba]

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Alunos beneficiados" value={resumo.alunos} description="com bolsa ou desconto valendo" icon={HeartHandshake} variant="brand" />
        <StatCard title="Subsídio por mês" value={formatMoney(resumo.totalMensal)} description="que a escolinha deixa de receber" icon={Wallet} variant="warning" />
        <StatCard title="Da receita cheia" value={`${resumo.percentual.toLocaleString("pt-BR")}%`} description={`de ${formatMoney(resumo.receitaCheia)} por mês`} icon={Percent} />
        <StatCard title="Vencendo em 30 dias" value={vencendo.length} description="precisam de revisão" icon={CalendarClock} variant={vencendo.length > 0 ? "danger" : "default"} />
      </div>

      {resumo.porTipo.length > 0 && (
        <section aria-label="Subsídio por tipo" className="rounded-xl border border-border bg-card p-4">
          <h2 className="text-sm font-semibold text-foreground">Por tipo</h2>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {resumo.porTipo.map((t) => (
              <li key={t.tipo} className="flex items-baseline justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2 text-sm">
                <span>
                  {ROTULO_TIPO[t.tipo]} <span className="text-muted-foreground">· {plural(t.alunos, "aluno", "alunos")}</span>
                </span>
                <strong className="tabular-nums">{formatMoney(t.total)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border">
        <div role="tablist" aria-label="Filtro de benefícios" className="flex gap-1">
          {(
            [
              ["valendo", `Valendo (${valendo.length})`],
              ["vencendo", `Vencendo (${vencendo.length})`],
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
        <Button onClick={() => setNovo(true)} className="mb-2">
          <Plus className="size-4" aria-hidden /> Novo benefício
        </Button>
      </div>

      {lista.length === 0 ? (
        <EmptyState
          icon={HeartHandshake}
          title="Nada por aqui"
          description={aba === "valendo" ? "Nenhuma bolsa ou desconto valendo. Use “Novo benefício” para conceder um." : "Nenhum benefício nesta lista."}
        />
      ) : (
        <ul className="space-y-3" aria-label="Bolsas e descontos">
          {lista.map((b) => (
            <li key={b.id} data-testid="item-beneficio" className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/alunos/${b.alunoId}`} className="font-semibold text-foreground hover:underline">
                      {b.alunoNome}
                    </Link>
                    <span className="text-sm text-muted-foreground">{b.turma}</span>
                    <Badge variant="outline">{ROTULO_TIPO[b.tipo]}</Badge>
                    <Badge variant={VARIANTE_SITUACAO[b.situacao]}>
                      {ROTULO_SITUACAO[b.situacao]}
                      {b.situacao === "vence_em_breve" && b.diasParaFim !== null ? ` · ${plural(b.diasParaFim, "dia", "dias", "hoje")}` : ""}
                    </Badge>
                  </div>
                  <p className="text-sm text-foreground">{descreverBeneficio(b)}</p>
                  <p className="text-sm text-muted-foreground">{b.motivo}</p>
                  <p className="text-xs text-muted-foreground">
                    {dataBr(b.inicio)} {b.fim ? `até ${dataBr(b.fim)}` : "sem data de fim"} · aprovado por {b.aprovadoPor}
                    {b.encerradoMotivo ? ` · encerrado: ${b.encerradoMotivo}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3 lg:flex-col lg:items-end">
                  {b.desconto > 0 && (
                    <p className="text-lg font-bold tabular-nums text-foreground">
                      − {formatMoney(b.desconto)}
                      <span className="block text-xs font-normal text-muted-foreground">paga {formatMoney(b.mensalidade - b.desconto)} de {formatMoney(b.mensalidade)}</span>
                    </p>
                  )}
                  {(b.situacao === "ativo" || b.situacao === "vence_em_breve" || b.situacao === "agendado") && (
                    <Button variant="outline" size="sm" onClick={() => setEncerrando(b)}>
                      Encerrar
                    </Button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {novo && <NovoBeneficio alunos={alunos} onClose={() => setNovo(false)} />}
      {encerrando && <EncerrarBeneficio item={encerrando} onClose={() => setEncerrando(null)} />}
    </div>
  )
}

function NovoBeneficio({ alunos, onClose }: { alunos: AlunoOpcao[]; onClose: () => void }) {
  const router = useRouter()
  const [alunoId, setAlunoId] = useState("")
  const [tipo, setTipo] = useState<TipoBeneficio>("bolsa_social")
  const [modo, setModo] = useState<ModoBeneficio>("integral")
  const [valor, setValor] = useState("")
  const [motivo, setMotivo] = useState("")
  const [inicio, setInicio] = useState(() => hojeIso())
  const [fim, setFim] = useState("")
  const [erro, setErro] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  const aluno = useMemo(() => alunos.find((a) => String(a.id) === alunoId), [alunos, alunoId])
  const numero = Number(valor.replace(",", "."))
  const previa = aluno && (modo === "integral" || numero > 0) ? descontoDoBeneficio({ modo, valor: Number.isFinite(numero) ? numero : 0 }, aluno.mensalidade) : null

  function salvar(event: React.FormEvent) {
    event.preventDefault()
    setErro(null)
    if (!aluno) {
      setErro("Escolha o aluno.")
      return
    }
    startTransition(async () => {
      const r = await criarBeneficio({
        alunoId: aluno.id,
        tipo,
        modo,
        valor: modo === "integral" ? 0 : Number.isFinite(numero) ? numero : 0,
        motivo,
        inicio,
        fim: fim || undefined,
      })
      if ("error" in r) {
        setErro(r.error)
        return
      }
      toast.success("Benefício concedido.")
      onClose()
      router.refresh()
    })
  }

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Novo benefício</DialogTitle>
          <DialogDescription>Vale para as mensalidades geradas daqui em diante. As já geradas mantêm o valor.</DialogDescription>
        </DialogHeader>
        <form onSubmit={salvar} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="ben-aluno">Aluno</Label>
            <Select value={alunoId} onValueChange={(v) => setAlunoId(v ?? "")}>
              <SelectTrigger id="ben-aluno" className="w-full">
                <SelectValue placeholder="Escolha o aluno" />
              </SelectTrigger>
              <SelectContent>
                {alunos.map((a) => (
                  <SelectItem key={a.id} value={String(a.id)}>
                    {a.nome} — {a.turma}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ben-tipo">Tipo</Label>
              <Select value={tipo} onValueChange={(v) => setTipo(v as TipoBeneficio)}>
                <SelectTrigger id="ben-tipo" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIPOS_BENEFICIO.map((t) => (
                    <SelectItem key={t} value={t}>
                      {ROTULO_TIPO[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ben-modo">Como abate</Label>
              <Select value={modo} onValueChange={(v) => setModo(v as ModoBeneficio)}>
                <SelectTrigger id="ben-modo" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MODOS_BENEFICIO.map((m) => (
                    <SelectItem key={m} value={m}>
                      {ROTULO_MODO[m]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {modo !== "integral" && (
            <div className="space-y-1.5">
              <Label htmlFor="ben-valor">{modo === "percentual" ? "Percentual (%)" : "Valor por mês (R$)"}</Label>
              <Input id="ben-valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder={modo === "percentual" ? "30" : "50,00"} />
            </div>
          )}
          {aluno && previa !== null && (
            <p className="rounded-lg bg-muted/50 p-3 text-sm" aria-live="polite">
              Abate <strong>{formatMoney(previa)}</strong> da mensalidade de {formatMoney(aluno.mensalidade)}: a família paga <strong>{formatMoney(aluno.mensalidade - previa)}</strong> por mês.
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ben-inicio">Começa em</Label>
              <Input id="ben-inicio" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ben-fim">Termina em (opcional)</Label>
              <Input id="ben-fim" type="date" min={inicio} value={fim} onChange={(e) => setFim(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ben-motivo">Motivo</Label>
            <Textarea id="ben-motivo" rows={3} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: família sem renda fixa, avaliada pela coordenação" />
          </div>
          {erro && (
            <p id="beneficio-erro" role="alert" className="text-sm text-destructive">
              {erro}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Salvando…" : "Conceder benefício"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function EncerrarBeneficio({ item, onClose }: { item: BeneficioCliente; onClose: () => void }) {
  const router = useRouter()
  const [motivo, setMotivo] = useState("")
  const [erro, setErro] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function confirmar() {
    setErro(null)
    startTransition(async () => {
      const r = await encerrarBeneficio({ id: item.id, motivo: motivo.trim() || undefined })
      if ("error" in r) {
        setErro(r.error)
        return
      }
      toast.success("Benefício encerrado.")
      onClose()
      router.refresh()
    })
  }

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Encerrar benefício</DialogTitle>
          <DialogDescription>
            {item.alunoNome} · {ROTULO_TIPO[item.tipo]}. As mensalidades já geradas não mudam; as próximas voltam ao valor sem este benefício.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="ben-enc-motivo">Motivo (opcional)</Label>
          <Textarea id="ben-enc-motivo" rows={2} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        </div>
        {erro && (
          <p role="alert" className="text-sm text-destructive">
            {erro}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Manter
          </Button>
          <Button type="button" variant="destructive" onClick={confirmar} disabled={pending}>
            {pending ? "Encerrando…" : "Encerrar benefício"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
