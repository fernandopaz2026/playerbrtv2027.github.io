import {
  Database,
  HardDrive,
  Info,
  KeyRound,
  Languages,
  ListVideo,
  Lock,
  MonitorPlay,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  Wifi,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useOutletContext } from 'react-router-dom'
import type { ShellContext } from '../components/layout/AppShell'
import { PageHeader } from '../components/layout/PageHeader'
import { AddPlaylistModal } from '../components/playlists/AddPlaylistModal'
import { Field, Input, Select, SettingsCard, Toggle } from '../components/ui/Field'
import { Modal } from '../components/ui/Modal'
import { useT } from '../i18n/useT'
import { languages } from '../i18n'
import { formatBytes, formatDateTime } from '../lib/format'
import { checkProxy } from '../lib/fetcher'
import { isValidPin } from '../lib/pin'
import { useLibrary } from '../store/library'
import type { Playlist, ThemeName } from '../types'

export function SettingsPage() {
  const {
    settings,
    playlists,
    updateSettings,
    syncPlaylist,
    syncing,
    deletePlaylist,
    loadEpg,
    clearHistoryAll,
    wipeData,
    askPin,
    setPin,
    disablePin,
    pushToast,
  } = useLibrary()
  const { openAddPlaylist } = useOutletContext<ShellContext>()
  const t = useT()

  const [editing, setEditing] = useState<Playlist | null>(null)
  const [deleting, setDeleting] = useState<Playlist | null>(null)
  const [confirmWipe, setConfirmWipe] = useState(false)
  const [pinModal, setPinModal] = useState(false)
  const [pinA, setPinA] = useState('')
  const [pinB, setPinB] = useState('')
  const [pinError, setPinError] = useState('')
  const [proxyTesting, setProxyTesting] = useState(false)
  const [storage, setStorage] = useState<{ used?: number; quota?: number }>({})

  // Recalcula o uso de armazenamento quando o conteúdo local muda.
  useEffect(() => {
    void (async () => {
      try {
        const estimate = await navigator.storage.estimate()
        setStorage({ used: estimate.usage, quota: estimate.quota })
      } catch {
        setStorage({})
      }
    })()
  }, [playlists.length, playlists.map((p) => p.counts.channels).join(',')])

  const savePin = async () => {
    if (!isValidPin(pinA)) {
      setPinError(t('settings.parentalInvalid'))
      return
    }
    if (pinA !== pinB) {
      setPinError(t('settings.parentalMismatch'))
      return
    }
    await setPin(pinA)
    setPinModal(false)
    setPinA('')
    setPinB('')
    setPinError('')
    pushToast('success', t('settings.parentalOn'))
  }

  const testProxy = async () => {
    setProxyTesting(true)
    const ok = await checkProxy(settings.proxyUrl)
    setProxyTesting(false)
    pushToast(
      ok ? 'success' : 'error',
      ok ? t('settings.proxyOk', { url: settings.proxyUrl }) : t('settings.proxyFail'),
    )
  }

  const handleWipe = async () => {
    if (settings.parentalEnabled) {
      const ok = await askPin()
      if (!ok) return
    }
    await wipeData()
    setConfirmWipe(false)
  }

  const handleDisablePin = async () => {
    const ok = await askPin()
    if (!ok) return
    await disablePin()
    pushToast('success', t('settings.parentalOff'))
  }

  const themes: Array<{ value: ThemeName; label: string; colors: [string, string] }> = [
    { value: 'graphite', label: t('settings.theme.graphite'), colors: ['#05070c', '#3b82f6'] },
    { value: 'deepblue', label: t('settings.theme.deepblue'), colors: ['#04080f', '#38bdf8'] },
    { value: 'emerald', label: t('settings.theme.emerald'), colors: ['#040a09', '#34d399'] },
  ]

  return (
    <div>
      <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />

      <div className="grid gap-4 xl:grid-cols-2">
        {/* Playlists */}
        <SettingsCard
          title={t('settings.playlists')}
          description={t('settings.playlistsDesc')}
          icon={<ListVideo size={16} />}
        >
          <div className="space-y-2.5">
            {playlists.map((playlist) => (
              <div key={playlist.id} className="rounded-xl border border-ink-600/60 bg-ink-950/40 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-semibold text-white">
                      <span className="truncate">{playlist.name}</span>
                      <span className="rounded bg-ink-700 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-white/60">
                        {playlist.type === 'm3u' ? 'M3U' : 'Xtream'}
                      </span>
                      <StatusDot status={playlist.status} label={t(`playlist.status.${playlist.status}`)} />
                    </p>
                    <p className="mt-1 text-[11px] text-muted">
                      {t('settings.playlistCounts', {
                        channels: playlist.counts.channels,
                        movies: playlist.counts.movies,
                        series: playlist.counts.series,
                      })}
                    </p>
                    <p className="text-[11px] text-white/35">
                      {playlist.lastSyncAt
                        ? t('settings.lastSync', { when: formatDateTime(playlist.lastSyncAt, settings.language) })
                        : t('settings.neverSynced')}
                      {playlist.epgProgramCount ? ` · EPG: ${playlist.epgProgramCount}` : ''}
                      {playlist.expiresAt
                        ? ` · ${t('playlist.expires', { date: formatDateTime(playlist.expiresAt * 1000, settings.language) })}`
                        : ''}
                    </p>
                    {playlist.error ? (
                      <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-danger">{playlist.error}</p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <MiniButton
                      label={t('common.refresh')}
                      icon={<RefreshCw size={13} className={syncing.includes(playlist.id) ? 'animate-spin' : ''} />}
                      onClick={() => void syncPlaylist(playlist.id)}
                    />
                    <MiniButton
                      label="EPG"
                      icon={<RefreshCw size={13} />}
                      onClick={() => void loadEpg(playlist.id)}
                    />
                    <MiniButton label={t('common.edit')} icon={<Pencil size={13} />} onClick={() => setEditing(playlist)} />
                    <MiniButton
                      label={t('common.delete')}
                      icon={<Trash2 size={13} />}
                      danger
                      onClick={() => setDeleting(playlist)}
                    />
                  </div>
                </div>
              </div>
            ))}

            {!playlists.length ? <p className="py-3 text-sm text-muted">{t('settings.emptyPlaylists')}</p> : null}

            <button type="button" data-nav onClick={openAddPlaylist} className="btn btn-ghost w-full text-xs">
              <Plus size={14} /> {t('settings.addPlaylist')}
            </button>
          </div>
        </SettingsCard>

        {/* Aparência */}
        <SettingsCard
          title={t('settings.appearance')}
          description={t('settings.subtitle')}
          icon={<Palette size={16} />}
        >
          <div className="space-y-3 py-1">
            <Field label={t('settings.language')}>
              <div className="relative">
                <Languages size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <Select
                  data-nav
                  value={settings.language}
                  onChange={(event) => void updateSettings({ language: event.target.value as typeof settings.language })}
                  className="pl-9"
                >
                  {languages.map((language) => (
                    <option key={language.value} value={language.value}>
                      {language.label}
                    </option>
                  ))}
                </Select>
              </div>
            </Field>

            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{t('settings.theme')}</p>
              <div className="grid grid-cols-3 gap-2">
                {themes.map((theme) => (
                  <button
                    key={theme.value}
                    type="button"
                    data-nav
                    onClick={() => void updateSettings({ theme: theme.value })}
                    className={[
                      'flex flex-col items-center gap-1.5 rounded-xl border p-2.5 text-[11px] transition',
                      settings.theme === theme.value
                        ? 'border-accent/60 bg-accent/10 text-white'
                        : 'border-ink-600 text-muted hover:bg-ink-800',
                    ].join(' ')}
                  >
                    <span
                      className="h-6 w-full rounded-md"
                      style={{ background: `linear-gradient(120deg, ${theme.colors[0]}, ${theme.colors[1]})` }}
                    />
                    {theme.label}
                  </button>
                ))}
              </div>
            </div>

            <Toggle
              label={t('settings.reduceMotion')}
              checked={settings.reduceMotion}
              onChange={(value) => void updateSettings({ reduceMotion: value })}
            />
            <Toggle
              label={t('settings.showKeyHints')}
              description={t('settings.keyboardDesc')}
              checked={settings.showKeyHints}
              onChange={(value) => void updateSettings({ showKeyHints: value })}
            />
          </div>
        </SettingsCard>

        {/* Reprodução */}
        <SettingsCard title={t('settings.playback')} icon={<MonitorPlay size={16} />}>
          <Toggle
            label={t('settings.rememberPosition')}
            checked={settings.rememberPosition}
            onChange={(value) => void updateSettings({ rememberPosition: value })}
          />
          <Toggle
            label={t('settings.autoplayNext')}
            checked={settings.autoplayNext}
            onChange={(value) => void updateSettings({ autoplayNext: value })}
          />
          <Toggle
            label={t('settings.preferNativeHls')}
            description="Disponível apenas em navegadores com HLS nativo."
            checked={settings.preferNativeHls}
            onChange={(value) => void updateSettings({ preferNativeHls: value })}
          />
          <div className="py-3">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-sm font-medium text-white">{t('settings.volume')}</span>
              <span className="text-xs tabular-nums text-muted">{Math.round(settings.volume * 100)}%</span>
            </div>
            <input
              data-nav
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={settings.volume}
              onChange={(event) => void updateSettings({ volume: Number(event.target.value) })}
              className="range-accent w-full"
              aria-label={t('settings.volume')}
            />
          </div>
        </SettingsCard>

        {/* Conteúdo + controle parental */}
        <SettingsCard title={t('settings.parental')} description={t('settings.parentalDesc')} icon={<Shield size={16} />}>
          <Toggle
            label={t('settings.hideAdult')}
            checked={settings.hideAdult}
            onChange={(value) => void updateSettings({ hideAdult: value })}
          />

          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-ink-600/60 bg-ink-950/40 p-3">
            <div className="flex items-center gap-2 text-xs">
              <span
                className={[
                  'inline-flex items-center gap-1 rounded-full px-2 py-1',
                  settings.parentalEnabled ? 'bg-second/15 text-second' : 'bg-ink-700 text-white/50',
                ].join(' ')}
              >
                <Lock size={12} />
                {settings.parentalEnabled ? t('settings.parentalOn') : t('settings.parentalOff')}
              </span>
            </div>
            <div className="ml-auto flex gap-2">
              <button
                type="button"
                data-nav
                className="btn btn-ghost text-xs"
                onClick={() => {
                  setPinA('')
                  setPinB('')
                  setPinError('')
                  setPinModal(true)
                }}
              >
                <KeyRound size={13} /> {settings.parentalEnabled ? t('settings.parentalChange') : t('settings.parentalSet')}
              </button>
              {settings.parentalEnabled ? (
                <button type="button" data-nav className="btn btn-danger text-xs" onClick={() => void handleDisablePin()}>
                  {t('settings.parentalDisable')}
                </button>
              ) : null}
            </div>
          </div>
        </SettingsCard>

        {/* Rede / proxy */}
        <SettingsCard title={t('settings.network')} description={t('settings.proxyDesc')} icon={<Wifi size={16} />}>
          <Toggle
            label={t('settings.proxyEnable')}
            checked={settings.proxyEnabled}
            onChange={(value) => void updateSettings({ proxyEnabled: value })}
          />
          <Toggle
            label={t('settings.proxyStreams')}
            description={t('settings.proxyStreamsDesc')}
            checked={settings.proxyStreams}
            onChange={(value) => void updateSettings({ proxyStreams: value })}
          />
          <div className="flex flex-wrap items-end gap-2 py-2">
            <div className="min-w-[200px] flex-1">
              <Field label={t('settings.proxyUrl')}>
                <Input
                  data-nav
                  value={settings.proxyUrl}
                  onChange={(event) => void updateSettings({ proxyUrl: event.target.value })}
                  placeholder="http://127.0.0.1:8787"
                  spellCheck={false}
                />
              </Field>
            </div>
            <button type="button" data-nav className="btn btn-ghost text-xs" onClick={() => void testProxy()}>
              {proxyTesting ? <RefreshCw size={13} className="animate-spin" /> : <Wifi size={13} />}
              {t('settings.proxyCheck')}
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-white/40">
            Windows: execute <span className="font-mono text-white/60">PROXY.bat</span> na pasta do projeto. O proxy
            escuta apenas em 127.0.0.1 e bloqueia endereços internos/privados.
          </p>
        </SettingsCard>

        {/* Dados */}
        <SettingsCard title={t('settings.data')} icon={<Database size={16} />}>
          <div className="flex items-center gap-2 py-2 text-xs text-muted">
            <HardDrive size={14} />
            {t('settings.storage')}:
            <span className="text-white/70">
              {t('settings.storageEstimate', {
                used: formatBytes(storage.used ?? 0),
                quota: formatBytes(storage.quota ?? 0),
              })}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap gap-2">
            <button type="button" data-nav className="btn btn-ghost text-xs" onClick={() => void clearHistoryAll()}>
              <Trash2 size={13} /> {t('settings.clearHistory')}
            </button>
            <button type="button" data-nav className="btn btn-danger text-xs" onClick={() => setConfirmWipe(true)}>
              <Trash2 size={13} /> {t('settings.wipe')}
            </button>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-white/40">{t('settings.wipeDesc')}</p>
        </SettingsCard>

        {/* Sobre */}
        <SettingsCard title={t('settings.about')} icon={<Info size={16} />}>
          <p className="text-xs leading-relaxed text-muted">{t('settings.aboutText')}</p>
          <div className="mt-3 rounded-xl bg-ink-950/50 p-3 text-[11px] leading-relaxed text-white/50">
            <p className="font-semibold text-white/70">{t('settings.keyboard')}</p>
            <p className="mt-1">{t('settings.keyboardDesc')}</p>
          </div>
          <p className="mt-3 text-[10px] text-white/25">Vibe IPTV v1.0.0 · React + Vite + hls.js · dados 100% locais</p>
        </SettingsCard>
      </div>

      {/* Modais */}
      <AddPlaylistModal open={Boolean(editing)} playlist={editing} onClose={() => setEditing(null)} />

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={t('common.delete')}
        footer={
          <>
            <button type="button" data-nav className="btn btn-ghost" onClick={() => setDeleting(null)}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              data-nav
              className="btn btn-danger"
              onClick={() => {
                if (!deleting) return
                void deletePlaylist(deleting.id)
                pushToast('success', t('playlist.deleted'))
                setDeleting(null)
              }}
            >
              {t('common.delete')}
            </button>
          </>
        }
      >
        <p className="text-sm text-white/80">{t('playlist.deleteConfirm', { name: deleting?.name ?? '' })}</p>
      </Modal>

      <Modal
        open={confirmWipe}
        onClose={() => setConfirmWipe(false)}
        title={t('settings.wipe')}
        footer={
          <>
            <button type="button" data-nav className="btn btn-ghost" onClick={() => setConfirmWipe(false)}>
              {t('common.cancel')}
            </button>
            <button type="button" data-nav className="btn btn-danger" onClick={() => void handleWipe()}>
              {t('settings.wipe')}
            </button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-white/80">{t('settings.wipeConfirm')}</p>
      </Modal>

      <Modal
        open={pinModal}
        onClose={() => setPinModal(false)}
        title={t('settings.parentalSet')}
        subtitle={t('settings.parentalDesc')}
        footer={
          <>
            <button type="button" data-nav className="btn btn-ghost" onClick={() => setPinModal(false)}>
              {t('common.cancel')}
            </button>
            <button type="button" data-nav className="btn btn-primary" onClick={() => void savePin()}>
              {t('common.save')}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label={t('settings.parentalPin')}>
            <Input
              autoFocus
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pinA}
              onChange={(event) => setPinA(event.target.value.replace(/\D/g, ''))}
            />
          </Field>
          <Field label={t('settings.parentalConfirm')} error={pinError}>
            <Input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pinB}
              onChange={(event) => setPinB(event.target.value.replace(/\D/g, ''))}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void savePin()
              }}
            />
          </Field>
        </div>
      </Modal>
    </div>
  )
}

function StatusDot({ status, label }: { status: Playlist['status']; label: string }) {
  const tone =
    status === 'ready'
      ? 'bg-second'
      : status === 'error'
        ? 'bg-danger'
        : status === 'loading'
          ? 'bg-amber-400'
          : 'bg-white/30'
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-normal text-white/50">
      <span className={`h-1.5 w-1.5 rounded-full ${tone}`} />
      {label}
    </span>
  )
}

function MiniButton({
  label,
  icon,
  onClick,
  danger,
}: {
  label: string
  icon: ReactNode
  onClick: () => void
  danger?: boolean
}) {
  return (
    <button
      type="button"
      data-nav
      onClick={onClick}
      title={label}
      className={[
        'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] transition',
        danger
          ? 'border-danger/30 text-danger/80 hover:bg-danger/10'
          : 'border-ink-600 text-white/70 hover:border-accent/50 hover:text-white',
      ].join(' ')}
    >
      {icon}
      {label}
    </button>
  )
}
