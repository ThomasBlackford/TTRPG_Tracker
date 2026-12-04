import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ZoomIn, ZoomOut, Maximize2, ListOrdered, Layers, BookOpen, X, GripVertical, Trash2, Plus, Sparkles } from 'lucide-react'
import type { TimelineData, TimelineEventPoint, TimelineAge } from '../types'
import { useVaultStore } from '../store/vaultStore'
import { useUIStore } from '../store/uiStore'
import { useNoteStore } from '../store/noteStore'
import { vaultUrl } from '../lib/vault'
import { NoteReader } from '../components/notes/NoteReader'

const AGE_COLORS = ['#7f1d1d', '#1e3a8a', '#14532d', '#713f12', '#581c87', '#155e75', '#831843', '#3f3f46']
const MIN_SCALE = 0.04
const MAX_SCALE = 2.5

type Panel = 'note' | 'queue' | 'ages' | null

interface AgeSpan extends TimelineAge {
  from: number // world x of the band's left edge (-Infinity for the first)
  to: number
  events: TimelineEventPoint[]
}

// Ages cover every event: each begins on its start event and runs until the
// next age begins. The earliest age reaches back to the very first event.
export function ageSpans(events: TimelineEventPoint[], ages: TimelineAge[]): AgeSpan[] {
  const byPath = new Map(events.map((e) => [e.path, e]))
  const sorted = [...events].sort((a, b) => a.x - b.x)
  const starts = ages
    .map((a) => ({ age: a, x: a.startPath && byPath.has(a.startPath) ? byPath.get(a.startPath)!.x : -Infinity }))
    .sort((a, b) => a.x - b.x)
  return starts.map((s, i) => {
    const nextX = i + 1 < starts.length ? starts[i + 1].x : Infinity
    const fromX = i === 0 ? -Infinity : s.x
    const inside = sorted.filter((e) => e.x >= fromX && e.x < nextX)
    // The band edge sits halfway between the last event of the age before and this age's first.
    const before = sorted.filter((e) => e.x < fromX).pop()
    const from = i === 0 ? -Infinity : before ? (before.x + s.x) / 2 : s.x - 100
    return { ...s.age, from, to: Infinity, events: inside }
  }).map((span, i, all) => ({ ...span, to: i + 1 < all.length ? all[i + 1].from : Infinity }))
}

export function TimelinePage() {
  const { status } = useVaultStore()
  const { setCurrentPage } = useUIStore()
  const { openNote } = useNoteStore()
  const [data, setData] = useState<TimelineData | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [panel, setPanel] = useState<Panel>(null)
  const [view, setView] = useState({ scale: 0.6, tx: 120, ty: 0 })
  const [size, setSize] = useState({ w: 800, h: 500 })
  const [drag, setDrag] = useState<{ path: string; dx: number; dy: number } | null>(null)
  const [boundaryDrag, setBoundaryDrag] = useState<{ ageId: string; x: number } | null>(null)
  const [error, setError] = useState('')
  const boxRef = useRef<HTMLDivElement>(null)
  const fitted = useRef(false)

  const reload = useCallback(async () => setData(await window.api.timeline.get()), [])
  useEffect(() => { void reload() }, [reload, status?.version])

  function apply(next: TimelineData) {
    setData(next)
    setError(next.error ?? '')
  }

  useLayoutEffect(() => {
    const el = boxRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [data?.vault])

  const events = useMemo(() => [...(data?.events ?? [])].sort((a, b) => a.x - b.x || a.y - b.y), [data])
  const spans = useMemo(() => ageSpans(events, data?.ages ?? []), [events, data])
  const ageOf = useCallback((e: TimelineEventPoint) => spans.find((s) => e.x >= (s.from === -Infinity ? -Infinity : s.from) && e.x < s.to) ?? spans[0], [spans])

  const fitTo = useCallback((xs: number[]) => {
    if (!xs.length) return
    const min = Math.min(...xs)
    const max = Math.max(...xs)
    const span = Math.max(200, max - min)
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, (size.w - 240) / span))
    setView({ scale, tx: 120 - min * scale + (size.w - 240 - span * scale) / 2, ty: 0 })
  }, [size.w])

  useEffect(() => {
    if (!fitted.current && events.length && size.w > 100) {
      fitted.current = true
      fitTo(events.map((e) => e.x))
    }
  }, [events, size.w, fitTo])

  const toScreen = (x: number, y: number) => ({ sx: x * view.scale + view.tx, sy: size.h / 2 + view.ty + y * view.scale })
  const toWorldX = (sx: number) => (sx - view.tx) / view.scale

  function zoomAt(factor: number, cx = size.w / 2) {
    setView((v) => {
      const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale * factor))
      const wx = (cx - v.tx) / v.scale
      return { ...v, scale, tx: cx - wx * scale }
    })
  }

  // ── Panning the empty canvas ─────────────────────────────────────────────
  const panRef = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null)
  function onBgDown(e: React.PointerEvent) {
    if (e.button !== 0) return
    panRef.current = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty }
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
  }
  function onBgMove(e: React.PointerEvent) {
    const p = panRef.current
    if (!p) return
    setView((v) => ({ ...v, tx: p.tx + e.clientX - p.x, ty: p.ty + e.clientY - p.y }))
  }
  function onBgUp() { panRef.current = null }

  // ── Dragging an event ────────────────────────────────────────────────────
  const evRef = useRef<{ path: string; x: number; y: number; moved: boolean } | null>(null)
  function onEvDown(e: React.PointerEvent, ev: TimelineEventPoint) {
    e.stopPropagation()
    if (e.button !== 0) return
    evRef.current = { path: ev.path, x: e.clientX, y: e.clientY, moved: false }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  function onEvMove(e: React.PointerEvent) {
    const d = evRef.current
    if (!d) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) < 4) return
    d.moved = true
    setDrag({ path: d.path, dx: dx / view.scale, dy: dy / view.scale })
  }
  async function onEvUp(ev: TimelineEventPoint) {
    const d = evRef.current
    evRef.current = null
    if (d?.moved && drag) {
      setDrag(null)
      setData((cur) => cur && { ...cur, events: cur.events.map((x) => (x.path === ev.path ? { ...x, x: x.x + drag.dx, y: x.y + drag.dy } : x)) })
      apply(await window.api.timeline.move(ev.path, ev.x + drag.dx, ev.y + drag.dy))
    } else {
      setDrag(null)
      select(ev.path)
    }
  }

  async function select(path: string) {
    setSelected(path)
    setPanel('note')
    const ev = data?.events.find((e) => e.path === path)
    if (ev?.isNew) apply(await window.api.timeline.seen(path))
  }

  // ── Dragging an age boundary — it snaps to the first event after it ───────
  const bRef = useRef<{ ageId: string } | null>(null)
  function onBoundaryDown(e: React.PointerEvent, ageId: string, sx: number) {
    e.stopPropagation()
    bRef.current = { ageId }
    setBoundaryDrag({ ageId, x: sx })
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  function onBoundaryMove(e: React.PointerEvent) {
    if (!bRef.current || !boxRef.current) return
    const rect = boxRef.current.getBoundingClientRect()
    setBoundaryDrag({ ageId: bRef.current.ageId, x: e.clientX - rect.left })
  }
  async function onBoundaryUp() {
    const b = bRef.current
    const bd = boundaryDrag
    bRef.current = null
    setBoundaryDrag(null)
    if (!b || !bd) return
    const wx = toWorldX(bd.x)
    // Never the very first event: the age before would be left empty.
    const target = events.slice(1).find((ev) => ev.x >= wx) ?? (wx > (events.at(-1)?.x ?? 0) ? events.at(-1) : events[1])
    if (!target || events.length < 2) return
    apply(await window.api.timeline.updateAge(b.ageId, { startPath: target.path }))
  }

  const snapTarget = boundaryDrag ? events.slice(1).find((ev) => ev.x >= toWorldX(boundaryDrag.x)) ?? events[1] ?? null : null

  if (!data) return <div className="flex-1" />

  if (!data.vault) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center p-8">
        <p className="text-slate-300">The timeline is built from the notes in your vault’s Events folder.</p>
        <button onClick={() => setCurrentPage('notes')} className="btn-primary text-xs">Link your Obsidian vault</button>
      </div>
    )
  }

  const zoomedOut = view.scale < 0.3
  const detailed = view.scale >= 1.25
  // Room each event has before its neighbours (screen px), so labels and
  // cards never run into each other. Events moved well off the line don't count.
  const room = new Map(events.map((e, i) => {
    let gap = Infinity
    for (const o of [events[i - 1], events[i + 1]]) {
      if (o && Math.abs(o.y - e.y) < 60) gap = Math.min(gap, Math.abs(o.x - e.x) * view.scale)
    }
    return [e.path, gap]
  }))
  const selectedEv = events.find((e) => e.path === selected) ?? null
  const newCount = events.filter((e) => e.isNew).length

  return (
    <div className="flex-1 flex overflow-hidden">
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-border bg-surface-raised flex-shrink-0">
          <h1 className="font-display text-lg text-white font-semibold mr-2">Timeline</h1>
          <span className="text-xs text-slate-500">{events.length} event{events.length === 1 ? '' : 's'} · {spans.length} age{spans.length === 1 ? '' : 's'}</span>
          {newCount > 0 && <span className="text-[10px] uppercase tracking-widest px-1.5 py-0.5 bg-amber-500/20 border border-amber-500/40 text-amber-200">{newCount} new</span>}
          <div className="ml-auto flex items-center gap-1">
            <button onClick={() => zoomAt(1 / 1.4)} className="p-1.5 border border-border text-slate-400 hover:text-white" title="Zoom out"><ZoomOut size={13} /></button>
            <button onClick={() => zoomAt(1.4)} className="p-1.5 border border-border text-slate-400 hover:text-white" title="Zoom in"><ZoomIn size={13} /></button>
            <button onClick={() => fitTo(events.map((e) => e.x))} className="p-1.5 border border-border text-slate-400 hover:text-white" title="Show everything"><Maximize2 size={13} /></button>
            <div className="w-px h-5 bg-border mx-1" />
            <button onClick={() => setPanel(panel === 'ages' ? null : 'ages')} className={`flex items-center gap-1.5 px-2.5 py-1 text-xs border ${panel === 'ages' ? 'border-amber-500/60 text-amber-200 bg-amber-500/10' : 'border-border text-slate-400 hover:text-white'}`}><Layers size={12} /> Ages</button>
            <button onClick={() => setPanel(panel === 'queue' ? null : 'queue')} className={`flex items-center gap-1.5 px-2.5 py-1 text-xs border ${panel === 'queue' ? 'border-amber-500/60 text-amber-200 bg-amber-500/10' : 'border-border text-slate-400 hover:text-white'}`}><ListOrdered size={12} /> Queue</button>
          </div>
        </div>

        <div
          ref={boxRef}
          className="flex-1 relative overflow-hidden select-none bg-[radial-gradient(ellipse_at_center,rgba(127,29,29,0.08),transparent_70%)] cursor-grab active:cursor-grabbing"
          onPointerDown={onBgDown}
          onPointerMove={(e) => { onBgMove(e); onEvMove(e); onBoundaryMove(e) }}
          onPointerUp={() => { onBgUp(); void onBoundaryUp() }}
          onWheel={(e) => {
            const rect = boxRef.current!.getBoundingClientRect()
            zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX - rect.left)
          }}
        >
          {events.length === 0 && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
              <p className="text-slate-400 text-sm">No events yet.</p>
              <p className="text-slate-600 text-xs mt-1">Every note in your vault’s 10 - Events folder appears here.</p>
            </div>
          )}

          {/* Age bands */}
          {spans.map((s, i) => {
            const left = s.from === -Infinity ? -10 : toScreen(s.from, 0).sx
            const right = s.to === Infinity ? size.w + 10 : toScreen(s.to, 0).sx
            if (right < -50 || left > size.w + 50) return null
            const w = Math.max(0, right - left)
            const center = Math.max(left, 0) + (Math.min(right, size.w) - Math.max(left, 0)) / 2
            return (
              <div key={s.id}>
                <div
                  className="absolute top-0 bottom-0"
                  style={{ left, width: w, background: `linear-gradient(180deg, ${s.color}55, ${s.color}18 30%, ${s.color}10 70%, ${s.color}40)` }}
                  onDoubleClick={() => fitTo(s.events.map((e) => e.x))}
                />
                <div
                  className="absolute top-3 -translate-x-1/2 pointer-events-none text-center whitespace-nowrap"
                  style={{ left: center }}
                >
                  <p className={`font-display font-semibold tracking-[0.2em] uppercase ${zoomedOut ? 'text-xl' : 'text-xs'}`} style={{ color: lighten(s.color) }}>{s.name}</p>
                  {zoomedOut && <p className="text-[11px] text-slate-400 mt-0.5">{s.events.length} event{s.events.length === 1 ? '' : 's'}{s.events[0]?.year ? ` · ${s.events[0].year}${s.events.length > 1 && s.events[s.events.length - 1].year ? ` – ${s.events[s.events.length - 1].year}` : ''}` : ''}</p>}
                </div>
                {i > 0 && (
                  <div
                    className="absolute top-0 bottom-0 w-3 -ml-1.5 cursor-ew-resize group z-10"
                    style={{ left }}
                    onPointerDown={(e) => onBoundaryDown(e, s.id, left)}
                    title="Drag to move where this age begins"
                  >
                    <div className="mx-auto w-px h-full bg-white/20 group-hover:bg-amber-300/80" />
                  </div>
                )}
              </div>
            )
          })}

          {boundaryDrag && (
            <>
              <div className="absolute top-0 bottom-0 w-px bg-amber-300 z-20 pointer-events-none" style={{ left: boundaryDrag.x }} />
              {snapTarget && (
                <div className="absolute z-20 px-2 py-1 text-[11px] bg-black/90 border border-amber-400/60 text-amber-100 pointer-events-none" style={{ left: boundaryDrag.x + 8, top: 40 }}>
                  Begins at “{snapTarget.name}”
                </div>
              )}
            </>
          )}

          {/* Axis */}
          <div className="absolute left-0 right-0 h-px bg-gradient-to-r from-transparent via-amber-500/50 to-transparent pointer-events-none" style={{ top: size.h / 2 + view.ty }} />

          {/* Events */}
          {events.map((ev) => {
            const d = drag?.path === ev.path ? drag : null
            const { sx, sy } = toScreen(ev.x + (d?.dx ?? 0), ev.y + (d?.dy ?? 0))
            if (sx < -300 || sx > size.w + 300) return null
            const age = ageOf(ev)
            const axisY = size.h / 2 + view.ty
            const isSel = selected === ev.path
            return (
              <div key={ev.path}>
                {Math.abs(sy - axisY) > 6 && (
                  <div className="absolute w-px bg-white/15 pointer-events-none" style={{ left: sx, top: Math.min(sy, axisY), height: Math.abs(sy - axisY) }} />
                )}
                <div
                  className={`absolute -translate-x-1/2 -translate-y-1/2 z-10 ${d ? 'cursor-grabbing' : 'cursor-pointer'}`}
                  style={{ left: sx, top: sy }}
                  onPointerDown={(e) => onEvDown(e, ev)}
                  onPointerUp={(e) => { e.stopPropagation(); void onEvUp(ev) }}
                >
                  {zoomedOut ? (
                    <div className={`w-3 h-3 rotate-45 border ${isSel ? 'border-white scale-125' : 'border-black/60'}`} style={{ background: lighten(age?.color ?? '#7f1d1d') }} title={ev.name} />
                  ) : detailed ? (
                    <div className={`bg-black/85 border shadow-xl transition-colors ${isSel ? 'border-amber-300' : 'border-white/15 hover:border-amber-500/60'}`} style={{ width: Math.max(120, Math.min(224, (room.get(ev.path) ?? 224) - 12)) }}>
                      <div className="h-1" style={{ background: age?.color }} />
                      {ev.image && status?.root && <img src={vaultUrl(status.root, ev.image) ?? ''} alt="" className="w-full h-20 object-cover" draggable={false} />}
                      <div className="px-2.5 py-2">
                        {ev.year && <p className="text-[10px] uppercase tracking-[0.2em] text-amber-300/90">{ev.year}</p>}
                        <p className="text-sm text-white font-medium leading-tight">{ev.name}</p>
                        {ev.summary && <p className="text-[11px] text-slate-400 mt-1 line-clamp-3 leading-snug">{ev.summary}</p>}
                      </div>
                      {ev.isNew && <span className="absolute -top-2 -right-2 text-[9px] uppercase tracking-widest px-1 bg-amber-500 text-black font-bold">New</span>}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center">
                      {ev.year && <p className="text-[10px] uppercase tracking-[0.15em] text-amber-300/80 whitespace-nowrap mb-1">{ev.year}</p>}
                      <div className={`w-3.5 h-3.5 rotate-45 border-2 ${isSel ? 'border-white' : 'border-black/70'}`} style={{ background: lighten(age?.color ?? '#7f1d1d') }} />
                      <p className={`mt-1.5 text-xs whitespace-nowrap truncate px-1.5 py-0.5 ${isSel ? 'bg-amber-500/25 text-white' : 'bg-black/60 text-slate-200'}`} style={{ maxWidth: isSel ? 220 : Math.max(36, Math.min(160, (room.get(ev.path) ?? 160) - 8)) }} title={ev.name}>{ev.name}</p>
                      {ev.isNew && <span className="mt-0.5 text-[9px] uppercase tracking-widest px-1 bg-amber-500 text-black font-bold">New</span>}
                    </div>
                  )}
                </div>
              </div>
            )
          })}

          <p className="absolute bottom-2 left-3 text-[10px] text-slate-600 pointer-events-none">
            Drag events anywhere · scroll to zoom · drag the background to pan · double-click an age to zoom to it
          </p>
          {error && <p className="absolute bottom-2 right-3 text-[11px] text-red-300 bg-black/80 px-2 py-1">{error}</p>}
        </div>
      </div>

      {panel && (
        <aside className="w-[440px] flex-shrink-0 border-l border-border bg-surface-raised flex flex-col overflow-hidden">
          <div className="flex items-center border-b border-border flex-shrink-0">
            {([['note', <BookOpen key="n" size={12} />, 'Note'], ['queue', <ListOrdered key="q" size={12} />, 'Queue'], ['ages', <Layers key="a" size={12} />, 'Ages']] as const).map(([key, icon, label]) => (
              <button key={key} onClick={() => setPanel(key)} disabled={key === 'note' && !selectedEv} className={`flex items-center gap-1.5 px-4 py-2.5 text-xs border-b-2 -mb-px transition-colors disabled:opacity-30 ${panel === key ? 'border-amber-400 text-amber-200' : 'border-transparent text-slate-500 hover:text-slate-200'}`}>
                {icon} {label}
              </button>
            ))}
            <button onClick={() => setPanel(null)} className="ml-auto mr-2 p-1.5 text-slate-500 hover:text-white"><X size={14} /></button>
          </div>

          {panel === 'note' && selectedEv && (
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="px-4 py-2 border-b border-border flex items-center gap-2">
                <label className="text-[10px] uppercase tracking-[0.2em] text-slate-500">Year</label>
                <YearInput key={selectedEv.path} value={selectedEv.year} onSave={async (v) => apply(await window.api.timeline.setYear(selectedEv.path, v))} />
              </div>
              <NoteReader path={selectedEv.path} compact onNavigate={(p) => (events.some((e) => e.path === p) ? select(p) : openNote(p))} />
            </div>
          )}

          {panel === 'queue' && (
            <QueuePanel events={events} ageOf={ageOf} selected={selected} onSelect={select} onReorder={async (p, before) => apply(await window.api.timeline.reorder(p, before))} onYear={async (p, v) => apply(await window.api.timeline.setYear(p, v))} />
          )}

          {panel === 'ages' && (
            <AgesPanel spans={spans} events={events} selected={selectedEv} onChange={apply} />
          )}
        </aside>
      )}
    </div>
  )
}

function lighten(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16)
  const r = Math.min(255, ((n >> 16) & 255) + 90)
  const g = Math.min(255, ((n >> 8) & 255) + 90)
  const b = Math.min(255, (n & 255) + 90)
  return `rgb(${r}, ${g}, ${b})`
}

function YearInput({ value, onSave, className = '' }: { value: string; onSave: (v: string) => void; className?: string }) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  return (
    <input
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onSave(v.trim())}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
      placeholder="e.g. 1204 AF"
      className={`input py-1 text-xs flex-1 ${className}`}
    />
  )
}

// The Queue: every event in timeline order. Drag to reorder; type each one's year.
function QueuePanel({ events, ageOf, selected, onSelect, onReorder, onYear }: {
  events: TimelineEventPoint[]
  ageOf: (e: TimelineEventPoint) => AgeSpan | undefined
  selected: string | null
  onSelect: (path: string) => void
  onReorder: (path: string, before: string | null) => void
  onYear: (path: string, v: string) => void
}) {
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  return (
    <div className="flex-1 overflow-y-auto">
      <p className="px-4 py-2 text-[11px] text-slate-500 border-b border-border">The order events sit in on the timeline. Drag to move one; the year is whatever you type.</p>
      {events.map((ev) => {
        const age = ageOf(ev)
        return (
          <div
            key={ev.path}
            draggable
            onDragStart={() => setDragging(ev.path)}
            onDragEnd={() => { setDragging(null); setOver(null) }}
            onDragOver={(e) => { e.preventDefault(); setOver(ev.path) }}
            onDrop={(e) => { e.preventDefault(); if (dragging && dragging !== ev.path) onReorder(dragging, ev.path); setDragging(null); setOver(null) }}
            className={`flex items-center gap-2 px-3 py-1.5 border-b border-border/60 ${over === ev.path && dragging ? 'border-t-2 border-t-amber-400' : ''} ${selected === ev.path ? 'bg-amber-500/10' : ''} ${dragging === ev.path ? 'opacity-40' : ''}`}
          >
            <GripVertical size={12} className="text-slate-600 cursor-grab flex-shrink-0" />
            <span className="w-1 self-stretch flex-shrink-0" style={{ background: age?.color }} title={age?.name} />
            <button onClick={() => onSelect(ev.path)} className="flex-1 min-w-0 text-left">
              <p className="text-[13px] text-slate-200 truncate">{ev.name}</p>
            </button>
            {ev.isNew && <span className="text-[9px] uppercase tracking-widest px-1 bg-amber-500 text-black font-bold">New</span>}
            <YearInput value={ev.year} onSave={(v) => onYear(ev.path, v)} className="max-w-[7.5rem]" />
          </div>
        )
      })}
      <div
        onDragOver={(e) => { e.preventDefault(); setOver('__end') }}
        onDrop={(e) => { e.preventDefault(); if (dragging) onReorder(dragging, null); setDragging(null); setOver(null) }}
        className={`h-10 ${over === '__end' && dragging ? 'border-t-2 border-amber-400' : ''}`}
      />
    </div>
  )
}

function AgesPanel({ spans, events, selected, onChange }: {
  spans: AgeSpan[]
  events: TimelineEventPoint[]
  selected: TimelineEventPoint | null
  onChange: (d: TimelineData) => void
}) {
  const [newName, setNewName] = useState('')
  const [newStart, setNewStart] = useState<string>(selected?.path ?? '')
  useEffect(() => { if (selected) setNewStart(selected.path) }, [selected])
  // An age can't begin where another does, nor on the very first event (the
  // first age would be left empty — every age covers at least one event).
  const taken = new Set([...spans.map((s, i) => (i === 0 ? null : s.startPath)), events[0]?.path ?? null])
  const start = newStart && !taken.has(newStart) ? newStart : ''

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-4">
      <p className="text-[11px] text-slate-500">Every event belongs to an age. An age begins on an event and runs until the next age begins — drag the line between two ages on the timeline to move it.</p>
      {spans.map((s, i) => (
        <div key={s.id} className="border border-border p-3 space-y-2" style={{ borderLeft: `3px solid ${s.color}` }}>
          <div className="flex items-center gap-2">
            <NameInput value={s.name} onSave={async (v) => onChange(await window.api.timeline.updateAge(s.id, { name: v }))} />
            <button
              onClick={async () => onChange(await window.api.timeline.deleteAge(s.id))}
              disabled={spans.length <= 1}
              className="p-1.5 text-slate-600 hover:text-red-400 disabled:opacity-30"
              title={spans.length <= 1 ? 'There is always at least one age' : 'Delete — its events join the age before'}
            >
              <Trash2 size={13} />
            </button>
          </div>
          <div className="flex gap-1.5">
            {AGE_COLORS.map((c) => (
              <button key={c} onClick={async () => onChange(await window.api.timeline.updateAge(s.id, { color: c }))} className={`w-5 h-5 border-2 ${s.color === c ? 'border-white' : 'border-transparent'}`} style={{ background: c }} />
            ))}
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500 w-14">Begins</span>
            {i === 0 ? (
              <span className="text-slate-400">at the very first event</span>
            ) : (
              <select
                value={s.startPath ?? ''}
                onChange={async (e) => onChange(await window.api.timeline.updateAge(s.id, { startPath: e.target.value }))}
                className="input py-1 text-xs flex-1"
              >
                {events.map((ev) => (
                  <option key={ev.path} value={ev.path} disabled={taken.has(ev.path) && ev.path !== s.startPath}>{ev.year ? `${ev.year} — ` : ''}{ev.name}</option>
                ))}
              </select>
            )}
          </div>
          <p className="text-[11px] text-slate-600">{s.events.length} event{s.events.length === 1 ? '' : 's'}</p>
        </div>
      ))}

      <div className="border border-dashed border-border p-3 space-y-2">
        <p className="text-xs text-slate-300 flex items-center gap-1.5"><Sparkles size={12} className="text-amber-400" /> New age</p>
        <input className="input py-1 text-xs" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. The Age of Ash" />
        <select value={start} onChange={(e) => setNewStart(e.target.value)} className="input py-1 text-xs">
          <option value="">Begins at…</option>
          {events.map((ev) => (
            <option key={ev.path} value={ev.path} disabled={taken.has(ev.path)}>{ev.year ? `${ev.year} — ` : ''}{ev.name}</option>
          ))}
        </select>
        <button
          disabled={!newName.trim() || !start}
          onClick={async () => { onChange(await window.api.timeline.addAge({ name: newName.trim(), startPath: start })); setNewName(''); setNewStart('') }}
          className="btn-primary text-xs py-1.5 w-full flex items-center justify-center gap-1.5 disabled:opacity-40"
        >
          <Plus size={12} /> Add age
        </button>
      </div>
    </div>
  )
}

function NameInput({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  return (
    <input
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v.trim() && v !== value && onSave(v.trim())}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
      className="input py-1 text-sm flex-1 font-display"
    />
  )
}
