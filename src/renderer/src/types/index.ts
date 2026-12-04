// ── The linked Obsidian vault (see src/main/vault) ──────────────────────────
export type { VaultIndex, VaultNote, VaultImage, VaultSection, VaultProblem, NoteSection } from '../../../main/vault/types'
export type { SectionKey, MapKind, Heading } from '../../../main/vault/parse'
import type { VaultNote, VaultSection, VaultProblem, NoteSection } from '../../../main/vault/types'
import type { SectionKey, MapKind, Heading } from '../../../main/vault/parse'

export interface VaultStatus {
  root: string | null
  ok: boolean
  error: string
  version: number
  sections: VaultSection[]
  problems: VaultProblem[]
  missing: SectionKey[]
  obsidianVault: string | null
}

export interface NoteContent {
  path: string
  meta: VaultNote | null
  frontmatter: Record<string, string | string[]>
  body: string
  headings: Heading[]
  backlinks: { path: string; name: string; section: NoteSection }[]
}

export interface NoteSearchHit {
  path: string
  name: string
  section: NoteSection
  snippet: string
  score: number
}

export interface OpenQuestionNote {
  path: string
  name: string
  section: NoteSection
  groups: { heading: string; items: string[] }[]
}

export interface TimelineEventPoint {
  path: string
  name: string
  summary: string
  tags: string[]
  image: string | null
  x: number
  y: number
  year: string
  isNew: boolean
}

export interface TimelineAge {
  id: string
  name: string
  color: string
  startPath: string | null
}

export interface TimelineData {
  events: TimelineEventPoint[]
  ages: TimelineAge[]
  vault: boolean
  error?: string
}

export interface HandoutPayload {
  imagePath?: string
  title?: string
  text?: string
}

export interface Resource {
  id: string
  name: string
  current: number
  max: number
  color: string
}

export interface PartyMember {
  id: string
  name: string
  player_name: string
  avatar_path: string | null
  initiative: number | null
  sort_order: number
  resources: Resource[]
  client_id: string | null // set once a synced player claims this roster entry
  dm_notes: string // private — never synced to the player's own app
  // Stored by the DM (and refreshed from a connected player's sheet), so the
  // character can fight with nobody connected.
  hp_current: number | null
  hp_max: number | null
  ac: number | null
  init_mod: number
  level: number | null
  char_class: string
  passive_perception: number | null
  active: boolean // false = benched, not brought into new fights
  note_path: string | null // hand-picked note in the vault (otherwise matched by name)
}

export interface Reputation {
  party_member_id: string
  faction_id: string // the faction note's path in the vault
  faction_name: string
  score: number
}

export interface MapData {
  id: string
  name: string
  image_path: string | null
  description: string
  scale_pixels_per_unit: number   // natural image pixels per grid unit (default 50)
  scale_feet_per_unit: number     // real-world feet per grid unit (default 5)
  grid_offset_x: number           // grid x offset in natural image pixels
  grid_offset_y: number           // grid y offset in natural image pixels
  created_at: string
  updated_at: string
  vault_path: string | null // the picture in the vault; null for maps uploaded before vaults
  kind: MapKind
  missing: boolean // the picture is gone from the vault
}

export interface MapPin {
  id: string
  map_id: string
  x: number
  y: number
  label: string
  card_id: string | null
  note_path: string | null
  child_map_id: string | null
  color: string
  created_at: string
}

export interface FogState {
  gridCols: number  // default 64
  gridRows: number  // default 64
  cells: number[]   // flat array, 0=fogged, 1=revealed; length = gridCols*gridRows
}

export interface RulerState {
  start: { x: number; y: number } | null   // normalized 0-1 image coords
  end:   { x: number; y: number } | null
  frozen: boolean
  shareToPlayers: boolean
}

export interface SpotlightState {
  x: number   // normalized 0-1
  y: number
}

export type MapTool = 'pin' | 'fog' | 'ruler' | 'spotlight' | 'vfx' | 'tokens' | null

// Point effects need a target (x, y); screen effects (lightning, impact)
// play across the whole presentation window and ignore x/y.
export type VfxType =
  | 'lightning' | 'fireball' | 'frost' | 'poison' | 'heal' | 'impact'
  | 'rage' | 'counterspell' | 'radiant' | 'necrotic' | 'crit'
export const VFX_POINT_TYPES: VfxType[] = [
  'fireball', 'frost', 'poison', 'heal', 'rage', 'counterspell', 'radiant', 'necrotic', 'crit'
]

export interface VfxEvent {
  id: string
  type: VfxType
  x?: number   // normalized 0-1, point effects only
  y?: number
}

// Looping ambient layers — toggled on/off rather than fired once.
export interface AmbientVfxState {
  rain: boolean
  stormLightning: boolean
}

export const DEFAULT_AMBIENT_VFX: AmbientVfxState = { rain: false, stormLightning: false }

// Rays: two-click targeting (origin, then destination), a beam drawn
// between them that persists briefly like a point burst — session-only,
// never saved, same as VfxEvent above.
export type RayType = 'poison_ray' | 'ice_ray' | 'fire_ray' | 'lightning_ray'
export const RAY_TYPES: RayType[] = ['poison_ray', 'ice_ray', 'fire_ray', 'lightning_ray']

export interface RayEvent {
  id: string
  type: RayType
  from: { x: number; y: number } // normalized 0-1
  to: { x: number; y: number }
}

// Zones: two-click placement (center, then a point on the edge sets the
// radius) — unlike bursts and rays, these linger until the DM dismisses
// them from the Active Effects list. Deliberately NOT persisted to the
// database: they're runtime state for the current session, cleared on
// map switch or app restart, same as the ruler/spotlight/fog-brush-preview
// state already is.
//
export type ZoneType = 'smoke' | 'hold_person' | 'fear' | 'charm' | 'sleep' | 'silence' | 'web' | 'darkness'
export const ZONE_TYPES: ZoneType[] = ['smoke', 'hold_person', 'fear', 'charm', 'sleep', 'silence', 'web', 'darkness']

export interface ZoneMarker {
  id: string
  type: ZoneType
  center: { x: number; y: number } // normalized 0-1
  edge: { x: number; y: number }   // normalized 0-1 — defines the radius
}

// The in-progress VFX placement — bursts fire on one click; rays/zones are
// two-click, so the first point (origin/center) lives here between clicks.
export type VfxPending =
  | { kind: 'burst'; type: VfxType }
  | { kind: 'ray'; type: RayType; from: { x: number; y: number } | null }
  | { kind: 'zone'; type: ZoneType; center: { x: number; y: number } | null }
  | null

export type Page = 'notes' | 'party' | 'maps' | 'encounter' | 'timeline' | 'loot' | 'homebrew' | 'log'

export type Condition =
  'Blinded' | 'Charmed' | 'Deafened' | 'Exhausted' | 'Frightened' |
  'Grappled' | 'Incapacitated' | 'Invisible' | 'Paralyzed' | 'Petrified' |
  'Poisoned' | 'Prone' | 'Restrained' | 'Stunned' | 'Unconscious'

export interface Combatant {
  id: string
  name: string
  type: 'party' | 'monster'
  party_member_id: string | null
  hp_current: number | null
  hp_max: number | null
  ac: number | null
  initiative: number | null
  conditions: Condition[]
  sort_order: number
  init_mod: number
  xp: number
  effects: CombatEffect[]
  concentrating: boolean
  concentration_spell: string
  clientId: string | null // the linked player's sync identity (or a companion's owner), for party combatants
  // Boss-fight tracking
  legendary_max: number
  legendary_current: number
  legres_max: number
  legres_current: number
  recharges: RechargeAbility[]
  is_lair: boolean // a "lair actions" turn on initiative 20, not a creature
  companion_id: string | null // set for a player's familiar / companion / summon
  owner_client_id: string | null
  statblock: Statblock | null
  hidden: boolean // not shown on the table display until revealed
}

// An ability that comes back on a die roll ("Fire Breath (Recharge 5-6)").
export interface RechargeAbility {
  id: string
  name: string
  min: number
  ready: boolean
}

// The reference text for a monster, shown on its row during a fight.
export interface Statblock {
  size?: string
  type?: string
  speed?: string
  str?: number; dex?: number; con?: number; int?: number; wis?: number; cha?: number
  saves?: string
  skills?: string
  senses?: string
  languages?: string
  resistances?: string
  traits?: string
  actions?: string
  reactions?: string
  legendary?: string
  lair?: string
  notes?: string
}

// A timed effect on a creature ("Hold Person — 10 rounds"); counts down at the
// end of that creature's own turn.
export interface CombatEffect {
  id: string
  label: string
  rounds: number | null // null = until removed by hand
}

export interface ConcentrationCheck {
  combatantId: string
  name: string
  spell: string
  dc: number
  clientId: string | null // set when the creature is a connected player (their own app prompts them)
}

export interface EncounterState {
  isActive: boolean
  round: number
  currentIndex: number
  combatants: Combatant[]
  started: boolean // false while initiative is still being gathered
  concentrationChecks?: ConcentrationCheck[] // from area damage
  undo: { canUndo: boolean; canRedo: boolean; undoLabel: string; redoLabel: string }
  expired?: { name: string; label: string }[] // effects that ran out on the last turn change
  recharged?: { name: string; ability: string; roll: number; ready: boolean }[] // recharge rolls at the start of a turn
  lair?: string | null // set when the turn that just began is a lair-action entry
  note?: string // transient message from the last action (e.g. a concentration save prompt)
  concentrationCheck?: ConcentrationCheck
}

// What goes into a saved encounter and what launches a fight.
export interface EncounterEntry {
  name: string
  count: number
  hp_max?: number
  ac?: number
  init_mod?: number
  xp?: number
  cr?: string
  legendary_actions?: number
  legendary_resistances?: number
  recharges?: { name: string; min: number }[]
  lair?: boolean
  statblock?: Statblock | null
}

export interface SavedEncounter {
  id: string
  name: string
  notes: string
  entries: EncounterEntry[]
  created_at: string
  updated_at: string
}

export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'very rare' | 'legendary' | 'artifact'

export interface CustomItem {
  id: string
  name: string
  category: string
  rarity: ItemRarity
  attunement: boolean
  description: string
  damage: string
  damage_type: string
  value_gp: number
}

export type LogKind = 'combat' | 'turn' | 'damage' | 'heal' | 'death' | 'condition' | 'roll' | 'boss' | 'reward' | 'table' | 'player'

export interface LogEntry {
  id: number
  at: number
  kind: LogKind
  text: string
  group_id: string
  data: unknown
}

export interface MonsterTemplate {
  id: string
  name: string
  ac: number | null
  hp: number | null
  init_mod: number
  cr: string
  xp: number
  notes: string
  legendary_actions: number
  legendary_resistances: number
  recharges: { name: string; min: number }[]
  lair: boolean
  statblock: Statblock | null
}

export interface MapToken {
  id: string
  map_id: string
  name: string
  x: number // normalized 0-1, like pins
  y: number
  size: number // in grid squares
  color: string
  kind: 'party' | 'monster' | 'npc'
  combatant_id: string | null
  party_member_id: string | null
  hidden: boolean
  image_path: string | null
}

export interface SceneData {
  imagePath?: string
  title?: string
  subtitle?: string
}

// Live data pushed over LAN from a connected LoreKeeper Companion (player)
// app — separate from the DM's own `party_members` table, since this is
// telemetry from the player's own app rather than anything the DM authored.
export interface PlayerSnapshot {
  name: string
  race: string
  class: string
  level: number
  ac: number | null
  initiative: number | null
  hp_current: number | null
  hp_max: number | null
  hp_temp: number
  inspiration: boolean
  death_save_successes?: number
  death_save_failures?: number
  concentration?: string
  exhaustion?: number
  xp?: number
  spellSlots: { level: number; max: number; current: number }[]
  resources: { id: string; name: string; current: number; max: number; color: string }[]
  conditions: Condition[]
  hit_dice_current?: number | null
  hit_dice_total?: number | null
  hit_die_size?: string
  speed?: number | null
  features?: { name: string; current: number; max: number; recharge: string }[]
  companions?: PlayerCompanion[]
}

export interface PlayerCompanion {
  id: string
  name: string
  kind: string
  hp_current: number | null
  hp_max: number | null
  ac: number | null
  init_mod: number
  active: boolean
}

export interface ConnectedPlayer {
  clientId: string
  snapshot: PlayerSnapshot
  lastSeen: number
  online: boolean
}

export type RollKind = 'save' | 'check' | 'skill' | 'initiative' | 'custom'

// Everything the DM can push onto a player's sheet or screen.
export type DmCommand =
  | { cmd: 'hp_delta'; amount: number; note?: string }
  | { cmd: 'condition'; condition: string; on: boolean }
  | { cmd: 'currency'; cp?: number; sp?: number; ep?: number; gp?: number; pp?: number }
  | { cmd: 'xp'; amount: number }
  | { cmd: 'inspiration'; on: boolean }
  | { cmd: 'rest'; kind: 'short' | 'long' }
  | { cmd: 'give_item'; name: string; quantity: number; notes?: string; damage?: string; damage_type?: string }
  | { cmd: 'roll_request'; rollId: string; label: string; kind: RollKind; ability?: string; skill?: string; dc?: number | null }
  | { cmd: 'notice'; text: string }
  | { cmd: 'companion_hp'; companionId: string; amount: number }
  | { cmd: 'stabilize' }
  | { cmd: 'drop_concentration' }

export interface RollResult {
  rollId: string
  clientId: string
  playerName: string
  kind: string
  label: string
  total: number
  natural: number
  modifier: number
  dc: number | null
  success: boolean | null
  at: number
}

export interface CommandAck {
  id: string
  clientId: string
  ok: boolean
  summary: string
  at: number
}

export interface DmThreadMessage {
  from: 'player' | 'dm'
  text: string
  at: number
}

// One conversation per player, keyed by their stable client_id so a
// reconnect (WiFi hiccup, app restart) resumes the same thread instead of
// starting a new one.
export interface DmThread {
  clientId: string
  playerName: string
  messages: DmThreadMessage[]
}

export interface PartySyncState {
  running: boolean
  requireCode: boolean
  joinCode: string
  rolls: RollResult[]
  commandLog: CommandAck[]
  error?: string | null // why the server isn't running (e.g. port already in use)
  address: string | null
  // Every plausible LAN address the DM's PC has, best guess first (`address`
  // is just addresses[0]) — shown as a fallback list in the UI since the
  // "obvious" adapter isn't always the reachable one (VPNs, multiple NICs).
  addresses: string[]
  players: ConnectedPlayer[]
  threads: DmThread[]
}
