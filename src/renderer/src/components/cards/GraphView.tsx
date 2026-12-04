import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Search, RotateCcw, Maximize2, Focus } from 'lucide-react'
import type { Card } from '../../types'
import { MISSING_PREFIX, buildGraph, seedPosition, stepLayout } from '../../lib/graph'
import type { Body, GraphNode, NodeType } from '../../lib/graph'

const COLORS: Record<NodeType, string> = {
  npc: '#38bdf8',
  item: '#34d399',
  location: '#fb923c',
  lore: '#c084fc',
  faction: '#f87171',
  missing: '#6b7280'
}

const TYPE_LABELS: [NodeType, string][] = [
  ['npc', 'NPCs'], ['item', 'Items'], ['location', 'Locations'], ['lore', 'Lore'], ['faction', 'Factions'], ['missing', 'Not written yet']
]

const radius = (n: GraphNode) => Math.min(18, 5 + Math.sqrt(n.degree) * 2.6)

interface Props {
  cards: Card[]
  selectedId: string | null
  onSelect: (card: Card | null) => void
  onCreate: (name?: string) => void // a new note (optionally for a [[name]] that has none)
  onChanged: () => void // links were edited
}

type Drag =
  | { kind: 'pan'; x: number; y: number; moved: boolean }
  | { kind: 'node'; id: string; dx: number; dy: number; x: number; y: number; moved: boolean }
  | { kind: 'link'; id: string; x: number; y: number }

// Every note as a dot, every link as a line. Drag dots to arrange them, drag
// the background to pan, scroll to zoom.
export function GraphView({ cards, selectedId, onSelect, onCreate, onChanged }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const bodies = useRef(new Map<string, Body>())
  const pins = useRef<Map<string, { x: number; y: number }> | null>(null)
  const view = useRef({ x: 0, y: 0, k: 1 })
  const alpha = useRef(1)
  const hover = useRef<string | null>(null)
  const drag = useRef<Drag | null>(null)
  const dirty = useRef(true)
  const size = useRef({ w: 800, h: 600 })

  const [query, setQuery] = useState('')
  const [hiddenTypes, setHiddenTypes] = useState<Set<NodeType>>(new Set())
  const [showUnlinked, setShowUnlinked] = useState(true)
  const [local, setLocal] = useState(false)
  const [depth, setDepth] = useState(1)
  const [ready, setReady] = useState(false)

  const graph = useMemo(
    () => buildGraph(cards, { hiddenTypes, showUnlinked, focusId: local ? selectedId : null, depth }),
    [cards, hiddenTypes, showUnlinked, local, selectedId, depth]
  )
  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards])
  const neighbours = useMemo(() => {
    const m = new Map<string, Set<string>>()
    for (const e of graph.edges) {
      if (!m.has(e.a)) m.set(e.a, new Set())
      if (!m.has(e.b)) m.set(e.b, new Set())
      m.get(e.a)!.add(e.b)
      m.get(e.b)!.add(e.a)
    }
    return m
  }, [graph])

  // Latest values for the animation loop, which is set up once.
  const live = useRef({ graph, neighbours, selectedId, query })
  live.current = { graph, neighbours, selectedId, query }

  useEffect(() => {
    window.api.graph.positions().then((rows) => {
      pins.current = new Map(rows.map((r) => [r.card_id, { x: r.x, y: r.y }]))
      setReady(true)
    })
  }, [])

  // Keep a body for every visible node; new ones start next to a neighbour.
  useEffect(() => {
    if (!ready) return
    const map = bodies.current
    const wanted = new Set(graph.nodes.map((n) => n.id))
    for (const id of [...map.keys()]) if (!wanted.has(id)) map.delete(id)
    let added = 0
    ;[...graph.nodes].sort((a, b) => a.id.localeCompare(b.id)).forEach((n, i) => {
      if (map.has(n.id)) return
      const pin = pins.current?.get(n.id)
      const near = [...(neighbours.get(n.id) ?? [])].map((id) => map.get(id)).find(Boolean)
      const s = seedPosition(i)
      const at = pin ?? (near ? { x: near.x + s.x * 0.15 + 20, y: near.y + s.y * 0.15 } : s)
      map.set(n.id, { x: at.x, y: at.y, vx: 0, vy: 0, pinned: !!pin })
      added++
    })
    alpha.current = Math.max(alpha.current, added > 0 ? 1 : 0.35)
    dirty.current = true
  }, [graph, neighbours, ready])

  useEffect(() => { dirty.current = true }, [query, selectedId])

  const fit = useCallback(() => {
    const list = [...bodies.current.values()]
    if (list.length === 0) return
    const xs = list.map((b) => b.x)
    const ys = list.map((b) => b.y)
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
    const { w, h } = size.current
    const k = Math.max(0.15, Math.min(1.6, Math.min((w - 120) / Math.max(1, maxX - minX), (h - 120) / Math.max(1, maxY - minY))))
    view.current = { k, x: -((minX + maxX) / 2) * k, y: -((minY + maxY) / 2) * k }
    dirty.current = true
  }, [])

  // Settle the layout off-screen before the first look, then frame it.
  const framed = useRef(false)
  useEffect(() => {
    if (!ready || framed.current || graph.nodes.length === 0 || bodies.current.size === 0) return
    framed.current = true
    let a = 1
    for (let i = 0; i < 240; i++) { stepLayout(bodies.current, graph.edges, a); a *= 0.985 }
    alpha.current = 0.05
    fit()
  }, [ready, graph, fit])

  useEffect(() => {
    const canvas = canvasRef.current!
    const wrap = wrapRef.current!
    const ctx = canvas.getContext('2d')!
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      size.current = { w: wrap.clientWidth, h: wrap.clientHeight }
      canvas.width = Math.max(1, Math.round(wrap.clientWidth * dpr))
      canvas.height = Math.max(1, Math.round(wrap.clientHeight * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      dirty.current = true
    }
    const observer = new ResizeObserver(resize)
    observer.observe(wrap)
    resize()

    let raf = 0
    const frame = () => {
      raf = requestAnimationFrame(frame)
      const { graph, neighbours, selectedId, query } = live.current
      if (alpha.current > 0.02) {
        const speed = stepLayout(bodies.current, graph.edges, alpha.current)
        alpha.current *= 0.985
        if (speed < 0.03 && !drag.current) alpha.current = 0
        dirty.current = true
      }
      if (!dirty.current) return
      dirty.current = false

      const { w, h } = size.current
      const v = view.current
      ctx.clearRect(0, 0, w, h)
      ctx.save()
      ctx.translate(w / 2 + v.x, h / 2 + v.y)
      ctx.scale(v.k, v.k)

      const focus = hover.current ?? selectedId
      const lit = focus && bodies.current.has(focus) ? new Set([focus, ...(neighbours.get(focus) ?? [])]) : null
      const q = query.trim().toLowerCase()

      for (const e of graph.edges) {
        const a = bodies.current.get(e.a)
        const b = bodies.current.get(e.b)
        if (!a || !b) continue
        const hot = !!lit && (e.a === focus || e.b === focus)
        ctx.strokeStyle = hot ? 'rgba(244,63,94,0.85)' : lit || q ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.17)'
        ctx.lineWidth = (hot ? 1.8 : 1) / v.k
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.stroke()
      }

      const d = drag.current
      if (d?.kind === 'link') {
        const from = bodies.current.get(d.id)
        if (from) {
          ctx.strokeStyle = '#fbbf24'
          ctx.lineWidth = 2 / v.k
          ctx.setLineDash([6 / v.k, 5 / v.k])
          ctx.beginPath()
          ctx.moveTo(from.x, from.y)
          ctx.lineTo(d.x, d.y)
          ctx.stroke()
          ctx.setLineDash([])
        }
      }

      for (const n of graph.nodes) {
        const b = bodies.current.get(n.id)
        if (!b) continue
        const match = !!q && n.label.toLowerCase().includes(q)
        const dim = q ? !match : !!lit && !lit.has(n.id)
        const r = radius(n)
        ctx.globalAlpha = dim ? 0.2 : 1
        ctx.beginPath()
        ctx.arc(b.x, b.y, r, 0, Math.PI * 2)
        if (n.type === 'missing') {
          ctx.fillStyle = '#12090b'
          ctx.fill()
          ctx.strokeStyle = COLORS.missing
          ctx.lineWidth = 1.5 / v.k
          ctx.setLineDash([3, 3])
          ctx.stroke()
          ctx.setLineDash([])
        } else {
          ctx.fillStyle = COLORS[n.type]
          ctx.fill()
        }
        if (n.id === selectedId || match) {
          ctx.strokeStyle = '#ffffff'
          ctx.lineWidth = 2 / v.k
          ctx.beginPath()
          ctx.arc(b.x, b.y, r + 4 / v.k, 0, Math.PI * 2)
          ctx.stroke()
        }
        if (b.pinned) {
          ctx.fillStyle = '#0b0405'
          ctx.beginPath()
          ctx.arc(b.x, b.y, Math.max(1.5, r * 0.28), 0, Math.PI * 2)
          ctx.fill()
        }
        // Labels: always for what's in focus; otherwise once there's room.
        const important = match || (!!lit && lit.has(n.id))
        if (important || (!dim && (v.k > 0.75 || n.degree >= 4))) {
          const px = Math.max(10, Math.min(13, 12 * v.k)) / v.k
          ctx.font = `${n.id === focus ? 600 : 400} ${px}px Inter, sans-serif`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'top'
          ctx.lineWidth = 3 / v.k
          ctx.strokeStyle = 'rgba(8,2,3,0.9)'
          const label = n.label.length > 28 ? `${n.label.slice(0, 27)}…` : n.label
          ctx.strokeText(label, b.x, b.y + r + 4 / v.k)
          ctx.fillStyle = n.type === 'missing' ? '#9ca3af' : '#e5e7eb'
          ctx.fillText(label, b.x, b.y + r + 4 / v.k)
        }
        ctx.globalAlpha = 1
      }
      ctx.restore()
    }
    raf = requestAnimationFrame(frame)

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const box = canvas.getBoundingClientRect()
      const mx = e.clientX - box.left - size.current.w / 2
      const my = e.clientY - box.top - size.current.h / 2
      const v = view.current
      const k = Math.max(0.12, Math.min(4, v.k * Math.exp(-e.deltaY * 0.0012)))
      view.current = { k, x: mx - ((mx - v.x) / v.k) * k, y: my - ((my - v.y) / v.k) * k }
      dirty.current = true
    }
    canvas.addEventListener('wheel', onWheel, { passive: false })

    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      canvas.removeEventListener('wheel', onWheel)
    }
  }, [])

  function toWorld(e: React.MouseEvent | React.PointerEvent): { x: number; y: number } {
    const box = canvasRef.current!.getBoundingClientRect()
    const v = view.current
    return {
      x: (e.clientX - box.left - size.current.w / 2 - v.x) / v.k,
      y: (e.clientY - box.top - size.current.h / 2 - v.y) / v.k
    }
  }

  function nodeAt(p: { x: number; y: number }): GraphNode | null {
    const slack = 5 / view.current.k
    for (let i = graph.nodes.length - 1; i >= 0; i--) {
      const n = graph.nodes[i]
      const b = bodies.current.get(n.id)
      if (b && Math.hypot(b.x - p.x, b.y - p.y) <= radius(n) + slack) return n
    }
    return null
  }

  function onPointerDown(e: React.PointerEvent) {
    if (e.button !== 0) return
    canvasRef.current!.setPointerCapture(e.pointerId)
    const p = toWorld(e)
    const hit = nodeAt(p)
    if (hit && e.shiftKey && hit.type !== 'missing') drag.current = { kind: 'link', id: hit.id, x: p.x, y: p.y }
    else if (hit) {
      const b = bodies.current.get(hit.id)!
      drag.current = { kind: 'node', id: hit.id, dx: b.x - p.x, dy: b.y - p.y, x: e.clientX, y: e.clientY, moved: false }
    } else drag.current = { kind: 'pan', x: e.clientX, y: e.clientY, moved: false }
  }

  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current
    const p = toWorld(e)
    if (!d) {
      const id = nodeAt(p)?.id ?? null
      if (id !== hover.current) {
        hover.current = id
        canvasRef.current!.style.cursor = id ? 'pointer' : 'grab'
        dirty.current = true
      }
      return
    }
    if (d.kind === 'link') {
      d.x = p.x
      d.y = p.y
    } else if (d.kind === 'pan') {
      const dx = e.clientX - d.x
      const dy = e.clientY - d.y
      if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true
      if (d.moved) {
        view.current = { ...view.current, x: view.current.x + dx, y: view.current.y + dy }
        d.x = e.clientX
        d.y = e.clientY
      }
    } else {
      if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 3) d.moved = true
      if (d.moved) {
        const b = bodies.current.get(d.id)!
        b.x = p.x + d.dx
        b.y = p.y + d.dy
        b.pinned = true
        alpha.current = Math.max(alpha.current, 0.35) // the neighbours follow
      }
    }
    dirty.current = true
  }

  async function onPointerUp(e: React.PointerEvent) {
    const d = drag.current
    drag.current = null
    dirty.current = true
    if (!d) return
    if (d.kind === 'node') {
      if (d.moved) {
        const b = bodies.current.get(d.id)!
        pins.current?.set(d.id, { x: b.x, y: b.y })
        if (!d.id.startsWith(MISSING_PREFIX)) await window.api.graph.savePositions([{ card_id: d.id, x: b.x, y: b.y }])
      } else if (d.id.startsWith(MISSING_PREFIX)) {
        onCreate(graph.nodes.find((n) => n.id === d.id)?.label)
      } else {
        onSelect(cardById.get(d.id) ?? null)
      }
    } else if (d.kind === 'pan') {
      if (!d.moved) onSelect(null)
    } else {
      const target = nodeAt(toWorld(e))
      if (!target || target.id === d.id || target.type === 'missing') return
      const from = cardById.get(d.id)
      const to = cardById.get(target.id)
      if (!from || !to) return
      // Shift-dragging an existing card link removes it; otherwise it adds one.
      const linked = from.linked_cards.includes(to.id) || to.linked_cards.includes(from.id)
      if (linked) await window.api.graph.unlink(from.id, to.id)
      else await window.api.graph.link(from.id, to.id)
      onChanged()
    }
  }

  async function resetLayout() {
    await window.api.graph.reset()
    pins.current = new Map()
    const sorted = [...graph.nodes].sort((a, b) => a.id.localeCompare(b.id))
    sorted.forEach((n, i) => bodies.current.set(n.id, { ...seedPosition(i), vx: 0, vy: 0, pinned: false }))
    let a = 1
    for (let i = 0; i < 240; i++) { stepLayout(bodies.current, graph.edges, a); a *= 0.985 }
    alpha.current = 0.05
    fit()
  }

  function toggleType(t: NodeType) {
    setHiddenTypes((h) => {
      const next = new Set(h)
      if (next.has(t)) next.delete(t)
      else next.add(t)
      return next
    })
  }

  const control = 'px-2.5 py-1.5 text-[11px] uppercase tracking-wider border transition-colors'

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-border flex-wrap">
        <div className="relative w-48">
          <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-600" />
          <input className="input text-xs pl-7 py-1.5" placeholder="Find a note…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        {TYPE_LABELS.map(([t, label]) => (
          <button key={t} onClick={() => toggleType(t)}
            className={`${control} flex items-center gap-1.5 ${hiddenTypes.has(t) ? 'border-border text-slate-600' : 'border-border text-slate-300'}`}>
            <span className="w-2 h-2 rounded-full" style={{ background: hiddenTypes.has(t) ? 'transparent' : COLORS[t], boxShadow: `inset 0 0 0 1px ${COLORS[t]}` }} />
            {label}
          </button>
        ))}
        <button onClick={() => setShowUnlinked((v) => !v)} className={`${control} ${showUnlinked ? 'border-border text-slate-300' : 'border-amber-500/60 text-amber-300'}`}>
          {showUnlinked ? 'All notes' : 'Linked only'}
        </button>
        <button onClick={() => setLocal((v) => !v)} disabled={!selectedId}
          title="Show only what's connected to the selected note"
          className={`${control} flex items-center gap-1.5 disabled:opacity-30 ${local && selectedId ? 'border-amber-500/60 text-amber-300' : 'border-border text-slate-300'}`}>
          <Focus size={11} /> Local
        </button>
        {local && selectedId && (
          <select className="input !w-auto text-xs py-1" value={depth} onChange={(e) => setDepth(Number(e.target.value))}>
            <option value={1}>1 step</option>
            <option value={2}>2 steps</option>
            <option value={3}>3 steps</option>
          </select>
        )}
        <div className="ml-auto flex gap-1.5">
          <button onClick={fit} className={`${control} border-border text-slate-400 hover:text-white flex items-center gap-1.5`}><Maximize2 size={11} /> Fit</button>
          <button onClick={resetLayout} title="Forget hand-placed positions" className={`${control} border-border text-slate-400 hover:text-white flex items-center gap-1.5`}><RotateCcw size={11} /> Re-layout</button>
        </div>
      </div>

      <div ref={wrapRef} className="flex-1 relative overflow-hidden bg-surface-base">
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full touch-none"
          style={{ cursor: 'grab' }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={() => { if (!drag.current) { hover.current = null; dirty.current = true } }}
          onDoubleClick={(e) => {
            const hit = nodeAt(toWorld(e))
            if (!hit) return onCreate()
            const b = bodies.current.get(hit.id)
            if (b?.pinned) {
              b.pinned = false
              pins.current?.delete(hit.id)
              alpha.current = 0.5
            }
          }}
        />
        {graph.nodes.length === 0 && (
          <p className="absolute inset-0 flex items-center justify-center text-sm text-slate-600 pointer-events-none">
            {cards.length === 0 ? 'No notes yet — double-click to write the first one.' : 'Nothing matches these filters.'}
          </p>
        )}
        <p className="absolute left-3 bottom-2 text-[11px] text-slate-600 pointer-events-none">
          Drag a note to place it · Shift-drag between two notes to link or unlink · Double-click space for a new note · Type [[Name]] in a note to link it
        </p>
        <p className="absolute right-3 top-2 text-[11px] text-slate-600 pointer-events-none">{graph.nodes.length} notes · {graph.edges.length} links</p>
      </div>
    </div>
  )
}
