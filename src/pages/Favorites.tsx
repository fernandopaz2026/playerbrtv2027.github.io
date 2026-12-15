import { Heart } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '../components/layout/PageHeader'
import { EmptyState } from '../components/ui/EmptyState'
import { ChannelTile, PosterCard } from '../components/ui/MediaCards'
import { useT } from '../i18n/useT'
import { channelToMedia } from '../lib/streams'
import { epgKeyForChannel } from '../lib/xmltv'
import { useLibrary } from '../store/library'
import { usePlayer } from '../store/player'

type Filter = 'all' | 'channel' | 'movie' | 'series'

export function Favorites() {
  const { favorites, channels, movies, series, playlists, isFavorite, toggleFavorite, removeFavorite, epgNow } = useLibrary()
  const { play } = usePlayer()
  const t = useT()
  const navigate = useNavigate()
  const [filter, setFilter] = useState<Filter>('all')

  const filtered = useMemo(
    () => favorites.filter((favorite) => filter === 'all' || favorite.kind === filter),
    [favorites, filter],
  )

  const openFavorite = (kind: string, refId: string, playlistId: string) => {
    const playlist = playlists.find((p) => p.id === playlistId)
    if (!playlist) return
    if (kind === 'channel') {
      const channel = channels.find((c) => c.id === refId)
      if (channel) play(channelToMedia(channel, playlist))
    } else if (kind === 'movie') {
      navigate(`/movies/${refId}`)
    } else if (kind === 'series') {
      navigate(`/series/${refId}`)
    }
  }

  const tabs: Array<{ value: Filter; label: string; count: number }> = [
    { value: 'all', label: t('common.all'), count: favorites.length },
    { value: 'channel', label: t('favorites.channels'), count: favorites.filter((f) => f.kind === 'channel').length },
    { value: 'movie', label: t('favorites.movies'), count: favorites.filter((f) => f.kind === 'movie').length },
    { value: 'series', label: t('favorites.series'), count: favorites.filter((f) => f.kind === 'series').length },
  ]

  const channelFavorites = filtered.filter((f) => f.kind === 'channel')
  const posterFavorites = filtered.filter((f) => f.kind !== 'channel')

  return (
    <div>
      <PageHeader title={t('favorites.title')} subtitle={`${favorites.length} ${t('common.results')}`}>
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((tab) => (
            <button
              key={tab.value}
              type="button"
              data-nav
              onClick={() => setFilter(tab.value)}
              className={[
                'rounded-full border px-3.5 py-1.5 text-xs transition',
                filter === tab.value
                  ? 'border-danger/50 bg-danger/15 font-semibold text-danger'
                  : 'border-ink-600 text-muted hover:bg-ink-800 hover:text-white',
              ].join(' ')}
            >
              {tab.label} <span className="text-white/30">{tab.count}</span>
            </button>
          ))}
        </div>
      </PageHeader>

      {!filtered.length ? (
        <EmptyState
          icon={<Heart size={20} />}
          title={t('favorites.empty')}
          text={t('favorites.emptyText')}
          action={
            <button type="button" data-nav className="btn btn-ghost text-xs" onClick={() => navigate('/live')}>
              {t('nav.live')}
            </button>
          }
        />
      ) : (
        <div className="space-y-8">
          {channelFavorites.length ? (
            <div>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">{t('favorites.channels')}</h2>
              <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                {channelFavorites.map((favorite) => {
                  const channel = channels.find((c) => c.id === favorite.refId)
                  const info = channel ? epgNow.get(`${favorite.playlistId}|${epgKeyForChannel(channel)}`) : undefined
                  return (
                    <ChannelTile
                      key={favorite.key}
                      name={favorite.name}
                      logo={favorite.artwork}
                      nowTitle={info?.current?.title}
                      favorite={isFavorite('channel', favorite.refId)}
                      onToggleFavorite={() => void removeFavorite(favorite.key)}
                      onActivate={() => openFavorite('channel', favorite.refId, favorite.playlistId)}
                    />
                  )
                })}
              </div>
            </div>
          ) : null}

          {posterFavorites.length ? (
            <div>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted">
                {t('favorites.movies')} & {t('favorites.series')}
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7">
                {posterFavorites.map((favorite) => {
                  const movie = movies.find((m) => m.id === favorite.refId)
                  const seriesItem = series.find((s) => s.id === favorite.refId)
                  return (
                    <PosterCard
                      key={favorite.key}
                      title={favorite.name}
                      subtitle={
                        movie?.year
                          ? String(movie.year)
                          : seriesItem?.episodeCount
                            ? t('series.episodesCount', { count: seriesItem.episodeCount })
                            : favorite.subtitle
                      }
                      artwork={favorite.artwork}
                      favorite
                      onToggleFavorite={() => void toggleFavorite(favorite)}
                      onActivate={() => openFavorite(favorite.kind, favorite.refId, favorite.playlistId)}
                    />
                  )
                })}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}
