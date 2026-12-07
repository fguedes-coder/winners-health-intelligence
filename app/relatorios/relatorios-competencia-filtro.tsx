'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useTransition } from 'react'
import {
  MultiSelect,
  CompetenciasSelecionadas,
} from '@/app/dashboard/dashboard-filters'

const MESES_LONGOS = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** "2026-03" → "mar/26". */
function mesCurto(value: string): string {
  const m = value.match(/^(\d{4})-(\d{2})$/)
  if (!m) return value
  return `${MESES_CURTOS[Number(m[2]) - 1]}/${m[1].slice(2)}`
}

/**
 * Atalhos do seletor: todas, o último mês, os últimos 6 e o ano contratual
 * (do mês de aniversário até a competência mais recente — é o período que
 * conta para a renovação). Sem aniversário cadastrado, os últimos 12 meses.
 */
function atalhos(meses: string[], mesAniversario: number | null) {
  const ordenadas = [...meses].sort((a, b) => b.localeCompare(a))
  const ultimo = ordenadas[0]
  const lista = [
    { label: 'Selecionar todas', values: [...meses] },
    { label: 'Último mês', values: ultimo ? [ultimo] : [] },
    { label: 'Últimos 6 meses', values: ordenadas.slice(0, 6) },
  ]
  if (ultimo && mesAniversario) {
    const [ano, mes] = ultimo.split('-').map(Number)
    const inicio = `${mes >= mesAniversario ? ano : ano - 1}-${String(mesAniversario).padStart(2, '0')}`
    const doAno = ordenadas.filter((m) => m >= inicio)
    lista.push({ label: `Ano contratual (${mesCurto(inicio)} a ${mesCurto(ultimo)})`, values: doAno })
  } else {
    lista.push({ label: 'Últimos 12 meses', values: ordenadas.slice(0, 12) })
  }
  return lista.filter((a) => a.values.length > 0)
}

function mesLongo(value: string): string {
  const m = value.match(/^(\d{4})-(\d{2})$/)
  if (!m) return value
  return `${MESES_LONGOS[Number(m[2]) - 1]}/${m[1]}`
}

// Seletor de competências para a tela de Relatórios. Atualiza a URL (?mes=),
// fazendo o servidor recalcular o painel e o PDF apenas com as competências
// escolhidas. Reutiliza o multiselect e os chips do dashboard.
export function RelatoriosCompetenciaFiltro({
  meses,
  mesAniversario = null,
}: {
  meses: string[]
  mesAniversario?: number | null
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [isPending, startTransition] = useTransition()

  const selected = (searchParams.get('mes') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

  function setValues(values: string[]) {
    const params = new URLSearchParams(searchParams.toString())
    if (values.length) params.set('mes', values.join(','))
    else params.delete('mes')
    startTransition(() => {
      router.push(`/relatorios?${params.toString()}`, { scroll: false })
    })
  }

  return (
    <div className={`flex flex-col gap-3 ${isPending ? 'opacity-60' : ''}`}>
      <div className="sm:max-w-xs">
        <MultiSelect
          label="Competência de referência"
          allLabel="Todas as competências"
          selected={selected}
          onChange={setValues}
          options={meses.map((m) => ({ value: m, label: mesLongo(m) }))}
          highlight
          shortcuts={atalhos(meses, mesAniversario)}
        />
      </div>
      <CompetenciasSelecionadas
        meses={meses}
        selected={selected}
        onRemove={(value) => setValues(selected.filter((m) => m !== value))}
        onClear={() => setValues([])}
      />
    </div>
  )
}
