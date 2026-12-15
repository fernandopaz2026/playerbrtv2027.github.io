import { AlertTriangle, Eye, EyeOff, FileText, Link2, Loader2, Server, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { db } from '../../store/db'
import { useLibrary } from '../../store/library'
import { useT } from '../../i18n/useT'
import type { Playlist } from '../../types'
import { Modal } from '../ui/Modal'
import { Field, Input, TextArea } from '../ui/Field'

type Tab = 'm3u' | 'xtream'
type M3uSource = 'url' | 'file' | 'paste'

const MAX_FILE_BYTES = 40 * 1024 * 1024

/**
 * Adicionar/editar playlist (M3U por URL, arquivo, conteúdo colado ou Xtream).
 */
export function AddPlaylistModal({
  open,
  onClose,
  playlist,
}: {
  open: boolean
  onClose: () => void
  playlist?: Playlist | null
}) {
  const { addM3UPlaylist, addXtreamPlaylist, syncPlaylist, loadEpg, pushToast } = useLibrary()
  const t = useT()

  const [tab, setTab] = useState<Tab>('m3u')
  const [source, setSource] = useState<M3uSource>('url')
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [epgUrl, setEpgUrl] = useState('')
  const [content, setContent] = useState('')
  const [fileName, setFileName] = useState('')
  const [server, setServer] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement | null>(null)

  const editing = Boolean(playlist)

  // Preenche o formulário quando abre em modo edição.
  useEffect(() => {
    if (!open) return
    setError('')
    setBusy(false)
    if (playlist) {
      setTab(playlist.type)
      setName(playlist.name)
      setUrl(playlist.url ?? '')
      setEpgUrl(playlist.epgUrl ?? '')
      setServer(playlist.server ?? '')
      setUsername(playlist.username ?? '')
      setPassword(playlist.password ?? '')
      setSource(playlist.url ? 'url' : 'paste')
      setContent('')
      setFileName('')
    } else {
      setTab('m3u')
      setSource('url')
      setName('')
      setUrl('')
      setEpgUrl('')
      setContent('')
      setFileName('')
      setServer('')
      setUsername('')
      setPassword('')
    }
  }, [open, playlist])

  const handleFile = async (file: File) => {
    if (file.size > MAX_FILE_BYTES) {
      setError(t('playlist.fileTooBig'))
      return
    }
    try {
      const text = await file.text()
      if (!/#EXTM3U|#EXTINF/i.test(text)) {
        setError(t('playlist.invalidFile'))
        return
      }
      setContent(text)
      setFileName(file.name)
      setError('')
    } catch {
      setError('Não foi possível ler o arquivo.')
    }
  }

  const submit = async () => {
    setError('')
    if (!name.trim() && !editing) {
      // Nome é opcional: usamos um padrão legível.
    }

    setBusy(true)
    try {
      if (editing && playlist) {
        const patch: Partial<Playlist> =
          playlist.type === 'm3u'
            ? {
                name: name.trim() || playlist.name,
                url: source === 'url' ? url.trim() || undefined : playlist.url,
                content: source === 'paste' || source === 'file' ? content || playlist.content : undefined,
                epgUrl: epgUrl.trim() || undefined,
              }
            : {
                name: name.trim() || playlist.name,
                server: server.trim() || playlist.server,
                username: username.trim() || playlist.username,
                password: password || playlist.password,
              }
        await db.playlists.update(playlist.id, patch)
        await syncPlaylist(playlist.id)
        pushToast('success', t('playlist.updated'))
        onClose()
        return
      }

      if (tab === 'm3u') {
        if (source === 'url' && !url.trim()) {
          setError(t('playlist.required'))
          setBusy(false)
          return
        }
        if (source === 'file' && !content) {
          setError(t('playlist.requiredSource'))
          setBusy(false)
          return
        }
        if (source === 'paste' && !content.trim()) {
          setError(t('playlist.requiredSource'))
          setBusy(false)
          return
        }
        const created = await addM3UPlaylist({
          name: name.trim() || (source === 'file' ? fileName : t('playlist.tabM3u')),
          url: source === 'url' ? url.trim() : undefined,
          content: source === 'url' ? undefined : content,
          epgUrl: epgUrl.trim() || undefined,
        })
        pushToast('success', `${t('playlist.added')}: ${created.counts.channels} canais`)
        onClose()
        // EPG em segundo plano (não bloqueia a janela).
        if (created.epgUrl) void loadEpg(created.id, { silent: false })
      } else {
        if (!server.trim() || !username.trim() || !password) {
          setError(t('playlist.required'))
          setBusy(false)
          return
        }
        const created = await addXtreamPlaylist({
          name: name.trim() || 'Xtream',
          server: server.trim(),
          username: username.trim(),
          password,
        })
        pushToast('success', `${t('playlist.added')}: ${created.counts.channels} canais`)
        onClose()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('playlist.addError'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onClose}
      locked={busy}
      wide
      title={editing ? t('playlist.editTitle') : t('playlist.addTitle')}
      subtitle={editing ? t('playlist.editNote') : t('playlist.credentialsNote')}
      footer={
        <>
          <button type="button" data-nav className="btn btn-ghost" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </button>
          <button type="button" data-nav className="btn btn-primary min-w-[160px]" onClick={() => void submit()} disabled={busy}>
            {busy ? (
              <>
                <Loader2 size={15} className="animate-spin" /> {t('playlist.testing')}
              </>
            ) : editing ? (
              t('common.save')
            ) : (
              t('playlist.test')
            )}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Abas de tipo */}
        <div className="grid grid-cols-2 gap-2 rounded-xl bg-ink-950/60 p-1">
          {(['m3u', 'xtream'] as Tab[]).map((value) => (
            <button
              key={value}
              type="button"
              data-nav
              disabled={editing && playlist?.type !== value}
              onClick={() => setTab(value)}
              className={[
                'flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition',
                tab === value ? 'bg-ink-700 text-white shadow' : 'text-muted hover:text-white',
                editing && playlist?.type !== value ? 'cursor-not-allowed opacity-40' : '',
              ].join(' ')}
            >
              {value === 'm3u' ? <Link2 size={15} /> : <Server size={15} />}
              {value === 'm3u' ? t('playlist.tabM3u') : t('playlist.tabXtream')}
            </button>
          ))}
        </div>

        <Field label={t('playlist.name')}>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t('playlist.namePlaceholder')}
            maxLength={60}
          />
        </Field>

        {tab === 'm3u' ? (
          <>
            <div className="flex gap-2 text-xs">
              {(
                [
                  { value: 'url', label: t('playlist.urlLabel').replace(' (M3U)', '') },
                  { value: 'file', label: t('playlist.fileLabel').replace('Ou importe um arquivo', 'Arquivo') },
                  { value: 'paste', label: 'Colar conteúdo' },
                ] as Array<{ value: M3uSource; label: string }>
              ).map((option) => (
                <button
                  key={option.value}
                  type="button"
                  data-nav
                  disabled={editing && playlist?.type === 'm3u'}
                  onClick={() => setSource(option.value)}
                  className={[
                    'rounded-lg border px-3 py-1.5 transition',
                    source === option.value
                      ? 'border-accent/60 bg-accent/15 text-accent'
                      : 'border-ink-600 text-muted hover:text-white',
                    editing && playlist?.type === 'm3u' ? 'cursor-not-allowed opacity-40' : '',
                  ].join(' ')}
                >
                  {option.label}
                </button>
              ))}
            </div>

            {source === 'url' ? (
              <Field label={t('playlist.urlLabel')}>
                <Input
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder={t('playlist.urlPlaceholder')}
                  inputMode="url"
                  spellCheck={false}
                />
              </Field>
            ) : null}

            {source === 'file' ? (
              <div>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".m3u,.m3u8,.txt,text/plain"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (file) void handleFile(file)
                  }}
                />
                <button
                  type="button"
                  data-nav
                  onClick={() => fileRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-ink-600 bg-ink-950/40 px-4 py-6 text-sm text-muted transition hover:border-accent/50 hover:text-white"
                >
                  <Upload size={17} />
                  {fileName ? fileName : t('playlist.chooseFile')}
                </button>
              </div>
            ) : null}

            {source === 'paste' ? (
              <Field label={t('playlist.pasteLabel')}>
                <TextArea
                  value={content}
                  onChange={(event) => setContent(event.target.value)}
                  placeholder={'#EXTM3U\n#EXTINF:-1 tvg-id="..." tvg-logo="..." group-title="...",Canal\nhttps://...'}
                  spellCheck={false}
                />
              </Field>
            ) : null}

            <Field label={t('playlist.epgLabel')} hint="XMLTV (.xml ou .xml.gz)">
              <Input
                value={epgUrl}
                onChange={(event) => setEpgUrl(event.target.value)}
                placeholder={t('playlist.epgPlaceholder')}
                inputMode="url"
                spellCheck={false}
              />
            </Field>
          </>
        ) : (
          <div className="space-y-3">
            <Field label={t('playlist.server')}>
              <Input
                value={server}
                onChange={(event) => setServer(event.target.value)}
                placeholder={t('playlist.serverPlaceholder')}
                inputMode="url"
                spellCheck={false}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('playlist.username')}>
                <Input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="off" />
              </Field>
              <Field label={t('playlist.password')}>
                <div className="relative">
                  <Input
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="off"
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted hover:text-white"
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </Field>
            </div>
            <p className="flex items-start gap-2 rounded-xl bg-ink-950/60 p-3 text-xs leading-relaxed text-muted">
              <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-300" />
              {t('playlist.epgXtreamHint')} {t('playlist.credentialsNote')}
            </p>
          </div>
        )}

        {busy ? (
          <p className="flex items-center gap-2 text-xs text-muted">
            <FileText size={14} /> {t('playlist.testingHint')}
          </p>
        ) : null}

        {error ? (
          <div className="rounded-xl border border-danger/30 bg-danger/10 p-3 text-xs leading-relaxed text-danger">
            {error}
          </div>
        ) : null}
      </div>
    </Modal>
  )
}
