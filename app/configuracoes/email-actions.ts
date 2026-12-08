'use server'

import { revalidatePath } from 'next/cache'
import { requireAuthAction } from '@/lib/auth/require-user'
import { createClient } from '@/lib/supabase/server'
import { EMAIL_VALIDO, testarConexaoEmail } from '@/lib/email/envio'

/** Remetente do relatório e, se informada, a senha (vai para o cofre). */
export async function salvarConfigEmail(formData: FormData): Promise<{ ok: boolean; error?: string }> {
  const auth = await requireAuthAction()
  if ('error' in auth) return { ok: false, error: auth.error }

  const remetente = String(formData.get('remetente') ?? '').trim().toLowerCase()
  const nome = String(formData.get('nome') ?? '').trim().slice(0, 120)
  const senha = String(formData.get('senha') ?? '')
  if (!EMAIL_VALIDO.test(remetente)) return { ok: false, error: 'Informe um e-mail de remetente válido.' }

  const supabase = await createClient()
  const { error } = await supabase
    .from('relatorio_config')
    .update({ email_remetente: remetente, email_remetente_nome: nome || null, atualizado_em: new Date().toISOString() })
    .eq('id', 1)
  if (error) return { ok: false, error: `Falha ao salvar: ${error.message}` }

  if (senha) {
    const { error: e2 } = await supabase.rpc('salvar_senha_email_relatorio', { p_valor: senha })
    if (e2) return { ok: false, error: `Falha ao salvar a senha: ${e2.message}` }
  }

  revalidatePath('/configuracoes')
  return { ok: true }
}

export async function testarEmail(): Promise<{ ok: boolean; mensagem: string }> {
  const auth = await requireAuthAction()
  if ('error' in auth) return { ok: false, mensagem: auth.error }
  return testarConexaoEmail()
}
