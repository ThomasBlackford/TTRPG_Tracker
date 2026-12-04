import { useEffect, useState } from 'react'
import { X, Flame, Dices, Hand } from 'lucide-react'
import type { Combatant, ConnectedPlayer, EncounterState, RollResult } from '../../types'
import { ABILITIES } from '../../lib/dnd5e'
import { abilityMod } from './StatblockView'

type Mode = 'none' | 'normal' | 'half' | 'double'

interface Props {
  combatants: Combatant[]
  players: ConnectedPlayer[]
  rolls: RollResult[]
  attackerId: string | null
  onClose: () => void
  onApplied: (s: EncounterState) => void
}

const MODES: { id: Mode; label: string }[] = [
  { id: 'none', label: '—' },
  { id: 'normal', label: 'Full' },
  { id: 'half', label: '½' },
  { id: 'double', label: '×2' }
]

// One amount of damage over several creatures: pick who is caught, who saved,
// and apply it all as a single (undoable) step.
export function AreaDamageModal({ combatants, players, rolls, attackerId, onClose, onApplied }: Props) {
  const targets = combatants.filter((c) => !c.is_lair)
  const [amount, setAmount] = useState('')
  const [modes, setModes] = useState<Record<string, Mode>>({})
  const [dc, setDc] = useState('15')
  const [ability, setAbility] = useState('dex')
  const [saves, setSaves] = useState<Record<string, number>>({})
  const [asked, setAsked] = useState<{ at: number; clientIds: string[] } | null>(null)

  const modeOf = (id: string): Mode => modes[id] ?? 'none'
  const caught = targets.filter((c) => modeOf(c.id) !== 'none')
  const isOnline = (c: Combatant) => !c.companion_id && !!c.clientId && players.some((p) => p.clientId === c.clientId && p.online)

  function setAll(filter: (c: Combatant) => boolean) {
    setModes((m) => {
      const next = { ...m }
      for (const c of targets) if (filter(c) && (next[c.id] ?? 'none') === 'none') next[c.id] = 'normal'
      return next
    })
  }

  // Everyone caught who isn't rolling on their own device rolls here.
  function rollSaves() {
    const target = parseInt(dc) || 10
    const nextModes = { ...modes }
    const nextSaves = { ...saves }
    for (const c of caught) {
      if (isOnline(c)) continue
      const score = c.statblock?.[ability as 'dex']
      const total = Math.floor(Math.random() * 20) + 1 + (score != null ? abilityMod(score) : 0)
      nextSaves[c.id] = total
      nextModes[c.id] = total >= target ? 'half' : 'normal'
    }
    setModes(nextModes)
    setSaves(nextSaves)
  }

  async function askPlayers() {
    const clientIds = caught.filter(isOnline).map((c) => c.clientId!)
    if (clientIds.length === 0) return
    const label = `${ABILITIES.find((a) => a.key === ability)?.label} saving throw`
    await window.api.partySync.broadcast(
      { cmd: 'roll_request', rollId: crypto.randomUUID(), label, kind: 'save', ability, dc: parseInt(dc) || null },
      clientIds
    )
    setAsked({ at: Date.now(), clientIds })
  }

  // Players' answers set their own full/half as they arrive.
  useEffect(() => {
    if (!asked) return
    const target = parseInt(dc) || 10
    for (const c of caught) {
      if (!c.clientId || !asked.clientIds.includes(c.clientId) || saves[c.id] != null) continue
      const roll = rolls.find((r) => r.clientId === c.clientId && r.at >= asked.at && /saving throw/i.test(r.label))
      if (roll) {
        setSaves((s) => ({ ...s, [c.id]: roll.total }))
        setModes((m) => ({ ...m, [c.id]: roll.total >= target ? 'half' : 'normal' }))
      }
    }
  }, [rolls, asked, caught, saves, dc])

  async function apply() {
    const n = parseInt(amount)
    if (!n || caught.length === 0) return
    onApplied(await window.api.encounter.applyArea(n, caught.map((c) => ({ id: c.id, mode: modeOf(c.id) })), attackerId))
    onClose()
  }

  return (
    <div className="modal-backdrop p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal max-w-lg max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h2 className="font-display text-base font-semibold text-white uppercase tracking-wide flex items-center gap-2"><Flame size={15} className="text-amber-400" /> Area damage</h2>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-200"><X size={17} /></button>
        </div>

        <div className="px-5 py-3 border-b border-border space-y-3">
          <input className="input text-lg font-display text-center" placeholder="Damage" inputMode="numeric" autoFocus value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ''))} onKeyDown={(e) => e.key === 'Enter' && apply()} />
          <div className="flex items-center gap-2 flex-wrap text-xs">
            <span className="text-slate-500">Save</span>
            <select className="input !w-auto text-xs py-1" value={ability} onChange={(e) => setAbility(e.target.value)}>
              {ABILITIES.map((a) => <option key={a.key} value={a.key}>{a.short}</option>)}
            </select>
            <span className="text-slate-500">DC</span>
            <input className="input !w-14 text-center text-xs py-1" value={dc} onChange={(e) => setDc(e.target.value.replace(/[^0-9]/g, ''))} />
            <button onClick={rollSaves} disabled={caught.every(isOnline)} className="btn-ghost !py-1 !px-2 text-xs border !border-border flex items-center gap-1 disabled:opacity-30"><Dices size={12} /> Roll saves</button>
            <button onClick={askPlayers} disabled={!caught.some(isOnline)} className="btn-ghost !py-1 !px-2 text-xs border !border-border flex items-center gap-1 disabled:opacity-30"><Hand size={12} /> Ask players</button>
          </div>
          <div className="flex gap-3 text-[11px]">
            <button className="text-amber-400 hover:text-amber-300" onClick={() => setAll((c) => c.type === 'monster')}>All monsters</button>
            <button className="text-amber-400 hover:text-amber-300" onClick={() => setAll((c) => c.type === 'party')}>All allies</button>
            <button className="text-slate-500 hover:text-slate-300" onClick={() => { setModes({}); setSaves({}); setAsked(null) }}>Clear</button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-1">
          {targets.map((c) => (
            <div key={c.id} className={`flex items-center gap-2 px-2 py-1 border ${modeOf(c.id) === 'none' ? 'border-transparent' : 'border-border bg-surface-overlay/50'}`}>
              <span className={`flex-1 min-w-0 truncate text-sm ${c.companion_id ? 'text-teal-300' : c.type === 'party' ? 'text-sky-300' : 'text-rose-300'}`}>{c.name}</span>
              {saves[c.id] != null && <span className="text-[11px] text-slate-400" title="Saving throw">saved {saves[c.id]}</span>}
              <div className="flex">
                {MODES.map((m) => (
                  <button key={m.id} onClick={() => setModes((x) => ({ ...x, [c.id]: m.id }))}
                    className={`w-10 py-0.5 text-[11px] border -ml-px transition-colors ${modeOf(c.id) === m.id ? 'bg-amber-500/25 border-amber-500/60 text-white relative z-10' : 'border-border text-slate-500 hover:text-slate-200'}`}>
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-border">
          <span className="mr-auto text-xs text-slate-500">{caught.length} caught</span>
          <button onClick={onClose} className="btn-ghost">Cancel</button>
          <button onClick={apply} disabled={!parseInt(amount) || caught.length === 0} className="btn-primary disabled:opacity-40">Apply damage</button>
        </div>
      </div>
    </div>
  )
}
