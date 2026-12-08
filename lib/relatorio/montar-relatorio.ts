import 'server-only'

import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { getDashboardData, getPainel } from '@/lib/queries'
import { getWinnersDataset } from '@/lib/winners-data-server'
import { competenciaPorExtenso, gerarAnaliseExecutiva, sinistralidadeAcumulada } from '@/lib/analise-ia'
import { gerarAnaliseWinnersDecide } from '@/lib/winners-decide-analysis'
import { resumirRadar } from '@/lib/radar-agg'
import { resumirSaudeMental } from '@/lib/saude-mental-agg'
import { getAutorizacoesGC, getInternacoesGC } from '@/lib/gestao-conectada'
import { resumirInternacoesRelatorio } from '@/lib/internacoes-relatorio'
import { criarAnonimizador, type ModoPrivacidade } from '@/lib/anonimizar'
import { getBeneficiaryPanorama } from '@/lib/beneficiary-panorama'
import { apurarContasAntigas } from '@/lib/contas-antigas'
import { getRelatorioConfig } from '@/app/relatorios/actions'
import { createClient } from '@/lib/supabase/server'
import { nomeRelatorio, periodoPorExtenso } from '@/lib/pdf/nome-arquivo'
import {
  gerarRelatorioPdf,
  type BaseVidasResumo,
  type MesAtendimento,
  type MiniResumoBeneficiario,
  type PontoHistorico,
} from '@/lib/pdf/relatorio-pdf'
import type { ResumoEmailRelatorio } from '@/lib/email/relatorio-email'

// Montagem do Relatório Executivo: a mesma apuração alimenta o PDF
// (/relatorios/pdf) e o e-mail de envio (/relatorios/email), para o corpo do
// e-mail nunca dizer um número diferente do anexo.

/** Janela máxima da série histórica (padrão de mercado para reajuste). */
const JANELA_HISTORICO = 12

/**
 * Primeira competência do ano contratual que contém `fim`: o último mês de
 * aniversário igual ou anterior a ele (ago/26 com aniversário em março →
 * 2026-03; fev/27 → 2026-03). Null quando o aniversário não foi informado.
 */
function inicioAnoContratual(fim: string | null, mesAniversario: number | null): string | null {
  if (!fim || !mesAniversario) return null
  const [ano, mes] = fim.split('-').map(Number)
  const anoInicio = mes >= mesAniversario ? ano : ano - 1
  return `${anoInicio}-${String(mesAniversario).padStart(2, '0')}`
}

/** Lê um asset local de /public e devolve um data URL base64. */
async function assetLocalDataUrl(rel: string, mime: string): Promise<string | null> {
  try {
    const buf = await readFile(path.join(process.cwd(), 'public', rel))
    return `data:${mime};base64,${buf.toString('base64')}`
  } catch (err) {
    console.error('[v0] Falha ao ler asset do relatório:', rel, err)
    return null
  }
}

/** Baixa uma imagem remota (logo do cliente no Blob) e devolve data URL. */
async function assetRemotoDataUrl(url: string | null): Promise<string | null> {
  if (!url) return null
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const mime = res.headers.get('content-type') ?? 'image/png'
    // SVG não é suportado pelo jsPDF addImage; ignora com segurança.
    if (mime.includes('svg')) return null
    const buf = Buffer.from(await res.arrayBuffer())
    return `data:${mime};base64,${buf.toString('base64')}`
  } catch (err) {
    console.error('[v0] Falha ao baixar logo do cliente:', err)
    return null
  }
}

export type RelatorioMontado = {
  /** Nome do documento, sem extensão. */
  nomeDocumento: string
  /** Só quando pedido (`comPdf`): a análise de IA e o PDF são a parte demorada. */
  pdf: ArrayBuffer | null
  /** Números do corpo do e-mail; null quando não há dado no recorte. */
  email: ResumoEmailRelatorio | null
}

export async function montarRelatorio({
  mes,
  modo,
  comPdf = true,
}: {
  mes: string[]
  modo: ModoPrivacidade
  comPdf?: boolean
}): Promise<RelatorioMontado> {
  const [data, carteiraInteira, painel, config, dataset, gc] = await Promise.all([
    getDashboardData({ mes }),
    // Sem filtro: fonte da série histórica. Mesmo cálculo do recorte, então o
    // mês de referência na série bate com o número do resto do relatório.
    getDashboardData({ mes: [] }),
    getPainel({ mes }),
    getRelatorioConfig(),
    getWinnersDataset(),
    // Internações do Gestão Conectada; falha aqui não derruba o relatório.
    getInternacoesGC().catch(() => null),
  ])
  const { eventos, faturaPorCompetencia } = dataset

  // Recorte por competência dos eventos (mesma regra de resumirRadar).
  const mesSet = new Set(mes)
  const eventosDoRecorte = mesSet.size
    ? eventos.filter((e) => e.competencia && mesSet.has(e.competencia))
    : eventos
  // Conta de atendimento antigo paga só agora (ver lib/contas-antigas).
  const contasAntigas = apurarContasAntigas(eventosDoRecorte, faturaPorCompetencia)

  // Anonimizador compartilhado entre radar, saúde mental e top utilizadores
  // (IDs consistentes: RISCO-001 aponta para o mesmo beneficiário em todo o doc).
  const anonimizador = criarAnonimizador()
  const resumoRadar = resumirRadar(eventos, { mes, modo, anonimizador })
  const saudeMental = resumirSaudeMental(eventos, { mes, modo, anonimizador })

  const dataDoc =
    modo === 'anonimizado'
      ? {
          ...data,
          topUtilizadores: data.topUtilizadores.map((u) => ({
            ...u,
            nome: anonimizador.rotular(u.carteirinha ?? u.nome),
          })),
        }
      : data

  const competencias = data.resumoCompetencia.map((r) => r.competencia).sort()
  const competenciaInicio = competencias[0] ?? data.competenciaAtual ?? null
  // Autorizações fora internação (Fase 3); o período é filtrado no resumo.
  const autorizacoesGC = competenciaInicio
    ? await getAutorizacoesGC(`${competenciaInicio}-01`).catch(() => null)
    : null
  const competenciaFim =
    competencias[competencias.length - 1] ?? data.competenciaAtual ?? null
  const competenciaRef = competenciaFim ?? 'período atual'

  // Série histórica até a competência de referência. Um mês isolado não diz se
  // a carteira está saudável: em 2026, ago/26 teve 23,6% e jun/26, 95%.
  // Começa no aniversário do contrato quando informado (é como o cliente e a
  // operadora leem o acumulado); sem ele, os últimos 12 meses.
  const inicioAno = inicioAnoContratual(competenciaFim, config.mesAniversario)
  const historico: PontoHistorico[] = carteiraInteira.resumoCompetencia
    .filter(
      (r) =>
        (!competenciaFim || r.competencia <= competenciaFim) &&
        (!inicioAno || r.competencia >= inicioAno) &&
        faturaPorCompetencia[r.competencia] > 0,
    )
    .slice(-JANELA_HISTORICO)
    .map((r) => ({
      competencia: r.competencia,
      utilizado: r.valor,
      fatura: faturaPorCompetencia[r.competencia],
    }))

  // Competência é o mês de PAGAMENTO do evento pela operadora, não o do
  // atendimento. Sem esta nota o cliente lê "utilização de agosto" quando os
  // atendimentos pagos em agosto foram, em sua maioria, de junho.
  // Pelo VALOR, não pela quantidade de lançamentos: em nov/26 a contagem dizia
  // "87% de setembro/2026" e escondia que 45% do dinheiro era de nov/2025.
  const porMesAtendimento = new Map<string, number>()
  let valorComData = 0
  for (const e of eventosDoRecorte) {
    const m = e.dataAtendimento?.slice(0, 7)
    if (!m || !/^\d{4}-\d{2}$/.test(m) || !(e.valorPago > 0)) continue
    porMesAtendimento.set(m, (porMesAtendimento.get(m) ?? 0) + e.valorPago)
    valorComData += e.valorPago
  }
  const mesesAtendimento: MesAtendimento[] = [...porMesAtendimento.entries()]
    .map(([m, v]) => ({ mes: m, pct: valorComData ? (v / valorComData) * 100 : 0 }))
    .sort((a, b) => b.pct - a.pct)

  // Composição da base de vidas da competência de referência. O KPI "vidas
  // ativas" vem da fatura; titulares/dependentes do resumo são de quem USOU o
  // plano — misturar os dois fez o relatório de ago/26 dizer "128 vidas: 63
  // titulares e 21 dependentes" (63 + 21 = 84, as vidas com utilização).
  let baseVidas: BaseVidasResumo | null = null
  // Vidas da fatura por subestipulante (Consultar Faturamento) — só para o
  // relatório de um mês: o custo por vida de cada filial.
  let vidasPorSubestipulante: Record<string, number> | null = null
  if (competenciaFim) {
    const supabase = await createClient()
    if (competencias.length === 1) {
      const { data: subRows } = await supabase
        .from('faturas_subestipulante')
        .select('codigo, vidas')
        .eq('competencia', competenciaFim)
      const linhasSub = (subRows ?? []) as { codigo: string; vidas: number | null }[]
      if (linhasSub.length > 0)
        vidasPorSubestipulante = Object.fromEntries(
          linhasSub.filter((l) => l.vidas != null).map((l) => [l.codigo.trim().toUpperCase(), Number(l.vidas)]),
        )
    }
    const { data: vidasRows } = await supabase
      .from('beneficiario_vidas')
      .select('tipo')
      .eq('competencia', competenciaFim)
      .range(0, 9999)
    const linhas = (vidasRows ?? []) as { tipo: string | null }[]
    if (linhas.length > 0) {
      const tit = linhas.filter((l) => /^TIT/i.test(l.tipo ?? '')).length
      const dep = linhas.filter((l) => /^DEP/i.test(l.tipo ?? '')).length
      baseVidas = { competencia: competenciaFim, total: linhas.length, titulares: tit, dependentes: dep }
    }
  }

  const internacoesGC =
    gc?.disponivel && competenciaInicio && competenciaFim
      ? resumirInternacoesRelatorio(gc.internacoes, {
          competenciaInicio,
          competenciaFim,
          anonimizado: modo === 'anonimizado',
          pessoasTXT: data.kpis.internacoes,
          autorizacoes: autorizacoesGC,
        })
      : null

  const nomeDocumento = nomeRelatorio(
    config.clienteNome ?? 'Cliente',
    periodoPorExtenso(competenciaInicio, competenciaFim),
    modo !== 'anonimizado',
  )

  // ---- Corpo do e-mail: só agregados (nenhum nome, CID ou diagnóstico) ----
  const k = data.kpis
  const acumulado = sinistralidadeAcumulada(historico)
  const email: ResumoEmailRelatorio | null = competenciaFim
    ? {
        clienteNome: config.clienteNome ?? 'Cliente',
        competencias,
        competenciaInicio,
        competenciaFim,
        sinistralidade: k.sinistralidadeConsolidada,
        valorUtilizado: k.valorUtilizado,
        valorFatura: k.valorFatura,
        vidasAtivas: k.vidasAtivas,
        vidasComUtilizacao: k.vidasComUtilizacao,
        eventos: k.eventos,
        internacoes: k.internacoes,
        reinternacoes: internacoesGC ? internacoesGC.pagas.reinternacoes : null,
        acumulado:
          acumulado !== null
            ? {
                pct: acumulado,
                utilizado: historico.reduce((a, p) => a + p.utilizado, 0),
                fatura: historico.reduce((a, p) => a + p.fatura, 0),
                inicio: historico[0].competencia,
                fim: historico[historico.length - 1].competencia,
                anoContratual: Boolean(inicioAno),
              }
            : null,
        serie: historico.map((p) => ({
          competencia: p.competencia,
          pct: p.fatura > 0 ? (p.utilizado / p.fatura) * 100 : null,
        })),
        contasAntigas: contasAntigas
          ? {
              valor: contasAntigas.valor,
              pctDoValor: contasAntigas.pctDoValor,
              mesesAtendimento: contasAntigas.mesesAtendimento,
              sinistralidadeSem: contasAntigas.sinistralidadeSem,
            }
          : null,
        vidasRiscoAltoCritico: resumoRadar.emRisco,
        vidasPrioritarias: resumoRadar.intervencao.vidasP1 + resumoRadar.intervencao.vidasP2,
        saudeMentalPctCusto: saudeMental && saudeMental.eventos > 0 ? saudeMental.pctCusto : null,
        nomeAnexo: `${nomeDocumento}.pdf`,
      }
    : null

  if (!comPdf) return { nomeDocumento, pdf: null, email }

  const analise = gerarAnaliseExecutiva(dataDoc, competenciaRef, historico, {
    anoContratual: Boolean(inicioAno),
    contasAntigas,
    saudeMental: saudeMental
      ? { eventos: saudeMental.eventos, pctCusto: saudeMental.pctCusto }
      : null,
  })

  // Análise consultiva Winners Decide IA (mesma lógica do endpoint /analyze:
  // OpenAI quando há chave, senão determinística). Sempre sobre dados anonimizados.
  //
  // O recorte por competência é obrigatório: `eventos` vem de getWinnersDataset()
  // sem filtro, e sem este recorte a IA monta o payload sobre a carteira inteira
  // e descreve números de outras competências num relatório mensal (ex.: citar
  // internações acumuladas do ano num PDF de um único mês). Mesma regra de
  // recorte usada por resumirRadar/resumirSaudeMental.
  // Acumulado do ano contratual: é a base da renovação. Sem ele a IA lia
  // out/26 (137,9%) como ameaça à renovação com o contrato em 45,8%.
  const analiseIA = await gerarAnaliseWinnersDecide(
    eventosDoRecorte,
    faturaPorCompetencia,
    {},
    {
      contextoContrato:
        acumulado !== null && historico.length >= 2
          ? {
              sinistralidadeAcumuladaPct: acumulado,
              periodo: `${competenciaPorExtenso(historico[0].competencia)} a ${competenciaPorExtenso(historico[historico.length - 1].competencia)}`,
              // Só percentuais: valores de outros meses passariam do teto
              // monetário do período e a validação derrubaria a análise.
              serieMensal: historico.map((p) => ({
                competencia: competenciaPorExtenso(p.competencia),
                sinistralidadePct: p.fatura > 0 ? Number(((p.utilizado / p.fatura) * 100).toFixed(1)) : null,
              })),
            }
          : null,
      contasAntigas: contasAntigas
        ? {
            valor: Math.round(contasAntigas.valor),
            pctDoValor: Number(contasAntigas.pctDoValor.toFixed(1)),
            mesesAtendimento: contasAntigas.mesesAtendimento.map(competenciaPorExtenso),
            valorEmInternacoes: Math.round(contasAntigas.valorEmInternacoes),
            sinistralidadeSemPct:
              contasAntigas.sinistralidadeSem != null ? Number(contasAntigas.sinistralidadeSem.toFixed(1)) : null,
          }
        : null,
    },
  )

  // Mini-resumos dos 3 maiores ofensores financeiros (páginas individuais).
  //
  // Prioridade, Risco Futuro e Potencial de Economia vêm da classificação
  // canônica do Radar (resumirRadar → intervencao.classificacoes), a mesma que
  // alimenta a tabela de prioritários e os gráficos de distribuição da seção.
  // Antes, esta lista reclassificava por conta própria com outros limiares e o
  // mesmo beneficiário aparecia como "Moderado" na tabela e "Alto" no card.
  // Do Panorama vem apenas o texto da recomendação.
  const anon = modo === 'anonimizado'
  const miniResumos: MiniResumoBeneficiario[] =
    resumoRadar.intervencao.topOfensores.flatMap(
      (ofensor): MiniResumoBeneficiario[] => {
        const panorama = getBeneficiaryPanorama(eventos, ofensor.carteirinha, {
          mes,
        })
        if (!panorama.encontrado) return []
        const display = anon
          ? ofensor.display
          : panorama.nome || panorama.display
        // Quando a maior parte do valor é conta antiga, a recomendação do
        // Panorama ("monitoramento pós-alta") falaria de uma alta de meses atrás.
        const antigo = contasAntigas?.porBeneficiario.get(ofensor.carteirinha) ?? 0
        const resumo =
          ofensor.valorTotal > 0 && antigo / ofensor.valorTotal >= 0.5
            ? `${Math.round((antigo / ofensor.valorTotal) * 100)}% do valor deste beneficiário no período é de conta antiga — atendimento de mais de 6 meses atrás, paga só agora pela operadora. A classificação acima considera esse valor; como ele não reflete utilização recente, recomenda-se apenas o acompanhamento de rotina.`
            : panorama.analise.recomendacaoConsolidada
        return [
          {
            display,
            riscoFuturo: ofensor.riscoFuturo,
            prioridadeNivel: ofensor.prioridadeNivel,
            prioridadeRotulo: ofensor.prioridadeRotulo,
            economia: ofensor.economia,
            participacaoPct: ofensor.participacaoPct,
            valorTotal: ofensor.valorTotal,
            resumo,
          },
        ]
      },
    )

  const [shield, clienteLogo] = await Promise.all([
    assetLocalDataUrl('brand/winners-shield.png', 'image/png'),
    assetRemotoDataUrl(config.logoClienteUrl),
  ])

  const pdf = gerarRelatorioPdf({
    data: dataDoc,
    painel,
    analise,
    config,
    resumoRadar,
    saudeMental,
    internacoesGC,
    analiseIA,
    miniResumos,
    modo,
    competenciaInicio,
    competenciaFim,
    competenciasSelecionadas: competencias,
    historico,
    inicioAnoContratual: inicioAno,
    mesesAtendimento,
    baseVidas,
    contasAntigas,
    vidasPorSubestipulante,
    tituloDocumento: nomeDocumento,
    assets: { shield, clienteLogo },
  })

  return { nomeDocumento, pdf, email }
}
