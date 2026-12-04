import { create } from 'zustand'

// The note drawer: open any note from anywhere (search, a map pin, the party)
// without leaving the page, and keep a few notes pinned beside you during play.
const PIN_KEY = 'lk-pinned-notes'

function loadPins(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(PIN_KEY) ?? '[]')
    return Array.isArray(raw) ? raw.filter((p) => typeof p === 'string') : []
  } catch {
    return []
  }
}

interface NoteDrawerState {
  open: string | null // path shown in the drawer
  pinned: string[]
  openNote: (path: string) => void
  close: () => void
  togglePin: (path: string) => void
}

export const useNoteStore = create<NoteDrawerState>((set, get) => ({
  open: null,
  pinned: loadPins(),
  openNote: (path) => set({ open: path }),
  close: () => set({ open: null }),
  togglePin: (path) => {
    const pinned = get().pinned.includes(path) ? get().pinned.filter((p) => p !== path) : [...get().pinned, path].slice(-8)
    localStorage.setItem(PIN_KEY, JSON.stringify(pinned))
    set({ pinned })
  }
}))
