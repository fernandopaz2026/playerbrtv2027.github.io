import { ArrowLeft, Clock, Film, Heart, Play, Star } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { PageHeader } from '../components/layout/PageHeader'
import { EmptyState } from '../components/ui/EmptyState'
import { useT } from '../i18n/useT'
import { formatDuration, prettyGroup } from '../lib/format'
import { movieToMedia } from '../lib/streams'
import { isResumable } from '../lib/history'
import { clientFromPlaylist } from '../lib/xtream'
import { useLibrary } from '../store/library'
import { usePlayer } from '../store/player'

export function MovieDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const t = useT()
  const { movies, playlists, history, isFavorite, toggleFavorite, settings } = useLibrary()
  const { play } = usePlayer()
  const [details, setDetails] = useState<{ plot?: string; durationSecs?: number }>({})
  const [loadingDetails, setLoadingDetails] = useState(false)

  const movie = movies.find((item) => item.id === id)
  const playlist = playlists.find((item) => item.id === movie?.playlistId)
  const historyEntry = movie ? history.find((entry) => entry.key === `movie:${movie.id}`) : undefined
  const resumeAt = historyEntry && isResumable(historyEntry) ? historyEntry.position : 0

  useEffect(() => {
    let cancelled = false
    if (!movie || !playlist || playlist.type !== 'xtream' || !movie.xtreamId) return
    if (movie.plot) return
    setLoadingDetails(true)
    const client = clientFromPlaylist(playlist, {
      proxyEnabled: settings.proxyEnabled,
      proxyUrl: settings.proxyUrl,
    })
    void client
      .vodInfo(movie.xtreamId)
      .then((info) => {
        if (!cancelled) setDetails({ plot: info.plot, durationSecs: info.durationSecs })
      })
      .finally(() => {
        if (!cancelled) setLoadingDetails(false)
      })
    return () => {
      cancelled = true
    }
  }, [movie, playlist, settings.proxyEnabled, settings.proxyUrl])

  if (!movie || !playlist) {
    return (
      <EmptyState
        icon={<Film size={20} />}
        title={t('movies.empty')}
        text={t('movies.emptyText')}
        action={
          <button type="button" data-nav className="btn btn-ghost text-xs" onClick={() => navigate('/movies')}>
            {t('common.back')}
          </button>
        }
      />
    )
  }

  const plot = movie.plot || details.plot
  const duration = movie.durationSecs || details.durationSecs

  return (
    <div>
      <PageHeader
        title={movie.name}
        actions={
          <button type="button" data-nav className="btn btn-ghost text-xs" onClick={() => navigate(-1)}>
            <ArrowLeft size={14} /> {t('common.back')}
          </button>
        }
      />

      <div className="relative overflow-hidden rounded-3xl border border-ink-600/60">
        {movie.poster ? (
          <div
            className="absolute inset-0 scale-110 bg-cover bg-center opacity-25 blur-2xl"
            style={{ backgroundImage: `url(${movie.poster})` }}
          />
        ) : null}
        <div className="relative z-10 flex flex-col gap-6 p-6 md:flex-row md:p-8">
          <div className="mx-auto w-44 shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-ink-800 shadow-panel md:mx-0 md:w-52">
            {movie.poster ? (
              <img src={movie.poster} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
            ) : (
              <div className="flex aspect-[2/3] items-center justify-center text-4xl font-bold text-white/15">
                {movie.name.slice(0, 1)}
              </div>
            )}
          </div>

          <div className="flex min-w-0 flex-1 flex-col">
            <h2 className="text-2xl font-bold tracking-tight text-white md:text-3xl">{movie.name}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              {movie.year ? <span>{movie.year}</span> : null}
              {movie.rating ? (
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <Star size={12} fill="currentColor" /> {movie.rating.toFixed(1)}
                </span>
              ) : null}
              {duration ? (
                <span className="inline-flex items-center gap-1">
                  <Clock size={12} /> {formatDuration(duration)}
                </span>
              ) : null}
              <span>{prettyGroup(movie.group)}</span>
              <span className="rounded bg-ink-700/70 px-1.5 py-0.5">{playlist.name}</span>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                data-nav
                data-nav-priority="first"
                className="btn btn-primary"
                onClick={() => play(movieToMedia({ ...movie, durationSecs: duration }, playlist), { position: resumeAt })}
              >
                <Play size={16} fill="currentColor" />
                {resumeAt ? `${t('continue.resume')} · ${formatDuration(resumeAt)}` : t('common.watch')}
              </button>
              {resumeAt ? (
                <button
                  type="button"
                  data-nav
                  className="btn btn-ghost"
                  onClick={() => play(movieToMedia({ ...movie, durationSecs: duration }, playlist), { position: 0 })}
                >
                  {t('continue.restart')}
                </button>
              ) : null}
              <button
                type="button"
                data-nav
                className="btn btn-ghost"
                onClick={() =>
                  void toggleFavorite({
                    kind: 'movie',
                    refId: movie.id,
                    playlistId: movie.playlistId,
                    name: movie.name,
                    artwork: movie.poster,
                    subtitle: movie.year ? String(movie.year) : movie.group,
                  })
                }
              >
                <Heart size={15} fill={isFavorite('movie', movie.id) ? 'currentColor' : 'none'} />
                {isFavorite('movie', movie.id) ? t('common.unfavorite') : t('common.favorite')}
              </button>
            </div>

            <div className="mt-6">
              <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted">{t('movies.plot')}</h3>
              <p className="max-w-3xl text-sm leading-relaxed text-white/80">
                {loadingDetails ? t('common.loading') : plot || t('movies.noPlot')}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
