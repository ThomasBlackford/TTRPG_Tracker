import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Pin, X } from 'lucide-react'
import { useNoteStore } from '../../store/noteStore'
import { useVaultStore } from '../../store/vaultStore'
import { useUIStore } from '../../store/uiStore'
import { NoteReader } from './NoteReader'
import { SECTION_META } from '../../lib/vault'

// A note opened from anywhere — search, a map pin, the party — slides in on
// the right. Pinned notes sit as tabs along its edge, a click away during play.
export function NoteDrawer() {
  const { open, pinned, openNote, close, togglePin } = useNoteStore()
  const { byPath } = useVaultStore()
  const { currentPage } = useUIStore()
  const [hoverTab, setHoverTab] = useState<string | null>(null)

  // On the Notes page the note opens in the page itself.
  const showDrawer = !!open && currentPage !== 'notes'

  // Escape closes it — unless a dialog on top (a confirm, Add to combat) has it.
  useEffect(() => {
    if (!showDrawer) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.modal-backdrop')) close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showDrawer, close])

  return createPortal(
    <>
      {pinned.length > 0 && !showDrawer && (
        <div className="fixed right-0 top-24 z-30 flex flex-col gap-1 items-end">
          {pinned.map((p) => {
            const n = byPath.get(p)
            const label = n?.name ?? p.split('/').pop()?.replace(/\.md$/, '') ?? p
            return (
              <div key={p} className="flex items-center" onMouseEnter={() => setHoverTab(p)} onMouseLeave={() => setHoverTab(null)}>
                {hoverTab === p && (
                  <button onClick={() => togglePin(p)} className="mr-1 p-1 bg-black/80 border border-border text-slate-500 hover:text-red-300" title="Unpin">
                    <X size={11} />
                  </button>
                )}
                <button
                  onClick={() => openNote(p)}
                  className="flex items-center gap-1.5 max-w-[11rem] pl-2.5 pr-3 py-1.5 bg-surface-raised/95 border border-r-0 border-border text-xs text-slate-300 hover:text-white hover:border-amber-500/50 transition-colors shadow-lg"
                  title={label}
                >
                  <Pin size={10} className="text-amber-400 flex-shrink-0" />
                  <span className="w-1.5 h-1.5 flex-shrink-0" style={{ background: SECTION_META[n?.section ?? 'unsorted'].color }} />
                  <span className="truncate">{label}</span>
                </button>
              </div>
            )
          })}
        </div>
      )}

      {showDrawer && (
        <>
          <div className="fixed inset-0 z-30" onMouseDown={close} />
          <aside className="fixed right-0 top-0 bottom-0 z-40 w-[min(560px,92vw)] flex flex-col bg-surface-base border-l border-amber-500/30 shadow-2xl animate-drawer-in">
            {pinned.length > 0 && (
              <div className="flex gap-px overflow-x-auto border-b border-border bg-black/40 flex-shrink-0">
                {pinned.map((p) => {
                  const n = byPath.get(p)
                  return (
                    <button
                      key={p}
                      onClick={() => openNote(p)}
                      className={`px-3 py-1.5 text-[11px] whitespace-nowrap transition-colors ${open === p ? 'text-white bg-amber-500/15' : 'text-slate-500 hover:text-slate-200'}`}
                    >
                      {n?.name ?? p.split('/').pop()?.replace(/\.md$/, '')}
                    </button>
                  )
                })}
              </div>
            )}
            <NoteReader path={open!} onNavigate={openNote} onClose={close} compact />
          </aside>
        </>
      )}
    </>,
    document.body
  )
}
