'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, CheckCircle2, Loader2, Mail, Paperclip, Send, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { htmlEmailRelatorio, type ResumoEmailRelatorio } from '@/lib/email/relatorio-email'

type Dados = {
  resumo: ResumoEmailRelatorio
  assunto: string
  para: string[]
  cc: string[]
  remetente: string | null
  remetenteNome: string | null
  pronto: boolean
  disponivel: boolean
}

const CHAVE_SAUDACAO = 'relatorio-email-saudacao'
const campo =
  'h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50'

const separar = (s: string) =>
  s
    .split(/[;,\n]/)
    .map((x) => x.trim())
    .filter(Boolean)

/** Botão "Enviar por e-mail" + janela com a prévia exata do e-mail. */
export function EnviarRelatorioEmail({ mes }: { mes: string[] }) {
  const [aberto, setAberto] = useState(false)
  return (
    <>
      <Button variant="secondary" onClick={() => setAberto(true)} className="shrink-0">
        <Mail className="size-4" />
        Enviar por e-mail
      </Button>
      {aberto && <JanelaEnvio mes={mes} onFechar={() => setAberto(false)} />}
    </>
  )
}

function JanelaEnvio({ mes, onFechar }: { mes: string[]; onFechar: () => void }) {
  const [dados, setDados] = useState<Dados | null>(null)
  const [erroCarga, setErroCarga] = useState<string | null>(null)
  const [para, setPara] = useState('')
  const [cc, setCc] = useState('')
  const [assunto, setAssunto] = useState('')
  const [saudacao, setSaudacao] = useState('Prezados,')
  const [mensagem, setMensagem] = useState('')
  const [confirmando, setConfirmando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null)

  useEffect(() => {
    const salva = window.localStorage.getItem(CHAVE_SAUDACAO)
    if (salva) setSaudacao(salva)
    const qs = mes.length ? `?mes=${encodeURIComponent(mes.join(','))}` : ''
    fetch(`/relatorios/email${qs}`, { cache: 'no-store' })
      .then(async (r) => {
        const j = await r.json()
        if (!r.ok) throw new Error(j.error ?? 'Falha ao carregar.')
        const d = j as Dados
        setDados(d)
        setPara(d.para.join('; '))
        setCc(d.cc.join('; '))
        setAssunto(d.assunto)
      })
      .catch((e: Error) => setErroCarga(e.message))
  }, [mes])

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !enviando && onFechar()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [enviando, onFechar])

  const html = useMemo(
    () =>
      dados
        ? htmlEmailRelatorio(dados.resumo, {
            saudacao,
            mensagem,
            assinaturaNome: dados.remetenteNome || dados.remetente || 'Winners Corretora',
            // Absoluto: a prévia roda num iframe srcDoc sem a URL da página.
            logoSrc: `${window.location.origin}/brand/winners-horizontal.png`,
          })
        : '',
    [dados, saudacao, mensagem],
  )

  const listaPara = separar(para)
  const listaCc = separar(cc)

  async function disparar() {
    setEnviando(true)
    setResultado(null)
    try {
      window.localStorage.setItem(CHAVE_SAUDACAO, saudacao)
      const r = await fetch('/relatorios/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mes, para: listaPara, cc: listaCc, assunto, saudacao, mensagem }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error ?? 'Falha no envio.')
      setResultado({
        ok: true,
        texto: `E-mail enviado para ${[...j.para, ...j.cc].join(', ')}.${j.copiaEnviados ? ' A cópia está em Itens Enviados.' : ' Não consegui guardar a cópia em Itens Enviados.'}`,
      })
    } catch (e) {
      setResultado({ ok: false, texto: (e as Error).message })
    } finally {
      setEnviando(false)
      setConfirmando(false)
    }
  }

  const enviado = resultado?.ok === true

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-label="Enviar relatório por e-mail">
      <div className="flex max-h-[95vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xl">
        <div className="flex items-center gap-2 border-b border-border px-5 py-3">
          <Mail className="size-4 text-primary" />
          <h2 className="text-base font-semibold text-foreground">Enviar relatório por e-mail</h2>
          <button type="button" onClick={onFechar} disabled={enviando} className="ml-auto rounded-md p-1 text-muted-foreground hover:bg-muted" aria-label="Fechar">
            <X className="size-4" />
          </button>
        </div>

        {erroCarga ? (
          <p className="p-6 text-sm text-destructive">{erroCarga}</p>
        ) : !dados ? (
          <p className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Montando a prévia…
          </p>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[360px_1fr]">
            {/* Campos */}
            <div className="flex flex-col gap-3 overflow-y-auto border-b border-border p-5 lg:border-b-0 lg:border-r">
              {!dados.pronto && (
                <p className="flex gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">
                  <AlertTriangle className="size-4 shrink-0" />
                  <span>
                    Falta configurar o e-mail de envio em{' '}
                    <Link href="/configuracoes?aba=email" className="font-medium underline">
                      Configurações → E-mail de envio
                    </Link>
                    .
                  </span>
                </p>
              )}
              <Campo rotulo="De">
                <input value={dados.remetente ? `${dados.remetenteNome ? `${dados.remetenteNome} <${dados.remetente}>` : dados.remetente}` : '—'} readOnly className={`${campo} bg-muted/40 text-muted-foreground`} />
              </Campo>
              <Campo rotulo="Para" dica="Separe com ponto e vírgula">
                <textarea value={para} onChange={(e) => setPara(e.target.value)} rows={2} disabled={enviado} className={`${campo} h-auto py-2`} />
              </Campo>
              <Campo rotulo="Cc">
                <input value={cc} onChange={(e) => setCc(e.target.value)} disabled={enviado} className={campo} />
              </Campo>
              <Campo rotulo="Assunto">
                <input value={assunto} onChange={(e) => setAssunto(e.target.value)} disabled={enviado} className={campo} />
              </Campo>
              <Campo rotulo="Saudação">
                <input value={saudacao} onChange={(e) => setSaudacao(e.target.value)} disabled={enviado} className={campo} />
              </Campo>
              <Campo rotulo="Mensagem adicional" dica="Opcional — entra depois do primeiro parágrafo">
                <textarea value={mensagem} onChange={(e) => setMensagem(e.target.value)} rows={3} disabled={enviado} className={`${campo} h-auto py-2`} />
              </Campo>
              <p className="flex items-start gap-2 rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">
                <Paperclip className="mt-0.5 size-3.5 shrink-0" />
                <span>
                  Anexo: <span className="font-medium text-foreground">{dados.resumo.nomeAnexo}</span> — sempre a versão
                  anonimizada (LGPD), gerada na hora do envio.
                </span>
              </p>

              {resultado && (
                <p className={`flex gap-2 text-sm ${resultado.ok ? 'text-emerald-600' : 'text-destructive'}`}>
                  {resultado.ok ? <CheckCircle2 className="size-4 shrink-0" /> : <AlertTriangle className="size-4 shrink-0" />}
                  {resultado.texto}
                </p>
              )}

              <div className="mt-auto flex flex-col gap-2 pt-2">
                {enviado ? (
                  <Button onClick={onFechar}>Fechar</Button>
                ) : confirmando ? (
                  <div className="flex flex-col gap-2 rounded-md border border-primary/30 bg-primary/5 p-3">
                    <p className="text-sm text-foreground">
                      Enviar agora para <strong>{[...listaPara, ...listaCc].join(', ')}</strong>?
                    </p>
                    <div className="flex gap-2">
                      <Button onClick={disparar} disabled={enviando} className="flex-1">
                        {enviando ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                        {enviando ? 'Gerando o PDF e enviando…' : 'Confirmar envio'}
                      </Button>
                      <Button variant="secondary" onClick={() => setConfirmando(false)} disabled={enviando}>
                        Voltar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button onClick={() => setConfirmando(true)} disabled={!dados.pronto || listaPara.length === 0 || !assunto.trim()}>
                    <Send className="size-4" />
                    Disparar e-mail
                  </Button>
                )}
              </div>
            </div>

            {/* Prévia */}
            <div className="flex min-h-0 flex-col bg-muted/30">
              <p className="border-b border-border px-5 py-2 text-xs text-muted-foreground">
                Prévia — é exatamente este e-mail que vai sair.
              </p>
              <iframe title="Prévia do e-mail" srcDoc={html} sandbox="allow-same-origin" className="min-h-[60vh] w-full flex-1 bg-white" />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function Campo({ rotulo, dica, children }: { rotulo: string; dica?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium text-foreground">
        {rotulo}
        {dica && <span className="ml-2 text-xs font-normal text-muted-foreground">{dica}</span>}
      </span>
      {children}
    </label>
  )
}
