import { useState } from 'react'
import { iso } from './trip'

/**
 * Días colapsados del itinerario, guardados en este teléfono (no se comparten). Los que ya
 * pasaron empiezan colapsados; solo se guarda lo que la persona cambia frente a eso.
 */
export function useCollapsed(tripId: string) {
  const key = `rumbo:colapsados:${tripId}`
  const [own, setOwn] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? '{}') ?? {}
    } catch {
      return {}
    }
  })
  const past = (date: string) => date < iso(new Date())
  const isClosed = (date: string) => own[date] ?? past(date)
  const setClosed = (dates: string[], closed: boolean) => {
    const next = { ...own }
    for (const d of dates) {
      if (closed === past(d)) delete next[d]
      else next[d] = closed
    }
    setOwn(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      /* sin espacio */
    }
  }
  return { isClosed, setClosed }
}
