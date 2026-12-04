import { useEffect, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { useUIStore } from '../../store/uiStore'
import { useNoteStore } from '../../store/noteStore'
import { useVaultStore } from '../../store/vaultStore'
import type { NoteSearchHit } from '../../types'
import { SECTION_META, sectionLabel } from '../../lib/vault'

// Ctrl+K: find any note in the vault by name, tag or text, and open it
// without leaving the page you're on.
export function GlobalSearch() {
  const { isSearchOpen, setSearchOpen, setCurrentPage } = useUIStore()
  const { openNote } = useNoteStore()
  const { index, status } = useVaultStore()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<NoteSearchHit[]>([])
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen(true)
      }
      if (e.key === 'Escape' && isSearchOpen) close()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [isSearchOpen])

  useEffect(() => {
    if (isSearchOpen) setTimeout(() => inputRef.current?.focus(), 50)
    else { setQuery(''); setResults([]) }
  }, [isSearchOpen])

  useEffect(() => {
    if (!query.trim()) { setResults([]); return }
    const t = setTimeout(() => {
      window.api.vault.search(query).then((r) => { setResults(r); setActive(0) })
    }, 120)
    return () => clearTimeout(t)
  }, [query])

  function close() {
    setSearchOpen(false)
  }

  function pick(hit: NoteSearchHit) {
    openNote(hit.path)
    close()
  }

  if (!isSearchOpen) return null

  const noVault = !status?.root

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}>
      <div className="modal max-w-2xl mx-4">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border">
          <Search size={18} className="text-slate-400 flex-shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)) }
              if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)) }
              if (e.key === 'Enter' && results[active]) pick(results[active])
            }}
            placeholder="Search your notes — names, #tags, anything you wrote…"
            className="flex-1 bg-transparent text-slate-100 placeholder:text-slate-500 focus:outline-none text-sm"
          />
          <button onClick={close} className="text-slate-500 hover:text-slate-300 transition-colors"><X size={16} /></button>
        </div>

        <div className="max-h-96 overflow-y-auto py-2">
          {noVault ? (
            <div className="text-center py-8">
              <p className="text-slate-500 text-sm">No vault linked yet.</p>
              <button onClick={() => { setCurrentPage('notes'); close() }} className="mt-2 text-xs text-amber-400 hover:text-amber-300">Link your Obsidian vault →</button>
            </div>
          ) : results.length === 0 ? (
            <p className="text-slate-600 text-sm text-center py-8">
              {query.trim() ? `Nothing found for “${query}”` : `${index?.notes.length ?? 0} notes in your vault`}
            </p>
          ) : (
            results.map((r, i) => (
              <button
                key={r.path}
                onClick={() => pick(r)}
                onMouseEnter={() => setActive(i)}
                className={`w-full flex items-start gap-3 px-4 py-2.5 text-left transition-colors ${i === active ? 'bg-white/[0.06]' : ''}`}
              >
                <span className="w-2 h-2 mt-1.5 flex-shrink-0" style={{ background: SECTION_META[r.section].color }} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2">
                    <p className="text-sm text-slate-100 font-medium truncate">{r.name}</p>
                    <span className="text-[10px] text-slate-600 uppercase tracking-wider flex-shrink-0">{sectionLabel(index, r.section)}</span>
                  </div>
                  {r.snippet && <p className="text-xs text-slate-500 truncate">{r.snippet}</p>}
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
