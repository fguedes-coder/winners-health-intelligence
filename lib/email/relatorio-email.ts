// Corpo do e-mail de envio do Relatório Executivo de Sinistralidade.
//
// HTML de e-mail: tabelas e estilo inline em cada texto (<span>/<p>). O
// Outlook desenha com o motor do Word, que ignora boa parte do CSS de <div> e
// de <td> — por isso tamanho e cor ficam repetidos no <span> de cada texto e
// os rótulos já vêm em maiúsculas (sem text-transform).
//
// Só agregados: nenhum nome, carteirinha, CID ou diagnóstico entra aqui. O
// anexo é sempre o relatório ANONIMIZADO.

// Sem import de lib/analise-ia (server-only): a tela monta a prévia no
// navegador com esta mesma função.
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
/** "2026-08" → "agosto/2026". */
function competenciaPorExtenso(c: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(c)
  return m ? `${MESES[Number(m[2]) - 1]}/${m[1]}` : c
}

/** Faixa do break-even técnico (sinistralidade de equilíbrio do contrato). */
export const BREAK_EVEN_MIN = 70
export const BREAK_EVEN_MAX = 75

export type ResumoEmailRelatorio = {
  clienteNome: string
  competencias: string[]
  competenciaInicio: string | null
  competenciaFim: string
  sinistralidade: number | null
  valorUtilizado: number
  valorFatura: number | null
  vidasAtivas: number | null
  vidasComUtilizacao: number
  eventos: number
  internacoes: number
  /** Reinternações em até 30 dias (Gestão Conectada); null = sem dado. */
  reinternacoes: number | null
  acumulado: {
    pct: number
    utilizado: number
    fatura: number
    inicio: string
    fim: string
    /** true = desde o aniversário; false = últimos 12 meses. */
    anoContratual: boolean
  } | null
  serie: { competencia: string; pct: number | null }[]
  contasAntigas: {
    valor: number
    pctDoValor: number
    mesesAtendimento: string[]
    sinistralidadeSem: number | null
  } | null
  vidasRiscoAltoCritico: number
  vidasPrioritarias: number
  saudeMentalPctCusto: number | null
  nomeAnexo: string
}

export type OpcoesEmail = {
  saudacao: string
  /** Parágrafo opcional, escrito na hora do envio. */
  mensagem?: string
  assinaturaNome: string
  /** URL (prévia) ou "cid:…" (envio) do logo da Winners. */
  logoSrc: string
}

const FONT = "font-family:'Segoe UI',Arial,Helvetica,sans-serif;"
const AZUL = '#0047a8'
const DOURADO = '#c99a2b'

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const pct = (v: number) =>
  `${v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`

const brl = (v: number) =>
  `R$ ${Math.round(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`

const int = (v: number) => v.toLocaleString('pt-BR')

const MESES_CURTOS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
/** "2026-03" → "Mar/26". */
function mesCurto(c: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(c)
  return m ? `${MESES_CURTOS[Number(m[2]) - 1]}/${m[1].slice(2)}` : c
}
/** "2026-03" → "mar/26". */
const mesCurtoMin = (c: string) => mesCurto(c).toLowerCase()

/** "março a novembro/2026" (mesmo ano) ou "outubro/2026 a março/2027". */
function intervalo(ini: string, fim: string): string {
  return ini.slice(0, 4) === fim.slice(0, 4)
    ? `${competenciaPorExtenso(ini).split('/')[0]} a ${competenciaPorExtenso(fim)}`
    : `${competenciaPorExtenso(ini)} a ${competenciaPorExtenso(fim)}`
}
/** "mar a nov/26" (mesmo ano) ou "out/26 a mar/27". */
function intervaloCurto(ini: string, fim: string): string {
  return ini.slice(0, 4) === fim.slice(0, 4)
    ? `${mesCurtoMin(ini).split('/')[0]} a ${mesCurtoMin(fim)}`
    : `${mesCurtoMin(ini)} a ${mesCurtoMin(fim)}`
}

/** "a", "a e b", "a, b e c". */
function lista(itens: string[]): string {
  return itens.length <= 1 ? (itens[0] ?? '') : `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`
}

const span = (estilo: string, html: string) => `<span style="${FONT} ${estilo}">${html}</span>`
const p = (margem: string, estilo: string, html: string) =>
  `<p style="margin:0; ${margem}">${span(estilo, html)}</p>`

/** Leitura da sinistralidade frente ao break-even. */
function leitura(v: number): { texto: string; cor: string } {
  if (v >= 100) return { texto: 'Acima de 100%: déficit técnico.', cor: '#b91c1c' }
  if (v >= BREAK_EVEN_MAX) return { texto: `Acima do break-even técnico (${BREAK_EVEN_MIN}% a ${BREAK_EVEN_MAX}%).`, cor: '#b45309' }
  if (v >= BREAK_EVEN_MIN) return { texto: `Próxima do break-even técnico (${BREAK_EVEN_MIN}% a ${BREAK_EVEN_MAX}%).`, cor: '#b45309' }
  return { texto: `Abaixo do break-even técnico (${BREAK_EVEN_MIN}% a ${BREAK_EVEN_MAX}%).`, cor: '#15803d' }
}

/** Assunto padrão: "DMS LOG | Relatório Executivo de Sinistralidade — Novembro/2026". */
export function assuntoPadrao(r: ResumoEmailRelatorio): string {
  return `${r.clienteNome} | Relatório Executivo de Sinistralidade — ${rotuloPeriodo(r, true)}`
}

function rotuloPeriodo(r: ResumoEmailRelatorio, maiuscula = false): string {
  const cap = (s: string) => (maiuscula ? s.charAt(0).toUpperCase() + s.slice(1) : s)
  if (r.competencias.length <= 1 || !r.competenciaInicio || r.competenciaInicio === r.competenciaFim)
    return cap(competenciaPorExtenso(r.competenciaFim))
  return `${cap(competenciaPorExtenso(r.competenciaInicio))} a ${competenciaPorExtenso(r.competenciaFim)}`
}

function kpi(rotulo: string, valor: string, nota?: string, destaque = false): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e1e6ee; border-radius:8px;">
  <tr><td style="padding:12px 12px;">
    ${p('', 'font-size:10px; letter-spacing:1px; color:#64748b; font-weight:700;', esc(rotulo.toUpperCase()))}
    ${p('margin-top:4px;', `font-size:22px; font-weight:800; color:${destaque ? AZUL : '#0f1b33'};`, valor)}
    ${nota ? p('', 'font-size:11px; color:#64748b;', nota) : ''}
  </td></tr>
</table>`
}

function linhaKpis(cards: string[]): string {
  return `<tr>${cards
    .map((c, i) => {
      const pad = i === 0 ? '0 4px 8px 0' : i === cards.length - 1 ? '0 0 8px 4px' : '0 4px 8px 4px'
      return `<td width="25%" valign="top" style="padding:${pad};">${c}</td>`
    })
    .join('')}</tr>`
}

function secaoTitulo(t: string): string {
  return p('margin-bottom:10px;', 'font-size:13px; font-weight:700; color:#0f1b33; letter-spacing:1px;', esc(t.toUpperCase()))
}

export function htmlEmailRelatorio(r: ResumoEmailRelatorio, o: OpcoesEmail): string {
  const mensal = r.competencias.length <= 1
  const periodo = rotuloPeriodo(r)
  const tituloMes = mensal ? `O mês de ${periodo}` : `O período: ${periodo}`

  // ---- Destaque: acumulado ----
  let blocoAcumulado = ''
  if (r.acumulado) {
    const a = r.acumulado
    const l = leitura(a.pct)
    const n = r.serie.length
    blocoAcumulado = `
        <tr>
          <td style="padding:8px 32px 6px 32px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#eef4fd; border:1px solid #cfdcf3; border-left:5px solid ${AZUL}; border-radius:8px;">
              <tr>
                <td style="padding:18px 20px;">
                  ${p('', 'font-size:11px; letter-spacing:1.5px; color:#476089; font-weight:700;', a.anoContratual ? 'SINISTRALIDADE ACUMULADA DO ANO CONTRATUAL' : 'SINISTRALIDADE ACUMULADA — ÚLTIMOS 12 MESES')}
                  ${p('margin-top:2px;', 'font-size:12px; color:#64748b;', a.anoContratual
                    ? `Desde o aniversário do contrato: ${intervalo(a.inicio, a.fim)} (${n} competência${n === 1 ? '' : 's'})`
                    : `${intervalo(a.inicio, a.fim)} (${n} competência${n === 1 ? '' : 's'})`)}
                  <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:10px;">
                    <tr>
                      <td style="padding-right:16px; white-space:nowrap;">${span(`font-size:40px; line-height:44px; font-weight:800; color:${AZUL};`, pct(a.pct))}</td>
                      <td>${span('font-size:13px; line-height:19px; color:#334155;', `${brl(a.utilizado)} utilizados sobre ${brl(a.fatura)} faturados.<br>${span(`font-size:13px; line-height:19px; color:${l.cor}; font-weight:700;`, l.texto)}`)}</td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>`
  }

  // ---- KPIs ----
  const taxaUso = r.vidasAtivas ? (r.vidasComUtilizacao / r.vidasAtivas) * 100 : null
  const custoVida = r.vidasAtivas ? r.valorUtilizado / r.vidasAtivas : null
  const notaInternacoes =
    r.reinternacoes === null
      ? 'no período'
      : r.reinternacoes === 0
        ? 'sem reinternações'
        : `${r.reinternacoes} reinternaç${r.reinternacoes === 1 ? 'ão' : 'ões'} (30 dias)`
  const kpis = `
        <tr>
          <td style="padding:18px 32px 4px 32px;">
            ${secaoTitulo(tituloMes)}
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              ${linhaKpis([
                kpi('Sinistralidade', r.sinistralidade !== null ? pct(r.sinistralidade) : '—', undefined, true),
                kpi('Valor utilizado', brl(r.valorUtilizado)),
                kpi('Fatura', r.valorFatura ? brl(r.valorFatura) : '—'),
                kpi('Vidas ativas', r.vidasAtivas ? int(r.vidasAtivas) : '—'),
              ])}
              ${linhaKpis([
                kpi('Vidas com uso', int(r.vidasComUtilizacao), taxaUso !== null ? `${pct(taxaUso)} da carteira` : undefined),
                kpi('Custo / vida', custoVida !== null ? brl(custoVida) : '—', 'média por vida ativa'),
                kpi('Eventos', int(r.eventos), 'no período'),
                kpi('Internações', int(r.internacoes), notaInternacoes),
              ])}
            </table>
          </td>
        </tr>`

  // ---- Contas antigas ----
  let blocoAntigas = ''
  if (r.contasAntigas) {
    const c = r.contasAntigas
    const meses = c.mesesAtendimento.map(competenciaPorExtenso)
    const origem = meses.length ? `atendimentos de meses anteriores, principalmente de ${lista(meses)}` : 'atendimentos de meses anteriores'
    const sem =
      c.sinistralidadeSem !== null
        ? ` <strong>Sem elas, a sinistralidade ${mensal ? 'do mês' : 'do período'} seria de ${pct(c.sinistralidadeSem)}.</strong>${c.sinistralidadeSem < BREAK_EVEN_MIN ? ' A utilização recente da carteira segue em patamar saudável.' : ''}`
        : ''
    blocoAntigas = `
        <tr>
          <td style="padding:14px 32px 4px 32px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#fdf8ec; border:1px solid #f0e0b4; border-left:5px solid ${DOURADO}; border-radius:8px;">
              <tr>
                <td style="padding:14px 18px;">${span('font-size:14px; line-height:21px; color:#3f3a2c;', `<strong style="color:#8a6514;">Leitura ${mensal ? 'do mês' : 'do período'}:</strong> do valor utilizado ${mensal ? `em ${competenciaPorExtenso(r.competenciaFim).split('/')[0]}` : 'no período'}, <strong>${brl(c.valor)} (${pct(c.pctDoValor)})</strong> são contas antigas — ${origem}, pagos só agora pela operadora.${sem}`)}</td>
              </tr>
            </table>
          </td>
        </tr>`
  }

  // ---- Evolução no ano contratual ----
  let blocoSerie = ''
  const serie = r.serie.filter((s) => s.pct !== null) as { competencia: string; pct: number }[]
  if (serie.length >= 2) {
    const escala = Math.max(140, ...serie.map((s) => s.pct))
    const linhas = serie
      .map((s) => {
        const ref = s.competencia === r.competenciaFim
        const cor = ref ? AZUL : s.pct >= BREAK_EVEN_MAX ? DOURADO : '#2f6bcc'
        const w = Math.max(4, Math.round((s.pct / escala) * 256))
        const txt = ref ? `font-size:13px; font-weight:700; color:${AZUL};` : 'font-size:13px; color:#334155;'
        return `
              <tr>
                <td width="70" style="padding:4px 0;">${span(txt, mesCurto(s.competencia))}</td>
                <td style="padding:4px 8px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="${w}" height="12" bgcolor="${cor}" style="width:${w}px; height:12px; background-color:${cor}; border-radius:3px; font-size:0; line-height:0;">&nbsp;</td></tr></table></td>
                <td width="60" align="right" style="padding:4px 0;">${span(ref ? txt : 'font-size:13px; font-weight:700; color:#334155;', pct(s.pct))}</td>
              </tr>`
      })
      .join('')
    const acum = r.acumulado
      ? `
              <tr><td colspan="3" style="padding:8px 0 0 0; border-top:1px solid #e1e6ee;"></td></tr>
              <tr>
                <td colspan="2" style="padding:0;">${span('font-size:13px; font-weight:700; color:#0f1b33;', `Acumulado ${intervaloCurto(r.acumulado.inicio, r.acumulado.fim)}`)}</td>
                <td align="right" style="padding:0;">${span(`font-size:13px; font-weight:800; color:${AZUL};`, pct(r.acumulado.pct))}</td>
              </tr>`
      : ''
    blocoSerie = `
        <tr>
          <td style="padding:22px 32px 4px 32px;">
            ${p('margin-bottom:4px;', 'font-size:13px; font-weight:700; color:#0f1b33; letter-spacing:1px;', r.acumulado?.anoContratual ? 'EVOLUÇÃO NO ANO CONTRATUAL' : 'EVOLUÇÃO MENSAL')}
            ${p('margin-bottom:10px;', 'font-size:12px; color:#64748b;', `Sinistralidade mensal (valor utilizado ÷ fatura) — break-even técnico em ${BREAK_EVEN_MIN}% a ${BREAK_EVEN_MAX}%`)}
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${linhas}${acum}
            </table>
          </td>
        </tr>`
  }

  // ---- Destaques ----
  const destaques: string[] = []
  if (r.acumulado) {
    const picos = serie.filter((s) => s.pct >= BREAK_EVEN_MAX && s.competencia !== r.competenciaFim)
    const nomes = picos.map((s) => competenciaPorExtenso(s.competencia).split('/')[0])
    if (r.acumulado.pct < BREAK_EVEN_MIN) {
      destaques.push(
        picos.length
          ? `${picos.length === 1 ? 'O pico de' : 'Os picos de'} ${lista(nomes)} ${picos.length === 1 ? 'foi absorvido' : 'foram absorvidos'} no acumulado, que segue <strong>abaixo do break-even técnico</strong>.`
          : `O acumulado ${r.acumulado.anoContratual ? 'do ano contratual' : 'dos últimos 12 meses'} segue <strong>abaixo do break-even técnico</strong>.`,
      )
    } else {
      destaques.push(
        `O acumulado ${r.acumulado.anoContratual ? 'do ano contratual' : 'dos últimos 12 meses'} está em <strong>${pct(r.acumulado.pct)}</strong>, ${r.acumulado.pct >= BREAK_EVEN_MAX ? 'acima' : 'próximo'} do break-even técnico — ponto de atenção para a renovação.`,
      )
    }
  }
  destaques.push(
    r.vidasRiscoAltoCritico === 0 && r.vidasPrioritarias === 0
      ? 'No Radar de Risco, <strong>nenhuma vida em faixa de risco alto ou crítico</strong> e nenhum beneficiário classificado para intervenção prioritária.'
      : `No Radar de Risco, <strong>${int(r.vidasRiscoAltoCritico)} vida${r.vidasRiscoAltoCritico === 1 ? '' : 's'} em faixa de risco alto ou crítico</strong> e ${int(r.vidasPrioritarias)} classificada${r.vidasPrioritarias === 1 ? '' : 's'} para intervenção prioritária — detalhes no relatório.`,
  )
  if (r.saudeMentalPctCusto !== null) {
    destaques.push(`Saúde mental respondeu por <strong>${pct(r.saudeMentalPctCusto)} do custo</strong> do período; seguimos acompanhando o tema mês a mês.`)
  }
  destaques.push('Recomendamos manter o monitoramento mensal e as ações de promoção e prevenção, com foco na sustentabilidade do contrato até a próxima renovação.')

  const blocoDestaques = `
        <tr>
          <td style="padding:22px 32px 4px 32px;">
            ${secaoTitulo('Destaques')}
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${destaques
              .map(
                (d) => `
              <tr>
                <td width="18" valign="top" style="padding:3px 0;">${span(`font-size:14px; color:${AZUL}; font-weight:800;`, '•')}</td>
                <td style="padding:3px 0;">${span('font-size:14px; line-height:21px; color:#334155;', d)}</td>
              </tr>`,
              )
              .join('')}
            </table>
          </td>
        </tr>`

  const corpo = (html: string) => `<p style="margin:0 0 14px 0; ${FONT} font-size:15px; line-height:24px; color:#1e293b;">${html}</p>`
  const mensagemExtra = (o.mensagem ?? '').trim()
    ? (o.mensagem ?? '')
        .trim()
        .split(/\n{2,}/)
        .map((par) => corpo(esc(par).replace(/\n/g, '<br>')))
        .join('')
    : ''

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(assuntoPadrao(r))}</title>
</head>
<body style="margin:0; padding:0; background-color:#f4f6f9;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f6f9;">
  <tr>
    <td align="center" style="padding:24px 12px;">
      <table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" style="width:640px; max-width:640px; background-color:#ffffff; border:1px solid #e1e6ee; border-radius:10px; overflow:hidden; ${FONT} color:#0f1b33;">

        <tr>
          <td style="padding:22px 32px 18px 32px; background-color:#ffffff;">
            <img src="${esc(o.logoSrc)}" width="170" alt="Winners Corretora de Seguros" style="display:block; width:170px; height:auto; border:0;">
          </td>
        </tr>

        <tr>
          <td bgcolor="${AZUL}" style="background-color:${AZUL}; background-image:linear-gradient(135deg,#003c8f 0%,${AZUL} 55%,#1f57b8 100%); padding:26px 32px;">
            ${p('', 'font-size:11px; letter-spacing:2px; color:#d9b45a; font-weight:700;', 'WINNERS HEALTH INTELLIGENCE')}
            ${p('margin-top:6px; mso-line-height-rule:exactly; line-height:30px;', 'font-size:24px; line-height:30px; color:#ffffff; font-weight:700;', 'Relatório Executivo de Sinistralidade')}
            ${p('margin-top:4px;', 'font-size:15px; color:#dbe6f7;', `${esc(r.clienteNome)} &nbsp;·&nbsp; ${mensal ? `Competência ${periodo}` : `Competências ${periodo}`}`)}
          </td>
        </tr>

        <tr>
          <td style="padding:28px 32px 8px 32px;">
            ${corpo(esc(o.saudacao.trim() || 'Prezados,'))}
            ${corpo(`Encaminhamos em anexo o <strong>Relatório Executivo de Sinistralidade e Utilização do Plano de Saúde</strong> da ${esc(r.clienteNome)}, referente ${mensal ? `à competência de <strong>${periodo}</strong>` : `às competências de <strong>${periodo}</strong>`}. Abaixo, um resumo dos principais indicadores.`)}
            ${mensagemExtra}
          </td>
        </tr>
${blocoAcumulado}${kpis}${blocoAntigas}${blocoSerie}${blocoDestaques}

        <tr>
          <td style="padding:20px 32px 8px 32px;">
            ${corpo('O relatório completo, em anexo, traz o detalhamento por subestipulante, faixa etária, categorias de utilização, prestadores, internações e as recomendações da Winners.')}
            ${corpo('Ficamos à disposição para apresentar os resultados e esclarecer qualquer ponto.')}
            <p style="margin:0; ${FONT} font-size:15px; color:#1e293b;">Atenciosamente,</p>
          </td>
        </tr>

        <tr>
          <td style="padding:12px 32px 26px 32px;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="border-left:3px solid ${DOURADO}; padding:2px 0 2px 12px;">
                  ${p('', 'font-size:15px; font-weight:700; color:#0f1b33;', esc(o.assinaturaNome))}
                  ${p('', 'font-size:13px; color:#475569;', 'Winners Corretora de Seguros')}
                  ${p('margin-top:2px;', `font-size:12px; color:${AZUL};`, 'Winners Health Intelligence')}
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <tr>
          <td bgcolor="#f1f4f9" style="background-color:#f1f4f9; border-top:1px solid #e1e6ee; padding:16px 32px;">
            ${span('font-size:11px; line-height:17px; color:#64748b;', '<strong style="color:#475569;">Confidencial.</strong> O relatório anexo foi gerado no modo anonimizado, em conformidade com a LGPD (Lei nº 13.709/2018): nenhum dado que permita identificar beneficiários é exibido. Indicadores de saúde sensíveis aparecem apenas de forma agregada. Competência é o mês em que a operadora pagou os eventos, não o mês do atendimento.')}
          </td>
        </tr>

      </table>
    </td>
  </tr>
</table>
</body>
</html>`
}

/** Versão em texto puro (parte text/plain do e-mail). */
export function textoEmailRelatorio(r: ResumoEmailRelatorio, o: OpcoesEmail): string {
  const linhas = [
    o.saudacao.trim() || 'Prezados,',
    '',
    `Encaminhamos em anexo o Relatório Executivo de Sinistralidade e Utilização do Plano de Saúde da ${r.clienteNome}, referente a ${rotuloPeriodo(r)}.`,
    ...((o.mensagem ?? '').trim() ? ['', (o.mensagem ?? '').trim()] : []),
    '',
  ]
  if (r.acumulado) {
    linhas.push(
      `Sinistralidade acumulada (${intervalo(r.acumulado.inicio, r.acumulado.fim)}): ${pct(r.acumulado.pct)} — ${leitura(r.acumulado.pct).texto}`,
    )
  }
  if (r.sinistralidade !== null) linhas.push(`Sinistralidade de ${rotuloPeriodo(r)}: ${pct(r.sinistralidade)}`)
  linhas.push(`Valor utilizado: ${brl(r.valorUtilizado)}${r.valorFatura ? ` · Fatura: ${brl(r.valorFatura)}` : ''}`)
  if (r.contasAntigas?.sinistralidadeSem != null)
    linhas.push(`Contas antigas pagas só agora: ${brl(r.contasAntigas.valor)} (${pct(r.contasAntigas.pctDoValor)}); sem elas, ${pct(r.contasAntigas.sinistralidadeSem)}.`)
  linhas.push('', 'Ficamos à disposição.', '', 'Atenciosamente,', o.assinaturaNome, 'Winners Corretora de Seguros')
  return linhas.join('\n')
}
