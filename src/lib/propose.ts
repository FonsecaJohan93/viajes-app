import type { Place } from '../types.ts'
import { km, type LatLon } from './geo.ts'

/** Un lugar propuesto con su hora de llegada y cuánto quedarse. */
export interface ProposedStop {
  place: Place
  /** minutos del día */
  at: number
  dur: number
  /** minutos de camino desde el punto anterior */
  travel: number
  lunch?: boolean
}

/** Minutos de camino (estimado gordo, igual al de travelHint): a pie, ciudad o carretera. */
export function travelMin(a: LatLon, b: LatLon): number {
  const d = km(a, b)
  if (d <= 1.2) return Math.max(5, Math.round((d / 4.5) * 60))
  if (d <= 60) return Math.round((d / 25) * 60 + 8)
  return Math.round(((d * 1.3) / 60) * 60 + 10)
}

/** Cuánto quedarse según el tipo de lugar. */
export function durFor(kind = ''): number {
  const k = kind.toLowerCase()
  if (/zoo|bioparque|ecoparque|parque nacional|reserva|termal|hot spring|amusement|theme|acuario|aquarium|natural/.test(k)) return 150
  if (/museo|museum|galer|gallery|jard[ií]n|garden|hacienda|finca/.test(k)) return 90
  if (/iglesia|church|catedral|cathedral|plaza|square|mirador|monument|estatua|statue|puente|bridge/.test(k)) return 45
  if (/parque|park/.test(k)) return 60
  return 75
}

const round15 = (m: number) => Math.ceil(m / 15) * 15

/** Puntaje: calificación con más peso si muchos la calificaron. */
const score = (p: Place) => (p.rating ?? 4) * Math.log10((p.ratings ?? 30) + 10)

/**
 * Arma un día: toma las atracciones mejor calificadas, sale del punto de inicio a la hora
 * `from`, va siempre a la más cercana de las mejores, mete almuerzo entre 12:00 y 14:00 en
 * el restaurante bueno más cercano y para cuando ya no alcanza a llegar a `end` antes de `until`.
 */
export function proposeDay(o: {
  candidates: Place[]
  restaurants: Place[]
  center: LatLon
  start?: LatLon
  /** a dónde hay que llegar al final (aeropuerto) */
  end?: LatLon
  from: number
  until: number
  /** nombres que ya están en el viaje */
  skip?: Set<string>
  max?: number
}): ProposedStop[] {
  const seen = new Set<string>()
  const pool = o.candidates
    .filter((p) => {
      const n = p.name.toLowerCase()
      if (seen.has(n) || o.skip?.has(n) || (p.rating !== undefined && p.rating < 4) || km(o.center, p) > 30) return false
      seen.add(n)
      return true
    })
    .sort((a, b) => score(b) - score(a))
    .slice(0, 8)
  const eats = o.restaurants.filter((p) => (p.rating ?? 4.2) >= 4.2 && !o.skip?.has(p.name.toLowerCase()) && km(o.center, p) <= 30)

  const out: ProposedStop[] = []
  let cur: LatLon = o.start ?? o.center
  let t = o.from
  let lunched = false
  const fits = (p: LatLon, at: number, dur: number) => at + dur + (o.end ? travelMin(p, o.end) : 0) <= o.until

  const lunch = () => {
    lunched = true
    const r = [...eats].sort((a, b) => km(cur, a) - km(cur, b))[0]
    if (!r) return
    const at = Math.max(12 * 60, round15(t + travelMin(cur, r)))
    if (!fits(r, at, 75)) return
    out.push({ place: r, at, dur: 75, travel: travelMin(cur, r), lunch: true })
    cur = r
    t = at + 75
  }

  while (out.filter((x) => !x.lunch).length < (o.max ?? 5)) {
    const next = [...pool].sort((a, b) => travelMin(cur, a) - travelMin(cur, b))[0]
    const at = next ? round15(t + travelMin(cur, next)) : Infinity
    // almuerzo: cuando ya es mediodía o la siguiente visita empezaría después de las 12
    if (!lunched && (t >= 11 * 60 + 45 || at >= 12 * 60)) {
      lunch()
      continue
    }
    if (!next) break
    pool.splice(pool.indexOf(next), 1)
    const dur = durFor(next.kind)
    if (!fits(next, at, dur)) continue
    if (!lunched && at + dur > 14 * 60) continue // se comería el almuerzo: probar otra
    out.push({ place: next, at, dur, travel: travelMin(cur, next) })
    cur = next
    t = at + dur
  }
  return out
}
