// The vault index shapes, shared by the main process and the renderer.
import type { SectionKey, MapKind } from './parse'

export type NoteSection = SectionKey | 'unsorted'

export interface VaultSection {
  key: NoteSection
  num: number | null
  folder: string | null // folder name on disk, null when missing
  label: string // what the app shows
  subfolders: string[] // first-level subfolders (sub-tabs)
  noteCount: number
}

export interface VaultNote {
  path: string // relative, forward slashes, with .md
  name: string
  section: NoteSection
  folder: string // path inside the section ('' at its top); for Unsorted, the stray folder
  tags: string[]
  links: string[] // resolved note paths
  unresolved: string[]
  embeds: string[] // resolved picture paths
  image: string | null // the note's picture
  summary: string
  gmOnly: boolean // whole note is GM only (GM Only folder or #gm-only)
  hasGmSection: boolean
  mtime: number
  size: number
}

export interface VaultImage {
  path: string
  name: string
  folder: string // relative folder
  inAssets: boolean
  assetsPath: string | null // path inside the Assets folder
  mapKind: MapKind | null // only for pictures in Assets
  size: number
  mtime: number
}

export interface VaultProblem {
  kind: 'duplicate-name' | 'duplicate-number'
  message: string
  paths: string[]
}

export interface VaultIndex {
  root: string
  sections: VaultSection[]
  notes: VaultNote[]
  images: VaultImage[]
  assetsFolder: string | null
  problems: VaultProblem[]
  scannedAt: number
}
