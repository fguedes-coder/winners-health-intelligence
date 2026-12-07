// Associa o valor da fatura lido no Portal do Corretor à competência no
// Health (tabela faturas, a mesma da tela Sinistralidade).
//
// Regra combinada com o Fernando (11/11/2026):
//   - mês sem fatura (ou com valor zerado) → o robô GRAVA o valor;
//   - mês com o mesmo valor               → só confere;
//   - mês com valor diferente             → NÃO sobrescreve: registra a
//     divergência e quem decide é o usuário.
// Total de vidas: só preenchido por gravarVidasPorEmpresa (abaixo), quando
// o mês está vazio e a soma das empresas bate com a fatura.

import { config } from './config.mjs'

/** @typedef {'gravada'|'conferida'|'divergente'} ResultadoFatura */

const centavos = (v) => Math.round(Number(v) * 100)

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} db
 * @param {{ competencia: string, valor: number }} fatura
 * @returns {Promise<{ status: ResultadoFatura, valorSistema: number | null }>}
 */
export async function associarFatura(db, { competencia, valor }) {
  const { data: apolice, error: apErr } = await db
    .from('apolices')
    .select('id, numero, cliente, cliente_id')
    .eq('numero', config.portal.apolice)
    .maybeSingle()
  if (apErr) throw new Error(`Falha ao ler a apólice: ${apErr.message}`)
  if (!apolice) throw new Error(`Apólice ${config.portal.apolice} não cadastrada no Health.`)

  const { data: existente, error: fErr } = await db
    .from('faturas')
    .select('id, valor')
    .eq('competencia', competencia)
    .eq('apolice_id', apolice.id)
    .maybeSingle()
  if (fErr) throw new Error(`Falha ao ler a fatura do mês: ${fErr.message}`)

  const agora = new Date().toISOString()

  if (!existente) {
    let clienteNome = apolice.cliente
    if (apolice.cliente_id) {
      const { data: cli } = await db.from('clientes').select('nome').eq('id', apolice.cliente_id).maybeSingle()
      clienteNome = cli?.nome ?? clienteNome
    }
    const { error } = await db.from('faturas').insert({
      competencia,
      valor,
      apolice_id: apolice.id,
      apolice_nome: `${apolice.numero} - ${apolice.cliente}`,
      cliente_id: apolice.cliente_id,
      cliente_nome: clienteNome,
      updated_at: agora,
    })
    if (error) throw new Error(`Falha ao gravar a fatura: ${error.message}`)
    return { status: 'gravada', valorSistema: null }
  }

  const atual = existente.valor == null ? 0 : Number(existente.valor)
  if (centavos(atual) === 0) {
    const { error } = await db.from('faturas').update({ valor, updated_at: agora }).eq('id', existente.id)
    if (error) throw new Error(`Falha ao gravar a fatura: ${error.message}`)
    return { status: 'gravada', valorSistema: null }
  }
  if (centavos(atual) === centavos(valor)) return { status: 'conferida', valorSistema: atual }
  return { status: 'divergente', valorSistema: atual }
}

/**
 * Vidas e valor de cada subestipulante (Consultar Faturamento) → tabela
 * faturas_subestipulante, usada na tabela por filial do relatório. Os dados
 * vêm do portal e são atualizados a cada leitura.
 *
 * O total de vidas do mês (faturas.vidas_ativas) só é preenchido quando está
 * vazio E a soma dos valores das empresas bate com a fatura cheia — assim a
 * lista está completa. Nunca sobrescreve o que já foi lançado.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} db
 * @param {{ competencia: string, valorFatura: number, codigos: string[],
 *           porEmpresa: { codigo: string, vidas: number, valor: number }[] }} dados
 * @returns {Promise<{ empresas: number, vidas: number,
 *           totalVidas: 'gravado'|'conferido'|'divergente'|'incompleto' }>}
 */
export async function gravarVidasPorEmpresa(db, { competencia, valorFatura, codigos, porEmpresa }) {
  if (!porEmpresa.length) return { empresas: 0, vidas: 0, totalVidas: 'incompleto' }
  const agora = new Date().toISOString()
  const { error } = await db.from('faturas_subestipulante').upsert(
    porEmpresa.map((e) => ({ competencia, codigo: e.codigo, vidas: e.vidas, valor: e.valor, atualizado_em: agora })),
    { onConflict: 'competencia,codigo' },
  )
  if (error) throw new Error(`Falha ao gravar vidas por empresa: ${error.message}`)

  const vidas = porEmpresa.reduce((s, e) => s + e.vidas, 0)
  const somaValor = porEmpresa.reduce((s, e) => s + centavos(e.valor), 0)
  const completo =
    codigos.every((c) => porEmpresa.some((e) => e.codigo === c)) && somaValor === centavos(valorFatura)
  if (!completo) return { empresas: porEmpresa.length, vidas, totalVidas: 'incompleto' }

  const { data: apolice } = await db.from('apolices').select('id').eq('numero', config.portal.apolice).maybeSingle()
  if (!apolice) return { empresas: porEmpresa.length, vidas, totalVidas: 'incompleto' }
  const { data: fatura, error: fErr } = await db
    .from('faturas')
    .select('id, vidas_ativas')
    .eq('competencia', competencia)
    .eq('apolice_id', apolice.id)
    .maybeSingle()
  if (fErr || !fatura) return { empresas: porEmpresa.length, vidas, totalVidas: 'incompleto' }
  if (fatura.vidas_ativas == null) {
    const { error: uErr } = await db
      .from('faturas')
      .update({ vidas_ativas: vidas, updated_at: agora })
      .eq('id', fatura.id)
      .is('vidas_ativas', null)
    if (uErr) throw new Error(`Falha ao gravar o total de vidas: ${uErr.message}`)
    return { empresas: porEmpresa.length, vidas, totalVidas: 'gravado' }
  }
  return {
    empresas: porEmpresa.length,
    vidas,
    totalVidas: Number(fatura.vidas_ativas) === vidas ? 'conferido' : 'divergente',
  }
}
