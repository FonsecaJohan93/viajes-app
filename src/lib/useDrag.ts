import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'

export interface Drag {
  id: string
  /** cuánto se ha corrido la fila (px) */
  dy: number
  /** dónde caería: día y antes de cuál (null = al final) */
  day: number
  before: string | null
}

/** Encabezado y pestañas fijas arriba: ahí empieza a subir la página. */
const TOP = 150
const BOTTOM = 90

/**
 * Arrastrar filas con dedo o mouse, también entre días. Las filas llevan `data-item`
 * dentro de secciones `data-day`; cerca del borde la página se corre sola.
 */
export function useDrag(onDrop: (id: string, day: number, before: string | null) => void) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const stop = useRef<(() => void) | null>(null)
  const drop = useRef(onDrop)
  useEffect(() => {
    drop.current = onDrop
  })
  useEffect(() => () => stop.current?.(), [])

  const start = (e: ReactPointerEvent, id: string) => {
    if (e.button !== 0 || stop.current) return
    e.preventDefault()
    const pointer = e.pointerId
    const y0 = e.clientY + window.scrollY
    let y = e.clientY
    let cur: Drag | null = null
    let frame = 0

    const tick = () => {
      if (y < TOP) window.scrollBy(0, -Math.min(14, (TOP - y) / 5))
      else if (y > window.innerHeight - BOTTOM) window.scrollBy(0, Math.min(14, (y - window.innerHeight + BOTTOM) / 5))
      const dy = y + window.scrollY - y0
      if (cur || Math.abs(dy) > 4) {
        // la sección bajo el dedo (o la más cercana) y la primera fila que queda debajo
        let best: HTMLElement | undefined
        let far = Infinity
        for (const s of document.querySelectorAll<HTMLElement>('[data-day]')) {
          const r = s.getBoundingClientRect()
          const gap = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0
          if (gap < far) [best, far] = [s, gap]
        }
        if (best) {
          const rows = [...best.querySelectorAll<HTMLElement>('[data-item]')].filter((r) => r.dataset.item !== id)
          const next = rows.find((r) => {
            const b = r.getBoundingClientRect()
            return y < b.top + b.height / 2
          })
          const now: Drag = { id, dy, day: Number(best.dataset.day), before: next?.dataset.item ?? null }
          if (!cur || cur.dy !== now.dy || cur.day !== now.day || cur.before !== now.before) setDrag((cur = now))
        }
      }
      frame = requestAnimationFrame(tick)
    }
    const move = (ev: PointerEvent) => {
      if (ev.pointerId === pointer) y = ev.clientY
    }
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return
      const last = cur
      stop.current?.()
      if (ev.type === 'pointerup' && last) drop.current(last.id, last.day, last.before)
    }
    const key = (ev: KeyboardEvent) => ev.key === 'Escape' && stop.current?.()
    stop.current = () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('keydown', key)
      stop.current = null
      setDrag(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    window.addEventListener('keydown', key)
    frame = requestAnimationFrame(tick)
  }
  return { drag, start }
}
