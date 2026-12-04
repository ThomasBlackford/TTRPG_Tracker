import { useState, useEffect } from 'react'
import { X, Image, Link2Off } from 'lucide-react'
import type { PartyMember } from '../../types'
import { useUIStore } from '../../store/uiStore'
import { useVaultStore } from '../../store/vaultStore'
import { noteForCharacter } from '../../lib/vault'
import { NotePicker } from '../notes/NotePicker'

type StatKey = 'level' | 'hp_max' | 'hp_current' | 'ac' | 'init_mod' | 'passive_perception'

const STATS: { key: StatKey; label: string; placeholder: string }[] = [
  { key: 'hp_max', label: 'Max HP', placeholder: '—' },
  { key: 'hp_current', label: 'Current HP', placeholder: 'full' },
  { key: 'ac', label: 'AC', placeholder: '—' },
  { key: 'init_mod', label: 'Init mod', placeholder: '0' },
  { key: 'level', label: 'Level', placeholder: '—' },
  { key: 'passive_perception', label: 'Passive Perc.', placeholder: '—' }
]

const blankStats = (): Record<StatKey, string> => ({ hp_max: '', hp_current: '', ac: '', init_mod: '', level: '', passive_perception: '' })

export function MemberForm({ onSaved }: { onSaved: (m: PartyMember) => void }) {
  const { memberForm, closeMemberForm } = useUIStore()
  const [member, setMember] = useState<PartyMember | null>(null)
  const [name, setName] = useState('')
  const [playerName, setPlayerName] = useState('')
  const [charClass, setCharClass] = useState('')
  const [stats, setStats] = useState(blankStats)
  const [active, setActive] = useState(true)
  const [avatarPath, setAvatarPath] = useState<string | null>(null)
  const [notePath, setNotePath] = useState<string | null>(null)
  const { index } = useVaultStore()
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!memberForm.editingId) return
    window.api.party.getMembers().then((members) => {
      const found = members.find((m) => m.id === memberForm.editingId)
      if (!found) return
      setMember(found)
      setName(found.name)
      setPlayerName(found.player_name)
      setCharClass(found.char_class)
      setActive(found.active)
      setAvatarPath(found.avatar_path)
      setNotePath(found.note_path ?? null)
      const next = blankStats()
      for (const { key } of STATS) next[key] = found[key] != null ? String(found[key]) : ''
      setStats(next)
    })
  }, [memberForm.editingId])

  async function pickAvatar() {
    const path = await window.api.dialog.openImage()
    if (path) setAvatarPath(path)
  }

  async function handleSave() {
    if (!name.trim()) return
    setSaving(true)
    try {
      const num = (s: string) => {
        const n = parseInt(s, 10)
        return Number.isFinite(n) ? n : null
      }
      const saved = await window.api.party.saveMember({
        ...(member?.id ? { id: member.id, sort_order: member.sort_order, resources: member.resources } : { resources: [] }),
        name: name.trim(),
        player_name: playerName.trim(),
        avatar_path: avatarPath,
        note_path: notePath,
        char_class: charClass.trim(),
        hp_max: num(stats.hp_max),
        hp_current: num(stats.hp_current),
        ac: num(stats.ac),
        init_mod: num(stats.init_mod) ?? 0,
        level: num(stats.level),
        passive_perception: num(stats.passive_perception),
        active
      })
      onSaved(saved)
      closeMemberForm()
    } finally {
      setSaving(false)
    }
  }

  async function unlink() {
    if (!member) return
    const updated = await window.api.party.unlink(member.id)
    setMember(updated)
    onSaved(updated)
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) closeMemberForm() }}>
      <div className="modal max-w-md mx-4 max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h2 className="font-display text-base font-semibold text-white">{member ? 'Edit Character' : 'Add Character'}</h2>
          <button onClick={closeMemberForm} className="text-slate-500 hover:text-slate-300"><X size={18} /></button>
        </div>

        <form
          className="flex-1 overflow-y-auto px-5 py-4 space-y-4"
          onSubmit={(e) => { e.preventDefault(); handleSave() }}
        >
          <div className="flex items-center gap-4">
            <button
              type="button"
              className="w-16 h-16 flex-shrink-0 bg-surface-overlay border border-border flex items-center justify-center overflow-hidden hover:border-amber-500/60 transition-colors"
              onClick={pickAvatar}
              title="Choose a portrait"
            >
              {avatarPath ? <img src={`file://${avatarPath}`} alt="avatar" className="w-full h-full object-cover" /> : <Image size={20} className="text-slate-500" />}
            </button>
            <div className="flex-1 space-y-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1.5 uppercase tracking-wider font-medium">Character Name *</label>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Aldric Stoneheart" autoFocus />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input className="input" value={playerName} onChange={(e) => setPlayerName(e.target.value)} placeholder="Player" />
                <input className="input" value={charClass} onChange={(e) => setCharClass(e.target.value)} placeholder="Class" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {STATS.map((s) => (
              <div key={s.key}>
                <label className="block text-[10px] text-slate-500 mb-1 uppercase tracking-wider">{s.label}</label>
                <input
                  className="input text-center"
                  inputMode="numeric"
                  placeholder={s.placeholder}
                  value={stats[s.key]}
                  onChange={(e) => setStats((x) => ({ ...x, [s.key]: e.target.value.replace(/[^0-9-]/g, '') }))}
                />
              </div>
            ))}
          </div>

          {index && (
            <div>
              <label className="block text-xs text-slate-500 mb-1.5 uppercase tracking-wider font-medium">Character note</label>
              <NotePicker value={notePath} prefer={['pcs']} placeholder="Pick their note from Player Characters" onChange={(p) => setNotePath(p)} />
              {!notePath && (
                <p className="text-[11px] text-slate-600 mt-1">
                  {noteForCharacter(index, name, null)
                    ? <>Matched by name: <span className="text-slate-400">{noteForCharacter(index, name, null)!.name}</span></>
                    : 'Leave empty to match a Player Characters note with the same name.'}
                </p>
              )}
            </div>
          )}

          <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            In the party — joins new fights automatically
          </label>

          {member?.client_id && (
            <div className="border border-border p-3 text-xs text-slate-500 space-y-2">
              <p>Linked to a player's Companion app. While they're connected, their sheet updates HP, AC, level and class.</p>
              <button type="button" onClick={unlink} className="flex items-center gap-1.5 text-amber-400 hover:text-amber-300">
                <Link2Off size={12} /> Unlink from this app
              </button>
            </div>
          )}
          <button type="submit" className="hidden" />
        </form>

        <div className="flex justify-end gap-3 px-5 py-4 border-t border-border">
          <button onClick={closeMemberForm} className="btn-ghost">Cancel</button>
          <button onClick={handleSave} disabled={!name.trim() || saving} className="btn-primary disabled:opacity-50">
            {saving ? 'Saving...' : member ? 'Save Changes' : 'Add Character'}
          </button>
        </div>
      </div>
    </div>
  )
}
