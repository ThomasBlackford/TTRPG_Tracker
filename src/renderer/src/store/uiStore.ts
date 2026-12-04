import { create } from 'zustand'
import type { Page } from '../types'

interface UIState {
  currentPage: Page
  setCurrentPage: (page: Page) => void

  isSearchOpen: boolean
  setSearchOpen: (open: boolean) => void

  memberForm: { open: boolean; editingId: string | null }
  openMemberForm: (editingId?: string) => void
  closeMemberForm: () => void
}

export const useUIStore = create<UIState>((set) => ({
  currentPage: 'party',
  setCurrentPage: (page) => set({ currentPage: page }),

  isSearchOpen: false,
  setSearchOpen: (open) => set({ isSearchOpen: open }),

  memberForm: { open: false, editingId: null },
  openMemberForm: (editingId) => set({ memberForm: { open: true, editingId: editingId ?? null } }),
  closeMemberForm: () => set({ memberForm: { open: false, editingId: null } })
}))
