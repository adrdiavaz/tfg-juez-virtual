import { useEffect, useRef, useState } from 'react'

export function useSearchText(q: string, onChange: (q: string) => void) {
  const [text, setText] = useState(q)
  const [seen, setSeen] = useState(q)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  if (q !== seen) {
    setSeen(q)
    if (q !== text.trim()) setText(q)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  const change = (value: string) => {
    setText(value)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      if (value.trim() !== q) onChange(value.trim())
    }, 300)
  }
  return [text, change] as const
}
