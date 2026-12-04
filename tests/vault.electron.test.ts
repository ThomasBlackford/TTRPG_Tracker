import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, renameSync, rmSync, existsSync, readFileSync } from 'fs'
import { tmpdir } from 'os'
import { join, dirname } from 'path'
import { v4 as uuidv4 } from 'uuid'
import { invoke } from './stubs/electron'
import { initDb, getDb, closeDb } from '../src/main/db'
import { registerVaultHandlers, setVault, rescan, closeVault, getVaultIndex } from '../src/main/vault'
import { registerExportHandlers } from '../src/main/vault/exportOld'
import { registerTimelineHandlers } from '../src/main/ipc/timeline'
import { registerMapHandlers } from '../src/main/ipc/maps'
import { registerPartyHandlers } from '../src/main/ipc/party'

const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex')
const dataDir = mkdtempSync(join(tmpdir(), 'lk-vault-db-'))
const vault = mkdtempSync(join(tmpdir(), 'lk-vault-root-'))

function put(rel: string, body: string | Buffer): void {
  const abs = join(vault, ...rel.split('/'))
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, body)
}
function move(from: string, to: string): void {
  mkdirSync(dirname(join(vault, to)), { recursive: true })
  renameSync(join(vault, from), join(vault, to))
}

test.after(() => {
  closeVault()
  try { closeDb() } catch { /* already closed */ }
  rmSync(dataDir, { recursive: true, force: true })
  rmSync(vault, { recursive: true, force: true })
})

type Ev = { path: string; name: string; x: number; isNew: boolean; year: string }
type Age = { id: string; name: string; startPath: string | null }
type TL = { events: Ev[]; ages: Age[]; vault: boolean; error?: string }
const order = (t: TL) => t.events.map((e) => e.name)

test('linking a vault reports its sections and what is missing', async () => {
  put('02 NPCs/Elara.md', 'A ranger.')
  put('05 Factions/Harpers.md', 'Watchers.')
  put('05 Factions/Secret/Zhentarim.md', 'Rivals.')
  put('07 Assets/Maps/World/Faerun.png', PNG)
  put('07 Assets/Maps/Cities/Waterdeep.png', PNG)
  put('10 Events/Founding.md', 'The city is founded.')
  put('10 Events/The War.md', 'War breaks out.')
  initDb(dataDir)
  registerVaultHandlers()
  registerExportHandlers()
  registerTimelineHandlers()
  registerMapHandlers()
  registerPartyHandlers()
  setVault(vault)

  const s = await invoke('vault:status')
  assert.equal(s.ok, true)
  assert.ok(s.missing.includes('sessions'))
  const hits = await invoke('vault:search', 'ranger')
  assert.equal(hits[0]?.path, '02 NPCs/Elara.md')

  const created = await invoke('vault:createMissingFolders')
  assert.ok(created.created.length >= 7)
  assert.ok(existsSync(join(vault, '00 - Sessions')))
  assert.ok(existsSync(join(vault, '07 Assets', 'Maps', 'Battle')), 'map kind folders are made inside Assets')
  assert.equal((await invoke('vault:status')).missing.length, 0)
})

test('the timeline lists every Events note, with one age covering them all', async () => {
  const t: TL = await invoke('timeline:get')
  assert.equal(t.vault, true)
  assert.equal(t.events.length, 2)
  assert.ok(t.events.every((e) => !e.isNew), 'a first-time timeline starts already seen')
  assert.equal(t.ages.length, 1)
  assert.equal(t.ages[0].startPath, null)
})

test('new Events notes join the end of the queue and are marked new', async () => {
  put('10 Events/The Peace.md', 'Peace at last.')
  rescan()
  const t: TL = await invoke('timeline:get')
  assert.equal(t.events.at(-1)?.name, 'The Peace')
  assert.equal(t.events.at(-1)?.isNew, true)
  const seen: TL = await invoke('timeline:seen', '10 Events/The Peace.md')
  assert.equal(seen.events.at(-1)?.isNew, false)
})

test('events can be dragged, reordered from the queue and given a year', async () => {
  let t: TL = await invoke('timeline:move', '10 Events/The War.md', 5000, 40)
  assert.equal(order(t).at(-1), 'The War')
  t = await invoke('timeline:reorder', '10 Events/The War.md', '10 Events/Founding.md')
  assert.equal(order(t)[0], 'The War')
  t = await invoke('timeline:reorder', '10 Events/The War.md', null)
  assert.equal(order(t).at(-1), 'The War')
  t = await invoke('timeline:setYear', '10 Events/Founding.md', '1 DR')
  assert.equal(t.events.find((e) => e.name === 'Founding')?.year, '1 DR')
})

test('ages begin on an event, never twice on the same one, and the last can’t be deleted', async () => {
  let t: TL = await invoke('timeline:addAge', { name: 'Age of Strife', startPath: '10 Events/The War.md' })
  assert.equal(t.ages.length, 2)
  t = await invoke('timeline:addAge', { name: 'Copy', startPath: '10 Events/The War.md' })
  assert.ok(t.error)
  assert.equal(t.ages.length, 2)
  const strife = t.ages.find((a) => a.name === 'Age of Strife')!
  t = await invoke('timeline:updateAge', strife.id, { startPath: '10 Events/The Peace.md', name: 'Age of Peace' })
  assert.equal(t.ages.find((a) => a.id === strife.id)?.name, 'Age of Peace')
  t = await invoke('timeline:deleteAge', strife.id)
  assert.equal(t.ages.length, 1)
  t = await invoke('timeline:deleteAge', t.ages[0].id)
  assert.ok(t.error)
  assert.equal(t.ages.length, 1)
})

test('an age whose first event is deleted moves to the next event', async () => {
  const t0: TL = await invoke('timeline:get')
  const peace = t0.events.find((e) => e.name === 'The Peace')!
  let t: TL = await invoke('timeline:addAge', { name: 'Late Age', startPath: peace.path })
  rmSync(join(vault, '10 Events', 'The Peace.md'))
  rescan()
  t = await invoke('timeline:get')
  const late = t.ages.find((a) => a.name === 'Late Age')!
  const after = t.events.find((e) => e.x >= peace.x)
  assert.equal(late.startPath, after?.path ?? null)
})

test('vault maps open by path, keep their pins, and follow the file when it moves', async () => {
  const world = await invoke('maps:open', '07 Assets/Maps/World/Faerun.png')
  assert.equal(world.kind, 'world')
  assert.equal(world.missing, false)
  const again = await invoke('maps:open', '07 Assets/Maps/World/Faerun.png')
  assert.equal(again.id, world.id, 'opening twice reuses the same map')
  const city = await invoke('maps:open', '07 Assets/Maps/Cities/Waterdeep.png')
  const pin = await invoke('maps:savePin', { map_id: world.id, x: 0.4, y: 0.6, label: 'Elara', note_path: '02 NPCs/Elara.md', child_map_id: city.id, color: '#c9a84c' })
  assert.equal(pin.note_path, '02 NPCs/Elara.md')

  move('07 Assets/Maps/World/Faerun.png', '07 Assets/Maps/World/Old/Faerun.png')
  move('02 NPCs/Elara.md', '02 NPCs/Allies/Elara.md')
  rescan()
  const moved = await invoke('maps:get', world.id)
  assert.equal(moved.vault_path, '07 Assets/Maps/World/Old/Faerun.png')
  assert.equal(moved.missing, false)
  const pins = getDb().prepare('SELECT note_path FROM map_pins WHERE map_id = ?').all(world.id) as { note_path: string }[]
  assert.deepEqual(pins.map((p) => p.note_path), ['02 NPCs/Allies/Elara.md'])

  rmSync(join(vault, '07 Assets', 'Maps', 'Cities', 'Waterdeep.png'))
  rescan()
  assert.equal((await invoke('maps:get', city.id)).missing, true)
})

test('every Factions note is a reputation faction, unless hidden, and scores follow renames', async () => {
  const pc = await invoke('party:saveMember', { name: 'Aldric', resources: [] })
  let reps = await invoke('party:getReputation', pc.id)
  assert.deepEqual(reps.map((r: { faction_name: string }) => r.faction_name), ['Harpers', 'Zhentarim'])
  await invoke('party:setReputation', pc.id, '05 Factions/Harpers.md', 150)
  reps = await invoke('party:getReputation', pc.id)
  assert.equal(reps.find((r: { faction_name: string }) => r.faction_name === 'Harpers').score, 100, 'clamped')

  await invoke('party:setFactionHidden', '05 Factions/Secret/Zhentarim.md', true)
  reps = await invoke('party:getReputation', pc.id)
  assert.deepEqual(reps.map((r: { faction_name: string }) => r.faction_name), ['Harpers'])
  assert.deepEqual(await invoke('party:hiddenFactions'), ['05 Factions/Secret/Zhentarim.md'])

  move('05 Factions/Harpers.md', '05 Factions/Good/Harpers.md')
  rescan()
  reps = await invoke('party:getReputation', pc.id)
  assert.equal(reps.find((r: { faction_id: string }) => r.faction_id === '05 Factions/Good/Harpers.md')?.score, 100)
})

test('old cards, events, pins and reputation export into the vault once', async () => {
  const d = getDb()
  const now = new Date().toISOString()
  const img = join(dataDir, 'legacy-map.png')
  writeFileSync(img, PNG)
  const insCard = d.prepare('INSERT INTO cards (id, type, name, description, tags, fields, created_at, updated_at, dm_notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
  const guild = uuidv4()
  const inn = uuidv4()
  insCard.run(guild, 'faction', 'Thieves Guild', 'Shadowy.', '["crime"]', '{}', now, now, 'Led by the mayor.')
  insCard.run(inn, 'location', 'Yawning Portal', 'An inn.', '[]', '{}', now, now, '')
  const mapId = uuidv4()
  d.prepare('INSERT INTO maps (id, name, image_path, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(mapId, 'Old Town', img, now, now)
  d.prepare('INSERT INTO map_pins (id, map_id, x, y, label, card_id, created_at) VALUES (?, ?, 0.5, 0.5, ?, ?, ?)').run(uuidv4(), mapId, 'Inn', inn, now)
  const pc = (d.prepare("SELECT id FROM party_members WHERE name = 'Aldric'").get() as { id: string }).id
  d.prepare('INSERT INTO reputation (party_member_id, faction_id, score) VALUES (?, ?, ?)').run(pc, guild, -40)
  d.prepare('INSERT INTO timeline_events (id, title, description, day_number, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(uuidv4(), 'The Heist', 'Gold vanished.', 3, now, now)

  assert.deepEqual(await invoke('vault:oldData'), { cards: 2, events: 1, maps: 1 })
  const r = await invoke('vault:exportOld')
  assert.deepEqual(r, { ok: true, notes: 2, events: 1, maps: 1 })

  const ix = getVaultIndex()!
  const guildNote = ix.notes.find((n) => n.name === 'Thieves Guild')!
  assert.equal(guildNote.section, 'factions')
  assert.ok(guildNote.tags.includes('crime'))
  assert.ok(guildNote.hasGmSection, 'DM notes become a GM only section')
  assert.match(readFileSync(join(vault, ...guildNote.path.split('/')), 'utf8'), /Led by the mayor/)
  assert.equal(ix.notes.find((n) => n.name === 'Yawning Portal')?.section, 'locations')

  const pinNote = (d.prepare('SELECT note_path FROM map_pins WHERE map_id = ?').get(mapId) as { note_path: string }).note_path
  assert.equal(pinNote, ix.notes.find((n) => n.name === 'Yawning Portal')!.path)
  const reps = await invoke('party:getReputation', pc)
  assert.equal(reps.find((x: { faction_name: string }) => x.faction_name === 'Thieves Guild')?.score, -40)

  const t: TL = await invoke('timeline:get')
  assert.ok(t.events.some((e) => e.name === 'The Heist' && !e.isNew))
  const oldMap = await invoke('maps:get', mapId)
  assert.ok(oldMap.vault_path?.startsWith('07 Assets/'))
  assert.equal(oldMap.missing, false)
  // Nothing in the vault is touched by LoreKeeper except what it was asked to write.
  assert.ok(existsSync(join(vault, '02 NPCs', 'Allies', 'Elara.md')))
})

test('no age can begin on the very first event, so the first age is never empty', async () => {
  const t: TL = await invoke('timeline:get')
  const r: TL = await invoke('timeline:addAge', { name: 'Too early', startPath: t.events[0].path })
  assert.ok(r.error)
  assert.equal(r.ages.length, t.ages.length)
})
