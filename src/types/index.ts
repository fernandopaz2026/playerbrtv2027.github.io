/**
 * Tipos centrais do aplicativo.
 *
 * Nada aqui contém canais/playlists embutidos: todo o conteúdo vem das listas
 * que o próprio usuário adiciona.
 */

export type PlaylistType = 'm3u' | 'xtream'

export type PlaylistStatus = 'pending' | 'ready' | 'error' | 'loading'

export interface PlaylistCounts {
  channels: number
  movies: number
  series: number
}

export interface Playlist {
  id: string
  name: string
  type: PlaylistType
  createdAt: number
  updatedAt: number
  lastSyncAt?: number
  status: PlaylistStatus
  /** Mensagem de erro amigável quando status = 'error'. */
  error?: string
  counts: PlaylistCounts

  /** M3U: URL remota (opcional quando o conteúdo foi colado/importado). */
  url?: string
  /** M3U: conteúdo bruto salvo localmente (import de arquivo ou colado). */
  content?: string
  /** URL do EPG (XMLTV). Pode vir do cabeçalho #EXTM3U url-tvg. */
  epgUrl?: string
  /** Última URL de EPG usada com sucesso. */
  epgLastSyncAt?: number
  epgProgramCount?: number

  /** Xtream Codes. */
  server?: string
  username?: string
  password?: string
  /** true quando o servidor informa tv_archive / catch-up. */
  catchupSupported?: boolean
  /** Expiração da conta informada pelo servidor (epoch s), apenas exibição. */
  expiresAt?: number
}

export interface CatchupInfo {
  /** `default` = troca a data; `append` = acrescenta parâmetros; `shift` = timeshift. */
  mode: 'default' | 'append' | 'shift'
  /** URL base com marcadores (quando o M3U fornece). */
  source?: string
  days?: number
}

export interface Channel {
  id: string
  playlistId: string
  name: string
  streamUrl: string
  logo?: string
  group: string
  tvgId?: string
  tvgName?: string
  /** Identificador usado no EPG (tvg-id ou epg_channel_id). */
  epgChannelId?: string
  num?: number
  catchup?: CatchupInfo | null
  /** Xtream stream_id, quando aplicável. */
  xtreamId?: number
}

export interface Movie {
  id: string
  playlistId: string
  name: string
  streamUrl: string
  poster?: string
  group: string
  rating?: number
  year?: number
  plot?: string
  durationSecs?: number
  xtreamId?: number
  ext?: string
}

export interface Series {
  id: string
  playlistId: string
  name: string
  poster?: string
  group: string
  plot?: string
  rating?: number
  year?: number
  xtreamId?: number
  /** Preenchidos quando o provedor informa. */
  seasonsCount?: number
  episodeCount?: number
  /** Episódios só são carregados sob demanda (Xtream get_series_info). */
  detailsLoaded?: boolean
  detailsError?: string
}

export interface Episode {
  id: string
  seriesId: string
  playlistId: string
  season: number
  episode: number
  title: string
  streamUrl: string
  plot?: string
  poster?: string
  durationSecs?: number
  ext?: string
}

export type FavoriteKind = 'channel' | 'movie' | 'series'

export interface Favorite {
  /** `${kind}:${refId}` */
  key: string
  kind: FavoriteKind
  refId: string
  playlistId: string
  name: string
  artwork?: string
  subtitle?: string
  addedAt: number
}

export type HistoryKind = 'channel' | 'movie' | 'series' | 'episode'

export interface HistoryEntry {
  /** `${kind}:${refId}` */
  key: string
  kind: HistoryKind
  refId: string
  playlistId: string
  title: string
  subtitle?: string
  artwork?: string
  /** URL usada na reprodução, para retomar sem depender de nova consulta. */
  streamUrl?: string
  /** Segundos assistidos (0 para TV ao vivo). */
  position: number
  /** Duração em segundos (0 quando desconhecida / ao vivo). */
  duration: number
  updatedAt: number
  seriesId?: string
  season?: number
  episode?: number
}

/**
 * Item reproduzível entregue ao player. É um retrato do conteúdo no momento
 * do play, para que a retomada continue funcionando mesmo após atualizar a lista.
 */
export interface MediaItem {
  kind: 'channel' | 'movie' | 'episode'
  id: string
  playlistId: string
  title: string
  subtitle?: string
  artwork?: string
  logo?: string
  streamUrl: string
  isLive: boolean
  duration?: number
  position?: number
  catchup?: { url: string; start: number; stop: number } | null
  /** true quando o item aberto é um programa gravado (catch-up). */
  isCatchup?: boolean
  seriesId?: string
  season?: number
  episode?: number
  epgChannelId?: string
}

export interface EpgProgram {
  /** `${playlistId}|${channelKey}|${start}` */
  id: string
  playlistId: string
  channelKey: string
  title: string
  desc?: string
  start: number
  stop: number
  category?: string
  icon?: string
}

export type Language = 'pt-BR' | 'en' | 'es'
export type ThemeName = 'graphite' | 'deepblue' | 'emerald'

export interface Settings {
  id: 'app'
  language: Language
  theme: ThemeName
  volume: number
  muted: boolean
  /** Retomar automaticamente de onde parou. */
  rememberPosition: boolean
  /** Tocar o próximo episódio automaticamente. */
  autoplayNext: boolean
  /** Usar HLS nativo quando disponível (Safari/iOS) em vez do HLS.js. */
  preferNativeHls: boolean
  /** Esconder categorias adultas (filtro por palavras-chave). */
  hideAdult: boolean
  parentalEnabled: boolean
  /** SHA-256 do PIN; o PIN em si nunca é gravado. */
  parentalPinHash?: string
  /** Proxy local opcional (somente se o usuário iniciar server/proxy.mjs). */
  proxyEnabled: boolean
  proxyUrl: string
  /** Com o proxy ligado, também reproduz canais/filmes por ele (evita CORS e conteúdo misto no próprio stream). */
  proxyStreams: boolean
  /** Horas entre atualizações automáticas de EPG (0 = manual). */
  epgRefreshHours: number
  defaultPlaylistId?: string
  /** Reduzir animações. */
  reduceMotion: boolean
  /** Mostrar dicas de teclado. */
  showKeyHints: boolean
}

export type ToastKind = 'info' | 'success' | 'error' | 'warning'

export interface Toast {
  id: string
  kind: ToastKind
  message: string
  /** Detalhe técnico opcional, exibido em segundo plano. */
  detail?: string
}

export interface SyncResult {
  channels: number
  movies: number
  series: number
  epgUrl?: string
  warnings: string[]
}
