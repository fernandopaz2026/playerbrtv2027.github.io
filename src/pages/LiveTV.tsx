import { CalendarClock, Heart, Radio, Search, Tv2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CategoryRail, CategoryChip } from '../components/ui/CategoryRail'
import { EmptyState } from '../components/ui/EmptyState'
import { useT } from '../i18n/useT'
import { formatTime, isAdultText, prettyGroup } from '../lib/format'
import { channelHasCatchup, channelToMedia } from '../lib/streams'
import { epgKeyForChannel } from '../lib/xmltv'
import { matchesQuery, useLibrary } from '../store/library'
import { usePlayer } from '../store/player'
import type { Channel } from '../types'

/**
 * TV ao vivo em três painéis, como nos players de Smart TV:
 *
 *   1. listas + categorias (com contagem);
 *   2. lista de canais da categoria (número, logo, nome e o que está passando);
 *   3. o player, encaixado no painel da direita (tela cheia em um clique).
 *
 * A separação em painéis é o que deixa claro onde está cada coisa: você escolhe
 * a categoria, vê os canais daquela categoria e assiste sem sair da tela.
 */
export function LiveTV() {
  const { channels, playlists, epgNow, favorites, isFavorite, toggleFavorite, adultVisible } = useLibrary()
  const { play, setDock, setMode, mode, item: nowPlaying } = usePlayer()
  const t = useT()
  const navigate = useNavigate()

  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<string | null>(null)
  const [playlistFilter, setPlaylistFilter] = useState<string | null>(null)
  const [onlyFavorites, setOnlyFavorites] = useState(false)

  const dockRef = useRef<HTMLDivElement | null>(null)
  const modeRef = useRef(mode)
  modeRef.current = mode
  const itemRef = useRef(nowPlaying)
  itemRef.current = nowPlaying

  // O player é desenhado dentro deste painel no modo "docked".
  useEffect(() => {
    setDock(dockRef.current)
    return () => setDock(null)
  }, [setDock])

  // Voltando para a TV ao vivo com um canal no mini player, ele volta ao painel.
  useEffect(() => {
    if (modeRef.current === 'mini' && itemRef.current?.kind === 'channel') setMode('docked')
  }, [setMode])

  // Sair da tela não pode deixar a reprodução presa num painel que não existe:
  // o vídeo continua no mini player.
  useEffect(
    () => () => {
      if (modeRef.current === 'docked') setMode('mini')
    },
    [setMode],
  )

  const favoriteIds = useMemo(
    () => new Set(favorites.filter((favorite) => favorite.kind === 'channel').map((favorite) => favorite.refId)),
    [favorites],
  )

  const visibleChannels = useMemo(
    () => channels.filter((channel) => adultVisible || !isAdultText(channel.group)),
    [channels, adultVisible],
  )

  /** Canais da lista escolhida (ou de todas). */
  const scopedChannels = useMemo(
    () => (playlistFilter ? visibleChannels.filter((channel) => channel.playlistId === playlistFilter) : visibleChannels),
    [visibleChannels, playlistFilter],
  )

  const groups = useMemo(() => {
    const counts = new Map<string, number>()
    for (const channel of scopedChannels) {
      const key = prettyGroup(channel.group)
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'))
      .map(([name, count]) => ({ name, count }))
  }, [scopedChannels])

  // Uma categoria que sumiu (troca de lista) não deve continuar filtrando.
  useEffect(() => {
    if (group && !groups.some((item) => item.name === group)) setGroup(null)
  }, [group, groups])

  const filtered = useMemo(
    () =>
      scopedChannels
        .filter((channel) => {
          if (group && prettyGroup(channel.group) !== group) return false
          if (onlyFavorites && !favoriteIds.has(channel.id)) return false
          return matchesQuery(query, channel.name, channel.group)
        })
        .sort((a, b) => (a.num ?? 99999) - (b.num ?? 99999) || a.name.localeCompare(b.name, 'pt-BR')),
    [scopedChannels, group, onlyFavorites, favoriteIds, query],
  )

  const epgFor = useCallback(
    (channel: Channel) => epgNow.get(`${channel.playlistId}|${epgKeyForChannel(channel)}`),
    [epgNow],
  )

  const playChannel = useCallback(
    (channel: Channel) => {
      const playlist = playlists.find((item) => item.id === channel.playlistId)
      if (!playlist) return
      const info = epgFor(channel)
      play(channelToMedia(channel, playlist, info?.current?.title), { mode: 'docked' })
    },
    [epgFor, play, playlists],
  )

  const playingChannel = useMemo(
    () => (nowPlaying ? channels.find((channel) => channel.id === nowPlaying.id) ?? null : null),
    [channels, nowPlaying],
  )
  const playingInfo = playingChannel ? epgFor(playingChannel) : undefined
  const playingPlaylist = playingChannel
    ? playlists.find((item) => item.id === playingChannel.playlistId)
    : undefined
  const playingCatchup = Boolean(playingChannel && playingPlaylist && channelHasCatchup(playingPlaylist, playingChannel))

  if (!channels.length) {
    return (
      <EmptyState icon={<Tv2 size={20} />} title={t('live.noChannels')} text={t('live.noChannelsText')} />
    )
  }

  return (
    <div className="flex min-h-0 flex-col gap-4 lg:h-[calc(100dvh-4rem)] lg:flex-row">
      {/* Mobile: categorias em faixa horizontal */}
      <div className="no-scrollbar order-1 flex gap-1.5 overflow-x-auto pb-1 lg:hidden">
        <CategoryChip
          label={t('common.all')}
          count={scopedChannels.length}
          active={!group && !onlyFavorites}
          onClick={() => setGroup(null)}
        />
        {groups.map((item) => (
          <CategoryChip
            key={item.name}
            label={item.name}
            count={item.count}
            active={group === item.name}
            onClick={() => setGroup(item.name)}
          />
        ))}
      </div>

      {/* Painel 1 — listas e categorias */}
      <CategoryRail
        className="order-4 hidden lg:order-1 lg:flex lg:w-[232px] lg:shrink-0"
        title={t('live.playlists')}
        subtitle={
          playlistFilter
            ? playlists.find((item) => item.id === playlistFilter)?.name ?? t('common.allPlaylists')
            : t('common.allPlaylists')
        }
        extra={
          playlists.length > 1 ? (
            <select
              data-nav
              value={playlistFilter ?? ''}
              onChange={(event) => {
                setPlaylistFilter(event.target.value || null)
                setGroup(null)
              }}
              aria-label={t('live.playlists')}
              className="w-full rounded-lg border border-ink-600 bg-ink-800 px-2 py-1.5 text-xs text-white outline-none focus:border-accent/60"
            >
              <option value="">{t('common.allPlaylists')}</option>
              {playlists.map((playlist) => (
                <option key={playlist.id} value={playlist.id}>
                  {playlist.name}
                </option>
              ))}
            </select>
          ) : null
        }
        items={groups}
        active={group}
        onSelect={(name) => {
          setGroup(name)
          setOnlyFavorites(false)
        }}
        allLabel={t('live.allChannels')}
        allCount={scopedChannels.length}
      />

      {/* Painel 2 — canais */}
      <section className="order-3 flex min-h-0 flex-col rounded-2xl border border-ink-600/60 bg-ink-900/40 lg:order-2 lg:w-[336px] lg:shrink-0">
        <div className="shrink-0 space-y-2 border-b border-ink-600/50 p-3">
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              data-nav
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('live.searchChannel')}
              aria-label={t('live.searchChannel')}
              className="w-full rounded-xl border border-ink-600 bg-ink-900/80 py-2 pl-9 pr-3 text-sm text-white placeholder:text-white/30 outline-none focus:border-accent/60 focus:ring-2 focus:ring-accent/20"
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-[11px] uppercase tracking-wider text-white/30">
              {group ?? t('live.allChannels')} · {filtered.length}
            </p>
            <button
              type="button"
              data-nav
              onClick={() => setOnlyFavorites((prev) => !prev)}
              className={[
                'inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold transition',
                onlyFavorites
                  ? 'border-danger/50 bg-danger/10 text-danger'
                  : 'border-ink-600 text-white/50 hover:text-white',
              ].join(' ')}
            >
              <Heart size={12} fill={onlyFavorites ? 'currentColor' : 'none'} /> {t('nav.favorites')}
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {filtered.length ? (
            filtered.map((channel) => (
              <ChannelRow
                key={channel.id}
                channel={channel}
                nowTitle={epgFor(channel)?.current?.title}
                nextTitle={epgFor(channel)?.next?.title}
                active={nowPlaying?.id === channel.id}
                favorite={isFavorite('channel', channel.id)}
                onToggleFavorite={() =>
                  void toggleFavorite({
                    kind: 'channel',
                    refId: channel.id,
                    playlistId: channel.playlistId,
                    name: channel.name,
                    artwork: channel.logo,
                    subtitle: channel.group,
                  })
                }
                onActivate={() => playChannel(channel)}
              />
            ))
          ) : (
            <EmptyState icon={<Radio size={20} />} title={t('common.empty')} text={t('live.noChannelsText')} compact />
          )}
        </div>
      </section>

      {/* Painel 3 — player encaixado */}
      <section className="order-2 flex min-h-0 flex-1 flex-col gap-3 lg:order-3">
        <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-2xl border border-ink-600/70 bg-black shadow-panel">
          <div ref={dockRef} className="h-full w-full" />
          {mode !== 'docked' ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
              <span className="rounded-full bg-ink-800 p-4 text-white/40">
                <Tv2 size={26} />
              </span>
              <p className="text-sm font-semibold text-white/70">{t('live.selectChannel')}</p>
              <p className="max-w-xs text-xs leading-relaxed text-white/35">{t('live.selectChannelText')}</p>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-ink-600/60 bg-ink-900/50 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">
              {playingChannel?.name ?? t('live.selectChannel')}
            </p>
            <p className="truncate text-[11px] text-white/45">
              {playingInfo?.current
                ? `${t('common.now')}: ${playingInfo.current.title}`
                : playingChannel
                  ? prettyGroup(playingChannel.group)
                  : t('live.nowOn')}
              {playingInfo?.next ? ` · ${t('common.next')}: ${playingInfo.next.title}` : ''}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              data-nav
              onClick={() => navigate('/epg')}
              className="btn btn-ghost px-3 py-2 text-xs"
              title={playingCatchup ? t('live.catchupHint') : t('live.catchupUnavailable')}
            >
              <CalendarClock size={14} /> {t('live.catchup')}
            </button>
            {playingChannel ? (
              <button
                type="button"
                data-nav
                onClick={() =>
                  void toggleFavorite({
                    kind: 'channel',
                    refId: playingChannel.id,
                    playlistId: playingChannel.playlistId,
                    name: playingChannel.name,
                    artwork: playingChannel.logo,
                    subtitle: playingChannel.group,
                  })
                }
                className={[
                  'btn px-3 py-2 text-xs',
                  isFavorite('channel', playingChannel.id) ? 'btn-danger' : 'btn-ghost',
                ].join(' ')}
              >
                <Heart size={14} fill={isFavorite('channel', playingChannel.id) ? 'currentColor' : 'none'} />
                {isFavorite('channel', playingChannel.id) ? t('common.unfavorite') : t('common.favorite')}
              </button>
            ) : null}
          </div>
        </div>

        {/* Programação do canal — o que está passando e o que vem depois */}
        <div className="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-ink-600/60 bg-ink-900/40 p-4">
          {playingInfo?.current ? (
            <div className="space-y-4">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/30">{t('common.now')}</p>
                <p className="mt-1 text-sm font-semibold text-white">{playingInfo.current.title}</p>
                <p className="text-[11px] text-accent-soft">
                  {formatTime(playingInfo.current.start)} – {formatTime(playingInfo.current.stop)}
                </p>
                {playingInfo.current.desc ? (
                  <p className="mt-2 text-xs leading-relaxed text-white/50">{playingInfo.current.desc}</p>
                ) : null}
              </div>
              {playingInfo.next ? (
                <div className="border-t border-ink-600/50 pt-3">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/30">{t('common.next')}</p>
                  <p className="mt-1 text-sm font-medium text-white/85">{playingInfo.next.title}</p>
                  <p className="text-[11px] text-white/40">
                    {formatTime(playingInfo.next.start)} – {formatTime(playingInfo.next.stop)}
                  </p>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
              <p className="text-xs font-medium text-white/45">
                {playingChannel ? t('common.noInfo') : t('live.nowOn')}
              </p>
              <p className="max-w-xs text-[11px] leading-relaxed text-white/30">
                {playingChannel ? t('epg.noEpgText') : t('live.selectChannelText')}
              </p>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}

function ChannelRow({
  channel,
  nowTitle,
  nextTitle,
  active,
  favorite,
  onToggleFavorite,
  onActivate,
}: {
  channel: Channel
  nowTitle?: string
  nextTitle?: string
  active: boolean
  favorite: boolean
  onToggleFavorite: () => void
  onActivate: () => void
}) {
  return (
    <div
      data-nav
      role="button"
      tabIndex={0}
      onClick={onActivate}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          onActivate()
        }
      }}
      className={[
        'group mb-1 flex w-full cursor-pointer items-center gap-3 rounded-xl border px-2.5 py-2 text-left transition',
        active ? 'border-accent/50 bg-ink-700' : 'border-transparent hover:bg-ink-800',
      ].join(' ')}
    >
      <span className="w-9 shrink-0 text-right font-mono text-[11px] tabular-nums text-white/30">
        {channel.num ?? '—'}
      </span>

      <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-white/5">
        {channel.logo ? (
          <img
            src={channel.logo}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-full w-full object-contain p-1"
            onError={(event) => {
              ;(event.currentTarget as HTMLImageElement).style.visibility = 'hidden'
            }}
          />
        ) : (
          <span className="text-[11px] font-bold text-white/35">{initials(channel.name)}</span>
        )}
      </span>

      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold text-white/90">{channel.name}</span>
        <span className="block truncate text-[11px] text-white/40">
          {nowTitle ?? prettyGroup(channel.group)}
          {nextTitle ? ` · ${nextTitle}` : ''}
        </span>
      </span>

      <button
        type="button"
        data-nav
        aria-label={favorite ? 'Remover dos favoritos' : 'Favoritar'}
        onClick={(event) => {
          event.stopPropagation()
          onToggleFavorite()
        }}
        onKeyDown={(event) => event.stopPropagation()}
        className={[
          'shrink-0 rounded-full p-1.5 transition',
          favorite
            ? 'text-danger'
            : 'text-white/25 opacity-0 hover:text-white group-hover:opacity-100 focus:opacity-100',
        ].join(' ')}
      >
        <Heart size={14} fill={favorite ? 'currentColor' : 'none'} />
      </button>
    </div>
  )
}

function initials(value: string): string {
  return value
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}
