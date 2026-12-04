import type { PartyMember, Resource, Reputation, MapData, MapPin, Combatant, EncounterState, SceneData, PartySyncState, MonsterTemplate, MapToken, DmCommand, EncounterEntry, SavedEncounter, CustomItem, LogEntry, VaultStatus, VaultIndex, NoteContent, NoteSearchHit, OpenQuestionNote, TimelineData, HandoutPayload } from './index'

interface ElectronAPI {
  vault: {
    status: () => Promise<VaultStatus>
    index: () => Promise<VaultIndex | null>
    refresh: () => Promise<VaultStatus>
    choose: () => Promise<VaultStatus>
    set: (path: string | null) => Promise<VaultStatus>
    note: (path: string) => Promise<NoteContent | null>
    search: (q: string) => Promise<NoteSearchHit[]>
    openQuestions: () => Promise<OpenQuestionNote[]>
    openInObsidian: (path: string) => Promise<{ ok: boolean }>
    revealFolder: () => Promise<void>
    createMissingFolders: () => Promise<{ created: string[] }>
    uploadImage: (folder: string) => Promise<{ ok: boolean; canceled?: boolean; error?: string; path?: string }>
    oldData: () => Promise<{ cards: number; events: number; maps: number }>
    exportOld: () => Promise<{ ok: boolean; error?: string; notes: number; events: number; maps: number }>
    onChanged: (cb: (version: number) => void) => () => void
  }
  timeline: {
    get: () => Promise<TimelineData>
    move: (path: string, x: number, y: number) => Promise<TimelineData>
    setYear: (path: string, label: string) => Promise<TimelineData>
    seen: (path: string) => Promise<TimelineData>
    reorder: (path: string, beforePath: string | null) => Promise<TimelineData>
    addAge: (data: { name: string; color?: string; startPath: string }) => Promise<TimelineData>
    updateAge: (id: string, changes: { name?: string; color?: string; startPath?: string | null }) => Promise<TimelineData>
    deleteAge: (id: string) => Promise<TimelineData>
  }
  party: {
    getMembers: () => Promise<PartyMember[]>
    saveMember: (member: Partial<PartyMember> & { name: string }) => Promise<PartyMember>
    deleteMember: (id: string) => Promise<void>
    updateResources: (id: string, resources: Resource[]) => Promise<void>
    unlink: (id: string) => Promise<PartyMember>
    getReputation: (memberId: string) => Promise<Reputation[]>
    setReputation: (memberId: string, factionId: string, score: number) => Promise<void>
    hiddenFactions: () => Promise<string[]>
    setFactionHidden: (path: string, hidden: boolean) => Promise<void>
  }
  maps: {
    list: () => Promise<MapData[]>
    get: (id: string) => Promise<MapData | null>
    open: (vaultPath: string) => Promise<MapData>
    presentationOpen: () => Promise<boolean>
    save: (map: Partial<MapData> & { name: string }) => Promise<MapData>
    delete: (id: string) => Promise<void>
    getPins: (mapId: string) => Promise<MapPin[]>
    savePin: (pin: Partial<MapPin> & { map_id: string }) => Promise<MapPin>
    deletePin: (id: string) => Promise<void>
    getFog: (mapId: string) => Promise<unknown>
    saveFog: (data: { mapId: string; fogState: unknown }) => Promise<void>
    deleteFog: (mapId: string) => Promise<void>
    pushFogLive: (data: { mapId: string; fogState: unknown }) => Promise<void>
    pushRuler: (data: unknown) => Promise<void>
    pushSpotlight: (data: unknown) => Promise<void>
    pushGrid: (data: unknown) => Promise<void>
    pushEffect: (data: { id: string; type: string; x?: number; y?: number }) => Promise<void>
    pushRay: (data: unknown) => Promise<void>
    pushZones: (data: unknown) => Promise<void>
    pushAmbientVfx: (data: { rain: boolean; stormLightning: boolean }) => Promise<void>
    openPresentation: (mapId: string) => Promise<void>
    closePresentation: () => Promise<void>
    toggleFullscreen: () => Promise<void>
    setFullscreen: (value: boolean) => Promise<void>
    pushHandout: (data: string | HandoutPayload) => Promise<{ shown: boolean }>
    clearHandout: () => Promise<void>
    setScene: (data: SceneData) => Promise<void>
    clearScene: () => Promise<void>
    onPresentUpdate: (cb: (mapId: string) => void) => () => void
    onFogUpdate: (cb: (data: { mapId: string; fogState: unknown }) => void) => () => void
    onRulerUpdate: (cb: (data: unknown) => void) => () => void
    onSpotlightUpdate: (cb: (data: unknown) => void) => () => void
    onGridUpdate: (cb: (data: unknown) => void) => () => void
    onEffectUpdate: (cb: (data: { id: string; type: string; x?: number; y?: number }) => void) => () => void
    onRayUpdate: (cb: (data: unknown) => void) => () => void
    onZonesUpdate: (cb: (data: unknown) => void) => () => void
    onAmbientVfxUpdate: (cb: (data: { rain: boolean; stormLightning: boolean }) => void) => () => void
    onHandoutUpdate: (cb: (data: HandoutPayload | null) => void) => () => void
    onSceneUpdate: (cb: (data: SceneData | null) => void) => () => void
  }
  encounter: {
    getState: () => Promise<EncounterState>
    start: () => Promise<EncounterState>
    end: () => Promise<EncounterState>
    addMonster: (data: {
      name: string; hp_max?: number; ac?: number; initiative?: number; init_mod?: number; xp?: number
      count?: number; rollInitiative?: boolean; grouped?: boolean
      legendary_actions?: number; legendary_resistances?: number; recharges?: { name: string; min: number }[]
      lair?: boolean; statblock?: unknown; hidden?: boolean; image_path?: string | null
    }) => Promise<EncounterState>
    addLair: (ownerName?: string) => Promise<EncounterState>
    requestInitiative: (opts?: { all?: boolean }) => Promise<{ asked: number }>
    resolveConcentration: (id: string, passed: boolean) => Promise<EncounterState>
    stabilize: (id: string) => Promise<EncounterState>
    spendLegendary: (id: string, cost?: number) => Promise<EncounterState>
    useLegendaryResistance: (id: string) => Promise<EncounterState>
    setRecharge: (id: string, rechargeId: string, ready: boolean) => Promise<EncounterState>
    begin: () => Promise<EncounterState>
    applyArea: (amount: number, targets: { id: string; mode: 'normal' | 'half' | 'double' | 'none' }[], sourceId?: string | null) => Promise<EncounterState>
    setInitiatives: (list: { id: string; initiative: number | null }[]) => Promise<EncounterState>
    move: (id: string, targetId: string, place: 'before' | 'after') => Promise<EncounterState>
    removeDefeated: () => Promise<EncounterState>
    undo: () => Promise<EncounterState>
    redo: () => Promise<EncounterState>
    saveCurrent: (name: string) => Promise<{ id: string; entries: number }>
    launchSaved: (id: string) => Promise<EncounterState>
    launchEntries: (entries: EncounterEntry[]) => Promise<EncounterState>
    summary: () => Promise<{ title: string; body: string }>
    applyHp: (id: string, amount: number, mode?: 'normal' | 'half' | 'double', sourceId?: string | null) => Promise<EncounterState>
    rollMonsterInitiative: (opts: { force?: boolean; grouped?: boolean }) => Promise<EncounterState>
    addPartyMember: (memberId: string) => Promise<EncounterState>
    updateCombatant: (
      id: string,
      changes: Partial<Pick<Combatant, 'hp_current' | 'hp_max' | 'conditions' | 'effects' | 'concentrating' | 'concentration_spell' | 'initiative' | 'init_mod' | 'xp' | 'name' | 'ac' | 'legendary_max' | 'legendary_current' | 'legres_max' | 'legres_current' | 'recharges' | 'hidden'>>,
      label?: string
    ) => Promise<EncounterState>
    removeCombatant: (id: string) => Promise<EncounterState>
    nextTurn: () => Promise<EncounterState>
    prevTurn: () => Promise<EncounterState>
    onUpdate: (cb: (state: EncounterState | null) => void) => () => void
  }
  monsters: {
    list: () => Promise<MonsterTemplate[]>
    save: (m: Partial<MonsterTemplate> & { name: string }) => Promise<MonsterTemplate>
    delete: (id: string) => Promise<void>
  }
  items: {
    list: () => Promise<CustomItem[]>
    save: (item: Partial<CustomItem> & { name: string }) => Promise<CustomItem>
    delete: (id: string) => Promise<void>
  }
  savedEncounters: {
    list: () => Promise<SavedEncounter[]>
    save: (enc: { id?: string; name: string; notes?: string; entries: EncounterEntry[] }) => Promise<SavedEncounter>
    delete: (id: string) => Promise<void>
  }
  homebrew: {
    export: () => Promise<{ ok: boolean; canceled?: boolean; error?: string; path?: string; monsters?: number; items?: number }>
    import: () => Promise<{ ok: boolean; canceled?: boolean; error?: string; added?: number; updated?: number; skipped?: number; monsters?: number; items?: number }>
  }
  log: {
    list: (opts?: { limit?: number; groupId?: string }) => Promise<LogEntry[]>
    clear: () => Promise<void>
    text: (groupId?: string) => Promise<string>
    summary: (groupId: string) => Promise<{ ok: boolean; error?: string; title?: string; body?: string }>
    onAppend: (cb: (entry: LogEntry) => void) => () => void
  }
  mapShare: {
    set: (mapId: string | null) => Promise<{ ok: boolean; error?: string; sharing: string | null }>
    status: () => Promise<{ sharing: string | null }>
  }
  tokens: {
    list: (mapId: string) => Promise<MapToken[]>
    save: (token: Partial<MapToken> & { map_id: string }) => Promise<MapToken[]>
    delete: (id: string) => Promise<MapToken[]>
    placeCombatants: (mapId: string) => Promise<MapToken[]>
    push: (mapId: string) => Promise<void>
    onUpdate: (cb: (data: { mapId: string; tokens: MapToken[] }) => void) => () => void
  }
  backup: {
    export: () => Promise<{ ok: boolean; canceled?: boolean; error?: string; path?: string; files?: number }>
    import: () => Promise<{ ok: boolean; canceled?: boolean; error?: string }>
    info: () => Promise<{ dir: string; autos: { name: string; size: number; modified: number }[] }>
    openFolder: () => Promise<void>
  }
  partySync: {
    command: (clientId: string, command: DmCommand) => Promise<{ ok: boolean; id?: string; error?: string }>
    broadcast: (command: DmCommand, clientIds?: string[]) => Promise<{ sent: number }>
    handout: (
      clientIds: string[] | null,
      data: { title: string; text: string; imagePath?: string | null }
    ) => Promise<{ sent: number; error?: string }>
    setRequireCode: (on: boolean) => Promise<PartySyncState>
    regenerateCode: () => Promise<PartySyncState>
    clearRolls: () => Promise<void>
    start: () => Promise<PartySyncState & { ok: boolean }>
    stop: () => Promise<{ running: boolean }>
    status: () => Promise<PartySyncState>
    reply: (clientId: string, text: string) => Promise<{ ok: boolean; error?: string }>
    onUpdate: (cb: (state: PartySyncState) => void) => () => void
  }
  app: {
    version: () => Promise<string>
  }
  updater: {
    status: () => Promise<{ ready: boolean }>
    install: () => Promise<void>
    onReady: (cb: () => void) => () => void
  }
  dialog: {
    openImage: () => Promise<string | null>
    openMapImage: () => Promise<string | null>
  }
}

declare global {
  interface Window {
    api: ElectronAPI
  }
}
