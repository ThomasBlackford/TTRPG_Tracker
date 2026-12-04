import { useMemo, useState } from 'react'
import { X, Layers, BookOpen, Tag } from 'lucide-react'
import type { MapPin, MapData } from '../../types'
import { useVaultStore } from '../../store/vaultStore'
import { NotePicker } from '../notes/NotePicker'

const PIN_COLORS = ['#c9a84c', '#3b82f6', '#22c55e', '#ef4444', '#a855f7', '#f97316', '#ec4899', '#94a3b8']

type LinkMode = 'label' | 'note' | 'map'

// A pin opens a note from the vault (Locations listed first) or drills into a
// smaller map — any picture in the vault's map folders.
export function PinEditor({
  pin,
  maps,
  onSave,
  onDelete,
  onClose
}: {
  pin: MapPin
  maps: MapData[]
  onSave: (updated: Partial<MapPin>) => void
  onDelete: () => void
  onClose: () => void
}) {
  const { index } = useVaultStore()
  const [label, setLabel] = useState(pin.label)
  const [color, setColor] = useState(pin.color)
  const [linkMode, setLinkMode] = useState<LinkMode>(pin.child_map_id ? 'map' : pin.note_path ? 'note' : 'label')
  const [notePath, setNotePath] = useState<string | null>(pin.note_path)
  const currentChild = maps.find((m) => m.id === pin.child_map_id)
  const [childPath, setChildPath] = useState<string | null>(currentChild?.vault_path ?? null)
  const [legacyChildId, setLegacyChildId] = useState<string | null>(currentChild && !currentChild.vault_path ? currentChild.id : null)
  const [mapQuery, setMapQuery] = useState('')
  const [saving, setSaving] = useState(false)

  const thisMap = maps.find((m) => m.id === pin.map_id)
  const mapChoices = useMemo(() => {
    const q = mapQuery.trim().toLowerCase()
    return (index?.images ?? [])
      .filter((i) => i.inAssets && i.mapKind && i.mapKind !== 'other' && i.path !== thisMap?.vault_path)
      .filter((i) => !q || i.name.toLowerCase().includes(q) || i.folder.toLowerCase().includes(q))
      .slice(0, 40)
  }, [index, mapQuery, thisMap])
  const legacyChoices = maps.filter((m) => !m.vault_path && m.id !== pin.map_id)

  async function handleSave() {
    if (!label.trim() && linkMode === 'label') return
    setSaving(true)
    let childId: string | null = null
    if (linkMode === 'map') {
      if (childPath) childId = (await window.api.maps.open(childPath)).id
      else childId = legacyChildId
    }
    onSave({
      label: label.trim(),
      color,
      note_path: linkMode === 'note' ? notePath : null,
      child_map_id: childId
    })
  }

  const isNew = !pin.created_at
  const canSave = !saving && !!label.trim() && !(linkMode === 'note' && !notePath) && !(linkMode === 'map' && !childPath && !legacyChildId)

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal max-w-sm mx-4">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <h3 className="font-display text-sm font-semibold text-white">{isNew ? 'New Pin' : 'Edit Pin'}</h3>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-300 transition-colors"><X size={16} /></button>
        </div>

        <div className="px-4 py-4 space-y-4">
          <div>
            <label className="block text-xs text-slate-500 mb-1.5 uppercase tracking-wider font-medium">Label</label>
            <input className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Pin name..." autoFocus />
          </div>

          <div>
            <label className="block text-xs text-slate-500 mb-1.5 uppercase tracking-wider font-medium">Opens</label>
            <div className="flex gap-2">
              {([
                { mode: 'label' as LinkMode, icon: <Tag size={13} />, text: 'Nothing' },
                { mode: 'note' as LinkMode, icon: <BookOpen size={13} />, text: 'A note' },
                { mode: 'map' as LinkMode, icon: <Layers size={13} />, text: 'A map' }
              ]).map(({ mode, icon, text }) => (
                <button
                  key={mode}
                  onClick={() => setLinkMode(mode)}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs border transition-colors ${
                    linkMode === mode ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' : 'border-border text-slate-500 hover:text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {icon} {text}
                </button>
              ))}
            </div>
          </div>

          {linkMode === 'note' && (
            <NotePicker
              value={notePath}
              prefer={['locations', 'npcs', 'factions']}
              placeholder="Search notes — Locations first"
              onChange={(p, n) => { setNotePath(p); if (n && !label.trim()) setLabel(n.name) }}
            />
          )}

          {linkMode === 'map' && (
            <div>
              {childPath || legacyChildId ? (
                <div className="flex items-center gap-2 p-2 bg-surface-overlay border border-border">
                  <span className="text-sm text-slate-200 flex-1 truncate">
                    {childPath ? childPath.split('/').pop()?.replace(/\.[^.]+$/, '') : maps.find((m) => m.id === legacyChildId)?.name}
                  </span>
                  <button onClick={() => { setChildPath(null); setLegacyChildId(null) }} className="text-slate-500 hover:text-red-400"><X size={13} /></button>
                </div>
              ) : (
                <>
                  <input className="input" value={mapQuery} onChange={(e) => setMapQuery(e.target.value)} placeholder="Find a map in your vault…" />
                  <div className="mt-1 border border-border bg-surface-overlay max-h-48 overflow-y-auto">
                    {mapChoices.map((i) => (
                      <button key={i.path} onClick={() => { setChildPath(i.path); if (!label.trim()) setLabel(i.name.replace(/\.[^.]+$/, '')) }} className="w-full text-left px-3 py-1.5 hover:bg-white/5">
                        <p className="text-sm text-slate-200 truncate">{i.name.replace(/\.[^.]+$/, '')}</p>
                        <p className="text-[10px] text-slate-600 truncate">{i.assetsPath}</p>
                      </button>
                    ))}
                    {legacyChoices.map((m) => (
                      <button key={m.id} onClick={() => setLegacyChildId(m.id)} className="w-full text-left px-3 py-1.5 hover:bg-white/5">
                        <p className="text-sm text-slate-400 truncate">{m.name} <span className="text-[10px] text-slate-600">(older map)</span></p>
                      </button>
                    ))}
                    {mapChoices.length === 0 && legacyChoices.length === 0 && (
                      <p className="px-3 py-2 text-xs text-slate-600">Put maps in your vault’s Assets/Maps folders to link them.</p>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs text-slate-500 mb-1.5 uppercase tracking-wider font-medium">Color</label>
            <div className="flex gap-2 flex-wrap">
              {PIN_COLORS.map((c) => (
                <button key={c} onClick={() => setColor(c)} className={`w-6 h-6 rounded-full border-2 transition-transform ${color === c ? 'border-white scale-110' : 'border-transparent'}`} style={{ backgroundColor: c }} />
              ))}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between px-4 py-3 border-t border-border">
          {!isNew ? <button onClick={onDelete} className="btn-danger text-xs py-1.5">Delete Pin</button> : <div />}
          <div className="flex gap-2">
            <button onClick={onClose} className="btn-ghost text-xs py-1.5">Cancel</button>
            <button onClick={handleSave} disabled={!canSave} className="btn-primary text-xs py-1.5 disabled:opacity-50">
              {saving ? 'Saving...' : isNew ? 'Place Pin' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
