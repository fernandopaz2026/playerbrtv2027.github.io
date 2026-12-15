import { Lock } from 'lucide-react'
import { useState } from 'react'
import { verifyPin } from '../lib/pin'
import { useLibrary } from '../store/library'
import { useT } from '../i18n/useT'
import { Modal } from './ui/Modal'
import { Input } from './ui/Field'

/**
 * Pedido de PIN do controle parental.
 * O PIN digitado é conferido com o hash salvo; nada é enviado para fora.
 */
export function PinPrompt({ onSubmit, onCancel }: { onSubmit: (ok: boolean) => void; onCancel: () => void }) {
  const { settings } = useLibrary()
  const t = useT()
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')

  const submit = async () => {
    const ok = await verifyPin(pin, settings.parentalPinHash)
    if (!ok) {
      setError(t('settings.parentalWrong'))
      setPin('')
      return
    }
    onSubmit(true)
  }

  return (
    <Modal
      open
      onClose={onCancel}
      title={t('settings.parentalPrompt')}
      subtitle={t('settings.parentalDesc')}
      footer={
        <>
          <button type="button" data-nav className="btn btn-ghost" onClick={onCancel}>
            {t('common.cancel')}
          </button>
          <button type="button" data-nav className="btn btn-primary" onClick={() => void submit()}>
            {t('common.confirm')}
          </button>
        </>
      }
    >
      <div className="flex items-center gap-3">
        <div className="rounded-xl bg-accent/10 p-2.5 text-accent">
          <Lock size={18} />
        </div>
        <Input
          autoFocus
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={8}
          value={pin}
          placeholder="••••"
          aria-label={t('settings.parentalPin')}
          onChange={(event) => {
            setPin(event.target.value.replace(/\D/g, ''))
            setError('')
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void submit()
          }}
        />
      </div>
      {error ? <p className="mt-2 text-xs text-danger">{error}</p> : null}
    </Modal>
  )
}
