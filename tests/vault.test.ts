import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, renameSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join, dirname } from 'path'
import {
  parsePrefix, sectionForNumber, mapKindFor, splitFrontmatter, extractTags, extractLinks,
  extractSummary, extractOpenSections, isGmHeading, resolveLink
} from '../src/main/vault/parse'
import { scanVault, detectMoves, readCached, type ContentCache } from '../src/main/vault/scan'

// A tiny PNG so pictures have real bytes.
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex')

function makeVault(files: Record<string, string | Buffer>): string {
  const root = mkdtempSync(join(tmpdir(), 'lk-vault-'))
  for (const [rel, body] of Object.entries(files)) {
    const abs = join(root, ...rel.split('/'))
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, body)
  }
  return root
}

test('folders are matched to sections by their number prefix only', () => {
  assert.deepEqual(parsePrefix('02 - NPCs'), { num: 2, label: 'NPCs' })
  assert.deepEqual(parsePrefix('05_Factions & Guilds'), { num: 5, label: 'Factions & Guilds' })
  assert.deepEqual(parsePrefix('10. Events'), { num: 10, label: 'Events' })
  assert.equal(parsePrefix('NPCs'), null)
  assert.equal(sectionForNumber(2)?.key, 'npcs')
  assert.equal(sectionForNumber(7)?.key, 'assets')
  assert.equal(sectionForNumber(10)?.key, 'events')
  assert.equal(sectionForNumber(42), null)
})

test('a map’s kind comes from its folder under Maps', () => {
  assert.equal(mapKindFor('Maps/World/Faerun.png'), 'world')
  assert.equal(mapKindFor('Maps/Regions/North/Sword Coast.jpg'), 'region')
  assert.equal(mapKindFor('Maps/Cities/Waterdeep.png'), 'city')
  assert.equal(mapKindFor('Maps/Battle/Tavern.webp'), 'battle')
  assert.equal(mapKindFor('Portraits/Elminster.png'), 'other')
})

test('tags come from frontmatter and the text, but not from code', () => {
  const { data, body } = splitFrontmatter('---\ntags: [villain, "noble"]\n---\nA #schemer with `#notatag` and #quest/main.\n```\n#alsonot\n```\n')
  assert.deepEqual(extractTags(body, data).sort(), ['noble', 'quest/main', 'schemer', 'villain'])
})

test('links, summaries, GM headings and open questions are read from the text', () => {
  const body = '# Title\n\nThe [[Black Network|network]] meets at [[Waterdeep#Docks]]. ![[portrait.png]]\n\n## GM Only\nSecret.\n\n## Open questions\n- Who funds them?\n'
  const links = extractLinks(body)
  assert.deepEqual(links.filter((l) => !l.embed).map((l) => l.target), ['Black Network', 'Waterdeep'])
  assert.deepEqual(links.filter((l) => l.embed).map((l) => l.target), ['portrait.png'])
  assert.match(extractSummary(body), /^The network meets at Waterdeep/)
  assert.ok(isGmHeading('GM Only'))
  assert.ok(isGmHeading('DM-only notes'))
  assert.ok(!isGmHeading('Gemstones'))
  const open = extractOpenSections(body)
  assert.equal(open.length, 1)
  assert.match(open[0].items.join(' '), /Who funds them/)
})

test('links resolve the way Obsidian does: same folder first, then the shortest path', () => {
  const files = ['02 NPCs/Elara.md', '02 NPCs/Old/Elara.md', '04 Locations/Town/Elara.md', '04 Locations/Town/Inn.md']
  assert.equal(resolveLink('Elara', '04 Locations/Town/Inn.md', files, true), '04 Locations/Town/Elara.md')
  assert.equal(resolveLink('Elara', '06 Lore/x.md', files, true), '02 NPCs/Elara.md')
  assert.equal(resolveLink('Old/Elara', '06 Lore/x.md', files, true), '02 NPCs/Old/Elara.md')
  assert.equal(resolveLink('Nobody', '06 Lore/x.md', files, true), null)
})

test('a scan builds sections, sub-tabs, Unsorted, pictures and problems', () => {
  const root = makeVault({
    '00 Sessions/Session 1.md': 'We met [[Elara]].',
    '02 - People/Elara.md': '---\ntags: [ally]\n---\nA ranger. ![[elara.png]]\n\n## GM only\nShe is a spy.',
    '02 - People/Villains/Vex.md': 'Bad.',
    '02 Other/Twin.md': 'Duplicate number folder.',
    '04 Locations/Waterdeep.md': 'City.',
    '05 Factions/Harpers.md': 'Good guys.',
    '07 Assets/elara.png': PNG,
    '07 Assets/Maps/World/Faerun.png': PNG,
    '07 Assets/Waterdeep/skyline.png': PNG,
    '09 GM Only/Plot.md': 'Twist.',
    '10 Events/Founding.md': 'Long ago. #gm-only',
    'Inbox.md': 'Loose note.',
    'Random/Thing.md': 'Stray folder.',
    'Random/Old/Elara.md': 'Same name as an NPC.',
    '.obsidian/workspace.json': '{}'
  })
  try {
    const ix = scanVault(root)
    const sec = (k: string) => ix.sections.find((s) => s.key === k)!
    assert.equal(sec('npcs').label, 'People')
    assert.deepEqual(sec('npcs').subfolders, ['Villains'])
    assert.equal(sec('items').folder, null) // missing folder is still listed
    assert.equal(ix.assetsFolder, '07 Assets')

    const note = (p: string) => ix.notes.find((n) => n.path === p)!
    const elara = note('02 - People/Elara.md')
    assert.equal(elara.section, 'npcs')
    assert.deepEqual(elara.tags, ['ally'])
    assert.equal(elara.image, '07 Assets/elara.png')
    assert.ok(elara.hasGmSection)
    assert.ok(!elara.gmOnly)
    assert.equal(note('02 - People/Villains/Vex.md').folder, 'Villains')
    assert.equal(note('04 Locations/Waterdeep.md').image, '07 Assets/Waterdeep/skyline.png') // folder named after the note
    assert.ok(note('09 GM Only/Plot.md').gmOnly)
    assert.ok(note('10 Events/Founding.md').gmOnly)
    for (const p of ['Inbox.md', 'Random/Thing.md', '02 Other/Twin.md']) assert.equal(note(p).section, 'unsorted', p)
    // The session's link goes to the NPC (shortest path), not the deeper stray.
    assert.deepEqual(note('00 Sessions/Session 1.md').links, ['02 - People/Elara.md'])

    assert.equal(ix.images.find((i) => i.name === 'Faerun.png')?.mapKind, 'world')
    assert.ok(ix.problems.some((p) => p.kind === 'duplicate-number'))
    assert.ok(ix.problems.some((p) => p.kind === 'duplicate-name' && p.message.includes('Elara')))
    assert.ok(!ix.notes.some((n) => n.path.startsWith('.obsidian')))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('renamed and moved notes are recognised by their content', () => {
  const root = makeVault({ '02 NPCs/Elara.md': 'A ranger of the north.', '02 NPCs/Bram.md': 'A smith.' })
  try {
    const cache: ContentCache = new Map()
    const snap = () => {
      const ix = scanVault(root, cache)
      return {
        notes: ix.notes.map((n) => ({ path: n.path, hash: readCached(root, n.path, n.mtime, n.size, cache).hash })),
        images: ix.images.map((i) => ({ path: i.path, size: i.size, mtime: i.mtime }))
      }
    }
    const before = snap()
    mkdirSync(join(root, '02 NPCs', 'Allies'))
    renameSync(join(root, '02 NPCs', 'Elara.md'), join(root, '02 NPCs', 'Allies', 'Elara Moonwhisper.md'))
    const after = snap()
    assert.deepEqual(detectMoves(before, after), [{ from: '02 NPCs/Elara.md', to: '02 NPCs/Allies/Elara Moonwhisper.md' }])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
