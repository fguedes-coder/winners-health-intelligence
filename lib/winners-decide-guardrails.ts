// Validação da análise generativa antes de ela entrar no relatório.
//
// Motivação (relatório DMS Julho/2026): a seção 13 afirmava "internações =
// R$ 285.107 (73,1% do custo)", "51 ocorrências de pronto-socorro" e
// "tendência projetada de 84,8%" num mês cujo custo total foi R$ 23.195, com
// 15 passagens de PS e uma única competência apurada. A capa dizia "patamar
// saudável" e a página 16 dizia "necessidade urgente": o documento se
// contradizia para o mesmo leitor.
//
// Regras aplicadas ao TEXTO gerado, sempre contra os fatos apurados:
//   1. Nenhum valor monetário citado pode superar o teto do período.
//   2. Nenhuma contagem citada pode superar a contagem real do indicador.
//   3. Sem série histórica mínima, não se projeta sinistralidade nem reajuste.

/** Competências mínimas para que projeção/tendência seja admissível. */
export const MIN_COMPETENCIAS_PROJECAO = 3

export type FatosCarteira = {
  /** Valor utilizado no período (soma dos eventos). */
  custoTotal: number
  /** Teto para valores citados: custo utilizado ou fatura, o que for maior. */
  tetoMonetario: number
  internacoes: number
  prontoSocorro: number
  saudeMentalUtilizacoes: number
  vidasRiscoCritico: number
  /** Competências distintas no recorte analisado. */
  competencias: number
  /**
   * Sinistralidade acumulada do ano contratual (%), quando o relatório tem
   * série. É a base da renovação: falar de renovação/reajuste sem citá-la
   * leva o leitor a julgar o contrato pelo mês isolado.
   */
  acumuladoContratoPct?: number | null
  /**
   * O relatório traz a série mensal do ano contratual (só percentuais): a IA
   * pode descrever a evolução, mas continua sem projetar.
   */
  serieContrato?: boolean
  /** Há contas antigas relevantes pagas no período. */
  contasAntigas?: boolean
  /** A maior parte do custo de internações do período é conta antiga. */
  internacoesSaoContaAntiga?: boolean
}

/** "285.107" / "2.910,50" → número. */
function parseNumeroBR(bruto: string): number {
  const limpo = bruto.replace(/\./g, '').replace(',', '.')
  const n = Number(limpo)
  return Number.isFinite(n) ? n : 0
}

/** Todos os valores em R$ citados no texto. */
export function extrairValoresMonetarios(texto: string): number[] {
  const out: number[] = []
  const re = /R\$\s?(\d[\d.]*(?:,\d{1,2})?)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(texto)) !== null) out.push(parseNumeroBR(m[1]))
  return out
}

// Cada indicador tem padrões "número antes do termo" e "termo antes do
// número", porque o modelo alterna as duas construções.
const PADROES_CONTAGEM: {
  chave: keyof Pick<
    FatosCarteira,
    'internacoes' | 'prontoSocorro' | 'saudeMentalUtilizacoes' | 'vidasRiscoCritico'
  >
  rotulo: string
  res: RegExp[]
}[] = [
  {
    chave: 'internacoes',
    rotulo: 'internações',
    res: [/(\d[\d.]*)\s*interna[çc](?:[õo]es|[ãa]o)\b/gi],
  },
  {
    chave: 'prontoSocorro',
    rotulo: 'atendimentos de pronto-socorro',
    res: [
      /(\d[\d.]*)\s*(?:ocorr[êe]ncias?|atendimentos?|eventos?|idas?|visitas?|passagens?|acessos?)[^.\n]{0,24}?pronto.?socorro/gi,
      /pronto.?socorro[^.\n]{0,24}?(\d[\d.]*)\s*(?:ocorr[êe]ncias?|atendimentos?|eventos?|passagens?)/gi,
    ],
  },
  {
    chave: 'saudeMentalUtilizacoes',
    rotulo: 'utilizações de saúde mental',
    res: [
      /(\d[\d.]*)\s*(?:utiliza[çc][õo]es|atendimentos?|eventos?|sess[õo]es|consultas?)[^.\n]{0,24}?sa[úu]de mental/gi,
      /sa[úu]de mental[^.\n]{0,24}?(\d[\d.]*)\s*(?:utiliza[çc][õo]es|atendimentos?|eventos?|sess[õo]es|consultas?)/gi,
    ],
  },
  {
    chave: 'vidasRiscoCritico',
    rotulo: 'vidas em risco crítico',
    res: [
      /(\d[\d.]*)\s*(?:vidas?|benefici[áa]rios?)[^.\n]{0,30}?cr[íi]tic/gi,
      /risco\s+cr[íi]tico[^.\n]{0,24}?(\d[\d.]*)\s*(?:vidas?|benefici[áa]rios?)/gi,
    ],
  },
]

// Projeção/tendência quantificada e faixa de reajuste — proibidas sem série.
const RE_PROJECAO =
  /(?:proje[çc][ãa]o|projetad[ao]s?|tend[êe]ncia\s+(?:projetada|estimada)|cen[áa]rio\s+projetado|estimativa\s+para\s+os?\s+pr[óo]ximos)[^.\n]{0,70}?\d+(?:[.,]\d+)?\s*%/i
const RE_REAJUSTE = /reajuste[^.\n]{0,60}?\d+(?:[.,]\d+)?\s*%/i
// Comparação com período anterior — impossível com uma única competência. O
// relatório de ago/26 saiu com "sinistralidade estável, sem variação em
// relação à competência anterior" analisando só agosto.
//
// Só pega AFIRMAÇÃO de evolução. "Estável" solto não entra: "manter a
// sinistralidade estável" é recomendação, não comparação — a primeira versão
// desta regra barrava isso e derrubou a análise do PDF de ago/26 duas vezes.
const RE_COMPARACAO_TEMPORAL =
  /(?:compet[êe]ncia|m[êe]s|per[íi]odo|ciclo)\s+anterior|sem\s+varia[çc][ãa]o|(?:permanece[u]?|mant[eé]m-se|manteve-se|segue|seguiu|continua|continuou|revela\s+uma?|apresenta\s+uma?|mostra\s+uma?)\s+(?:[a-zà-ú]+\s+){0,2}est[áa]ve(?:l|is)\b|\bestabilidade\s+(?:da|de|na|do|no)\s+(?:sinistralidade|custo|utiliza)|\b(?:cresceu|aumentou|reduziu|caiu|subiu|recuou|avan[çc]ou)\b/i
// "top 10% das vidas": o payload tem os 10 maiores beneficiários (contagem),
// não o top 10% — o modelo confundiu os dois em ago/26.
// Recomendar corte de exames contradiz a recomendação de ampliar prevenção e
// rastreamento das Conclusões — a IA de ago/26 sugeriu "auditoria de exames"
// quando o que liderava o custo era laboratório de rotina.
const RE_CORTE_EXAMES =
  /(?:auditori[ao]s?|reduzir|redu[çc][ãa]o|cortar|corte|revisar\s+a\s+necessidade)[^.\n]{0,40}?\bexames?\b|\bexames?\s+(?:redundantes|desnecess[áa]rios)/i
// Renovação/reajuste mencionados no texto.
const RE_RENOVACAO = /\b(?:renova[çc][ãa]o|renovar|reajustes?)\b/i
// Adjetivos de juízo sobre a utilização sem referência comparativa no
// payload (regra 16 do prompt). Em out/26 a IA escreveu "uso excessivo do
// pronto-socorro" para 30 idas entre 91 usuários.
// "Desnecessária" só é barrada quando qualifica INTERNAÇÕES (não há
// diagnóstico no payload); "reduzir visitas desnecessárias ao PS" é
// recomendação legítima e continua passando.
//
// Também barrados (out/26, geração final): "dependência do pronto-socorro"
// para 30 idas no mês, e internações de "longa duração" — o payload não traz
// tempo de permanência (as de out/26 tinham contas de 1 a 4 dias).
// "Dependência" só conta quando é DE serviço (PS, rede, plano): "dependência
// química" não é juízo sobre utilização.
const RE_ADJETIVO_SEM_BASE =
  /\b(?:excessiv[oa]s?|inadequad[oa]s?|abusiv[oa]s?)\b|interna[çc](?:ão|ões)\s+(?:\S+\s+){0,2}?desnecess[áa]ri[oa]s?|depend[êe]ncia\s+(?:d[oa]s?|de)\s+(?:\S+\s+){0,2}?(?:pronto|ps\b|urg[êe]ncia|emerg[êe]ncia|servi[çc]os?|rede|plano)|(?:longa|prolongad[ao])\s+(?:dura[çc][ãa]o|perman[êe]ncia|interna[çc])|(?:interna[çc](?:ão|ões)|perman[êe]ncias?|estadias?)\s+(?:\S+\s+){0,2}?(?:prolongad[ao]s?|longas?)\b/i

// Conta antiga é calendário de pagamento da operadora — não é ação da empresa.
// A IA de nov/26 recomendou "Análise de Contas Antigas" duas vezes.
const RE_REVISAR_CONTA_ANTIGA =
  /(?:an[áa]lis[ea]r?|revis[ãa]o|revisar|auditar|auditoria|compreender|investigar)[^.\n]{0,50}?contas?\s+antigas?/i
// "Internações são o principal fator de custo" quando quase todo esse custo é
// conta antiga — só passa se a mesma frase disser isso.
const RE_INTERNACAO_PRINCIPAL =
  /interna[çc](?:ão|ões)[^.\n]{0,40}?(?:principal|maior)\s+(?:fator|ofensor|vetor|causa|impacto)/i

const RE_TOP_PCT_VIDAS = /\btop\s+\d+(?:[.,]\d+)?\s*%\s+(?:das|dos)\s+(?:vidas|benefici[áa]rios)/i

export type ResultadoValidacao = {
  ok: boolean
  violacoes: string[]
}

/**
 * Confere o texto gerado contra os fatos do período.
 *
 * Só acusa números MAIORES que o fato: "3 das 4 internações" é recorte
 * legítimo, "51 ocorrências de PS" quando houve 15 é dado de outra carteira.
 */
export function validarAnaliseIA(
  texto: string,
  fatos: FatosCarteira,
): ResultadoValidacao {
  const violacoes: string[] = []

  // 1) valores monetários acima do teto do período
  const teto = Math.max(fatos.tetoMonetario, fatos.custoTotal)
  const excedentes = extrairValoresMonetarios(texto).filter(
    (v) => teto > 0 && v > teto * 1.01,
  )
  if (excedentes.length > 0) {
    const maior = Math.max(...excedentes)
    violacoes.push(
      `valor de R$ ${Math.round(maior).toLocaleString('pt-BR')} citado no texto supera o teto do período (R$ ${Math.round(teto).toLocaleString('pt-BR')})`,
    )
  }

  // 2) contagens acima do apurado
  for (const padrao of PADROES_CONTAGEM) {
    const real = fatos[padrao.chave]
    for (const re of padrao.res) {
      re.lastIndex = 0
      let m: RegExpExecArray | null
      while ((m = re.exec(texto)) !== null) {
        const citado = parseNumeroBR(m[1])
        if (citado > real) {
          violacoes.push(
            `texto cita ${citado} ${padrao.rotulo}; o período registrou ${real}`,
          )
        }
      }
    }
  }

  // 3) comparação temporal sem competência anterior no recorte
  const comparacao =
    fatos.competencias < 2 && !fatos.serieContrato ? RE_COMPARACAO_TEMPORAL.exec(texto) : null
  if (comparacao) {
    // O trecho vai no motivo: aparece no log e na instrução de correção, e o
    // modelo sabe exatamente o que tirar na segunda tentativa.
    violacoes.push(
      `comparação com período anterior ("${comparacao[0]}"), mas o recorte tem uma única competência`,
    )
  }

  // 3b) renovação/reajuste sem o acumulado do contrato
  if (fatos.acumuladoContratoPct != null && RE_RENOVACAO.test(texto)) {
    const v = fatos.acumuladoContratoPct
    const comVirgula = v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
    const comPonto = v.toFixed(1)
    if (!texto.includes(comVirgula) && !texto.includes(comPonto)) {
      violacoes.push(
        `fala de renovação/reajuste sem citar a sinistralidade acumulada do contrato (${comVirgula}%), que é a base da renovação`,
      )
    }
  }

  // 3c) juízo de valor sem referência comparativa
  const adjetivo = RE_ADJETIVO_SEM_BASE.exec(texto)
  if (adjetivo) {
    violacoes.push(
      `qualifica a utilização como "${adjetivo[0]}" sem referência comparativa nos dados; descreva o número em vez de julgá-lo`,
    )
  }

  // 3d) contas antigas: não são ação da empresa nem "internações do mês"
  if (fatos.contasAntigas && RE_REVISAR_CONTA_ANTIGA.test(texto)) {
    violacoes.push(
      'recomenda analisar/revisar as contas antigas; elas são o calendário de pagamento da operadora, não uma ação da empresa — apenas explique o efeito delas no mês',
    )
  }
  if (fatos.internacoesSaoContaAntiga) {
    const frases = texto.split(/(?<=[.!?])\s+|\n+/)
    const solta = frases.find((f) => RE_INTERNACAO_PRINCIPAL.test(f) && !/antig/i.test(f))
    if (solta) {
      violacoes.push(
        `chama internações de principal fator de custo ("${solta.trim().slice(0, 80)}") sem dizer na mesma frase que a maior parte desse custo é conta antiga (atendimento de meses atrás pago agora)`,
      )
    }
  }

  // 4) percentual de vidas inventado a partir da contagem dos 10 maiores
  if (RE_TOP_PCT_VIDAS.test(texto)) {
    violacoes.push(
      '"top N% das vidas" citado; o dado disponível é a participação dos 10 beneficiários de maior custo',
    )
  }

  // 5) recomendação de cortar exames (contradiz a prevenção)
  if (RE_CORTE_EXAMES.test(texto)) {
    violacoes.push(
      'recomenda reduzir ou auditar exames; exames são majoritariamente preventivos e o relatório recomenda ampliar o rastreamento',
    )
  }

  // 6) projeção sem série histórica suficiente
  if (fatos.competencias < MIN_COMPETENCIAS_PROJECAO) {
    if (RE_PROJECAO.test(texto)) {
      violacoes.push(
        `projeção quantificada com apenas ${fatos.competencias} competência(s) apurada(s)`,
      )
    }
    if (RE_REAJUSTE.test(texto)) {
      violacoes.push(
        `faixa de reajuste citada com apenas ${fatos.competencias} competência(s) apurada(s)`,
      )
    }
  }

  return { ok: violacoes.length === 0, violacoes: [...new Set(violacoes)] }
}

/** Regra adicional injetada no prompt quando não há série para projetar. */
export function regraSerieInsuficiente(competencias: number, serieContrato = false): string {
  // Relatório mensal: o recorte é um mês, mas o documento traz a série do ano
  // contratual (página de sinistralidade). Dizer "série insuficiente" ali
  // contradizia o próprio relatório (nov/26).
  if (serieContrato) {
    return [
      `ATENÇÃO — o recorte analisado tem ${competencias === 1 ? '1 competência' : `${competencias} competências`}, mas "contexto_contrato.serie_mensal" traz a sinistralidade de cada mês do ano contratual.`,
      'Use a série para situar o mês (picos, meses baixos, acumulado), citando só os percentuais dela.',
      'É PROIBIDO projetar sinistralidade futura, estimar tendência quantificada ou citar faixas de reajuste. Não escreva que a série histórica é insuficiente.',
    ].join(' ')
  }
  return [
    `ATENÇÃO — SÉRIE HISTÓRICA INSUFICIENTE: o recorte analisado tem apenas ${competencias === 1 ? '1 competência' : `${competencias} competências`}.`,
    'É PROIBIDO projetar sinistralidade, estimar tendência quantificada ou citar faixas de reajuste.',
    'Onde a projeção seria esperada, escreva explicitamente "série histórica insuficiente para projeção" e trate o período como uma fotografia, não como tendência.',
    ...(competencias < 2
      ? ['Também é PROIBIDO comparar com o mês ou a competência anterior e dizer que algo está estável, subiu ou caiu: não há período anterior no recorte.']
      : []),
  ].join(' ')
}

/** Instrução de correção enviada na segunda tentativa. */
export function instrucaoCorrecao(violacoes: string[]): string {
  return [
    'A resposta anterior foi REJEITADA pela validação automática do relatório:',
    ...violacoes.map((v) => `- ${v}`),
    'Reescreva a análise inteira usando EXCLUSIVAMENTE os números do JSON enviado.',
    'Não invente, não extrapole e não some valores de outros períodos ou de outras carteiras.',
  ].join('\n')
}
