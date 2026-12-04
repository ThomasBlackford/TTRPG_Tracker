// One-time move of a campaign's old LoreKeeper notes into the linked vault:
// cards become notes, old timeline events become Events notes (already in
// order on the timeline), and uploaded map pictures are copied into Assets
// with their pins, fog and tokens kept. Nothing in the vault is overwritten,
// and the old data stays in LoreKeeper so this can be run again.
import { ipcMain } from 'electron'
import { existsSync, mkdirSync, writeFileSync, copyFileSync } from 'fs'
import { join, basename, extname } from 'path'
import { getDb } from '../db'
import { setSetting } from '../settings'
import { getVaultIndex, getVaultRoot, rescan, uniqueTarget, relPath } from './index'
import { SECTIONS, defaultFolderName, type SectionKey } from './parse'

const EXPORT_FOLDER = 'LoreKeeper export'

interface CardRow {
  id: string; type: string; name: string; description: string; image_path: string | null
  tags: string; fields: string; linked_cards: string; parent_id: string | null; dm_notes: string
}
interface EventRow { id: string; title: string; description: string; day_number: number | null; date_display: string; linked_cards: string; created_at: string }
interface MapRow { id: string; name: string; image_path: string | null }

const TYPE_SECTION: Record<string, SectionKey> = {
  npc: 'npcs', item: 'items', location: 'locations', lore: 'lore', faction: 'factions'
}

const FIELD_LABELS: Record<string, string> = {
  role: 'Role', race: 'Race', location: 'Location', alignment: 'Alignment', status: 'Status',
  rarity: 'Rarity', attunement: 'Attunement', value: 'Value', item_type: 'Type', region: 'Region',
  population: 'Population', ruler: 'Ruler', danger: 'Danger', era: 'Era', category: 'Category',
  goal: 'Goal', leader: 'Leader', hq: 'Headquarters'
}

export function oldDataCounts(): { cards: number; events: number; maps: number } {
  const db = getDb()
  const one = (sql: string): number => (db.prepare(sql).get() as { n: number }).n
  return {
    cards: one('SELECT COUNT(*) AS n FROM cards'),
    events: one('SELECT COUNT(*) AS n FROM timeline_events'),
    maps: one("SELECT COUNT(*) AS n FROM maps WHERE vault_path IS NULL AND image_path IS NOT NULL AND image_path != ''")
  }
}

function safeFileName(name: string): string {
  const clean = name.replace(/[\\/:*?"<>|#^[\]]/g, '').replace(/\s+/g, ' ').trim()
  return (clean || 'Untitled').slice(0, 120)
}

function parseJson<T>(s: string | null | undefined, fallback: T): T {
  try { return s ? (JSON.parse(s) as T) : fallback } catch { return fallback }
}

export function exportOldData(): { ok: boolean; error?: string; notes: number; events: number; maps: number } {
  const root = getVaultRoot()
  const ix = getVaultIndex()
  if (!root || !ix) return { ok: false, error: 'Link your vault first.', notes: 0, events: 0, maps: 0 }
  const db = getDb()

  // The section folder, created with its standard name if the vault lacks it.
  const sectionDir = (key: SectionKey): string => {
    const existing = ix.sections.find((s) => s.key === key)?.folder
    const folder = existing ?? defaultFolderName(SECTIONS.find((s) => s.key === key)!)
    const dir = join(root, folder, EXPORT_FOLDER)
    mkdirSync(dir, { recursive: true })
    return dir
  }
  const assetsDir = (): string => sectionDir('assets')

  const cards = db.prepare('SELECT * FROM cards ORDER BY name COLLATE NOCASE').all() as CardRow[]
  const nameOf = new Map(cards.map((c) => [c.id, c.name]))
  const pathOf = new Map<string, string>()

  // Pick every file name first so links between exported cards are right.
  const planned = new Map<string, string>()
  for (const c of cards) {
    const dir = sectionDir(TYPE_SECTION[c.type] ?? 'lore')
    let target = uniqueTarget(dir, `${safeFileName(c.name)}.md`)
    while ([...planned.values()].includes(target)) target = target.replace(/\.md$/, ' (more).md')
    planned.set(c.id, target)
    pathOf.set(c.id, relPath(target))
  }

  for (const c of cards) {
    const tags = ['lorekeeper', c.type, ...parseJson<string[]>(c.tags, [])]
      .map((t) => t.replace(/\s+/g, '-').replace(/^#/, ''))
      .filter(Boolean)
    const lines: string[] = ['---', `tags: [${[...new Set(tags)].join(', ')}]`, '---', '', `# ${c.name}`, '']
    if (c.image_path && existsSync(c.image_path)) {
      const dest = uniqueTarget(assetsDir(), safeFileName(basename(c.image_path).replace(/^[0-9a-f-]{36}_/, '')))
      copyFileSync(c.image_path, dest)
      lines.push(`![[${basename(dest)}]]`, '')
    }
    if (c.description.trim()) lines.push(c.description.trim(), '')
    const fields = parseJson<Record<string, unknown>>(c.fields, {})
    const details = Object.entries(fields).filter(([, v]) => v !== '' && v != null && v !== false)
    if (details.length) {
      lines.push('## Details')
      for (const [k, v] of details) lines.push(`- **${FIELD_LABELS[k] ?? k}:** ${v === true ? 'Yes' : String(v)}`)
      lines.push('')
    }
    const links = parseJson<string[]>(c.linked_cards, []).filter((id) => nameOf.has(id))
    if (links.length || (c.parent_id && nameOf.has(c.parent_id))) {
      lines.push('## Links')
      if (c.parent_id && nameOf.has(c.parent_id)) lines.push(`- Part of [[${nameOf.get(c.parent_id)}]]`)
      for (const id of links) lines.push(`- [[${nameOf.get(id)}]]`)
      lines.push('')
    }
    if (c.dm_notes?.trim()) lines.push('## GM only', c.dm_notes.trim(), '')
    writeFileSync(planned.get(c.id)!, lines.join('\n'), 'utf8')
  }

  // Map pins and faction reputation follow their cards to the new notes.
  const pinStmt = db.prepare('UPDATE map_pins SET note_path = ? WHERE card_id = ? AND note_path IS NULL')
  const repRows = db.prepare('SELECT party_member_id, faction_id, score FROM reputation').all() as { party_member_id: string; faction_id: string; score: number }[]
  const repStmt = db.prepare('INSERT OR IGNORE INTO faction_rep (party_member_id, note_path, score) VALUES (?, ?, ?)')
  for (const [id, rel] of pathOf) pinStmt.run(rel, id)
  for (const r of repRows) {
    const rel = pathOf.get(r.faction_id)
    if (rel) repStmt.run(r.party_member_id, rel, r.score)
  }

  // Old timeline events, in their old order.
  const events = db.prepare('SELECT * FROM timeline_events ORDER BY day_number ASC NULLS LAST, created_at ASC').all() as EventRow[]
  let x = (db.prepare('SELECT COALESCE(MAX(x), -200) AS m FROM timeline_positions').get() as { m: number }).m + 200
  const posStmt = db.prepare(`INSERT OR IGNORE INTO timeline_positions (note_path, x, y, year_label, seen, created_at)
    VALUES (?, ?, 0, ?, 1, ?)`)
  for (const ev of events) {
    const dir = sectionDir('events')
    const target = uniqueTarget(dir, `${safeFileName(ev.title)}.md`)
    const linked = parseJson<string[]>(ev.linked_cards, []).filter((id) => nameOf.has(id))
    const when = ev.date_display || (ev.day_number != null ? `Day ${ev.day_number}` : '')
    const body = [
      '---', 'tags: [lorekeeper, events]', '---', '', `# ${ev.title}`, '',
      ...(when ? [`*${when}*`, ''] : []),
      ...(ev.description.trim() ? [ev.description.trim(), ''] : []),
      ...(linked.length ? ['## Links', ...linked.map((id) => `- [[${nameOf.get(id)}]]`), ''] : [])
    ]
    writeFileSync(target, body.join('\n'), 'utf8')
    posStmt.run(relPath(target), x, when, new Date().toISOString())
    x += 200
  }

  // Uploaded map pictures go into Assets, keeping everything drawn on them.
  const maps = db.prepare("SELECT id, name, image_path FROM maps WHERE vault_path IS NULL AND image_path IS NOT NULL AND image_path != ''").all() as MapRow[]
  let mapCount = 0
  const setPath = db.prepare('UPDATE maps SET vault_path = ? WHERE id = ?')
  for (const m of maps) {
    if (!m.image_path || !existsSync(m.image_path)) continue
    const ext = extname(m.image_path) || '.png'
    const dest = uniqueTarget(assetsDir(), `${safeFileName(m.name)}${ext}`)
    copyFileSync(m.image_path, dest)
    setPath.run(relPath(dest), m.id)
    mapCount++
  }

  setSetting('vault_export_done', new Date().toISOString())
  rescan()
  return { ok: true, notes: cards.length, events: events.length, maps: mapCount }
}

export function registerExportHandlers(): void {
  ipcMain.handle('vault:oldData', () => oldDataCounts())
  ipcMain.handle('vault:exportOld', () => {
    try {
      return exportOldData()
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e), notes: 0, events: 0, maps: 0 }
    }
  })
}
