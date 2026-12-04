import { useState } from 'react'

interface Props {
  value: string | number | null
  onCommit: (text: string) => void
  title: string
  numeric?: boolean
  className?: string
  inputClassName?: string
  placeholder?: string
}

// A value that turns into a field when clicked. Enter or clicking away keeps
// the change; Escape drops it.
export function InlineValue({ value, onCommit, title, numeric = true, className = '', inputClassName = 'w-12', placeholder = '—' }: Props) {
  const [draft, setDraft] = useState<string | null>(null)

  if (draft === null) {
    return (
      <button
        type="button"
        onClick={() => setDraft(value == null ? '' : String(value))}
        title={title}
        className={`border-b border-dashed border-transparent hover:border-slate-500 cursor-text transition-colors ${className}`}
      >
        {value == null || value === '' ? placeholder : value}
      </button>
    )
  }

  function commit() {
    if (draft !== null && draft !== String(value ?? '')) onCommit(draft)
    setDraft(null)
  }

  return (
    <input
      className={`bg-surface-overlay border border-amber-500/60 px-1 py-0.5 text-center text-slate-100 focus:outline-none ${inputClassName}`}
      value={draft}
      autoFocus
      inputMode={numeric ? 'numeric' : 'text'}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(numeric ? e.target.value.replace(/[^0-9-]/g, '') : e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit()
        if (e.key === 'Escape') setDraft(null)
      }}
    />
  )
}

export function toNumberOrNull(text: string): number | null {
  const n = parseInt(text, 10)
  return Number.isFinite(n) ? n : null
}
