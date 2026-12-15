/**
 * Montagem de URLs de reprodução, incluindo catch-up.
 *
 * Regra honesta: catch-up só existe quando o provedor suporta. Se não houver
 * atributo catchup no M3U nem tv_archive no Xtream, `buildCatchupUrl` retorna
 * null e a interface informa que o recurso não está disponível.
 */
import type { Channel, Episode, HistoryEntry, MediaItem, Movie, Playlist } from '../types'
import { prettyGroup } from './format'

export interface CatchupRequest {
  playlist: Playlist
  channel: Channel
  start: Date
  durationMinutes?: number
}

const pad = (n: number) => String(n).padStart(2, '0')

function formatUtc(date: Date): string {
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(
    date.getUTCHours(),
  )}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`
}

function formatIsoDate(date: Date): string {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

/** Expande marcadores comuns de `catchup-source`. */
function expandSource(source: string, start: Date, end: Date, durationMinutes: number): string {
  const values: Record<string, string> = {
    '{utc}': String(Math.floor(start.getTime() / 1000)),
    '{lutc}': String(Math.floor(Date.now() / 1000)),
    '{start}': formatUtc(start),
    '{end}': formatUtc(end),
    '{duration}': String(durationMinutes),
    '{offset}': '0',
    '{date}': formatIsoDate(start),
    '{date_utc}': formatIsoDate(start),
    '{Y}': String(start.getUTCFullYear()),
    '{m}': pad(start.getUTCMonth() + 1),
    '{d}': pad(start.getUTCDate()),
    '{H}': pad(start.getUTCHours()),
    '{M}': pad(start.getUTCMinutes()),
  }
  let url = source
  for (const [marker, value] of Object.entries(values)) {
    url = url.split(marker).join(value)
  }
  return url
}

/**
 * Gera a URL do programa gravado (catch-up) ou null quando indisponível.
 */
export function buildCatchupUrl({ playlist, channel, start, durationMinutes = 60 }: CatchupRequest): string | null {
  const end = new Date(start.getTime() + durationMinutes * 60_000)

  // M3U com catchup-source explícito (o mais confiável).
  if (channel.catchup?.source) {
    return expandSource(channel.catchup.source, start, end, durationMinutes)
  }

  // Xtream: tv_archive + endpoint de timeshift do próprio servidor.
  if (playlist.type === 'xtream' && channel.xtreamId && channel.catchup && playlist.server) {
    const server = playlist.server.replace(/\/+$/, '')
    const user = encodeURIComponent(playlist.username ?? '')
    const pass = encodeURIComponent(playlist.password ?? '')
    const startStr = `${formatIsoDate(start)}:${pad(start.getUTCHours())}-${pad(start.getUTCMinutes())}`
    return `${server}/streaming/timeshift.php?username=${user}&password=${pass}&stream=${channel.xtreamId}&start=${startStr}&duration=${durationMinutes}`
  }

  // M3U com catchup "default" (troca a data do próprio stream).
  if (channel.catchup && channel.catchup.mode === 'default') {
    const url = channel.streamUrl.replace(/\/(\d{8})[_:-]?(\d{6})\//, `/${formatUtc(start)}/`)
    if (url !== channel.streamUrl) return url
  }

  return null
}

/** O provedor declara catch-up para este canal? */
export function channelHasCatchup(playlist: Playlist, channel: Channel): boolean {
  if (channel.catchup) return true
  return playlist.type === 'xtream' && Boolean(channel.xtreamId) && Boolean(playlist.catchupSupported)
}

export function channelToMedia(channel: Channel, _playlist: Playlist, epgTitle?: string): MediaItem {
  return {
    kind: 'channel',
    id: channel.id,
    playlistId: channel.playlistId,
    title: channel.name,
    subtitle: epgTitle || prettyGroup(channel.group),
    artwork: channel.logo,
    logo: channel.logo,
    streamUrl: channel.streamUrl,
    isLive: true,
    epgChannelId: channel.epgChannelId,
  }
}

export function movieToMedia(movie: Movie, _playlist: Playlist): MediaItem {
  return {
    kind: 'movie',
    id: movie.id,
    playlistId: movie.playlistId,
    title: movie.name,
    subtitle: [movie.year, prettyGroup(movie.group)].filter(Boolean).join(' · '),
    artwork: movie.poster,
    streamUrl: movie.streamUrl,
    isLive: false,
    duration: movie.durationSecs,
  }
}

export function episodeToMedia(
  episode: Episode,
  seriesName: string,
  seriesId: string,
  _playlist: Playlist,
  artwork?: string,
): MediaItem {
  return {
    kind: 'episode',
    id: episode.id,
    playlistId: episode.playlistId,
    title: seriesName,
    subtitle: `T${episode.season} · E${episode.episode}${episode.title ? ` — ${episode.title}` : ''}`,
    artwork: episode.poster || artwork,
    streamUrl: episode.streamUrl,
    isLive: false,
    duration: episode.durationSecs,
    seriesId,
    season: episode.season,
    episode: episode.episode,
  }
}

/** Mensagens claras para falhas de mídia do elemento <video>/HLS.js. */
export function describeMediaError(error: { type?: string; details?: string; fatal?: boolean } | null): {
  title: string
  message: string
} {
  const details = error?.details ?? ''
  if (details.includes('manifestLoadError') || details.includes('manifestParsingError')) {
    return {
      title: 'Não foi possível carregar o stream',
      message:
        'O endereço do canal não respondeu como uma lista HLS válida. Pode ser CORS, servidor fora do ar, lista expirada ou formato diferente de HLS (.ts puro, por exemplo).',
    }
  }
  if (details.includes('manifestIncompatibleCodecsError')) {
    return {
      title: 'Codec não suportado',
      message: 'O stream usa um codec que este navegador não reproduz (por exemplo AC-3 ou HEVC sem suporte).',
    }
  }
  if (details.includes('levelLoadError') || details.includes('fragLoadError') || details.includes('levelParsingError')) {
    return {
      title: 'Falha ao carregar partes do vídeo',
      message: 'O servidor interrompeu o envio dos segmentos. Tente novamente ou verifique sua conexão.',
    }
  }
  if (details.includes('bufferStalledError')) {
    return { title: 'Reprodução travada', message: 'O buffer esvaziou. Tentando continuar automaticamente…' }
  }
  if (details.includes('bufferAppendError')) {
    return {
      title: 'Falha ao processar o vídeo',
      message: 'O navegador não conseguiu processar este fluxo. Pode ser um formato incompatível com o Chrome/Edge.',
    }
  }
  return {
    title: 'Erro de reprodução',
    message: 'Não foi possível reproduzir este conteúdo. Verifique se o canal ainda está disponível no provedor.',
  }
}

/** Identifica se a URL parece HLS. */
export function isHlsUrl(url: string): boolean {
  return /\.m3u8(\?|$)/i.test(url) || /format=m3u8/i.test(url) || /\/hls\//i.test(url) || /timeshift\.php/i.test(url)
}

/** Converte um item do histórico em algo reproduzível (retomada). */
export function historyToMedia(entry: HistoryEntry): MediaItem {
  const kind: MediaItem['kind'] = entry.kind === 'channel' ? 'channel' : entry.kind === 'movie' ? 'movie' : 'episode'
  return {
    kind,
    id: entry.refId,
    playlistId: entry.playlistId,
    title: entry.title,
    subtitle: entry.subtitle,
    artwork: entry.artwork,
    streamUrl: entry.streamUrl ?? '',
    isLive: kind === 'channel',
    duration: entry.duration || undefined,
    position: entry.position,
    seriesId: entry.seriesId,
    season: entry.season,
    episode: entry.episode,
  }
}
