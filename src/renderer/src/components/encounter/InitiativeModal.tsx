import { useRef, useState } from 'react'
import { X, Dices, Swords } from 'lucide-react'
import type { Combatant, EncounterState } from '../../types'

interface Props {
  combatants: Combatant[]
  started: boolean
  onClose: () => void
  onSaved: (s: EncounterState) => void
  onBegin: () => void
}

const d20 = () => Math.floor(Math.random() * 20) + 1

// Type everyone's initiative in one pass — for tables that roll real dice.
// Enter or Tab moves to the next creature.
export function InitiativeModal({ combatants, started, onClose, onSaved, onBegin }: Props) {
  // The order is frozen while typing so rows don't jump under the cursor.
  const [rows] = useState(() => combatants.filter((c) => !c.is_lair))
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((c) => [c.id, c.initiative != null ? String(c.initiative) : '']))
  )
  const inputs = useRef<(HTMLInputElement | null)[]>([])

  function rollBlank(onlyMonsters: boolean) {
    setValues((v) => {
      const next = { ...v }
      for (const c of rows) {
        if (next[c.id].trim() !== '') continue
        if (onlyMonsters && c.type === 'party' && !c.companion_id) continue
        next[c.id] = String(d20() + c.init_mod)
      }
      return next
    })
  }

  async function save(thenBegin: boolean) {
    const changed = rows
      .map((c) => {
        const n = parseInt(values[c.id], 10)
        return { id: c.id, initiative: Number.isFinite(n) ? n : null, was: c.initiative }
      })
      .filter((r) => r.initiative !== r.was)
      .map(({ id, initiative }) => ({ id, initiative }))
    if (changed.length) onSaved(await window.api.encounter.setInitiatives(changed))
    if (thenBegin) onBegin()
    onClose()
  }

  return (
    <div className="modal-backdrop p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal max-w-md max-h-[88vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h2 className="font-display text-base font-semibold text-white uppercase tracking-wide">Initiative</h2>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-200"><X size={17} /></button>
        </div>

        <div className="flex gap-2 px-5 py-3 border-b border-border">
          <button onClick={() => rollBlank(true)} className="btn-ghost !py-1.5 text-xs border !border-border flex items-center gap-1.5"><Dices size={13} /> Roll blank monsters</button>
          <button onClick={() => rollBlank(false)} className="btn-ghost !py-1.5 text-xs border !border-border flex items-center gap-1.5"><Dices size={13} /> Roll all blank</button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-1.5">
          {rows.length === 0 && <p className="text-xs text-slate-600">Nobody in the fight yet.</p>}
          {rows.map((c, i) => (
            <label key={c.id} className="flex items-center gap-3">
              <span className={`flex-1 min-w-0 truncate text-sm ${c.companion_id ? 'text-teal-300' : c.type === 'party' ? 'text-sky-300' : 'text-rose-300'}`}>
                {c.name}
              </span>
              <span className="text-[11px] text-slate-600 w-8 text-right">{c.init_mod >= 0 ? '+' : ''}{c.init_mod}</span>
              <input
                ref={(el) => { inputs.current[i] = el }}
                className="input !w-20 text-center text-base"
                inputMode="numeric"
                autoFocus={i === 0}
                value={values[c.id]}
                placeholder="—"
                onFocus={(e) => e.target.select()}
                onChange={(e) => setValues((v) => ({ ...v, [c.id]: e.target.value.replace(/[^0-9-]/g, '') }))}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return
                  e.preventDefault()
                  if (i < rows.length - 1) inputs.current[i + 1]?.focus()
                  else save(false)
                }}
              />
            </label>
          ))}
        </div>

        <div className="flex justify-end gap-2 px-5 py-4 border-t border-border">
          <button onClick={onClose} className="btn-ghost">Cancel</button>
          <button onClick={() => save(false)} className={started ? 'btn-primary' : 'btn-ghost border !border-border'}>Save</button>
          {!started && (
            <button onClick={() => save(true)} className="btn-primary flex items-center gap-1.5"><Swords size={14} /> Save &amp; begin</button>
          )}
        </div>
      </div>
    </div>
  )
}
