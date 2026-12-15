import { ArrowLeft, Clapperboard, Heart, Loader2, Play, RefreshCw, Star } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { PageHeader } from '../components/layout/PageHeader'
import { EmptyState } from '../components/ui/EmptyState'
import { useT } from '../i18n/useT'
import { formatDuration, prettyGroup } from '../lib/format'
import { episodeToMedia } from '../lib/streams'
import { isResumable } from '../lib/history'
import { useLibrary } from '../store/library'
import { usePlayer } from '../store/player'

export function SeriesDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const t = useT()
  const { series, playlists, history, isFavorite, toggleFavorite, episodesBySeries, ensureSeriesEpisodes } = useLibrary()
  const { play } = usePlayer()

  const item = series.find((entry) => entry.id === id)
  const playlist = playlists.find((entry) => entry.id === item?.playlistId)
  const [season, setSeason] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [detailsNote, setDetailsNote] = useState('')

  const episodes = item ? episodesBySeries[item.id] : undefined

  const load = async () => {
    if (!item) return
    setLoading(true)
    setError('')
    try {
      const list = await ensureSeriesEpisodes(item)
      if (!list.length) setError(t('series.noEpisodes'))
      setDetailsNote('')
      const firstSeason = list[0]?.season ?? 1
      setSeason((prev) => (prev && list.some((ep) => ep.season === prev) ? prev : firstSeason))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('series.episodesError'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id])

  const seasons = useMemo(() => {
    if (!episodes?.length) return []
    return Array.from(new Set(episodes.map((ep) => ep.season))).sort((a, b) => a - b)
  }, [episodes])

  const seasonEpisodes = useMemo(
    () => (episodes ?? []).filter((ep) => ep.season === (season ?? 1)).sort((a, b) => a.episode - b.episode),
    [episodes, season],
  )

  const lastWatched = useMemo(() => {
    if (!item) return undefined
    return history.find((entry) => entry.seriesId === item.id && isResumable(entry))
  }, [history, item])

  if (!item || !playlist) {
    return (
      <EmptyState
        icon={<Clapperboard size={20} />}
        title={t('series.empty')}
        text={t('series.emptyText')}
        action={
          <button type="button" data-nav className="btn btn-ghost text-xs" onClick={() => navigate('/series')}>
            {t('common.back')}
          </button>
        }
      />
    )
  }

  const resumeEpisode = lastWatched
    ? episodes?.find((ep) => ep.id === lastWatched.refId) ?? seasonEpisodes[0]
    : seasonEpisodes[0]

  return (
    <div>
      <PageHeader
        title={item.name}
        actions={
          <button type="button" data-nav className="btn btn-ghost text-xs" onClick={() => navigate(-1)}>
            <ArrowLeft size={14} /> {t('common.back')}
          </button>
        }
      />

      <div className="relative mb-6 overflow-hidden rounded-3xl border border-ink-600/60">
        {item.poster ? (
          <div
            className="absolute inset-0 scale-110 bg-cover bg-center opacity-20 blur-2xl"
            style={{ backgroundImage: `url(${item.poster})` }}
          />
        ) : null}
        <div className="relative z-10 flex flex-col gap-5 p-6 md:flex-row md:p-8">
          <div className="mx-auto w-36 shrink-0 overflow-hidden rounded-2xl border border-white/10 md:mx-0 md:w-44">
            {item.poster ? (
              <img src={item.poster} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
            ) : (
              <div className="flex aspect-[2/3] items-center justify-center bg-ink-800 text-4xl font-bold text-white/15">
                {item.name.slice(0, 1)}
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-2xl font-bold tracking-tight text-white md:text-3xl">{item.name}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              {item.year ? <span>{item.year}</span> : null}
              {item.rating ? (
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <Star size={12} fill="currentColor" /> {item.rating.toFixed(1)}
                </span>
              ) : null}
              <span>{prettyGroup(item.group)}</span>
              {item.episodeCount ? <span>{t('series.episodesCount', { count: item.episodeCount })}</span> : null}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {resumeEpisode ? (
                <button
                  type="button"
                  data-nav
                  data-nav-priority="first"
                  className="btn btn-primary"
                  onClick={() =>
                    play(
                      episodeToMedia(resumeEpisode, item.name, item.id, playlist, item.poster),
                      { position: resumeEpisode.id === lastWatched?.refId ? lastWatched?.position ?? 0 : 0 },
                    )
                  }
                >
                  <Play size={16} fill="currentColor" />
                  {lastWatched?.position && lastWatched.position > 30
                    ? `${t('continue.resume')} · T${lastWatched.season} E${lastWatched.episode}`
                    : t('common.watch')}
                </button>
              ) : null}
              <button
                type="button"
                data-nav
                className="btn btn-ghost"
                onClick={() =>
                  void toggleFavorite({
                    kind: 'series',
                    refId: item.id,
                    playlistId: item.playlistId,
                    name: item.name,
                    artwork: item.poster,
                    subtitle: item.group,
                  })
                }
              >
                <Heart size={15} fill={isFavorite('series', item.id) ? 'currentColor' : 'none'} />
                {isFavorite('series', item.id) ? t('common.unfavorite') : t('common.favorite')}
              </button>
              <button type="button" data-nav className="btn btn-ghost" onClick={() => void load()}>
                <RefreshCw size={14} /> {t('common.refresh')}
              </button>
            </div>
            <div className="mt-5 max-w-3xl">
              <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted">{t('series.about')}</h3>
              <p className="text-sm leading-relaxed text-white/75">
                {item.plot || detailsNote || (loading ? t('common.loading') : t('common.noPlot'))}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Temporadas */}
      {seasons.length ? (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted">{t('series.seasons')}</span>
          {seasons.map((value) => (
            <button
              key={value}
              type="button"
              data-nav
              onClick={() => setSeason(value)}
              className={[
                'rounded-full border px-3.5 py-1.5 text-xs font-medium transition',
                season === value
                  ? 'border-accent/60 bg-accent/15 text-accent'
                  : 'border-ink-600 text-muted hover:bg-ink-800 hover:text-white',
              ].join(' ')}
            >
              {t('common.season')} {value}
            </button>
          ))}
          <span className="ml-auto text-xs text-muted">
            {episodes?.length ? t('series.episodesCount', { count: episodes.length }) : null}
          </span>
        </div>
      ) : null}

      {/* Episódios */}
      {loading && !episodes?.length ? (
        <div className="flex items-center gap-3 rounded-2xl border border-ink-600/60 bg-ink-900/40 p-6 text-sm text-muted">
          <Loader2 size={16} className="animate-spin text-accent" /> {t('series.loadingEpisodes')}
        </div>
      ) : seasonEpisodes.length ? (
        <div className="divide-y divide-ink-600/60 overflow-hidden rounded-2xl border border-ink-600/60 bg-ink-900/40">
          {seasonEpisodes.map((episode) => {
            const watched = history.find((entry) => entry.key === `episode:${episode.id}`)
            const progress = watched?.duration ? watched.position / watched.duration : 0
            return (
              <button
                key={episode.id}
                type="button"
                data-nav
                onClick={() =>
                  play(episodeToMedia(episode, item.name, item.id, playlist, item.poster), {
                    position: watched && watched.position > 30 ? watched.position : 0,
                  })
                }
                className="group flex w-full items-center gap-4 px-4 py-3 text-left transition hover:bg-ink-800/70 focus:bg-ink-800"
              >
                <span className="w-12 shrink-0 text-center">
                  <span className="block text-[10px] uppercase tracking-wide text-muted">E</span>
                  <span className="text-lg font-bold tabular-nums text-white/80">{episode.episode}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-white">
                    {episode.title || `${t('common.episode')} ${episode.episode}`}
                  </span>
                  <span className="mt-0.5 flex items-center gap-2 text-[11px] text-muted">
                    T{episode.season} · E{episode.episode}
                    {episode.durationSecs ? ` · ${formatDuration(episode.durationSecs)}` : ''}
                    {progress > 0.02 ? ` · ${Math.round(progress * 100)}%` : ''}
                  </span>
                  {progress > 0.02 ? (
                    <span className="mt-1.5 block h-1 w-40 overflow-hidden rounded-full bg-white/10">
                      <span className="block h-full bg-accent" style={{ width: `${Math.min(100, progress * 100)}%` }} />
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 rounded-full bg-white/5 p-2 text-accent transition group-hover:bg-accent group-hover:text-ink-950">
                  <Play size={15} fill="currentColor" />
                </span>
              </button>
            )
          })}
        </div>
      ) : error ? (
        <EmptyState
          icon={<Clapperboard size={20} />}
          title={t('series.episodesError')}
          text={error}
          compact
          action={
            <button type="button" data-nav className="btn btn-ghost text-xs" onClick={() => void load()}>
              <RefreshCw size={14} /> {t('common.retry')}
            </button>
          }
        />
      ) : (
        <EmptyState icon={<Clapperboard size={20} />} title={t('series.noEpisodes')} compact />
      )}
    </div>
  )
}
