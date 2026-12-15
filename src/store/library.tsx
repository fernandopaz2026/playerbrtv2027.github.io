/**
 * Estado central do aplicativo.
 *
 * Responsabilidades:
 *  - carregar playlists/conteúdo do IndexedDB para a memória
 *  - sincronizar listas M3U e Xtream (com mensagens de erro claras)
 *  - carregar EPG, favoritos, histórico e configurações
 *
 * Nenhum dado sai do computador: todas as requisições vão para o servidor que
 * o próprio usuário informou.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  DEFAULT_SETTINGS,
  clearHistory as dbClearHistory,
  db,
  loadSettings,
  saveSettings,
  wipeAllData,
} from '../store/db'
import type {
  Channel,
  Episode,
  EpgProgram,
  Favorite,
  FavoriteKind,
  HistoryEntry,
  MediaItem,
  Movie,
  Playlist,
  Series,
  Settings,
  Toast,
  ToastKind,
} from '../types'
import { isAdultText, normText, uid } from '../lib/format'
import { FetchError, fetchBytes, fetchText } from '../lib/fetcher'
import { parseM3U } from '../lib/m3u'
import {
  XtreamClient,
  clientFromPlaylist,
  normalizeServer,
  xtreamCredentialsFromStreamUrl,
  xtreamCredentialsFromUrl,
  type XtreamOptions,
} from '../lib/xtream'
import { decodeXmltvBytes, mapProgrammes, parseXmltv } from '../lib/xmltv'
import { hashPin } from '../lib/pin'

export interface EpgNowEntry {
  current?: EpgProgram
  next?: EpgProgram
}

interface LibraryContextValue {
  ready: boolean
  settings: Settings
  playlists: Playlist[]
  channels: Channel[]
  movies: Movie[]
  series: Series[]
  favorites: Favorite[]
  history: HistoryEntry[]
  epgNow: Map<string, EpgNowEntry>
  syncing: string[]
  toasts: Toast[]
  /** Episódios em memória, por série (carregados sob demanda). */
  episodesBySeries: Record<string, Episode[]>

  addM3UPlaylist: (input: { name: string; url?: string; content?: string; epgUrl?: string }) => Promise<Playlist>
  addXtreamPlaylist: (input: {
    name: string
    server: string
    username: string
    password: string
  }) => Promise<Playlist>
  syncPlaylist: (id: string, options?: { silent?: boolean }) => Promise<void>
  syncAll: () => Promise<void>
  deletePlaylist: (id: string) => Promise<void>
  loadEpg: (playlistId: string, options?: { silent?: boolean }) => Promise<number>
  loadEpgWindow: (playlistIds: string[], from: number, to: number) => Promise<EpgProgram[]>
  ensureSeriesEpisodes: (series: Series) => Promise<Episode[]>

  isFavorite: (kind: FavoriteKind, refId: string) => boolean
  toggleFavorite: (input: {
    kind: FavoriteKind
    refId: string
    playlistId: string
    name: string
    artwork?: string
    subtitle?: string
  }) => Promise<void>
  removeFavorite: (key: string) => Promise<void>

  recordHistory: (entry: Omit<HistoryEntry, 'updatedAt'>) => Promise<void>
  savePosition: (item: MediaItem, position: number, duration: number) => Promise<void>
  removeHistory: (key: string) => Promise<void>
  clearHistoryAll: () => Promise<void>
  wipeData: () => Promise<void>

  updateSettings: (patch: Partial<Settings>) => Promise<void>
  setPin: (pin: string) => Promise<void>
  disablePin: () => Promise<void>
  /** Pede o PIN e resolve true/false. */
  askPin: () => Promise<boolean>
  parentalUnlocked: boolean

  pushToast: (kind: ToastKind, message: string, detail?: string) => void
  dismissToast: (id: string) => void
  /** Filtro de conteúdo adulto (CONFIG + PIN). */
  adultVisible: boolean
  playlistById: (id: string) => Playlist | undefined
}

const LibraryContext = createContext<LibraryContextValue | null>(null)

const EPG_WINDOW_DAYS = 3

/** Retorna o EPG usado por uma playlist (M3U: url-tvg; Xtream: xmltv.php). */
function epgUrlFor(playlist: Playlist, settings: Settings): string | null {
  if (playlist.epgUrl) return playlist.epgUrl
  if (playlist.type === 'xtream' && playlist.server && playlist.username) {
    const client = clientFromPlaylist(playlist, {
      proxyEnabled: settings.proxyEnabled,
      proxyUrl: settings.proxyUrl,
    })
    return client.xmltvUrl()
  }
  return null
}

export function LibraryProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false)
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [playlists, setPlaylists] = useState<Playlist[]>([])
  const [channels, setChannels] = useState<Channel[]>([])
  const [movies, setMovies] = useState<Movie[]>([])
  const [series, setSeries] = useState<Series[]>([])
  const [favorites, setFavorites] = useState<Favorite[]>([])
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [epgNow, setEpgNow] = useState<Map<string, EpgNowEntry>>(new Map())
  const [episodesBySeries, setEpisodesBySeries] = useState<Record<string, Episode[]>>({})
  const [syncing, setSyncing] = useState<string[]>([])
  const [toasts, setToasts] = useState<Toast[]>([])
  const [parentalUnlocked, setParentalUnlocked] = useState(false)
  const [pinResolver, setPinResolver] = useState<((ok: boolean) => void) | null>(null)

  const initRef = useRef(false)
  const settingsRef = useRef(settings)
  settingsRef.current = settings

  const pushToast = useCallback((kind: ToastKind, message: string, detail?: string) => {
    const toast: Toast = { id: uid('toast'), kind, message, detail }
    setToasts((prev) => [...prev.slice(-3), toast])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== toast.id))
    }, kind === 'error' ? 8000 : 4200)
  }, [])

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const playlistById = useCallback((id: string) => playlists.find((p) => p.id === id), [playlists])

  /** Recarrega tudo que é lido do banco na interface. */
  const reloadAll = useCallback(async () => {
    const [pls, chs, mvs, srs, favs, hist] = await Promise.all([
      db.playlists.orderBy('createdAt').toArray(),
      db.channels.toArray(),
      db.movies.toArray(),
      db.series.toArray(),
      db.favorites.orderBy('addedAt').reverse().toArray(),
      db.history.orderBy('updatedAt').reverse().toArray(),
    ])
    setPlaylists(pls)
    setChannels(chs)
    setMovies(mvs)
    setSeries(srs)
    setFavorites(favs)
    setHistory(hist)
    await rebuildEpgNow()
  }, [])

  /** Monta mapa "canal -> programa atual e próximo" a partir do banco. */
  async function rebuildEpgNow() {
    const now = Date.now()
    const from = now - 8 * 3600_000
    const to = now + 12 * 3600_000
    const programs = await db.epg.where('start').between(from, to, true, true).toArray()
    const map = new Map<string, EpgNowEntry>()
    for (const program of programs) {
      const key = `${program.playlistId}|${program.channelKey}`
      const entry = map.get(key) ?? {}
      if (program.start <= now && program.stop > now) {
        if (!entry.current || program.start > entry.current.start) entry.current = program
      } else if (program.start > now) {
        if (!entry.next || program.start < entry.next.start) entry.next = program
      }
      map.set(key, entry)
    }
    setEpgNow(map)
  }

  // Carga inicial
  useEffect(() => {
    if (initRef.current) return
    initRef.current = true
    void (async () => {
      try {
        const loaded = await loadSettings()
        setSettings(loaded)
        await reloadAll()
      } catch (error) {
        // Um banco local corrompido não deve travar a interface.
        console.error('Falha ao carregar dados locais', error)
        pushToast('error', 'Não foi possível ler os dados locais. Tente apagar os dados nas Configurações.')
      } finally {
        setReady(true)
      }
    })()
  }, [reloadAll])

  // Atualiza "agora/próximo" a cada minuto e EPG periódico se configurado.
  useEffect(() => {
    if (!ready) return
    const timer = window.setInterval(() => {
      void rebuildEpgNow()
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [ready, rebuildEpgNow])

  // Aplica tema/idioma/animações no documento.
  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme
    document.documentElement.lang = settings.language
    document.documentElement.classList.toggle('reduce-motion', settings.reduceMotion)
  }, [settings.theme, settings.language, settings.reduceMotion])

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    const next = await saveSettings(patch)
    setSettings(next)
  }, [])

  const addM3UPlaylist = useCallback<LibraryContextValue['addM3UPlaylist']>(
    async ({ name, url, content, epgUrl }) => {
      const id = uid('pl')
      const now = Date.now()
      const playlist: Playlist = {
        id,
        name: name.trim() || 'Playlist M3U',
        type: 'm3u',
        url: url?.trim() || undefined,
        content: content || undefined,
        epgUrl: epgUrl?.trim() || undefined,
        createdAt: now,
        updatedAt: now,
        status: 'pending',
        counts: { channels: 0, movies: 0, series: 0 },
      }
      await db.playlists.put(playlist)
      setPlaylists((prev) => [...prev, playlist])
      try {
        await syncPlaylistInternal(playlist)
      } catch (error) {
        // Não deixa uma playlist quebrada na lista quando a validação falha.
        await db.playlists.delete(id)
        setPlaylists((prev) => prev.filter((p) => p.id !== id))
        throw error
      }
      return (await db.playlists.get(id)) ?? playlist
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const addXtreamPlaylist = useCallback<LibraryContextValue['addXtreamPlaylist']>(
    async ({ name, server, username, password }) => {
      const id = uid('pl')
      const now = Date.now()
      const playlist: Playlist = {
        id,
        name: name.trim() || 'Xtream',
        type: 'xtream',
        server: normalizeServer(server),
        username,
        password,
        createdAt: now,
        updatedAt: now,
        status: 'pending',
        counts: { channels: 0, movies: 0, series: 0 },
      }
      await db.playlists.put(playlist)
      setPlaylists((prev) => [...prev, playlist])
      try {
        await syncPlaylistInternal(playlist)
      } catch (error) {
        // Não deixa uma playlist quebrada na lista quando a validação falha.
        await db.playlists.delete(id)
        setPlaylists((prev) => prev.filter((p) => p.id !== id))
        throw error
      }
      return (await db.playlists.get(id)) ?? playlist
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  /**
   * Organiza uma lista M3U "achatada" usando a API Xtream do próprio provedor.
   *
   * O M3U de muitos painéis joga tudo em uma categoria só ("FILMES (BR)",
   * "SERIES (BR)", "CANAIS"), enquanto a API do mesmo servidor tem as
   * categorias reais. Quando isso acontece, buscamos essas categorias e
   * remapeamos a lista pelos nomes.
   *
   * - Só age quando uma categoria concentra mais da metade do catálogo.
   * - A associação é por nome normalizado (as URLs do M3U podem ser UUIDs).
   * - Falha em silêncio: sem CORS/proxy a lista continua funcionando como veio.
   */
  async function enrichCategoriesFromXtream(
    playlist: Playlist,
    channels: Channel[],
    movies: Movie[],
    series: Series[],
    episodes: Episode[],
    opts: XtreamOptions,
  ): Promise<{ channels: Channel[]; movies: Movie[]; series: Series[]; warning?: string } | null> {
    // Credenciais: da URL get.php (lista por URL) e/ou das URLs de mídia
    // (lista importada por arquivo ou conteúdo).
    const candidates: Array<{ server: string; username: string; password: string }> = []
    const fromUrl = xtreamCredentialsFromUrl(playlist.url)
    if (fromUrl) candidates.push(fromUrl)
    const fromStream = xtreamCredentialsFromStreamUrl(
      channels[0]?.streamUrl ?? movies[0]?.streamUrl ?? episodes[0]?.streamUrl,
    )
    if (
      fromStream &&
      !candidates.some((item) => item.server === fromStream.server && item.username === fromStream.username)
    ) {
      candidates.push(fromStream)
    }
    if (!candidates.length) return null

    const topShare = <T,>(items: T[], key: (item: T) => string): number => {
      if (!items.length) return 0
      const counts = new Map<string, number>()
      for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1)
      return Math.max(...counts.values()) / items.length
    }

    const needLive = topShare(channels, (channel) => channel.group) > 0.5
    const needMovies = topShare(movies, (movie) => movie.group) > 0.5
    const needSeries = topShare(series, (item) => item.group) > 0.5
    if (!needLive && !needMovies && !needSeries) return null

    for (const creds of candidates) {
      try {
        const client = new XtreamClient(creds.server, creds.username, creds.password, opts)

        if (needLive) {
          const byName = await client.liveNameCategoryMap()
          if (byName.size) {
            channels = channels.map((channel) => {
              const group = byName.get(normText(channel.name))
              return group && !isAdultText(group) ? { ...channel, group } : channel
            })
          }
        }

        if (needMovies) {
          const byName = await client.vodNameCategoryMap()
          if (byName.size) {
            movies = movies.map((movie) => {
              const group = byName.get(normText(movie.name))
              return group ? { ...movie, group } : movie
            })
          }
        }

        if (needSeries) {
          const byName = await client.seriesNameCategoryMap()
          if (byName.size) {
            series = series.map((item) => {
              const group = byName.get(normText(item.name))
              return group ? { ...item, group } : item
            })
          }
        }

        return { channels, movies, series }
      } catch {
        // Tenta o próximo endereço candidato; o aviso só aparece se todos falharem.
        continue
      }
    }

    return {
      channels,
      movies,
      series,
      warning:
        'As categorias completas do provedor não puderam ser lidas (o navegador bloqueou a chamada ou o servidor não respondeu). Elas aparecem quando a mesma lista é adicionada como Xtream Codes, ou com o proxy local ativado em Configurações.',
    }
  }

  /** Sincronização real (M3U ou Xtream). */
  async function syncPlaylistInternal(playlist: Playlist) {
      const opts = {
        proxyEnabled: settingsRef.current.proxyEnabled,
        proxyUrl: settingsRef.current.proxyUrl,
      }
      setSyncing((prev) => (prev.includes(playlist.id) ? prev : [...prev, playlist.id]))
      const warnings: string[] = []
      try {
        let newChannels: Channel[] = []
        let newMovies: Movie[] = []
        let newSeries: Series[] = []
        let newEpisodes: Episode[] = []
        let epgUrl = playlist.epgUrl
        let catchupSupported = playlist.catchupSupported
        let expiresAt = playlist.expiresAt

        if (playlist.type === 'm3u') {
          let text = playlist.content ?? ''
          if (playlist.url) {
            // URLs são baixadas de novo a cada atualização.
            text = await fetchText(playlist.url, { settings: opts })
          }
          if (!text.trim()) {
            throw new FetchError('empty', 'A lista está vazia. Confira o conteúdo ou a URL informada.')
          }
          const parsed = parseM3U(text, playlist.id)
          newChannels = parsed.channels
          newMovies = parsed.movies
          newSeries = parsed.series
          newEpisodes = parsed.episodes
          warnings.push(...parsed.warnings)

          // O M3U do Xtream costuma trazer todos os filmes e séries em uma única
          // categoria. Quando a lista veio de um painel Xtream, buscamos as
          // categorias reais na API do mesmo servidor e organizamos por elas.
          const enriched = await enrichCategoriesFromXtream(playlist, newChannels, newMovies, newSeries, newEpisodes, opts)
          if (enriched) {
            newChannels = enriched.channels
            newMovies = enriched.movies
            newSeries = enriched.series
            if (enriched.warning) warnings.push(enriched.warning)
          }

          // EPG do próprio painel: /xmltv.php com o usuário e a senha da lista.
          // Vale quando o M3U não informou EPG (ou o informado nunca trouxe
          // programas), que é o caso da maioria dos painéis Xtream.
          if (!epgUrl || !playlist.epgProgramCount) {
            const creds = xtreamCredentialsFromUrl(playlist.url) ?? xtreamCredentialsFromStreamUrl(newChannels[0]?.streamUrl)
            if (creds) {
              epgUrl = `${creds.server}/xmltv.php?username=${encodeURIComponent(creds.username)}&password=${encodeURIComponent(creds.password)}`
            }
          }
          if (!epgUrl && parsed.epgUrls[0]) epgUrl = parsed.epgUrls[0]
          catchupSupported = newChannels.some((c) => Boolean(c.catchup))
        } else {
          const client = new XtreamClient(playlist.server ?? '', playlist.username ?? '', playlist.password ?? '', opts)
          const profile = await client.login()
          expiresAt = profile.expiresAt

          const [liveCats, vodCats, seriesCats] = await Promise.all([
            client.liveCategories().catch(() => []),
            client.vodCategories().catch(() => []),
            client.seriesCategories().catch(() => []),
          ])
          const liveMap = new Map(liveCats.map((c) => [String(c.category_id), String(c.category_name ?? '')]))
          const vodMap = new Map(vodCats.map((c) => [String(c.category_id), String(c.category_name ?? '')]))
          const seriesMap = new Map(seriesCats.map((c) => [String(c.category_id), String(c.category_name ?? '')]))

          const [live, vod, srs] = await Promise.all([
            client.liveStreams(liveMap),
            client.vodStreams(vodMap),
            client.seriesList(seriesMap),
          ])
          newChannels = live.channels.map((c) => ({ ...c, playlistId: playlist.id }))
          newMovies = vod.map((m) => ({ ...m, playlistId: playlist.id }))
          newSeries = srs.map((s) => ({ ...s, playlistId: playlist.id }))
          catchupSupported = live.catchupSupported
          if (!epgUrl) epgUrl = client.xmltvUrl()
          if (!newChannels.length && !newMovies.length && !newSeries.length) {
            warnings.push('A conta Xtream não retornou canais, filmes ou séries. Confira se ela está ativa.')
          }
        }

        // Substitui o conteúdo da playlist (ids são estáveis, então favoritos e
        // histórico continuam válidos após atualizar).
        await db.transaction('rw', [db.channels, db.movies, db.series, db.episodes], async () => {
          await db.channels.where('playlistId').equals(playlist.id).delete()
          await db.movies.where('playlistId').equals(playlist.id).delete()
          await db.series.where('playlistId').equals(playlist.id).delete()
          await db.episodes.where('playlistId').equals(playlist.id).delete()
          if (newChannels.length) await db.channels.bulkPut(newChannels)
          if (newMovies.length) await db.movies.bulkPut(newMovies)
          if (newSeries.length) await db.series.bulkPut(newSeries)
          if (newEpisodes.length) await db.episodes.bulkPut(newEpisodes)
        })

        const updated: Playlist = {
          ...playlist,
          epgUrl: epgUrl ?? undefined,
          catchupSupported,
          expiresAt,
          status: 'ready',
          error: undefined,
          lastSyncAt: Date.now(),
          counts: {
            channels: newChannels.length,
            movies: newMovies.length,
            series: newSeries.length,
          },
        }
        await db.playlists.put(updated)
        setPlaylists((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
        await reloadAll()

        if (warnings.length) {
          pushToast('warning', warnings[0], warnings.slice(1).join(' '))
        }
        return { playlist: updated, warnings }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Falha ao ler a lista.'
        const failed: Playlist = { ...playlist, status: 'error', error: message }
        await db.playlists.put(failed)
        setPlaylists((prev) => prev.map((p) => (p.id === failed.id ? failed : p)))
        throw new Error(message)
      } finally {
        setSyncing((prev) => prev.filter((id) => id !== playlist.id))
      }
    }

  const syncPlaylist = useCallback<LibraryContextValue['syncPlaylist']>(
    async (id, options) => {
      const playlist = await db.playlists.get(id)
      if (!playlist) return
      try {
        const result = await syncPlaylistInternal(playlist)
        if (!options?.silent) {
          pushToast('success', `${result.playlist.name}: ${describeCounts(result.playlist)}`)
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Falha ao atualizar a lista.'
        if (!options?.silent) pushToast('error', message)
      }
    },
    [pushToast, syncPlaylistInternal],
  )

  const syncAll = useCallback(async () => {
    const all = await db.playlists.toArray()
    for (const playlist of all) {
      try {
        await syncPlaylistInternal(playlist)
      } catch {
        // Cada playlist já registra seu próprio erro; seguimos com as demais.
      }
    }
  }, [syncPlaylistInternal])

  const deletePlaylist = useCallback<LibraryContextValue['deletePlaylist']>(
    async (id) => {
      try {
        await db.transaction(
          'rw',
          [db.playlists, db.channels, db.movies, db.series, db.episodes, db.epg, db.favorites],
          async () => {
            await db.playlists.delete(id)
            await db.channels.where('playlistId').equals(id).delete()
            await db.movies.where('playlistId').equals(id).delete()
            await db.series.where('playlistId').equals(id).delete()
            await db.episodes.where('playlistId').equals(id).delete()
            await db.epg.where('playlistId').equals(id).delete()
            await db.favorites.where('playlistId').equals(id).delete()
          },
        )
        // Histórico: filtramos em memória para não depender de índice.
        const historyRows = await db.history.toArray()
        const orphanKeys = historyRows.filter((entry) => entry.playlistId === id).map((entry) => entry.key)
        if (orphanKeys.length) await db.history.bulkDelete(orphanKeys)
      } finally {
        await reloadAll()
      }
    },
    [reloadAll],
  )

  const loadEpg = useCallback<LibraryContextValue['loadEpg']>(
    async (playlistId, options) => {
      const playlist = await db.playlists.get(playlistId)
      if (!playlist) return 0
      const url = epgUrlFor(playlist, settingsRef.current)
      if (!url) {
        if (!options?.silent) pushToast('warning', 'Esta lista não tem URL de EPG configurada.')
        return 0
      }
      try {
        const bytes = await fetchBytes(url, {
          settings: {
            proxyEnabled: settingsRef.current.proxyEnabled,
            proxyUrl: settingsRef.current.proxyUrl,
          },
          timeoutMs: 180_000,
        })
        const xml = await decodeXmltvBytes(bytes, /\.gz(\?|$)/i.test(url))
        const parsed = parseXmltv(xml)
        const playlistChannels = await db.channels.where('playlistId').equals(playlistId).toArray()
        if (!playlistChannels.length) {
          if (!options?.silent) pushToast('warning', 'Adicione canais antes de carregar o EPG.')
          return 0
        }
        const { programs, mappedChannels, unmatchedChannels } = mapProgrammes(
          playlistId,
          parsed,
          playlistChannels,
          EPG_WINDOW_DAYS,
        )
        await db.transaction('rw', db.epg, async () => {
          await db.epg.where('playlistId').equals(playlistId).delete()
          // Insere em blocos para não travar em guias grandes.
          for (let i = 0; i < programs.length; i += 2000) {
            await db.epg.bulkPut(programs.slice(i, i + 2000))
          }
        })
        await db.playlists.update(playlistId, {
          epgLastSyncAt: Date.now(),
          epgProgramCount: programs.length,
        })
        setPlaylists((prev) =>
          prev.map((p) =>
            p.id === playlistId ? { ...p, epgLastSyncAt: Date.now(), epgProgramCount: programs.length } : p,
          ),
        )
        await rebuildEpgNow()
        if (!options?.silent) {
          pushToast(
            programs.length ? 'success' : 'warning',
            programs.length
              ? `EPG: ${programs.length} programas (${mappedChannels} canais com guia)`
              : 'O EPG não trouxe programas para os seus canais.',
            unmatchedChannels ? `${unmatchedChannels} canais sem correspondência no EPG.` : undefined,
          )
        }
        return programs.length
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Falha ao carregar EPG.'
        if (!options?.silent) pushToast('error', message)
        return 0
      }
    },
    [pushToast, rebuildEpgNow],
  )

  const loadEpgWindow = useCallback<LibraryContextValue['loadEpgWindow']>(async (playlistIds, from, to) => {
    if (!playlistIds.length) return []
    const rows: EpgProgram[] = []
    for (const id of playlistIds) {
      const list = await db.epg
        .where('[playlistId+start]')
        .between([id, from], [id, to], true, false)
        .toArray()
      rows.push(...list)
    }
    return rows
  }, [])

  const ensureSeriesEpisodes = useCallback<LibraryContextValue['ensureSeriesEpisodes']>(
    async (target) => {
      const cached = episodesBySeries[target.id]
      if (cached?.length) return cached
      const stored = await db.episodes.where('seriesId').equals(target.id).toArray()
      if (stored.length) {
        const sorted = stored.sort((a, b) => a.season - b.season || a.episode - b.episode)
        setEpisodesBySeries((prev) => ({ ...prev, [target.id]: sorted }))
        return sorted
      }
      if (target.playlistId && target.xtreamId) {
        const playlist = await db.playlists.get(target.playlistId)
        if (playlist?.type === 'xtream') {
          const client = clientFromPlaylist(playlist, {
            proxyEnabled: settingsRef.current.proxyEnabled,
            proxyUrl: settingsRef.current.proxyUrl,
          })
          const details = await client.seriesInfo(target.xtreamId)
          const episodes = details.episodes.map((ep) => ({ ...ep, playlistId: target.playlistId }))
          if (episodes.length) await db.episodes.bulkPut(episodes)
          await db.series.update(target.id, {
            detailsLoaded: true,
            seasonsCount: details.seasonsCount || new Set(episodes.map((e) => e.season)).size,
            episodeCount: episodes.length,
            plot: target.plot ?? details.plot,
            poster: target.poster ?? details.poster,
          })
          setSeries((prev) =>
            prev.map((s) =>
              s.id === target.id
                ? {
                    ...s,
                    detailsLoaded: true,
                    episodeCount: episodes.length,
                    seasonsCount: details.seasonsCount,
                  }
                : s,
            ),
          )
          const sorted = episodes.sort((a, b) => a.season - b.season || a.episode - b.episode)
          setEpisodesBySeries((prev) => ({ ...prev, [target.id]: sorted }))
          return sorted
        }
      }
      setEpisodesBySeries((prev) => ({ ...prev, [target.id]: [] }))
      return []
    },
    [episodesBySeries],
  )

  const isFavorite = useCallback(
    (kind: FavoriteKind, refId: string) => favorites.some((f) => f.kind === kind && f.refId === refId),
    [favorites],
  )

  const toggleFavorite = useCallback<LibraryContextValue['toggleFavorite']>(
    async ({ kind, refId, playlistId, name, artwork, subtitle }) => {
      const existing = favorites.find((f) => f.kind === kind && f.refId === refId)
      if (existing) {
        await db.favorites.delete(existing.key)
        setFavorites((prev) => prev.filter((f) => f.key !== existing.key))
        pushToast('info', 'Removido dos favoritos')
        return
      }
      const favorite: Favorite = {
        key: `${kind}:${refId}`,
        kind,
        refId,
        playlistId,
        name,
        artwork,
        subtitle,
        addedAt: Date.now(),
      }
      await db.favorites.put(favorite)
      setFavorites((prev) => [favorite, ...prev])
      pushToast('success', 'Adicionado aos favoritos')
    },
    [favorites, pushToast],
  )

  const removeFavorite = useCallback(async (key: string) => {
    await db.favorites.delete(key)
    setFavorites((prev) => prev.filter((f) => f.key !== key))
  }, [])

  const recordHistory = useCallback<LibraryContextValue['recordHistory']>(async (entry) => {
    const full: HistoryEntry = { ...entry, updatedAt: Date.now() }
    await db.history.put(full)
    setHistory((prev) => {
      const rest = prev.filter((h) => h.key !== full.key)
      return [full, ...rest]
    })
  }, [])

  const savePosition = useCallback<LibraryContextValue['savePosition']>(
    async (item, position, duration) => {
      if (!settingsRef.current.rememberPosition) return
      const key = `${item.kind === 'channel' ? 'channel' : item.kind === 'movie' ? 'movie' : 'episode'}:${item.id}`
      const entry: HistoryEntry = {
        key,
        kind: item.kind,
        refId: item.id,
        playlistId: item.playlistId,
        title: item.title,
        subtitle: item.subtitle,
        artwork: item.artwork,
        streamUrl: item.streamUrl,
        position: Math.max(0, Math.floor(position)),
        duration: Math.max(0, Math.floor(duration)),
        updatedAt: Date.now(),
        seriesId: item.seriesId,
        season: item.season,
        episode: item.episode,
      }
      await db.history.put(entry)
      setHistory((prev) => [entry, ...prev.filter((h) => h.key !== key)])
    },
    [],
  )

  const removeHistory = useCallback(async (key: string) => {
    await db.history.delete(key)
    setHistory((prev) => prev.filter((h) => h.key !== key))
  }, [])

  const clearHistoryAll = useCallback(async () => {
    await dbClearHistory()
    setHistory([])
    pushToast('success', 'Histórico limpo')
  }, [pushToast])

  const wipeData = useCallback(async () => {
    await wipeAllData()
    setPlaylists([])
    setChannels([])
    setMovies([])
    setSeries([])
    setFavorites([])
    setHistory([])
    setEpgNow(new Map())
    setEpisodesBySeries({})
    setSettings(DEFAULT_SETTINGS)
    pushToast('success', 'Todos os dados locais foram apagados')
  }, [pushToast])

  const setPin = useCallback(
    async (pin: string) => {
      const parentalPinHash = await hashPin(pin)
      await updateSettings({ parentalPinHash, parentalEnabled: true })
      setParentalUnlocked(true)
    },
    [updateSettings],
  )

  const disablePin = useCallback(async () => {
    await updateSettings({ parentalPinHash: undefined, parentalEnabled: false })
    setParentalUnlocked(true)
  }, [updateSettings])

  const askPin = useCallback(() => {
    return new Promise<boolean>((resolve) => {
      setPinResolver(() => (ok: boolean) => {
        setPinResolver(null)
        resolve(ok)
      })
    })
  }, [])

  // Libera conteúdo adulto após PIN correto (durante a sessão).
  const resolvePin = useCallback((ok: boolean) => {
    if (ok) setParentalUnlocked(true)
    pinResolver?.(ok)
  }, [pinResolver])

  const adultVisible = useMemo(() => {
    if (!settings.hideAdult && !settings.parentalEnabled) return true
    return parentalUnlocked
  }, [settings.hideAdult, settings.parentalEnabled, parentalUnlocked])

  const value = useMemo<LibraryContextValue>(
    () => ({
      ready,
      settings,
      playlists,
      channels,
      movies,
      series,
      favorites,
      history,
      epgNow,
      syncing,
      toasts,
      episodesBySeries,
      addM3UPlaylist,
      addXtreamPlaylist,
      syncPlaylist,
      syncAll,
      deletePlaylist,
      loadEpg,
      loadEpgWindow,
      ensureSeriesEpisodes,
      isFavorite,
      toggleFavorite,
      removeFavorite,
      recordHistory,
      savePosition,
      removeHistory,
      clearHistoryAll,
      wipeData,
      updateSettings,
      setPin,
      disablePin,
      askPin,
      parentalUnlocked,
      pushToast,
      dismissToast,
      adultVisible,
      playlistById,
    }),
    [
      ready,
      settings,
      playlists,
      channels,
      movies,
      series,
      favorites,
      history,
      epgNow,
      syncing,
      toasts,
      episodesBySeries,
      addM3UPlaylist,
      addXtreamPlaylist,
      syncPlaylist,
      syncAll,
      deletePlaylist,
      loadEpg,
      loadEpgWindow,
      ensureSeriesEpisodes,
      isFavorite,
      toggleFavorite,
      removeFavorite,
      recordHistory,
      savePosition,
      removeHistory,
      clearHistoryAll,
      wipeData,
      updateSettings,
      setPin,
      disablePin,
      askPin,
      parentalUnlocked,
      pushToast,
      dismissToast,
      adultVisible,
      playlistById,
    ],
  )

  return (
    <LibraryContext.Provider value={value}>
      {children}
      {pinResolver ? <PinPrompt onSubmit={resolvePin} onCancel={() => resolvePin(false)} /> : null}
    </LibraryContext.Provider>
  )
}

function describeCounts(playlist: Playlist): string {
  const parts: string[] = []
  if (playlist.counts.channels) parts.push(`${playlist.counts.channels} canais`)
  if (playlist.counts.movies) parts.push(`${playlist.counts.movies} filmes`)
  if (playlist.counts.series) parts.push(`${playlist.counts.series} séries`)
  return parts.join(' · ') || 'lista vazia'
}

export function useLibrary(): LibraryContextValue {
  const context = useContext(LibraryContext)
  if (!context) throw new Error('useLibrary precisa estar dentro de LibraryProvider')
  return context
}

/** Filtro de busca tolerante (sem acentos, case-insensitive). */
export function matchesQuery(query: string, ...values: Array<string | undefined>): boolean {
  if (!query.trim()) return true
  const needle = normText(query)
  return values.some((value) => (value ? normText(value).includes(needle) : false))
}

/** Grupo oculto por controle parental? */
export function groupIsRestricted(group: string | undefined, adultVisible: boolean): boolean {
  if (adultVisible) return false
  return isAdultText(group)
}

// Importado no final para evitar ciclo com o componente de PIN.
import { PinPrompt } from '../components/PinPrompt'
