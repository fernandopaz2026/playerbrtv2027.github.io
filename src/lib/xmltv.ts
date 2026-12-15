/**
 * EPG / XMLTV.
 *
 * - Lê XMLTV (xml ou .gz) usando o parser nativo do navegador.
 * - Associa automaticamente programas a canais por tvg-id e, quando não há
 *   id, pelo nome normalizado do canal.
 * - Nenhum dado de EPG é inventado: programas fora do XMLTV simplesmente não
 *   aparecem, e a interface diz isso.
 */
import type { Channel, EpgProgram } from '../types'
import { channelKeyFromName } from './format'

export interface RawProgramme {
  channelId: string
  title: string
  desc?: string
  start: number
  stop: number
  category?: string
  icon?: string
}

export interface ParsedXmltv {
  programmes: RawProgramme[]
  /** id do canal no XMLTV -> nomes de exibição declarados */
  channelNames: Map<string, string[]>
  channelIcons: Map<string, string>
}

/** Converte "20261213140000 +0000" (ou sem fuso) em epoch ms. */
export function parseXmltvTime(value: string | null | undefined): number | null {
  if (!value) return null
  const cleaned = value.trim()
  const match = cleaned.match(/^(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?\s*([+-]\d{4})?/)
  if (!match) return null
  const [, y, mo, d, h = '00', mi = '00', s = '00', tz] = match
  const utc = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s))
  if (!tz) return utc
  const sign = tz.startsWith('-') ? -1 : 1
  const offsetMinutes = sign * (Number(tz.slice(1, 3)) * 60 + Number(tz.slice(3, 5)))
  return utc - offsetMinutes * 60_000
}

/** Descomprime gzip quando necessário — usa a API nativa do navegador. */
export async function decodeXmltvBytes(bytes: Uint8Array, isGzipHint?: boolean): Promise<string> {
  const gzip = bytes[0] === 0x1f && bytes[1] === 0x8b
  if (!gzip && !isGzipHint) return new TextDecoder('utf-8').decode(bytes)
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Seu navegador não consegue descompactar EPG .gz. Use uma URL .xml ou o Chrome/Edge atualizados.')
  }
  const stream = new Blob([bytes as unknown as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))
  const buffer = await new Response(stream).arrayBuffer()
  return new TextDecoder('utf-8').decode(buffer)
}

function textOf(parent: Element, tag: string): string | undefined {
  const el = parent.getElementsByTagName(tag)[0]
  const text = el?.textContent?.trim()
  return text || undefined
}

/** Faz o parse do XMLTV e devolve programas + nomes dos canais. */
export function parseXmltv(xml: string): ParsedXmltv {
  const parser = new DOMParser()
  const doc = parser.parseFromString(xml, 'text/xml')
  const parseError = doc.getElementsByTagName('parsererror')[0]
  if (parseError) {
    throw new Error('O XML do EPG está inválido (erro de formatação). Confira o endereço do guia.')
  }

  const channelNames = new Map<string, string[]>()
  const channelIcons = new Map<string, string>()
  for (const node of Array.from(doc.getElementsByTagName('channel'))) {
    const id = node.getAttribute('id')?.trim()
    if (!id) continue
    const names: string[] = []
    for (const displayName of Array.from(node.getElementsByTagName('display-name'))) {
      const text = displayName.textContent?.trim()
      if (text) names.push(text)
    }
    const icon = node.getElementsByTagName('icon')[0]?.getAttribute('src') || undefined
    channelNames.set(id, names)
    if (icon) channelIcons.set(id, icon)
  }

  const programmes: RawProgramme[] = []
  for (const node of Array.from(doc.getElementsByTagName('programme'))) {
    const channelId = node.getAttribute('channel')?.trim()
    if (!channelId) continue
    const start = parseXmltvTime(node.getAttribute('start'))
    const stop = parseXmltvTime(node.getAttribute('stop'))
    if (start === null) continue
    const title = textOf(node, 'title') ?? 'Sem título'
    const desc = textOf(node, 'desc') ?? textOf(node, 'sub-title')
    const category = textOf(node, 'category')
    const icon = node.getElementsByTagName('icon')[0]?.getAttribute('src') || channelIcons.get(channelId)
    // Sem `stop` usamos 30 minutos, valor comum em guias incompletos.
    programmes.push({
      channelId,
      title,
      desc,
      category,
      icon,
      start,
      stop: stop && stop > start ? stop : start + 30 * 60_000,
    })
  }

  programmes.sort((a, b) => a.start - b.start)
  return { programmes, channelNames, channelIcons }
}

/**
 * Associa os programas aos canais da playlist.
 *
 * Regra: primeiro pelo id do EPG (tvg-id / epg_channel_id). Depois pelo nome
 * normalizado declarado no XMLTV. Se nada casar, o canal fica sem EPG — e a
 * interface mostra "sem programação" em vez de conteúdo inventado.
 */
export function mapProgrammes(
  playlistId: string,
  parsed: ParsedXmltv,
  channels: Channel[],
  windowDays = 7,
): { programs: EpgProgram[]; unmatchedChannels: number; mappedChannels: number } {
  const byChannelId = new Map<string, RawProgramme[]>()
  for (const programme of parsed.programmes) {
    const list = byChannelId.get(programme.channelId)
    if (list) list.push(programme)
    else byChannelId.set(programme.channelId, [programme])
  }

  // Nome normalizado -> id do XMLTV (para quem não tem tvg-id).
  const nameToXmltvId = new Map<string, string>()
  for (const [id, names] of parsed.channelNames) {
    for (const name of names) {
      const key = channelKeyFromName(name)
      if (key && !nameToXmltvId.has(key)) nameToXmltvId.set(key, id)
    }
  }

  const now = Date.now()
  const minTime = now - 2 * 24 * 3600_000
  const maxTime = now + windowDays * 24 * 3600_000

  const programs: EpgProgram[] = []
  let unmatchedChannels = 0
  let mappedChannels = 0

  for (const channel of channels) {
    let remoteId: string | undefined
    if (channel.epgChannelId && byChannelId.has(channel.epgChannelId)) remoteId = channel.epgChannelId
    else if (channel.tvgId && byChannelId.has(channel.tvgId)) remoteId = channel.tvgId
    if (!remoteId) remoteId = nameToXmltvId.get(channelKeyFromName(channel.name))

    if (!remoteId) {
      unmatchedChannels += 1
      continue
    }
    const source = byChannelId.get(remoteId)
    if (!source?.length) {
      unmatchedChannels += 1
      continue
    }
    mappedChannels += 1
    const key = channel.epgChannelId || channel.tvgId || channelKeyFromName(channel.name)
    for (const programme of source) {
      if (programme.start < minTime || programme.start > maxTime) continue
      programs.push({
        id: `${playlistId}|${key}|${programme.start}`,
        playlistId,
        channelKey: key,
        title: programme.title,
        desc: programme.desc,
        start: programme.start,
        stop: programme.stop,
        category: programme.category,
        icon: programme.icon,
      })
    }
  }

  return { programs, unmatchedChannels, mappedChannels }
}

/** Programa em exibição agora. */
export function currentProgramme(programs: EpgProgram[], at = Date.now()): EpgProgram | undefined {
  return programs.find((p) => p.start <= at && p.stop > at)
}

/** Próximo programa depois do atual. */
export function nextProgramme(programs: EpgProgram[], at = Date.now()): EpgProgram | undefined {
  return programs.filter((p) => p.start > at).sort((a, b) => a.start - b.start)[0]
}

/**
 * Resolve o canal do EPG de um canal da lista. Usado pelas telas.
 */
export function epgKeyForChannel(channel: Channel): string {
  return channel.epgChannelId || channel.tvgId || channelKeyFromName(channel.name)
}
