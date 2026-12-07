// Contas antigas pagas no período: lançamentos cujo ATENDIMENTO foi mais de
// 6 meses antes do mês em que a operadora pagou (a competência).
//
// Motivação (relatório de nov/26): R$ 26.500 de material de uma internação de
// set/2025 foram pagos só em nov/2026 — 45,5% do mês. Sem destacar isso, o
// relatório dizia "sinistralidade de 65,5%" e "internações são o principal
// fator de custo", quando a utilização recente do mês foi de ~35%. Nos demais
// meses de 2026 essas contas somam no máximo ~R$ 1 mil.

/** Atendimento anterior a (competência − 6 meses) conta como conta antiga. */
export const MESES_CONTA_ANTIGA = 6
/** Só vira destaque quando pesa ao menos isto no valor do período. */
export const PCT_MIN_DESTAQUE = 10

type EventoBase = {
  competencia: string | null
  dataAtendimento: string | null
  valorPago: number
  beneficiario: string
}

export type ContasAntigas = {
  valor: number
  lancamentos: number
  pessoas: number
  /** Participação no valor utilizado do período (%). */
  pctDoValor: number
  /** Meses de atendimento (AAAA-MM), do mais antigo ao mais recente. */
  mesesAtendimento: string[]
  /** Sinistralidade do período sem essas contas (%), quando há fatura. */
  sinistralidadeSem: number | null
  /** Valor por carteirinha — para não tratar a conta antiga como uso recente. */
  porBeneficiario: Map<string, number>
}

/** "2026-11" → primeiro dia de (competência − n meses), "AAAA-MM-01". */
function limite(competencia: string, meses: number): string | null {
  const m = /^(\d{4})-(\d{2})$/.exec(competencia)
  if (!m) return null
  const total = Number(m[1]) * 12 + (Number(m[2]) - 1) - meses
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`
}

export function ehContaAntiga(e: Pick<EventoBase, 'competencia' | 'dataAtendimento'>): boolean {
  if (!e.competencia || !e.dataAtendimento) return false
  const lim = limite(e.competencia, MESES_CONTA_ANTIGA)
  return lim !== null && e.dataAtendimento.slice(0, 10) < lim
}

/**
 * Contas antigas dos eventos do recorte. Devolve null quando não pesam
 * (menos de PCT_MIN_DESTAQUE % do valor) — aí não merecem destaque.
 */
export function apurarContasAntigas(
  eventos: EventoBase[],
  faturaPorCompetencia: Record<string, number>,
): ContasAntigas | null {
  let total = 0
  let valor = 0
  let lancamentos = 0
  const pessoas = new Set<string>()
  const meses = new Set<string>()
  const comps = new Set<string>()
  const porBeneficiario = new Map<string, number>()
  for (const e of eventos) {
    total += e.valorPago
    if (e.competencia) comps.add(e.competencia)
    if (!ehContaAntiga(e)) continue
    valor += e.valorPago
    lancamentos++
    pessoas.add(e.beneficiario)
    meses.add(e.dataAtendimento!.slice(0, 7))
    porBeneficiario.set(e.beneficiario, (porBeneficiario.get(e.beneficiario) ?? 0) + e.valorPago)
  }
  if (total <= 0 || valor <= 0) return null
  const pctDoValor = (valor / total) * 100
  if (pctDoValor < PCT_MIN_DESTAQUE) return null
  const fatura = [...comps].reduce((s, c) => s + (faturaPorCompetencia[c] ?? 0), 0)
  return {
    valor,
    lancamentos,
    pessoas: pessoas.size,
    pctDoValor,
    mesesAtendimento: [...meses].sort(),
    sinistralidadeSem: fatura > 0 ? ((total - valor) / fatura) * 100 : null,
    porBeneficiario,
  }
}
