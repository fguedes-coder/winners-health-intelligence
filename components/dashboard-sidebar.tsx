'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  Activity,
  BarChart3,
  BedDouble,
  Brain,
  Contact,
  FileText,
  HeartPulse,
  LayoutDashboard,
  MessageSquareText,
  Radar,
  Settings,
  ShieldCheck,
  Stethoscope,
  Upload,
  Users,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { WinnersLogo } from '@/components/winners-logo'

const navItems: {
  label: string
  href: string
  icon: typeof LayoutDashboard
  badge?: string
}[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Converse com a Winners', href: '/converse', icon: MessageSquareText, badge: 'IA' },
  { label: 'Clientes', href: '/clientes', icon: Users },
  { label: 'Apólices', href: '/apolices', icon: ShieldCheck },
  { label: 'Sinistralidade', href: '/sinistralidade', icon: Activity },
  { label: 'Utilização', href: '/utilizacao', icon: Stethoscope },
  { label: 'Beneficiários', href: '/colaboradores', icon: Contact },
  {
    label: 'Jornada Assistencial',
    href: '/jornada-assistencial',
    icon: HeartPulse,
    badge: 'Novo',
  },
  { label: 'Internações', href: '/internacoes', icon: BedDouble, badge: 'Novo' },
  { label: 'Radar de Risco', href: '/radar-risco', icon: Radar },
  {
    label: 'People Analytics',
    href: '/people-analytics',
    icon: BarChart3,
    badge: 'Novo',
  },
  { label: 'Winners Decide IA', href: '/winners-decide', icon: Brain },
  { label: 'Uploads', href: '/uploads', icon: Upload },
  { label: 'Relatórios', href: '/relatorios', icon: FileText },
  { label: 'Configurações', href: '/configuracoes', icon: Settings },
]

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
export const mesCurto = (ym: string) => `${MESES[Number(ym.slice(5, 7)) - 1]}/${ym.slice(2, 4)}`

/** Bolinha verde piscando: tem TXT baixado pelo robô esperando importação. */
export function PontoParaImportar({ className }: { className?: string }) {
  return (
    <span className={cn('relative flex size-2.5', className)} aria-hidden>
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-75" />
      <span className="relative inline-flex size-2.5 rounded-full bg-emerald-500" />
    </span>
  )
}

export function DashboardSidebar({ paraImportar = [] }: { paraImportar?: string[] }) {
  const pathname = usePathname()

  return (
    <aside className="sidebar-gradient hidden w-64 shrink-0 flex-col border-r border-sidebar-border text-white md:flex">
      <div className="flex h-16 items-center gap-2.5 border-b border-white/10 px-5">
        <WinnersLogo size="sm" />
        <div className="flex flex-col leading-tight">
          <span className="text-sm font-semibold text-white">
            Winners Health
          </span>
          <span className="text-xs text-white/70">Intelligence</span>
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-3">
        {navItems.map((item) => {
          const active =
            pathname === item.href || pathname.startsWith(item.href + '/')
          const Icon = item.icon
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                active
                  ? 'border-l-[3px] border-white bg-[hsl(221_60%_50%)] text-white shadow-sm'
                  : 'text-white/70 hover:bg-white/10 hover:text-white',
              )}
            >
              <Icon className="size-4.5 shrink-0" />
              <span className="flex-1">{item.label}</span>
              {item.href === '/uploads' && paraImportar.length > 0 && (
                <span
                  className="flex items-center gap-1.5 rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-100"
                  title={`TXT pronto para importar: ${paraImportar.map(mesCurto).join(', ')}`}
                >
                  <PontoParaImportar className="size-2" />
                  {paraImportar.map(mesCurto).join(', ')}
                </span>
              )}
              {item.badge && (
                <span className="rounded-full border border-[hsl(43_65%_48%/0.4)] bg-[hsl(43_65%_48%/0.15)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[hsl(43_72%_62%)]">
                  {item.badge}
                </span>
              )}
            </Link>
          )
        })}
      </nav>

      <div className="border-t border-white/10 p-4">
        <div className="rounded-lg bg-white/10 p-3">
          <p className="text-xs font-medium text-white">
            Winners Corretora
          </p>
          <p className="mt-0.5 text-xs text-white/70">
            Plano Enterprise
          </p>
        </div>
      </div>
    </aside>
  )
}
