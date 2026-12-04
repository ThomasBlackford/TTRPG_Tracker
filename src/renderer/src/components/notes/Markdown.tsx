import { Fragment, type ReactNode } from 'react'
import { isGmHeading } from '../../../../main/vault/parse'

// A small, safe Markdown renderer for Obsidian notes: headings, lists (nested,
// tasks), quotes and callouts, tables, code, rules, and inline [[links]],
// ![[embeds]], #tags, bold/italic/strike/highlight. Builds React elements —
// never raw HTML — so a note can't inject anything into the app.

export interface MarkdownContext {
  resolveNote: (target: string) => string | null // → note path
  resolveImage: (target: string) => { path: string; url: string } | null
  onOpenNote: (path: string) => void
  onTag?: (tag: string) => void
  renderImage?: (img: { path: string; url: string; alt: string; width?: number }) => ReactNode
}

type Block =
  | { kind: 'heading'; level: number; text: string; line: number }
  | { kind: 'para'; text: string; line: number }
  | { kind: 'list'; ordered: boolean; items: ListItem[]; line: number }
  | { kind: 'quote'; callout: { type: string; title: string } | null; children: Block[]; line: number }
  | { kind: 'code'; text: string; line: number }
  | { kind: 'hr'; line: number }
  | { kind: 'table'; header: string[]; rows: string[][]; line: number }

interface ListItem {
  text: string
  checked: boolean | null
  children: Block[]
}

const LIST_RE = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/

function indentOf(s: string): number {
  return s.replace(/\t/g, '    ').length
}

function parseBlocks(lines: string[], offset = 0): Block[] {
  const out: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()
    const at = offset + i

    if (!trimmed) { i++; continue }

    const fence = /^(\s*)(```|~~~)/.exec(line)
    if (fence) {
      const close = fence[2]
      const body: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith(close)) body.push(lines[i++])
      i++
      out.push({ kind: 'code', text: body.join('\n'), line: at })
      continue
    }

    const h = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(trimmed)
    if (h && !line.startsWith('    ')) {
      out.push({ kind: 'heading', level: h[1].length, text: h[2], line: at })
      i++
      continue
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed.replace(/\s/g, ''))) {
      out.push({ kind: 'hr', line: at })
      i++
      continue
    }

    if (trimmed.startsWith('>')) {
      const inner: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('>')) inner.push(lines[i++].trim().replace(/^>\s?/, ''))
      const c = /^\[!([\w-]+)\][+-]?\s*(.*)$/.exec(inner[0] ?? '')
      const callout = c ? { type: c[1].toLowerCase(), title: c[2] || c[1] } : null
      out.push({ kind: 'quote', callout, children: parseBlocks(c ? inner.slice(1) : inner, at + (c ? 1 : 0)), line: at })
      continue
    }

    if (trimmed.startsWith('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const cells = (s: string): string[] => s.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim())
      const header = cells(line)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim().startsWith('|')) rows.push(cells(lines[i++]))
      out.push({ kind: 'table', header, rows, line: at })
      continue
    }

    if (LIST_RE.test(line)) {
      const start = i
      const chunk: string[] = []
      while (i < lines.length) {
        const l = lines[i]
        if (LIST_RE.test(l)) { chunk.push(l); i++; continue }
        if (l.trim() && indentOf(l) > 0 && /^\s/.test(l)) { chunk.push(l); i++; continue }
        break
      }
      out.push(parseList(chunk, offset + start))
      continue
    }

    const para: string[] = []
    while (
      i < lines.length && lines[i].trim() &&
      !/^(#{1,6})\s/.test(lines[i].trim()) && !LIST_RE.test(lines[i]) &&
      !lines[i].trim().startsWith('>') && !/^\s*(```|~~~)/.test(lines[i]) &&
      !(lines[i].trim().startsWith('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1]))
    ) {
      para.push(lines[i].trim())
      i++
    }
    if (para.length) out.push({ kind: 'para', text: para.join('\n'), line: at })
    else i++
  }
  return out
}

function parseList(lines: string[], line: number): Block {
  const first = LIST_RE.exec(lines[0])!
  const baseIndent = indentOf(first[1])
  const ordered = /\d/.test(first[2])
  const items: ListItem[] = []
  let i = 0
  while (i < lines.length) {
    const m = LIST_RE.exec(lines[i])
    if (!m || indentOf(m[1]) > baseIndent) { i++; continue }
    let text = m[3]
    let checked: boolean | null = null
    const task = /^\[( |x|X)\]\s*(.*)$/.exec(text)
    if (task) { checked = task[1] !== ' '; text = task[2] }
    i++
    const nested: string[] = []
    while (i < lines.length) {
      const n = LIST_RE.exec(lines[i])
      if (n && indentOf(n[1]) <= baseIndent) break
      nested.push(lines[i])
      i++
    }
    const childLines = nested.filter((l) => LIST_RE.test(l))
    const continuation = nested.filter((l) => !LIST_RE.test(l)).map((l) => l.trim())
    if (continuation.length) text += '\n' + continuation.join('\n')
    items.push({ text, checked, children: childLines.length ? [parseList(childLines, line)] : [] })
  }
  return { kind: 'list', ordered, items, line }
}

// ── Inline ─────────────────────────────────────────────────────────────────

const INLINE = new RegExp(
  [
    '`([^`]+)`', // 1 code
    '!\\[\\[([^\\]]+)\\]\\]', // 2 embed
    '\\[\\[([^\\]]+)\\]\\]', // 3 wiki link
    '!\\[([^\\]]*)\\]\\(([^)\\s]+)(?:\\s+"[^"]*")?\\)', // 4,5 image
    '\\[([^\\]]+)\\]\\(([^)\\s]+)(?:\\s+"[^"]*")?\\)', // 6,7 link
    '\\*\\*([^*]+)\\*\\*', // 8 bold
    '__([^_]+)__', // 9 bold
    '~~([^~]+)~~', // 10 strike
    '==([^=]+)==', // 11 highlight
    '(?<![\\w*])\\*([^*\\n]+)\\*(?!\\*)', // 12 italic
    '(?<![\\w_])_([^_\\n]+)_(?![\\w_])', // 13 italic
    '(?<=^|[\\s(,;])#([A-Za-z_\\u00C0-\\uFFFF][\\w\\u00C0-\\uFFFF/-]*)', // 14 tag
    '(https?://[^\\s<>)]+)' // 15 url
  ].join('|'),
  'g'
)

function inline(text: string, ctx: MarkdownContext, keyBase = 'i'): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  let k = 0
  const key = (): string => `${keyBase}-${k++}`
  const lines = text.split('\n')
  if (lines.length > 1) {
    return lines.flatMap((l, li) => [
      ...(li > 0 ? [<br key={`${keyBase}-br${li}`} />] : []),
      ...inline(l, ctx, `${keyBase}-${li}`)
    ])
  }
  for (const m of text.matchAll(INLINE)) {
    const idx = m.index ?? 0
    if (idx > last) out.push(text.slice(last, idx))
    last = idx + m[0].length
    if (m[1] != null) out.push(<code key={key()} className="px-1 py-0.5 bg-black/40 text-amber-200 text-[0.9em] font-mono">{m[1]}</code>)
    else if (m[2] != null) out.push(embed(m[2], ctx, key()))
    else if (m[3] != null) out.push(wikiLink(m[3], ctx, key()))
    else if (m[5] != null) {
      const src = safeDecode(m[5])
      const img = /^[a-z]+:/i.test(src) ? null : ctx.resolveImage(src)
      if (img) out.push(<Fragment key={key()}>{renderImg(img, m[4] ?? '', ctx)}</Fragment>)
      else out.push(<span key={key()} className="text-slate-500 italic">[picture: {m[4] || src}]</span>)
    } else if (m[7] != null) {
      const href = m[7]
      if (/^https?:/i.test(href)) out.push(<a key={key()} href={href} target="_blank" rel="noreferrer" className="text-sky-300 underline decoration-sky-300/40 hover:decoration-sky-300">{inline(m[6], ctx, key())}</a>)
      else {
        const target = safeDecode(href).replace(/\.md$/i, '')
        out.push(wikiLink(`${target}|${m[6]}`, ctx, key()))
      }
    }
    else if (m[8] != null || m[9] != null) out.push(<strong key={key()} className="text-white font-semibold">{inline(m[8] ?? m[9], ctx, key())}</strong>)
    else if (m[10] != null) out.push(<s key={key()} className="text-slate-500">{inline(m[10], ctx, key())}</s>)
    else if (m[11] != null) out.push(<mark key={key()} className="bg-amber-400/25 text-amber-100 px-0.5">{inline(m[11], ctx, key())}</mark>)
    else if (m[12] != null || m[13] != null) out.push(<em key={key()}>{inline(m[12] ?? m[13], ctx, key())}</em>)
    else if (m[14] != null) {
      const tag = m[14]
      out.push(
        <button key={key()} type="button" onClick={() => ctx.onTag?.(tag)} className="text-[0.85em] px-1.5 py-px bg-amber-500/10 border border-amber-500/30 text-amber-300 hover:bg-amber-500/20 transition-colors align-baseline">
          #{tag}
        </button>
      )
    } else if (m[15] != null) out.push(<a key={key()} href={m[15]} target="_blank" rel="noreferrer" className="text-sky-300 underline decoration-sky-300/40">{m[15]}</a>)
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

function safeDecode(s: string): string {
  try { return decodeURIComponent(s) } catch { return s }
}

function wikiLink(raw: string, ctx: MarkdownContext, key: string): ReactNode {
  const [targetPart, alias] = raw.split('|')
  const [target, heading] = targetPart.split('#')
  const path = target.trim() ? ctx.resolveNote(target.trim()) : null
  const label = alias?.trim() || (heading && !target.trim() ? heading : target.trim() + (heading ? ` › ${heading}` : ''))
  if (!path) {
    return <span key={key} className="text-slate-500 border-b border-dashed border-slate-600" title="No note with this name yet">{label}</span>
  }
  return (
    <button key={key} type="button" onClick={() => ctx.onOpenNote(path)} className="text-amber-300 hover:text-amber-200 border-b border-amber-400/40 hover:border-amber-300 transition-colors">
      {label}
    </button>
  )
}

function embed(raw: string, ctx: MarkdownContext, key: string): ReactNode {
  const [target, size] = raw.split('|')
  const img = ctx.resolveImage(target.trim())
  if (img) {
    const width = size && /^\d+/.test(size) ? parseInt(size, 10) : undefined
    return <Fragment key={key}>{renderImg(img, target, ctx, width)}</Fragment>
  }
  const path = ctx.resolveNote(target.split('#')[0].trim())
  if (path) {
    return (
      <button key={key} type="button" onClick={() => ctx.onOpenNote(path)} className="block my-2 w-full text-left px-3 py-2 border-l-2 border-amber-500/60 bg-white/[0.03] text-sm text-amber-200 hover:bg-white/[0.06] transition-colors">
        ↳ {target.trim()}
      </button>
    )
  }
  return <span key={key} className="text-slate-500 italic">[missing: {target}]</span>
}

function renderImg(img: { path: string; url: string }, alt: string, ctx: MarkdownContext, width?: number): ReactNode {
  if (ctx.renderImage) return ctx.renderImage({ ...img, alt, width })
  return <img src={img.url} alt={alt} style={width ? { width } : undefined} className="max-w-full my-2" draggable={false} />
}

// ── Blocks ─────────────────────────────────────────────────────────────────

const CALLOUT_COLORS: Record<string, string> = {
  note: '#3b82f6', info: '#3b82f6', tip: '#14b8a6', hint: '#14b8a6', important: '#14b8a6', success: '#22c55e', check: '#22c55e', done: '#22c55e',
  question: '#eab308', help: '#eab308', faq: '#eab308', warning: '#f97316', caution: '#f97316', attention: '#f97316',
  failure: '#ef4444', fail: '#ef4444', missing: '#ef4444', danger: '#ef4444', error: '#ef4444', bug: '#ef4444',
  example: '#a855f7', quote: '#94a3b8', cite: '#94a3b8', abstract: '#06b6d4', summary: '#06b6d4', tldr: '#06b6d4', todo: '#3b82f6'
}

const HEADING_CLASS: Record<number, string> = {
  1: 'font-display text-2xl text-white font-semibold mt-2 mb-3',
  2: 'font-display text-lg text-white font-semibold mt-6 mb-2 pb-1 border-b border-border',
  3: 'text-base text-slate-100 font-semibold mt-5 mb-1.5',
  4: 'text-sm text-slate-200 font-semibold mt-4 mb-1 uppercase tracking-wider',
  5: 'text-sm text-slate-300 font-semibold mt-3 mb-1',
  6: 'text-xs text-slate-400 font-semibold mt-3 mb-1 uppercase tracking-wider'
}

function renderBlock(b: Block, ctx: MarkdownContext, gm: boolean, key: string): ReactNode {
  const gmAttr = gm ? { 'data-gm': '1' } : {}
  switch (b.kind) {
    case 'heading': {
      const Tag = `h${b.level}` as 'h1'
      return (
        <Tag key={key} id={`h-${b.line}`} className={HEADING_CLASS[b.level]} {...gmAttr}>
          {inline(b.text, ctx, key)}
          {gm && isGmHeading(b.text) && <span className="ml-2 align-middle text-[9px] uppercase tracking-widest px-1.5 py-0.5 border border-red-500/50 text-red-300 font-sans">Secret</span>}
        </Tag>
      )
    }
    case 'para':
      return <p key={key} className="my-2 leading-relaxed" {...gmAttr}>{inline(b.text, ctx, key)}</p>
    case 'hr':
      return <hr key={key} className="my-5 border-border" {...gmAttr} />
    case 'code':
      return <pre key={key} className="my-3 p-3 bg-black/50 border border-border text-[12px] text-slate-300 font-mono overflow-x-auto whitespace-pre" {...gmAttr}>{b.text}</pre>
    case 'table':
      return (
        <div key={key} className="my-3 overflow-x-auto" {...gmAttr}>
          <table className="text-sm border-collapse min-w-full">
            <thead>
              <tr>{b.header.map((h, i) => <th key={i} className="text-left px-3 py-1.5 border border-border bg-white/[0.04] text-slate-200 font-semibold">{inline(h, ctx, `${key}-h${i}`)}</th>)}</tr>
            </thead>
            <tbody>
              {b.rows.map((r, ri) => (
                <tr key={ri}>{b.header.map((_, ci) => <td key={ci} className="px-3 py-1.5 border border-border align-top">{inline(r[ci] ?? '', ctx, `${key}-${ri}-${ci}`)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case 'list': {
      const Tag = b.ordered ? 'ol' : 'ul'
      return (
        <Tag key={key} className={`my-2 pl-5 space-y-1 ${b.ordered ? 'list-decimal' : 'list-disc'} marker:text-slate-600`} {...gmAttr}>
          {b.items.map((it, i) => (
            <li key={i} className={it.checked != null ? 'list-none -ml-5 flex gap-2' : ''}>
              {it.checked != null && (
                <span className={`mt-1 w-3.5 h-3.5 flex-shrink-0 border ${it.checked ? 'bg-amber-500/70 border-amber-400' : 'border-slate-500'}`} />
              )}
              <div className={it.checked ? 'line-through text-slate-500' : ''}>
                {inline(it.text, ctx, `${key}-${i}`)}
                {it.children.map((c, ci) => renderBlock(c, ctx, gm, `${key}-${i}-c${ci}`))}
              </div>
            </li>
          ))}
        </Tag>
      )
    }
    case 'quote': {
      if (b.callout) {
        const color = CALLOUT_COLORS[b.callout.type] ?? '#94a3b8'
        return (
          <div key={key} className="my-3 border-l-2 px-3 py-2" style={{ borderColor: color, background: color + '14' }} {...gmAttr}>
            <p className="text-sm font-semibold mb-1" style={{ color }}>{inline(b.callout.title, ctx, `${key}-t`)}</p>
            {b.children.map((c, i) => renderBlock(c, ctx, gm, `${key}-${i}`))}
          </div>
        )
      }
      return (
        <blockquote key={key} className="my-3 border-l-2 border-slate-600 pl-3 text-slate-400 italic" {...gmAttr}>
          {b.children.map((c, i) => renderBlock(c, ctx, gm, `${key}-${i}`))}
        </blockquote>
      )
    }
  }
}

export function Markdown({ body, ctx, gmNote = false }: { body: string; ctx: MarkdownContext; gmNote?: boolean }) {
  // Comments are blanked line-for-line so heading line numbers still match.
  const blocks = parseBlocks(body.replace(/%%[\s\S]*?%%/g, (m) => m.replace(/[^\n]/g, '')).split(/\r?\n/))
  // Everything under a "GM only" heading is marked, down to the next heading
  // of the same or higher level — that's what the send check looks at.
  const out: ReactNode[] = []
  let gmLevel: number | null = null
  blocks.forEach((b, i) => {
    if (b.kind === 'heading') {
      if (gmLevel != null && b.level <= gmLevel) gmLevel = null
      if (gmLevel == null && isGmHeading(b.text)) gmLevel = b.level
    }
    out.push(renderBlock(b, ctx, gmNote || gmLevel != null, `b${i}`))
  })
  return <>{out}</>
}
