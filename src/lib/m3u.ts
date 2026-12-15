/**
 * Parser M3U / M3U8 (formato de playlists IPTV).
 *
 * Suporta:
 *  - Cabeçalho `#EXTM3U` com `url-tvg` / `x-tvg-url` (EPG)
 *  - `#EXTINF` com tvg-id, tvg-name, tvg-logo, group-title, tvg-chno,
 *    catchup, catchup-source, catchup-days, timeshift
 *  - `#EXTGRP:`, `#EXTVLCOPT`, `#KODIPROP` (ignorados com aviso)
 *  - URLs .m3u8 (HLS) e .ts (MPEG-TS)
 *
 * Classificação automática:
 *  - Xtream e a maioria dos provedores separam por caminho (/movie/, /series/)
 *    ou por extensão. Quando isso não existe, o canal entra em TV ao vivo.
 *  - Nada é inventado: se um item não puder ser classificado, fica como canal.
 */
import type { Channel, Episode, Movie, Series } from '../types'
import { channelKeyFromName, normText, parseYear, prettyGroup } from './format'

export interface M3UParsed {
  channels: Channel[]
  movies: Movie[]
  series: Series[]
  episodes: Episode[]
  epgUrls: string[]
  warnings: string[]
  totalLines: number
  totalEntries: number
}

interface ExtInf {
  duration: number
  name: string
  attrs: Record<string, string>
  group?: string
}

const VIDEO_EXT = /\.(mp4|mkv|avi|mov|wmv|flv|webm|m4v|mpg|mpeg|3gp)(\?|$)/i
const SERIES_EP_PATTERN =
  /(?:\bS(\d{1,2})\s*[E. ]\s*(\d{1,3})\b)|(?:\b(\d{1,2})x(\d{1,3})\b)|(?:\bT(?:emporada)?\s*(\d{1,2})\s*[-–]?\s*(?:Ep?|Epi|Epis[oó]dio)?\s*(\d{1,3})\b)/i

/** Hash FNV-1a: gera ids estáveis entre atualizações da mesma playlist. */
export function stableHash(value: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(36)
}

export function stableId(prefix: string, key: string): string {
  return `${prefix}_${stableHash(key)}`
}

/** Lê atributos `chave="valor"` ou `chave=valor` de uma linha EXTINF. */
function parseAttributes(input: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  const regex = /([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s,]+))/g
  let match: RegExpExecArray | null
  while ((match = regex.exec(input))) {
    const key = match[1].toLowerCase()
    const value = match[2] ?? match[3] ?? match[4] ?? ''
    attrs[key] = value.trim()
  }
  return attrs
}

/**
 * Separa o nome do programa dos atributos: o nome é o que vem depois da
 * última vírgula fora de aspas.
 */
function splitExtInf(line: string): { attrsPart: string; name: string } {
  let inQuotes = false
  let lastComma = -1
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i]
    if (char === '"') inQuotes = !inQuotes
    else if (char === ',' && !inQuotes) lastComma = i
  }
  if (lastComma === -1) return { attrsPart: line, name: '' }
  return { attrsPart: line.slice(0, lastComma), name: line.slice(lastComma + 1).trim() }
}

function parseExtInf(line: string): ExtInf {
  // Remove "#EXTINF:" e lê a duração (-1 para ao vivo).
  const body = line.replace(/^#EXTINF:/i, '')
  const commaSplit = splitExtInf(body)
  const durationMatch = commaSplit.attrsPart.match(/^\s*(-?\d+(?:\.\d+)?)/)
  const duration = durationMatch ? Number(durationMatch[1]) : -1
  const attrs = parseAttributes(commaSplit.attrsPart)
  return {
    duration,
    name: commaSplit.name || attrs['tvg-name'] || '',
    attrs,
    group: attrs['group-title'],
  }
}

/** Categorias que indicam filme ou série, quando o caminho da URL não ajuda. */
const MOVIE_GROUPS = /(filme|filmes|movies?|film|vod|cines?|cinema|lancamentos|lançamentos)/i
const SERIES_GROUPS = /(serie|série|series|novela|telenovela|temporada)/i

function looksLikeMovie(url: string, group: string, name: string): boolean {
  if (/\/movie\//i.test(url)) return true
  if (VIDEO_EXT.test(url) && !/\/series\//i.test(url) && !SERIES_EP_PATTERN.test(name)) {
    if (MOVIE_GROUPS.test(group) || VIDEO_EXT.test(url)) return true
  }
  return MOVIE_GROUPS.test(group) && !SERIES_GROUPS.test(group)
}

function looksLikeSeries(url: string, group: string, name: string): boolean {
  if (/\/series\//i.test(url)) return true
  if (SERIES_EP_PATTERN.test(name) && !/\/movie\//i.test(url)) return true
  return SERIES_GROUPS.test(group) && !MOVIE_GROUPS.test(group)
}

/** Extrai temporada/episódio do nome, quando existir. */
export function parseSeasonEpisode(name: string): { season: number; episode: number } | null {
  const match = name.match(SERIES_EP_PATTERN)
  if (!match) return null
  const season = Number(match[1] ?? match[3] ?? match[5] ?? 1)
  const episode = Number(match[2] ?? match[4] ?? match[6] ?? 1)
  if (!Number.isFinite(season) || !Number.isFinite(episode)) return null
  return { season: season || 1, episode: episode || 1 }
}

/** Remove temporada/episódio do nome para agrupar a série. */
export function cleanSeriesName(name: string): string {
  return name
    .replace(/\s*[-–|:]*\s*(?:\bS\d{1,2}\s*[E. ]\s*\d{1,3}\b|\b\d{1,2}x\d{1,3}\b|\bT(?:emporada)?\s*\d{1,2}\s*[-–]?\s*(?:Ep?|Epi|Epis[oó]dio)?\s*\d{1,3}\b).*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[-–|:]\s*$/, '')
    .trim()
}

/**
 * Converte o atributo `catchup` do M3U em informação utilizável.
 * `catchup-source` costuma conter {utc}/{lutc} e é expandido no player.
 */
function parseCatchup(attrs: Record<string, string>): Channel['catchup'] {
  const modeRaw = (attrs['catchup'] || '').toLowerCase()
  if (!['default', 'append', 'shift', 'timeshift', 'vod'].includes(modeRaw)) return null
  return {
    mode: modeRaw === 'shift' || modeRaw === 'timeshift' ? 'shift' : modeRaw === 'append' ? 'append' : 'default',
    source: attrs['catchup-source'],
    days: Number(attrs['catchup-days'] || attrs['catchup-correction'] || 0) || undefined,
  }
}

export function parseM3U(raw: string, playlistId: string): M3UParsed {
  const warnings = new Set<string>()
  const text = raw.replace(/^\uFEFF/, '')
  const lines = text.split(/\r?\n/)
  const epgUrls: string[] = []

  const channels: Channel[] = []
  const movies: Movie[] = []
  const seriesMap = new Map<string, Series>()
  const episodes: Episode[] = []

  let pending: ExtInf | null = null
  let pendingGroup: string | undefined
  let entryCount = 0
  let hasHeader = false

  // Um canal é identificado por nome + URL: provedores repetem a mesma URL em
  // entradas diferentes (variações de nome), e elas não devem ser descartadas.
  const seenChannelUrls = new Set<string>()
  const seenMovieUrls = new Set<string>()

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue

    if (/^#EXTM3U/i.test(line)) {
      hasHeader = true
      const attrs = parseAttributes(line)
      const tvg = attrs['url-tvg'] || attrs['x-tvg-url'] || attrs['url_xmltv'] || ''
      if (tvg) {
        tvg
          .split(',')
          .map((u) => u.trim())
          .filter(Boolean)
          .forEach((u) => epgUrls.push(u))
      }
      continue
    }

    if (/^#EXTINF/i.test(line)) {
      pending = parseExtInf(line)
      continue
    }

    if (/^#EXTGRP:/i.test(line)) {
      pendingGroup = line.slice(8).trim()
      continue
    }

    if (/^#EXTVLCOPT:/i.test(line) || /^#KODIPROP:/i.test(line) || /^#EXT-X-/i.test(line)) {
      // Cabeçalhos customizados (User-Agent/Referer) não podem ser definidos em
      // um <video> no navegador. Avisamos uma única vez em vez de fingir suporte.
      if (/^#EXTVLCOPT:http-(user-agent|referrer)/i.test(line)) {
        warnings.add(
          'Alguns itens pedem User-Agent/Referer personalizado. O navegador não permite alterar esses cabeçalhos no vídeo; se um canal não abrir, pode ser por isso.',
        )
      }
      continue
    }

    if (line.startsWith('#')) continue

    // Linha de URL
    if (!pending) {
      if (/^https?:\/\//i.test(line) && !hasHeader) {
        warnings.add('A lista não tem cabeçalho #EXTM3U — foi lida mesmo assim.')
      }
      continue
    }

    entryCount += 1
    const entry = pending
    // Consome a entrada: a próxima URL só será associada a um novo #EXTINF.
    pending = null
    const entryGroup = pendingGroup
    pendingGroup = undefined

    const url = line
    const name = (entry.name || entry.attrs['tvg-name'] || 'Sem nome').trim()
    const group = prettyGroup(entry.group || entryGroup || entry.attrs['group-title'])
    const logo = entry.attrs['tvg-logo'] || entry.attrs['logo'] || undefined
    const tvgId = entry.attrs['tvg-id'] || undefined
    const catchup = parseCatchup(entry.attrs)

    if (catchup && catchup.source) {
      warnings.add('Esta lista traz catch-up. A reprodução de programas anteriores depende do servidor aceitar o pedido.')
    }

    const isSeries = looksLikeSeries(url, group, name)
    const isMovie = !isSeries && looksLikeMovie(url, group, name)

    if (isSeries) {
      const cleanName = cleanSeriesName(name) || name
      const seriesKey = `${playlistId}|${channelKeyFromName(cleanName)}`
      const seriesId = stableId('sr', seriesKey)
      const se = parseSeasonEpisode(name)
      let series = seriesMap.get(seriesId)
      if (!series) {
        series = {
          id: seriesId,
          playlistId,
          name: cleanName,
          poster: logo,
          group,
          plot: undefined,
          year: parseYear(name),
        }
        seriesMap.set(seriesId, series)
      }
      if (!series.poster && logo) series.poster = logo
      const season = se?.season ?? 1
      const episodeNum = se?.episode ?? episodes.filter((e) => e.seriesId === seriesId).length + 1
      // Título do episódio: sem o nome da série e sem "S01E02" (a interface
      // mostra temporada/episódio separadamente).
      let episodeTitle = name.replace(SERIES_EP_PATTERN, '').replace(/[-–|:]\s*$/, '').trim()
      if (normText(episodeTitle) === normText(cleanName)) episodeTitle = ''
      const episodeKey = `${seriesId}|${season}|${episodeNum}|${url}`
      episodes.push({
        id: stableId('ep', episodeKey),
        seriesId,
        playlistId,
        season,
        episode: episodeNum,
        title: episodeTitle,
        streamUrl: url,
        plot: undefined,
        poster: logo,
      })
      continue
    }

    if (isMovie) {
      const movieKey = `${name}|${url}`
      if (seenMovieUrls.has(movieKey)) continue
      seenMovieUrls.add(movieKey)
      movies.push({
        id: stableId('mv', `${playlistId}|${movieKey}`),
        playlistId,
        name,
        streamUrl: url,
        poster: logo,
        group,
        year: parseYear(name),
        ext: url.match(VIDEO_EXT)?.[1]?.toLowerCase(),
      })
      continue
    }

    const channelKey = `${name}|${url}`
    if (seenChannelUrls.has(channelKey)) continue
    seenChannelUrls.add(channelKey)
    channels.push({
      id: stableId('ch', `${playlistId}|${channelKey}`),
      playlistId,
      name,
      streamUrl: url,
      logo,
      group,
      tvgId,
      tvgName: entry.attrs['tvg-name'] || undefined,
      epgChannelId: tvgId,
      num: Number(entry.attrs['tvg-chno'] || entry.attrs['channel-number'] || 0) || undefined,
      catchup,
    })
  }

  // Totais por série (contagem de episódios e temporadas).
  const series = Array.from(seriesMap.values())
  for (const s of series) {
    const eps = episodes.filter((e) => e.seriesId === s.id)
    s.episodeCount = eps.length
    s.seasonsCount = new Set(eps.map((e) => e.season)).size
    s.detailsLoaded = true
  }

  if (!hasHeader && entryCount === 0) {
    warnings.add('Nenhum item reconhecido. Confira se o conteúdo é uma lista M3U com linhas #EXTINF.')
  }
  if (channels.length + movies.length + episodes.length === 0) {
    warnings.add('A lista foi lida, mas não contém itens reproduzíveis.')
  }

  return {
    channels,
    movies,
    series,
    episodes,
    epgUrls: Array.from(new Set(epgUrls)),
    warnings: Array.from(warnings),
    totalLines: lines.length,
    totalEntries: entryCount,
  }
}

/** Resume o conteúdo lido para exibir na tela de playlists. */
export function describeM3U(parsed: M3UParsed): string {
  const parts: string[] = []
  if (parsed.channels.length) parts.push(`${parsed.channels.length} canais`)
  if (parsed.movies.length) parts.push(`${parsed.movies.length} filmes`)
  if (parsed.episodes.length) parts.push(`${parsed.episodes.length} episódios`)
  return parts.join(' · ') || 'sem itens'
}

export { normText }
