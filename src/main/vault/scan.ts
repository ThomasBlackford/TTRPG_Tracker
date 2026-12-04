// Reads a vault folder into an index of sections, notes and pictures. Uses fs
// but not electron, so tests can run it against a temp folder.
import { readdirSync, readFileSync, statSync } from 'fs'
import { join } from 'path'
import { createHash } from 'crypto'
import {
  SECTIONS, type SectionKey, parsePrefix, sectionForNumber, isImageFile,
  splitFrontmatter, extractTags, extractLinks, extractHeadings, extractSummary, isGmHeading,
  resolveLink, naturalCompare, stripMd, baseName, dirName, mapKindFor
} from './parse'

import type { NoteSection, VaultSection, VaultNote, VaultImage, VaultProblem, VaultIndex } from './types'
export type { NoteSection, VaultSection, VaultNote, VaultImage, VaultProblem, VaultIndex }

interface CacheEntry {
  mtime: number
  size: number
  text: string
  hash: string
}

// Content of every note, kept between scans so only changed files are re-read.
export type ContentCache = Map<string, CacheEntry>

const SKIP = new Set(['node_modules'])

interface Walked {
  notes: { rel: string; mtime: number; size: number }[]
  images: { rel: string; mtime: number; size: number }[]
}

function walk(root: string): Walked {
  const out: Walked = { notes: [], images: [] }
  const visit = (rel: string, depth: number): void => {
    if (depth > 12) return
    let entries: import('fs').Dirent[]
    try {
      entries = readdirSync(join(root, rel), { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      if (e.name.startsWith('.') || SKIP.has(e.name)) continue
      const childRel = rel ? `${rel}/${e.name}` : e.name
      if (e.isDirectory()) visit(childRel, depth + 1)
      else if (e.isFile()) {
        const lower = e.name.toLowerCase()
        if (!lower.endsWith('.md') && !isImageFile(e.name)) continue
        let st: import('fs').Stats
        try { st = statSync(join(root, childRel)) } catch { continue }
        const item = { rel: childRel, mtime: st.mtimeMs, size: st.size }
        if (lower.endsWith('.md')) out.notes.push(item)
        else out.images.push(item)
      }
    }
  }
  visit('', 0)
  return out
}

function topFolders(root: string): string[] {
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !SKIP.has(e.name))
      .map((e) => e.name)
  } catch {
    return []
  }
}

export function readCached(root: string, rel: string, mtime: number, size: number, cache: ContentCache): CacheEntry {
  const hit = cache.get(rel)
  if (hit && hit.mtime === mtime && hit.size === size) return hit
  let text = ''
  try {
    text = size > 4_000_000 ? '' : readFileSync(join(root, rel), 'utf8')
  } catch { /* unreadable: treat as empty */ }
  const entry = { mtime, size, text, hash: createHash('sha1').update(text).digest('hex') }
  cache.set(rel, entry)
  return entry
}

export function scanVault(root: string, cache: ContentCache = new Map()): VaultIndex {
  const problems: VaultProblem[] = []

  // Which top folder is which section, by number.
  const bySection = new Map<SectionKey, string>()
  const strayFolders: string[] = []
  const sortedTop = topFolders(root).sort(naturalCompare)
  for (const name of sortedTop) {
    const p = parsePrefix(name)
    const def = p ? sectionForNumber(p.num) : null
    if (!def) { strayFolders.push(name); continue }
    if (bySection.has(def.key)) {
      problems.push({
        kind: 'duplicate-number',
        message: `Two folders start with ${String(def.num).padStart(2, '0')}: "${bySection.get(def.key)}" is used, "${name}" is shown under Unsorted.`,
        paths: [bySection.get(def.key)!, name]
      })
      strayFolders.push(name)
      continue
    }
    bySection.set(def.key, name)
  }
  const folderToSection = new Map<string, SectionKey>([...bySection].map(([k, f]) => [f, k]))
  const assetsFolder = bySection.get('assets') ?? null

  const walked = walk(root)
  const notePaths = walked.notes.map((n) => n.rel)
  const imagePaths = walked.images.map((i) => i.rel)

  const images: VaultImage[] = walked.images
    .map((i) => {
      const inAssets = !!assetsFolder && i.rel.startsWith(assetsFolder + '/')
      const assetsPath = inAssets ? i.rel.slice(assetsFolder!.length + 1) : null
      return {
        path: i.rel,
        name: baseName(i.rel),
        folder: dirName(i.rel),
        inAssets,
        assetsPath,
        mapKind: assetsPath ? mapKindFor(assetsPath) : null,
        size: i.size,
        mtime: i.mtime
      }
    })
    .sort((a, b) => naturalCompare(a.path, b.path))

  // A folder of pictures named after a note gives that note its picture
  // (e.g. Assets/Mon Es Seteint/… for the note "Mon Es Seteint").
  const picsByFolderName = new Map<string, string>()
  const picsByBaseName = new Map<string, string>()
  for (const img of images) {
    if (!img.inAssets) continue
    const folderName = baseName(img.folder).toLowerCase()
    if (folderName && !picsByFolderName.has(folderName)) picsByFolderName.set(folderName, img.path)
    const stem = img.name.replace(/\.[^.]+$/, '').toLowerCase()
    if (!picsByBaseName.has(stem)) picsByBaseName.set(stem, img.path)
  }

  const notes: VaultNote[] = walked.notes.map((n) => {
    const entry = readCached(root, n.rel, n.mtime, n.size, cache)
    const { data, body } = splitFrontmatter(entry.text)
    const top = n.rel.includes('/') ? n.rel.split('/')[0] : null
    const section: NoteSection = top && folderToSection.has(top) ? folderToSection.get(top)! : 'unsorted'
    const inner = top ? n.rel.slice(top.length + 1) : n.rel
    const folder = section === 'unsorted' ? (top ?? '') : dirName(inner)
    const name = stripMd(baseName(n.rel))
    const tags = extractTags(body, data)
    const links: string[] = []
    const unresolved: string[] = []
    const embeds: string[] = []
    for (const l of extractLinks(body)) {
      const isImg = isImageFile(l.target)
      const hit = resolveLink(l.target, n.rel, isImg ? imagePaths : notePaths, !isImg)
      if (isImg) { if (hit && !embeds.includes(hit)) embeds.push(hit) }
      else if (hit) { if (hit !== n.rel && !links.includes(hit)) links.push(hit) }
      else if (!l.embed && !unresolved.includes(l.target)) unresolved.push(l.target)
    }
    const lowerName = name.toLowerCase()
    const image = embeds[0] ?? picsByFolderName.get(lowerName) ?? picsByBaseName.get(lowerName) ?? null
    const tagSet = new Set(tags.map((t) => t.toLowerCase()))
    return {
      path: n.rel,
      name,
      section,
      folder,
      tags,
      links,
      unresolved,
      embeds,
      image,
      summary: extractSummary(body),
      gmOnly: section === 'gm' || tagSet.has('gm-only') || tagSet.has('dm-only'),
      hasGmSection: extractHeadings(body).some((h) => isGmHeading(h.text)),
      mtime: n.mtime,
      size: n.size
    }
  })
  notes.sort((a, b) => naturalCompare(a.path, b.path))

  // Same name in two places — links can only reach one of them.
  const byName = new Map<string, string[]>()
  for (const n of notes) {
    const k = n.name.toLowerCase()
    byName.set(k, [...(byName.get(k) ?? []), n.path])
  }
  for (const [, paths] of byName) {
    if (paths.length > 1) {
      problems.push({ kind: 'duplicate-name', message: `"${stripMd(baseName(paths[0]))}" exists ${paths.length} times.`, paths })
    }
  }

  const subfoldersOf = (folder: string): string[] => {
    try {
      return readdirSync(join(root, folder), { withFileTypes: true })
        .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
        .map((e) => e.name)
        .sort(naturalCompare)
    } catch {
      return []
    }
  }

  const sections: VaultSection[] = SECTIONS.map((def) => {
    const folder = bySection.get(def.key) ?? null
    const label = folder ? parsePrefix(folder)?.label || def.name : def.name
    return {
      key: def.key,
      num: def.num,
      folder,
      label,
      subfolders: folder ? subfoldersOf(folder) : [],
      noteCount: notes.filter((n) => n.section === def.key).length
    }
  })
  sections.push({
    key: 'unsorted',
    num: null,
    folder: null,
    label: 'Unsorted',
    subfolders: strayFolders,
    noteCount: notes.filter((n) => n.section === 'unsorted').length
  })

  // Forget cached text for files that no longer exist.
  const alive = new Set(notePaths)
  for (const k of [...cache.keys()]) if (!alive.has(k)) cache.delete(k)

  return { root, sections, notes, images, assetsFolder, problems, scannedAt: Date.now() }
}

// Files that disappeared and reappeared elsewhere between two scans — renames
// and moves made in Obsidian. Notes are matched by content, pictures by size
// and modified time (both survive a rename).
export function detectMoves(
  before: { notes: { path: string; hash: string }[]; images: { path: string; size: number; mtime: number }[] },
  after: { notes: { path: string; hash: string }[]; images: { path: string; size: number; mtime: number }[] }
): { from: string; to: string }[] {
  const moves: { from: string; to: string }[] = []
  const match = <T extends { path: string }>(a: T[], b: T[], key: (x: T) => string): void => {
    const afterPaths = new Set(b.map((x) => x.path))
    const beforePaths = new Set(a.map((x) => x.path))
    const gone = a.filter((x) => !afterPaths.has(x.path))
    const added = b.filter((x) => !beforePaths.has(x.path))
    for (const g of gone) {
      const k = key(g)
      const candidates = added.filter((x) => key(x) === k)
      const sameName = candidates.filter((x) => baseName(x.path) === baseName(g.path))
      const pick = candidates.length === 1 ? candidates[0] : sameName.length === 1 ? sameName[0] : null
      if (pick) {
        moves.push({ from: g.path, to: pick.path })
        added.splice(added.indexOf(pick), 1)
      }
    }
  }
  match(before.notes, after.notes, (n) => n.hash)
  match(before.images, after.images, (i) => `${i.size}:${Math.round(i.mtime)}`)
  return moves
}
