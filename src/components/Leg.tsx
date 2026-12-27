import type { Place } from '../types'
import { fmtKm, km, travelHint } from '../lib/geo'
import { fmtDur } from '../lib/trip'

export type From = { name: string; lat: number; lon: number; label?: string }

/** Línea punteada con el camino desde el lugar anterior y el tiempo libre antes de algo a hora fija. */
export default function Leg({ from, to, color, gap }: { from?: From; to?: Place; color: string; gap?: number }) {
  const way = from && to && !to.noLoc
  if (!way && !gap) return null
  const d = way ? km(from, to) : 0
  return (
    <div className="ml-[13px] border-l-2 border-dashed py-1 pl-5 text-xs text-slate-500" style={{ borderColor: `${color}55` }}>
      {way && (
        <span className="block">
          {from.label ? `${from.label} · ` : ''}
          {fmtKm(d)} · {travelHint(d)}
        </span>
      )}
      {gap ? <span className="block">⏳ {fmtDur(gap)} libre</span> : null}
    </div>
  )
}
