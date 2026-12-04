// The linked Obsidian vault: where it is, a live index of it, and the IPC the
// renderer uses to read it. LoreKeeper never edits notes — the only writes
// are creating missing section folders, uploading map pictures, and the
// one-time export of old cards.
import { BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { existsSync, mkdirSync, statSync, watch, copyFileSync, readFileSync, type FSWatcher } from 'fs'
import { join, resolve, sep, basename, extname } from 'path'
import { getDb } from '../db'
import { getSetting, setSetting } from '../settings'
import { scanVault, detectMoves, type ContentCache, type VaultIndex } from './scan'
import {
  SECTIONS, MAP_FOLDERS, defaultFolderName, splitFrontmatter, extractHeadings, extractOpenSections,
  isImageFile, naturalCompare
} from './parse'

const SETTING_KEY = 'vault_path'

let root: string | null = null
let index: VaultIndex | null = null
let error = ''
const cache: ContentCache = new Map()
let watcher: FSWatcher | null = null
let rescanTimer: ReturnType<typeof setTimeout> | null = null
let version = 0
const listeners = new Set<(index: VaultIndex | null) => void>()

export function getVaultIndex(): VaultIndex | null {
  return index
}

export function getVaultRoot(): string | null {
  return root
}

export function onVaultChange(fn: (index: VaultIndex | null) => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// Absolute path for a vault-relative one, refusing anything that escapes the vault.
export function vaultAbs(rel: string): string | null {
  if (!root || !rel) return null
  const abs = resolve(root, rel)
  const base = resolve(root)
  if (abs !== base && !abs.startsWith(base + sep)) return null
  return abs
}

function broadcast(): void {
  version++
  for (const fn of listeners) {
    try { fn(index) } catch (e) { console.error('[vault] listener failed:', e) }
  }
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send('vault:changed', version)
  }
}

function snapshot(ix: VaultIndex | null): Parameters<typeof detectMoves>[0] {
  if (!ix) return { notes: [], images: [] }
  return {
    notes: ix.notes.map((n) => ({ path: n.path, hash: cache.get(n.path)?.hash ?? '' })),
    images: ix.images.map((i) => ({ path: i.path, size: i.size, mtime: i.mtime }))
  }
}

// Everything LoreKeeper stores against a vault path follows a rename or move.
export function relocatePaths(moves: { from: string; to: string }[]): void {
  if (!moves.length) return
  const db = getDb()
  const cols: [string, string][] = [
    ['maps', 'vault_path'],
    ['map_pins', 'note_path'],
    ['party_members', 'note_path'],
    ['faction_rep', 'note_path'],
    ['faction_hidden', 'note_path'],
    ['timeline_positions', 'note_path'],
    ['timeline_ages', 'start_path']
  ]
  const tx = db.transaction(() => {
    for (const { from, to } of moves) {
      for (const [table, col] of cols) {
        try {
          db.prepare(`UPDATE OR IGNORE ${table} SET ${col} = ? WHERE ${col} = ?`).run(to, from)
        } catch (e) {
          console.error(`[vault] relocate ${table}.${col} failed:`, e)
        }
      }
      if (/\.[^/.]+$/.test(from) && !/\.md$/i.test(from)) {
        const name = basename(to).replace(/\.[^.]+$/, '')
        db.prepare('UPDATE maps SET name = ? WHERE vault_path = ?').run(name, to)
      }
    }
  })
  tx()
}

export function rescan(): VaultIndex | null {
  if (!root) { index = null; return null }
  if (!existsSync(root)) {
    error = 'The vault folder can no longer be found. It may have been moved, renamed or disconnected.'
    index = null
    broadcast()
    return null
  }
  const before = snapshot(index)
  const hadIndex = !!index
  const next = scanVault(root, cache)
  index = next
  error = ''
  if (hadIndex) {
    const moves = detectMoves(before, snapshot(next))
    if (moves.length) relocatePaths(moves)
  }
  broadcast()
  return next
}

function scheduleRescan(): void {
  if (rescanTimer) clearTimeout(rescanTimer)
  rescanTimer = setTimeout(() => {
    rescanTimer = null
    try { rescan() } catch (e) { console.error('[vault] rescan failed:', e) }
  }, 350)
}

function startWatching(): void {
  stopWatching()
  if (!root) return
  try {
    watcher = watch(root, { recursive: true }, (_event, file) => {
      const f = String(file ?? '')
      if (f.split(/[\\/]/).some((seg) => seg.startsWith('.'))) return
      scheduleRescan()
    })
    watcher.on('error', () => scheduleRescan())
  } catch (e) {
    console.error('[vault] watching failed, changes appear on refresh only:', e)
  }
}

function stopWatching(): void {
  try { watcher?.close() } catch { /* already closed */ }
  watcher = null
}

export function setVault(path: string | null): void {
  stopWatching()
  cache.clear()
  index = null
  root = path ? resolve(path) : null
  error = ''
  setSetting(SETTING_KEY, root ?? '')
  if (root) {
    rescan()
    startWatching()
  } else {
    broadcast()
  }
}

export function initVault(): void {
  const saved = getSetting(SETTING_KEY)
  if (saved) {
    root = saved
    try { rescan() } catch (e) { console.error('[vault] first scan failed:', e) }
    startWatching()
  }
}

export function closeVault(): void {
  stopWatching()
  if (rescanTimer) clearTimeout(rescanTimer)
}

function status() {
  return {
    root,
    ok: !!index,
    error,
    version,
    sections: index?.sections ?? [],
    problems: index?.problems ?? [],
    missing: index ? index.sections.filter((s) => s.key !== 'unsorted' && !s.folder).map((s) => s.key) : [],
    obsidianVault: root ? findObsidianRoot(root) : null
  }
}

// The real vault may sit above the chosen folder (the folder holding .obsidian).
function findObsidianRoot(start: string): string | null {
  let dir = resolve(start)
  for (let i = 0; i < 12; i++) {
    if (existsSync(join(dir, '.obsidian'))) return dir
    const up = resolve(dir, '..')
    if (up === dir) break
    dir = up
  }
  return null
}

function noteText(rel: string): string | null {
  const abs = vaultAbs(rel)
  if (!abs || !rel.toLowerCase().endsWith('.md')) return null
  const hit = cache.get(rel)
  try {
    const st = statSync(abs)
    if (hit && hit.mtime === st.mtimeMs && hit.size === st.size) return hit.text
    return readFileSync(abs, 'utf8')
  } catch {
    return null
  }
}

function uniqueTarget(dir: string, fileName: string): string {
  const ext = extname(fileName)
  const stem = fileName.slice(0, fileName.length - ext.length)
  let candidate = join(dir, fileName)
  for (let n = 2; existsSync(candidate); n++) candidate = join(dir, `${stem} (${n})${ext}`)
  return candidate
}

export function relPath(abs: string): string {
  return abs.slice(resolve(root!).length + 1).replace(/\\/g, '/')
}

// Creates the numbered folders the vault is missing, plus the map folders in Assets.
export function createMissingFolders(): { created: string[] } {
  if (!root || !index) return { created: [] }
  const created: string[] = []
  for (const def of SECTIONS) {
    const s = index.sections.find((x) => x.key === def.key)
    if (s?.folder) continue
    const name = defaultFolderName(def)
    mkdirSync(join(root, name), { recursive: true })
    created.push(name)
  }
  const assets = index.assetsFolder ?? defaultFolderName(SECTIONS.find((s) => s.key === 'assets')!)
  for (const f of MAP_FOLDERS) {
    const dir = join(root, assets, 'Maps', f.name)
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true })
      created.push(`${assets}/Maps/${f.name}`)
    }
  }
  rescan()
  return { created }
}

export function registerVaultHandlers(): void {
  ipcMain.handle('vault:status', () => status())

  ipcMain.handle('vault:index', () => index)

  ipcMain.handle('vault:refresh', () => {
    rescan()
    return status()
  })

  ipcMain.handle('vault:choose', async () => {
    const pick = await dialog.showOpenDialog({
      title: 'Choose the folder that holds your numbered note folders',
      properties: ['openDirectory']
    })
    if (pick.canceled || !pick.filePaths.length) return status()
    setVault(pick.filePaths[0])
    return status()
  })

  ipcMain.handle('vault:set', (_e, path: string | null) => {
    setVault(path)
    return status()
  })

  ipcMain.handle('vault:note', (_e, rel: string) => {
    const text = noteText(rel)
    if (text == null || !index) return null
    const meta = index.notes.find((n) => n.path === rel) ?? null
    const { data, body } = splitFrontmatter(text)
    const backlinks = index.notes
      .filter((n) => n.links.includes(rel))
      .map((n) => ({ path: n.path, name: n.name, section: n.section }))
      .sort((a, b) => naturalCompare(a.name, b.name))
    return { path: rel, meta, frontmatter: data, body, headings: extractHeadings(body), backlinks }
  })

  ipcMain.handle('vault:search', (_e, q: string) => {
    const query = String(q ?? '').trim().toLowerCase()
    if (!query || !index) return []
    const hits: { path: string; name: string; section: string; snippet: string; score: number }[] = []
    for (const n of index.notes) {
      const name = n.name.toLowerCase()
      const text = cache.get(n.path)?.text ?? ''
      const lower = text.toLowerCase()
      let score = 0
      if (name === query) score = 100
      else if (name.startsWith(query)) score = 80
      else if (name.includes(query)) score = 60
      else if (n.tags.some((t) => t.toLowerCase() === query.replace(/^#/, ''))) score = 50
      const at = lower.indexOf(query)
      if (!score && at >= 0) score = 20
      if (!score) continue
      let snippet = n.summary
      if (at >= 0 && score < 60) {
        const start = Math.max(0, at - 50)
        snippet = (start > 0 ? '…' : '') + text.slice(start, at + query.length + 70).replace(/\s+/g, ' ').trim()
      }
      hits.push({ path: n.path, name: n.name, section: n.section, snippet, score })
    }
    return hits.sort((a, b) => b.score - a.score || naturalCompare(a.name, b.name)).slice(0, 40)
  })

  // Every "## Open…" section across the vault — for session prep.
  ipcMain.handle('vault:openQuestions', () => {
    if (!index) return []
    const out: { path: string; name: string; section: string; groups: { heading: string; items: string[] }[] }[] = []
    for (const n of index.notes) {
      const text = cache.get(n.path)?.text ?? noteText(n.path) ?? ''
      const groups = extractOpenSections(splitFrontmatter(text).body)
      if (groups.length) out.push({ path: n.path, name: n.name, section: n.section, groups: groups.map((g) => ({ heading: g.heading, items: g.items })) })
    }
    return out
  })

  ipcMain.handle('vault:openInObsidian', (_e, rel: string) => {
    const abs = vaultAbs(rel)
    if (!abs) return { ok: false }
    void shell.openExternal(`obsidian://open?path=${encodeURIComponent(abs)}`)
    return { ok: true }
  })

  ipcMain.handle('vault:revealFolder', () => {
    if (root) void shell.openPath(root)
  })

  ipcMain.handle('vault:createMissingFolders', () => createMissingFolders())

  // Copies a picture into a folder inside Assets, never over an existing file.
  ipcMain.handle('vault:uploadImage', async (_e, folderRel: string) => {
    if (!root || !index?.assetsFolder) return { ok: false, error: 'Your vault has no Assets folder (07). Create it first.' }
    const target = vaultAbs(folderRel || index.assetsFolder)
    if (!target || !relPath(target).startsWith(index.assetsFolder)) return { ok: false, error: 'Pictures can only be added inside the Assets folder.' }
    const pick = await dialog.showOpenDialog({
      title: 'Add a map picture to your vault',
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp'] }],
      properties: ['openFile']
    })
    if (pick.canceled || !pick.filePaths.length) return { ok: false, canceled: true }
    const src = pick.filePaths[0]
    if (!isImageFile(src)) return { ok: false, error: 'That file is not a picture.' }
    mkdirSync(target, { recursive: true })
    const dest = uniqueTarget(target, basename(src))
    copyFileSync(src, dest)
    rescan()
    return { ok: true, path: relPath(dest) }
  })
}

export { uniqueTarget }
