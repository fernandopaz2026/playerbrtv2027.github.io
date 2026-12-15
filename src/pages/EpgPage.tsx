import { CalendarClock, ChevronLeft, ChevronRight, Loader2, Play, RefreshCw, Search, Tv } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PageHeader } from '../components/layout/PageHeader'
import { EmptyState } from '../components/ui/EmptyState'
import { Modal } from '../components/ui/Modal'
import { useT } from '../i18n/useT'
import { formatTime, isAdultText, prettyGroup } from '../lib/format'
import { buildCatchupUrl, channelHasCatchup, channelToMedia } from '../lib/streams'
import { epgKeyForChannel } from '../lib/xmltv'
import { matchesQuery, useLibrary } from '../store/library'
import { usePlayer } from '../store/player'
import type { Channel, EpgProgram, Playlist } from '../types'

const PX_PER_MINUTE = 2.4
const ROW_HEIGHT = 64
const LEFT_WIDTH = 200
const DAY_MS = 24 * 3600_000

/**
 * Guia de programação.
 *
 * A grade vem exclusivamente do EPG informado pelo provedor (XMLTV). Quando não
 * há EPG, a tela explica como configurar — nada é inventado.
 */
export function EpgPage() {
  const { playlists, channels, loadEpg, loadEpgWindow, adultVisible, settings } = useLibrary()
  const { play } = usePlayer()
  const t = useT()
  const [offset, setOffset] = useState(0)
  const [programs, setPrograms] = useState<EpgProgram[]>([])
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [selected, setSelected] = useState<{ channel: Channel; program: EpgProgram } | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)

  const dayStart = useMemo(() => {
    const date = new Date()
    date.setHours(0, 0, 0, 0)
    return date.getTime() + offset * DAY_MS
  }, [offset])

  const epgSyncStamp = playlists.map((p) => p.epgLastSyncAt ?? 0).join(',')

  const fetchWindow = useCallback(async () => {
    const ids = playlists.map((p) => p.id)
    if (!ids.length) {
      setPrograms([])
      return
    }
    setLoading(true)
    try {
      const rows = await loadEpgWindow(ids, dayStart - 2 * 3600_000, dayStart + DAY_MS + 2 * 3600_000)
      setPrograms(rows)
    } finally {
      setLoading(false)
    }
  }, [dayStart, loadEpgWindow, playlists])

  useEffect(() => {
    void fetchWindow()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayStart, epgSyncStamp, playlists.length])

  const byChannel = useMemo(() => {
    const map = new Map<string, EpgProgram[]>()
    for (const program of programs) {
      const key = `${program.playlistId}|${program.channelKey}`
      const list = map.get(key)
      if (list) list.push(program)
      else map.set(key, [program])
    }
    for (const list of map.values()) list.sort((a, b) => a.start - b.start)
    return map
  }, [programs])

  const rows = useMemo(() => {
    const result: Array<{
      channel: Channel
      playlist: Playlist
      programs: EpgProgram[]
    }> = []
    for (const channel of channels) {
      if (!adultVisible && isAdultText(channel.group)) continue
      if (!matchesQuery(query, channel.name, channel.group)) continue
      const playlist = playlists.find((p) => p.id === channel.playlistId)
      if (!playlist) continue
      const list = byChannel.get(`${channel.playlistId}|${epgKeyForChannel(channel)}`) ?? []
      if (!list.length && !showAll) continue
      result.push({ channel, playlist, programs: list })
    }
    return result.sort((a, b) => (a.channel.num ?? 99999) - (b.channel.num ?? 99999) || a.channel.name.localeCompare(b.channel.name, 'pt-BR')).slice(0, 200)
  }, [adultVisible, byChannel, channels, playlists, query, showAll])

  // Abre o guia já no horário atual (em vez de começar à meia-noite).
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const element = scrollRef.current
      if (!element) return
      if (offset !== 0) {
        element.scrollLeft = 0
        return
      }
      const minutes = (Date.now() - dayStart) / 60_000
      element.scrollLeft = Math.max(0, LEFT_WIDTH + minutes * PX_PER_MINUTE - 280)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [dayStart, offset, loading, rows.length])

  const hasAnyEpg = playlists.some((p) => Boolean(p.epgProgramCount) || Boolean(p.epgLastSyncAt))
  const withEpgUrl = playlists.filter((p) => p.epgUrl || p.type === 'xtream')
  const now = Date.now()
  const timelineWidth = (DAY_MS / 60_000) * PX_PER_MINUTE

  const loadAll = async () => {
    for (const playlist of withEpgUrl) {
      await loadEpg(playlist.id)
    }
  }

  return (
    <div>
      <PageHeader
        title={t('epg.title')}
        subtitle={t('epg.mapped', {
          mapped: rows.filter((row) => row.programs.length).length,
          total: channels.length,
        })}
        actions={
          <>
            <div className="relative">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                data-nav
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('common.searchPlaceholder')}
                aria-label={t('common.search')}
                className="w-52 rounded-xl border border-ink-600 bg-ink-900/80 py-2 pl-9 pr-3 text-sm text-white placeholder:text-white/30 outline-none focus:border-accent/60 focus:ring-2 focus:ring-accent/20 lg:w-64"
              />
            </div>
            {withEpgUrl.length ? (
              <button type="button" data-nav className="btn btn-ghost text-xs" onClick={() => void loadAll()}>
                <RefreshCw size={14} /> EPG
              </button>
            ) : null}
          </>
        }
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-ink-600 bg-ink-900/70 p-1">
            <button
              type="button"
              data-nav
              aria-label={t('common.back')}
              onClick={() => setOffset((prev) => Math.max(0, prev - 1))}
              disabled={offset === 0}
              className="rounded-lg p-1.5 text-muted transition hover:text-white disabled:opacity-30"
            >
              <ChevronLeft size={15} />
            </button>
            {[
              { value: 0, label: t('common.today') },
              { value: 1, label: t('common.tomorrow') },
            ].map((day) => (
              <button
                key={day.value}
                type="button"
                data-nav
                onClick={() => setOffset(day.value)}
                className={[
                  'rounded-lg px-3 py-1.5 text-xs font-medium transition',
                  offset === day.value ? 'bg-accent/15 text-accent' : 'text-muted hover:text-white',
                ].join(' ')}
              >
                {day.label}
              </button>
            ))}
            <button
              type="button"
              data-nav
              aria-label={t('common.next')}
              onClick={() => setOffset((prev) => Math.min(2, prev + 1))}
              disabled={offset === 2}
              className="rounded-lg p-1.5 text-muted transition hover:text-white disabled:opacity-30"
            >
              <ChevronRight size={15} />
            </button>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-muted">
            <input
              type="checkbox"
              checked={showAll}
              onChange={(event) => setShowAll(event.target.checked)}
              className="h-3.5 w-3.5 rounded border-ink-600 bg-ink-900 accent-[rgb(var(--c-accent))]"
            />
            {t('epg.unmapped')}
          </label>

          <span className="ml-auto text-xs text-muted">
            {loading ? (
              <span className="inline-flex items-center gap-1.5">
                <Loader2 size={13} className="animate-spin" /> {t('epg.loading')}
              </span>
            ) : (
              `${rows.length} ${t('common.channels')}`
            )}
          </span>
        </div>
      </PageHeader>

      {!hasAnyEpg && !loading ? (
        <EmptyState
          icon={<CalendarClock size={20} />}
          title={t('epg.noEpg')}
          text={t('epg.noEpgText')}
          action={
            withEpgUrl.length ? (
              <button type="button" data-nav className="btn btn-primary text-xs" onClick={() => void loadAll()}>
                <RefreshCw size={14} /> {t('epg.addEpg')}
              </button>
            ) : null
          }
        />
      ) : rows.length ? (
        <div className="overflow-hidden rounded-2xl border border-ink-600/60 bg-ink-900/40">
          <div ref={scrollRef} className="max-h-[calc(100vh-260px)] overflow-auto">
            <div style={{ width: LEFT_WIDTH + timelineWidth }} className="relative min-w-full">
              {/* Cabeçalho com horas */}
              <div className="sticky top-0 z-30 flex h-9 border-b border-ink-600/70 bg-ink-900/95 backdrop-blur">
                <div
                  className="sticky left-0 z-10 flex shrink-0 items-center border-r border-ink-600/70 bg-ink-900/95 px-3 text-[10px] font-semibold uppercase tracking-wider text-muted"
                  style={{ width: LEFT_WIDTH }}
                >
                  {t('epg.channel')}
                </div>
                <div className="relative flex-1">
                  {Array.from({ length: 24 }).map((_, hour) => (
                    <div
                      key={hour}
                      className="absolute top-0 h-full border-l border-ink-600/40 pl-1.5 text-[10px] text-muted"
                      style={{ left: hour * 60 * PX_PER_MINUTE }}
                    >
                      {formatTime(dayStart + hour * 3600_000, settings.language)}
                    </div>
                  ))}
                </div>
              </div>

              {/* Linhas de canais */}
              {rows.map((row) => {
                const catchup = channelHasCatchup(row.playlist, row.channel)
                return (
                  <div key={row.channel.id} className="flex border-b border-ink-600/40" style={{ height: ROW_HEIGHT }}>
                    <div
                      className="sticky left-0 z-20 flex shrink-0 items-center gap-2 border-r border-ink-600/70 bg-ink-900 px-2"
                      style={{ width: LEFT_WIDTH }}
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded bg-ink-800">
                        {row.channel.logo ? (
                          <img src={row.channel.logo} alt="" loading="lazy" className="h-full w-full object-contain p-0.5" />
                        ) : (
                          <Tv size={13} className="text-white/30" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-medium text-white">{row.channel.name}</p>
                        <p className="truncate text-[10px] text-muted">{prettyGroup(row.channel.group)}</p>
                      </div>
                    </div>

                    <div className="relative flex-1">
                      {/* Grade de horas */}
                      {Array.from({ length: 24 }).map((_, hour) => (
                        <div
                          key={hour}
                          className="absolute top-0 h-full border-l border-ink-600/25"
                          style={{ left: hour * 60 * PX_PER_MINUTE }}
                        />
                      ))}
                      {row.programs.map((program) => {
                        const start = Math.max(program.start, dayStart)
                        const end = Math.min(program.stop, dayStart + DAY_MS)
                        const left = ((start - dayStart) / 60_000) * PX_PER_MINUTE
                        const width = Math.max(24, ((end - start) / 60_000) * PX_PER_MINUTE - 2)
                        const live = program.start <= now && program.stop > now && offset === 0
                        return (
                          <button
                            key={program.id}
                            type="button"
                            data-nav
                            onClick={() => setSelected({ channel: row.channel, program })}
                            title={`${program.title} · ${formatTime(program.start, settings.language)}`}
                            className={[
                              'absolute top-1.5 flex flex-col overflow-hidden rounded-md border px-1.5 py-1 text-left transition',
                              live
                                ? 'border-accent/60 bg-accent/20 text-white'
                                : catchup
                                  ? 'border-ink-600/70 bg-ink-800/80 text-white/85 hover:border-accent/40'
                                  : 'border-ink-600/50 bg-ink-800/50 text-white/70 hover:border-ink-600',
                            ].join(' ')}
                            style={{ left, width, height: ROW_HEIGHT - 12 }}
                          >
                            <span className="truncate text-[11px] font-medium leading-tight">{program.title}</span>
                            <span className="truncate text-[10px] text-white/40">
                              {formatTime(program.start, settings.language)} – {formatTime(program.stop, settings.language)}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )
              })}

              {/* Linha do horário atual */}
              {offset === 0 ? (
                <div
                  className="pointer-events-none absolute bottom-0 top-9 z-10 w-px bg-danger/80"
                  style={{ left: LEFT_WIDTH + ((now - dayStart) / 60_000) * PX_PER_MINUTE }}
                >
                  <span className="absolute -left-[3px] top-0 h-1.5 w-1.5 rounded-full bg-danger" />
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : (
        <EmptyState
          icon={<CalendarClock size={20} />}
          title={t('common.noInfo')}
          text={t('epg.noEpgText')}
          compact
        />
      )}

      <ProgramModal
        selected={selected}
        onClose={() => setSelected(null)}
        onPlayLive={(channel, playlist) => {
          setSelected(null)
          play(channelToMedia(channel, playlist))
        }}
        onPlayCatchup={(url, channel, program) => {
          setSelected(null)
          play({
            kind: 'channel',
            id: `${channel.id}:catchup:${program.start}`,
            playlistId: channel.playlistId,
            title: channel.name,
            subtitle: program.title,
            artwork: channel.logo,
            streamUrl: url,
            isLive: false,
            isCatchup: true,
          })
        }}
      />
    </div>
  )
}

function ProgramModal({
  selected,
  onClose,
  onPlayLive,
  onPlayCatchup,
}: {
  selected: { channel: Channel; program: EpgProgram } | null
  onClose: () => void
  onPlayLive: (channel: Channel, playlist: Playlist) => void
  onPlayCatchup: (url: string, channel: Channel, program: EpgProgram) => void
}) {
  const { playlists } = useLibrary()
  const t = useT()
  const { settings } = useLibrary()
  if (!selected) return null
  const playlist = playlists.find((p) => p.id === selected.channel.playlistId)
  const catchupSupported = playlist ? channelHasCatchup(playlist, selected.channel) : false
  const durationMinutes = Math.round((selected.program.stop - selected.program.start) / 60_000)
  const catchupUrl =
    playlist && catchupSupported
      ? buildCatchupUrl({
          playlist,
          channel: selected.channel,
          start: new Date(selected.program.start),
          durationMinutes: Math.min(240, Math.max(1, durationMinutes)),
        })
      : null
  const isPast = selected.program.stop < Date.now()
  const isLive = selected.program.start <= Date.now() && selected.program.stop > Date.now()

  return (
    <Modal
      open
      onClose={onClose}
      title={selected.program.title}
      subtitle={`${selected.channel.name} · ${formatTime(selected.program.start, settings.language)} – ${formatTime(
        selected.program.stop,
        settings.language,
      )}`}
      footer={
        <>
          {playlist && isLive ? (
            <button type="button" data-nav className="btn btn-primary" onClick={() => onPlayLive(selected.channel, playlist)}>
              <Play size={15} fill="currentColor" /> {t('common.watch')}
            </button>
          ) : null}
          {playlist && catchupUrl && isPast ? (
            <button
              type="button"
              data-nav
              className="btn btn-primary"
              onClick={() => onPlayCatchup(catchupUrl, selected.channel, selected.program)}
            >
              <Play size={15} fill="currentColor" /> {t('epg.watchCatchup')}
            </button>
          ) : null}
          <button type="button" data-nav className="btn btn-ghost" onClick={onClose}>
            {t('common.close')}
          </button>
        </>
      }
    >
      <div className="space-y-3">
        {selected.program.category ? (
          <span className="inline-block rounded-full bg-ink-700 px-2.5 py-1 text-[11px] text-white/70">
            {selected.program.category}
          </span>
        ) : null}
        <p className="text-sm leading-relaxed text-white/80">
          {selected.program.desc || t('epg.noDescription')}
        </p>
        {isPast && !catchupSupported ? (
          <p className="rounded-xl border border-amber-400/25 bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-200">
            {t('epg.catchupUnavailable')}
          </p>
        ) : null}
        {isPast && catchupSupported && !catchupUrl ? (
          <p className="rounded-xl border border-amber-400/25 bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-200">
            {t('epg.catchupUnavailable')}
          </p>
        ) : null}
      </div>
    </Modal>
  )
}
