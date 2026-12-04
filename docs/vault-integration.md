# Obsidian vault integration — decisions

Agreed with the DM on 2026-12-04. LoreKeeper stops being a note-taking app: notes live in an
Obsidian vault that LoreKeeper reads live.

## The vault

- An Obsidian vault is required. The user picks the folder that directly contains the numbered
  folders (LoreKeeper does not step into wrapper folders). One linked folder at a time, switchable
  in Settings.
- LoreKeeper **never edits notes**. The only writes are: map images uploaded on the Map page, the
  setup guide's "Create missing folders" button, and the one-time "Export to Obsidian" button.
- Changes made in Obsidian show up live (file watcher). Obsidian does not need to be running.
- **Open in Obsidian** on every note (`obsidian://` link, vault found by walking up to `.obsidian`).

## Fixed layout, matched by number prefix only

| Folder | Section | Job in LoreKeeper |
|---|---|---|
| `00 - …` | Sessions | newest first |
| `01 - …` | Items | |
| `02 - …` | NPCs | Add to combat (name + picture, optional statblock) |
| `03 - …` | Player Characters | linked to Party roster by name, manual override |
| `04 - …` | Locations | listed first when linking a map pin |
| `05 - …` | Factions | every note (subfolders too) is a reputation faction, per-note hide |
| `06 - …` | Lore | |
| `07 - …` | Assets | images and maps; `Maps/World`, `Maps/Regions`, `Maps/Cities`, `Maps/Battle` |
| `08 - …` | Handouts | |
| `09 - …` | GM Only | |
| `10 - …` | Events | the timeline |

- The section shows the user's own folder name minus the number (`05 - Factions & Organizations`
  → "Factions & Organizations"); behaviour comes from the number.
- Subfolders are free-form and become sub-tabs.
- Notes at the top level, and folders with no/unknown number, go to **Unsorted**.
- Duplicate note names: links resolve like Obsidian; a small warning lists duplicates.
- Tags are filters in the section browser.
- Setup guide on first launch and behind an ⓘ button, with a "Create missing folders" button.

## Reading tools

Backlinks, heading outline, pin notes to the side during play, an **Open questions** view that
gathers every `## Open` section across the vault, and Ctrl+K search. No graph view.

## Sending to the table

- Nothing leaves the DM's screen unless sent on purpose.
- Text: **only a highlighted selection** can be shown on the TV or sent to players — whole notes
  can never be sent. If the selection sits under a "GM only" heading, in a `09` note or a note
  tagged `#gm-only`, LoreKeeper asks first.
- Images: each image has Show on TV / Send to players.
- Players keep what they receive in a **Handouts** list in the Companion app.

## Maps

- The Map page browses `07 - …/Maps/*` and their subfolders. The folder sets the kind: World /
  Region / City maps get pins to notes (pins can open any note, Locations first) and pins can open
  smaller maps; Battle maps get tokens and fog. Any other image in Assets can be opened as a map.
- Upload copies the image into the map folder being browsed (`name (2).png` on collisions), so
  git and other tools track it.
- Pins, fog, tokens are stored in LoreKeeper against the file path.

## Timeline

- Only notes in `10 - …` (Events) are on the timeline. Every event is a single point.
- New Events notes go to the end of the queue and are marked **new** until seen.
- Events are dragged freely; positions are remembered. A hidden **Queue** tab lists events in
  timeline order (reorder there too) with a free-text year label per event; accuracy is the user's
  job.
- **Ages** are made on the timeline itself (no notes): name + colour. Ages cover every event —
  there is no blank age; there is always at least one. Each age begins on an event and runs to the
  event before the next age begins. No age can begin on the very first event (that would leave the
  first age empty). Boundaries are dragged and snap to events. Zoomed out, ages
  are large bands; zoom in to events; clicking an event opens its note beside the timeline.

## Renames and moves

Things LoreKeeper stores against a path (pins, maps, timeline, reputation, party links) follow a
rename when it can tell; otherwise they show as **missing** with a relink option, never deleted.

## Removed

Library (cards, card editor, card graph) and the old Timeline data model. Old cards, timeline
events and uploaded maps are written out once by **Export to Obsidian** into
`LoreKeeper export/` subfolders of the matching sections; the old data stays hidden afterwards.

## Backups

LoreKeeper's backup excludes the vault (it has its own history) and keeps LoreKeeper's data:
pins, fog, timeline positions and ages, reputation, party links, encounters.
