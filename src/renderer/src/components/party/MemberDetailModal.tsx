import { useState, useEffect } from 'react'
import { X, UserCircle2, Minus, Plus, BookOpen, EyeOff, Eye } from 'lucide-react'
import type { PartyMember, Reputation } from '../../types'
import { FactionRepBar } from './FactionRepBar'
import { useVaultStore } from '../../store/vaultStore'
import { useNoteStore } from '../../store/noteStore'
import { noteForCharacter } from '../../lib/vault'

export function MemberDetailModal({
  member,
  onClose
}: {
  member: PartyMember
  onClose: () => void
}) {
  const [reps, setReps] = useState<Reputation[]>([])
  const [loading, setLoading] = useState(true)
  const [hidden, setHidden] = useState<string[]>([])
  const [showHidden, setShowHidden] = useState(false)
  const { index, status, byPath } = useVaultStore()
  const { openNote } = useNoteStore()
  const note = noteForCharacter(index, member.name, member.note_path ?? null)

  async function load() {
    const [data, h] = await Promise.all([window.api.party.getReputation(member.id), window.api.party.hiddenFactions()])
    setReps(data as Reputation[])
    setHidden(h)
    setLoading(false)
  }

  useEffect(() => { load() }, [member.id, status?.version])

  async function setFactionHidden(path: string, hide: boolean) {
    await window.api.party.setFactionHidden(path, hide)
    load()
  }

  async function handleRepChange(factionId: string, score: number) {
    const clamped = Math.min(100, Math.max(-100, score))
    await window.api.party.setReputation(member.id, factionId, clamped)
    setReps((prev) =>
      prev.map((r) => (r.faction_id === factionId ? { ...r, score: clamped } : r))
    )
  }

  function nudge(factionId: string, delta: number) {
    const current = reps.find((r) => r.faction_id === factionId)?.score ?? 0
    handleRepChange(factionId, current + delta)
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal max-w-lg mx-4 max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center gap-4 px-5 py-4 border-b border-border flex-shrink-0">
          <div className="w-12 h-12 rounded-full overflow-hidden flex-shrink-0 bg-surface-overlay flex items-center justify-center">
            {member.avatar_path ? (
              <img src={`file://${member.avatar_path}`} alt={member.name} className="w-full h-full object-cover" />
            ) : (
              <UserCircle2 size={28} className="text-slate-500" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="font-display text-lg font-semibold text-white truncate">{member.name}</h2>
            {member.player_name && (
              <p className="text-sm text-slate-500">{member.player_name}</p>
            )}
          </div>
          {note && (
            <button onClick={() => { openNote(note.path); onClose() }} className="btn-ghost text-xs py-1 flex items-center gap-1.5" title={note.path}>
              <BookOpen size={13} /> Open note
            </button>
          )}
          <button onClick={onClose} className="text-slate-500 hover:text-slate-300 transition-colors flex-shrink-0">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {/* Faction Rep Section */}
          <div className="flex items-center justify-between mb-4">
            <p className="text-xs text-slate-500 uppercase tracking-widest font-medium">
              Faction Reputation
            </p>
            <p className="text-xs text-slate-600">Click bar to set · ±5 buttons to nudge</p>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="w-5 h-5 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : reps.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-slate-500 text-sm">{status?.root ? 'No factions to show.' : 'No vault linked yet.'}</p>
              <p className="text-slate-600 text-xs mt-1">Every note in your vault’s Factions folder (05) is tracked here.</p>
            </div>
          ) : (
            <div className="space-y-6">
              {reps.map((rep) => (
                <div key={rep.faction_id} className="group relative space-y-2">
                  <button
                    onClick={() => setFactionHidden(rep.faction_id, true)}
                    className="absolute -left-4 top-0.5 opacity-0 group-hover:opacity-100 text-slate-600 hover:text-slate-300"
                    title="Hide this faction from reputation (for everyone in the party)"
                  >
                    <EyeOff size={12} />
                  </button>
                  <FactionRepBar rep={rep} onScoreChange={(s) => handleRepChange(rep.faction_id, s)} />
                  <div className="flex items-center justify-center gap-2">
                    <button
                      onClick={() => nudge(rep.faction_id, -10)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-overlay border border-border
                                 text-slate-400 hover:text-red-400 hover:border-red-500/30 transition-colors text-xs"
                    >
                      <Minus size={11} /> 10
                    </button>
                    <button
                      onClick={() => nudge(rep.faction_id, -5)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-overlay border border-border
                                 text-slate-400 hover:text-red-400 hover:border-red-500/30 transition-colors text-xs"
                    >
                      <Minus size={11} /> 5
                    </button>
                    <button
                      onClick={() => handleRepChange(rep.faction_id, 0)}
                      className="px-3 py-1 rounded-lg bg-surface-overlay border border-border
                                 text-slate-500 hover:text-slate-300 hover:border-slate-500 transition-colors text-xs"
                    >
                      Reset
                    </button>
                    <button
                      onClick={() => nudge(rep.faction_id, 5)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-overlay border border-border
                                 text-slate-400 hover:text-green-400 hover:border-green-500/30 transition-colors text-xs"
                    >
                      <Plus size={11} /> 5
                    </button>
                    <button
                      onClick={() => nudge(rep.faction_id, 10)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-overlay border border-border
                                 text-slate-400 hover:text-green-400 hover:border-green-500/30 transition-colors text-xs"
                    >
                      <Plus size={11} /> 10
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {hidden.length > 0 && (
            <div className="mt-6 pt-3 border-t border-border">
              <button onClick={() => setShowHidden((v) => !v)} className="text-xs text-slate-600 hover:text-slate-400">
                {showHidden ? 'Hide' : 'Show'} {hidden.length} hidden faction{hidden.length === 1 ? '' : 's'}
              </button>
              {showHidden && (
                <div className="mt-2 space-y-1">
                  {hidden.map((p) => (
                    <div key={p} className="flex items-center gap-2 text-xs">
                      <span className={`flex-1 truncate ${byPath.has(p) ? 'text-slate-400' : 'text-slate-600 line-through'}`}>{byPath.get(p)?.name ?? p.split('/').pop()?.replace(/.md$/, '')}</span>
                      <button onClick={() => setFactionHidden(p, false)} className="flex items-center gap-1 text-amber-400 hover:text-amber-300"><Eye size={11} /> Show</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
