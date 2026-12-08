import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'

import { requireAuthApi } from '@/lib/auth/require-user'
import { normalizarModoPrivacidade } from '@/lib/anonimizar'
import { contentDisposition } from '@/lib/pdf/nome-arquivo'
import { montarRelatorio } from '@/lib/relatorio/montar-relatorio'

// Geração de PDF nativo (jsPDF) — requer runtime Node.js.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// Permite a análise generativa (OpenAI) do módulo Winners Decide IA.
export const maxDuration = 60

export async function GET(request: NextRequest) {
  const auth = await requireAuthApi()
  if (auth instanceof NextResponse) return auth

  const sp = request.nextUrl.searchParams
  const mes = (sp.get('mes') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const modo = normalizarModoPrivacidade(sp.get('privacidade'))

  const { pdf, nomeDocumento } = await montarRelatorio({ mes, modo })

  return new Response(pdf, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': contentDisposition(`${nomeDocumento}.pdf`),
      'Cache-Control': 'no-store',
    },
  })
}
