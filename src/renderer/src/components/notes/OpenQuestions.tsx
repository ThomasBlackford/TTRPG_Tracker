import { useEffect, useMemo, useState } from 'react'
import { HelpCircle } from 'lucide-react'
import type { NoteSection, OpenQuestionNote } from '../../types'
import { useVaultStore } from '../../store/vaultStore'
import { SECTION_META, sectionLabel } from '../../lib/vault'

// Every "## Open…" section across the vault in one list — what still needs
// deciding before the next session. Blanks written as ___ are highlighted.
export function OpenQuestions({ onOpen }: { onOpen: (path: string) => void }) {
  const { status, index } = useVaultStore()
  const [items, setItems] = useState<OpenQuestionNote[] | null>(null)
  const [onlyBlanks, setOnlyBlanks] = useState(false)
  const [section, setSection] = useState<NoteSection | 'all'>('all')

  useEffect(() => {
    window.api.vault.openQuestions().then(setItems)
  }, [status?.version])

  const shown = useMemo(() => {
    return (items ?? [])
      .filter((n) => section === 'all' || n.section === section)
      .map((n) => ({
        ...n,
        groups: n.groups
          .map((g) => ({ ...g, items: onlyBlanks ? g.items.filter((i) => /_{3,}/.test(i)) : g.items }))
          .filter((g) => g.items.length)
      }))
      .filter((n) => n.groups.length)
  }, [items, onlyBlanks, section])

  const sections = [...new Set((items ?? []).map((n) => n.section))]
  const total = shown.reduce((s, n) => s + n.groups.reduce((a, g) => a + g.items.length, 0), 0)

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="px-8 py-6 max-w-4xl">
        <h1 className="font-display text-xl text-white font-semibold flex items-center gap-2"><HelpCircle size={18} className="text-amber-400" /> Open questions</h1>
        <p className="text-xs text-slate-500 mt-1">Everything under a heading starting with “Open”, across your notes. Answer them in Obsidian and they leave this list.</p>

        <div className="flex flex-wrap items-center gap-2 mt-4 mb-5">
          <button onClick={() => setSection('all')} className={`px-2.5 py-1 text-xs border ${section === 'all' ? 'border-amber-500/60 text-amber-200 bg-amber-500/10' : 'border-border text-slate-400 hover:text-white'}`}>All</button>
          {sections.map((s) => (
            <button key={s} onClick={() => setSection(s)} className={`px-2.5 py-1 text-xs border ${section === s ? 'border-amber-500/60 text-amber-200 bg-amber-500/10' : 'border-border text-slate-400 hover:text-white'}`}>
              {sectionLabel(index, s)}
            </button>
          ))}
          <label className="ml-auto flex items-center gap-2 text-xs text-slate-400">
            <input type="checkbox" checked={onlyBlanks} onChange={(e) => setOnlyBlanks(e.target.checked)} /> Only blanks (___)
          </label>
        </div>

        {items === null ? (
          <p className="text-sm text-slate-600">Reading your notes…</p>
        ) : shown.length === 0 ? (
          <p className="text-sm text-slate-500">Nothing open. {items.length === 0 && 'Add a “## Open” heading to a note to collect questions here.'}</p>
        ) : (
          <>
            <p className="text-[10px] uppercase tracking-[0.25em] text-slate-600 mb-3">{total} open item{total === 1 ? '' : 's'} in {shown.length} note{shown.length === 1 ? '' : 's'}</p>
            <div className="space-y-4">
              {shown.map((n) => (
                <div key={n.path} className="border border-border bg-white/[0.02]">
                  <button onClick={() => onOpen(n.path)} className="w-full flex items-center gap-2 px-4 py-2 border-b border-border text-left hover:bg-white/[0.03]">
                    <span className="w-2 h-2" style={{ background: SECTION_META[n.section].color }} />
                    <span className="text-sm text-white font-medium">{n.name}</span>
                    <span className="text-[10px] uppercase tracking-wider text-slate-600 ml-auto">{sectionLabel(index, n.section)}</span>
                  </button>
                  <div className="px-4 py-2 space-y-2">
                    {n.groups.map((g, gi) => (
                      <div key={gi}>
                        {g.heading.toLowerCase() !== 'open' && <p className="text-[11px] text-slate-500 mb-0.5">{g.heading}</p>}
                        <ul className="space-y-0.5">
                          {g.items.map((it, i) => (
                            <li key={i} className="text-[13px] text-slate-300 flex gap-2">
                              <span className="text-slate-600">•</span>
                              <span>
                                {it.split(/(_{3,})/).map((part, pi) =>
                                  /_{3,}/.test(part)
                                    ? <span key={pi} className="inline-block min-w-[3rem] border-b-2 border-amber-500/70 mx-0.5" />
                                    : <span key={pi}>{part.replace(/\[\[([^\]|]+)\|?([^\]]*)\]\]/g, (_m, a, b) => b || a)}</span>
                                )}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
