import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'

import { requireAuthApi } from '@/lib/auth/require-user'
import { createClient } from '@/lib/supabase/server'
import { montarRelatorio } from '@/lib/relatorio/montar-relatorio'
import { assuntoPadrao, htmlEmailRelatorio, textoEmailRelatorio } from '@/lib/email/relatorio-email'
import { EMAIL_VALIDO, enviarEmail, getConfigEmail } from '@/lib/email/envio'

// Envio do Relatório Executivo por e-mail.
//   GET  → números do corpo + destinatários salvos (a tela monta a prévia).
//   POST → gera o PDF ANONIMIZADO, monta o mesmo e-mail e dispara.
// O anexo é sempre o anonimizado: o nominal é só para uso interno (LGPD).

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// Geração do PDF (com a análise de IA) + envio.
export const maxDuration = 120

const LOGO_CID = 'logo-winners@winnershealthintelligence'

function lerMes(v: unknown): string[] {
  const bruto = Array.isArray(v) ? v.join(',') : typeof v === 'string' ? v : ''
  return bruto
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^\d{4}-\d{2}$/.test(s))
}

function lerEmails(v: unknown): string[] {
  const itens = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[;,\n]/) : []
  const vistos = new Set<string>()
  const out: string[] = []
  for (const i of itens) {
    if (typeof i !== 'string') continue
    // Aceita "Nome <email>" colado do Outlook.
    const m = /<([^>]+)>/.exec(i)
    const e = (m ? m[1] : i).trim().toLowerCase()
    if (e && !vistos.has(e)) {
      vistos.add(e)
      out.push(e)
    }
  }
  return out
}

export async function GET(request: NextRequest) {
  const auth = await requireAuthApi()
  if (auth instanceof NextResponse) return auth

  const mes = lerMes(request.nextUrl.searchParams.get('mes'))
  const [{ email }, cfg] = await Promise.all([
    montarRelatorio({ mes, modo: 'anonimizado', comPdf: false }),
    getConfigEmail(),
  ])
  if (!email) return NextResponse.json({ error: 'Sem dados para o período selecionado.' }, { status: 404 })

  return NextResponse.json({
    resumo: email,
    assunto: assuntoPadrao(email),
    para: cfg.para,
    cc: cfg.cc,
    remetente: cfg.remetente,
    remetenteNome: cfg.remetenteNome,
    pronto: cfg.disponivel && Boolean(cfg.remetente) && cfg.senhaCadastrada,
    disponivel: cfg.disponivel,
  })
}

export async function POST(request: NextRequest) {
  const auth = await requireAuthApi()
  if (auth instanceof NextResponse) return auth

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 })

  const mes = lerMes(body.mes)
  const para = lerEmails(body.para)
  const cc = lerEmails(body.cc).filter((e) => !para.includes(e))
  const assunto = typeof body.assunto === 'string' ? body.assunto.trim().slice(0, 300) : ''
  const saudacao = typeof body.saudacao === 'string' ? body.saudacao.slice(0, 200) : ''
  const mensagem = typeof body.mensagem === 'string' ? body.mensagem.slice(0, 4000) : ''

  const invalidos = [...para, ...cc].filter((e) => !EMAIL_VALIDO.test(e))
  if (invalidos.length) {
    return NextResponse.json({ error: `E-mail inválido: ${invalidos.join(', ')}` }, { status: 400 })
  }
  if (para.length === 0) return NextResponse.json({ error: 'Informe ao menos um destinatário.' }, { status: 400 })
  if (para.length + cc.length > 10) {
    return NextResponse.json({ error: 'No máximo 10 destinatários por envio.' }, { status: 400 })
  }

  const cfg = await getConfigEmail()
  if (!cfg.disponivel || !cfg.remetente || !cfg.senhaCadastrada) {
    return NextResponse.json(
      { error: 'Configure o e-mail de envio em Configurações → E-mail de envio.' },
      { status: 400 },
    )
  }

  const { pdf, email, nomeDocumento } = await montarRelatorio({ mes, modo: 'anonimizado' })
  if (!pdf || !email) return NextResponse.json({ error: 'Sem dados para o período selecionado.' }, { status: 404 })

  const assinaturaNome = cfg.remetenteNome || cfg.remetente
  const opcoes = { saudacao, mensagem, assinaturaNome, logoSrc: `cid:${LOGO_CID}` }
  const logo = await readFile(path.join(process.cwd(), 'public', 'brand', 'winners-horizontal.png')).catch(() => null)
  const assuntoFinal = assunto || assuntoPadrao(email)

  let resultado
  try {
    resultado = await enviarEmail({
      para,
      cc,
      assunto: assuntoFinal,
      html: htmlEmailRelatorio(email, opcoes),
      texto: textoEmailRelatorio(email, opcoes),
      anexos: [
        { filename: `${nomeDocumento}.pdf`, content: Buffer.from(pdf), contentType: 'application/pdf' },
        ...(logo ? [{ filename: 'winners.png', content: logo, contentType: 'image/png', cid: LOGO_CID }] : []),
      ],
    })
  } catch (err) {
    console.error('[email] falha no envio do relatório:', (err as Error).message)
    return NextResponse.json({ error: `Não foi possível enviar: ${(err as Error).message}` }, { status: 502 })
  }

  // Registro do envio e destinatários como padrão do próximo mês. Falha aqui
  // não desfaz o envio, que já saiu.
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  await Promise.all([
    supabase.from('relatorio_envios').insert({
      enviado_por: user?.id ?? null,
      competencias: email.competencias,
      remetente: resultado.remetente,
      para,
      cc,
      assunto: assuntoFinal,
      anexo: `${nomeDocumento}.pdf`,
      message_id: resultado.messageId,
      copia_enviados: resultado.copiaEnviados,
    }),
    supabase
      .from('relatorio_config')
      .update({ email_para: para, email_cc: cc, atualizado_em: new Date().toISOString() })
      .eq('id', 1),
  ]).catch((err) => console.error('[email] envio feito, mas o registro falhou:', err))

  return NextResponse.json({ ok: true, para, cc, copiaEnviados: resultado.copiaEnviados, anexo: `${nomeDocumento}.pdf` })
}
