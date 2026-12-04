# LoreKeeper

> A desktop toolkit for running a tabletop game live — for the Dungeon Master, and for every player at the table.

LoreKeeper is two apps that talk to each other over your home WiFi:

- **LoreKeeper** (this repo's root) — the DM's app: party, encounters, maps, handouts, and a library of campaign entities.
- **LoreKeeper Companion** (`player-client/`, also published as its own repo) — each player's character sheet, with dice, spellcasting and a live link to the DM.

Both are local-first: no accounts, no cloud, and everything lives in a SQLite file on your own PC.

---

## For the DM

### Table control
Start **Player Sync** on the Party page and players connect with the address and a four-character **join code** (on by default, so nobody else on the WiFi can join). From then on you can:

- watch each player's HP, AC, conditions, spell slots, concentration and death saves live — dropped players stay on the roster, greyed out
- **push to a player's sheet**: damage, healing, conditions, XP, coins, items, inspiration, rests
- **request rolls** ("Dexterity save, DC 14") — every player gets a prompt with their own modifier already worked out, and results come back to a roll log marked pass/fail
- **send handouts** (text and an image) straight to their screens
- rest easy about privacy: the players' own party chat never passes through the DM's app

### Encounters
- **Your own roster** — add characters by hand with max HP, AC and initiative modifier (connected players are saved automatically). They fight whether or not anyone is connected; bench whoever is away
- **Setup, then combat** — type in everyone's initiative in one pass, roll it, or let players send theirs, then begin. Any number can be clicked and changed at any time, drag the rank to break ties, and the current turn stays with the same creature when the order changes
- **Area damage** — one amount across several creatures, full / half / double, with saves rolled for monsters or requested from players, undone in one step
- Click HP, max HP, AC or a monster's name to edit it; hide a creature from the table display for an ambush; clear defeated monsters
- **Encounter builder** — plan a fight before the session: add monsters, see the difficulty against your party's real levels with the XP thresholds drawn out, save it, and launch it later in one click (party in, monsters in, initiative rolled, players asked to roll theirs)
- **Boss fights** — legendary actions (pips that refresh at the start of its turn), legendary resistances, recharge abilities that roll their own d6 at the start of the creature's turn, and a lair-actions turn on initiative 20. A few SRD dragons and other bosses are in the bestiary with these already set
- **Undo / redo** (`Ctrl+Z` / `Ctrl+Y`) for damage, turns, removals and edits — it also takes back damage you sent to a player's sheet
- **Concentration** — damage to a concentrating creature raises a Constitution-save card with the DC; roll it for a monster right there, and a player's own roll shows up when they make it. Dropping to 0 ends concentration with no save
- **Player initiative** — connected players are asked to roll their own initiative when a fight starts (or on demand), and it lands on the tracker
- **Companions** — a player's familiar or summon gets its own place in the order (needs the matching Companion update to send them)
- A player's spell slots, Hit Dice and class resources on their row, so you can see who's running dry
- Built-in bestiary of common SRD creatures plus your own saved monsters; add several at once (numbered "Goblin 1…4") and roll initiative per creature or once per pack
- Damage and healing, with ½ / ×2 toggles for resistance, vulnerability and crits — applied directly on a connected player's own sheet
- Timed effects that count down at the end of the affected creature's turn ("Hold Person — 3 rounds"), conditions, and concentration (taking damage prompts the save and its DC)
- Live difficulty rating from the DMG XP budget, and one-click XP awards split between connected players
- Players are pinged when it's their turn and when they're up next

### Maps
- Maps come from your vault's `Assets/Maps` folders: **World, Regions and Cities** maps get pins that open notes (Locations first) or smaller maps; **Battle** maps get tokens and fog. Upload a picture and it is copied into the vault folder you're browsing
- Fog of war, ruler, grid, spotlight and a large library of animated effects for the player-facing display
- **Creature tokens** that follow the initiative order (the current turn glows), drag to move, hide to stage an ambush, one click to place the whole encounter
- **Stylized effects** for the player display — eleven bursts (fireball, frost, poison, heal, lightning, impact, rage, counterspell, radiant, necrotic, critical hit), four rays, eight lingering zones and rain/storm weather. Hand-drawn look: flat-shaded, inked shapes with snappy timing, hit-frames and screen shake. They scale with map zoom and are drawn procedurally on canvas (no image or video assets)

### Loot, homebrew and the log
- **Loot** page: roll individual or hoard treasure by challenge rating (coins, gems, art objects and magic items, in the spirit of the DMG tables), mix in your own homebrew items, then split the coins and hand items straight to players' sheets
- **Homebrew** page: an editor for your own monsters (full stat block, legendary actions, recharges, lair) and magic items, with **import / export** as a JSON file to trade with other DMs
- **Session log**: hits (and who dealt them), defeats, conditions, rolls, turns, boss actions, rewards and who joined or left are recorded automatically, grouped by fight. Copy a fight, or a summary of it, as text to paste into your session notes

### Notes (your Obsidian vault)
LoreKeeper reads your campaign notes live from an **Obsidian vault** — you write in Obsidian, LoreKeeper never edits a note. Point it at the folder holding the numbered folders (`00 Sessions`, `01 Items`, `02 NPCs`, `03 Player Characters`, `04 Locations`, `05 Factions`, `06 Lore`, `07 Assets`, `08 Handouts`, `09 GM Only`, `10 Events`); the setup guide (ⓘ on the Notes page) shows what's found and can create what's missing. See [docs/vault-integration.md](docs/vault-integration.md).
- Each folder is a section, its subfolders are tabs, tags are filters; notes render with `[[links]]`, embeds, callouts and tables, plus backlinks, an outline and **Open in Obsidian**
- `Ctrl+K` searches every note from any page; pinned notes sit beside you during play; an **Open questions** view gathers every `## Open…` list for session prep
- **Only what you highlight** can go to the TV or the players' phones — never a whole note — and anything under a "GM only" heading, in `09 GM Only` or tagged `#gm-only` asks first. Pictures each get their own TV / players buttons
- NPC notes have **Add to combat** (name and picture, optionally a statblock); Player Characters notes link to the party roster; every Factions note is a reputation track
- **Timeline**: every `10 Events` note is a point you can drag anywhere, with a year label and a Queue tab to reorder; group them into named, coloured **ages** that show as bands when zoomed out
- Renames and moves in the vault are followed automatically. **Export to Obsidian** turns data from older versions (cards, timeline, uploaded maps) into notes, once

### Backup & restore
**Settings → Back up now** writes everything LoreKeeper keeps itself — party, fights, pins, fog, timeline layout and uploaded images — to one `.lkbackup` file (your vault isn't included; keep it in git or a synced folder), and **Restore** brings it back on any PC. A daily snapshot is also taken automatically (the last ten are kept).

---

## For players

- Full character sheet: abilities, skills with proficiency/expertise, saves, spell slots, spell attack/DC, actions, inventory with encumbrance, languages, background, portrait
- **Play** tab: everything you need mid-fight on one screen; click anything for its full description
- **Dice**: tap-to-roll attacks and damage (natural 20 auto-doubles the dice), advantage/disadvantage, a free dice tray with history
- **Cast** button on every spell: spends the right slot (including upcasting), handles concentration, and offers the attack/damage roll
- Concentration checks come up by themselves when you take damage
- Initiative goes straight to the DM's tracker: roll it in the app, or type the total from your own dice (any roll the DM asks for can be typed in too)
- Built-in library of SRD spells, weapons, armor and gear to add from instead of typing
- XP tracking with a level-up button; platinum, gold, electrum, silver and copper
- **Handouts** the DM sends are kept in a list to reread any time
- Back up or move your character to another PC from Settings

---

## Tech stack

| Layer | Technology |
|---|---|
| Shell | [Electron](https://www.electronjs.org/) |
| Bundler | [electron-vite](https://electron-vite.org/) |
| UI | [React](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/) |
| Styling | [Tailwind CSS](https://tailwindcss.com/) |
| Database | [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) (embedded SQLite) |
| Sync | [ws](https://github.com/websockets/ws) over the LAN |
| Updates | [electron-updater](https://www.electron.build/auto-update) via GitHub releases |

---

## Getting started

Requires [Node.js](https://nodejs.org/) 18+.

```bash
git clone https://github.com/ThomasBlackford/TTRPG_Tracker.git
cd TTRPG_Tracker
npm install
npm run dev          # the DM app
cd player-client && npm install && npm run dev   # the player app
```

`npm install` rebuilds the native `better-sqlite3` binary for Electron automatically.

```bash
npm run typecheck    # both TypeScript projects
npm test             # unit + integration tests (see below)
npm run dist         # build the Windows installer into dist/
npm run fx:preview   # contact-sheet viewer for the visual effects (see tools/fx-preview)
```

### Tests

`npm test` runs, with Node's built-in test runner:

- dice parsing/rolling, XP tables, and the encounter difficulty maths
- the backup container (round-trip, truncation, hostile file names)
- the **real DM server against the real player sync client** — join codes, DM commands, roll results, reconnects, junk frames, a busy port
- every visual effect, scrubbed through its whole lifetime on a validating fake canvas (no NaN coordinates, negative radii, unbalanced save/restore or leaked blend modes)
- reading a vault (sections by number, tags, links resolved like Obsidian, duplicates, note pictures, rename detection) and, against the real IPC handlers, the timeline and its ages, vault maps and pins following moved files, faction reputation and the one-time export
- the offline roster, initiative, turn order, area damage and hidden creatures
- the treasure generator and the homebrew file format (valid tables, fair coin splits, round-trips)
- boss-fight tracking, undo/redo, concentration, saved encounters, the session log and player-rolled initiative, against the real IPC handlers
- the real IPC handlers and SQLite migrations, run inside Electron's own Node runtime (the native database module is built for Electron)

---

## Layout

```
src/                      DM app
├── main/                 Electron main process
│   ├── db/               schema + migrations
│   ├── ipc/              handlers: party, encounter, maps, timeline, tokens, sync, backup…
│   ├── vault/            reads the Obsidian vault: scan, parse, watch, export of old data
│   └── server/           the LAN sync server (join code, commands, roster)
├── preload/              typed contextBridge API
└── renderer/             React UI
player-client/            player app (same structure; mirrored to its own repo)
tests/                    unit + integration tests, and stubs for Electron
```

The renderer never touches Node: everything goes through the typed IPC surface in `src/preload/index.ts`, declared in `src/renderer/src/types/electron.d.ts`.

---

## License

MIT — see [LICENSE](LICENSE) for details.
