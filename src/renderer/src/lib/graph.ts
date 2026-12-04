import type { Card, CardType } from '../types'

// The web of notes: cards are nodes; a card's linked cards, a location's
// parent, and [[Name]] links written in its text are the lines between them.
// Everything here is plain data and arithmetic, so it can be tested alone.

const WIKI = /\[\[([^\[\]\n|]+)(?:\|[^\[\]\n]*)?\]\]/g

export function parseWikiLinks(text: string): string[] {
  const out: string[] = []
  for (const m of text.matchAll(WIKI)) {
    const name = m[1].trim()
    if (name) out.push(name)
  }
  return out
}

// Splits text into plain runs and links, for rendering.
export function splitWikiText(text: string): ({ text: string } | { link: string; label: string })[] {
  const parts: ({ text: string } | { link: string; label: string })[] = []
  let last = 0
  for (const m of text.matchAll(/\[\[([^\[\]\n|]+)(?:\|([^\[\]\n]*))?\]\]/g)) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index) })
    const link = m[1].trim()
    parts.push({ link, label: (m[2] ?? '').trim() || link })
    last = m.index + m[0].length
  }
  if (last < text.length) parts.push({ text: text.slice(last) })
  return parts
}

const key = (name: string) => name.trim().toLowerCase()

export interface Outgoing {
  ids: string[] // cards this one points at
  missing: string[] // [[names]] with no card yet
}

export function outgoingLinks(card: Card, byId: Map<string, Card>, byName: Map<string, Card>): Outgoing {
  const ids = new Set<string>()
  const missing = new Map<string, string>()
  for (const id of card.linked_cards ?? []) if (byId.has(id)) ids.add(id)
  if (card.parent_id && byId.has(card.parent_id)) ids.add(card.parent_id)
  for (const name of parseWikiLinks(`${card.description ?? ''}\n${card.dm_notes ?? ''}`)) {
    const target = byName.get(key(name))
    if (target) ids.add(target.id)
    else missing.set(key(name), name)
  }
  ids.delete(card.id)
  return { ids: [...ids], missing: [...missing.values()] }
}

export function indexCards(cards: Card[]): { byId: Map<string, Card>; byName: Map<string, Card> } {
  const byId = new Map(cards.map((c) => [c.id, c]))
  const byName = new Map<string, Card>()
  for (const c of cards) if (!byName.has(key(c.name))) byName.set(key(c.name), c)
  return { byId, byName }
}

export type NodeType = CardType | 'missing'

export interface GraphNode {
  id: string
  label: string
  type: NodeType
  degree: number
}

export interface GraphEdge {
  a: string
  b: string
}

export interface Graph {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

export const MISSING_PREFIX = 'missing:'

export interface GraphOptions {
  hiddenTypes?: Set<NodeType>
  showUnlinked?: boolean
  focusId?: string | null // only what is within `depth` links of this node
  depth?: number
}

export function buildGraph(cards: Card[], opts: GraphOptions = {}): Graph {
  const { byId, byName } = indexCards(cards)
  const nodes = new Map<string, GraphNode>()
  const edges = new Map<string, GraphEdge>()
  const hidden = opts.hiddenTypes ?? new Set<NodeType>()

  for (const c of cards) if (!hidden.has(c.type)) nodes.set(c.id, { id: c.id, label: c.name, type: c.type, degree: 0 })

  const connect = (a: string, b: string) => {
    const k = a < b ? `${a}|${b}` : `${b}|${a}`
    if (edges.has(k)) return
    edges.set(k, { a, b })
    nodes.get(a)!.degree++
    nodes.get(b)!.degree++
  }

  for (const c of cards) {
    if (!nodes.has(c.id)) continue
    const out = outgoingLinks(c, byId, byName)
    for (const id of out.ids) if (nodes.has(id)) connect(c.id, id)
    if (hidden.has('missing')) continue
    for (const name of out.missing) {
      const id = MISSING_PREFIX + key(name)
      if (!nodes.has(id)) nodes.set(id, { id, label: name, type: 'missing', degree: 0 })
      connect(c.id, id)
    }
  }

  let keep = new Set(nodes.keys())
  if (opts.focusId && nodes.has(opts.focusId)) {
    const near = new Set([opts.focusId])
    let frontier = [opts.focusId]
    for (let d = 0; d < (opts.depth ?? 1); d++) {
      const next: string[] = []
      for (const e of edges.values()) {
        for (const [from, to] of [[e.a, e.b], [e.b, e.a]]) {
          if (frontier.includes(from) && !near.has(to)) { near.add(to); next.push(to) }
        }
      }
      frontier = next
    }
    keep = near
  } else if (opts.showUnlinked === false) {
    keep = new Set([...nodes.values()].filter((n) => n.degree > 0).map((n) => n.id))
  }

  return {
    nodes: [...nodes.values()].filter((n) => keep.has(n.id)),
    edges: [...edges.values()].filter((e) => keep.has(e.a) && keep.has(e.b))
  }
}

// ── Layout ──────────────────────────────────────────────────────────────────

export interface Body {
  x: number
  y: number
  vx: number
  vy: number
  pinned: boolean // placed by hand: pulls on others but doesn't drift
}

// A deterministic starting spiral, so the same notes settle the same way.
export function seedPosition(index: number): { x: number; y: number } {
  const angle = index * 2.399963229728653 // golden angle
  const radius = 38 * Math.sqrt(index + 0.5)
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius }
}

const REPEL = 5200
const SPRING = 0.045
const LENGTH = 105
const GRAVITY = 0.012
const DAMPING = 0.82
const MAX_SPEED = 28

// One tick of a simple force layout: everything pushes apart, links pull
// together, and a gentle gravity keeps stragglers on screen. `alpha` cools the
// whole thing down. Returns the fastest speed, so callers can stop when still.
export function stepLayout(bodies: Map<string, Body>, edges: GraphEdge[], alpha: number): number {
  const list = [...bodies.values()]
  for (let i = 0; i < list.length; i++) {
    const a = list[i]
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j]
      let dx = a.x - b.x
      let dy = a.y - b.y
      let d2 = dx * dx + dy * dy
      if (d2 > 250000) continue // far apart: no meaningful push
      if (d2 < 0.01) { dx = 0.1 * (i - j || 1); dy = 0.1; d2 = dx * dx + dy * dy }
      const f = (REPEL / Math.max(d2, 100)) * alpha
      const d = Math.sqrt(d2)
      a.vx += (dx / d) * f; a.vy += (dy / d) * f
      b.vx -= (dx / d) * f; b.vy -= (dy / d) * f
    }
  }
  for (const e of edges) {
    const a = bodies.get(e.a)
    const b = bodies.get(e.b)
    if (!a || !b) continue
    const dx = b.x - a.x
    const dy = b.y - a.y
    const d = Math.sqrt(dx * dx + dy * dy) || 1
    const f = (d - LENGTH) * SPRING * alpha
    a.vx += (dx / d) * f; a.vy += (dy / d) * f
    b.vx -= (dx / d) * f; b.vy -= (dy / d) * f
  }
  let fastest = 0
  for (const n of list) {
    if (n.pinned) { n.vx = 0; n.vy = 0; continue }
    n.vx = (n.vx - n.x * GRAVITY * alpha) * DAMPING
    n.vy = (n.vy - n.y * GRAVITY * alpha) * DAMPING
    const speed = Math.hypot(n.vx, n.vy)
    if (speed > MAX_SPEED) { n.vx *= MAX_SPEED / speed; n.vy *= MAX_SPEED / speed }
    n.x += n.vx
    n.y += n.vy
    fastest = Math.max(fastest, Math.min(speed, MAX_SPEED))
  }
  return fastest
}
