import type { ReactNode } from 'react'
import { DashboardSidebar } from '@/components/dashboard-sidebar'
import { DashboardTopbar } from '@/components/dashboard-topbar'
import { getBenefDisplay } from '@/lib/display-prefs-server'
import { createClient } from '@/lib/supabase/server'

function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return '?'
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase()
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase()
}

/**
 * Competências (AAAA-MM) cujo TXT o robô já baixou e ainda não foram
 * importadas — acende o aviso verde em Uploads. Sem a tabela, nada.
 */
async function arquivosParaImportar(supabase: Awaited<ReturnType<typeof createClient>>): Promise<string[]> {
  const [{ data: prontas }, { data: importadas }] = await Promise.all([
    supabase.from('coletas_sulamerica').select('competencia').eq('status', 'pronto').limit(20),
    supabase.from('importacoes').select('competencia').eq('status', 'confirmado').order('competencia', { ascending: false }).limit(24),
  ])
  const feitas = new Set((importadas ?? []).map((i) => String(i.competencia ?? '').slice(0, 7)))
  return [...new Set((prontas ?? []).map((c) => String(c.competencia ?? '').slice(0, 7)))]
    .filter((c) => c && !feitas.has(c))
    .sort()
}

export async function DashboardShell({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  const benefDisplay = await getBenefDisplay()

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const meta = (user?.user_metadata ?? {}) as Record<string, unknown>
  const nome =
    (typeof meta.nome === 'string' && meta.nome.trim()) ||
    user?.email?.split('@')[0] ||
    'Usuário'
  const cargo =
    typeof meta.cargo === 'string' && meta.cargo.trim() ? meta.cargo : 'Membro'

  const paraImportar = await arquivosParaImportar(supabase)

  return (
    <div className="flex min-h-screen bg-background">
      <DashboardSidebar paraImportar={paraImportar} />
      <div className="flex min-w-0 flex-1 flex-col">
        <DashboardTopbar
          title={title}
          benefDisplay={benefDisplay}
          usuario={{ nome, cargo, iniciais: iniciais(nome) }}
          paraImportar={paraImportar}
        />
        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  )
}
