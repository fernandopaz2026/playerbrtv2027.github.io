/**
 * Camada de rede do aplicativo.
 *
 * Regras:
 *  - NUNCA desativamos mecanismos de segurança do navegador.
 *  - Erros de CORS são detectados e explicados em português, com a opção do
 *    proxy local opcional (que o usuário inicia por conta própria).
 *  - Credenciais nunca vão para logs: `redactUrl` é usada em toda mensagem.
 */
import type { Settings } from '../types'
import { upgradeToHttps } from './net'

export class FetchError extends Error {
  readonly kind:
    | 'cors'
    | 'network'
    | 'http'
    | 'timeout'
    | 'empty'
    | 'blocked'
    | 'unsupported'
  readonly status?: number

  constructor(kind: FetchError['kind'], message: string, status?: number) {
    super(message)
    this.name = 'FetchError'
    this.kind = kind
    this.status = status
  }
}

/** Esconde usuário/senha de uma URL antes de exibir em qualquer lugar. */
export function redactUrl(raw: string): string {
  try {
    const url = new URL(raw)
    if (url.username) url.username = '***'
    if (url.password) url.password = '***'
    // Xtream costuma usar /live/usuario/senha/... e ?username=&password=
    url.pathname = url.pathname.replace(/\/([^/]{12,})\/([^/]{6,})\//g, '/***/***/')
    for (const key of ['username', 'password', 'token', 'api_key']) {
      if (url.searchParams.has(key)) url.searchParams.set(key, '***')
    }
    return url.toString()
  } catch {
    return raw.replace(/([?&](username|password)=)[^&]+/gi, '$1***')
  }
}

/** Aplica o proxy local, quando o usuário o ativou nas Configurações. */
export function viaProxy(url: string, settings: Pick<Settings, 'proxyEnabled' | 'proxyUrl'>): string {
  if (!settings.proxyEnabled) return url
  const base = settings.proxyUrl.replace(/\/+$/, '')
  return `${base}/?url=${encodeURIComponent(url)}`
}

/**
 * O stream (canal/filme/episódio) também deve passar pelo proxy?
 * Só quando o proxy está ligado E a opção "usar o proxy também nos canais" está marcada.
 */
export function shouldProxyStreams(settings: Pick<Settings, 'proxyEnabled' | 'proxyStreams'>): boolean {
  return settings.proxyEnabled && settings.proxyStreams !== false
}

const TIMEOUT_MS = 60_000

/**
 * GET de texto com mensagens de erro claras. `signal` permite cancelar.
 * O `timeout` cobre servidores IPTV lentos sem travar a interface.
 */
export async function fetchText(
  url: string,
  options: {
    settings?: Pick<Settings, 'proxyEnabled' | 'proxyUrl'>
    timeoutMs?: number
    signal?: AbortSignal
    headers?: Record<string, string>
  } = {},
): Promise<string> {
  const { settings, timeoutMs = TIMEOUT_MS, headers = {} } = options
  const safeUrl = upgradeToHttps(url)
  const target = settings ? viaProxy(safeUrl, settings) : safeUrl

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const onAbort = () => controller.abort()
  options.signal?.addEventListener('abort', onAbort)

  let response: Response
  try {
    response = await fetch(target, {
      method: 'GET',
      // `no-referrer` reduz bloqueios de provedores que recusam Referer.
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
      headers,
      cache: 'no-store',
    })
  } catch (error) {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', onAbort)
    if (options.signal?.aborted) throw new FetchError('timeout', 'Operação cancelada.')
    if ((error as Error)?.name === 'AbortError') {
      throw new FetchError(
        'timeout',
        'O servidor demorou demais para responder (mais de 60 segundos). Verifique sua conexão ou tente novamente.',
      )
    }
    // O navegador não expõe o motivo real de um TypeError em fetch. As causas
    // práticas são CORS, DNS/servidor fora do ar ou bloqueio de rede.
    throw new FetchError(
      'cors',
      'Não foi possível acessar esse endereço. As causas mais comuns são: o servidor está fora do ar, o endereço está errado, ou o servidor não permite acesso pelo navegador (CORS). Ative o proxy local opcional nas Configurações se precisar.',
    )
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', onAbort)
  }

  if (!response.ok) {
    throw new FetchError(
      'http',
      `O servidor respondeu com erro ${response.status}. ${
        response.status === 401 || response.status === 403
          ? 'Usuário/senha ou permissão da playlist podem estar incorretos.'
          : response.status === 404
            ? 'Endereço não encontrado — confira a URL da lista.'
            : 'Tente novamente em instantes.'
      }`,
      response.status,
    )
  }

  const text = await response.text()
  if (!text.trim()) throw new FetchError('empty', 'O servidor respondeu vazio. A lista pode estar desativada.')
  return text
}

/** GET binário (usado em EPG .gz). */
export async function fetchBytes(
  url: string,
  options: { settings?: Pick<Settings, 'proxyEnabled' | 'proxyUrl'>; timeoutMs?: number } = {},
): Promise<Uint8Array> {
  const safeUrl = upgradeToHttps(url)
  const target = options.settings ? viaProxy(safeUrl, options.settings) : safeUrl
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? TIMEOUT_MS)
  let response: Response
  try {
    response = await fetch(target, { signal: controller.signal, referrerPolicy: 'no-referrer', cache: 'no-store' })
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') {
      throw new FetchError('timeout', 'O servidor de EPG demorou demais para responder.')
    }
    throw new FetchError('cors', 'Não foi possível baixar o EPG (rede ou CORS). Confira o endereço.')
  } finally {
    clearTimeout(timer)
  }
  if (!response.ok) {
    throw new FetchError('http', `O servidor de EPG respondeu com erro ${response.status}.`, response.status)
  }
  return new Uint8Array(await response.arrayBuffer())
}

/** Usado para checar se o proxy local está de pé antes de prometer algo. */
export async function checkProxy(proxyUrl: string): Promise<boolean> {
  try {
    const res = await fetch(`${proxyUrl.replace(/\/+$/, '')}/health`, {
      signal: AbortSignal.timeout(4000),
      cache: 'no-store',
    })
    return res.ok
  } catch {
    return false
  }
}
