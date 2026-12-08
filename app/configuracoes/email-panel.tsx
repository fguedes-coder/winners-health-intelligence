'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle2, CircleDashed, KeyRound, Mail, PlugZap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { ConfigEmail } from '@/lib/email/envio'
import { salvarConfigEmail, testarEmail } from './email-actions'

const data = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—'

const campo =
  'h-9 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50'

export function EmailPanel({ config }: { config: ConfigEmail }) {
  const router = useRouter()
  const formRef = useRef<HTMLFormElement>(null)
  const [salvando, startSalvar] = useTransition()
  const [testando, startTeste] = useTransition()
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null)
  const pronto = Boolean(config.remetente) && config.senhaCadastrada

  function salvar(formData: FormData) {
    setMsg(null)
    startSalvar(async () => {
      const r = await salvarConfigEmail(formData)
      if (r.ok) {
        setMsg({ tipo: 'ok', texto: 'Salvo. Use "Testar conexão" para conferir o login.' })
        const senha = formRef.current?.elements.namedItem('senha') as HTMLInputElement | null
        if (senha) senha.value = ''
        router.refresh()
      } else setMsg({ tipo: 'erro', texto: r.error ?? 'Falha ao salvar.' })
    })
  }

  function testar() {
    setMsg(null)
    startTeste(async () => {
      const r = await testarEmail()
      setMsg({ tipo: r.ok ? 'ok' : 'erro', texto: r.mensagem })
    })
  }

  return (
    <Card className="max-w-4xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Mail className="size-4 text-primary" />
          E-mail de envio do relatório
          {pronto ? (
            <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-600">
              <CheckCircle2 className="size-3.5" /> configurado
            </span>
          ) : (
            <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-600">
              <CircleDashed className="size-3.5" /> falta configurar
            </span>
          )}
        </CardTitle>
        <CardDescription>
          O relatório sai pela sua caixa da Winners (o mesmo servidor do Outlook) e uma cópia fica em Itens Enviados.
          Use uma <strong>senha de aplicativo</strong> do e-mail (mailcow → Senhas de aplicativo, com SMTP e IMAP), não
          a senha principal. Ela fica guardada criptografada no banco e não aparece nesta tela.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!config.disponivel ? (
          <p className="text-sm text-muted-foreground">O banco ainda não foi preparado para o envio por e-mail.</p>
        ) : (
          <>
            {config.senhaCadastrada && (
              <p className="text-sm text-muted-foreground">Senha cadastrada em {data(config.senhaAtualizadaEm)}.</p>
            )}
            <form ref={formRef} action={salvar} className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium">E-mail do remetente</span>
                <input name="remetente" type="email" defaultValue={config.remetente ?? ''} autoComplete="off" className={campo} />
              </label>
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium">Nome (assinatura)</span>
                <input name="nome" defaultValue={config.remetenteNome ?? ''} placeholder="Ex.: Fernando Guedes" className={campo} />
              </label>
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="flex items-center gap-2 font-medium">
                  <KeyRound className="size-4 text-primary" /> {config.senhaCadastrada ? 'Trocar a senha' : 'Senha de aplicativo'}
                </span>
                <input name="senha" type="password" autoComplete="new-password" spellCheck={false} className={campo} />
              </label>
              <div className="flex gap-2 sm:col-span-3">
                <Button type="submit" disabled={salvando}>
                  {salvando ? 'Salvando…' : 'Salvar'}
                </Button>
                <Button type="button" variant="secondary" onClick={testar} disabled={testando || !pronto}>
                  <PlugZap className="size-4" />
                  {testando ? 'Testando…' : 'Testar conexão'}
                </Button>
              </div>
            </form>
            {msg && (
              <p className={msg.tipo === 'ok' ? 'text-sm text-emerald-600' : 'text-sm text-destructive'}>{msg.texto}</p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
