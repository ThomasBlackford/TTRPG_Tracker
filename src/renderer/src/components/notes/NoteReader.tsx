import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ExternalLink, Pin, PinOff, Swords, X, Tv2, Smartphone, ListTree, Link2, ShieldAlert } from 'lucide-react'
import type { NoteContent } from '../../types'
import { useVaultStore } from '../../store/vaultStore'
import { useNoteStore } from '../../store/noteStore'
import { resolveLink, vaultAbsPath, vaultUrl, sectionLabel, SECTION_META, isImageFile } from '../../lib/vault'
import { showOnTv, sendToPlayers } from '../../lib/sendToTable'
import { confirmAsync } from '../../lib/confirm'
import { Markdown, type MarkdownContext } from './Markdown'
import { AddNpcToCombat } from './AddNpcToCombat'

interface Props {
  path: string
  onNavigate?: (path: string) => void // defaults to reading the linked note here
  onTag?: (tag: string) => void
  onClose?: () => void
  compact?: boolean
}

// Reads one note from the vault. Text can be highlighted and sent to the TV
// or the players — only the highlighted part, never the whole note.
export function NoteReader({ path, onNavigate, onTag, onClose, compact = false }: Props) {
  const { index, status } = useVaultStore()
  const { pinned, togglePin } = useNoteStore()
  const [note, setNote] = useState<NoteContent | null | undefined>(undefined)
  const [current, setCurrent] = useState(path)
  const [outlineOpen, setOutlineOpen] = useState(false)
  const [npcOpen, setNpcOpen] = useState(false)
  const [flash, setFlash] = useState<{ text: string; ok: boolean } | null>(null)
  const [sel, setSel] = useState<{ text: string; x: number; y: number; gm: boolean } | null>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => setCurrent(path), [path])

  const version = status?.version ?? 0
  useEffect(() => {
    let live = true
    window.api.vault.note(current).then((n) => { if (live) setNote(n) })
    return () => { live = false }
  }, [current, version])

  useEffect(() => {
    setSel(null)
    scrollRef.current?.scrollTo({ top: 0 })
  }, [current])

  useEffect(() => {
    if (!flash) return
    const t = setTimeout(() => setFlash(null), 3500)
    return () => clearTimeout(t)
  }, [flash])

  const navigate = useCallback((p: string) => (onNavigate ? onNavigate(p) : setCurrent(p)), [onNavigate])

  const notePaths = useMemo(() => index?.notes.map((n) => n.path) ?? [], [index])
  const imagePaths = useMemo(() => index?.images.map((i) => i.path) ?? [], [index])
  const meta = note?.meta ?? index?.notes.find((n) => n.path === current) ?? null
  const root = status?.root ?? null

  async function sendImage(rel: string, where: 'tv' | 'players') {
    if (!root) return
    const abs = vaultAbsPath(root, rel)
    const r = where === 'tv' ? await showOnTv({ imagePath: abs }) : await sendToPlayers(meta?.name ?? 'Handout', { imagePath: abs })
    setFlash({ text: r.message, ok: r.ok })
  }

  const ctx: MarkdownContext = {
    resolveNote: (t) => resolveLink(t, current, notePaths, true),
    resolveImage: (t) => {
      if (!isImageFile(t)) return null
      const hit = resolveLink(t, current, imagePaths, false)
      const url = hit ? vaultUrl(root, hit) : null
      return hit && url ? { path: hit, url } : null
    },
    onOpenNote: navigate,
    onTag,
    renderImage: (img) => (
      <span className="group relative inline-block my-2 max-w-full">
        <img src={img.url} alt={img.alt} style={img.width ? { width: img.width } : undefined} className="max-w-full block" draggable={false} />
        <span className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button type="button" onClick={() => sendImage(img.path, 'tv')} className="flex items-center gap-1 px-2 py-1 text-[11px] bg-black/80 border border-white/20 text-slate-100 hover:border-amber-400" title="Show this picture on the TV">
            <Tv2 size={11} /> TV
          </button>
          <button type="button" onClick={() => sendImage(img.path, 'players')} className="flex items-center gap-1 px-2 py-1 text-[11px] bg-black/80 border border-white/20 text-slate-100 hover:border-amber-400" title="Send this picture to the players">
            <Smartphone size={11} /> Players
          </button>
        </span>
      </span>
    )
  }

  // A highlighted piece of the note gets a small toolbar to send it.
  function handleMouseUp() {
    setTimeout(() => {
      const s = window.getSelection()
      const container = bodyRef.current
      if (!s || s.isCollapsed || !container || s.rangeCount === 0) { setSel(null); return }
      const range = s.getRangeAt(0)
      if (!container.contains(range.commonAncestorContainer)) { setSel(null); return }
      const text = s.toString().trim()
      if (!text) { setSel(null); return }
      const rect = range.getBoundingClientRect()
      const gmMarked = [...container.querySelectorAll('[data-gm="1"]')].some((el) => range.intersectsNode(el))
      setSel({ text, x: rect.left + rect.width / 2, y: rect.top, gm: !!meta?.gmOnly || gmMarked })
    }, 0)
  }

  async function sendSelection(where: 'tv' | 'players') {
    if (!sel) return
    if (sel.gm) {
      const ok = await confirmAsync({
        title: 'This is marked GM only',
        message: 'The highlighted text comes from a secret part of your notes. Send it anyway?',
        confirmLabel: 'Send anyway',
        danger: true
      })
      if (!ok) return
    }
    const title = meta?.name ?? 'Handout'
    const r = where === 'tv' ? await showOnTv({ title, text: sel.text }) : await sendToPlayers(title, { text: sel.text })
    setFlash({ text: r.message, ok: r.ok })
    window.getSelection()?.removeAllRanges()
    setSel(null)
  }

  if (note === undefined) {
    return <div className="flex-1 flex items-center justify-center text-slate-600 text-sm">Opening…</div>
  }
  if (note === null) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-2 text-center p-6">
        <p className="text-slate-400 text-sm">This note can’t be found any more.</p>
        <p className="text-slate-600 text-xs">It may have been renamed, moved or deleted in Obsidian.</p>
        {onClose && <button onClick={onClose} className="btn-ghost text-xs mt-2">Close</button>}
      </div>
    )
  }

  const section = meta?.section ?? 'unsorted'
  const sMeta = SECTION_META[section]
  const isPinned = pinned.includes(current)
  const outline = note.headings.filter((h) => h.level <= 3)
  const firstIsTitle = /^\s*#\s+/.test(note.body.trimStart().split('\n')[0] ?? '')
  const name = meta?.name ?? current.split('/').pop()?.replace(/\.md$/, '') ?? ''

  return (
    <div className="flex-1 flex flex-col overflow-hidden min-w-0 relative">
      <div className={`flex items-center gap-2 border-b border-border bg-surface-raised flex-shrink-0 ${compact ? 'px-3 py-2' : 'px-5 py-2.5'}`}>
        <span className="w-2 h-2 flex-shrink-0" style={{ background: sMeta.color }} />
        <span className="text-[10px] uppercase tracking-[0.2em] text-slate-500 truncate">
          {sectionLabel(index, section)}{meta?.folder ? ` / ${meta.folder}` : ''}
        </span>
        {meta?.gmOnly && <span className="flex items-center gap-1 text-[9px] uppercase tracking-widest px-1.5 py-0.5 border border-red-500/50 text-red-300"><ShieldAlert size={10} /> GM only</span>}
        <div className="ml-auto flex items-center gap-1">
          {section === 'npcs' && (
            <button onClick={() => setNpcOpen(true)} className="flex items-center gap-1.5 px-2 py-1 text-[11px] border border-border text-slate-400 hover:text-white hover:border-amber-500/50 transition-colors" title="Add this NPC to the current fight">
              <Swords size={12} /> Add to combat
            </button>
          )}
          {outline.length > 2 && (
            <button onClick={() => setOutlineOpen((o) => !o)} className={`p-1.5 border transition-colors ${outlineOpen ? 'border-amber-500/50 text-amber-300' : 'border-border text-slate-500 hover:text-white'}`} title="Outline">
              <ListTree size={13} />
            </button>
          )}
          <button onClick={() => togglePin(current)} className={`p-1.5 border transition-colors ${isPinned ? 'border-amber-500/50 text-amber-300' : 'border-border text-slate-500 hover:text-white'}`} title={isPinned ? 'Unpin' : 'Pin beside you while you play'}>
            {isPinned ? <PinOff size={13} /> : <Pin size={13} />}
          </button>
          <button onClick={() => window.api.vault.openInObsidian(current)} className="flex items-center gap-1.5 px-2 py-1 text-[11px] border border-border text-slate-400 hover:text-white hover:border-violet-400/60 transition-colors" title="Edit this note in Obsidian">
            <ExternalLink size={12} /> Obsidian
          </button>
          {onClose && <button onClick={onClose} className="p-1.5 text-slate-500 hover:text-white" title="Close"><X size={14} /></button>}
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        <div ref={scrollRef} className="flex-1 overflow-y-auto" onScroll={() => sel && setSel(null)}>
          <article
            ref={bodyRef}
            onMouseUp={handleMouseUp}
            className={`text-[14px] text-slate-300 ${compact ? 'px-4 py-4' : 'px-8 py-6 max-w-3xl'} select-text`}
          >
            {!firstIsTitle && <h1 className="font-display text-2xl text-white font-semibold mb-3">{name}</h1>}
            {meta && meta.tags.length > 0 && !/(^|\n)\s*tags?\s*:/i.test(note.body) && (
              <div className="flex flex-wrap gap-1 mb-3">
                {meta.tags.map((t) => (
                  <button key={t} onClick={() => onTag?.(t)} className="text-[11px] px-1.5 py-px bg-amber-500/10 border border-amber-500/30 text-amber-300">#{t}</button>
                ))}
              </div>
            )}
            <Markdown body={note.body} ctx={ctx} gmNote={!!meta?.gmOnly} />

            {note.backlinks.length > 0 && (
              <div className="mt-10 pt-4 border-t border-border">
                <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.25em] text-slate-500 mb-2"><Link2 size={11} /> Mentioned in</p>
                <div className="flex flex-wrap gap-1.5">
                  {note.backlinks.map((b) => (
                    <button key={b.path} onClick={() => navigate(b.path)} className="flex items-center gap-1.5 text-xs px-2 py-1 border border-border text-slate-300 hover:text-white hover:border-amber-500/50 transition-colors">
                      <span className="w-1.5 h-1.5" style={{ background: SECTION_META[b.section].color }} />
                      {b.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </article>
        </div>

        {outlineOpen && (
          <nav className="w-52 flex-shrink-0 border-l border-border overflow-y-auto py-3 bg-surface-raised">
            <p className="px-4 text-[10px] uppercase tracking-[0.25em] text-slate-500 mb-2">Outline</p>
            {outline.map((h) => (
              <button
                key={h.line}
                onClick={() => document.getElementById(`h-${h.line}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="block w-full text-left py-1 pr-3 text-xs text-slate-400 hover:text-white truncate"
                style={{ paddingLeft: 16 + (h.level - 1) * 10 }}
              >
                {h.text}
              </button>
            ))}
          </nav>
        )}
      </div>

      {/* Rendered at the page level: the slide-in drawer's transform would
          otherwise make "fixed" relative to the drawer and push it off-screen. */}
      {sel && createPortal(
        <div
          className="fixed z-[60] flex items-center gap-1 p-1 whitespace-nowrap bg-black/95 border border-amber-500/40 shadow-2xl -translate-x-1/2 -translate-y-full"
          style={{ left: sel.x, top: sel.y - 8 }}
          onMouseDown={(e) => e.preventDefault()}
        >
          {sel.gm && <span className="px-1.5 text-red-300" title="Marked GM only"><ShieldAlert size={13} /></span>}
          <button onClick={() => sendSelection('tv')} className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-100 hover:bg-white/10"><Tv2 size={12} /> Show on TV</button>
          <button onClick={() => sendSelection('players')} className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-100 hover:bg-white/10"><Smartphone size={12} /> Send to players</button>
        </div>,
        document.body
      )}

      {flash && (
        <div className={`absolute bottom-4 left-1/2 -translate-x-1/2 px-4 py-2 text-xs border shadow-xl ${flash.ok ? 'bg-emerald-950/95 border-emerald-500/40 text-emerald-200' : 'bg-red-950/95 border-red-500/40 text-red-200'}`}>
          {flash.text}
        </div>
      )}

      {npcOpen && meta && (
        <AddNpcToCombat
          name={meta.name}
          imagePath={meta.image && root ? vaultAbsPath(root, meta.image) : null}
          onClose={() => setNpcOpen(false)}
          onDone={(m) => setFlash({ text: m, ok: true })}
        />
      )}
    </div>
  )
}
