import { useState, useCallback } from 'react'

export interface HistoryState<T> {
  past: T[]
  present: T
  future: T[]
}

export function useHistory<T>(initial: T) {
  const [history, setHistory] = useState<HistoryState<T>>({
    past: [], present: initial, future: [],
  })

  const set = useCallback((next: T | ((prev: T) => T)) => {
    setHistory(h => {
      const nextVal = typeof next === 'function' ? (next as (prev: T) => T)(h.present) : next
      return { past: [...h.past, h.present], present: nextVal, future: [] }
    })
  }, [])

  const undo = useCallback(() => {
    setHistory(h => {
      if (!h.past.length) return h
      const past = [...h.past]
      const present = past.pop()!
      return { past, present, future: [h.present, ...h.future] }
    })
  }, [])

  const redo = useCallback(() => {
    setHistory(h => {
      if (!h.future.length) return h
      const future = [...h.future]
      const present = future.shift()!
      return { past: [...h.past, h.present], present, future }
    })
  }, [])

  const canUndo = history.past.length > 0
  const canRedo = history.future.length > 0

  return { value: history.present, set, undo, redo, canUndo, canRedo }
}
