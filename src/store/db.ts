/**
 * Banco local (IndexedDB via Dexie).
 *
 * Todo o conteúdo do aplicativo — playlists, canais, filmes, séries, EPG,
 * favoritos, histórico e configurações — fica apenas neste navegador, na
 * máquina do usuário. Nada é enviado para servidores nossos.
 */
import Dexie, { type Table } from 'dexie'
import type {
  Channel,
  Episode,
  EpgProgram,
  Favorite,
  HistoryEntry,
  Movie,
  Playlist,
  Series,
  Settings,
} from '../types'

export class IptvDatabase extends Dexie {
  playlists!: Table<Playlist, string>
  channels!: Table<Channel, string>
  movies!: Table<Movie, string>
  series!: Table<Series, string>
  episodes!: Table<Episode, string>
  favorites!: Table<Favorite, string>
  history!: Table<HistoryEntry, string>
  epg!: Table<EpgProgram, string>
  settings!: Table<Settings, string>

  constructor() {
    super('vibe-iptv')
    this.version(1).stores({
      playlists: 'id, name, updatedAt, type',
      channels: 'id, playlistId, group, name, tvgId, [playlistId+group]',
      movies: 'id, playlistId, group, name, [playlistId+group]',
      series: 'id, playlistId, group, name, [playlistId+group]',
      episodes: 'id, seriesId, playlistId, [seriesId+season+episode]',
      favorites: 'key, kind, playlistId, addedAt',
      history: 'key, kind, updatedAt',
      epg: 'id, playlistId, channelKey, start, [playlistId+channelKey], [playlistId+start]',
      settings: 'id',
    })
    // v2: índice em createdAt para ordenar as playlists na interface.
    this.version(2).stores({
      playlists: 'id, name, createdAt, updatedAt, type',
    })
    // v3: histórico indexado por playlist, para excluir uma lista por completo.
    this.version(3).stores({
      history: 'key, kind, updatedAt, playlistId',
    })
  }
}

export const db = new IptvDatabase()

export const DEFAULT_SETTINGS: Settings = {
  id: 'app',
  language: 'pt-BR',
  theme: 'graphite',
  volume: 0.9,
  muted: false,
  rememberPosition: true,
  autoplayNext: true,
  preferNativeHls: false,
  hideAdult: false,
  parentalEnabled: false,
  proxyEnabled: false,
  proxyUrl: 'http://127.0.0.1:8787',
  proxyStreams: true,
  epgRefreshHours: 0,
  reduceMotion: false,
  showKeyHints: true,
}

export async function loadSettings(): Promise<Settings> {
  const saved = await db.settings.get('app')
  return { ...DEFAULT_SETTINGS, ...(saved ?? {}) }
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = await loadSettings()
  const next: Settings = { ...current, ...patch, id: 'app' }
  await db.settings.put(next)
  return next
}

/** Remove todos os dados locais do aplicativo (playlists, histórico, EPG...). */
export async function wipeAllData(): Promise<void> {
  await db.transaction(
    'rw',
    [db.playlists, db.channels, db.movies, db.series, db.episodes, db.favorites, db.history, db.epg, db.settings],
    async () => {
      await Promise.all([
        db.playlists.clear(),
        db.channels.clear(),
        db.movies.clear(),
        db.series.clear(),
        db.episodes.clear(),
        db.favorites.clear(),
        db.history.clear(),
        db.epg.clear(),
        db.settings.clear(),
      ])
    },
  )
}

/** Limpa apenas o histórico de reprodução. */
export async function clearHistory(): Promise<void> {
  await db.history.clear()
}
