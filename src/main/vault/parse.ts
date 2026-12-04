// Pure helpers for reading an Obsidian vault: the fixed section layout and
// everything LoreKeeper pulls out of a note's Markdown. No fs, no electron —
// so it runs in plain Node tests.

export type SectionKey =
  | 'sessions' | 'items' | 'npcs' | 'pcs' | 'locations' | 'factions'
  | 'lore' | 'assets' | 'handouts' | 'gm' | 'events'

export interface SectionDef {
  num: number
  key: SectionKey
  name: string // default name, used when creating the folder
}

// The fixed top level, matched by the number at the start of a folder name.
export const SECTIONS: SectionDef[] = [
  { num: 0, key: 'sessions', name: 'Sessions' },
  { num: 1, key: 'items', name: 'Items' },
  { num: 2, key: 'npcs', name: 'NPCs' },
  { num: 3, key: 'pcs', name: 'Player Characters' },
  { num: 4, key: 'locations', name: 'Locations' },
  { num: 5, key: 'factions', name: 'Factions' },
  { num: 6, key: 'lore', name: 'Lore' },
  { num: 7, key: 'assets', name: 'Assets' },
  { num: 8, key: 'handouts', name: 'Handouts' },
  { num: 9, key: 'gm', name: 'GM Only' },
  { num: 10, key: 'events', name: 'Events' }
]

export const MAP_KINDS = ['world', 'region', 'city', 'battle'] as const
export type MapKind = (typeof MAP_KINDS)[number] | 'other'
export const MAP_FOLDERS: { kind: MapKind; name: string }[] = [
  { kind: 'world', name: 'World' },
  { kind: 'region', name: 'Regions' },
  { kind: 'city', name: 'Cities' },
  { kind: 'battle', name: 'Battle' }
]

export const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif']

export function isImageFile(name: string): boolean {
  const ext = name.toLowerCase().split('.').pop() ?? ''
  return name.includes('.') && IMAGE_EXTS.includes(ext)
}

// "05 - Factions & Organizations" → { num: 5, label: "Factions & Organizations" }
export function parsePrefix(folder: string): { num: number; label: string } | null {
  const m = /^(\d{1,3})(?:\s*[-–—.)_:]\s*|\s+)(.*)$/.exec(folder.trim())
  if (!m) return /^\d{1,3}$/.test(folder.trim()) ? { num: Number(folder.trim()), label: '' } : null
  return { num: Number(m[1]), label: m[2].trim() }
}

export function sectionForNumber(num: number): SectionDef | null {
  return SECTIONS.find((s) => s.num === num) ?? null
}

export function defaultFolderName(def: SectionDef): string {
  return `${String(def.num).padStart(2, '0')} - ${def.name}`
}

// Which kind of map a picture is, from where it sits under the Assets folder:
// Maps/World/…, Maps/Regions/…, Maps/Cities/…, Maps/Battle/… — anything else is "other".
export function mapKindFor(pathInAssets: string): MapKind {
  const parts = pathInAssets.split('/')
  if (parts.length < 3 || parts[0].toLowerCase() !== 'maps') return 'other'
  const sub = parts[1].toLowerCase()
  if (/world/.test(sub)) return 'world'
  if (/region/.test(sub)) return 'region'
  if (/cit(y|ies)|town/.test(sub)) return 'city'
  if (/battle/.test(sub)) return 'battle'
  return 'other'
}

// Natural ordering, so "Session 10" comes after "Session 9".
export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
}

// ── Markdown ───────────────────────────────────────────────────────────────

export function splitFrontmatter(text: string): { data: Record<string, string | string[]>; body: string } {
  const src = text.replace(/^﻿/, '')
  if (!/^---\r?\n/.test(src)) return { data: {}, body: src }
  const end = src.search(/\r?\n---[ \t]*(\r?\n|$)/)
  if (end < 0) return { data: {}, body: src }
  const raw = src.slice(src.indexOf('\n') + 1, end)
  const rest = src.slice(end).replace(/^\r?\n---[ \t]*(\r?\n|$)/, '')
  const data: Record<string, string | string[]> = {}
  let listKey = ''
  for (const line of raw.split(/\r?\n/)) {
    const item = /^\s*-\s+(.*)$/.exec(line)
    if (item && listKey) {
      const prev = data[listKey]
      data[listKey] = [...(Array.isArray(prev) ? prev : prev ? [prev] : []), unquote(item[1])]
      continue
    }
    const kv = /^([A-Za-z0-9_ -]+):\s*(.*)$/.exec(line)
    if (!kv) continue
    const key = kv[1].trim().toLowerCase()
    const val = kv[2].trim()
    listKey = val === '' ? key : ''
    if (val.startsWith('[') && val.endsWith(']')) {
      data[key] = val.slice(1, -1).split(',').map((s) => unquote(s.trim())).filter(Boolean)
    } else if (val !== '') {
      data[key] = unquote(val)
    }
  }
  return { data, body: rest }
}

function unquote(s: string): string {
  return s.replace(/^["']|["']$/g, '')
}

// Lines inside ``` fences are code: no tags, links or headings come from them.
function withoutCode(body: string): string {
  let inFence = false
  return body
    .split(/\r?\n/)
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) { inFence = !inFence; return '' }
      return inFence ? '' : line.replace(/`[^`]*`/g, '')
    })
    .join('\n')
    .replace(/%%[\s\S]*?%%/g, '')
}

const TAG_RE = /(^|[\s(,;])#([A-Za-z_À-￿][\wÀ-￿/-]*)/g

export function extractTags(body: string, front: Record<string, string | string[]> = {}): string[] {
  const out = new Map<string, string>()
  const add = (t: string): void => {
    const tag = t.replace(/^#/, '').trim()
    if (tag && /[^\d]/.test(tag) && !out.has(tag.toLowerCase())) out.set(tag.toLowerCase(), tag)
  }
  const fm = front.tags ?? front.tag
  if (Array.isArray(fm)) fm.forEach(add)
  else if (typeof fm === 'string') fm.split(/[\s,]+/).forEach(add)
  const clean = withoutCode(body).replace(/\[\[[^\]]*\]\]/g, '').replace(/\]\([^)]*\)/g, ']')
  for (const m of clean.matchAll(TAG_RE)) add(m[2])
  return [...out.values()]
}

export interface RawLink {
  target: string // as written, without heading/alias
  embed: boolean
}

export function extractLinks(body: string): RawLink[] {
  const clean = withoutCode(body)
  const out: RawLink[] = []
  for (const m of clean.matchAll(/(!?)\[\[([^\]\n]+)\]\]/g)) {
    const target = m[2].split('|')[0].split('#')[0].trim()
    if (target) out.push({ target, embed: m[1] === '!' })
  }
  for (const m of clean.matchAll(/(!?)\[[^\]\n]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const raw = m[2]
    if (/^[a-z]+:/i.test(raw) || raw.startsWith('#')) continue
    let target = raw
    try { target = decodeURIComponent(raw) } catch { /* keep as written */ }
    out.push({ target: target.split('#')[0], embed: m[1] === '!' })
  }
  return out
}

export interface Heading {
  level: number
  text: string
  line: number
}

export function extractHeadings(body: string): Heading[] {
  const out: Heading[] = []
  let inFence = false
  body.split(/\r?\n/).forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) { inFence = !inFence; return }
    if (inFence) return
    const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line)
    if (m) out.push({ level: m[1].length, text: stripInline(m[2]), line: i })
  })
  return out
}

export function isGmHeading(text: string): boolean {
  return /\b(gm|dm)[\s-]*only\b/i.test(text)
}

export function isOpenHeading(text: string): boolean {
  return /^open\b/i.test(text.trim())
}

// Turns inline Markdown into plain text for previews and outlines.
export function stripInline(s: string): string {
  return s
    .replace(/!\[\[[^\]]*\]\]/g, '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, (_m, t: string) => t.split('#')[0] || t)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|==|~~)(.+?)\1/g, '$2')
    .replace(/(^|[^*\w])[*_]([^*_\n]+)[*_]/g, '$1$2')
    .replace(/`([^`]*)`/g, '$1')
    .trim()
}

// The first line of real prose: skips headings, tag-only lines, embeds and rules.
export function extractSummary(body: string, max = 180): string {
  let inFence = false
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim()
    if (/^(```|~~~)/.test(line)) { inFence = !inFence; continue }
    if (inFence || !line) continue
    if (/^#{1,6}\s/.test(line)) continue
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) continue
    if (/^tags?\s*:/i.test(line)) continue
    if (/^(#[\w/-]+\s*)+$/.test(line)) continue
    if (/^!\[\[[^\]]*\]\]$/.test(line) || /^!\[[^\]]*\]\([^)]*\)$/.test(line)) continue
    if (/^\|/.test(line)) continue
    const text = stripInline(line.replace(/^>\s*(\[![^\]]*\][+-]?\s*)?/, '').replace(/^([-*+]|\d+\.)\s+(\[.\]\s+)?/, ''))
    if (!text) continue
    return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text
  }
  return ''
}

export interface OpenSection {
  heading: string
  line: number
  items: string[]
}

// Every "## Open…" section of a note, with its lines — the prep view.
export function extractOpenSections(body: string): OpenSection[] {
  const lines = body.split(/\r?\n/)
  const heads = extractHeadings(body)
  const out: OpenSection[] = []
  heads.forEach((h, i) => {
    if (!isOpenHeading(h.text)) return
    const next = heads.slice(i + 1).find((n) => n.level <= h.level)
    const end = next ? next.line : lines.length
    const items = lines
      .slice(h.line + 1, end)
      .filter((l) => !/^#{1,6}\s/.test(l.trim()))
      .map((l) => l.replace(/^\s*([-*+]|\d+\.)\s+(\[.\]\s+)?/, '').trim())
      .filter(Boolean)
    if (items.length) out.push({ heading: h.text, line: h.line, items })
  })
  return out
}

// ── Link resolution, the way Obsidian does it ───────────────────────────────

const norm = (p: string): string => p.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase()

export function stripMd(p: string): string {
  return p.replace(/\.md$/i, '')
}

export function baseName(p: string): string {
  return p.split('/').pop() ?? p
}

export function dirName(p: string): string {
  const i = p.lastIndexOf('/')
  return i < 0 ? '' : p.slice(0, i)
}

// Finds the file a link points at. A link may be a bare name ("Volo"), a
// partial path ("NPCs/Volo") or a full path. When several files match, the one
// in the linking note's own folder wins, then the shortest path.
export function resolveLink(target: string, fromPath: string, files: string[], isNoteLink: boolean): string | null {
  let t = norm(target.trim())
  if (!t) return null
  if (t.startsWith('../') || t.startsWith('./')) {
    const parts = dirName(fromPath).split('/').filter(Boolean)
    for (const seg of t.split('/')) {
      if (seg === '..') parts.pop()
      else if (seg !== '.') parts.push(seg)
    }
    t = norm(parts.join('/'))
  }
  const wantMd = isNoteLink && !/\.[a-z0-9]{2,5}$/.test(t)
  const key = wantMd ? t + '.md' : t
  const matches = files.filter((f) => {
    const nf = norm(f)
    return nf === key || nf.endsWith('/' + key)
  })
  if (matches.length === 0) return null
  if (matches.length === 1) return matches[0]
  const fromDir = norm(dirName(fromPath))
  const same = matches.find((m) => norm(dirName(m)) === fromDir)
  if (same) return same
  return [...matches].sort((a, b) => a.split('/').length - b.split('/').length || a.length - b.length || naturalCompare(a, b))[0]
}
