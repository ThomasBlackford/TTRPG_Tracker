import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Folder, ImagePlus, Search, Trash2, Globe2, Mountain, Castle, Swords, Image as ImageIcon, Archive } from 'lucide-react'
import type { MapData, MapKind, VaultImage } from '../../types'
import { useVaultStore } from '../../store/vaultStore'
import { useUIStore } from '../../store/uiStore'
import { vaultUrl } from '../../lib/vault'
import { naturalCompare } from '../../../../main/vault/parse'

const KIND_META: Record<MapKind, { label: string; icon: React.ReactNode; hint: string }> = {
  world: { label: 'World', icon: <Globe2 size={12} />, hint: 'Pins to notes and to smaller maps' },
  region: { label: 'Regions', icon: <Mountain size={12} />, hint: 'Pins to notes and to smaller maps' },
  city: { label: 'Cities', icon: <Castle size={12} />, hint: 'Pins to notes and to smaller maps' },
  battle: { label: 'Battle', icon: <Swords size={12} />, hint: 'Tokens and fog of war' },
  other: { label: 'Other pictures', icon: <ImageIcon size={12} />, hint: 'Everything else in Assets' }
}
const KIND_ORDER: MapKind[] = ['world', 'region', 'city', 'battle', 'other']

interface FolderNode {
  name: string
  path: string // vault-relative folder
  folders: FolderNode[]
  images: VaultImage[]
}

function buildTree(images: VaultImage[], basePath: string): FolderNode {
  const root: FolderNode = { name: '', path: basePath, folders: [], images: [] }
  for (const img of images) {
    const rel = img.folder.startsWith(basePath) ? img.folder.slice(basePath.length).replace(/^\//, '') : ''
    let node = root
    for (const seg of rel ? rel.split('/') : []) {
      let child = node.folders.find((f) => f.name === seg)
      if (!child) {
        child = { name: seg, path: `${node.path}/${seg}`, folders: [], images: [] }
        node.folders.push(child)
      }
      node = child
    }
    node.images.push(img)
  }
  const sort = (n: FolderNode): void => {
    n.folders.sort((a, b) => naturalCompare(a.name, b.name))
    n.images.sort((a, b) => naturalCompare(a.name, b.name))
    n.folders.forEach(sort)
  }
  sort(root)
  return root
}

// The Map page's list: the vault's Assets/Maps folders (World, Regions,
// Cities, Battle) and their subfolders, other pictures in Assets, and any
// maps uploaded to LoreKeeper before vaults.
export function MapBrowser({ maps, currentVaultPath, currentMapId, onOpenImage, onSelectLegacy, onDeleteLegacy, onUploaded, className }: {
  maps: MapData[]
  currentVaultPath: string | null
  currentMapId: string | null
  onOpenImage: (path: string) => void
  onSelectLegacy: (id: string) => void
  onDeleteLegacy: (id: string) => void
  onUploaded: (path: string) => void
  className?: string
}) {
  const { status, index } = useVaultStore()
  const { setCurrentPage } = useUIStore()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem('lk-map-folders') ?? '{}') } catch { return {} }
  })
  const [error, setError] = useState('')

  function toggle(key: string, fallback: boolean) {
    setOpen((o) => {
      const next = { ...o, [key]: !(o[key] ?? fallback) }
      localStorage.setItem('lk-map-folders', JSON.stringify(next))
      return next
    })
  }

  const assets = index?.assetsFolder ?? null
  const pictures = useMemo(() => (index?.images ?? []).filter((i) => i.inAssets), [index])
  const query = q.trim().toLowerCase()
  const matches = (i: VaultImage): boolean => !query || i.name.toLowerCase().includes(query) || i.folder.toLowerCase().includes(query)

  // One tree per kind, rooted at Maps/<kind folder> (or Assets for "other").
  const groups = useMemo(() => {
    if (!assets) return []
    return KIND_ORDER.map((kind) => {
      const imgs = pictures.filter((i) => i.mapKind === kind && matches(i))
      // The kind's folder as the DM named it (e.g. "Maps/City maps"), or the
      // standard name when it's still empty — uploading creates it.
      let base = assets
      if (kind !== 'other') {
        const sample = pictures.find((i) => i.mapKind === kind)
        const folderName = sample ? sample.assetsPath!.split('/')[1] : KIND_META[kind].label
        base = `${assets}/${sample ? sample.assetsPath!.split('/')[0] : 'Maps'}/${folderName}`
      }
      return { kind, base, tree: buildTree(imgs, base), count: imgs.length }
    })
  }, [pictures, assets, query])

  const legacy = maps.filter((m) => !m.vault_path)

  async function upload(folder: string) {
    setError('')
    const r = await window.api.vault.uploadImage(folder)
    if (r.ok && r.path) onUploaded(r.path)
    else if (r.error) setError(r.error)
  }

  function renderFolder(node: FolderNode, depth: number, keyPrefix: string) {
    return (
      <>
        {node.folders.map((f) => {
          const key = `${keyPrefix}/${f.name}`
          const isOpen = open[key] ?? !!query
          return (
            <div key={key}>
              <div className="group flex items-center" style={{ paddingLeft: 10 + depth * 12 }}>
                <button onClick={() => toggle(key, !!query)} className="flex-1 flex items-center gap-1.5 py-1 text-xs text-slate-400 hover:text-slate-200 min-w-0">
                  {isOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                  <Folder size={11} className="text-amber-500/70 flex-shrink-0" />
                  <span className="truncate">{f.name}</span>
                </button>
                <button onClick={() => upload(f.path)} className="opacity-0 group-hover:opacity-100 p-1 mr-2 text-slate-600 hover:text-amber-300" title={`Add a picture to ${f.name}`}>
                  <ImagePlus size={11} />
                </button>
              </div>
              {isOpen && renderFolder(f, depth + 1, key)}
            </div>
          )
        })}
        {node.images.map((img) => {
          const active = img.path === currentVaultPath
          return (
            <button
              key={img.path}
              onClick={() => onOpenImage(img.path)}
              className={`w-full flex items-center gap-2 pr-3 py-1 text-left text-xs transition-colors ${active ? 'bg-amber-500/10 text-amber-200' : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.03]'}`}
              style={{ paddingLeft: 14 + depth * 12 }}
              title={img.path}
            >
              <span className="w-7 h-5 flex-shrink-0 bg-black/40 overflow-hidden">
                <img src={vaultUrl(status?.root, img.path) ?? ''} alt="" className="w-full h-full object-cover" loading="lazy" draggable={false} />
              </span>
              <span className="truncate">{img.name.replace(/\.[^.]+$/, '')}</span>
            </button>
          )
        })}
      </>
    )
  }

  return (
    <div className={className}>
      <div className="px-3 py-2.5 border-b border-border">
        <div className="relative">
          <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a map" className="input pl-7 py-1 text-xs" />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto py-1">
        {!status?.root || !index ? (
          <div className="px-4 py-5 text-center">
            <p className="text-xs text-slate-500">Maps come from your Obsidian vault’s Assets folder.</p>
            <button onClick={() => setCurrentPage('notes')} className="mt-2 text-xs text-amber-400 hover:text-amber-300">Link your vault →</button>
          </div>
        ) : !assets ? (
          <div className="px-4 py-5 text-center">
            <p className="text-xs text-slate-500">Your vault has no Assets folder (07) yet.</p>
            <button onClick={() => window.api.vault.createMissingFolders()} className="mt-2 text-xs text-amber-400 hover:text-amber-300">Create the folders →</button>
          </div>
        ) : (
          groups.map((g) => {
            const key = `kind:${g.kind}`
            const isOpen = open[key] ?? (g.kind !== 'other' || !!query)
            if (g.kind === 'other' && g.count === 0) return null
            return (
              <div key={g.kind} className="mb-1">
                <div className="group flex items-center">
                  <button onClick={() => toggle(key, g.kind !== 'other')} className="flex-1 flex items-center gap-1.5 px-2.5 py-1.5 text-[10px] uppercase tracking-[0.2em] text-slate-500 hover:text-slate-200" title={KIND_META[g.kind].hint}>
                    {isOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                    {KIND_META[g.kind].icon}
                    {KIND_META[g.kind].label}
                    <span className="text-slate-700 normal-case tracking-normal">{g.count || ''}</span>
                  </button>
                  {g.kind !== 'other' && (
                    <button onClick={() => upload(g.base)} className="p-1 mr-2 text-slate-600 hover:text-amber-300" title={`Add a ${KIND_META[g.kind].label.toLowerCase()} map to your vault`}>
                      <ImagePlus size={12} />
                    </button>
                  )}
                </div>
                {isOpen && (g.count === 0 && !query
                  ? <p className="pl-8 pr-3 py-1 text-[11px] text-slate-700">Empty — add a picture with +</p>
                  : renderFolder(g.tree, 0, key))}
              </div>
            )
          })
        )}

        {legacy.length > 0 && (
          <div className="mt-2 pt-2 border-t border-border">
            <p className="flex items-center gap-1.5 px-2.5 py-1.5 text-[10px] uppercase tracking-[0.2em] text-slate-600" title="Maps uploaded to LoreKeeper before vaults. Export them from the Notes page guide (ⓘ).">
              <Archive size={11} /> Older maps
            </p>
            {legacy.map((m) => (
              <div key={m.id} className="group flex items-center">
                <button
                  onClick={() => onSelectLegacy(m.id)}
                  className={`flex-1 flex items-center gap-2 pl-4 pr-2 py-1 text-left text-xs ${currentMapId === m.id ? 'bg-amber-500/10 text-amber-200' : 'text-slate-400 hover:text-slate-100'}`}
                >
                  <span className="truncate">{m.name}</span>
                </button>
                {currentMapId !== m.id && (
                  <button onClick={() => onDeleteLegacy(m.id)} className="opacity-0 group-hover:opacity-100 p-1 mr-2 text-slate-600 hover:text-red-400" title="Delete this old map">
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      {error && <p className="px-3 py-2 text-[11px] text-red-300 border-t border-border">{error}</p>}
    </div>
  )
}
