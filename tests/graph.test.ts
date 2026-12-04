import test from 'node:test'
import assert from 'node:assert/strict'
import { buildGraph, indexCards, outgoingLinks, parseWikiLinks, seedPosition, splitWikiText, stepLayout } from '../src/renderer/src/lib/graph'
import type { Body } from '../src/renderer/src/lib/graph'
import type { Card, CardType } from '../src/renderer/src/types'

function card(id: string, name: string, extra: Partial<Card> = {}, type: CardType = 'lore'): Card {
  return {
    id, name, type, description: '', image_path: null, tags: [], fields: {}, is_public: 0,
    linked_cards: [], parent_id: null, dm_notes: '', created_at: '', updated_at: '', ...extra
  }
}

test('wiki links are read out of note text, with optional labels', () => {
  assert.deepEqual(parseWikiLinks('Met [[Mira]] near [[The Old Mill|the mill]]. [[ ]] [not] [[broken'), ['Mira', 'The Old Mill'])
  assert.deepEqual(splitWikiText('Ask [[Mira|her]] now'), [{ text: 'Ask ' }, { link: 'Mira', label: 'her' }, { text: ' now' }])
})

test('links come from picked cards, parents and the text, without duplicates or self-links', () => {
  const cards = [
    card('a', 'Mira', { linked_cards: ['b', 'gone'], description: 'Works at [[the mill]], knows [[Mira]] and [[Nobody Yet]].' }),
    card('b', 'The Mill', { parent_id: 'c', dm_notes: 'Owned by [[mira]].' }, 'location'),
    card('c', 'Thornwood', {}, 'location')
  ]
  const { byId, byName } = indexCards(cards)
  assert.deepEqual(outgoingLinks(cards[0], byId, byName), { ids: ['b'], missing: ['Nobody Yet'] })
  const g = buildGraph(cards)
  assert.equal(g.edges.length, 3, 'Mira–Mill once, Mill–Thornwood, Mira–Nobody')
  assert.equal(g.nodes.find((n) => n.id === 'b')!.degree, 2)
  assert.equal(g.nodes.find((n) => n.type === 'missing')!.label, 'Nobody Yet')
})

test('filters: hidden types, linked-only, and the local view around one note', () => {
  const cards = [
    card('a', 'A', { linked_cards: ['b'] }), card('b', 'B', { linked_cards: ['c'] }), card('c', 'C'), card('lone', 'Lone', {}, 'npc')
  ]
  assert.equal(buildGraph(cards).nodes.length, 4)
  assert.equal(buildGraph(cards, { showUnlinked: false }).nodes.length, 3)
  assert.equal(buildGraph(cards, { hiddenTypes: new Set(['npc']) }).nodes.length, 3)
  assert.deepEqual(buildGraph(cards, { focusId: 'a', depth: 1 }).nodes.map((n) => n.id).sort(), ['a', 'b'])
  assert.deepEqual(buildGraph(cards, { focusId: 'a', depth: 2 }).nodes.map((n) => n.id).sort(), ['a', 'b', 'c'])
})

test('the layout settles with linked notes closer than strangers, and hand-placed notes stay put', () => {
  const ids = ['a', 'b', 'c', 'd', 'pinned']
  const bodies = new Map<string, Body>(ids.map((id, i) => [id, { ...seedPosition(i), vx: 0, vy: 0, pinned: id === 'pinned' }]))
  const anchor = { ...bodies.get('pinned')! }
  const edges = [{ a: 'a', b: 'b' }]
  let alpha = 1
  for (let i = 0; i < 600; i++) { stepLayout(bodies, edges, alpha); alpha *= 0.99 }
  for (const b of bodies.values()) assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y))
  const dist = (p: string, q: string) => Math.hypot(bodies.get(p)!.x - bodies.get(q)!.x, bodies.get(p)!.y - bodies.get(q)!.y)
  assert.ok(dist('a', 'b') < dist('c', 'd'), 'the linked pair sits together')
  assert.ok(dist('c', 'd') > 40, 'unlinked notes keep apart')
  assert.equal(bodies.get('pinned')!.x, anchor.x)
  assert.equal(bodies.get('pinned')!.y, anchor.y)
})

test('notes stacked on the same spot push apart instead of producing NaN', () => {
  const bodies = new Map<string, Body>(['a', 'b'].map((id) => [id, { x: 0, y: 0, vx: 0, vy: 0, pinned: false }]))
  for (let i = 0; i < 20; i++) stepLayout(bodies, [], 1)
  const a = bodies.get('a')!, b = bodies.get('b')!
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 5)
})
