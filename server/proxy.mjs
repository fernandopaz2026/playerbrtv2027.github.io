#!/usr/bin/env node
/**
 * Vibe IPTV Proxy v4 — proxy local para LISTAS, EPG e também CANAIS / FILMES.
 *
 * Por que existe: provedores IPTV quase nunca liberam CORS e muitos só falam http://.
 * O navegador bloqueia isso; este programa roda NA SUA MÁQUINA e repassa as requisições.
 *
 * Uso:   node server/proxy.mjs            (ou PROXY.bat)
 *        http://127.0.0.1:8787/?url=<endereço-codificado>     (também: /health)
 *
 * Variáveis opcionais:
 *   PROXY_PORT=8787            porta
 *   PROXY_HOST=127.0.0.1       endereço de escuta (0.0.0.0 abre para a rede local — só em rede confiável)
 *   ALLOW_PRIVATE_HOSTS=1      libera destinos em rede privada (provedor na sua LAN) — por padrão é bloqueado
 *   PROXY_USER_AGENT=...       User-Agent enviado ao provedor (padrão: IPTVSmartersPro)
 *   PROXY_ALLOWED_ORIGINS=...  sites autorizados a usar o proxy, separados por vírgula
 *                              (ex.: https://fernandopaz2026.github.io). Padrão: * (qualquer um)
 *   PROXY_STRICT_TLS=1         exige certificado HTTPS válido do provedor (padrão: NÃO exige — ver aviso abaixo)
 *
 * O que mudou em relação à v3:
 *   - canais, filmes e episódios passam pelo proxy (reprodução), com suporte a Range (avançar/voltar no vídeo);
 *   - o limite de 45 s vale só até o provedor responder; antes cortava qualquer vídeo/canal com mais de 45 s;
 *   - manifestos HLS: reescreve TODAS as URIs (variantes, segmentos, chaves, legendas, áudios) e NÃO mexe em
 *     listas de canais M3U (antes uma lista com content-type "mpegurl" tinha todas as URLs trocadas);
 *   - respostas comprimidas não enviam mais Content-Length errado.
 */
import http from 'node:http'
import dns from 'node:dns/promises'
import net from 'node:net'

const PORT = Number(process.env.PROXY_PORT || 8787)
const HOST = process.env.PROXY_HOST || '127.0.0.1'
const MAX_REDIRECTS = 5
const CONNECT_TIMEOUT_MS = 45_000 // só até receber os cabeçalhos; depois o stream pode durar horas
const MAX_MANIFEST_BYTES = 8 * 1024 * 1024
const SNIFF_BYTES = 16 * 1024
const ALLOW_PRIVATE = process.env.ALLOW_PRIVATE_HOSTS === '1'
const USER_AGENT = process.env.PROXY_USER_AGENT || 'IPTVSmartersPro'
const ALLOWED_ORIGINS = (process.env.PROXY_ALLOWED_ORIGINS || '*').split(',').map((s) => s.trim()).filter(Boolean)

// AVISO: muitos provedores usam certificado HTTPS inválido/vencido, então (como na v3) a verificação fica
// desligada por padrão. Isso significa que alguém na sua rede poderia interceptar a conexão proxy -> provedor.
// Use PROXY_STRICT_TLS=1 se o seu provedor tem certificado válido.
if (process.env.PROXY_STRICT_TLS !== '1') process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'

function isPrivateAddress(address) {
  if (net.isIPv4(address)) {
    const [a, b] = address.split('.').map(Number)
    if (a === 10 || a === 127 || a === 0) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
    if (a === 100 && b >= 64 && b <= 127) return true
    if (a >= 224) return true
    return false
  }
  if (net.isIPv6(address)) {
    const lower = address.toLowerCase()
    if (lower === '::1' || lower === '::') return true
    if (lower.startsWith('fe80') || lower.startsWith('fc') || lower.startsWith('fd')) return true
    if (lower.startsWith('::ffff:')) return isPrivateAddress(lower.replace('::ffff:', ''))
    return false
  }
  return true
}

async function assertSafeUrl(raw) {
  let url
  try {
    url = new URL(raw)
  } catch {
    throw new Error('URL inválida')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Apenas http e https são permitidos')
  if (ALLOW_PRIVATE) return url
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (/^(localhost|.*\.local)$/i.test(host)) throw new Error('Endereço local bloqueado')
  const addresses = await dns.lookup(host, { all: true })
  for (const entry of addresses) {
    if (isPrivateAddress(entry.address)) throw new Error('Endereço de rede interna bloqueado')
  }
  return url
}

/** Cabeçalhos CORS. Devolve false se a origem não está autorizada. */
function applyCors(request, response) {
  const origin = request.headers.origin
  const allowAll = ALLOWED_ORIGINS.includes('*')
  if (origin && !allowAll && !ALLOWED_ORIGINS.includes(origin)) return false
  response.setHeader('Access-Control-Allow-Origin', allowAll || !origin ? '*' : origin)
  if (!allowAll) response.setHeader('Vary', 'Origin')
  response.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS')
  response.setHeader('Access-Control-Allow-Headers', '*')
  response.setHeader('Access-Control-Allow-Private-Network', 'true') // páginas https (ex.: GitHub Pages) chamando o proxy local
  response.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Type, Content-Range, Accept-Ranges')
  return true
}

/** Troca TODA URI de um manifesto HLS (linhas e URI="...") para passar de novo pelo proxy. */
function rewriteHls(text, baseUrl, selfOrigin) {
  const wrap = (uri) => `${selfOrigin}/?url=${encodeURIComponent(new URL(uri, baseUrl).toString())}`
  return text
    .split(/\r?\n/)
    .map((line) => {
      const t = line.trim()
      if (!t) return line
      if (t.startsWith('#')) {
        return t.includes('URI="') ? line.replace(/URI="([^"]*)"/g, (m, u) => (/^data:/i.test(u) ? m : `URI="${wrap(u)}"`)) : line
      }
      return wrap(t)
    })
    .join('\n')
}

const isHlsText = (head) => /#EXT-X-(TARGETDURATION|STREAM-INF|MEDIA-SEQUENCE|VERSION|PLAYLIST-TYPE|MEDIA:|I-FRAME-STREAM-INF)/.test(head)

async function pump(reader, response, initial = []) {
  const waitDrain = () => new Promise((resolve) => { response.once('drain', resolve); response.once('close', resolve) })
  try {
    for (const chunk of initial) if (!response.write(chunk)) await waitDrain()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (!response.write(Buffer.from(value))) await waitDrain()
      if (response.destroyed) break
    }
  } catch {
    // cliente fechou a conexão ou o provedor caiu: nada a fazer
  } finally {
    response.end()
  }
}

async function handle(request, response) {
  if (!applyCors(request, response)) {
    response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Origem não autorizada (PROXY_ALLOWED_ORIGINS).')
    return
  }
  if (request.method === 'OPTIONS') {
    response.writeHead(204)
    response.end()
    return
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Método não permitido')
    return
  }

  const selfOrigin = `http://${request.headers.host || `${HOST}:${PORT}`}`
  const requestUrl = new URL(request.url ?? '/', selfOrigin)

  if (requestUrl.pathname === '/health') {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ ok: true, proxy: 'vibe-iptv', version: 4 }))
    return
  }

  const target = requestUrl.searchParams.get('url')
  if (!target) {
    response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end(`Uso: ${selfOrigin}/?url=<endereco-codificado>`)
    return
  }

  const controller = new AbortController()
  request.on('close', () => controller.abort())
  const timer = setTimeout(() => controller.abort(), CONNECT_TIMEOUT_MS)

  let current = target
  let upstream
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const url = await assertSafeUrl(current)
      const headers = { 'User-Agent': USER_AGENT, Accept: '*/*' }
      if (request.headers.range) headers.Range = request.headers.range
      upstream = await fetch(url, {
        method: request.method === 'HEAD' ? 'HEAD' : 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers,
      })
      if (upstream.status >= 300 && upstream.status < 400) {
        const location = upstream.headers.get('location')
        if (!location) break
        current = new URL(location, url).toString()
        continue
      }
      break
    }
  } catch (error) {
    clearTimeout(timer)
    console.error(`[proxy] erro: ${error.message}`)
    if (!response.headersSent) {
      response.writeHead(error.message.includes('bloqueado') ? 403 : 502, { 'Content-Type': 'text/plain; charset=utf-8' })
    }
    response.end(`Proxy: ${error.message}`)
    return
  }
  clearTimeout(timer) // a partir daqui o stream pode durar o tempo que for preciso

  const contentType = upstream.headers.get('content-type') || ''
  const encoded = upstream.headers.get('content-encoding')
  const passHeaders = () => {
    const headers = {}
    for (const key of ['content-type', 'content-range', 'accept-ranges']) {
      const value = upstream.headers.get(key)
      if (value) headers[key] = value
    }
    // fetch já descompacta gzip/br: o Content-Length original (comprimido) ficaria errado
    const length = upstream.headers.get('content-length')
    if (length && !encoded) headers['content-length'] = length
    return headers
  }

  if (request.method === 'HEAD' || !upstream.body) {
    response.writeHead(upstream.status, passHeaders())
    response.end()
    return
  }

  const reader = upstream.body.getReader()

  // Vídeo/áudio/imagem de verdade: sem espiar, direto para o cliente.
  const binary = /^(video|image)\//i.test(contentType) || (/^audio\//i.test(contentType) && !/mpegurl/i.test(contentType))
  if (binary || !upstream.ok) {
    response.writeHead(upstream.status, passHeaders())
    await pump(reader, response)
    return
  }

  // Pode ser um manifesto HLS ou uma lista de canais: espia o começo para decidir.
  const head = []
  let size = 0
  let finished = false
  try {
    while (size < SNIFF_BYTES && !finished) {
      const { done, value } = await reader.read()
      finished = done
      if (value) {
        head.push(Buffer.from(value))
        size += value.length
      }
    }
  } catch (error) {
    response.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end(`Proxy: ${error.message}`)
    return
  }

  if (isHlsText(Buffer.concat(head).toString('utf8'))) {
    try {
      const chunks = [...head]
      let total = size
      while (!finished) {
        const { done, value } = await reader.read()
        finished = done
        if (value) {
          chunks.push(Buffer.from(value))
          total += value.length
          if (total > MAX_MANIFEST_BYTES) throw new Error('Manifesto HLS grande demais')
        }
      }
      const rewritten = rewriteHls(Buffer.concat(chunks).toString('utf8'), current, selfOrigin)
      response.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl', 'Cache-Control': 'no-cache' })
      response.end(rewritten)
    } catch (error) {
      response.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' })
      response.end(`Proxy: ${error.message}`)
    }
    return
  }

  // Lista de canais, JSON, XMLTV, TS sem rótulo...: entrega como veio.
  response.writeHead(upstream.status, passHeaders())
  if (finished) {
    response.end(Buffer.concat(head))
    return
  }
  await pump(reader, response, head)
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((error) => {
    console.error(`[proxy] falha inesperada: ${error.message}`)
    if (!res.headersSent) res.writeHead(500)
    res.end()
  })
})
server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? `A porta ${PORT} já está em uso (o proxy já está aberto?). Use PROXY_PORT=outra.` : error.message)
  process.exit(1)
})
server.listen(PORT, HOST, () => {
  console.log(`  Vibe IPTV Proxy v4 ativo em http://${HOST}:${PORT}`)
  if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') console.log('  (certificados HTTPS dos provedores não são verificados; PROXY_STRICT_TLS=1 para exigir)')
  if (ALLOW_PRIVATE) console.log('  (destinos em rede privada liberados: ALLOW_PRIVATE_HOSTS=1)')
})
