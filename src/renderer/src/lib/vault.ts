import { resolveLink, isImageFile, SECTIONS } from '../../../main/vault/parse'
import type { NoteSection, VaultIndex, VaultNote } from '../types'

export { resolveLink, isImageFile, SECTIONS }

// Absolute path of a vault file on this machine.
export function vaultAbsPath(root: string, rel: string): string {
  const sep = root.includes('\\') ? '\\' : '/'
  return root.replace(/[\\/]+$/, '') + sep + rel.split('/').join(sep)
}

// A file:// URL that survives spaces, # and other characters in names.
export function fileUrl(absPath: string): string {
  const parts = absPath.replace(/\\/g, '/').split('/')
  const encoded = parts.map((p, i) => (i === 0 && /^[A-Za-z]:$/.test(p) ? p : encodeURIComponent(p))).join('/')
  return encoded.startsWith('/') ? `file://${encoded}` : `file:///${encoded}`
}

export function vaultUrl(root: string | null | undefined, rel: string | null | undefined): string | null {
  if (!root || !rel) return null
  return fileUrl(vaultAbsPath(root, rel))
}

export const SECTION_META: Record<NoteSection, { label: string; color: string }> = {
  sessions: { label: 'Sessions', color: '#94a3b8' },
  items: { label: 'Items', color: '#22c55e' },
  npcs: { label: 'NPCs', color: '#3b82f6' },
  pcs: { label: 'Player Characters', color: '#38bdf8' },
  locations: { label: 'Locations', color: '#f97316' },
  factions: { label: 'Factions', color: '#ef4444' },
  lore: { label: 'Lore', color: '#a855f7' },
  assets: { label: 'Assets', color: '#eab308' },
  handouts: { label: 'Handouts', color: '#14b8a6' },
  gm: { label: 'GM Only', color: '#dc2626' },
  events: { label: 'Events', color: '#f59e0b' },
  unsorted: { label: 'Unsorted', color: '#64748b' }
}

// The label the DM gave the section's folder ("Factions & Organizations"),
// falling back to the standard name.
export function sectionLabel(index: VaultIndex | null, key: NoteSection): string {
  return index?.sections.find((s) => s.key === key)?.label ?? SECTION_META[key].label
}

// Notes for a Player Character: a hand-picked note, else one with the same name.
export function noteForCharacter(index: VaultIndex | null, name: string, notePath: string | null): VaultNote | null {
  if (!index) return null
  if (notePath) return index.notes.find((n) => n.path === notePath) ?? null
  const lower = name.trim().toLowerCase()
  return (
    index.notes.find((n) => n.section === 'pcs' && n.name.toLowerCase() === lower) ??
    index.notes.find((n) => n.section === 'pcs' && lower.startsWith(n.name.toLowerCase() + ' ')) ??
    null
  )
}
