import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { invoke } from './stubs/electron'
import { initDb, getDb, closeDb } from '../src/main/db'
import { registerEncounterHandlers } from '../src/main/ipc/encounter'
import { registerPartyHandlers, rememberSheetStats } from '../src/main/ipc/party'
import { registerCardHandlers } from '../src/main/ipc/cards'
import { registerTokenHandlers } from '../src/main/ipc/tokens'

const dir = mkdtempSync(join(tmpdir(), 'lk-dm-roster-'))
test.after(() => {
  try { closeDb() } catch { /* already closed */ }
  rmSync(dir, { recursive: true, force: true })
})

type C = { id: string; name: string; type: string; hp_current: number | null; hp_max: number | null; ac: number | null; initiative: number | null; init_mod: number; hidden: boolean }
type S = { combatants: C[]; currentIndex: number; started: boolean; round: number; undo: { canUndo: boolean; undoLabel: string } }
const find = (s: S, name: string): C => s.combatants.find((c) => c.name === name)!
const current = (s: S): string => s.combatants[s.currentIndex].name
const member = (name: string) => getDb().prepare('SELECT * FROM party_members WHERE name=?').get(name) as Record<string, number | null>

test('characters added by hand are stored, with current HP starting at max', async () => {
  initDb(dir)
  registerEncounterHandlers()
  registerPartyHandlers()
  registerCardHandlers()
  registerTokenHandlers()
  const a = await invoke('party:saveMember', { name: 'Aldric', hp_max: 44, ac: 18, init_mod: 1, level: 5, resources: [] })
  assert.equal(a.hp_current, 44)
  assert.equal(a.active, true)
  await invoke('party:saveMember', { name: 'Brin', hp_max: 30, hp_current: 12, ac: 14, init_mod: 3, resources: [] })
  await invoke('party:saveMember', { name: 'Absent', hp_max: 20, active: false, resources: [] })

  // Saving without the stat fields must not wipe them.
  const again = await invoke('party:saveMember', { id: a.id, name: 'Aldric', player_name: 'Sam', resources: [] })
  assert.equal(again.hp_max, 44)
  assert.equal(again.sort_order, a.sort_order)
})

test('a synced sheet refreshes the stored stats, but blanks never overwrite them', () => {
  const id = member('Aldric').id as unknown as string
  rememberSheetStats(id, { hp_current: 40, hp_max: 46, ac: null, level: 6, char_class: '' })
  const m = member('Aldric')
  assert.deepEqual([m.hp_current, m.hp_max, m.ac, m.level], [40, 46, 18, 6])
})

test('a fight brings in the party with nobody connected, benched characters left out', async () => {
  const s: S = await invoke('encounter:start')
  assert.deepEqual(s.combatants.map((c) => c.name).sort(), ['Aldric', 'Brin'])
  assert.equal(s.started, false)
  const brin = find(s, 'Brin')
  assert.deepEqual([brin.hp_current, brin.hp_max, brin.ac, brin.init_mod, brin.initiative], [12, 30, 14, 3, null])
})

test('offline damage carries over to the stored character, and undo restores it', async () => {
  let s: S = await invoke('encounter:getState')
  await invoke('encounter:applyHp', find(s, 'Brin').id, -5, 'normal')
  assert.equal(member('Brin').hp_current, 7)
  await invoke('encounter:undo')
  assert.equal(member('Brin').hp_current, 12)
  s = await invoke('encounter:updateCombatant', find(s, 'Brin').id, { hp_current: 25, ac: 16 })
  assert.deepEqual([member('Brin').hp_current, member('Brin').ac], [25, 16])
})

test('initiative can be typed in for anyone, and combat begins from the top', async () => {
  let s: S = await invoke('encounter:addMonster', { name: 'Ogre', hp_max: 59, initiative: 9 })
  s = await invoke('encounter:setInitiatives', [
    { id: find(s, 'Aldric').id, initiative: 15 },
    { id: find(s, 'Brin').id, initiative: 12 }
  ])
  assert.deepEqual(s.combatants.map((c) => c.name), ['Aldric', 'Brin', 'Ogre'])
  assert.equal(member('Aldric').initiative, 15)
  s = await invoke('encounter:begin')
  assert.equal(s.started, true)
  assert.equal(current(s), 'Aldric')
})

test('the turn stays with the same creature when the order changes around it', async () => {
  let s: S = await invoke('encounter:nextTurn')
  assert.equal(current(s), 'Brin')
  s = await invoke('encounter:addMonster', { name: 'Assassin', hp_max: 40, initiative: 25 })
  assert.equal(current(s), 'Brin', 'a faster latecomer does not steal the turn')
  s = await invoke('encounter:updateCombatant', find(s, 'Ogre').id, { initiative: 20 })
  assert.equal(current(s), 'Brin')
  s = await invoke('encounter:removeCombatant', find(s, 'Assassin').id)
  assert.equal(current(s), 'Brin')
  s = await invoke('encounter:removeCombatant', find(s, 'Brin').id)
  assert.equal(current(s), s.combatants[s.currentIndex].name)
  assert.ok(s.currentIndex < s.combatants.length)
  s = await invoke('encounter:undo')
  assert.equal(current(s), 'Brin')
})

test('dragging reorders, taking the neighbour\'s number only when needed', async () => {
  // Order: Ogre 20, Aldric 15, Brin 12
  let s: S = await invoke('encounter:move', find(await invoke('encounter:getState'), 'Brin').id, find(await invoke('encounter:getState'), 'Aldric').id, 'before')
  assert.deepEqual(s.combatants.map((c) => c.name), ['Ogre', 'Brin', 'Aldric'])
  assert.equal(find(s, 'Brin').initiative, 15, 'now tied with the one it was dropped on')
  assert.equal(current(s), 'Brin')
  s = await invoke('encounter:move', find(s, 'Aldric').id, find(s, 'Brin').id, 'before')
  assert.deepEqual(s.combatants.map((c) => c.name), ['Ogre', 'Aldric', 'Brin'])
  assert.equal(find(s, 'Aldric').initiative, 15, 'already fits: number unchanged')
})

test('area damage hits several at once, halves for saves, and undoes in one step', async () => {
  let s: S = await invoke('encounter:addMonster', { name: 'Goblin', hp_max: 30, count: 2, initiative: 3 })
  const before = ['Goblin 1', 'Goblin 2', 'Ogre'].map((n) => find(s, n).hp_current)
  s = await invoke('encounter:applyArea', 21, [
    { id: find(s, 'Goblin 1').id, mode: 'normal' },
    { id: find(s, 'Goblin 2').id, mode: 'half' },
    { id: find(s, 'Ogre').id, mode: 'none' }
  ])
  assert.deepEqual(['Goblin 1', 'Goblin 2', 'Ogre'].map((n) => find(s, n).hp_current), [9, 20, 59])
  assert.match(s.undo.undoLabel, /Area damage \(2\)/)
  s = await invoke('encounter:undo')
  assert.deepEqual(['Goblin 1', 'Goblin 2', 'Ogre'].map((n) => find(s, n).hp_current), before)
})

test('hidden creatures hide their tokens too; defeated ones can be cleared', async () => {
  getDb().prepare("INSERT INTO maps (id, name, created_at, updated_at) VALUES ('m', 'Cave', 'now', 'now')").run()
  let s: S = await invoke('encounter:addMonster', { name: 'Lurker', hp_max: 10, hidden: true })
  const lurker = find(s, 'Lurker')
  assert.equal(lurker.hidden, true)
  let tokens = await invoke('tokens:placeCombatants', 'm')
  assert.equal(tokens.find((t: { combatant_id: string }) => t.combatant_id === lurker.id).hidden, true)
  await invoke('encounter:updateCombatant', lurker.id, { hidden: false })
  tokens = await invoke('tokens:list', 'm')
  assert.equal(tokens.find((t: { combatant_id: string }) => t.combatant_id === lurker.id).hidden, false)

  await invoke('encounter:applyHp', lurker.id, -50, 'normal')
  s = await invoke('encounter:removeDefeated')
  assert.equal(s.combatants.some((c) => c.name === 'Lurker'), false)
  assert.ok(s.combatants.some((c) => c.name === 'Aldric'))
})

test('graph links and positions are saved, and renaming a note carries its [[links]]', async () => {
  const mira = await invoke('cards:save', { type: 'npc', name: 'Mira', description: '' })
  const mill = await invoke('cards:save', { type: 'location', name: 'Mill', description: 'Run by [[mira]] — see [[Mira|the miller]] and [[Miranda]].', dm_notes: '[[ Mira ]] lies.' })
  await invoke('cards:save', { ...mira, name: 'Mira Vale' })
  const updated = await invoke('cards:get', mill.id)
  assert.equal(updated.description, 'Run by [[Mira Vale]] — see [[Mira Vale|the miller]] and [[Miranda]].')
  assert.equal(updated.dm_notes, '[[Mira Vale]] lies.')

  await invoke('graph:link', mira.id, mill.id)
  assert.deepEqual((await invoke('cards:get', mira.id)).linked_cards, [mill.id])
  await invoke('graph:unlink', mill.id, mira.id)
  assert.deepEqual((await invoke('cards:get', mira.id)).linked_cards, [])

  await invoke('graph:savePositions', [{ card_id: mira.id, x: 10, y: -4 }, { card_id: 'no-such-card', x: 1, y: 1 }])
  assert.deepEqual(await invoke('graph:positions'), [{ card_id: mira.id, x: 10, y: -4 }])
  await invoke('cards:delete', mira.id)
  assert.deepEqual(await invoke('graph:positions'), [], 'positions go with their card')
})
