// Valor da fatura no Portal do Corretor SulAmérica (mapeado em 11/11/2026):
//
//   1. corretor.sulamericaseguros.com.br/?logout=true .. Login + Senha → OK
//      (o botão OK tem reCAPTCHA invisível; se o portal abrir um desafio de
//      imagens, o robô NÃO tenta resolvê-lo: avisa e o valor é lançado à mão)
//   2. area-logada/#/busca/<contrato> ............. mesma tela da "Busca rápida"
//   3. cartão "Pagamentos" ........................... seletor de ano + linhas
//      "Parc. · Vencimento · Valor · Data pagamento · Valor pago · Tipo · Status"
//
// "Valor" é a fatura CHEIA da apólice (todas as subestipulantes); "Valor pago"
// é só a parte da matriz. Conferido em jul–out/2026 contra o lançado no Health.
// A fatura da competência AAAA-MM é a parcela com vencimento em MM/AAAA.
//
// A tela também lista beneficiários (nome, CPF): o robô lê SÓ o cartão de
// Pagamentos e não guarda nada além de vencimento e valor.
//
//   4. Ferramentas → Consultar Faturamento (opcional, mesma sessão): vidas e
//      valor de cada subestipulante (matriz e filiais) na fatura do mês —
//      ver lerFaturamentoPorEmpresa. Falha aqui não derruba o valor da fatura.

import { chromium } from 'playwright'
import { config } from './config.mjs'

/** O portal pediu verificação humana (reCAPTCHA) — não há o que automatizar. */
export class VerificacaoHumana extends Error {}

/**
 * @param {{ competencia: string, log: (m: string) => void,
 *           credenciais: { login: string, senha: string },
 *           codigosEmpresa?: string[] }} opts
 * @returns {Promise<{ valor: number, vencimento: string,
 *           porEmpresa: { codigo: string, vidas: number, valor: number }[] }>}
 *          vencimento 'AAAA-MM-DD'; porEmpresa vazio se não pedido ou não lido
 */
export async function buscarValorFatura({ competencia, log, credenciais, codigosEmpresa = [] }) {
  const [ano, mes] = competencia.split('-')
  const rotulo = `${mes}/${ano}`

  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({ locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' })
  const page = await context.newPage()
  page.setDefaultTimeout(60_000)

  try {
    log('abrindo o Portal do Corretor')
    await page.goto(config.portalCorretor.urlLogin, { waitUntil: 'domcontentloaded' })

    // Aviso de privacidade que às vezes cobre o formulário.
    const aviso = page.locator('.sas-box-lgpd-info-accept-btn').filter({ visible: true })
    if (await aviso.count()) await aviso.first().click().catch(() => {})

    const form = page.locator('form#formLogin')
    await form.locator('input[name="login"]').fill(credenciais.login)
    await form.locator('input[name="password"]').fill(credenciais.senha)
    await form.locator('.g-recaptcha').first().click()

    // Ou entra na área logada, ou o Google abre o desafio de imagens
    // ("selecione os ônibus") — esse o robô NÃO resolve. Os dois são
    // esperados juntos: conferir só depois do prazo perdia o desafio, que
    // some/expira, e a mensagem saía "login não aceito".
    const desafioVisivel = () =>
      [...document.querySelectorAll('iframe[src*="recaptcha/api2/bframe"]')].some((f) => {
        const r = f.getBoundingClientRect()
        return r.width > 100 && r.height > 100 && r.top >= 0 && getComputedStyle(f).visibility === 'visible'
      })
    // Confere a cada segundo (a página navega ao entrar, o que derruba um
    // waitForFunction no meio).
    let resultado = 'nada'
    for (const fim = Date.now() + 60_000; Date.now() < fim; ) {
      if (/\/area-logada\//i.test(page.url())) {
        resultado = 'entrou'
        break
      }
      if (await page.evaluate(desafioVisivel).catch(() => false)) {
        resultado = 'desafio'
        break
      }
      await page.waitForTimeout(1_000)
    }
    if (resultado === 'desafio') {
      throw new VerificacaoHumana(
        'O Portal do Corretor pediu verificação humana (reCAPTCHA de imagens) — o robô não resolve. Lance o valor da fatura à mão em Sinistralidade.',
      )
    }
    if (resultado !== 'entrou' && !/\/area-logada\//i.test(page.url())) {
      throw new Error('Login no Portal do Corretor não aceito (confira login e senha em Configurações → Robôs).')
    }
    log('login no Portal do Corretor concluído')

    await page.goto(
      `${new URL(config.portalCorretor.urlLogin).origin}/area-logada/#/busca/${encodeURIComponent(config.portalCorretor.contrato)}`,
      { waitUntil: 'domcontentloaded' },
    )

    // Cartão "Pagamentos": o <h4 class="pagamentos"> fica dentro do card que
    // contém o seletor de ano e as linhas.
    const cartao = page
      .locator('div.doc-product')
      .filter({ has: page.locator('h4.pagamentos') })
      .first()
    await cartao.waitFor({ state: 'attached', timeout: 90_000 })

    const seletorAno = cartao.locator('select.pagamentos-ano').first()
    if (await seletorAno.count()) {
      const anos = await seletorAno.locator('option').allTextContents()
      if (!anos.map((a) => a.trim()).includes(ano)) {
        throw new Error(`O Portal do Corretor não tem pagamentos de ${ano} para o contrato ${config.portalCorretor.contrato}.`)
      }
      if ((await seletorAno.inputValue()) !== ano) {
        await seletorAno.selectOption(ano)
        await page.waitForTimeout(2_000)
      }
    }

    const linhas = await cartao.locator('div.payments').first().locator(':scope > div.detail').allInnerTexts()
    const parcelas = linhas.map(lerLinha).filter(Boolean)
    if (parcelas.length === 0) {
      throw new Error('Não encontrei a tabela de Pagamentos no Portal do Corretor.')
    }

    const doMes = parcelas.filter((p) => p.vencimento.slice(0, 7) === competencia)
    if (doMes.length === 0) {
      throw new Error(`Nenhuma fatura com vencimento em ${rotulo} no Portal do Corretor.`)
    }
    if (doMes.length > 1) {
      throw new Error(`Mais de uma fatura com vencimento em ${rotulo} no Portal do Corretor; confira à mão.`)
    }
    log(`fatura de ${rotulo}: vencimento ${doMes[0].vencimento}`)

    let porEmpresa = []
    if (codigosEmpresa.length) {
      try {
        porEmpresa = await lerFaturamentoPorEmpresa(page, {
          vencimento: doMes[0].vencimento,
          codigos: codigosEmpresa,
          log,
        })
      } catch (e) {
        log(`consulta de faturamento não lida: ${String(e?.message ?? e).replace(/\s+/g, ' ').slice(0, 200)}`)
      }
    }
    return { ...doMes[0], porEmpresa }
  } finally {
    await context.close().catch(() => {})
    await browser.close().catch(() => {})
  }
}

/**
 * "2\n\n26/10/2026\n\nR$ 80991,88\n\n26/10/2026\n\nR$ 15686,18\n\nBoleto\n\nPago"
 * → { vencimento: '2026-10-26', valor: 80991.88 }. A primeira data é o
 * vencimento e o primeiro valor é a fatura cheia (o segundo é o pago pela matriz).
 * Exportada para teste.
 */
export function lerLinha(texto) {
  const data = /(\d{2})\/(\d{2})\/(\d{4})/.exec(texto)
  const dinheiro = /R\$\s*([\d.]+,\d{2})/.exec(texto)
  if (!data || !dinheiro) return null
  const valor = Number(dinheiro[1].replace(/\./g, '').replace(',', '.'))
  if (!Number.isFinite(valor) || valor <= 0) return null
  return { vencimento: `${data[3]}-${data[2]}-${data[1]}`, valor }
}

// ---------------------------------------------------------------------------
// Vidas e valor por subestipulante — Ferramentas → Consultar Faturamento
// (mapeado em 07/12/2026). A tela tem filtro por período, Nº Empresa e CNPJ e
// uma tabela "Nº Empresa · Razão Social · Carteira · CNPJ · Mês · Vencimento ·
// Vigência · Qtd. de vida · Valor · Status · Data de Pagamento".
//
// A tabela lista também OUTROS clientes da corretora: o robô pesquisa um
// código de cada vez, fica só com a linha daquele código e do vencimento da
// fatura, e devolve apenas { codigo, vidas, valor }. Nada de outro cliente é
// guardado nem vai para o log.
// ---------------------------------------------------------------------------

const CAMINHO_FATURAMENTO = '/area-logada/#/ferramentas/consultar-faturamento/consultar-saude'

/** "R$ 20.508,84" → 20508.84; "29" → 29. */
function numeroBR(texto) {
  const limpo = String(texto ?? '').replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')
  const n = Number(limpo)
  return limpo && Number.isFinite(n) ? n : null
}

/** 'AAAA-MM-DD' → Date (meio-dia, para não virar o dia no fuso). */
const dataISO = (iso) => new Date(`${iso}T12:00:00`)
const dd = (n) => String(n).padStart(2, '0')

/**
 * Período do filtro: o padrão do portal são os últimos 30 dias, que podem não
 * cobrir o vencimento (coleta atrasada). O campo é um datepicker; o formato
 * (dia/mês ou mês/dia) é deduzido do "fim" padrão, que é hoje. Se não der
 * para deduzir ou o portal recusar, segue com o padrão.
 */
async function ajustarPeriodo(page, vencimento, log) {
  const inicio = page.locator('[formcontrolname="dataInicio"]').first()
  const fim = page.locator('[formcontrolname="dataFim"]').first()
  if (!(await inicio.count()) || !(await fim.count())) return

  const hoje = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }))
  const valorFim = (await fim.inputValue().catch(() => '')).trim()
  const dmy = (d) => `${dd(d.getDate())}/${dd(d.getMonth() + 1)}/${d.getFullYear()}`
  const mdy = (d) => `${dd(d.getMonth() + 1)}/${dd(d.getDate())}/${d.getFullYear()}`
  const formato = valorFim === dmy(hoje) ? dmy : valorFim === mdy(hoje) ? mdy : null
  if (!formato) {
    log('consulta de faturamento: não reconheci o formato da data; usando o período padrão')
    return
  }

  const venc = dataISO(vencimento)
  const de = new Date(venc.getTime() - 5 * 86_400_000)
  const ate = new Date(Math.min(venc.getTime() + 5 * 86_400_000, hoje.getTime()))
  for (const [campo, data] of [[inicio, de], [fim, ate]]) {
    await campo.fill(formato(data)).catch(() => {})
    await campo.press('Tab').catch(() => {})
  }
  const conferido = (await inicio.inputValue().catch(() => '')).trim() === formato(de)
  if (!conferido) log('consulta de faturamento: o portal não aceitou o período; usando o padrão')
}

/**
 * Lê vidas e valor de cada código (matriz e filiais) na fatura com o
 * vencimento informado. Códigos não encontrados ficam fora do retorno.
 *
 * @param {import('playwright').Page} page  já logada
 * @param {{ vencimento: string, codigos: string[], log: (m: string) => void }} opts
 * @returns {Promise<{ codigo: string, vidas: number, valor: number }[]>}
 */
async function lerFaturamentoPorEmpresa(page, { vencimento, codigos, log }) {
  const origem = new URL(config.portalCorretor.urlLogin).origin
  await page.goto(`${origem}${CAMINHO_FATURAMENTO}`, { waitUntil: 'domcontentloaded' })
  const campoEmpresa = page.locator('[formcontrolname="numEmpresa"]').first()
  await campoEmpresa.waitFor({ state: 'visible', timeout: 90_000 })
  await ajustarPeriodo(page, vencimento, log)

  const [a, m, d] = vencimento.split('-')
  const vencBR = `${d}/${m}/${a}`
  const botao = page.getByRole('button', { name: /pesquisar/i }).first()

  // Cabeçalho e células de cada linha, só como texto.
  const lerTabela = () =>
    page.evaluate(() => {
      const tabela = document.querySelector('table')
      if (!tabela) return null
      const cab = [...tabela.querySelectorAll('thead th')].map((th) => th.innerText.trim().toLowerCase())
      const linhas = [...tabela.querySelectorAll('tbody tr')].map((tr) =>
        [...tr.querySelectorAll('td')].map((td) => td.innerText.trim()),
      )
      return { cab, linhas }
    })

  const resultado = []
  for (const codigo of codigos) {
    await campoEmpresa.fill(codigo)
    await botao.click()
    let achado = null
    for (const limite = Date.now() + 30_000; Date.now() < limite && !achado; ) {
      await page.waitForTimeout(1_500)
      const t = await lerTabela().catch(() => null)
      if (!t) continue
      const col = (re) => t.cab.findIndex((c) => re.test(c))
      const iEmp = col(/empresa/)
      const iVenc = col(/vencimento/)
      const iVidas = col(/vida/)
      const iValor = t.cab.findIndex((c) => c === 'valor')
      if ([iEmp, iVenc, iVidas, iValor].some((i) => i < 0)) continue
      const linha = t.linhas.find((c) => c[iEmp] === codigo && c[iVenc] === vencBR)
      if (!linha) continue
      const vidas = numeroBR(linha[iVidas])
      const valor = numeroBR(linha[iValor])
      if (vidas != null && valor != null && Number.isInteger(vidas) && valor > 0) {
        achado = { codigo, vidas, valor }
      }
    }
    if (achado) {
      resultado.push(achado)
      log(`consulta de faturamento ${codigo}: ${achado.vidas} vidas, R$ ${achado.valor.toFixed(2)}`)
    } else {
      log(`consulta de faturamento ${codigo}: nenhuma linha com vencimento ${vencBR}`)
    }
  }
  return resultado
}
