import { useCallback, useRef, useState } from 'react'

/** useState yang disimpan di localStorage. Mendukung updater fungsi. */
export default function useLocalStorage(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key)
      return raw ? JSON.parse(raw) : initial
    } catch {
      return initial
    }
  })
  const latest = useRef(value)
  latest.current = value

  const set = useCallback(
    (next) => {
      const v = typeof next === 'function' ? next(latest.current) : next
      latest.current = v
      setValue(v)
      try {
        localStorage.setItem(key, JSON.stringify(v))
      } catch {
        /* storage penuh / diblokir: abaikan */
      }
    },
    [key],
  )
  return [value, set]
}
