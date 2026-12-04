import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Swords, X } from 'lucide-react'
import { useMonsterLibrary, searchLibrary, type LibraryEntry } from '../../lib/monsterLibrary'

// Puts an NPC from the notes into the current fight: its name and picture,
// and optionally the numbers from a statblock in the monster library.
export function AddNpcToCombat({ name, imagePath, onClose, onDone }: {
  name: string
  imagePath: string | null
  onClose: () => void
  onDone: (message: string) => void
}) {
  const { library } = useMonsterLibrary()
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<LibraryEntry | null>(null)
  const [count, setCount] = useState(1)
  const [hidden, setHidden] = useState(false)
  const [busy, setBusy] = useState(false)
  const results = useMemo(() => searchLibrary(library, query, 6), [library, query])

  async function add() {
    setBusy(true)
    const state = await window.api.encounter.getState()
    if (!state.isActive) await window.api.encounter.start()
    await window.api.encounter.addMonster({
      name,
      count,
      hidden,
      image_path: imagePath,
      ...(picked
        ? {
            hp_max: picked.hp ?? undefined,
            ac: picked.ac ?? undefined,
            init_mod: picked.init,
            xp: picked.xp,
            legendary_actions: picked.legendary || undefined,
            legendary_resistances: picked.legres || undefined,
            recharges: picked.recharges.length ? picked.recharges : undefined,
            lair: picked.lair || undefined,
            statblock: picked.statblock
          }
        : {})
    })
    onDone(`${name} joined the fight${state.isActive ? '' : ' (a new encounter was started)'}.`)
    onClose()
  }

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal max-w-md mx-4">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2"><Swords size={14} /> Add {name} to combat</h3>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-300"><X size={16} /></button>
        </div>
        <div className="p-4 space-y-4">
          <div>
            <label className="block text-xs text-slate-500 mb-1.5 uppercase tracking-wider">Statblock (optional)</label>
            {picked ? (
              <div className="flex items-center gap-2 p-2 bg-surface-overlay border border-border">
                <span className="text-sm text-slate-200 flex-1">{picked.name}</span>
                <span className="text-xs text-slate-500">CR {picked.cr} · AC {picked.ac ?? '—'} · HP {picked.hp ?? '—'}</span>
                <button onClick={() => setPicked(null)} className="text-slate-500 hover:text-red-400"><X size={13} /></button>
              </div>
            ) : (
              <>
                <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search the monster library, e.g. Veteran…" autoFocus />
                {results.length > 0 && (
                  <div className="mt-1 border border-border bg-surface-overlay">
                    {results.map((r) => (
                      <button key={r.key} onClick={() => { setPicked(r); setQuery('') }} className="w-full flex items-center gap-2 px-3 py-1.5 text-left hover:bg-white/5">
                        <span className="text-sm text-slate-200 flex-1 truncate">{r.name}</span>
                        <span className="text-xs text-slate-500">CR {r.cr}</span>
                      </button>
                    ))}
                  </div>
                )}
                <p className="text-xs text-slate-600 mt-1.5">Without one, the NPC joins with blank HP and AC — click them in the tracker to fill in.</p>
              </>
            )}
          </div>
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-sm text-slate-300">
              How many
              <input type="number" min={1} max={30} className="input w-16 py-1" value={count} onChange={(e) => setCount(Math.max(1, Math.min(30, Number(e.target.value) || 1)))} />
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input type="checkbox" checked={hidden} onChange={(e) => setHidden(e.target.checked)} /> Hidden from the TV
            </label>
          </div>
        </div>
        <div className="flex justify-end gap-2 px-4 py-3 border-t border-border">
          <button onClick={onClose} className="btn-ghost text-xs py-1.5">Cancel</button>
          <button onClick={add} disabled={busy} className="btn-primary text-xs py-1.5 disabled:opacity-50">Add to combat</button>
        </div>
      </div>
    </div>,
    document.body
  )
}
