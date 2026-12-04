import { useEffect, useMemo, useState } from 'react'
import { Info, RefreshCw, HelpCircle, AlertTriangle, Search, X, ExternalLink, Tv2, Smartphone, FolderOpen, ImageOff } from 'lucide-react'
import type { NoteSection, VaultNote, VaultImage } from '../types'
import { useVaultStore } from '../store/vaultStore'
import { useNoteStore } from '../store/noteStore'
import { SECTION_META, sectionLabel, vaultUrl, vaultAbsPath } from '../lib/vault'
import { naturalCompare } from '../../../main/vault/parse'
import { NoteReader } from '../components/notes/NoteReader'
import { SetupGuideContent, SetupGuideModal } from '../components/notes/SetupGuide'
import { OpenQuestions } from '../components/notes/OpenQuestions'
import { showOnTv, sendToPlayers } from '../lib/sendToTable'

type View = NoteSection | 'open-questions'
const VIEW_KEY = 'lk-notes-view'

export function NotesPage() {
  const { status, index, loaded } = useVaultStore()
  const { open: drawerNote, close: closeDrawer } = useNoteStore()
  const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW_KEY) as View) || 'npcs')
  const [sub, setSub] = useState<string>('')
  const [tags, setTags] = useState<string[]>([])
  const [filter, setFilter] = useState('')
  const [sort, setSort] = useState<'name' | 'recent'>('name')
  const [openPath, setOpenPath] = useState<string | null>(null)
  const [guide, setGuide] = useState(false)
  const [problemsOpen, setProblemsOpen] = useState(false)
  const [flash, setFlash] = useState<{ text: string; ok: boolean } | null>(null)

  // A note opened from search lands here when we're on this page.
  useEffect(() => {
    if (drawerNote) {
      const n = index?.notes.find((x) => x.path === drawerNote)
      if (n) { setView(n.section); setSub(''); setTags([]) }
      setOpenPath(drawerNote)
      closeDrawer()
    }
  }, [drawerNote, index, closeDrawer])

  useEffect(() => { localStorage.setItem(VIEW_KEY, view) }, [view])
  useEffect(() => { setSub(''); setTags([]); setFilter('') }, [view])
  useEffect(() => {
    if (!flash) return
    const t = setTimeout(() => setFlash(null), 3500)
    return () => clearTimeout(t)
  }, [flash])

  const sections = useMemo(() => (index?.sections ?? []).filter((s) => s.folder || s.noteCount > 0 || s.key === 'unsorted'), [index])
  const current = index?.sections.find((s) => s.key === view)

  const inSection = useMemo(() => (index?.notes ?? []).filter((n) => n.section === view), [index, view])
  const subTabs = useMemo(() => {
    const seen = new Map<string, number>()
    for (const n of inSection) {
      const top = n.folder.split('/')[0]
      if (top) seen.set(top, (seen.get(top) ?? 0) + 1)
    }
    return [...seen.entries()].sort((a, b) => naturalCompare(a[0], b[0]))
  }, [inSection])

  const tagCounts = useMemo(() => {
    const m = new Map<string, { tag: string; count: number }>()
    for (const n of inSection) {
      if (sub && n.folder.split('/')[0] !== sub) continue
      for (const t of n.tags) {
        const k = t.toLowerCase()
        m.set(k, { tag: t, count: (m.get(k)?.count ?? 0) + 1 })
      }
    }
    return [...m.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
  }, [inSection, sub])

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase()
    const list = inSection.filter((n) => {
      if (sub && n.folder.split('/')[0] !== sub) return false
      if (tags.length && !tags.every((t) => n.tags.some((nt) => nt.toLowerCase() === t.toLowerCase()))) return false
      if (q && !n.name.toLowerCase().includes(q) && !n.summary.toLowerCase().includes(q)) return false
      return true
    })
    if (sort === 'recent') return list.sort((a, b) => b.mtime - a.mtime)
    // Sessions read newest first.
    if (view === 'sessions') return list.sort((a, b) => naturalCompare(b.name, a.name))
    return list.sort((a, b) => naturalCompare(a.name, b.name))
  }, [inSection, sub, tags, filter, sort, view])

  const pictures = useMemo(() => {
    if (view !== 'assets') return []
    return (index?.images ?? []).filter((i) => i.inAssets && (!sub || (i.assetsPath ?? '').split('/')[0] === sub))
  }, [index, view, sub])
  const assetTabs = useMemo(() => {
    if (view !== 'assets') return []
    const seen = new Map<string, number>()
    for (const i of index?.images ?? []) {
      if (!i.inAssets) continue
      const parts = (i.assetsPath ?? '').split('/')
      if (parts.length > 1) seen.set(parts[0], (seen.get(parts[0]) ?? 0) + 1)
    }
    return [...seen.entries()].sort((a, b) => naturalCompare(a[0], b[0]))
  }, [index, view])

  function toggleTag(t: string) {
    setTags((prev) => (prev.some((p) => p.toLowerCase() === t.toLowerCase()) ? prev.filter((p) => p.toLowerCase() !== t.toLowerCase()) : [...prev, t]))
  }

  function tagFromReader(t: string) {
    toggleTag(t)
    setOpenPath(null)
  }

  async function sendPicture(img: VaultImage, where: 'tv' | 'players') {
    if (!status?.root) return
    const abs = vaultAbsPath(status.root, img.path)
    const r = where === 'tv' ? await showOnTv({ imagePath: abs }) : await sendToPlayers(img.name.replace(/\.[^.]+$/, ''), { imagePath: abs })
    setFlash({ text: r.message, ok: r.ok })
  }

  if (!loaded) return <div className="flex-1" />

  if (!status?.root || !index) {
    return (
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-2xl mx-auto px-6 py-10">
          <h1 className="font-display text-2xl text-white font-semibold mb-1">Your notes live in Obsidian</h1>
          <p className="text-xs uppercase tracking-[0.25em] text-amber-400/80 mb-6">Link your vault to get started</p>
          <SetupGuideContent />
        </div>
      </div>
    )
  }

  const dupes = index.problems

  return (
    <div className="flex-1 flex overflow-hidden">
      {/* Sections */}
      <aside className="w-56 flex-shrink-0 border-r border-border bg-surface-raised flex flex-col">
        <div className="px-4 pt-4 pb-3 flex items-center gap-2 border-b border-border">
          <span className="text-[10px] uppercase tracking-[0.25em] text-slate-500 flex-1">Vault</span>
          <button onClick={() => window.api.vault.refresh()} className="p-1 text-slate-500 hover:text-white" title="Re-read the vault"><RefreshCw size={13} /></button>
          <button onClick={() => window.api.vault.revealFolder()} className="p-1 text-slate-500 hover:text-white" title="Open the folder"><FolderOpen size={13} /></button>
          <button onClick={() => setGuide(true)} className="p-1 text-slate-500 hover:text-amber-300" title="How the vault is laid out"><Info size={14} /></button>
        </div>
        <nav className="flex-1 overflow-y-auto py-2">
          {sections.map((s) => {
            const active = view === s.key
            const count = s.key === 'assets' ? index.images.filter((i) => i.inAssets).length : s.noteCount
            return (
              <button
                key={s.key}
                onClick={() => { setView(s.key); setOpenPath(null) }}
                className={`w-full flex items-center gap-2.5 pl-4 pr-3 py-2 text-left text-[13px] transition-colors ${active ? 'text-white bg-gradient-to-r from-amber-500/20 to-transparent' : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.03]'}`}
              >
                <span className="w-2 h-2 flex-shrink-0" style={{ background: SECTION_META[s.key].color }} />
                <span className="truncate flex-1">{s.label}</span>
                <span className="text-[10px] text-slate-600">{count || ''}</span>
              </button>
            )
          })}
          <div className="my-2 mx-4 border-t border-border" />
          <button
            onClick={() => { setView('open-questions'); setOpenPath(null) }}
            className={`w-full flex items-center gap-2.5 pl-4 pr-3 py-2 text-left text-[13px] transition-colors ${view === 'open-questions' ? 'text-white bg-gradient-to-r from-amber-500/20 to-transparent' : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.03]'}`}
          >
            <HelpCircle size={13} className="text-amber-400" /> Open questions
          </button>
        </nav>
        {dupes.length > 0 && (
          <button onClick={() => setProblemsOpen((o) => !o)} className="mx-3 mb-3 flex items-center gap-2 px-2.5 py-2 text-[11px] text-amber-300 border border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/10 text-left">
            <AlertTriangle size={12} className="flex-shrink-0" /> {dupes.length} thing{dupes.length === 1 ? '' : 's'} to tidy in your vault
          </button>
        )}
      </aside>

      {view === 'open-questions' && !openPath ? (
        <OpenQuestions onOpen={(p) => setOpenPath(p)} />
      ) : (
        <>
          {/* List */}
          <div className={`${openPath ? 'w-80 flex-shrink-0 border-r border-border' : 'flex-1'} flex flex-col overflow-hidden`}>
            <div className="px-5 pt-4 pb-3 border-b border-border bg-surface-raised flex-shrink-0 space-y-3">
              <div className="flex items-center gap-3">
                <h1 className="font-display text-lg text-white font-semibold truncate">
                  {view === 'open-questions' ? 'Open questions' : sectionLabel(index, view)}
                </h1>
                {!openPath && current?.folder && <span className="text-[11px] text-slate-600 truncate">{current.folder}</span>}
                {view !== 'assets' && view !== 'open-questions' && (
                  <div className="ml-auto flex items-center gap-2">
                    <div className="relative">
                      <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
                      <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter" className={`input pl-7 py-1 text-xs ${openPath ? 'w-28' : 'w-44'}`} />
                    </div>
                    {!openPath && (
                      <select value={sort} onChange={(e) => setSort(e.target.value as 'name' | 'recent')} className="input py-1 text-xs w-auto">
                        <option value="name">{view === 'sessions' ? 'Newest first' : 'A–Z'}</option>
                        <option value="recent">Recently edited</option>
                      </select>
                    )}
                  </div>
                )}
              </div>
              {view === 'open-questions' && openPath && (
                <button onClick={() => setOpenPath(null)} className="text-xs text-amber-300 hover:text-amber-200">← Back to the list</button>
              )}

              {(view === 'assets' ? assetTabs : subTabs).length > 0 && (
                <div className="flex flex-wrap gap-1">
                  <Chip active={!sub} onClick={() => setSub('')}>All</Chip>
                  {(view === 'assets' ? assetTabs : subTabs).map(([name, n]) => (
                    <Chip key={name} active={sub === name} onClick={() => setSub(sub === name ? '' : name)}>
                      {name} <span className="text-slate-600">{n}</span>
                    </Chip>
                  ))}
                </div>
              )}

              {view !== 'assets' && tagCounts.length > 0 && (
                <div className="flex flex-wrap gap-1 items-center">
                  {tagCounts.slice(0, openPath ? 10 : 30).map(({ tag, count }) => {
                    const on = tags.some((t) => t.toLowerCase() === tag.toLowerCase())
                    return (
                      <button key={tag} onClick={() => toggleTag(tag)} className={`text-[11px] px-1.5 py-px border transition-colors ${on ? 'bg-amber-500/25 border-amber-400 text-amber-100' : 'border-amber-500/20 text-amber-300/70 hover:text-amber-200 hover:border-amber-500/50'}`}>
                        #{tag} <span className="text-slate-600">{count}</span>
                      </button>
                    )
                  })}
                  {tags.length > 0 && <button onClick={() => setTags([])} className="text-[11px] text-slate-500 hover:text-white flex items-center gap-0.5"><X size={10} /> clear</button>}
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto">
              {view === 'assets' ? (
                <div className="p-5 grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
                  {pictures.map((img) => (
                    <div key={img.path} className="group border border-border bg-black/30">
                      <div className="aspect-[4/3] overflow-hidden bg-black/40">
                        <img src={vaultUrl(status.root, img.path) ?? ''} alt={img.name} className="w-full h-full object-cover" draggable={false} loading="lazy" />
                      </div>
                      <div className="px-2 py-1.5 flex items-center gap-1">
                        <span className="text-[11px] text-slate-400 truncate flex-1" title={img.assetsPath ?? img.path}>{img.name}</span>
                        <button onClick={() => sendPicture(img, 'tv')} className="p-1 text-slate-500 hover:text-amber-300" title="Show on the TV"><Tv2 size={12} /></button>
                        <button onClick={() => sendPicture(img, 'players')} className="p-1 text-slate-500 hover:text-amber-300" title="Send to the players"><Smartphone size={12} /></button>
                      </div>
                    </div>
                  ))}
                  {pictures.length === 0 && <p className="text-sm text-slate-600 col-span-full">No pictures here yet.</p>}
                </div>
              ) : openPath ? (
                <div className="py-1">
                  {shown.map((n) => (
                    <button key={n.path} onClick={() => setOpenPath(n.path)} className={`w-full text-left px-4 py-2 border-l-2 transition-colors ${openPath === n.path ? 'border-amber-400 bg-amber-500/10 text-white' : 'border-transparent text-slate-300 hover:bg-white/[0.03]'}`}>
                      <p className="text-[13px] truncate">{n.name}</p>
                      {n.folder && !sub && <p className="text-[10px] text-slate-600 truncate">{n.folder}</p>}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="p-5 grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
                  {shown.map((n) => (
                    <NoteCard key={n.path} note={n} root={status.root!} showFolder={!sub} onOpen={() => setOpenPath(n.path)} onOpenObsidian={() => window.api.vault.openInObsidian(n.path)} />
                  ))}
                  {shown.length === 0 && (
                    <p className="text-sm text-slate-600 col-span-full">
                      {inSection.length === 0
                        ? current?.folder ? 'No notes in this folder yet — add some in Obsidian and they appear here.' : 'This folder doesn’t exist in your vault yet. The ⓘ guide can create it.'
                        : 'Nothing matches the filter.'}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {openPath && (
            <NoteReader key="reader" path={openPath} onNavigate={(p) => setOpenPath(p)} onTag={tagFromReader} onClose={() => setOpenPath(null)} />
          )}
        </>
      )}

      {problemsOpen && (
        <div className="fixed left-60 bottom-4 z-40 w-96 max-h-80 overflow-y-auto p-4 bg-surface-raised border border-amber-500/30 shadow-2xl">
          <div className="flex items-center mb-2">
            <p className="text-sm text-white font-medium flex-1">To tidy up in Obsidian</p>
            <button onClick={() => setProblemsOpen(false)} className="text-slate-500 hover:text-white"><X size={14} /></button>
          </div>
          <p className="text-xs text-slate-500 mb-3">Links to a name that exists twice only reach one of the notes.</p>
          <div className="space-y-2">
            {dupes.map((p, i) => (
              <div key={i} className="text-xs">
                <p className="text-amber-200">{p.message}</p>
                {p.paths.map((path) => <p key={path} className="text-slate-500 pl-3 truncate" title={path}>{path}</p>)}
              </div>
            ))}
          </div>
        </div>
      )}

      {flash && (
        <div className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 text-xs border shadow-xl ${flash.ok ? 'bg-emerald-950/95 border-emerald-500/40 text-emerald-200' : 'bg-red-950/95 border-red-500/40 text-red-200'}`}>{flash.text}</div>
      )}

      {guide && <SetupGuideModal onClose={() => setGuide(false)} />}
    </div>
  )
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={`px-2.5 py-1 text-[11px] border transition-colors ${active ? 'border-amber-500/60 text-amber-100 bg-amber-500/15' : 'border-border text-slate-400 hover:text-white hover:border-slate-500'}`}>
      {children}
    </button>
  )
}

function NoteCard({ note, root, showFolder, onOpen, onOpenObsidian }: { note: VaultNote; root: string; showFolder: boolean; onOpen: () => void; onOpenObsidian: () => void }) {
  const img = vaultUrl(root, note.image)
  return (
    <div className="group relative border border-border bg-white/[0.02] hover:border-amber-500/40 hover:bg-white/[0.04] transition-colors">
      <button onClick={onOpen} className="w-full text-left flex gap-3 p-3">
        <div className="w-14 h-14 flex-shrink-0 bg-black/40 border border-border overflow-hidden flex items-center justify-center">
          {img ? <img src={img} alt="" className="w-full h-full object-cover" draggable={false} loading="lazy" /> : <ImageOff size={14} className="text-slate-700" />}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm text-white font-medium truncate pr-5">{note.name}</p>
          {showFolder && note.folder && <p className="text-[10px] text-slate-600 uppercase tracking-wider truncate">{note.folder}</p>}
          <p className="text-xs text-slate-400 mt-0.5 line-clamp-2 leading-snug">{note.summary || <span className="text-slate-600 italic">Empty note</span>}</p>
          {note.tags.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1.5">
              {note.tags.slice(0, 4).map((t) => <span key={t} className="text-[10px] text-amber-300/70">#{t}</span>)}
            </div>
          )}
        </div>
      </button>
      <button onClick={onOpenObsidian} className="absolute top-2 right-2 p-1 text-slate-600 hover:text-violet-300 opacity-0 group-hover:opacity-100 transition-opacity" title="Open in Obsidian">
        <ExternalLink size={12} />
      </button>
      {note.gmOnly && <span className="absolute bottom-2 right-2 text-[9px] uppercase tracking-widest text-red-400/80">GM</span>}
    </div>
  )
}
