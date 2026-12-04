// The timeline: every note in the vault's Events folder is a point on it.
// LoreKeeper stores where each point sits, its year label and the ages; the
// notes themselves are never touched.
import { ipcMain } from 'electron'
import { v4 as uuidv4 } from 'uuid'
import { getDb } from '../db'
import { getVaultIndex } from '../vault'

export const EVENT_GAP = 200

interface PosRow { note_path: string; x: number; y: number; year_label: string; seen: number; created_at: string }
interface AgeRow { id: string; name: string; color: string; start_path: string | null; created_at: string }

export interface TimelineEventOut {
  path: string
  name: string
  summary: string
  tags: string[]
  image: string | null
  x: number
  y: number
  year: string
  isNew: boolean
}

export interface TimelineAgeOut {
  id: string
  name: string
  color: string
  startPath: string | null // the event the age begins on (null = the very first event)
}

export const AGE_COLORS = ['#7f1d1d', '#1e3a8a', '#14532d', '#713f12', '#581c87', '#155e75', '#831843', '#3f3f46']

function eventNotes() {
  return (getVaultIndex()?.notes ?? []).filter((n) => n.section === 'events')
}

// Adds new Events notes to the end of the timeline and makes sure there is
// always at least one age.
export function syncTimeline(): void {
  const db = getDb()
  const notes = eventNotes()
  const have = new Set((db.prepare('SELECT note_path FROM timeline_positions').all() as { note_path: string }[]).map((r) => r.note_path))
  const fresh = notes.filter((n) => !have.has(n.path))
  if (fresh.length) {
    let x = (db.prepare('SELECT COALESCE(MAX(x), -?) AS m FROM timeline_positions').get(EVENT_GAP) as { m: number }).m + EVENT_GAP
    const ins = db.prepare('INSERT OR IGNORE INTO timeline_positions (note_path, x, y, year_label, seen, created_at) VALUES (?, ?, 0, \'\', 0, ?)')
    const now = new Date().toISOString()
    // A first-time timeline starts already seen; only later additions are "new".
    const firstTime = have.size === 0
    for (const n of fresh) {
      ins.run(n.path, x, now)
      if (firstTime) db.prepare('UPDATE timeline_positions SET seen = 1 WHERE note_path = ?').run(n.path)
      x += EVENT_GAP
    }
  }
  const ages = db.prepare('SELECT COUNT(*) AS n FROM timeline_ages').get() as { n: number }
  if (ages.n === 0) {
    db.prepare('INSERT INTO timeline_ages (id, name, color, start_path, created_at) VALUES (?, ?, ?, NULL, ?)')
      .run(uuidv4(), 'The First Age', AGE_COLORS[0], new Date().toISOString())
  }
}

export function getTimeline(): { events: TimelineEventOut[]; ages: TimelineAgeOut[]; vault: boolean } {
  const ix = getVaultIndex()
  if (!ix) return { events: [], ages: [], vault: false }
  syncTimeline()
  const db = getDb()
  const pos = new Map((db.prepare('SELECT * FROM timeline_positions').all() as PosRow[]).map((r) => [r.note_path, r]))
  const events = eventNotes()
    .map((n) => {
      const p = pos.get(n.path)!
      return { path: n.path, name: n.name, summary: n.summary, tags: n.tags, image: n.image, x: p.x, y: p.y, year: p.year_label, isNew: !p.seen }
    })
    .sort((a, b) => a.x - b.x || a.y - b.y)

  // An age whose first event was deleted begins on the next event after where
  // that one stood, so it never vanishes.
  const rows = db.prepare('SELECT * FROM timeline_ages ORDER BY created_at').all() as AgeRow[]
  const present = new Set(events.map((e) => e.path))
  const ages = rows.map((a) => {
    let startPath = a.start_path
    if (startPath && !present.has(startPath)) {
      const gone = pos.get(startPath)
      const next = gone ? events.find((e) => e.x >= gone.x) : undefined
      startPath = next ? next.path : null
    }
    return { id: a.id, name: a.name, color: a.color, startPath }
  })
  return { events, ages, vault: true }
}

export function registerTimelineHandlers(): void {
  ipcMain.handle('timeline:get', () => getTimeline())

  ipcMain.handle('timeline:move', (_e, path: string, x: number, y: number) => {
    getDb().prepare('UPDATE timeline_positions SET x = ?, y = ? WHERE note_path = ?').run(Number(x) || 0, Number(y) || 0, path)
    return getTimeline()
  })

  ipcMain.handle('timeline:setYear', (_e, path: string, label: string) => {
    getDb().prepare('UPDATE timeline_positions SET year_label = ? WHERE note_path = ?').run(String(label ?? '').slice(0, 60), path)
    return getTimeline()
  })

  ipcMain.handle('timeline:seen', (_e, path: string) => {
    getDb().prepare('UPDATE timeline_positions SET seen = 1 WHERE note_path = ?').run(path)
    return getTimeline()
  })

  // From the Queue: put an event just before another one (or at the end).
  ipcMain.handle('timeline:reorder', (_e, path: string, beforePath: string | null) => {
    const { events } = getTimeline()
    const moving = events.find((e) => e.path === path)
    if (!moving) return getTimeline()
    const rest = events.filter((e) => e.path !== path)
    const at = beforePath ? rest.findIndex((e) => e.path === beforePath) : rest.length
    const prev = at > 0 ? rest[at - 1] : null
    const next = at >= 0 && at < rest.length ? rest[at] : null
    let x: number
    if (prev && next) x = (prev.x + next.x) / 2
    else if (next) x = next.x - EVENT_GAP
    else if (prev) x = prev.x + EVENT_GAP
    else x = 0
    // Too crowded to fit between them: spread everything out evenly.
    if (prev && next && Math.abs(next.x - prev.x) < 2) {
      const order = [...rest.slice(0, at), moving, ...rest.slice(at)]
      const stmt = getDb().prepare('UPDATE timeline_positions SET x = ? WHERE note_path = ?')
      order.forEach((e, i) => stmt.run(i * EVENT_GAP, e.path))
      return getTimeline()
    }
    getDb().prepare('UPDATE timeline_positions SET x = ? WHERE note_path = ?').run(x, path)
    return getTimeline()
  })

  ipcMain.handle('timeline:addAge', (_e, data: { name: string; color?: string; startPath: string }) => {
    const db = getDb()
    const { ages, events } = getTimeline()
    if (ages.some((a) => a.startPath === data.startPath)) return { error: 'An age already begins on that event.', ...getTimeline() }
    if (events[0]?.path === data.startPath) return { error: 'The first age always holds the first event.', ...getTimeline() }
    const color = data.color || AGE_COLORS[ages.length % AGE_COLORS.length]
    db.prepare('INSERT INTO timeline_ages (id, name, color, start_path, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(uuidv4(), String(data.name || 'New age').slice(0, 80), color, data.startPath, new Date().toISOString())
    return getTimeline()
  })

  ipcMain.handle('timeline:updateAge', (_e, id: string, changes: { name?: string; color?: string; startPath?: string | null }) => {
    const db = getDb()
    const { ages, events } = getTimeline()
    if (changes.startPath !== undefined && ages.some((a) => a.id !== id && a.startPath === changes.startPath)) {
      return { error: 'An age already begins on that event.', ...getTimeline() }
    }
    if (changes.startPath && events[0]?.path === changes.startPath) {
      return { error: 'The first age always holds the first event.', ...getTimeline() }
    }
    if (changes.name !== undefined) db.prepare('UPDATE timeline_ages SET name = ? WHERE id = ?').run(String(changes.name).slice(0, 80), id)
    if (changes.color !== undefined) db.prepare('UPDATE timeline_ages SET color = ? WHERE id = ?').run(changes.color, id)
    if (changes.startPath !== undefined) db.prepare('UPDATE timeline_ages SET start_path = ? WHERE id = ?').run(changes.startPath, id)
    return getTimeline()
  })

  // The events of a deleted age join the age before it. The last age can't go.
  ipcMain.handle('timeline:deleteAge', (_e, id: string) => {
    const db = getDb()
    const n = (db.prepare('SELECT COUNT(*) AS n FROM timeline_ages').get() as { n: number }).n
    if (n <= 1) return { error: 'There is always at least one age.', ...getTimeline() }
    db.prepare('DELETE FROM timeline_ages WHERE id = ?').run(id)
    return getTimeline()
  })
}
