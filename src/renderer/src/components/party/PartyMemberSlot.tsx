import { useState } from 'react'
import { UserCircle2, ChevronDown, ChevronUp, Trash2, Edit } from 'lucide-react'
import type { PartyMember } from '../../types'
import { InlineValue, toNumberOrNull } from '../encounter/InlineValue'
import { ResourceTracker } from './ResourceTracker'

export function PartyMemberSlot({
  member,
  online,
  onUpdate,
  onDelete,
  onEdit,
  onOpenDetail
}: {
  member: PartyMember
  online: boolean // their Companion app is connected, so its sheet owns the numbers
  onUpdate: (m: PartyMember) => void
  onDelete: () => void
  onEdit: () => void
  onOpenDetail: () => void
}) {
  const [expanded, setExpanded] = useState(false)

  async function handleResourceChange(resources: PartyMember['resources']) {
    await window.api.party.updateResources(member.id, resources)
    onUpdate({ ...member, resources })
  }

  async function patch(changes: Partial<PartyMember>) {
    onUpdate(await window.api.party.saveMember({ ...member, ...changes }))
  }

  function stat(label: string, key: 'hp_current' | 'hp_max' | 'ac' | 'level') {
    if (online) return <span className="text-slate-200">{member[key] ?? '—'}</span>
    return (
      <InlineValue value={member[key]} title={`${label} — click to change`} className="text-slate-200" inputClassName="w-12 text-xs"
        onCommit={(t) => patch({ [key]: toNumberOrNull(t) })} />
    )
  }

  return (
    <div className={`bg-surface-raised border border-border rounded-xl overflow-hidden card-hover ${member.active ? '' : 'opacity-60'}`}>
      {/* Header — clicking avatar/name area opens detail modal */}
      <div className="flex items-center gap-3 px-4 py-3">
        <button
          onClick={onOpenDetail}
          className="w-10 h-10 rounded-full overflow-hidden flex-shrink-0 bg-surface-overlay
                     flex items-center justify-center ring-2 ring-transparent
                     hover:ring-amber-500/50 transition-all"
          title="View faction reputation"
        >
          {member.avatar_path ? (
            <img src={`file://${member.avatar_path}`} alt={member.name} className="w-full h-full object-cover" />
          ) : (
            <UserCircle2 size={24} className="text-slate-500" />
          )}
        </button>

        <button
          onClick={onOpenDetail}
          className="flex-1 min-w-0 text-left group"
          title="View faction reputation"
        >
          <p className="text-sm font-semibold text-slate-100 truncate group-hover:text-amber-300 transition-colors">
            {member.name}
          </p>
          <p className="text-xs text-slate-500 truncate">
            {[member.player_name, member.char_class].filter(Boolean).join(' · ') || (member.client_id ? 'Companion player' : 'Added by you')}
          </p>
        </button>

        <div className="flex items-center gap-2">
          <button
            onClick={(e) => { e.stopPropagation(); patch({ active: !member.active }) }}
            className={`px-1.5 py-0.5 text-[10px] uppercase tracking-wider border transition-colors ${
              member.active ? 'border-emerald-500/40 text-emerald-300' : 'border-border text-slate-500 hover:text-slate-300'
            }`}
            title={member.active ? 'Joins new fights — click to bench' : 'Benched — click to put back in the party'}
          >
            {member.active ? 'In party' : 'Benched'}
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onEdit() }}
            className="text-slate-500 hover:text-slate-300 transition-colors"
          >
            <Edit size={14} />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); onDelete() }}
            className="text-slate-600 hover:text-red-400 transition-colors"
          >
            <Trash2 size={14} />
          </button>
          <button
            onClick={() => setExpanded((v) => !v)}
            className="text-slate-500 hover:text-slate-300 transition-colors"
          >
            {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>
      </div>

      <div className="flex items-center gap-4 px-4 py-2 border-t border-border text-xs text-slate-500 flex-wrap">
        <span>HP {stat('Current HP', 'hp_current')} / {stat('Max HP', 'hp_max')}</span>
        <span>AC {stat('AC', 'ac')}</span>
        <span>Lv {stat('Level', 'level')}</span>
        <span>
          Init{' '}
          <InlineValue value={member.init_mod} title="Initiative modifier — click to change" className="text-slate-200" inputClassName="w-10 text-xs"
            onCommit={(t) => patch({ init_mod: toNumberOrNull(t) ?? 0 })} />
        </span>
        {member.passive_perception != null && <span>PP <span className="text-slate-200">{member.passive_perception}</span></span>}
        {online && <span className="ml-auto flex items-center gap-1.5 text-emerald-400"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400" /> synced</span>}
      </div>

      {expanded && (
        <div className="px-4 pb-4 border-t border-border pt-3">
          <p className="text-xs text-slate-500 uppercase tracking-widest font-medium mb-2">Resources</p>
          <ResourceTracker resources={member.resources} onChange={handleResourceChange} />
        </div>
      )}
    </div>
  )
}
