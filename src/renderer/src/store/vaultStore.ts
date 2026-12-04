import { create } from 'zustand'
import type { VaultIndex, VaultNote, VaultStatus, VaultImage } from '../types'

// The linked vault, kept fresh: the main process tells us whenever a file
// changes, and we re-read the index.
interface VaultState {
  status: VaultStatus | null
  index: VaultIndex | null
  byPath: Map<string, VaultNote>
  imagesByPath: Map<string, VaultImage>
  loaded: boolean
  load: () => Promise<void>
  setStatus: (s: VaultStatus) => void
}

let started = false

export const useVaultStore = create<VaultState>((set, get) => ({
  status: null,
  index: null,
  byPath: new Map(),
  imagesByPath: new Map(),
  loaded: false,

  load: async () => {
    const [status, index] = await Promise.all([window.api.vault.status(), window.api.vault.index()])
    set({
      status,
      index,
      byPath: new Map((index?.notes ?? []).map((n) => [n.path, n])),
      imagesByPath: new Map((index?.images ?? []).map((i) => [i.path, i])),
      loaded: true
    })
  },

  setStatus: (status) => {
    set({ status })
    void get().load()
  }
}))

// Starts listening once, from the app root.
export function startVaultSync(): () => void {
  if (started) return () => {}
  started = true
  const { load } = useVaultStore.getState()
  void load()
  let timer: ReturnType<typeof setTimeout> | null = null
  const off = window.api.vault.onChanged(() => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void load(), 120)
  })
  // Picks up edits the file watcher may have missed (network drives, sleep).
  const onFocus = (): void => { void window.api.vault.refresh() }
  window.addEventListener('focus', onFocus)
  return () => {
    off()
    window.removeEventListener('focus', onFocus)
    started = false
  }
}
