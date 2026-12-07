'use client'

import Image from 'next/image'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Expand,
  FileDown,
  LayoutGrid,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  LAYOUT_REVIEW_SCREENS,
  LAYOUT_REVIEW_STATUS_META,
  LAYOUT_REVIEW_STORAGE_KEY,
  type LayoutReviewScreen,
  type LayoutReviewStatus,
} from '@/lib/layout-review/screens'
import {
  buildAuditExportItems,
  exportLayoutAuditPdf,
  LAYOUT_AUDIT_PDF_FILENAME,
} from '@/lib/layout-review/export-audit-pdf'
import { cn } from '@/lib/utils'

type ReviewState = Record<string, { status: LayoutReviewStatus; notes: string }>

function loadState(): ReviewState {
  if (typeof window === 'undefined') return {}
  try {
    const raw = localStorage.getItem(LAYOUT_REVIEW_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as ReviewState) : {}
  } catch {
    return {}
  }
}

function StatusBadge({ status }: { status: LayoutReviewStatus }) {
  const meta = LAYOUT_REVIEW_STATUS_META[status]
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide',
        meta.badgeClass,
      )}
    >
      {meta.label}
    </span>
  )
}

function ScreenCard({
  screen,
  status,
  notes,
  onStatus,
  onNotes,
  onExpand,
}: {
  screen: LayoutReviewScreen
  status: LayoutReviewStatus
  notes: string
  onStatus: (s: LayoutReviewStatus) => void
  onNotes: (n: string) => void
  onExpand: () => void
}) {
  return (
    <Card className="overflow-hidden border-border/80 bg-card/90 transition-shadow hover:shadow-md">
      <button
        type="button"
        onClick={onExpand}
        className="group relative block w-full overflow-hidden border-b border-border bg-muted/30 text-left"
        aria-label={`Ampliar preview de ${screen.module}`}
      >
        <div className="relative aspect-[16/10] w-full">
          <Image
            src={screen.image}
            alt={`Preview — ${screen.module}`}
            fill
            className="object-cover object-top transition-transform duration-300 group-hover:scale-[1.02]"
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-background/80 via-transparent to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
          <div className="absolute bottom-3 right-3 flex items-center gap-1.5 rounded-lg bg-background/90 px-2.5 py-1.5 text-xs font-medium text-foreground opacity-0 shadow-sm backdrop-blur transition-opacity group-hover:opacity-100">
            <Expand className="size-3.5" />
            Ampliar
          </div>
        </div>
      </button>

      <CardHeader className="gap-3 pb-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <CardTitle className="text-base">{screen.module}</CardTitle>
            <CardDescription className="mt-1 font-mono text-xs">
              {screen.route}
            </CardDescription>
          </div>
          <StatusBadge status={status} />
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-4 pt-0">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={`status-${screen.id}`}
            className="text-xs font-medium text-muted-foreground"
          >
            Status visual
          </label>
          <select
            id={`status-${screen.id}`}
            value={status}
            onChange={(e) => onStatus(e.target.value as LayoutReviewStatus)}
            className="h-9 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
          >
            {(Object.keys(LAYOUT_REVIEW_STATUS_META) as LayoutReviewStatus[]).map(
              (key) => (
                <option key={key} value={key}>
                  {LAYOUT_REVIEW_STATUS_META[key].label}
                </option>
              ),
            )}
          </select>
          <p className="text-[11px] text-muted-foreground">
            {LAYOUT_REVIEW_STATUS_META[status].description}
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={`notes-${screen.id}`}
            className="text-xs font-medium text-muted-foreground"
          >
            Observações
          </label>
          <textarea
            id={`notes-${screen.id}`}
            value={notes}
            onChange={(e) => onNotes(e.target.value)}
            rows={3}
            placeholder="Notas de revisão de layout, UX ou próximos passos…"
            className="resize-y rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
        </div>

        <Button type="button" variant="outline" className="w-full" onClick={onExpand}>
          <Expand className="size-4" />
          Abrir em tela cheia
        </Button>
      </CardContent>
    </Card>
  )
}

export function LayoutReviewGallery() {
  const [state, setState] = useState<ReviewState>({})
  const [hydrated, setHydrated] = useState(false)
  const [expanded, setExpanded] = useState<LayoutReviewScreen | null>(null)
  const [filter, setFilter] = useState<LayoutReviewStatus | 'all'>('all')
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)

  useEffect(() => {
    setState(loadState())
    setHydrated(true)
  }, [])

  useEffect(() => {
    if (!hydrated) return
    localStorage.setItem(LAYOUT_REVIEW_STORAGE_KEY, JSON.stringify(state))
  }, [state, hydrated])

  useEffect(() => {
    if (!expanded) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [expanded])

  const getStatus = useCallback(
    (id: string, fallback: LayoutReviewStatus) => state[id]?.status ?? fallback,
    [state],
  )

  const getNotes = useCallback(
    (id: string, fallback: string) => state[id]?.notes ?? fallback,
    [state],
  )

  const patch = useCallback((id: string, patch: Partial<ReviewState[string]>) => {
    setState((prev) => ({
      ...prev,
      [id]: { ...prev[id], ...patch } as ReviewState[string],
    }))
  }, [])

  const resetAll = () => {
    if (!confirm('Restaurar status e observações padrão de todos os módulos?')) return
    setState({})
    localStorage.removeItem(LAYOUT_REVIEW_STORAGE_KEY)
  }

  const handleExportPdf = async () => {
    setExportError(null)
    setExporting(true)
    try {
      // Sempre exporta os 14 módulos — independente do filtro ativo na galeria.
      const merged: ReviewState = {}
      for (const s of LAYOUT_REVIEW_SCREENS) {
        merged[s.id] = {
          status: getStatus(s.id, s.defaultStatus),
          notes: getNotes(s.id, s.defaultNotes),
        }
      }
      await exportLayoutAuditPdf(buildAuditExportItems(merged))
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Falha ao gerar PDF.')
    } finally {
      setExporting(false)
    }
  }

  const counts = useMemo(() => {
    const c = { premium: 0, mvp: 0, 'needs-improvement': 0 }
    for (const s of LAYOUT_REVIEW_SCREENS) {
      const st = getStatus(s.id, s.defaultStatus)
      c[st]++
    }
    return c
  }, [getStatus])

  const filtered = useMemo(
    () =>
      LAYOUT_REVIEW_SCREENS.filter((s) => {
        if (filter === 'all') return true
        return getStatus(s.id, s.defaultStatus) === filter
      }),
    [filter, getStatus],
  )

  return (
    <div className="flex flex-col gap-8">
      {/* Hero executivo */}
      <div className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-br from-primary/10 via-card to-card p-6 md:p-8">
        <div
          className="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full bg-primary/10 blur-3xl"
          aria-hidden
        />
        <div className="relative flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <div className="mb-2 flex items-center gap-2 text-primary">
              <LayoutGrid className="size-5" />
              <span className="text-xs font-semibold uppercase tracking-widest">
                Design QA · Inventário
              </span>
            </div>
            <h2 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
              Revisão de layout — carteira completa
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Galeria executiva com preview das {LAYOUT_REVIEW_SCREENS.length} telas
              principais. Classifique cada módulo, registre observações e amplie
              para validação com stakeholders.
            </p>
          </div>
          <div className="flex flex-col items-stretch gap-3 sm:items-end">
            <div className="flex flex-wrap gap-2">
              <Badge variant="success" className="px-3 py-1">
                <Sparkles className="size-3" />
                {counts.premium} Premium
              </Badge>
              <Badge variant="default" className="px-3 py-1">
                {counts.mvp} MVP
              </Badge>
              <Badge variant="warning" className="px-3 py-1">
                {counts['needs-improvement']} A melhorar
              </Badge>
            </div>
            <Button
              type="button"
              className="w-full sm:w-auto"
              disabled={exporting}
              onClick={handleExportPdf}
            >
              {exporting ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <FileDown className="size-4" />
              )}
              {exporting ? 'Gerando PDF…' : 'Exportar auditoria em PDF'}
            </Button>
            <p className="text-center text-[10px] text-muted-foreground sm:text-right">
              Arquivo: {LAYOUT_AUDIT_PDF_FILENAME} · todos os {LAYOUT_REVIEW_SCREENS.length}{' '}
              módulos
            </p>
          </div>
        </div>
      </div>

      {exportError && (
        <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2 text-sm text-destructive">
          {exportError}
        </p>
      )}

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted-foreground">Filtrar:</span>
        {(
          [
            ['all', 'Todos'],
            ['premium', 'Premium'],
            ['mvp', 'MVP'],
            ['needs-improvement', 'Precisa melhorar'],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            type="button"
            size="sm"
            variant={filter === key ? 'default' : 'outline'}
            onClick={() => setFilter(key)}
          >
            {label}
          </Button>
        ))}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="ml-auto text-muted-foreground"
          onClick={resetAll}
        >
          <RotateCcw className="size-3.5" />
          Restaurar padrões
        </Button>
      </div>

      {/* Grid */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((screen) => (
          <ScreenCard
            key={screen.id}
            screen={screen}
            status={getStatus(screen.id, screen.defaultStatus)}
            notes={getNotes(screen.id, screen.defaultNotes)}
            onStatus={(status) => patch(screen.id, { status })}
            onNotes={(notes) => patch(screen.id, { notes })}
            onExpand={() => setExpanded(screen)}
          />
        ))}
      </div>

      {filtered.length === 0 && (
        <p className="py-12 text-center text-sm text-muted-foreground">
          Nenhum módulo com o filtro selecionado.
        </p>
      )}

      {/* Lightbox tela cheia */}
      {expanded && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-background/95 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={expanded.module}
        >
          <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-3 md:px-6">
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold text-foreground">
                {expanded.module}
              </p>
              <p className="truncate font-mono text-xs text-muted-foreground">
                {expanded.route}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={getStatus(expanded.id, expanded.defaultStatus)} />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Fechar"
                onClick={() => setExpanded(null)}
              >
                <X className="size-5" />
              </Button>
            </div>
          </div>
          <div className="flex flex-1 flex-col gap-4 overflow-auto p-4 md:flex-row md:p-6">
            <div className="relative min-h-[40vh] flex-1 overflow-hidden rounded-xl border border-border bg-muted/20 shadow-inner md:min-h-0">
              <Image
                src={expanded.image}
                alt={expanded.module}
                fill
                className="object-contain object-top p-2"
                sizes="100vw"
                priority
              />
            </div>
            <div className="w-full shrink-0 md:w-80">
              <label className="text-xs font-medium text-muted-foreground">
                Observações
              </label>
              <textarea
                value={getNotes(expanded.id, expanded.defaultNotes)}
                onChange={(e) => patch(expanded.id, { notes: e.target.value })}
                rows={8}
                className="mt-1.5 w-full resize-y rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
