import { create } from 'zustand'
import type { Card, CardType, Page } from '../types'

interface UIState {
  currentPage: Page
  setCurrentPage: (page: Page) => void

  isSearchOpen: boolean
  setSearchOpen: (open: boolean) => void

  selectedCard: Card | null
  setSelectedCard: (card: Card | null) => void

  cardForm: { open: boolean; editingCard: Card | null; defaultType: CardType; draftName: string }
  openCardForm: (defaultType?: CardType, editingCard?: Card, draftName?: string) => void
  closeCardForm: () => void

  memberForm: { open: boolean; editingId: string | null }
  openMemberForm: (editingId?: string) => void
  closeMemberForm: () => void
}

export const useUIStore = create<UIState>((set) => ({
  currentPage: 'party',
  setCurrentPage: (page) => set({ currentPage: page, selectedCard: null }),

  isSearchOpen: false,
  setSearchOpen: (open) => set({ isSearchOpen: open }),

  selectedCard: null,
  setSelectedCard: (card) => set({ selectedCard: card }),

  cardForm: { open: false, editingCard: null, defaultType: 'npc', draftName: '' },
  openCardForm: (defaultType = 'npc', editingCard, draftName = '') =>
    set({ cardForm: { open: true, editingCard: editingCard ?? null, defaultType, draftName } }),
  closeCardForm: () =>
    set((s) => ({ cardForm: { ...s.cardForm, open: false, editingCard: null } })),

  memberForm: { open: false, editingId: null },
  openMemberForm: (editingId) => set({ memberForm: { open: true, editingId: editingId ?? null } }),
  closeMemberForm: () => set({ memberForm: { open: false, editingId: null } })
}))
