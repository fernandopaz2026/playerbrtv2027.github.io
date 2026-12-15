import { Clapperboard, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import type { ShellContext } from '../components/layout/AppShell'
import { PageHeader } from '../components/layout/PageHeader'
import { CategoryChip, CategoryRail } from '../components/ui/CategoryRail'
import { EmptyState } from '../components/ui/EmptyState'
import { PosterCard } from '../components/ui/MediaCards'
import { useT } from '../i18n/useT'
import { isAdultText, prettyGroup } from '../lib/format'
import { matchesQuery, useLibrary } from '../store/library'

const PAGE_SIZE = 120
const ALL = '__all__'

/** Séries na mesma organização de dois painéis: categorias à esquerda, pôsteres à direita. */
export function SeriesPage() {
  const { series, playlists, isFavorite, toggleFavorite, adultVisible } = useLibrary()
  const t = useT()
  const navigate = useNavigate()
  const { openAddPlaylist } = useOutletContext<ShellContext>()
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState(ALL)
  const [limit, setLimit] = useState(PAGE_SIZE)

  const visible = useMemo(() => series.filter((item) => adultVisible || !isAdultText(item.group)), [series, adultVisible])

  const groups = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of visible) {
      const key = prettyGroup(item.group)
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'))
      .map(([name, count]) => ({ name, count }))
  }, [visible])

  const filtered = useMemo(
    () =>
      visible
        .filter((item) => (group === ALL ? true : prettyGroup(item.group) === group))
        .filter((item) => matchesQuery(query, item.name, item.group))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    [visible, group, query],
  )

  const selectGroup = (name: string) => {
    setGroup(name)
    setLimit(PAGE_SIZE)
  }

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
      <CategoryRail
        className="hidden lg:sticky lg:top-0 lg:flex lg:max-h-[calc(100dvh-4rem)] lg:w-[236px] lg:shrink-0"
        title={t('common.categories')}
        subtitle={
          playlists.length > 1
            ? t('home.multiPlaylist', { count: playlists.length })
            : playlists[0]?.name
        }
        items={groups}
        active={group === ALL ? null : group}
        onSelect={(name) => selectGroup(name ?? ALL)}
        allLabel={t('common.all')}
        allCount={visible.length}
      />

      <div className="min-w-0 flex-1">
        <PageHeader
          title={t('series.title')}
          subtitle={t('series.subtitle', { count: filtered.length })}
          actions={
            <div className="relative">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                data-nav
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value)
                  setLimit(PAGE_SIZE)
                }}
                placeholder={t('common.searchPlaceholder')}
                aria-label={t('common.search')}
                className="w-56 rounded-xl border border-ink-600 bg-ink-900/80 py-2 pl-9 pr-3 text-sm text-white placeholder:text-white/30 outline-none focus:border-accent/60 focus:ring-2 focus:ring-accent/20 lg:w-72"
              />
            </div>
          }
        >
          {groups.length ? (
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1 lg:hidden">
              <CategoryChip label={t('common.all')} count={visible.length} active={group === ALL} onClick={() => selectGroup(ALL)} />
              {groups.map((item) => (
                <CategoryChip
                  key={item.name}
                  label={item.name}
                  count={item.count}
                  active={group === item.name}
                  onClick={() => selectGroup(item.name)}
                />
              ))}
            </div>
          ) : null}
        </PageHeader>

        {filtered.length ? (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {filtered.slice(0, limit).map((item, index) => {
                const playlist = playlists.find((p) => p.id === item.playlistId)
                return (
                  <PosterCard
                    key={item.id}
                    title={item.name}
                    subtitle={
                      item.episodeCount ? t('series.episodesCount', { count: item.episodeCount }) : playlist?.name
                    }
                    artwork={item.poster}
                    priority={index === 0}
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
                )
              })}
            </div>
            {limit < filtered.length ? (
              <div className="mt-6 flex justify-center">
                <button type="button" data-nav className="btn btn-ghost" onClick={() => setLimit((prev) => prev + PAGE_SIZE)}>
                  {t('common.seeAll')} ({filtered.length - limit})
                </button>
              </div>
            ) : null}
          </>
        ) : (
          <EmptyState
            icon={<Clapperboard size={20} />}
            title={t('series.empty')}
            text={t('series.emptyText')}
            action={
              !playlists.length ? (
                <button type="button" data-nav className="btn btn-primary text-xs" onClick={openAddPlaylist}>
                  {t('playlist.add')}
                </button>
              ) : null
            }
          />
        )}
      </div>
    </div>
  )
}
