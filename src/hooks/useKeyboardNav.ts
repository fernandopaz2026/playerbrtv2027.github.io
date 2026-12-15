/**
 * Navegação por teclado / controle remoto (navegação espacial).
 *
 * - Setas movem o foco entre elementos marcados com `data-nav`.
 * - Enter ativa (comportamento nativo de <button>/<a>).
 * - Esc fecha o modal aberto, sai do campo ou volta uma tela.
 * - Espaço e F são tratados pelo player quando ele está aberto.
 *
 * Elementos focáveis usam `data-nav` e podem indicar prioridade com
 * `data-nav-priority`. Tudo funciona com Tab também (acessibilidade).
 */
import { useEffect } from 'react'

type Direction = 'up' | 'down' | 'left' | 'right'

const KEYS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
}

function isVisible(element: HTMLElement): boolean {
  if (element.hasAttribute('disabled') || element.getAttribute('aria-hidden') === 'true') return false
  const rect = element.getBoundingClientRect()
  if (rect.width <= 1 || rect.height <= 1) return false
  const style = window.getComputedStyle(element)
  return style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) > 0.01
}

/** Escopo ativo: o último modal aberto, senão a página inteira. */
function activeScope(): ParentNode {
  const scopes = Array.from(document.querySelectorAll<HTMLElement>('[data-nav-scope]')).filter(isVisible)
  if (scopes.length) return scopes[scopes.length - 1]
  return document
}

function navCandidates(scope: ParentNode): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>('[data-nav]')).filter(isVisible)
}

function rectCenter(rect: DOMRect): { x: number; y: number } {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
}

/** Escolhe o candidato mais próximo na direção pedida. */
function pickNext(candidates: HTMLElement[], current: HTMLElement | null, direction: Direction): HTMLElement | null {
  if (!candidates.length) return null
  if (!current) {
    const preferred = candidates.find((c) => c.dataset.navPriority === 'first')
    return preferred ?? candidates[0]
  }

  const currentRect = current.getBoundingClientRect()
  const origin = rectCenter(currentRect)
  let best: { element: HTMLElement; score: number } | null = null

  for (const candidate of candidates) {
    if (candidate === current) continue
    const rect = candidate.getBoundingClientRect()
    const center = rectCenter(rect)
    const dx = center.x - origin.x
    const dy = center.y - origin.y

    const inDirection =
      direction === 'left'
        ? dx < -4
        : direction === 'right'
          ? dx > 4
          : direction === 'up'
            ? dy < -4
            : dy > 4
    if (!inDirection) continue

    // Distância principal na direção + penalidade pela distância lateral.
    const primary = direction === 'left' || direction === 'right' ? Math.abs(dx) : Math.abs(dy)
    const secondary = direction === 'left' || direction === 'right' ? Math.abs(dy) : Math.abs(dx)
    // Evita pular para uma coluna totalmente diferente quando há algo alinhado.
    const score = primary + secondary * 2.2 + (secondary > primary * 6 ? 900 : 0)

    if (!best || score < best.score) best = { element: candidate, score }
  }

  return best?.element ?? null
}

function focusElement(element: HTMLElement) {
  element.focus({ preventScroll: true })
  element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
}

export interface KeyboardNavOptions {
  onEscape?: () => void
  enabled?: boolean
}

export function useKeyboardNav({ onEscape, enabled = true }: KeyboardNavOptions = {}) {
  useEffect(() => {
    if (!enabled) return

    let lastInput: 'keyboard' | 'pointer' = 'pointer'

    const handlePointer = () => {
      lastInput = 'pointer'
      document.body.classList.remove('hide-cursor')
    }
    const handleKeyActivity = () => {
      lastInput = 'keyboard'
      document.body.classList.add('hide-cursor')
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return
      if (event.ctrlKey || event.metaKey || event.altKey) return

      handleKeyActivity()

      const target = event.target as HTMLElement | null
      const tag = target?.tagName?.toLowerCase() ?? ''
      const isEditable =
        tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable === true

      if (event.key === 'Escape') {
        // Com o player aberto, o Esc pertence a ele (sai da tela cheia / minimiza).
        if (document.body.dataset.playerActive === '1') return
        if (isEditable) {
          target?.blur()
          event.preventDefault()
          return
        }
        const modal = document.querySelector('[data-nav-scope]')
        // O Modal escuta este evento e fecha a si mesmo.
        if (modal) {
          window.dispatchEvent(new CustomEvent('app:escape'))
          event.preventDefault()
          return
        }
        onEscape?.()
        return
      }

      if (isEditable) return

      // O player trata suas próprias teclas (espaço, setas, F, M).
      const playerActive = document.body.dataset.playerActive === '1'

      if (event.key === ' ') {
        const active = document.activeElement as HTMLElement | null
        const isButton = active && ['button', 'a'].includes(active.tagName.toLowerCase())
        if (playerActive) return
        if (isButton) {
          // Deixa o navegador ativar o botão com Enter/Espaço.
          return
        }
        event.preventDefault()
        return
      }

      const direction = KEYS[event.key]
      if (!direction) return
      if (playerActive) return

      const scope = activeScope()
      const candidates = navCandidates(scope)
      const active = document.activeElement as HTMLElement | null
      const current = active && candidates.includes(active) ? active : null
      const next = pickNext(candidates, current, direction)
      if (next) {
        event.preventDefault()
        focusElement(next)
      } else if (!current) {
        const first = pickNext(candidates, null, direction)
        if (first) {
          event.preventDefault()
          focusElement(first)
        }
      }
    }

    // Foco inicial vindo de clique não deve mostrar o anel de foco.
    const onFocusIn = (event: FocusEvent) => {
      const element = event.target as HTMLElement | null
      if (!element || lastInput === 'keyboard') return
      // Nada a fazer: :focus-visible já cuida disso.
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('mousemove', handlePointer)
    window.addEventListener('mousedown', handlePointer)
    window.addEventListener('touchstart', handlePointer)
    document.addEventListener('focusin', onFocusIn)

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('mousemove', handlePointer)
      window.removeEventListener('mousedown', handlePointer)
      window.removeEventListener('touchstart', handlePointer)
      document.removeEventListener('focusin', onFocusIn)
    }
  }, [enabled, onEscape])
}
