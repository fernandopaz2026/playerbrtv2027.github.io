import { ArrowRight, Clapperboard, Film, Play, Plus, Radio, Tv } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import { Link, useNavigate, useOutletContext } from 'react-router-dom'
import type { ShellContext } from '../components/layout/AppShell'
import { PageHeader } from '../components/layout/PageHeader'
import { ChannelTile, PosterCard } from '../components/ui/MediaCards'
import { NavCard } from '../components/ui/NavCard'
import { SectionRow } from '../components/ui/SectionRow'
import { useT } from '../i18n/useT'
import { isAdultText } from '../lib/format'
import { isResumable } from '../lib/history'
import { channelToMedia, historyToMedia, movieToMedia } from '../lib/streams'
import { epgKeyForChannel } from '../lib/xmltv'
import { useLibrary } from '../store/library'
import { usePlayer } from '../store/player'

export function Home() {
  const {
    playlists,
    channels,
    movies,
    series,
    favorites,
    history,
    epgNow,
    isFavorite,
    toggleFavorite,
    adultVisible,
  } = useLibrary()
  const { play } = usePlayer()
  const t = useT()
  const navigate = useNavigate()
  const { openAddPlaylist } = useOutletContext<ShellContext>()

  const visible = (group?: string) => adultVisible || !isAdultText(group)

  const continueItems = useMemo(() => history.filter(isResumable).slice(0, 10), [history])

  const recentChannels = useMemo(
    () => history.filter((entry) => entry.kind === 'channel').slice(0, 8),
    [history],
  )

  const nowOn = useMemo(() => {
    const rows: Array<{ channelId: string; nowTitle: string; channel: (typeof channels)[number] }> = []
    for (const channel of channels) {
      if (!visible(channel.group)) continue
      const info = epgNow.get(`${channel.playlistId}|${epgKeyForChannel(channel)}`)
      if (info?.current) rows.push({ channelId: channel.id, nowTitle: info.current.title, channel })
      if (rows.length >= 12) break
    }
    return rows
  }, [channels, epgNow, adultVisible])

  const recentMovies = useMemo(() => movies.filter((m) => visible(m.group)).slice(0, 18), [movies, adultVisible])
  const availableSeries = useMemo(() => series.filter((s) => visible(s.group)).slice(0, 18), [series, adultVisible])
  const favoriteItems = favorites.slice(0, 12)
  const totalChannels = channels.filter((c) => visible(c.group)).length
  const totalMovies = movies.filter((m) => visible(m.group)).length
  const totalSeries = series.filter((s) => visible(s.group)).length

  if (!playlists.length) {
    return (
      <div className="flex min-h-[75vh] items-center justify-center">
        <div className="surface-soft w-full max-w-2xl overflow-hidden rounded-3xl p-8 text-center animate-slide-up">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-accent/15 text-accent">
            <Tv size={30} />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">{t('home.welcomeTitle')}</h1>
          <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-muted">{t('home.welcomeText')}</p>
          <div className="mt-6 flex flex-col items-center gap-3">
            <button type="button" data-nav data-nav-priority="first" onClick={openAddPlaylist} className="btn btn-primary px-6 py-3">
              <Plus size={17} /> {t('home.welcomeCta')}
            </button>
            <p className="text-xs text-white/35">{t('home.welcomeNote')}</p>
          </div>

          <div className="mt-8 grid gap-3 border-t border-ink-600/60 pt-6 text-left sm:grid-cols-3">
            {[
              { icon: <Radio size={16} />, title: t('live.title'), text: 'Canais por categoria, busca e favoritos.' },
              { icon: <Film size={16} />, title: t('movies.title'), text: 'Pôsteres, sinopse e retomada de onde parou.' },
              { icon: <Clapperboard size={16} />, title: t('series.title'), text: 'Temporadas e episódios organizados.' },
            ].map((item) => (
              <div key={item.title} className="rounded-xl bg-ink-950/50 p-3">
                <div className="mb-1.5 flex items-center gap-2 text-accent">
                  {item.icon}
                  <span className="text-xs font-semibold text-white">{item.title}</span>
                </div>
                <p className="text-[11px] leading-relaxed text-muted">{item.text}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title={t('nav.home')}
        subtitle={`${totalChannels} ${t('home.totalChannels')} · ${totalMovies} ${t('home.totalMovies')} · ${totalSeries} ${t('home.totalSeries')}`}
        actions={
          <>
            {playlists.length > 1 ? (
              <select
                data-nav
                aria-label={t('playlist.chooseList')}
                className="rounded-xl border border-ink-600 bg-ink-900 px-3 py-2 text-xs text-white"
                onChange={(event) => {
                  const playlist = playlists.find((p) => p.id === event.target.value)
                  if (!playlist) return
                  const first = channels.find((c) => c.playlistId === playlist.id)
                  if (first) play(channelToMedia(first, playlist))
                }}
              >
                <option value="">{t('playlist.chooseList')}</option>
                {playlists.map((playlist) => (
                  <option key={playlist.id} value={playlist.id}>
                    {playlist.name}
                  </option>
                ))}
              </select>
            ) : null}
            <Link to="/live" data-nav className="btn btn-primary text-xs">
              <Play size={14} /> {t('nav.live')}
            </Link>
          </>
        }
      />

      {continueItems.length ? (
        <SectionRow
          title={t('home.continue')}
          action={
            <Link to="/continue" data-nav className="text-xs font-medium text-accent hover:underline">
              {t('common.seeAll')} <ArrowRight size={12} className="inline" />
            </Link>
          }
        >
          {continueItems.map((entry, index) => {
            const progress = entry.duration ? entry.position / entry.duration : 0
            return (
              <div key={entry.key} className="w-[150px] shrink-0 sm:w-[170px]">
                <PosterCard
                  title={entry.title}
                  subtitle={entry.subtitle}
                  artwork={entry.artwork}
                  progress={progress}
                  badge={entry.kind === 'episode' ? t('common.episode') : undefined}
                  priority={index === 0}
                  onActivate={() => play(historyToMedia(entry), { position: entry.position })}
                  kindLabel={entry.title}
                />
              </div>
            )
          })}
        </SectionRow>
      ) : null}

      {recentChannels.length ? (
        <SectionRow title={t('home.recentChannels')}>
          {recentChannels.map((entry) => {
            const channel = channels.find((c) => c.id === entry.refId)
            const epg = channel ? epgNow.get(`${channel.playlistId}|${epgKeyForChannel(channel)}`) : undefined
            return (
              <div key={entry.key} className="w-[260px] shrink-0">
                <ChannelTile
                  name={entry.title}
                  logo={entry.artwork}
                  nowTitle={epg?.current?.title}
                  onActivate={() => play(historyToMedia(entry))}
                />
              </div>
            )
          })}
        </SectionRow>
      ) : null}

      {nowOn.length ? (
        <SectionRow title={t('home.nowOn')}>
          {nowOn.map((row) => (
            <div key={row.channel.id} className="w-[260px] shrink-0">
              <ChannelTile
                name={row.channel.name}
                logo={row.channel.logo}
                nowTitle={row.nowTitle}
                number={row.channel.num ? String(row.channel.num) : undefined}
                favorite={isFavorite('channel', row.channel.id)}
                onToggleFavorite={() =>
                  void toggleFavorite({
                    kind: 'channel',
                    refId: row.channel.id,
                    playlistId: row.channel.playlistId,
                    name: row.channel.name,
                    artwork: row.channel.logo,
                    subtitle: row.channel.group,
                  })
                }
                onActivate={() => {
                  const playlist = playlists.find((p) => p.id === row.channel.playlistId)
                  if (playlist) play(channelToMedia(row.channel, playlist, row.nowTitle))
                }}
              />
            </div>
          ))}
        </SectionRow>
      ) : null}

      {favoriteItems.length ? (
        <SectionRow
          title={t('home.favorites')}
          action={
            <Link to="/favorites" data-nav className="text-xs font-medium text-accent hover:underline">
              {t('common.seeAll')} <ArrowRight size={12} className="inline" />
            </Link>
          }
        >
          {favoriteItems.map((favorite) => (
            <div key={favorite.key} className="w-[130px] shrink-0 sm:w-[150px]">
              <PosterCard
                title={favorite.name}
                subtitle={favorite.subtitle}
                artwork={favorite.artwork}
                onActivate={() => {
                  const playlist = playlists.find((p) => p.id === favorite.playlistId)
                  if (!playlist) return
                  if (favorite.kind === 'channel') {
                    const channel = channels.find((c) => c.id === favorite.refId)
                    if (channel) play(channelToMedia(channel, playlist))
                  } else if (favorite.kind === 'movie') {
                    const movie = movies.find((m) => m.id === favorite.refId)
                    if (movie) play(movieToMedia(movie, playlist))
                  }
                }}
                onToggleFavorite={() => void toggleFavorite(favorite)}
                favorite
              />
            </div>
          ))}
        </SectionRow>
      ) : null}

      {recentMovies.length ? (
        <SectionRow
          title={t('home.moviesRecent')}
          action={
            <Link to="/movies" data-nav className="text-xs font-medium text-accent hover:underline">
              {t('common.seeAll')} <ArrowRight size={12} className="inline" />
            </Link>
          }
        >
          {recentMovies.map((movie) => {
            const playlist = playlists.find((p) => p.id === movie.playlistId)
            return (
              <div key={movie.id} className="w-[130px] shrink-0 sm:w-[150px]">
                <PosterCard
                  title={movie.name}
                  subtitle={movie.year ? String(movie.year) : undefined}
                  artwork={movie.poster}
                  favorite={isFavorite('movie', movie.id)}
                  onToggleFavorite={() =>
                    void toggleFavorite({
                      kind: 'movie',
                      refId: movie.id,
                      playlistId: movie.playlistId,
                      name: movie.name,
                      artwork: movie.poster,
                      subtitle: movie.year ? String(movie.year) : movie.group,
                    })
                  }
                  onActivate={() => {
                    if (playlist) play(movieToMedia(movie, playlist))
                  }}
                />
              </div>
            )
          })}
        </SectionRow>
      ) : null}

      {availableSeries.length ? (
        <SectionRow
          title={t('home.seriesAvailable')}
          action={
            <Link to="/series" data-nav className="text-xs font-medium text-accent hover:underline">
              {t('common.seeAll')} <ArrowRight size={12} className="inline" />
            </Link>
          }
        >
          {availableSeries.map((item) => (
            <div key={item.id} className="w-[130px] shrink-0 sm:w-[150px]">
              <PosterCard
                title={item.name}
                subtitle={item.episodeCount ? `${item.episodeCount} ${t('common.episodes')}` : undefined}
                artwork={item.poster}
                favorite={isFavorite('series', item.id)}
                onToggleFavorite={() =>
                  void toggleFavorite({
                    kind: 'series',
                    refId: item.id,
                    playlistId: item.playlistId,
                    name: item.name,
                    artwork: item.poster,
                    subtitle: item.group,
                  })
                }
                onActivate={() => navigate(`/series/${item.id}`)}
              />
            </div>
          ))}
        </SectionRow>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <QuickLink to="/live" navigate={navigate} icon={<Tv size={17} />} title={t('nav.live')} subtitle={`${totalChannels} ${t('common.channels')}`} />
        <QuickLink to="/movies" navigate={navigate} icon={<Film size={17} />} title={t('nav.movies')} subtitle={`${totalMovies} ${t('common.movies')}`} />
        <QuickLink
          to="/series"
          navigate={navigate}
          icon={<Clapperboard size={17} />}
          title={t('nav.series')}
          subtitle={`${totalSeries} ${t('common.series')}`}
        />
        <QuickLink
          to="/epg"
          navigate={navigate}
          icon={<Radio size={17} />}
          title={t('nav.epg')}
          subtitle={epgNow.size ? `${epgNow.size} canais com guia` : t('common.noInfo')}
        />
      </div>
    </div>
  )
}

function QuickLink({
  to,
  navigate,
  icon,
  title,
  subtitle,
}: {
  to: string
  navigate: (path: string) => void
  icon: ReactNode
  title: string
  subtitle: string
}) {
  return (
    <NavCard
      onActivate={() => navigate(to)}
      className="nav-card flex items-center gap-3 rounded-xl border border-ink-600/60 bg-ink-800/60 p-4 transition hover:border-accent/40"
    >
      <span className="nav-shell rounded-xl bg-accent/10 p-2.5 text-accent">{icon}</span>
      <div>
        <p className="text-sm font-semibold text-white">{title}</p>
        <p className="text-xs text-muted">{subtitle}</p>
      </div>
    </NavCard>
  )
}
