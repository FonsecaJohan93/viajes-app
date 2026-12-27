import type { Place } from '../types.ts'
import { km, travelMin, type LatLon } from './geo.ts'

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

/** Cuánto quedarse según el tipo de lugar. */
export function durFor(kind = ''): number {
  const k = kind.toLowerCase()
  if (/aeropuerto|airport|terminal|alojamiento|hotel/.test(k)) return 30
  if (/zoo|bioparque|ecoparque|parque nacional|reserva|termal|hot spring|amusement|theme|acuario|aquarium|natural/.test(k)) return 150
  if (/museo|museum|galer|gallery|jard[ií]n|garden|hacienda|finca/.test(k)) return 90
  if (/iglesia|church|catedral|cathedral|plaza|square|mirador|monument|estatua|statue|puente|bridge/.test(k)) return 45
  if (/parque|park/.test(k)) return 60
  return 75
}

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
  // sin punto de partida, el primer lugar no suma camino (igual que dayPlan)
  const trip = (p: LatLon) => (o.start || out.length ? travelMin(cur, p) : 0)
  const fits = (p: LatLon, at: number, dur: number) => at + dur + (o.end ? travelMin(p, o.end) : 0) <= o.until

  const lunch = () => {
    lunched = true
    const r = [...eats].sort((a, b) => km(cur, a) - km(cur, b))[0]
    if (!r) return
    const at = Math.max(12 * 60, t + trip(r))
    if (!fits(r, at, 75)) return
    out.push({ place: r, at, dur: 75, travel: trip(r), lunch: true })
    cur = r
    t = at + 75
  }

  while (out.filter((x) => !x.lunch).length < (o.max ?? 5)) {
    const next = [...pool].sort((a, b) => travelMin(cur, a) - travelMin(cur, b))[0]
    const at = next ? t + trip(next) : Infinity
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
    out.push({ place: next, at, dur, travel: trip(next) })
    cur = next
    t = at + dur
  }
  return out
}
