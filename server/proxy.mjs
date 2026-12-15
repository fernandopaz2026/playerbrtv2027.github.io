#!/usr/bin/env node
/**
 * Proxy local OPCIONAL do Vibe IPTV.
 *
 * Para que serve: alguns provedores de IPTV não enviam cabeçalhos CORS, e o
 * navegador bloqueia a leitura da lista/EPG. Este proxy roda na sua máquina,
 * busca a URL por você e devolve a resposta com os cabeçalhos necessários.
 *
 * O que ele NÃO faz:
 *  - não contorna DRM, paywall, login ou restrição do provedor;
 *  - não desativa nenhuma proteção do navegador (é um servidor local explícito);
 *  - não escuta fora de 127.0.0.1;
 *  - não acessa endereços internos/privados (proteção contra SSRF).
 *
 * Uso:  node server/proxy.mjs        (ou clique em PROXY.bat no Windows)
 */
import http from 'node:http'
import dns from 'node:dns/promises'
import net from 'node:net'

const PORT = Number(process.env.PROXY_PORT || 8787)
const HOST = '127.0.0.1'
const MAX_REDIRECTS = 4
const TIMEOUT_MS = 45_000

/** Faixas privadas / reservadas que o proxy nunca acessa. */
function isPrivateAddress(address) {
  if (net.isIPv4(address)) {
    const [a, b] = address.split('.').map(Number)
    if (a === 10) return true
    if (a === 127) return true
    if (a === 0) return true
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
    if (lower.startsWith('fe80')) return true
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true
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
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('Apenas http e https são permitidos')
  }
  if (url.port === '22' || url.port === '23' || url.port === '25') {
    throw new Error('Porta bloqueada')
  }
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (/^(localhost|.*\.local)$/i.test(host)) throw new Error('Endereço local bloqueado')
  let addresses = []
  try {
    addresses = await dns.lookup(host, { all: true })
  } catch {
    throw new Error(`Não foi possível resolver o host ${host}`)
  }
  for (const entry of addresses) {
    if (isPrivateAddress(entry.address)) {
      throw new Error('Endereço de rede interna bloqueado pelo proxy')
    }
  }
  return url
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', '*')
  res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Type, Content-Range')
}

async function handle(request, response) {
  cors(response)

  if (request.method === 'OPTIONS') {
    response.writeHead(204)
    response.end()
    return
  }

  const requestUrl = new URL(request.url ?? '/', `http://${HOST}:${PORT}`)

  if (requestUrl.pathname === '/health') {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ ok: true, proxy: 'vibe-iptv', version: 1 }))
    return
  }

  const target = requestUrl.searchParams.get('url')
  if (!target) {
    response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Uso: http://127.0.0.1:8787/?url=<endereco-codificado>')
    return
  }

  let current = target
  let upstream
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  request.on('close', () => controller.abort())

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const url = await assertSafeUrl(current)
      upstream = await fetch(url, {
        method: request.method === 'HEAD' ? 'HEAD' : 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          // Alguns provedores exigem um User-Agent de player.
          'User-Agent': request.headers['user-agent']?.includes('VibeIPTV')
            ? String(request.headers['user-agent'])
            : 'VibeIPTV/1.0 (local proxy)',
          Accept: '*/*',
          'Accept-Encoding': 'identity',
        },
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
    const message = error?.name === 'AbortError' ? 'Tempo esgotado ao acessar o servidor' : error.message
    console.error(`[proxy] bloqueado: ${message}`)
    response.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end(`Proxy: ${message}`)
    return
  }

  if (!upstream) {
    clearTimeout(timer)
    response.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Proxy: sem resposta do servidor de destino')
    return
  }

  const headers = {}
  for (const key of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag']) {
    const value = upstream.headers.get(key)
    if (value) headers[key] = value
  }
  response.writeHead(upstream.status, headers)
  if (request.method === 'HEAD' || !upstream.body) {
    clearTimeout(timer)
    response.end()
    return
  }

  const reader = upstream.body.getReader()
  const pump = async () => {
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (!response.write(Buffer.from(value))) {
          await new Promise((resolve) => response.once('drain', resolve))
        }
      }
    } catch {
      // Conexão encerrada pelo cliente ou pelo servidor.
    } finally {
      clearTimeout(timer)
      response.end()
    }
  }
  void pump()
}

const server = http.createServer((request, response) => {
  void handle(request, response)
})

server.listen(PORT, HOST, () => {
  console.log('')
  console.log('  Vibe IPTV — proxy local opcional')
  console.log(`  Escutando em http://${HOST}:${PORT}`)
  console.log('  Ative em Configurações → Rede e proxy, e teste o endereço.')
  console.log('  Feche esta janela para desligar. Nenhum acesso externo é permitido.')
  console.log('')
})

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`A porta ${PORT} já está em uso. Feche o outro processo ou rode: set PROXY_PORT=8788`)
  } else {
    console.error(error)
  }
  process.exit(1)
})
