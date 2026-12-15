/**
 * Cliente da API Xtream Codes.
 *
 * Endpoints usados (todos do próprio servidor do usuário):
 *   player_api.php  — autenticação, categorias, canais, filmes, séries, EPG curto
 *   xmltv.php       — EPG completo em XMLTV
 *   live|movie|series — URLs de mídia
 *
 * Nada daqui sai para outro serviço: as credenciais só viajam até o servidor
 * informado pelo usuário.
 */
import type { Channel, Episode, Movie, Playlist, Series } from '../types'
import { normText, parseYear, prettyGroup } from './format'
import { FetchError, fetchText, type FetchError as FetchErrorType } from './fetcher'
import { stableId } from './m3u'

export interface XtreamOptions {
  proxyEnabled: boolean
  proxyUrl: string
}

export interface XtreamProfile {
  expiresAt?: number
  catchupSupported: boolean
  maxConnections?: number
  activeConnections?: number
  serverTimezone?: string
  allowedOutputFormats: string[]
  /** Nome/URL do EPG informado pelo servidor, quando existir. */
  epgUrl?: string
  status: string
}

interface RawCategory {
  category_id?: string
  category_name?: string
}

interface RawLive {
  num?: number
  name?: string
  stream_id?: number
  stream_icon?: string
  epg_channel_id?: string
  category_id?: string
  tv_archive?: number | string
  tv_archive_duration?: number | string
  tv_archive_server_id?: unknown
}

interface RawVod {
  num?: number
  name?: string
  stream_id?: number
  stream_icon?: string
  category_id?: string
  rating?: string | number
  rating_5based?: number
  container_extension?: string
  added?: string
  year?: string
}

interface RawSeries {
  num?: number
  name?: string
  series_id?: number
  cover?: string
  plot?: string
  category_id?: string
  rating?: string | number
  releaseDate?: string
  last_modified?: string
  episode_run_time?: string
}

interface RawEpisode {
  id?: string | number
  episode_num?: number
  title?: string
  container_extension?: string
  season?: number
  info?: {
    plot?: string
    duration?: string | number
    duration_secs?: number
    movie_image?: string
    releasedate?: string
    rating?: number
  }
}

export interface SeriesDetails {
  episodes: Episode[]
  plot?: string
  poster?: string
  seasonsCount: number
}

export interface VodDetails {
  plot?: string
  durationSecs?: number
  poster?: string
  year?: number
  rating?: number
  genre?: string
}

/**
 * Lê as credenciais embutidas numa URL de mídia Xtream
 * (`http://servidor:porta/movie/usuario/senha/123.mp4`).
 *
 * Serve para listas importadas por arquivo/conteúdo, que não têm a URL
 * get.php: mesmo sem ela, dá para tentar a API no mesmo servidor dos streams.
 */
export function xtreamCredentialsFromStreamUrl(
  rawUrl?: string,
): { server: string; username: string; password: string } | null {
  if (!rawUrl) return null
  try {
    const url = new URL(rawUrl)
    const match = url.pathname.match(/^\/(?:live|movie|series)\/([^/]+)\/([^/]+)\//i)
    if (!match) return null
    const [, username, password] = match
    if (!username || !password) return null
    return { server: `${url.protocol}//${url.host}`, username, password }
  } catch {
    return null
  }
}

/**
 * Lê as credenciais Xtream de uma URL de lista M3U do próprio painel
 * (`http://servidor/get.php?username=...&password=...`).
 *
 * Serve para enriquecer uma lista importada como M3U: o M3U costuma jogar
 * todos os filmes numa categoria só, enquanto a API do mesmo servidor tem as
 * categorias reais. Nada é enviado para fora do servidor do usuário.
 */
export function xtreamCredentialsFromUrl(
  rawUrl?: string,
): { server: string; username: string; password: string } | null {
  if (!rawUrl) return null
  try {
    const url = new URL(rawUrl)
    if (!/\/get\.php$/i.test(url.pathname)) return null
    const username = url.searchParams.get('username') ?? ''
    const password = url.searchParams.get('password') ?? ''
    if (!username || !password) return null
    const basePath = url.pathname.replace(/\/get\.php$/i, '').replace(/\/+$/, '')
    return { server: `${url.protocol}//${url.host}${basePath}`, username, password }
  } catch {
    return null
  }
}

/** Normaliza o endereço informado pelo usuário (aceita com/sem http). */
export function normalizeServer(input: string): string {
  let server = input.trim()
  if (!server) return ''
  if (!/^https?:\/\//i.test(server)) server = `http://${server}`
  return server.replace(/\/+$/, '')
}

export class XtreamClient {
  readonly server: string
  readonly username: string
  readonly password: string
  private readonly options: XtreamOptions

  constructor(server: string, username: string, password: string, options: XtreamOptions) {
    this.server = normalizeServer(server)
    this.username = username
    this.password = password
    this.options = options
  }

  private apiUrl(params: Record<string, string | number | undefined>): string {
    const url = new URL(`${this.server}/player_api.php`)
    url.searchParams.set('username', this.username)
    url.searchParams.set('password', this.password)
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== '') url.searchParams.set(key, String(value))
    }
    return url.toString()
  }

  private async request<T>(params: Record<string, string | number | undefined> = {}): Promise<T> {
    const text = await fetchText(this.apiUrl(params), { settings: this.options })
    let data: unknown
    try {
      data = JSON.parse(text)
    } catch {
      throw new FetchError(
        'unsupported',
        'O servidor não respondeu no formato Xtream (JSON). Confira o endereço do servidor — ele deve apontar para a raiz, como http://servidor:8080.',
      )
    }
    if (data && typeof data === 'object' && 'user_info' in (data as Record<string, unknown>)) {
      const userInfo = (data as { user_info?: { auth?: number; status?: string } }).user_info
      if (userInfo?.auth === 0 || userInfo?.status === 'Disabled') {
        throw new FetchError('http', 'Usuário ou senha recusados pelo servidor Xtream.', 401)
      }
    }
    return data as T
  }

  /** Autentica e lê informações da conta. */
  async login(): Promise<XtreamProfile> {
    const data = await this.request<{
      user_info?: {
        auth?: number
        status?: string
        exp_date?: string | number | null
        max_connections?: string | number
        active_cons?: string | number
      }
      server_info?: {
        timezone?: string
        allowed_output_formats?: string[]
        url?: string
        port?: string
        https_port?: string
      }
    }>()

    if (!data?.user_info) {
      throw new FetchError(
        'unsupported',
        'O servidor não retornou dados de usuário. Verifique servidor, usuário e senha.',
      )
    }
    if (data.user_info.auth === 0) {
      throw new FetchError('http', 'Usuário ou senha inválidos para este servidor Xtream.', 401)
    }

    const exp = Number(data.user_info.exp_date ?? 0)
    const formats = data.server_info?.allowed_output_formats ?? []
    return {
      expiresAt: Number.isFinite(exp) && exp > 0 ? exp : undefined,
      catchupSupported: false, // definido após ler os canais (tv_archive)
      maxConnections: Number(data.user_info.max_connections ?? 0) || undefined,
      activeConnections: Number(data.user_info.active_cons ?? 0) || undefined,
      serverTimezone: data.server_info?.timezone,
      allowedOutputFormats: formats,
      status: String(data.user_info.status ?? 'Active'),
    }
  }

  async liveCategories(): Promise<RawCategory[]> {
    const data = await this.request<RawCategory[]>({ action: 'get_live_categories' })
    return Array.isArray(data) ? data : []
  }

  async vodCategories(): Promise<RawCategory[]> {
    const data = await this.request<RawCategory[]>({ action: 'get_vod_categories' })
    return Array.isArray(data) ? data : []
  }

  /**
   * Mapa nome normalizado -> categoria de canais ao vivo. Alguns provedores
   * mandam o M3U com todos os canais numa categoria só ("CANAIS"), mas a API
   * tem as categorias reais — é isso que deixa a TV ao vivo organizada.
   */
  async liveNameCategoryMap(): Promise<Map<string, string>> {
    const [cats, raw] = await Promise.all([
      this.liveCategories().catch(() => [] as RawCategory[]),
      this.request<RawLive[]>({ action: 'get_live_streams' }),
    ])
    const names = new Map((cats ?? []).map((cat) => [String(cat.category_id), prettyGroup(String(cat.category_name ?? ''))]))
    const out = new Map<string, string>()
    for (const item of Array.isArray(raw) ? raw : []) {
      const name = String(item.name ?? '').trim()
      const group = names.get(String(item.category_id ?? ''))
      if (name && group) out.set(normText(name), group)
    }
    return out
  }

  /**
   * Mapa nome normalizado -> categoria (só o essencial, sem montar objetos
   * completos). Usado para organizar listas M3U que vêm "achatadas".
   */
  async vodNameCategoryMap(): Promise<Map<string, string>> {
    const [cats, raw] = await Promise.all([
      this.vodCategories().catch(() => [] as RawCategory[]),
      this.request<RawVod[]>({ action: 'get_vod_streams' }),
    ])
    const names = new Map((cats ?? []).map((cat) => [String(cat.category_id), prettyGroup(String(cat.category_name ?? ''))]))
    const out = new Map<string, string>()
    for (const item of Array.isArray(raw) ? raw : []) {
      const name = String(item.name ?? '').trim()
      const group = names.get(String(item.category_id ?? ''))
      if (name && group) out.set(normText(name), group)
    }
    return out
  }

  /** O mesmo para séries (get_series). */
  async seriesNameCategoryMap(): Promise<Map<string, string>> {
    const [cats, raw] = await Promise.all([
      this.seriesCategories().catch(() => [] as RawCategory[]),
      this.request<RawSeries[]>({ action: 'get_series' }),
    ])
    const names = new Map((cats ?? []).map((cat) => [String(cat.category_id), prettyGroup(String(cat.category_name ?? ''))]))
    const out = new Map<string, string>()
    for (const item of Array.isArray(raw) ? raw : []) {
      const name = String(item.name ?? '').trim()
      const group = names.get(String(item.category_id ?? ''))
      if (name && group) out.set(normText(name), group)
    }
    return out
  }

  async seriesCategories(): Promise<RawCategory[]> {
    const data = await this.request<RawCategory[]>({ action: 'get_series_categories' })
    return Array.isArray(data) ? data : []
  }

  async liveStreams(categoryMap: Map<string, string> = new Map()): Promise<{ channels: Channel[]; catchupSupported: boolean }> {
    const raw = await this.request<RawLive[]>({ action: 'get_live_streams' })
    const list = Array.isArray(raw) ? raw : []
    let catchupSupported = false

    const channels: Channel[] = list.map((item) => {
      const streamId = Number(item.stream_id ?? 0)
      const archive = Number(item.tv_archive ?? 0) === 1
      if (archive) catchupSupported = true
      const group = prettyGroup(categoryMap.get(String(item.category_id ?? '')) ?? 'Sem categoria')
      return {
        id: stableId('ch', `${this.server}|${streamId}`),
        playlistId: '',
        name: String(item.name ?? `Canal ${streamId}`).trim(),
        streamUrl: this.liveUrl(streamId, 'm3u8'),
        logo: item.stream_icon || undefined,
        group,
        epgChannelId: item.epg_channel_id || undefined,
        tvgId: item.epg_channel_id || undefined,
        num: Number(item.num ?? 0) || undefined,
        xtreamId: streamId,
        catchup: archive
          ? { mode: 'default', days: Number(item.tv_archive_duration ?? 0) || undefined }
          : null,
      }
    })
    return { channels, catchupSupported }
  }

  async vodStreams(categoryMap: Map<string, string> = new Map()): Promise<Movie[]> {
    const raw = await this.request<RawVod[]>({ action: 'get_vod_streams' })
    const list = Array.isArray(raw) ? raw : []
    return list.map((item) => {
      const streamId = Number(item.stream_id ?? 0)
      const ext = item.container_extension || 'mp4'
      return {
        id: stableId('mv', `${this.server}|${streamId}`),
        playlistId: '',
        name: String(item.name ?? `Filme ${streamId}`).trim(),
        streamUrl: `${this.server}/movie/${encodeURIComponent(this.username)}/${encodeURIComponent(this.password)}/${streamId}.${ext}`,
        poster: item.stream_icon || undefined,
        group: prettyGroup(categoryMap.get(String(item.category_id ?? '')) ?? 'Sem categoria'),
        rating: Number(item.rating_5based ?? item.rating ?? 0) || undefined,
        year: parseYear(item.year ?? item.name),
        xtreamId: streamId,
        ext,
      }
    })
  }

  async seriesList(categoryMap: Map<string, string> = new Map()): Promise<Series[]> {
    const raw = await this.request<RawSeries[]>({ action: 'get_series' })
    const list = Array.isArray(raw) ? raw : []
    return list.map((item) => {
      const seriesId = Number(item.series_id ?? 0)
      return {
        id: stableId('sr', `${this.server}|${seriesId}`),
        playlistId: '',
        name: String(item.name ?? `Série ${seriesId}`).trim(),
        poster: item.cover || undefined,
        group: prettyGroup(categoryMap.get(String(item.category_id ?? '')) ?? 'Sem categoria'),
        plot: item.plot || undefined,
        rating: Number(item.rating ?? 0) || undefined,
        year: parseYear(item.releaseDate ?? item.name),
        xtreamId: seriesId,
      }
    })
  }

  /** Detalhes e episódios de uma série (sob demanda). */
  async seriesInfo(seriesId: number): Promise<SeriesDetails> {
    const data = await this.request<{
      episodes?: Record<string, RawEpisode[]> | RawEpisode[]
      info?: { plot?: string; cover?: string; name?: string }
      seasons?: unknown[]
    }>({ action: 'get_series_info', series_id: seriesId })

    const episodes: Episode[] = []
    const container = data?.episodes
    if (container && !Array.isArray(container)) {
      for (const [seasonKey, list] of Object.entries(container)) {
        if (!Array.isArray(list)) continue
        for (const ep of list) {
          episodes.push(this.toEpisode(seriesId, Number(seasonKey) || Number(ep.season) || 1, ep))
        }
      }
    } else if (Array.isArray(container)) {
      for (const ep of container) {
        episodes.push(this.toEpisode(seriesId, Number(ep.season) || 1, ep))
      }
    }

    episodes.sort((a, b) => a.season - b.season || a.episode - b.episode)
    const seasonsCount = new Set(episodes.map((e) => e.season)).size || Number(data?.seasons?.length ?? 0)
    return { episodes, plot: data?.info?.plot, poster: data?.info?.cover, seasonsCount }
  }

  /** Detalhes de um filme (sinopse, duração) — opcional, nem todo servidor retorna. */
  async vodInfo(streamId: number): Promise<VodDetails> {
    try {
      const data = await this.request<{
        info?: { plot?: string; description?: string; duration_secs?: number; duration?: string; movie_image?: string; releasedate?: string; year?: string; genre?: string; rating?: number }
        movie_data?: { name?: string; stream_id?: number }
      }>({ action: 'get_vod_info', vod_id: streamId })
      const info = data?.info
      if (!info) return {}
      const durationSecs =
        Number(info.duration_secs ?? 0) || this.parseDuration(info.duration) || undefined
      return {
        plot: info.plot || info.description,
        durationSecs,
        poster: info.movie_image,
        year: parseYear(info.releasedate ?? info.year),
        rating: info.rating,
        genre: info.genre,
      }
    } catch {
      // Detalhes são um extra: se o servidor não suportar, seguimos sem eles.
      return {}
    }
  }

  /** EPG curto de um canal (usado quando não há XMLTV configurado). */
  async shortEpg(streamId: number, limit = 8) {
    const data = await this.request<{ epg_listings?: Array<{ title?: string; description?: string; start?: string; end?: string; start_timestamp?: string; stop_timestamp?: string }> }>(
      { action: 'get_short_epg', stream_id: streamId, limit },
    )
    return Array.isArray(data?.epg_listings) ? data.epg_listings : []
  }

  /** URL do XMLTV completo do servidor. */
  xmltvUrl(): string {
    return `${this.server}/xmltv.php?username=${encodeURIComponent(this.username)}&password=${encodeURIComponent(this.password)}`
  }

  liveUrl(streamId: number, ext: 'm3u8' | 'ts' = 'm3u8'): string {
    return `${this.server}/live/${encodeURIComponent(this.username)}/${encodeURIComponent(this.password)}/${streamId}.${ext}`
  }

  /**
   * Catch-up (timeshift) do Xtream. Só funciona quando o servidor habilitou
   * tv_archive para o canal — por isso a interface informa a dependência.
   */
  catchupUrl(streamId: number, start: Date, durationMinutes = 60): string {
    const pad = (n: number) => String(n).padStart(2, '0')
    const startStr = `${start.getUTCFullYear()}-${pad(start.getUTCMonth() + 1)}-${pad(start.getUTCDate())}:${pad(
      start.getUTCHours(),
    )}-${pad(start.getUTCMinutes())}`
    return (
      `${this.server}/streaming/timeshift.php?username=${encodeURIComponent(this.username)}` +
      `&password=${encodeURIComponent(this.password)}&stream=${streamId}&start=${startStr}&duration=${durationMinutes}`
    )
  }

  private toEpisode(seriesId: number, season: number, ep: RawEpisode): Episode {
    const epId = String(ep.id ?? '')
    const ext = ep.container_extension || 'mp4'
    return {
      id: stableId('ep', `${this.server}|${epId}`),
      seriesId: stableId('sr', `${this.server}|${seriesId}`),
      playlistId: '',
      season: Number(ep.season) || season,
      episode: Number(ep.episode_num) || 0,
      title: String(ep.title ?? `Episódio ${ep.episode_num ?? ''}`).trim(),
      streamUrl: `${this.server}/series/${encodeURIComponent(this.username)}/${encodeURIComponent(this.password)}/${epId}.${ext}`,
      plot: ep.info?.plot || undefined,
      poster: ep.info?.movie_image || undefined,
      durationSecs: Number(ep.info?.duration_secs ?? 0) || this.parseDuration(ep.info?.duration) || undefined,
      ext,
    }
  }

  /** "01:32:10" ou "95" -> segundos. */
  private parseDuration(value?: string | number): number | undefined {
    if (value === undefined || value === null || value === '') return undefined
    if (typeof value === 'number') return value > 0 ? value : undefined
    const parts = value.split(':').map((p) => Number(p))
    if (parts.some((p) => Number.isNaN(p))) return undefined
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
    if (parts.length === 2) return parts[0] * 60 + parts[1]
    const num = Number(value)
    return Number.isFinite(num) && num > 0 ? num : undefined
  }
}

/** Conveniência: cria o cliente a partir de uma playlist Xtream salva. */
export function clientFromPlaylist(
  playlist: Pick<Playlist, 'server' | 'username' | 'password'>,
  options: XtreamOptions,
): XtreamClient {
  return new XtreamClient(playlist.server ?? '', playlist.username ?? '', playlist.password ?? '', options)
}

export type { FetchErrorType }
