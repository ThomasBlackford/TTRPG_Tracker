import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { FolderOpen, Check, X, FolderPlus, Upload, Info } from 'lucide-react'
import { useVaultStore } from '../../store/vaultStore'
import { SECTIONS } from '../../lib/vault'
import type { SectionKey } from '../../types'

const JOBS: Partial<Record<SectionKey, string>> = {
  sessions: 'Session notes, newest first.',
  items: 'Magic items, treasure, artefacts.',
  npcs: 'Every NPC. Open one in combat with “Add to combat”.',
  pcs: 'One note per player character — linked to the Party page by name.',
  locations: 'Places. Listed first when you pin a note to a map.',
  factions: 'Each note here is a faction on the Party page’s reputation tracker.',
  lore: 'History, religion, rules of the world.',
  assets: 'Pictures and maps. Put maps in Maps/World, Maps/Regions, Maps/Cities or Maps/Battle.',
  handouts: 'Letters, journals, things the players find. Highlight text to send it.',
  gm: 'Your secrets. LoreKeeper warns you before anything from here is sent.',
  events: 'What happens in the story. Every note here is a point on the Timeline.'
}

export function SetupGuideContent() {
  const { status, load } = useVaultStore()
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState<string[] | null>(null)
  const [old, setOld] = useState<{ cards: number; events: number; maps: number } | null>(null)
  const [exported, setExported] = useState<string>('')

  useEffect(() => {
    window.api.vault.oldData().then(setOld)
  }, [status?.root])

  async function choose() {
    setBusy(true)
    useVaultStore.getState().setStatus(await window.api.vault.choose())
    setBusy(false)
  }

  async function createMissing() {
    setBusy(true)
    const r = await window.api.vault.createMissingFolders()
    setCreated(r.created)
    await load()
    setBusy(false)
  }

  async function exportOld() {
    setBusy(true)
    const r = await window.api.vault.exportOld()
    setExported(
      r.ok
        ? `Done: ${r.notes} card${r.notes === 1 ? '' : 's'} and ${r.events} timeline event${r.events === 1 ? '' : 's'} written as notes, ${r.maps} map${r.maps === 1 ? '' : 's'} copied into Assets. Look for the “LoreKeeper export” folders.`
        : r.error ?? 'The export failed.'
    )
    await load()
    setBusy(false)
  }

  const linked = !!status?.root
  const found = new Map((status?.sections ?? []).map((s) => [s.key, s]))
  const hasOld = !!old && old.cards + old.events + old.maps > 0

  return (
    <div className="space-y-6 text-sm text-slate-300">
      <section>
        <p className="leading-relaxed">
          LoreKeeper reads your notes straight from an <strong className="text-white">Obsidian vault</strong>. You write in Obsidian; LoreKeeper shows
          your notes at the table, puts pins on maps, builds the timeline and sends handouts. It never changes your notes, and anything you change
          in Obsidian appears here straight away.
        </p>
      </section>

      <section className="p-4 border border-border bg-white/[0.02]">
        <div className="flex items-center gap-3">
          <FolderOpen size={18} className="text-amber-400 flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-white font-medium">{linked ? 'Linked folder' : 'Step 1 — choose your notes folder'}</p>
            <p className="text-xs text-slate-500 truncate" title={status?.root ?? ''}>
              {linked ? status!.root : 'Pick the folder that directly contains the numbered folders below.'}
            </p>
            {status?.error && <p className="text-xs text-red-300 mt-1">{status.error}</p>}
          </div>
          <button onClick={choose} disabled={busy} className="btn-primary text-xs py-1.5 flex-shrink-0">
            {linked ? 'Change…' : 'Choose folder…'}
          </button>
        </div>
      </section>

      <section>
        <p className="text-[10px] uppercase tracking-[0.25em] text-slate-500 mb-2">The layout</p>
        <p className="text-xs text-slate-500 mb-3">
          Folders are recognised by the number at the start of their name — name them whatever you like after it
          (“05 - Factions &amp; Organizations” works). Inside each one, make any subfolders you want; they become tabs. Notes outside these
          folders appear under Unsorted.
        </p>
        <div className="border border-border divide-y divide-border">
          {SECTIONS.map((def) => {
            const s = found.get(def.key)
            const ok = !!s?.folder
            return (
              <div key={def.key} className="flex items-start gap-3 px-3 py-2">
                <span className="font-mono text-xs text-amber-400/90 w-6 pt-0.5">{String(def.num).padStart(2, '0')}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-slate-100">{def.name}{ok && s!.label !== def.name && <span className="text-slate-500"> — yours: “{s!.folder}”</span>}</p>
                  <p className="text-xs text-slate-500">{JOBS[def.key]}</p>
                </div>
                {linked && (ok
                  ? <span className="flex items-center gap-1 text-[11px] text-emerald-400 pt-0.5"><Check size={12} /> {s!.noteCount || ''}</span>
                  : <span className="flex items-center gap-1 text-[11px] text-slate-600 pt-0.5"><X size={12} /> missing</span>)}
              </div>
            )
          })}
        </div>
        {linked && (status?.missing.length ?? 0) > 0 && (
          <div className="mt-3 flex items-center gap-3">
            <button onClick={createMissing} disabled={busy} className="btn-ghost text-xs py-1.5 flex items-center gap-1.5">
              <FolderPlus size={13} /> Create missing folders
            </button>
            <span className="text-xs text-slate-600">Only makes empty folders — nothing else in your vault is touched.</span>
          </div>
        )}
        {created && <p className="mt-2 text-xs text-emerald-300">{created.length ? `Created: ${created.join(', ')}` : 'Nothing was missing.'}</p>}
      </section>

      {linked && hasOld && (
        <section className="p-4 border border-amber-500/30 bg-amber-500/[0.04]">
          <p className="text-white font-medium flex items-center gap-2"><Upload size={14} className="text-amber-400" /> Bring your old LoreKeeper notes across</p>
          <p className="text-xs text-slate-400 mt-1 leading-relaxed">
            This campaign has {old!.cards} card{old!.cards === 1 ? '' : 's'}, {old!.events} timeline event{old!.events === 1 ? '' : 's'} and {old!.maps} uploaded
            map{old!.maps === 1 ? '' : 's'} from before. Export them once into your vault: cards become notes in the matching folder, events go into Events
            in their old order, and maps are copied into Assets with their pins, fog and tokens. Everything goes into “LoreKeeper export” subfolders, and
            nothing in your vault is overwritten.
          </p>
          <button onClick={exportOld} disabled={busy} className="btn-primary text-xs py-1.5 mt-3">Export to Obsidian</button>
          {exported && <p className="mt-2 text-xs text-amber-200">{exported}</p>}
        </section>
      )}

      <section className="text-xs text-slate-500 space-y-1.5">
        <p className="text-[10px] uppercase tracking-[0.25em] text-slate-500 mb-1">Good to know</p>
        <p>• Highlight any text in a note to show it on the TV or send it to the players. Whole notes are never sent.</p>
        <p>• Headings with “GM only” in them, the GM Only folder and notes tagged #gm-only are treated as secret — you’re asked before any of it is sent.</p>
        <p>• Write <code className="text-amber-200">## Open</code> sections for unanswered questions; the Open questions view gathers them all for session prep.</p>
        <p>• Your vault isn’t part of LoreKeeper’s backup — keep it backed up the way you already do (Obsidian Sync, git, a cloud folder).</p>
      </section>
    </div>
  )
}

export function SetupGuideModal({ onClose }: { onClose: () => void }) {
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal max-w-2xl mx-4 max-h-[88vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-3 border-b border-border flex-shrink-0">
          <h2 className="font-display text-base font-semibold text-white flex items-center gap-2"><Info size={15} className="text-amber-400" /> Setting up your notes</h2>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-300"><X size={16} /></button>
        </div>
        <div className="overflow-y-auto p-5">
          <SetupGuideContent />
        </div>
      </div>
    </div>,
    document.body
  )
}
