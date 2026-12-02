import type { Block, Day, Expense, Place, Stop, Trip } from '../types.ts'

/** Lógica pura de viajes: fechas, días, totales. La usan cliente y servidor. */

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)

const parse = (d: string) => new Date(`${d}T12:00:00`)
/** Fecha local AAAA-MM-DD (no UTC: en Colombia de noche UTC ya es mañana). */
export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function datesBetween(start: string, end: string): string[] {
  const out: string[] = []
  const a = parse(start)
  const b = parse(end)
  if (isNaN(+a) || isNaN(+b) || b < a) return [start]
  for (let d = a; d <= b && out.length < 120; d = new Date(+d + 86_400_000)) out.push(iso(d))
  return out
}

/** Ajusta los días a las fechas nuevas conservando el orden: el Día 1 sigue siendo el Día 1
 *  (con sus lugares y franjas) aunque cambie la fecha. Si quedan menos días, los lugares de
 *  los días que sobran pasan a "ideas". */
export function syncDays(trip: Pick<Trip, 'start' | 'end' | 'days' | 'ideas'>): { days: Day[]; ideas: Trip['ideas'] } {
  const want = datesBetween(trip.start, trip.end)
  const old = [...trip.days].sort((a, b) => a.date.localeCompare(b.date))
  const days = want.map((date, i) => (old[i] ? { ...old[i], date } : { date, stops: [] }))
  const lost = old.slice(want.length).flatMap((d) => d.stops)
  return { days, ideas: [...trip.ideas, ...lost] }
}

const DOW = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const MON = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

export function fmtDay(date: string): string {
  const d = parse(date)
  return `${DOW[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`
}

export function fmtRange(start: string, end: string): string {
  const a = parse(start)
  const b = parse(end)
  const y = b.getFullYear()
  if (a.getMonth() === b.getMonth() && a.getFullYear() === y) return `${a.getDate()}–${b.getDate()} ${MON[b.getMonth()]} ${y}`
  return `${a.getDate()} ${MON[a.getMonth()]} – ${b.getDate()} ${MON[b.getMonth()]} ${y}`
}

/** Días que faltan para el viaje (negativo = ya empezó). */
export function daysUntil(start: string, today = new Date()): number {
  return Math.round((+parse(start) - +parse(iso(today))) / 86_400_000)
}

export function tripStatus(t: Pick<Trip, 'start' | 'end'>, today = new Date()): 'proximo' | 'en-curso' | 'pasado' {
  const now = iso(today)
  if (now < t.start) return 'proximo'
  if (now > t.end) return 'pasado'
  return 'en-curso'
}

export function fmtMoney(n: number, currency: string): string {
  try {
    return new Intl.NumberFormat('es-CO', { style: 'currency', currency, maximumFractionDigits: ['COP', 'CLP'].includes(currency) ? 0 : 2 }).format(n)
  } catch {
    return `${n.toLocaleString('es-CO')} ${currency}`
  }
}

/** Totales por moneda (sin convertir: cada moneda por su lado). */
export function totalsByCurrency(ex: Expense[]): Record<string, { paid: number; planned: number }> {
  const out: Record<string, { paid: number; planned: number }> = {}
  for (const e of ex) {
    const t = (out[e.currency] ??= { paid: 0, planned: 0 })
    if (e.planned) t.planned += e.amount
    else t.paid += e.amount
  }
  return out
}

export function totalsByCat(ex: Expense[], currency: string): Record<string, number> {
  const out: Record<string, number> = {}
  for (const e of ex) if (e.currency === currency) out[e.cat] = (out[e.cat] ?? 0) + e.amount
  return out
}

/**
 * Cuentas claras entre quienes viajan: lo pagado (no estimado) en una moneda
 * se reparte por partes iguales; devuelve cuánto le toca a cada uno recibir (+) o poner (−).
 */
export function balances(ex: Expense[], currency: string, members: string[]): Record<string, number> {
  const paid = ex.filter((e) => !e.planned && e.currency === currency && e.paidBy)
  const total = paid.reduce((s, e) => s + e.amount, 0)
  const share = members.length ? total / members.length : 0
  const out: Record<string, number> = Object.fromEntries(members.map((m) => [m, -share]))
  for (const e of paid) out[e.paidBy!] = (out[e.paidBy!] ?? -share) + e.amount
  return out
}

export type DayItem = { kind: 'stop'; s: Stop; i: number } | { kind: 'block'; b: Block }

/** Orden del día: cada franja va antes del primer lugar con hora igual o posterior; las demás al final. */
export function dayItems(d: Day): DayItem[] {
  let left = [...(d.blocks ?? [])].sort((a, b) => a.from.localeCompare(b.from))
  const out: DayItem[] = []
  d.stops.forEach((s, i) => {
    if (s.time) {
      out.push(...left.filter((b) => b.from <= s.time!).map((b) => ({ kind: 'block' as const, b })))
      left = left.filter((b) => b.from > s.time!)
    }
    out.push({ kind: 'stop', s, i })
  })
  return [...out, ...left.map((b) => ({ kind: 'block' as const, b }))]
}

/** Los lugares del día en orden (paradas + franjas con lugar), para distancias, mapa y ruta. */
export const dayPlaces = (d: Day): Place[] =>
  dayItems(d)
    .flatMap((x) => (x.kind === 'stop' ? [x.s.place] : x.b.place ? [x.b.place] : []))
    .filter((p) => !p.noLoc)

/** Desde dónde arranca cada día: el Día 1 desde el aeropuerto/terminal de llegada; los demás desde el alojamiento. */
export function dayStart(t: Pick<Trip, 'base' | 'arrivePlace'>, di: number): Place | undefined {
  return di === 0 ? t.arrivePlace : t.base
}

/** Lugares del día en orden con el punto de arranque y, el último día, el de salida (para la ruta y los km). */
export function dayPath(t: Pick<Trip, 'base' | 'arrivePlace' | 'departPlace' | 'days'>, di: number): Place[] {
  const start = dayStart(t, di)
  const end = di === t.days.length - 1 ? t.departPlace : undefined
  return [...(start ? [start] : []), ...dayPlaces(t.days[di]), ...(end ? [end] : [])]
}

/** Saca coordenadas de un texto o enlace de Google Maps ("5.07,-75.51", …/@5.07,-75.51,15z, …!3d5.07!4d-75.51, ?q=5.07,-75.51). */
export function coordsFromText(s: string): { lat: number; lon: number } | null {
  const pats = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|query|ll|destination|daddr)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i,
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/,
  ]
  for (const re of pats) {
    const m = s.match(re)
    if (!m) continue
    const lat = Number(m[1])
    const lon = Number(m[2])
    if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return { lat, lon }
  }
  return null
}

/** Nombre del lugar en un enlace de Google Maps (…/maps/place/Nombre+del+sitio/… o ?q=Nombre). */
export function nameFromMapsUrl(s: string): string | undefined {
  const m = s.match(/\/place\/([^/@?]+)/) ?? s.match(/[?&]q=([^&]+)/)
  if (!m) return undefined
  const name = decodeURIComponent(m[1].replace(/\+/g, ' ')).trim()
  return name && !coordsFromText(name) ? name : undefined
}
