import 'server-only'

import nodemailer from 'nodemailer'
import MailComposer from 'nodemailer/lib/mail-composer'
import type Mail from 'nodemailer/lib/mailer'
import { ImapFlow } from 'imapflow'

import { createClient } from '@/lib/supabase/server'

// Envio pela caixa da Winners no mailcow (o mesmo servidor do Outlook).
// SMTP 587 (STARTTLS) para enviar; IMAP 993 para guardar a cópia em
// "Enviados". Host e portas podem ser trocados por variável de ambiente.

const SMTP_HOST = process.env.EMAIL_SMTP_HOST?.trim() || 'mail.winnerscorretora.com.br'
const SMTP_PORT = Number(process.env.EMAIL_SMTP_PORT) || 587
const IMAP_HOST = process.env.EMAIL_IMAP_HOST?.trim() || SMTP_HOST
const IMAP_PORT = Number(process.env.EMAIL_IMAP_PORT) || 993

export const EMAIL_VALIDO = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i

export type ConfigEmail = {
  /** false quando o SQL do envio ainda não foi aplicado no banco. */
  disponivel: boolean
  remetente: string | null
  remetenteNome: string | null
  para: string[]
  cc: string[]
  senhaCadastrada: boolean
  senhaAtualizadaEm: string | null
}

export async function getConfigEmail(): Promise<ConfigEmail> {
  const supabase = await createClient()
  const [{ data }, status] = await Promise.all([
    supabase.from('relatorio_config').select('*').eq('id', 1).maybeSingle(),
    supabase.rpc('status_senha_email_relatorio'),
  ])
  const linha = (data ?? {}) as Record<string, unknown>
  const lista = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
  const s = (status.data as { atualizado_em: string }[] | null)?.[0]
  return {
    disponivel: !status.error && 'email_para' in linha,
    remetente: typeof linha.email_remetente === 'string' ? linha.email_remetente : null,
    remetenteNome: typeof linha.email_remetente_nome === 'string' ? linha.email_remetente_nome : null,
    para: lista(linha.email_para),
    cc: lista(linha.email_cc),
    senhaCadastrada: Boolean(s),
    senhaAtualizadaEm: s?.atualizado_em ?? null,
  }
}

async function credenciais(): Promise<{ user: string; pass: string; nome: string | null }> {
  const cfg = await getConfigEmail()
  if (!cfg.disponivel) throw new Error('O envio por e-mail ainda não foi preparado no banco.')
  if (!cfg.remetente) throw new Error('Cadastre o e-mail do remetente em Configurações → E-mail de envio.')
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('senha_email_relatorio')
  if (error || typeof data !== 'string' || !data) {
    throw new Error('Cadastre a senha do e-mail em Configurações → E-mail de envio.')
  }
  return { user: cfg.remetente, pass: data, nome: cfg.remetenteNome }
}

function transporte(user: string, pass: string) {
  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,
    requireTLS: SMTP_PORT !== 465,
    auth: { user, pass },
    connectionTimeout: 20_000,
    greetingTimeout: 20_000,
    socketTimeout: 60_000,
  })
}

/** Guarda a mensagem já enviada na pasta "Enviados" da caixa. */
async function copiarParaEnviados(user: string, pass: string, raw: Buffer): Promise<boolean> {
  const imap = new ImapFlow({
    host: IMAP_HOST,
    port: IMAP_PORT,
    secure: true,
    auth: { user, pass },
    logger: false,
  })
  try {
    await imap.connect()
    const pastas = await imap.list()
    const enviados =
      pastas.find((p) => p.specialUse === '\\Sent') ??
      pastas.find((p) => /^(sent|sent items|sent messages|enviados|itens enviados)$/i.test(p.name))
    if (!enviados) return false
    await imap.append(enviados.path, raw, ['\\Seen'])
    return true
  } catch (err) {
    console.error('[email] não consegui gravar a cópia em Enviados:', (err as Error).message)
    return false
  } finally {
    await imap.logout().catch(() => {})
  }
}

export type ResultadoEnvio = { messageId: string | null; remetente: string; copiaEnviados: boolean }

export async function enviarEmail(msg: {
  para: string[]
  cc: string[]
  assunto: string
  html: string
  texto: string
  anexos: Mail.Attachment[]
}): Promise<ResultadoEnvio> {
  const { user, pass, nome } = await credenciais()
  const mail: Mail.Options = {
    from: nome ? { name: nome, address: user } : user,
    to: msg.para,
    cc: msg.cc.length ? msg.cc : undefined,
    subject: msg.assunto,
    html: msg.html,
    text: msg.texto,
    attachments: msg.anexos,
  }
  // Monta a mensagem uma vez: a mesma vai para o SMTP e para "Enviados".
  const composer = new MailComposer(mail).compile()
  composer.keepBcc = false
  const raw = await composer.build()
  const messageId = composer.messageId()

  const t = transporte(user, pass)
  await t.sendMail({
    envelope: { from: user, to: [...msg.para, ...msg.cc] },
    raw,
  })
  t.close()

  const copiaEnviados = await copiarParaEnviados(user, pass, raw)
  return { messageId, remetente: user, copiaEnviados }
}

/** Confere login no SMTP e no IMAP, sem enviar nada. */
export async function testarConexaoEmail(): Promise<{ ok: boolean; mensagem: string }> {
  let cred: Awaited<ReturnType<typeof credenciais>>
  try {
    cred = await credenciais()
  } catch (err) {
    return { ok: false, mensagem: (err as Error).message }
  }
  const t = transporte(cred.user, cred.pass)
  try {
    await t.verify()
  } catch (err) {
    return { ok: false, mensagem: `O servidor de envio recusou o login: ${(err as Error).message}` }
  } finally {
    t.close()
  }
  const imap = new ImapFlow({ host: IMAP_HOST, port: IMAP_PORT, secure: true, auth: { user: cred.user, pass: cred.pass }, logger: false })
  try {
    await imap.connect()
    await imap.logout()
  } catch (err) {
    return { ok: true, mensagem: `Envio OK, mas não entrei na caixa para guardar a cópia em Enviados: ${(err as Error).message}` }
  }
  return { ok: true, mensagem: `Conexão OK com ${cred.user}: envio e cópia em Enviados funcionando.` }
}
