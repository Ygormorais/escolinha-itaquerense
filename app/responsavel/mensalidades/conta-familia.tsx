"use client"

import { useState } from "react"
import { CheckCircle2, Copy, Handshake, MessageCircle } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { buildWhatsAppHref } from "@/lib/browser-safety"
import type { ContaFamilia, ParcelaPortal } from "@/lib/conta-familia"
import { cn, formatMoney, plural } from "@/lib/utils"

export type AcordoPortal = {
  id: number
  alunoId: number
  alunoNome: string
  situacao: "em_dia" | "quebrado"
  total: number
  pago: number
  restante: number
  emFalta: number
  parcelas: ParcelaPortal[]
  proxima: { numero: number; vencimento: string; aPagar: number; diasParaVencer: number } | null
}

const dataBr = (iso: string) => iso.split("-").reverse().join("/")

function nomeDoMes(mes: string): string {
  const [ano, m] = mes.split("-").map(Number)
  return `${["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"][m - 1]}/${ano}`
}

function CopiarPix({ chave }: { chave: string }) {
  const [copiado, setCopiado] = useState(false)
  async function copiar() {
    try {
      await navigator.clipboard.writeText(chave)
      setCopiado(true)
      toast.success("Chave PIX copiada.")
      setTimeout(() => setCopiado(false), 2500)
    } catch {
      toast.error("Não consegui copiar. Selecione a chave e copie manualmente.")
    }
  }
  return (
    <button
      type="button"
      onClick={copiar}
      className={buttonVariants({ variant: "outline", size: "sm" })}
      aria-label={`Copiar chave PIX ${chave}`}
    >
      {copiado ? <CheckCircle2 className="size-4 text-success-600" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      {copiado ? "Copiada" : "Copiar chave PIX"}
    </button>
  )
}

/** O que a família deve agora, por situação e por item, com como pagar e a quem pedir ajuda. */
export function ContaDaFamilia({ conta, pix, whatsapp, clube, responsavelNome }: { conta: ContaFamilia; pix: string; whatsapp: string; clube: string; responsavelNome: string }) {
  const quitada = conta.total === 0
  const mensagem = `Olá! Sou ${responsavelNome}. Queria conversar sobre as mensalidades${conta.atrasado > 0 ? " em atraso" : ""}.`
  return (
    <Card data-testid="conta-familia" className="overflow-hidden border-border/80 shadow-sm">
      <CardHeader className="border-b border-border bg-[var(--color-paper-50)]/60 pb-4 dark:bg-muted/30">
        <CardTitle className="font-heading text-xl font-extrabold">
          <span className="border-l-4 border-brand-600 pl-2.5">Conta da família</span>
        </CardTitle>
        <p className="text-sm text-[var(--color-ink-700)]">O que está em aberto, o que já está combinado em acordo e como pagar.</p>
      </CardHeader>
      <CardContent className="space-y-5 p-5">
        {quitada ? (
          <p className="flex items-center gap-2 text-sm font-medium text-success-600">
            <CheckCircle2 className="size-5" aria-hidden /> Tudo em dia. Obrigado por manter as mensalidades certinhas!
          </p>
        ) : (
          <>
            <dl className="grid grid-cols-3 gap-2 sm:gap-3">
              <div className={cn("rounded-xl border p-2.5 sm:p-3", conta.atrasado > 0 ? "border-danger-600/30 bg-danger-50 dark:bg-danger-600/10" : "border-border")}>
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-xs">Vencido</dt>
                <dd className={cn("mt-1 text-base font-extrabold tabular-nums sm:text-xl", conta.atrasado > 0 ? "text-danger-600" : "text-foreground")}>{formatMoney(conta.atrasado)}</dd>
              </div>
              <div className="rounded-xl border border-border p-2.5 sm:p-3">
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-xs">A vencer</dt>
                <dd className="mt-1 text-base font-extrabold tabular-nums text-foreground sm:text-xl">{formatMoney(conta.aVencer)}</dd>
              </div>
              <div className="rounded-xl border border-border p-2.5 sm:p-3">
                <dt className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground sm:text-xs">Em acordo</dt>
                <dd className="mt-1 text-base font-extrabold tabular-nums text-foreground sm:text-xl">{formatMoney(conta.emAcordo)}</dd>
              </div>
            </dl>

            <ul className="divide-y divide-border rounded-xl border border-border" aria-label="Itens em aberto">
              {conta.itens.map((i) => (
                <li key={`${i.alunoId}-${i.mes}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                  <span>
                    <strong className="font-semibold">{i.alunoNome}</strong> · mensalidade de {nomeDoMes(i.mes)}
                    <span className="ml-2 inline-flex">
                      {i.noAcordo ? (
                        <Badge variant="info">No acordo</Badge>
                      ) : i.situacao === "atrasado" ? (
                        <Badge variant="destructive">Vencida{i.vencimento ? ` em ${dataBr(i.vencimento)}` : ""}</Badge>
                      ) : (
                        <Badge variant="secondary">Vence{i.vencimento ? ` em ${dataBr(i.vencimento)}` : ""}</Badge>
                      )}
                    </span>
                  </span>
                  <span className="font-semibold tabular-nums">{formatMoney(i.restante)}</span>
                </li>
              ))}
            </ul>

            {conta.atrasado > 0 && (
              <p className="text-sm text-foreground">
                Se está difícil pagar tudo agora, <strong>fale com a secretaria</strong>: dá para combinar o pagamento em parcelas.
              </p>
            )}
          </>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
          {pix && !quitada && (
            <div className="mr-auto min-w-0 text-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Pagar por PIX</p>
              <p className="break-all font-mono text-sm text-foreground">{pix}</p>
            </div>
          )}
          {pix && !quitada && <CopiarPix chave={pix} />}
          <a href={buildWhatsAppHref(whatsapp, mensagem)} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: quitada ? "outline" : "default", size: "sm" })}>
            <MessageCircle className="size-4" aria-hidden /> Falar com a secretaria
          </a>
        </div>
        {!quitada && <p className="text-xs text-muted-foreground">Depois de pagar, envie o comprovante pelo WhatsApp da {clube}. A baixa aparece aqui e o recibo fica disponível na mensalidade.</p>}
      </CardContent>
    </Card>
  )
}

/** Acordo de pagamento do aluno: quanto já foi pago, parcelas e a próxima. */
export function AcordoDoAluno({ acordo }: { acordo: AcordoPortal }) {
  const percentual = acordo.total > 0 ? Math.min(100, Math.round((acordo.pago / acordo.total) * 100)) : 0
  const quebrado = acordo.situacao === "quebrado"
  return (
    <section data-testid="acordo-portal" aria-label={`Acordo de pagamento de ${acordo.alunoNome}`} className={cn("space-y-3 border-b border-border px-5 py-4", quebrado ? "bg-danger-50/60 dark:bg-danger-600/10" : "bg-info-50/60 dark:bg-info-600/10")}>
      <div className="flex flex-wrap items-center gap-2">
        <Handshake className="size-4 text-brand-700" aria-hidden />
        <h3 className="text-sm font-bold text-foreground">Acordo de pagamento</h3>
        <Badge variant={quebrado ? "destructive" : "info"}>{quebrado ? "Parcela vencida" : "Em dia"}</Badge>
      </div>
      <div>
        <div className="flex items-baseline justify-between text-sm">
          <span>
            Pago <strong className="tabular-nums">{formatMoney(acordo.pago)}</strong> de {formatMoney(acordo.total)}
          </span>
          <span className="text-muted-foreground">{percentual}%</span>
        </div>
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={percentual} aria-valuemin={0} aria-valuemax={100} aria-label={`Acordo pago: ${percentual}%`}>
          <div className={cn("h-full rounded-full", quebrado ? "bg-danger-600" : "bg-brand-600")} style={{ width: `${percentual}%` }} />
        </div>
      </div>
      {quebrado ? (
        <p className="text-sm font-medium text-danger-600">
          Uma parcela venceu sem pagamento: faltam {formatMoney(acordo.emFalta)}. Fale com a secretaria para acertar ou combinar um novo prazo.
        </p>
      ) : (
        acordo.proxima && (
          <p className="text-sm text-foreground">
            Próxima parcela: <strong className="tabular-nums">{formatMoney(acordo.proxima.aPagar)}</strong> em {dataBr(acordo.proxima.vencimento)}
            <span className="text-muted-foreground"> ({acordo.proxima.diasParaVencer === 0 ? "hoje" : `em ${plural(acordo.proxima.diasParaVencer, "dia", "dias")}`})</span>
          </p>
        )
      )}
      <ul className="grid gap-1 text-sm sm:grid-cols-2" aria-label="Parcelas do acordo">
        {acordo.parcelas.map((p) => (
          <li key={p.numero} className="flex justify-between gap-3">
            <span className={p.quitada ? "text-success-600" : "text-foreground"}>
              {p.quitada ? "✓ " : ""}
              {p.numero}ª parcela · {dataBr(p.vencimento)}
            </span>
            <span className="tabular-nums">{formatMoney(p.valor)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
