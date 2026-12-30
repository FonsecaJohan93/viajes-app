import {
  EXPENSE_CATS,
  RES_TYPES,
  type Block,
  type CheckItem,
  type Closing,
  type VoteOption,
  type Day,
  type Expense,
  type Guest,
  type Place,
  type Reservation,
  type Stop,
  type TripDraft,
} from '../types.ts'

/** Valida lo que llega del cliente antes de guardarlo (lo usan las funciones). */

const str = (v: unknown, max = 200): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
const num = (v: unknown): number | undefined => (typeof v === 'number' && isFinite(v) ? v : undefined)
const date = (v: unknown): string | undefined => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 16) : undefined)
const hhmm = (v: unknown): string | undefined => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : undefined)
const mins = (v: unknown): number | undefined => {
  const n = num(v)
  return n !== undefined && n > 0 && n <= 1440 ? Math.round(n) : undefined
}
const id = (v: unknown) => str(v, 40) ?? Math.random().toString(36).slice(2, 10)
const arr = <T>(v: unknown, f: (x: unknown) => T | null, max = 300): T[] =>
  Array.isArray(v)
    ? v
        .slice(0, max)
        .map(f)
        .filter((x): x is T => x !== null)
    : []
const strip = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

export function cleanPlace(v: unknown): Place | null {
  const p = v as Record<string, unknown> | null
  const lat = num(p?.lat)
  const lon = num(p?.lon)
  const name = str(p?.name, 120)
  if (!p || lat === undefined || lon === undefined || !name || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null
  const src = p.source
  return strip({
    name,
    lat,
    lon,
    address: str(p.address, 200),
    kind: str(p.kind, 60),
    rating: num(p.rating),
    ratings: num(p.ratings),
    summary: str(p.summary, 600),
    photo: str(p.photo, 600),
    url: str(p.url, 600),
    source: (['google', 'osm', 'wiki', 'manual'] as const).find((s) => s === src),
    noLoc: p.noLoc === true || undefined,
  })
}

function cleanOption(v: unknown): VoteOption | null {
  const o = v as Record<string, unknown> | null
  const title = str(o?.title, 80)
  if (!o || !title) return null
  const votes = [...new Set(arr(o.votes, (x) => str(x, 40) ?? null, 50))]
  return strip({ id: id(o.id), title, place: cleanPlace(o.place) ?? undefined, by: str(o.by, 40), votes })
}

const url = (v: unknown): string | undefined => {
  const u = str(v, 600)
  return u && /^https?:\/\//.test(u) ? u : undefined
}

function cleanBlock(v: unknown): Block | null {
  const b = v as Record<string, unknown> | null
  const title = str(b?.title, 120)
  const from = hhmm(b?.from)
  if (!b || !title || !from) return null
  const options = arr(b.options, cleanOption, 20)
  return strip({
    id: id(b.id),
    title,
    icon: str(b.icon, 8),
    from,
    to: hhmm(b.to),
    dur: mins(b.dur),
    fixed: b.fixed === true || undefined,
    place: cleanPlace(b.place) ?? undefined,
    link: url(b.link),
    notes: str(b.notes, 1000),
    options: options.length ? options : undefined,
  })
}

function cleanStop(v: unknown): Stop | null {
  const s = v as Record<string, unknown> | null
  const place = cleanPlace(s?.place)
  if (!s || !place) return null
  return strip({
    id: id(s.id),
    place,
    time: str(s.time, 5),
    end: hhmm(s.end),
    dur: mins(s.dur),
    fixed: s.fixed === true || undefined,
    event: s.event === true || undefined,
    icon: str(s.icon, 8),
    link: url(s.link),
    notes: str(s.notes, 1000),
    done: s.done === true || undefined,
  })
}

function cleanDay(v: unknown): Day | null {
  const d = v as Record<string, unknown> | null
  const dt = date(d?.date)
  if (!d || !dt) return null
  const blocks = arr(d.blocks, cleanBlock, 30)
  const order = arr(d.order, (x) => str(x, 40) ?? null, 120)
  return strip({
    date: dt.slice(0, 10),
    title: str(d.title, 80),
    start: hhmm(d.start),
    stops: arr(d.stops, cleanStop, 60),
    blocks: blocks.length ? blocks : undefined,
    order: order.length ? order : undefined,
  })
}

function cleanExpense(v: unknown): Expense | null {
  const e = v as Record<string, unknown> | null
  const amount = num(e?.amount)
  if (!e || amount === undefined) return null
  const split = [...new Set(arr(e.split, (x) => str(x, 40) ?? null, 50))]
  const cat = EXPENSE_CATS.includes(e.cat as never) ? (e.cat as Expense['cat']) : 'otros'
  return strip({
    id: id(e.id),
    desc: str(e.desc, 120) ?? 'Gasto',
    amount,
    currency: str(e.currency, 3)?.toUpperCase() ?? 'USD',
    cat,
    paidBy: str(e.paidBy, 40),
    split: split.length ? split : undefined,
    date: date(e.date)?.slice(0, 10),
    planned: e.planned === true || undefined,
  })
}

function cleanGuest(v: unknown): Guest | null {
  const g = v as Record<string, unknown> | null
  const name = str(g?.name, 40)
  const gid = str(g?.id, 40)
  return name && gid?.startsWith('g:') ? { id: gid, name } : null
}

function cleanClosing(v: unknown): Closing | undefined {
  const c = v as Record<string, unknown> | null
  const at = date(c?.at)?.slice(0, 10)
  const who = [...new Set(arr(c?.who, (x) => str(x, 40) ?? null))]
  return c && at && who.length ? strip({ at, by: str(c.by, 40), who }) : undefined
}

function cleanRes(v: unknown): Reservation | null {
  const r = v as Record<string, unknown> | null
  const title = str(r?.title, 120)
  if (!r || !title) return null
  return strip({
    id: id(r.id),
    type: RES_TYPES.includes(r.type as never) ? (r.type as Reservation['type']) : 'otro',
    title,
    start: date(r.start),
    end: date(r.end),
    code: str(r.code, 60),
    notes: str(r.notes, 1000),
    place: cleanPlace(r.place) ?? undefined,
  })
}

function cleanCheck(v: unknown): CheckItem | null {
  const c = v as Record<string, unknown> | null
  const text = str(c?.text, 160)
  if (!c || !text) return null
  return strip({ id: id(c.id), text, done: c.done === true, group: str(c.group, 40) })
}

export function cleanTrip(v: unknown): TripDraft | null {
  const t = v as Record<string, unknown> | null
  const name = str(t?.name, 80)
  const destination = cleanPlace(t?.destination)
  const start = date(t?.start)?.slice(0, 10)
  const end = date(t?.end)?.slice(0, 10)
  if (!t || !name || !destination || !start || !end) return null
  return strip({
    name,
    destination,
    start,
    end: end < start ? start : end,
    arriveTime: hhmm(t.arriveTime),
    departTime: hhmm(t.departTime),
    currency: str(t.currency, 3)?.toUpperCase() ?? 'USD',
    budget: num(t.budget),
    cover: str(t.cover, 600),
    notes: str(t.notes, 4000),
    base: cleanPlace(t.base) ?? undefined,
    arrivePlace: cleanPlace(t.arrivePlace) ?? undefined,
    departPlace: cleanPlace(t.departPlace) ?? undefined,
    days: arr(t.days, cleanDay, 120),
    ideas: arr(t.ideas, cleanStop, 200),
    expenses: arr(t.expenses, cleanExpense, 1000),
    guests: arr(t.guests, cleanGuest, 30),
    closed: cleanClosing(t.closed),
    reservations: arr(t.reservations, cleanRes, 200),
    checklist: arr(t.checklist, cleanCheck, 300),
  })
}
