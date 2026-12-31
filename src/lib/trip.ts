import { BLOCK_PRESETS, type Block, type Day, type Expense, type Place, type Stop, type Trip, type VoteOption } from '../types.ts'
import { travelMin } from './geo.ts'
import { durFor } from './propose.ts'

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
 *  los días que sobran pasan a "ideas" (menos los eventos de rutina: ver isRoutine). */
export function syncDays(trip: Pick<Trip, 'start' | 'end' | 'days' | 'ideas'>): { days: Day[]; ideas: Trip['ideas'] } {
  const want = datesBetween(trip.start, trip.end)
  const old = [...trip.days].sort((a, b) => a.date.localeCompare(b.date))
  const days = want.map((date, i) => (old[i] ? { ...old[i], date } : { date, stops: [] }))
  const lost = old.slice(want.length).flatMap((d) => d.stops).filter((s) => !isRoutine(s))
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

/** Decimales que se usan en cada moneda. */
const decimals = (currency: string) => (['COP', 'CLP'].includes(currency) ? 0 : 2)

export function fmtMoney(n: number, currency: string): string {
  try {
    return new Intl.NumberFormat('es-CO', { style: 'currency', currency, maximumFractionDigits: decimals(currency) }).format(n)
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

/** Gastos agrupados por fecha: el día más reciente primero (o el más antiguo, con `asc`) y los que no tienen fecha al final. */
export function expensesByDay(ex: Expense[], asc = false): { date?: string; items: Expense[] }[] {
  const groups = new Map<string, Expense[]>()
  for (const e of ex) {
    const k = e.date ?? ''
    groups.set(k, [...(groups.get(k) ?? []), e])
  }
  return [...groups].sort(([a], [b]) => (!a || !b ? b.localeCompare(a) : asc ? a.localeCompare(b) : b.localeCompare(a))).map(([date, items]) => ({ date: date || undefined, items }))
}

export function totalsByCat(ex: Expense[], currency: string): Record<string, number> {
  const out: Record<string, number> = {}
  for (const e of ex) if (e.currency === currency) out[e.cat] = (out[e.cat] ?? 0) + e.amount
  return out
}

/**
 * Cuentas claras entre quienes viajan: cada gasto pagado (no estimado) en una moneda se
 * divide por partes iguales entre los de `split` (sin definir = todos). Devuelve cuánto le
 * toca a cada uno recibir (+) o poner (−); incluye a quien ya no está en el viaje si quedó en un gasto.
 */
export function balances(ex: Expense[], currency: string, members: string[]): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(members.map((m) => [m, 0]))
  for (const e of ex) {
    if (e.planned || e.currency !== currency || !e.paidBy) continue
    const among = e.split?.length ? e.split : members
    if (!among.length) continue
    out[e.paidBy] = (out[e.paidBy] ?? 0) + e.amount
    for (const m of among) out[m] = (out[m] ?? 0) - e.amount / among.length
  }
  return out
}

/** Todos los que comparten gastos: miembros y personas agregadas a mano. */
export const payers = (t: Pick<Trip, 'members' | 'guests'>): string[] => [...t.members, ...(t.guests ?? []).map((g) => g.id)]

/** ¿Sale en algún gasto (pagó o se le eligió para dividir)? */
export const inExpenses = (t: Pick<Trip, 'expenses'>, id: string) => t.expenses.some((e) => e.paidBy === id || e.split?.includes(id))

/** La persona agregada a mano ya se unió: sus gastos pasan a ese miembro y deja de estar aparte. */
export function linkGuest(t: Trip, id: string, member: string): Trip {
  if (!t.guests?.some((g) => g.id === id) || !t.members.includes(member)) return t
  for (const e of t.expenses) {
    if (e.paidBy === id) e.paidBy = member
    if (e.split) e.split = [...new Set(e.split.map((x) => (x === id ? member : x)))]
  }
  if (t.closed) t.closed.who = [...new Set(t.closed.who.map((x) => (x === id ? member : x)))]
  t.guests = t.guests.filter((g) => g.id !== id)
  return t
}

export interface Transfer {
  from: string
  to: string
  amount: number
}

/**
 * Quién le paga a quién para quedar a paz y salvo, con pocos pagos: primero las parejas que
 * se cancelan exacto y luego quien más debe a quien más le deben. Se redondea a lo que se
 * puede pagar en la moneda (pesos enteros, centavos) sin que sobre ni falte nada.
 */
export function settle(bal: Record<string, number>, currency: string): Transfer[] {
  const unit = 10 ** decimals(currency)
  const xs = Object.entries(bal).map(([id, v]) => ({ id, n: Math.floor(v * unit), rest: v * unit - Math.floor(v * unit) }))
  // lo que se perdió al redondear hacia abajo vuelve a quienes más perdieron
  const missing = -xs.reduce((a, x) => a + x.n, 0)
  for (const x of [...xs].sort((a, b) => b.rest - a.rest).slice(0, Math.max(0, missing))) x.n++

  const out: Transfer[] = []
  for (;;) {
    const owes = xs.filter((x) => x.n < 0).sort((a, b) => a.n - b.n)
    const gets = xs.filter((x) => x.n > 0).sort((a, b) => b.n - a.n)
    if (!owes.length || !gets.length) return out
    const exact = owes.find((o) => gets.some((g) => g.n === -o.n))
    const from = exact ?? owes[0]
    const to = exact ? gets.find((g) => g.n === -exact.n)! : gets[0]
    const n = Math.min(-from.n, to.n)
    from.n += n
    to.n -= n
    out.push({ from: from.id, to: to.id, amount: n / unit })
  }
}

/** Gasto que entra en las cuentas: ya pagado y se sabe quién pagó. */
export const isCounted = (e: Expense) => !e.planned && !!e.paidBy && e.amount > 0

/** Todo lo que ha pagado cada persona, por moneda (sin estimados). */
export function paidBy(ex: Expense[]): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {}
  for (const e of ex) {
    if (!isCounted(e)) continue
    const p = (out[e.paidBy!] ??= {})
    p[e.currency] = (p[e.currency] ?? 0) + e.amount
  }
  return out
}

/** Cierra el paseo (si alguien ya lo cerró, queda ese cierre). */
export function closeTrip(t: Trip, by: string, at: string): Trip {
  t.closed ??= { at, by, who: payers(t) }
  return t
}

/** Propuesta de pagos, cada moneda por su lado (la del viaje primero). */
export function settlement(t: Trip): { currency: string; transfers: Transfer[] }[] {
  const who = t.closed?.who ?? payers(t)
  const currencies = [...new Set(t.expenses.filter(isCounted).map((e) => e.currency))]
  currencies.sort((a, b) => Number(b === t.currency) - Number(a === t.currency) || a.localeCompare(b))
  return currencies.map((currency) => ({ currency, transfers: settle(balances(t.expenses, currency, who), currency) }))
}

export type DayItem = { kind: 'stop'; s: Stop; i: number } | { kind: 'block'; b: Block }

/** Lo que se muestra de un evento, sea parada (`event`) o franja; undefined si es un lugar. */
export interface EventView {
  title: string
  icon?: string
  /** dónde es, si se dijo */
  where?: string
  /** para las distancias */
  place?: Place
  link?: string
  notes?: string
  options?: VoteOption[]
}

export function eventOf(x: DayItem): EventView | undefined {
  if (x.kind === 'stop' && !x.s.event) return undefined
  const { icon, link, notes } = x.kind === 'stop' ? x.s : x.b
  const p = x.kind === 'stop' ? x.s.place : x.b.place
  const title = x.kind === 'stop' ? x.s.place.name : x.b.title
  return {
    title,
    icon,
    link,
    notes,
    where: p && (p.name !== title ? p.name : p.address),
    place: p && !p.noLoc ? p : undefined,
    options: x.kind === 'block' && x.b.options?.length ? x.b.options : undefined,
  }
}

/** Evento sin sitio: no tiene foto ni sale en el mapa. */
export const isPlaceless = (s: Stop) => !!s.event && !!s.place.noLoc

/** Desayuno, descanso… tal cual la sugerencia, sin sitio ni datos: si su día desaparece no vale la pena guardarlo en Ideas. */
export const isRoutine = (s: Stop) => isPlaceless(s) && !s.notes && !s.link && BLOCK_PRESETS.some((p) => p.title === s.place.name)

/** Orden por hora: cada franja va antes del primer lugar con hora igual o posterior; las demás al final. */
function byTime(d: Day): DayItem[] {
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

export const itemId = (x: DayItem) => (x.kind === 'stop' ? x.s.id : x.b.id)

/**
 * Orden del día. Si el usuario ordenó a mano (`d.order`), se respeta; lo nuevo
 * se mete por hora (antes del primero que empiece después) o al final si no tiene hora.
 */
export function dayItems(d: Day): DayItem[] {
  const all = byTime(d)
  if (!d.order?.length) return all
  const pos = new Map(d.order.map((id, k) => [id, k]))
  const out = all.filter((x) => pos.has(itemId(x))).sort((a, b) => pos.get(itemId(a))! - pos.get(itemId(b))!)
  for (const x of all.filter((y) => !pos.has(itemId(y)))) {
    const m = toMin(itemStart(x))
    const k = m === undefined ? -1 : out.findIndex((y) => (toMin(itemStart(y)) ?? -1) > m)
    out.splice(k < 0 ? out.length : k, 0, x)
  }
  return out
}

/** "HH:MM" → minutos del día */
export const toMin = (h?: string) => (h && /^\d\d:\d\d$/.test(h) ? Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5)) : undefined)
/** minutos → "HH:MM" (se queda en el mismo día) */
export const fromMin = (m: number) => {
  const x = Math.max(0, Math.min(23 * 60 + 59, Math.round(m)))
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`
}
export const fmtDur = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`)

export const itemStart = (x: DayItem) => (x.kind === 'stop' ? x.s.time : x.b.from)

/** Duración definida, en minutos (datos viejos: fin−inicio en eventos, hasta−desde en franjas). */
export function itemDur(x: DayItem): number | undefined {
  if (x.kind === 'stop') {
    if (x.s.dur) return x.s.dur
    const a = toMin(x.s.time)
    const b = toMin(x.s.end)
    return a !== undefined && b !== undefined && b > a ? b - a : undefined
  }
  if (x.b.dur) return x.b.dur
  const a = toMin(x.b.from)
  const b = toMin(x.b.to)
  return a !== undefined && b !== undefined && b > a ? b - a : undefined
}

/** Duración que cuenta en el horario: la definida o un estimado según el tipo de lugar. */
export const durOf = (x: DayItem) => itemDur(x) ?? (x.kind === 'stop' ? durFor(x.s.place.kind) : 60)

/** Hora fija en minutos, si la tiene (los eventos con hora siempre son a hora fija). */
export function fixedAt(x: DayItem): number | undefined {
  if (x.kind === 'stop') return x.s.fixed || x.s.event ? toMin(x.s.time) : undefined
  return x.b.fixed ? toMin(x.b.from) : undefined
}

/** Minutos → "HH:MM" dando la vuelta a medianoche (un concierto que termina a la 01:00). */
export const clock = (m: number) => fromMin(((Math.round(m) % 1440) + 1440) % 1440)

const placeOf = (x: DayItem): Place | undefined => {
  const p = x.kind === 'stop' ? x.s.place : x.b.place
  return p && !p.noLoc ? p : undefined
}

export interface Planned {
  x: DayItem
  id: string
  /** minutos del día (puede pasar de 1440) */
  start: number
  end: number
  dur: number
  /** camino desde el lugar anterior */
  travel: number
  /** tiempo libre antes de algo con hora fija */
  gap: number
  fixed: boolean
  warn?: string
}

export interface DayPlan {
  /** a qué hora se arranca */
  start: number
  end: number
  items: Planned[]
  /** último día: camino al aeropuerto/terminal y a qué hora se llega */
  leave?: { travel: number; at: number; warn?: string }
}

type PlanTrip = Pick<Trip, 'base' | 'arrivePlace' | 'departPlace' | 'arriveTime' | 'departTime' | 'days'>

/** Hora de arranque. `old`: sale de las horas que se ponían a mano antes (la más temprana). */
function departure(t: PlanTrip, di: number, items: DayItem[]): { at: number; old: boolean } {
  const d = t.days[di]
  const arrive = di === 0 ? toMin(t.arriveTime) : undefined
  const own = toMin(d.start)
  if (own !== undefined) return { at: Math.max(own, arrive ?? 0), old: false }
  const from = dayStart(t, di)
  const first = items[0] && placeOf(items[0])
  const travel = from && first ? travelMin(from, first) : 0
  const stored = items
    .filter((x) => fixedAt(x) === undefined && !(x.kind === 'block' && x.b.dur))
    .map((x) => toMin(itemStart(x)))
    .filter((m) => m !== undefined)
  const old = stored.length > 0
  const fix = items[0] && fixedAt(items[0])
  const at = fix !== undefined ? fix - travel : old ? Math.min(...stored) - travel : (arrive ?? 9 * 60)
  return { at: Math.max(at, arrive ?? 0, 0), old }
}

/**
 * Horario del día: cada actividad solo tiene duración y empieza cuando termina la
 * anterior más el camino. Las de hora fija no se corren: antes queda tiempo libre o,
 * si no se alcanza a llegar, un aviso.
 */
export function dayPlan(t: PlanTrip, di: number): DayPlan {
  const list = dayItems(t.days[di])
  const start = departure(t, di, list).at
  let at = start
  let last = dayStart(t, di)
  const items = list.map((x, k): Planned => {
    const p = placeOf(x)
    const travel = p && last ? travelMin(last, p) : 0
    if (p) last = p
    const ready = at + travel
    const fix = fixedAt(x)
    const begin = fix ?? ready
    const dur = durOf(x)
    const warn =
      fix !== undefined && ready > fix
        ? `No alcanzas: llegarías a las ${clock(ready)} y es a las ${clock(fix)}`
        : begin >= 1440
          ? 'Queda después de medianoche: acorta algo o pásalo a otro día'
          : undefined
    at = begin + dur
    return { x, id: itemId(x), start: begin, end: at, dur, travel, gap: k > 0 ? Math.max(0, begin - ready) : 0, fixed: fix !== undefined, warn }
  })
  const plan: DayPlan = { start, end: at, items }
  if (di === t.days.length - 1 && t.departPlace && items.length) {
    const travel = last ? travelMin(last, t.departPlace) : 0
    const out = toMin(t.departTime)
    plan.leave = { travel, at: at + travel, warn: out !== undefined && at + travel > out ? `Llegarías a las ${clock(at + travel)} y sales a las ${t.departTime}` : undefined }
  }
  return plan
}

/** Antes de cambiar un día: deja escritos el orden y el arranque que se están viendo. */
function freeze(t: Trip, di: number) {
  const d = t.days[di]
  const items = dayItems(d)
  const dep = departure(t, di, items)
  if (dep.old) d.start = fromMin(dep.at)
  d.order = items.map(itemId)
}

/** Dónde está una parada o franja: día (-1 = ideas) y el elemento. */
export function findItem(t: Trip, id: string): { day: number; x: DayItem } | undefined {
  for (const [day, d] of t.days.entries()) {
    const x = dayItems(d).find((y) => itemId(y) === id)
    if (x) return { day, x }
  }
  const i = t.ideas.findIndex((s) => s.id === id)
  return i < 0 ? undefined : { day: -1, x: { kind: 'stop', s: t.ideas[i], i } }
}

/** Saca una parada o franja de donde esté. */
export function removeItem(t: Trip, id: string): Trip {
  const hit = findItem(t, id)
  if (!hit) return t
  if (hit.day < 0) {
    t.ideas = t.ideas.filter((s) => s.id !== id)
    return t
  }
  freeze(t, hit.day)
  const d = t.days[hit.day]
  d.stops = d.stops.filter((s) => s.id !== id)
  d.blocks = d.blocks?.filter((b) => b.id !== id)
  d.order = d.order!.filter((y) => y !== id)
  return t
}

/** Antes de cuál va algo nuevo: lo de hora fija, según su hora; lo demás al final, o en el hueco antes de un cierre a hora fija. */
function slot(t: Trip, di: number, x: DayItem): string | undefined {
  const { items } = dayPlan(t, di)
  const fix = fixedAt(x)
  if (fix !== undefined) return items.find((y) => y.start > fix)?.id
  const last = items[items.length - 1]
  if (!last?.fixed) return undefined
  const room = items.length > 1 ? last.gap : last.start - 9 * 60
  return room >= durOf(x) ? last.id : undefined
}

/**
 * Pone una parada o franja (nueva o que ya estaba) en un día, antes de `before`
 * (null = al final; sin decir = donde mejor quede). Día -1 = ideas (solo paradas).
 */
export function putItem(t: Trip, x: DayItem, day: number, before?: string | null): Trip {
  const id = itemId(x)
  // la hora solo se guarda si es fija; la duración se conserva
  if (x.kind === 'stop') {
    const dur = itemDur(x)
    const s: Stop = { ...x.s, dur, end: undefined, time: fixedAt(x) === undefined ? undefined : x.s.time }
    x = { ...x, s }
    if (day < 0) {
      removeItem(t, id)
      t.ideas.push(s)
      return t
    }
  } else {
    if (day < 0) return t
    x = { ...x, b: { ...x.b, dur: durOf(x), to: undefined } }
  }
  removeItem(t, id)
  freeze(t, day)
  const target = before === undefined ? slot(t, day, x) : before
  const d = t.days[day]
  if (x.kind === 'stop') d.stops.push(x.s)
  else d.blocks = [...(d.blocks ?? []), x.b]
  const k = target ? d.order!.indexOf(target) : -1
  d.order!.splice(k < 0 ? d.order!.length : k, 0, id)
  return t
}

/** Guarda cambios de una parada o franja: se queda en su puesto salvo que cambie de día o de hora fija. */
export function saveItem(t: Trip, x: DayItem, day: number): Trip {
  const id = itemId(x)
  const cur = findItem(t, id)
  const fix = fixedAt(x)
  if (!cur || cur.day !== day || (fix !== undefined && fix !== fixedAt(cur.x))) return putItem(t, x, day)
  if (day < 0) {
    t.ideas = t.ideas.map((s) => (s.id === id && x.kind === 'stop' ? x.s : s))
    return t
  }
  freeze(t, day)
  const order = t.days[day].order!
  return putItem(t, x, day, order[order.indexOf(id) + 1] ?? null)
}

/** Mueve a otro puesto o a otro día (arrastrar): queda antes de `before`, o al final con null. */
export function moveTo(t: Trip, id: string, day: number, before: string | null): Trip {
  const cur = findItem(t, id)
  return !cur || before === id ? t : putItem(t, cur.x, day, before)
}

/** Sube (-1) o baja (+1) un puesto dentro del día. */
export function moveItem(t: Trip, id: string, dir: -1 | 1): Trip {
  const cur = findItem(t, id)
  if (!cur || cur.day < 0) return t
  const ids = dayItems(t.days[cur.day]).map(itemId)
  const k = ids.indexOf(id) + dir
  if (k < 0 || k >= ids.length) return t
  return moveTo(t, id, cur.day, (dir < 0 ? ids[k] : ids[k + 1]) ?? null)
}

/** Cambia solo la duración; lo que sigue se corre. */
export function setDur(t: Trip, id: string, dur: number | undefined): Trip {
  const cur = findItem(t, id)
  if (!cur) return t
  return saveItem(t, cur.x.kind === 'stop' ? { ...cur.x, s: { ...cur.x.s, dur, end: undefined } } : { ...cur.x, b: { ...cur.x.b, dur: dur ?? 60 } }, cur.day)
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

/**
 * Pasa todo lo de un día (lugares, eventos, franjas, título y orden) a otro día.
 * `swap`: lo del otro día viene a este. `merge`: se suma a lo que ya tenga, intercalado según la hora que tenía cada cosa.
 */
export function moveDay(t: Trip, from: number, to: number, mode: 'swap' | 'merge'): Trip {
  const a = t.days[from]
  const b = t.days[to]
  if (!a || !b || from === to) return t
  const { date: da, ...ca } = a
  const { date: db, ...cb } = b
  if (mode === 'swap') {
    t.days[from] = { ...cb, date: da }
    t.days[to] = { ...ca, date: db }
    return t
  }
  const start = (di: number) => new Map(dayPlan(t, di).items.map((p) => [p.id, p.start]))
  const at = new Map([...start(to), ...start(from)])
  const busy = dayItems(b).length > 0
  freeze(t, from)
  freeze(t, to)
  if (!busy) b.start = a.start
  b.order = [...b.order!, ...a.order!].sort((x, y) => at.get(x)! - at.get(y)!)
  b.stops = [...b.stops, ...a.stops]
  if (a.blocks?.length) b.blocks = [...(b.blocks ?? []), ...a.blocks]
  b.title = b.title ?? a.title
  t.days[from] = { date: da, stops: [] }
  return t
}
