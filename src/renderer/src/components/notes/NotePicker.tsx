import { useMemo, useState } from 'react'
import { Search, X } from 'lucide-react'
import type { NoteSection, VaultNote } from '../../types'
import { useVaultStore } from '../../store/vaultStore'
import { SECTION_META } from '../../lib/vault'

// Picks a note from the vault by name. `prefer` sections are listed first
// (Locations for a map pin, Player Characters for a party member).
export function NotePicker({ value, onChange, prefer = [], placeholder = 'Search your notes…' }: {
  value: string | null
  onChange: (path: string | null, note: VaultNote | null) => void
  prefer?: NoteSection[]
  placeholder?: string
}) {
  const { index, byPath } = useVaultStore()
  const [q, setQ] = useState('')
  const picked = value ? byPath.get(value) ?? null : null

  const results = useMemo(() => {
    const notes = index?.notes ?? []
    const query = q.trim().toLowerCase()
    const rank = (n: VaultNote): number => {
      const p = prefer.indexOf(n.section)
      return p < 0 ? prefer.length : p
    }
    return notes
      .filter((n) => !query || n.name.toLowerCase().includes(query))
      .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
      .slice(0, query ? 12 : 8)
  }, [index, q, prefer])

  if (value) {
    return (
      <div className="flex items-center gap-2 p-2 bg-surface-overlay border border-border">
        <span className="w-2 h-2 flex-shrink-0" style={{ background: SECTION_META[picked?.section ?? 'unsorted'].color }} />
        <span className={`text-sm flex-1 truncate ${picked ? 'text-slate-200' : 'text-red-300'}`}>
          {picked?.name ?? `Missing: ${value.split('/').pop()?.replace(/\.md$/, '')}`}
        </span>
        <button type="button" onClick={() => onChange(null, null)} className="text-slate-500 hover:text-red-400" title="Clear"><X size={13} /></button>
      </div>
    )
  }

  return (
    <div>
      <div className="relative">
        <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
        <input className="input pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />
      </div>
      {!index ? (
        <p className="text-xs text-slate-600 mt-1.5">Link your Obsidian vault on the Notes page first.</p>
      ) : (
        <div className="mt-1 border border-border bg-surface-overlay max-h-56 overflow-y-auto">
          {results.map((n) => (
            <button type="button" key={n.path} onClick={() => { onChange(n.path, n); setQ('') }} className="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-white/5 text-left">
              <span className="w-1.5 h-1.5 flex-shrink-0" style={{ background: SECTION_META[n.section].color }} />
              <span className="text-sm text-slate-200 truncate flex-1">{n.name}</span>
              <span className="text-[10px] text-slate-600 uppercase tracking-wider">{SECTION_META[n.section].label}</span>
            </button>
          ))}
          {results.length === 0 && <p className="px-3 py-2 text-xs text-slate-600">No notes match.</p>}
        </div>
      )}
    </div>
  )
}
