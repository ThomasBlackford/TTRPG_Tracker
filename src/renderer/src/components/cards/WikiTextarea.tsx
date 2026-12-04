import { useMemo, useRef, useState } from 'react'

interface Props {
  value: string
  onChange: (v: string) => void
  names: string[] // notes that can be linked
  rows?: number
  className?: string
  placeholder?: string
}

// A note field that offers matching names as soon as "[[" is typed.
export function WikiTextarea({ value, onChange, names, rows = 3, className = 'input', placeholder }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const [caret, setCaret] = useState<number | null>(null)
  const [choice, setChoice] = useState(0)

  const open = useMemo(() => {
    if (caret == null) return null
    const m = value.slice(0, caret).match(/\[\[([^\[\]\n]*)$/)
    return m ? { from: caret - m[1].length, query: m[1].toLowerCase() } : null
  }, [value, caret])

  const matches = useMemo(
    () => (open ? names.filter((n) => n.toLowerCase().includes(open.query)).slice(0, 6) : []),
    [open, names]
  )

  function insert(name: string) {
    if (!open || caret == null) return
    const rest = value.slice(caret).replace(/^\]\]/, '')
    const next = `${value.slice(0, open.from)}${name}]]${rest}`
    const at = open.from + name.length + 2
    onChange(next)
    setCaret(null)
    requestAnimationFrame(() => {
      ref.current?.focus()
      ref.current?.setSelectionRange(at, at)
    })
  }

  return (
    <div className="relative">
      <textarea
        ref={ref}
        className={className}
        rows={rows}
        placeholder={placeholder}
        value={value}
        onChange={(e) => { onChange(e.target.value); setCaret(e.target.selectionStart); setChoice(0) }}
        onClick={(e) => setCaret(e.currentTarget.selectionStart)}
        onBlur={() => setCaret(null)}
        onKeyDown={(e) => {
          if (matches.length === 0) return
          if (e.key === 'ArrowDown') { e.preventDefault(); setChoice((c) => (c + 1) % matches.length) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setChoice((c) => (c - 1 + matches.length) % matches.length) }
          else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); insert(matches[Math.min(choice, matches.length - 1)]) }
          else if (e.key === 'Escape') { e.stopPropagation(); setCaret(null) }
        }}
      />
      {matches.length > 0 && (
        <div className="absolute z-30 left-0 right-0 top-full mt-0.5 bg-surface-raised border border-border shadow-2xl">
          {matches.map((n, i) => (
            <button
              key={n}
              type="button"
              // mousedown, not click: the textarea's blur would close the list first
              onMouseDown={(e) => { e.preventDefault(); insert(n) }}
              className={`block w-full text-left px-3 py-1.5 text-xs ${i === choice ? 'bg-amber-500/20 text-white' : 'text-slate-300 hover:bg-white/5'}`}
            >
              {n}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
