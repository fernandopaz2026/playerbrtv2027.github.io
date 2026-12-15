/**
 * PIN de controle parental.
 *
 * O PIN nunca é gravado em texto: guardamos apenas o SHA-256 com um sal fixo
 * do aplicativo. Não é criptografia forte (é um bloqueio local, não um cofre),
 * e o README diz isso claramente.
 */
const SALT = 'vibe-iptv|parental|v1'

export async function hashPin(pin: string): Promise<string> {
  const data = new TextEncoder().encode(`${SALT}:${pin}`)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export async function verifyPin(pin: string, hash?: string): Promise<boolean> {
  if (!hash) return false
  const candidate = await hashPin(pin)
  return candidate === hash
}

export function isValidPin(pin: string): boolean {
  return /^\d{4,8}$/.test(pin)
}
