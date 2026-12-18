/**
 * Player de vídeo.
 *
 * - HLS via hls.js (com fallback para HLS nativo quando o navegador suporta).
 * - Controles: play/pause, volume, tela cheia, mini player, faixas de áudio,
 *   legendas e qualidade.
 * - Salva a posição para "Continuar assistindo" (quando habilitado).
 * - Mensagens de erro claras; nada é simulado: se um recurso não existir no
 *   stream, ele simplesmente não é oferecido.
 */
import Hls from 'hls.js'
import {
  ChevronDown,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import type { MediaItem } from '../types'
import { formatDuration } from '../lib/format'
import { describeMediaError, episodeToMedia, isHlsUrl } from '../lib/streams'
import { upgradeToHttps } from '../lib/net'
import { shouldProxyStreams, viaProxy } from '../lib/fetcher'
import { useLibrary } from '../store/library'
import { useT } from '../i18n/useT'
import { IconButton } from '../components/ui/IconButton'

/**
 * `docked` = player embutido no painel da TV ao vivo (como nas Smart TVs):
 * o mesmo <video> é movido para o container informado pela página.
 */
type PlayerMode = 'closed' | 'full' | 'mini' | 'docked'

interface TrackOption {
  id: number
  label: string
}

interface PlayerContextValue {
  item: MediaItem | null
  mode: PlayerMode
  playing: boolean
  play: (item: MediaItem, options?: { position?: number; mode?: PlayerMode }) => void
  close: () => void
  togglePlay: () => void
  setMode: (mode: PlayerMode) => void
  playNext: () => Promise<void>
  hasNext: boolean
  seek: (time: number) => void
  setVolume: (volume: number) => void
  toggleMute: () => void
  /** Container onde o modo `docked` desenha o player (a página registra o seu). */
  setDock: (element: HTMLElement | null) => void
  /** Picture-in-Picture do navegador (flutua sobre outras abas). */
  togglePip: () => void
  pipActive: boolean
  volume: number
  muted: boolean
}

const PlayerContext = createContext<PlayerContextValue | null>(null)

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const { settings, updateSettings, savePosition, recordHistory, ensureSeriesEpisodes, episodesBySeries, series, playlists, pushToast } =
    useLibrary()
  const t = useT()

  const videoRef = useRef<HTMLVideoElement | null>(null)
  // O <video> é remontado quando o player troca de "encaixado" para "flutuante"
  // (o portal muda de lugar). Guardamos o elemento em estado para que os
  // ouvintes de mídia sejam ligados sempre no elemento atual.
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null)
  // Elemento que já recebeu o stream e a última posição conhecida: ao remontar,
  // o vídeo é reconectado em vez de ficar preto.
  const attachedElRef = useRef<HTMLVideoElement | null>(null)
  const lastTimeRef = useRef(0)
  const setVideoNode = useCallback((node: HTMLVideoElement | null) => {
    videoRef.current = node
    setVideoEl(node)
  }, [])
  const hlsRef = useRef<Hls | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)

  const [item, setItem] = useState<MediaItem | null>(null)
  const [mode, setModeState] = useState<PlayerMode>('closed')
  const [dock, setDock] = useState<HTMLElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const [volume, setVolumeState] = useState(settings.volume)
  const [muted, setMuted] = useState(settings.muted)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<{ title: string; message: string } | null>(null)
  const [audioTracks, setAudioTracks] = useState<TrackOption[]>([])
  const [subtitleTracks, setSubtitleTracks] = useState<TrackOption[]>([])
  const [selectedAudio, setSelectedAudio] = useState(-1)
  const [selectedSubtitle, setSelectedSubtitle] = useState(-1)
  const [qualities, setQualities] = useState<TrackOption[]>([])
  const [selectedQuality, setSelectedQuality] = useState(-1)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [showControls, setShowControls] = useState(true)
  // O navegador pode bloquear o áudio automático: nesse caso o canal já começa
  // tocando sem som e a interface oferece "Ativar som" com um clique.
  const [soundBlocked, setSoundBlocked] = useState(false)
  // Picture-in-Picture nativo: a janelinha do navegador fica por cima de
  // qualquer aba ou janela, e a superfície interna é escondida enquanto isso.
  const [pipActive, setPipActive] = useState(false)
  const modeBeforePipRef = useRef<PlayerMode>('mini')

  const itemRef = useRef<MediaItem | null>(null)
  itemRef.current = item
  const modeRef = useRef<PlayerMode>('closed')
  modeRef.current = mode
  const hideTimer = useRef<number | null>(null)
  const saveTimer = useRef<number | null>(null)

  const setMode = useCallback(
    (next: PlayerMode) => {
      setModeState(next)
      // No modo docked o player fica dentro da página: as setas continuam
      // pertencendo à navegação, não ao player.
      if (next === 'closed' || next === 'docked') {
        document.body.dataset.playerActive = '0'
      } else {
        document.body.dataset.playerActive = '1'
      }
      if (next === 'closed' && document.fullscreenElement) {
        void document.exitFullscreen().catch(() => undefined)
      }
    },
    [],
  )

  const persistPosition = useCallback(
    (force = false) => {
      const video = videoRef.current
      const current = itemRef.current
      if (!video || !current) return
      if (current.isLive) return
      if (!settings.rememberPosition) return
      const position = video.currentTime
      const total = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : current.duration ?? 0
      if (!force && position < 5) return
      void savePosition(current, position, total)
    },
    [savePosition, settings.rememberPosition],
  )

  /** Limpa o HLS e o vídeo atuais. */
  const teardown = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy()
      hlsRef.current = null
    }
    const video = videoRef.current
    if (video) {
      video.pause()
      video.removeAttribute('src')
      video.load()
    }
    setAudioTracks([])
    setSubtitleTracks([])
    setQualities([])
    setSelectedAudio(-1)
    setSelectedSubtitle(-1)
    setSelectedQuality(-1)
    setCurrentTime(0)
    setDuration(0)
    setLoading(false)
  }, [])

  const close = useCallback(() => {
    persistPosition(true)
    teardown()
    setItem(null)
    setError(null)
    setPlaying(false)
    setSoundBlocked(false)
    setMode('closed')
  }, [persistPosition, setMode, teardown])

  const attach = useCallback(
    (media: MediaItem, startAt?: number) => {
      const video = videoRef.current
      if (!video) return
      attachedElRef.current = video
      teardown()
      setError(null)
      setLoading(true)

      // Com o proxy ligado (e "proxy nos canais" marcado), o stream passa pelo proxy local: ele resolve CORS e
      // conteúdo misto e reescreve os segmentos HLS. Sem proxy, mantém o comportamento anterior (tenta HTTPS
      // quando a página é HTTPS). O tipo (HLS ou não) é decidido pelo endereço ORIGINAL, não pelo endereço do proxy.
      const original = media.streamUrl
      const url = shouldProxyStreams(settings) ? viaProxy(original, settings) : upgradeToHttps(original)
      const hlsStream = isHlsUrl(original)
      const nativeHls = video.canPlayType('application/vnd.apple.mpegurl') !== ''
      const shouldUseNative = hlsStream && (settings.preferNativeHls || !Hls.isSupported()) && nativeHls

      const onLoaded = () => {
        setLoading(false)
        if (startAt && startAt > 5 && !media.isLive) {
          try {
            video.currentTime = startAt
          } catch {
            /* posição inválida: começa do início */
          }
        }
        if (media.isLive) {
          const hls = hlsRef.current
          if (hls?.liveSyncPosition) {
            try {
              video.currentTime = hls.liveSyncPosition
            } catch {
              /* ignore */
            }
          }
        }
        void video.play().catch(() => {
          // Áudio automático bloqueado pelo navegador: reproduz sem som (mudo é
          // sempre permitido) e deixa o botão "Ativar som" na tela.
          video.muted = true
          setMuted(true)
          setSoundBlocked(true)
          void video.play().catch(() => setPlaying(false))
        })
      }

      if (hlsStream && !shouldUseNative && Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          backBufferLength: 30,
          maxBufferLength: media.isLive ? 20 : 40,
          manifestLoadingTimeOut: 20_000,
          manifestLoadingMaxRetry: 2,
          levelLoadingTimeOut: 20_000,
          fragLoadingTimeOut: 30_000,
        })
        hlsRef.current = hls
        hls.loadSource(url)
        hls.attachMedia(video)

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (hls.audioTracks?.length) {
            setAudioTracks(hls.audioTracks.map((track, index) => ({ id: index, label: track.name || `Áudio ${index + 1}` })))
            const active = hls.audioTracks.findIndex((track) => track.default)
            setSelectedAudio(active >= 0 ? active : 0)
          }
          if (hls.subtitleTracks?.length) {
            setSubtitleTracks(
              hls.subtitleTracks.map((track, index) => ({ id: index, label: track.name || track.lang || `Legenda ${index + 1}` })),
            )
          }
          if (hls.levels?.length > 1) {
            setQualities(
              hls.levels.map((level, index) => ({
                id: index,
                label: level.height ? `${level.height}p` : `${Math.round((level.bitrate ?? 0) / 1000)}k`,
              })),
            )
          }
          onLoaded()
        })

        hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
          if (hls.autoLevelEnabled) setSelectedQuality(-1)
          else setSelectedQuality(data.level)
        })

        let networkRetries = 0
        let mediaRetries = 0
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal) return
          const description = describeMediaError(data)
          // Uma tentativa automática por tipo de erro antes de mostrar a falha.
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 1) {
            networkRetries += 1
            setLoading(true)
            hls.startLoad()
            return
          }
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRetries < 1) {
            mediaRetries += 1
            hls.recoverMediaError()
            return
          }
          setError(description)
          setLoading(false)
          setPlaying(false)
        })
      } else {
        // MP4/MKV ou HLS nativo
        video.src = url
        video.addEventListener('loadedmetadata', onLoaded, { once: true })
        video.addEventListener(
          'error',
          () => {
            setLoading(false)
            setPlaying(false)
            setError({
              title: 'Não foi possível reproduzir',
              message:
                'O navegador não conseguiu abrir este fluxo. Formatos como MKV/AVI e streams MPEG-TS puro não são suportados pelo Chrome/Edge; tente o mesmo conteúdo em outro canal ou provedor.',
            })
          },
          { once: true },
        )
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settings.preferNativeHls, settings.proxyEnabled, settings.proxyStreams, settings.proxyUrl, teardown],
  )

  const play = useCallback<PlayerContextValue['play']>(
    (media, options) => {
      setItem(media)
      setMode(options?.mode ?? 'full')
      window.setTimeout(() => attach(media, options?.position), 30)

      // Histórico: canal recente ou filme/episódio iniciado.
      void recordHistory({
        key: `${media.kind}:${media.id}`,
        kind: media.kind,
        refId: media.id,
        playlistId: media.playlistId,
        title: media.title,
        subtitle: media.subtitle,
        artwork: media.artwork,
        streamUrl: media.streamUrl,
        position: options?.position ?? 0,
        duration: media.duration ?? 0,
        seriesId: media.seriesId,
        season: media.season,
        episode: media.episode,
      })
    },
    [attach, recordHistory, setMode],
  )

  const togglePlay = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) void video.play().catch(() => undefined)
    else video.pause()
  }, [])

  const seek = useCallback((time: number) => {
    const video = videoRef.current
    if (!video) return
    video.currentTime = Math.max(0, time)
    setCurrentTime(time)
  }, [])

  const setVolume = useCallback(
    (next: number) => {
      const video = videoRef.current
      const clamped = Math.min(1, Math.max(0, next))
      if (video) {
        video.volume = clamped
        video.muted = clamped === 0
      }
      setVolumeState(clamped)
      setMuted(clamped === 0)
      void updateSettings({ volume: clamped, muted: clamped === 0 })
    },
    [updateSettings],
  )

  const toggleMute = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    video.muted = !video.muted
    setMuted(video.muted)
    void updateSettings({ muted: video.muted })
  }, [updateSettings])

  /** Próximo episódio da mesma série, quando existir. */
  const playNext = useCallback(async () => {
    const current = itemRef.current
    if (!current?.seriesId) return
    const playlist = playlists.find((p) => p.id === current.playlistId)
    if (!playlist) return
    const seriesItem = series.find((s) => s.id === current.seriesId)
    if (!seriesItem) return
    let episodes = episodesBySeries[seriesItem.id]
    if (!episodes?.length) episodes = await ensureSeriesEpisodes(seriesItem)
    const index = episodes.findIndex((ep) => ep.id === current.id)
    const next = episodes[index + 1]
    if (!next) {
      pushToast('info', 'Este é o último episódio disponível.')
      return
    }
    play(episodeToMedia(next, seriesItem.name, seriesItem.id, playlist, seriesItem.poster))
  }, [ensureSeriesEpisodes, episodesBySeries, play, playlists, pushToast, series])

  const hasNext = useMemo(() => {
    if (!item?.seriesId) return false
    const episodes = episodesBySeries[item.seriesId]
    if (!episodes?.length) return false
    const index = episodes.findIndex((ep) => ep.id === item.id)
    return index >= 0 && index < episodes.length - 1
  }, [episodesBySeries, item])

  // ---------------------------------------------------------------------------
  // Eventos do elemento <video>
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const video = videoEl
    if (!video) return

    const onPlay = () => setPlaying(true)
    const onPause = () => {
      setPlaying(false)
      // Controles voltam ao pausar, senão o usuário fica sem como retomar no mouse.
      setShowControls(true)
      persistPosition()
    }
    const onTime = () => {
      lastTimeRef.current = video.currentTime
      setCurrentTime(video.currentTime)
    }
    const onDuration = () => setDuration(Number.isFinite(video.duration) ? video.duration : 0)
    const onWaiting = () => setLoading(true)
    const onPlaying = () => setLoading(false)
    const onVolume = () => {
      setVolumeState(video.volume)
      setMuted(video.muted)
    }
    const onEnded = () => {
      persistPosition(true)
      if (itemRef.current?.seriesId && settings.autoplayNext) void playNext()
      else setPlaying(false)
    }
    const onError = () => {
      if (itemRef.current && !isHlsUrl(itemRef.current.streamUrl)) {
        setError(
          describeMediaError({ details: 'nativeError' }),
        )
      }
    }

    video.addEventListener('play', onPlay)
    video.addEventListener('pause', onPause)
    video.addEventListener('timeupdate', onTime)
    video.addEventListener('durationchange', onDuration)
    video.addEventListener('waiting', onWaiting)
    video.addEventListener('playing', onPlaying)
    video.addEventListener('volumechange', onVolume)
    video.addEventListener('ended', onEnded)
    video.addEventListener('error', onError)

    return () => {
      video.removeEventListener('play', onPlay)
      video.removeEventListener('pause', onPause)
      video.removeEventListener('timeupdate', onTime)
      video.removeEventListener('durationchange', onDuration)
      video.removeEventListener('waiting', onWaiting)
      video.removeEventListener('playing', onPlaying)
      video.removeEventListener('volumechange', onVolume)
      video.removeEventListener('ended', onEnded)
      video.removeEventListener('error', onError)
    }
  }, [persistPosition, playNext, settings.autoplayNext, videoEl])

  // Reconecta o stream quando o <video> é recriado (troca entre encaixado,
  // mini player e tela cheia). Sem isso o player fica preto ao mudar de tela.
  useEffect(() => {
    const current = itemRef.current
    if (!videoEl || !current) return
    if (attachedElRef.current === videoEl) return
    attach(current, current.isLive ? undefined : lastTimeRef.current)
  }, [attach, videoEl])

  // Salva a posição a cada 10 segundos de reprodução.
  useEffect(() => {
    if (!item || mode === 'closed') return
    saveTimer.current = window.setInterval(() => {
      if (!videoRef.current?.paused) persistPosition()
    }, 10_000)
    return () => {
      if (saveTimer.current) window.clearInterval(saveTimer.current)
    }
  }, [item, mode, persistPosition])

  // Salva ao fechar a aba/app.
  useEffect(() => {
    const handler = () => persistPosition(true)
    window.addEventListener('beforeunload', handler)
    document.addEventListener('visibilitychange', handler)
    return () => {
      window.removeEventListener('beforeunload', handler)
      document.removeEventListener('visibilitychange', handler)
    }
  }, [persistPosition])

  // Picture-in-Picture: o navegador é a fonte da verdade (o usuário pode fechar
  // a janelinha pelo próprio controle dele).
  useEffect(() => {
    const video = videoEl
    if (!video) return
    const onEnter = () => {
      setPipActive(true)
      modeBeforePipRef.current = modeRef.current
    }
    const onLeave = () => {
      setPipActive(false)
      setMode(modeBeforePipRef.current === 'closed' ? 'mini' : modeBeforePipRef.current)
    }
    video.addEventListener('enterpictureinpicture', onEnter)
    video.addEventListener('leavepictureinpicture', onLeave)
    return () => {
      video.removeEventListener('enterpictureinpicture', onEnter)
      video.removeEventListener('leavepictureinpicture', onLeave)
    }
  }, [videoEl, setMode])

  const togglePip = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    if (document.pictureInPictureElement) {
      void document.exitPictureInPicture().catch(() => undefined)
      return
    }
    if (!document.pictureInPictureEnabled) {
      pushToast('warning', 'Este navegador não oferece Picture-in-Picture.')
      return
    }
    // O PiP não combina com a tela cheia: sai dela antes.
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    void video.requestPictureInPicture().catch(() => {
      pushToast('warning', 'Não foi possível abrir o Picture-in-Picture para este stream.')
    })
  }, [pushToast])

  // Tela cheia nativa
  useEffect(() => {
    const onFullscreen = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFullscreen)
    return () => document.removeEventListener('fullscreenchange', onFullscreen)
  }, [])

  const toggleFullscreen = useCallback(async () => {
    const container = containerRef.current
    if (!container) return
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await container.requestFullscreen()
    } catch {
      // Alguns navegadores bloqueiam sem gesto do usuário.
    }
  }, [])

  // Esconde os controles após inatividade (apenas se estiver reproduzindo)
  const wakeControls = useCallback(() => {
    setShowControls(true)
    if (hideTimer.current) window.clearTimeout(hideTimer.current)
    hideTimer.current = window.setTimeout(() => {
      if (!videoRef.current?.paused) setShowControls(false)
    }, 3200)
  }, [])

  useEffect(() => {
    if (mode === 'closed') return
    wakeControls()
    return () => {
      if (hideTimer.current) window.clearTimeout(hideTimer.current)
    }
  }, [mode, wakeControls])

  // Atalhos do player
  useEffect(() => {
    if (mode === 'closed') return
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      // Encaixado na página, o player só responde quando o foco está nele.
      if (mode === 'docked') {
        const container = containerRef.current
        const target = event.target as Node | null
        if (!container || !target || !container.contains(target)) return
      }
      wakeControls()
      const target = event.target as HTMLElement | null
      const tag = target?.tagName?.toLowerCase() ?? ''
      if (tag === 'input' || tag === 'textarea') return

      switch (event.key) {
        case ' ':
        case 'k':
          event.preventDefault()
          togglePlay()
          break
        case 'f':
          event.preventDefault()
          void toggleFullscreen()
          break
        case 'm':
          event.preventDefault()
          toggleMute()
          break
        case 'ArrowUp':
          event.preventDefault()
          setVolume((videoRef.current?.volume ?? volume) + 0.05)
          break
        case 'ArrowDown':
          event.preventDefault()
          setVolume((videoRef.current?.volume ?? volume) - 0.05)
          break
        case 'ArrowRight':
          if (!item?.isLive) {
            event.preventDefault()
            seek((videoRef.current?.currentTime ?? 0) + 10)
          }
          break
        case 'ArrowLeft':
          if (!item?.isLive) {
            event.preventDefault()
            seek((videoRef.current?.currentTime ?? 0) - 10)
          }
          break
        case 'Escape':
          if (mode === 'docked') break
          event.preventDefault()
          if (document.fullscreenElement) void document.exitFullscreen()
          else if (mode === 'full') setMode('mini')
          else close()
          break
        default:
          break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close, item?.isLive, mode, seek, setMode, setVolume, toggleFullscreen, toggleMute, togglePlay, volume, wakeControls])

  const value = useMemo<PlayerContextValue>(
    () => ({
      item,
      mode,
      playing,
      play,
      close,
      togglePlay,
      setMode,
      playNext,
      hasNext,
      seek,
      setVolume,
      toggleMute,
      setDock,
      togglePip,
      pipActive,
      volume,
      muted,
    }),
    [
      close,
      hasNext,
      item,
      mode,
      muted,
      pipActive,
      play,
      playNext,
      playing,
      seek,
      setMode,
      setVolume,
      toggleMute,
      togglePip,
      togglePlay,
      volume,
    ],
  )

  const isLive = Boolean(item?.isLive)
  const totalDuration = duration || item?.duration || 0

  // Superfície única do player: o mesmo <video> é reaproveitado entre os modos
  // (tela cheia, mini player e encaixado na página) — trocar de modo não
  // interrompe a reprodução.
  const surface = (
    <div
      ref={containerRef}
      className={[
        'bg-black overflow-hidden',
        mode === 'docked' ? 'relative h-full w-full' : 'fixed z-[70]',
        mode === 'full' ? 'inset-0' : '',
        mode === 'mini'
          ? 'bottom-5 right-5 w-[380px] max-w-[80vw] rounded-2xl shadow-panel ring-1 ring-white/15 animate-scale-in'
          : '',
        mode === 'closed' || pipActive || (mode === 'docked' && !dock) ? 'hidden' : '',
      ].join(' ')}
      onMouseMove={wakeControls}
      onClick={(event) => {
        wakeControls()
        if (mode === 'docked' && (event.target as HTMLElement | null)?.tagName === 'VIDEO') togglePlay()
      }}
    >
        <video
          ref={setVideoNode}
          className="h-full w-full bg-black object-contain"
          playsInline
          autoPlay
          style={{ display: mode === 'closed' ? 'none' : 'block' }}
        />

        {/* Camada de carregamento */}
        {loading && !error ? (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/40">
            <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/20 border-t-accent" />
            <span className="text-xs font-medium text-white/70">{t('player.loading')}</span>
          </div>
        ) : null}

        {/* Erro */}
        {error ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 px-6 text-center">
            <div className="rounded-full bg-danger/15 p-3 text-danger">
              <X size={22} />
            </div>
            <h3 className="text-sm font-semibold text-white">{error.title}</h3>
            <p className="max-w-md text-xs leading-relaxed text-white/65">{error.message}</p>
            <div className="mt-1 flex gap-2">
              <button
                type="button"
                data-nav
                onClick={() => {
                  const current = itemRef.current
                  if (current) attach(current, current.isLive ? undefined : currentTime)
                }}
                className="btn btn-primary text-xs"
              >
                <RotateCcw size={14} /> {t('player.retry')}
              </button>
              <button type="button" data-nav onClick={close} className="btn btn-ghost text-xs text-white">
                {t('player.close')}
              </button>
            </div>
          </div>
        ) : null}

        {/* Controles */}
        {mode === 'full' && !error ? (
          <div
            className={[
              'absolute inset-0 flex flex-col justify-between bg-gradient-to-t from-black/85 via-black/10 to-black/60 transition-opacity duration-300',
              showControls ? 'opacity-100' : 'opacity-0',
            ].join(' ')}
          >
            {/* Topo */}
            <div className="flex items-start justify-between p-5">
              <div className="flex items-center gap-3">
                {item?.logo ? (
                  <img src={item.logo} alt="" className="h-10 w-10 rounded-lg bg-white/10 object-contain p-1" />
                ) : null}
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-semibold text-white drop-shadow">{item?.title}</h2>
                    {isLive ? (
                      <span className="rounded bg-danger/90 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white">
                        {item?.isCatchup ? t('player.catchupPlaying') : t('player.live')}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-white/60">{item?.subtitle}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <IconButton label={t('player.mini')} onClick={() => setMode('mini')} icon={<Minimize size={18} />} />
                <IconButton label={t('player.close')} onClick={close} icon={<X size={20} />} />
              </div>
            </div>

            {/* Base */}
            <div className="space-y-3 p-5">
              {!isLive ? (
                <div className="flex items-center gap-3">
                  <span className="w-14 text-right text-xs tabular-nums text-white/70">{formatDuration(currentTime)}</span>
                  <input
                    aria-label={t('common.play')}
                    type="range"
                    min={0}
                    max={Math.max(1, totalDuration)}
                    step={1}
                    value={Math.min(currentTime, totalDuration || 1)}
                    onChange={(event) => seek(Number(event.target.value))}
                    className="range-accent h-1 w-full flex-1"
                  />
                  <span className="w-14 text-xs tabular-nums text-white/70">{formatDuration(totalDuration)}</span>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-white/60">
                  <span className="inline-flex h-2 w-2 animate-pulse rounded-full bg-danger" />
                  {t('player.live')}
                </div>
              )}

              <div className="flex items-center gap-2">
                <IconButton
                  label={playing ? t('player.pause') : t('player.play')}
                  onClick={togglePlay}
                  icon={playing ? <Pause size={22} /> : <Play size={22} />}
                  big
                />
                {hasNext ? (
                  <IconButton label={t('player.nextEpisode')} onClick={() => void playNext()} icon={<SkipForward size={19} />} />
                ) : null}
                <div className="group flex items-center gap-2">
                  <IconButton
                    label={muted ? t('player.unmute') : t('player.mute')}
                    onClick={toggleMute}
                    icon={muted || volume === 0 ? <VolumeX size={19} /> : <Volume2 size={19} />}
                  />
                  <input
                    aria-label={t('player.volume')}
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={muted ? 0 : volume}
                    onChange={(event) => setVolume(Number(event.target.value))}
                    className="range-accent h-1 w-0 cursor-pointer opacity-0 transition-all duration-200 group-hover:w-24 group-hover:opacity-100"
                  />
                </div>

                <div className="flex-1" />

                {audioTracks.length > 1 ? (
                  <TrackMenu
                    label={t('player.audio')}
                    options={audioTracks}
                    selected={selectedAudio}
                    onSelect={(index) => {
                      const hls = hlsRef.current
                      if (hls) {
                        hls.audioTrack = index
                        setSelectedAudio(index)
                      }
                    }}
                  />
                ) : null}

                {subtitleTracks.length ? (
                  <TrackMenu
                    label={t('player.subtitles')}
                    options={[{ id: -1, label: t('player.subtitlesOff') }, ...subtitleTracks]}
                    selected={selectedSubtitle}
                    onSelect={(index) => {
                      const hls = hlsRef.current
                      if (hls) {
                        hls.subtitleTrack = index
                        setSelectedSubtitle(index)
                      }
                    }}
                  />
                ) : null}

                {qualities.length > 1 ? (
                  <TrackMenu
                    label={t('player.quality')}
                    options={[{ id: -1, label: t('player.auto') }, ...qualities]}
                    selected={selectedQuality}
                    onSelect={(index) => {
                      const hls = hlsRef.current
                      if (hls) {
                        hls.currentLevel = index
                        setSelectedQuality(index)
                      }
                    }}
                  />
                ) : null}

                <IconButton label={t('player.pip')} onClick={togglePip} icon={<PictureInPicture2 size={19} />} />
                <IconButton
                  label={isFullscreen ? t('player.exitFullscreen') : t('player.fullscreen')}
                  onClick={() => void toggleFullscreen()}
                  icon={isFullscreen ? <Minimize size={19} /> : <Maximize size={19} />}
                />
              </div>
            </div>
          </div>
        ) : null}

        {/* Controles do mini player */}
        {mode === 'mini' ? (
          <div className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/90 to-transparent p-2">
            <IconButton
              label={playing ? t('player.pause') : t('player.play')}
              onClick={togglePlay}
              icon={playing ? <Pause size={16} /> : <Play size={16} />}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-medium text-white">{item?.title}</p>
              <p className="truncate text-[10px] text-white/50">{item?.subtitle}</p>
            </div>
            <IconButton label={t('player.pip')} onClick={togglePip} icon={<PictureInPicture2 size={15} />} />
            <IconButton label={t('player.expand')} onClick={() => setMode('full')} icon={<Maximize size={15} />} />
            <IconButton label={t('player.close')} onClick={close} icon={<X size={16} />} />
          </div>
        ) : null}

        {/* Controles do player encaixado (TV ao vivo em painel) */}
        {mode === 'docked' && !error ? (
          <>
            <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/80 via-black/30 to-transparent px-3 pb-8 pt-3">
              <div className="flex items-center gap-2">
                {item?.logo ? (
                  <img src={item.logo} alt="" className="h-7 w-7 shrink-0 rounded-md bg-white/10 object-contain p-0.5" />
                ) : null}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{item?.title}</p>
                  {item?.subtitle ? <p className="truncate text-[11px] text-white/55">{item.subtitle}</p> : null}
                </div>
                {item?.isLive ? (
                  <span className="ml-auto shrink-0 rounded bg-danger/90 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white">
                    {item?.isCatchup ? t('player.catchupPlaying') : t('player.live')}
                  </span>
                ) : null}
              </div>
            </div>

            {!playing && !loading ? (
              <div className="pointer-events-none absolute inset-0 grid place-items-center">
                <span className="rounded-full bg-black/55 p-4 text-white shadow-panel backdrop-blur">
                  <Play size={26} fill="currentColor" />
                </span>
              </div>
            ) : null}

            <div
              className={[
                'absolute inset-x-0 bottom-0 flex items-center gap-1.5 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-3 pb-3 pt-8 transition-opacity duration-300',
                showControls || !playing ? 'opacity-100' : 'opacity-0',
              ].join(' ')}
            >
              <IconButton
                label={playing ? t('player.pause') : t('player.play')}
                onClick={togglePlay}
                icon={playing ? <Pause size={17} /> : <Play size={17} />}
              />
              {soundBlocked ? (
                <button
                  type="button"
                  data-nav
                  onClick={() => {
                    const video = videoRef.current
                    if (video) video.muted = false
                    setMuted(false)
                    setSoundBlocked(false)
                  }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-2.5 py-1.5 text-[11px] font-semibold text-ink-950"
                >
                  <VolumeX size={13} /> {t('player.soundOn')}
                </button>
              ) : (
                <IconButton
                  label={muted ? t('player.unmute') : t('player.mute')}
                  onClick={toggleMute}
                  icon={muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                />
              )}
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={muted ? 0 : volume}
                onChange={(event) => setVolume(Number(event.target.value))}
                aria-label={t('player.volume')}
                className="range-accent hidden w-20 shrink-0 sm:block"
              />
              {!isLive ? (
                <span className="ml-1 hidden shrink-0 text-[11px] tabular-nums text-white/60 md:inline">
                  {formatDuration(currentTime)} / {formatDuration(totalDuration)}
                </span>
              ) : null}
              <div className="ml-auto flex items-center gap-1">
                <IconButton label={t('player.pip')} onClick={togglePip} icon={<PictureInPicture2 size={16} />} />
                <IconButton
                  label={isFullscreen ? t('player.exitFullscreen') : t('player.fullscreen')}
                  onClick={() => void toggleFullscreen()}
                  icon={isFullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
                />
                <IconButton label={t('player.close')} onClick={close} icon={<X size={17} />} />
              </div>
            </div>
          </>
        ) : null}
      </div>
  )

  return (
    <PlayerContext.Provider value={value}>
      {children}
      {mode === 'docked' && dock ? createPortal(surface, dock) : surface}

      {/* Com o Picture-in-Picture aberto, a janelinha do navegador mostra o
          vídeo em qualquer aba; este atalho traz a reprodução de volta. */}
      {pipActive ? (
        <button
          type="button"
          onClick={togglePip}
          className="fixed bottom-5 right-5 z-[80] flex items-center gap-2 rounded-full border border-white/15 bg-ink-800/95 px-4 py-2.5 text-xs font-semibold text-white shadow-panel backdrop-blur"
        >
          <PictureInPicture2 size={16} /> {t('player.pipBack')}
        </button>
      ) : null}
    </PlayerContext.Provider>
  )
}

function TrackMenu({
  label,
  options,
  selected,
  onSelect,
}: {
  label: string
  options: TrackOption[]
  selected: number
  onSelect: (index: number) => void
}) {
  const [open, setOpen] = useState(false)
  const active = options.find((option) => option.id === selected)
  return (
    <div className="relative">
      <button
        type="button"
        data-nav
        onClick={() => setOpen((prev) => !prev)}
        className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium text-white/80 hover:bg-white/10"
      >
        {label}
        {active ? <span className="max-w-[90px] truncate text-white/45">· {active.label}</span> : null}
        <ChevronDown size={13} />
      </button>
      {open ? (
        <div className="absolute bottom-full right-0 mb-2 max-h-64 w-48 overflow-auto rounded-xl border border-white/10 bg-black/90 p-1 shadow-xl backdrop-blur">
          {options.map((option) => (
            <button
              key={`${option.id}-${option.label}`}
              type="button"
              data-nav
              onClick={() => {
                onSelect(option.id)
                setOpen(false)
              }}
              className={[
                'block w-full truncate rounded-lg px-3 py-2 text-left text-xs',
                option.id === selected ? 'bg-accent/20 text-accent' : 'text-white/75 hover:bg-white/10',
              ].join(' ')}
            >
              {option.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

export function usePlayer(): PlayerContextValue {
  const context = useContext(PlayerContext)
  if (!context) throw new Error('usePlayer precisa estar dentro de PlayerProvider')
  return context
}
