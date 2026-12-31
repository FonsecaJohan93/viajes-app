import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  balances,
  closeTrip,
  coordsFromText,
  clock,
  dayItems,
  dayPath,
  dayPlaces,
  dayPlan,
  eventOf,
  expensesByDay,
  findItem,
  itemId,
  linkGuest,
  paidBy,
  payers,
  moveDay,
  moveItem,
  moveTo,
  putItem,
  saveItem,
  setDur,
  settle,
  settlement,
  datesBetween,
  nameFromMapsUrl,
  syncDays,
} from './trip.ts'
import { km } from './geo.ts'
import { cleanTrip } from './clean.ts'
import { SAMPLE_TRIPS } from './seed.ts'
import type { Trip } from '../types.ts'

test('datesBetween incluye ida y regreso', () => {
  assert.deepEqual(datesBetween('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
})

test('syncDays manda a ideas las paradas de días que salen', () => {
  const stop = { id: 'a', place: { name: 'X', lat: 1, lon: 1 } }
  const r = syncDays({
    start: '2027-01-01',
    end: '2027-01-01',
    days: [
      { date: '2027-01-01', stops: [] },
      { date: '2027-01-02', stops: [stop] },
    ],
    ideas: [],
  })
  assert.equal(r.days.length, 1)
  assert.deepEqual(r.ideas, [stop])
})

test('syncDays: al mover el viaje a otras fechas, cada día conserva sus lugares', () => {
  const a = { id: 'a', place: { name: 'A', lat: 1, lon: 1 } }
  const b = { id: 'b', place: { name: 'B', lat: 1, lon: 1 } }
  const r = syncDays({
    start: '2027-02-10',
    end: '2027-02-11',
    days: [
      { date: '2027-01-04', title: 'Llegada', stops: [a] },
      { date: '2027-01-05', stops: [b] },
    ],
    ideas: [],
  })
  assert.deepEqual(
    r.days.map((d) => [d.date, d.title, d.stops.map((s) => s.id)]),
    [
      ['2027-02-10', 'Llegada', ['a']],
      ['2027-02-11', undefined, ['b']],
    ],
  )
  assert.equal(r.ideas.length, 0)
})

test('cleanTrip conserva la votación de una franja y quita votos repetidos', () => {
  const t = JSON.parse(JSON.stringify(SAMPLE_TRIPS[0]))
  t.days[0].blocks = [
    { id: 'b', title: 'Por decidir', from: '14:00', to: '16:00', options: [{ id: 'o', title: 'Termales', by: 'ana', votes: ['ana', 'ana', 'johan'] }, { title: '' }] },
  ]
  const c = cleanTrip(t)!
  assert.deepEqual(c.days[0].blocks![0].options, [{ id: 'o', title: 'Termales', by: 'ana', votes: ['ana', 'johan'] }])
})

test('dayPlaces: una franja con lugar entra en orden por hora; sin lugar no cuenta', () => {
  const st = (id: string, time?: string) => ({ id, time, place: { name: id, lat: 1, lon: 1 } })
  const day = {
    date: '2027-01-01',
    stops: [st('museo', '10:00'), st('parque', '15:00'), st('mirador')],
    blocks: [
      { id: 'a', title: 'Almuerzo', from: '12:00', place: { name: 'restaurante', lat: 1, lon: 1 } },
      { id: 'd', title: 'Desayuno', from: '08:00', place: { name: 'café', lat: 1, lon: 1 } },
      { id: 's', title: 'Siesta', from: '16:00' },
      { id: 'c', title: 'Cena', from: '20:00', place: { name: 'cena', lat: 1, lon: 1 } },
    ],
  }
  assert.deepEqual(
    dayPlaces(day).map((p) => p.name),
    ['café', 'museo', 'restaurante', 'parque', 'mirador', 'cena'],
  )
  const c = cleanTrip({ ...JSON.parse(JSON.stringify(SAMPLE_TRIPS[0])), days: [day] })!
  assert.equal(c.days[0].blocks![0].place?.name, 'restaurante')
})

test('coordsFromText y nameFromMapsUrl leen enlaces de Google Maps', () => {
  const long = 'https://www.google.com/maps/place/Teatro+Los+Fundadores/@5.0681,-75.5100,17z/data=!3m1!4b1!4m6!3m5!1s0x8e47!8m2!3d5.067923!4d-75.508912!16s'
  assert.deepEqual(coordsFromText(long), { lat: 5.067923, lon: -75.508912 })
  assert.equal(nameFromMapsUrl(long), 'Teatro Los Fundadores')
  assert.deepEqual(coordsFromText('https://maps.google.com/?q=5.07,-75.51'), { lat: 5.07, lon: -75.51 })
  assert.deepEqual(coordsFromText(' 5.0703, -75.5138 '), { lat: 5.0703, lon: -75.5138 })
  assert.equal(coordsFromText('https://maps.app.goo.gl/abc123'), null)
  assert.equal(nameFromMapsUrl('https://www.google.com/maps?q=Caf%C3%A9+de+la+esquina'), 'Café de la esquina')
})

test('dayPlaces ignora lugares sin ubicación', () => {
  const day = {
    date: '2027-01-01',
    stops: [
      { id: 'a', place: { name: 'A', lat: 1, lon: 1 } },
      { id: 'b', place: { name: 'B', lat: 0, lon: 0, noLoc: true } },
    ],
  }
  assert.deepEqual(
    dayPlaces(day).map((p) => p.name),
    ['A'],
  )
})

test('dayPath: Día 1 desde el aeropuerto, los demás desde el alojamiento, el último termina en la salida', () => {
  const P = (name: string) => ({ name, lat: 1, lon: 1 })
  const t = {
    base: P('casa'),
    arrivePlace: P('aeropuerto'),
    departPlace: P('aeropuerto2'),
    days: [
      { date: 'a', stops: [{ id: '1', place: P('x') }] },
      { date: 'b', stops: [{ id: '2', place: P('y') }] },
    ],
  }
  assert.deepEqual(
    dayPath(t, 0).map((p) => p.name),
    ['aeropuerto', 'x'],
  )
  assert.deepEqual(
    dayPath(t, 1).map((p) => p.name),
    ['casa', 'y', 'aeropuerto2'],
  )
})

const At = (name: string, lat = 1, lon = 1) => ({ name, lat, lon })
const mkTrip = (days: unknown[], extra = {}) => ({ days, ideas: [], ...extra }) as unknown as Trip
const times = (t: Trip, di = 0) => dayPlan(t, di).items.map((p) => `${p.id} ${clock(p.start)}-${clock(p.end)}`)

test('dayPlan: cada actividad empieza al terminar la anterior más el camino', () => {
  const far = At('B', 1.03, 1) // ~3,3 km: 8 + 6 min → 15
  const t = mkTrip([
    {
      date: 'a',
      start: '09:00',
      stops: [
        { id: 'a', place: At('A'), dur: 60 },
        { id: 'b', place: far, dur: 30 },
        { id: 'c', place: { ...far, noLoc: true }, dur: 45 },
      ],
      order: ['a', 'b', 'c'],
    },
  ])
  assert.deepEqual(times(t), ['a 09:00-10:00', 'b 10:15-10:45', 'c 10:45-11:30'])
  setDur(t, 'a', 120)
  assert.deepEqual(times(t), ['a 09:00-11:00', 'b 11:15-11:45', 'c 11:45-12:30'])
  // Día 1: no arranca antes de llegar, y cuenta el camino desde el aeropuerto
  Object.assign(t, { arriveTime: '10:00', arrivePlace: far })
  assert.equal(times(t)[0], 'a 10:15-12:15')
  // último día: avisa si no se alcanza a salir
  Object.assign(t, { departPlace: At('X'), departTime: '13:00' })
  assert.match(dayPlan(t, 0).leave!.warn!, /13:00/)
})

test('dayPlan: lo de hora fija no se corre; deja tiempo libre o avisa', () => {
  const t = mkTrip([
    {
      date: 'a',
      start: '18:00',
      stops: [
        { id: 'a', place: At('A'), dur: 60 },
        { id: 'show', place: At('S'), dur: 90, time: '20:00', event: true },
      ],
      order: ['a', 'show'],
    },
  ])
  assert.deepEqual(times(t), ['a 18:00-19:00', 'show 20:00-21:30'])
  assert.equal(dayPlan(t, 0).items[1].gap, 60)
  setDur(t, 'a', 150)
  assert.match(dayPlan(t, 0).items[1].warn!, /20:30.*20:00/)
  setDur(t, 'a', 30)
  // algo nuevo cabe en el hueco antes de la función
  putItem(t, { kind: 'stop', s: { id: 'n', place: At('N'), dur: 45 }, i: 0 }, 0)
  assert.deepEqual(times(t), ['a 18:00-18:30', 'n 18:30-19:15', 'show 20:00-21:30'])
  // quitarle la hora fija lo vuelve a encadenar en su puesto
  saveItem(t, { kind: 'stop', s: { id: 'show', place: At('S'), dur: 90 }, i: 0 }, 0)
  assert.equal(times(t)[2], 'show 19:15-20:45')
})

test('días de antes (con horas a mano): arrancan a la hora más temprana y no saltan al reordenar', () => {
  const t = mkTrip([
    {
      date: 'a',
      stops: [{ id: 'cat', place: At('Catedral'), time: '14:00', dur: 60 }],
      blocks: [
        { id: 'parchar', title: 'Parchar', from: '10:00', to: '12:00' },
        { id: 'alm', title: 'Almuerzo', from: '12:00', to: '13:30' },
      ],
    },
    { date: 'b', stops: [] },
  ])
  assert.deepEqual(times(t), ['parchar 10:00-12:00', 'alm 12:00-13:30', 'cat 13:30-14:30'])
  moveItem(t, 'parchar', 1)
  assert.deepEqual(times(t), ['alm 10:00-11:30', 'parchar 11:30-13:30', 'cat 13:30-14:30'])
  moveItem(t, 'cat', -1)
  assert.deepEqual(times(t), ['alm 10:00-11:30', 'cat 11:30-12:30', 'parchar 12:30-14:30'])
  moveTo(t, 'cat', 0, null)
  assert.deepEqual(dayItems(t.days[0]).map(itemId), ['alm', 'parchar', 'cat'])
  // a otro día, y sobrevive a la validación del servidor
  moveTo(t, 'parchar', 1, null)
  const c = cleanTrip({ ...JSON.parse(JSON.stringify(SAMPLE_TRIPS[0])), days: t.days.map((d, i) => ({ ...d, date: `2027-01-0${i + 1}` })) })!
  assert.deepEqual(times(c as Trip), ['alm 10:00-11:30', 'cat 11:30-12:30'])
  assert.deepEqual(times(c as Trip, 1), ['parchar 09:00-11:00'])
})

test('km Manizales–Cali ≈ 180 km', () => {
  const d = km({ lat: 5.0703, lon: -75.5138 }, { lat: 3.4516, lon: -76.532 })
  assert.ok(d > 170 && d < 220, String(d))
})

test('balances reparte por partes iguales', () => {
  const b = balances([{ id: '1', desc: 'x', amount: 100, currency: 'COP', cat: 'comida', paidBy: 'a' }], 'COP', ['a', 'b'])
  assert.deepEqual(b, { a: 50, b: -50 })
})

test('balances: un gasto puede dividirse solo entre algunos', () => {
  const g = { id: '1', desc: 'x', currency: 'COP', cat: 'comida' as const }
  // paga a: 90 entre todos, y 40 solo entre b y c
  const ex = [
    { ...g, amount: 90, paidBy: 'a' },
    { ...g, amount: 40, paidBy: 'a', split: ['b', 'c'] },
  ]
  assert.deepEqual(balances(ex, 'COP', ['a', 'b', 'c']), { a: 100, b: -50, c: -50 })
  // si c se va del viaje, su parte de ese gasto no se le carga a los demás
  assert.deepEqual(balances([ex[1]], 'COP', ['a', 'b']), { a: 40, b: -20, c: -20 })
  const c = cleanTrip({
    ...JSON.parse(JSON.stringify(SAMPLE_TRIPS[0])),
    expenses: [
      { ...ex[1], split: ['b', 'c', 'b', 3] },
      { ...ex[0], split: [] },
    ],
  })!
  assert.deepEqual(
    c.expenses.map((e) => e.split),
    [['b', 'c'], undefined],
  )
})

test('personas a mano: cuentan en los gastos y se unen a un miembro cuando entra', () => {
  const g = { id: '1', desc: 'x', currency: 'COP', cat: 'comida' as const, amount: 60 }
  const t = mkTrip([], {
    members: ['a', 'b'],
    guests: [{ id: 'g:1', name: 'Tía' }],
    expenses: [
      { ...g, paidBy: 'a' },
      { ...g, paidBy: 'g:1', split: ['b', 'g:1'] },
    ],
  })
  assert.deepEqual(balances(t.expenses, 'COP', payers(t)), { a: 40, b: -50, 'g:1': 10 })
  linkGuest(t, 'g:1', 'b')
  assert.deepEqual([t.guests, t.expenses[1].paidBy, t.expenses[1].split], [[], 'b', ['b']])
  assert.deepEqual(balances(t.expenses, 'COP', payers(t)), { a: 30, b: -30 })
  const c = cleanTrip({ ...JSON.parse(JSON.stringify(SAMPLE_TRIPS[0])), guests: [{ id: 'g:1', name: 'Tía' }, { id: 'a', name: 'Falso' }, { id: 'g:2' }] })!
  assert.deepEqual(c.guests, [{ id: 'g:1', name: 'Tía' }])
})

test('settle: pocos pagos, primero los que se cancelan exacto y sin que sobre nada', () => {
  assert.deepEqual(settle({ a: 70, b: 30, c: -70, d: -30 }, 'COP'), [
    { from: 'c', to: 'a', amount: 70 },
    { from: 'd', to: 'b', amount: 30 },
  ])
  assert.deepEqual(settle({ a: 0, b: 1e-12 }, 'USD'), [])
  for (const [cur, total] of [['COP', 67], ['USD', 66.67]] as const) {
    const p = settle({ a: 200 / 3, b: -100 / 3, c: -100 / 3 }, cur)
    assert.equal(p.length, 2)
    assert.ok(Math.abs(p.reduce((s, x) => s + x.amount, 0) - total) < 1e-9)
  }
})

test('paidBy: total pagado por persona y moneda, sin estimados', () => {
  const g = { id: '1', desc: 'x', currency: 'COP', cat: 'comida' as const, amount: 60 }
  const ex = [{ ...g, paidBy: 'a' }, { ...g, amount: 40, paidBy: 'a', split: ['b'] }, { ...g, currency: 'USD', amount: 5, paidBy: 'a' }, { ...g, paidBy: 'b', planned: true }, g]
  assert.deepEqual(paidBy(ex), { a: { COP: 100, USD: 5 } })
})

test('cerrar el paseo: propuesta por moneda, y quien se une después no cambia las cuentas', () => {
  const g = { id: '1', desc: 'x', currency: 'COP', cat: 'comida' as const, amount: 60 }
  const t = mkTrip([], {
    currency: 'COP',
    members: ['a', 'b'],
    guests: [{ id: 'g:1', name: 'Tía' }],
    expenses: [
      { ...g, currency: 'USD', amount: 10, paidBy: 'b', split: ['a', 'b'] },
      { ...g, paidBy: 'a' },
      { ...g, amount: 999, paidBy: 'a', planned: true },
    ],
  })
  closeTrip(t, 'a', '2027-01-05')
  closeTrip(t, 'b', '2027-01-06')
  assert.deepEqual(t.closed, { at: '2027-01-05', by: 'a', who: ['a', 'b', 'g:1'] })
  t.members.push('c')
  assert.deepEqual(settlement(t), [
    {
      currency: 'COP',
      transfers: [
        { from: 'b', to: 'a', amount: 20 },
        { from: 'g:1', to: 'a', amount: 20 },
      ],
    },
    { currency: 'USD', transfers: [{ from: 'a', to: 'b', amount: 5 }] },
  ])
  const base = JSON.parse(JSON.stringify(SAMPLE_TRIPS[0]))
  assert.deepEqual(cleanTrip({ ...base, closed: t.closed })!.closed, t.closed)
  assert.equal('closed' in cleanTrip({ ...base, closed: { at: 'x', who: [] } })!, false)
})

test('los 4 viajes de prueba pasan la validación y tienen un plan por día', () => {
  assert.equal(SAMPLE_TRIPS.length, 4)
  for (const t of SAMPLE_TRIPS) {
    const c = cleanTrip(JSON.parse(JSON.stringify(t)))
    assert.ok(c, t.name)
    assert.equal(c.days.length, datesBetween(t.start, t.end).length)
    assert.ok(
      c.days.every((d) => d.stops.length > 0),
      t.name,
    )
  }
})

test('moveDay intercambia o junta días sin cambiar las fechas', () => {
  const p = { name: 'X', lat: 1, lon: 1 }
  const mk = () =>
    ({
      days: [
        { date: '2027-02-04', title: 'Uno', stops: [{ id: 'a', place: p, time: '10:00' }], order: ['a'] },
        { date: '2027-02-05', stops: [{ id: 'b', place: p, time: '09:00' }], blocks: [{ id: 'k', title: 'Parchar', from: '15:00', to: '16:00' }] },
      ],
    }) as unknown as Trip
  const s = moveDay(mk(), 0, 1, 'swap')
  assert.deepEqual(
    s.days.map((d) => d.date),
    ['2027-02-04', '2027-02-05'],
  )
  assert.equal(s.days[0].stops[0].id, 'b')
  assert.equal(s.days[0].blocks?.[0].id, 'k')
  assert.equal(s.days[1].title, 'Uno')
  assert.deepEqual(s.days[1].order, ['a'])
  const m = moveDay(mk(), 0, 1, 'merge')
  assert.equal(m.days[0].stops.length, 0)
  assert.equal(m.days[0].title, undefined)
  assert.deepEqual(
    m.days[1].stops.map((x) => x.id),
    ['b', 'a'],
  )
  assert.equal(m.days[1].title, 'Uno')
  assert.deepEqual(m.days[1].order, ['b', 'a', 'k'])
})

test('evento: conserva icono al limpiar, y al ponerlo a votación queda en el mismo puesto', () => {
  const P = (name: string) => ({ name, lat: 1, lon: 1 })
  const t = {
    ...SAMPLE_TRIPS[0],
    start: '2027-01-01',
    end: '2027-01-01',
    ideas: [],
    days: [{ date: '2027-01-01', stops: [{ id: 'a', place: P('A') }, { id: 'e', place: { ...P('Siesta'), noLoc: true }, event: true, icon: '😴', dur: 60 }, { id: 'c', place: P('C') }] }],
  }
  const c = cleanTrip(t) as Trip
  assert.equal(c.days[0].stops[1].icon, '😴')
  saveItem(c, { kind: 'block', b: { id: 'e', title: 'Siesta', icon: '😴', from: '09:00', dur: 60, notes: 'n', link: 'https://x.co' } }, 0)
  assert.deepEqual(dayItems(c.days[0]).map(itemId), ['a', 'e', 'c'])
  assert.equal(c.days[0].stops.length, 2)
  const ev = eventOf(findItem(cleanTrip(c) as Trip, 'e')!.x)!
  assert.deepEqual([ev.title, ev.icon, ev.notes, ev.link], ['Siesta', '😴', 'n', 'https://x.co'])
})

test('syncDays: de los días que salen, un desayuno sin datos no va a Ideas; un evento propio sí', () => {
  const ev = (id: string, name: string, notes?: string) => ({ id, event: true, notes, place: { name, lat: 1, lon: 1, noLoc: true } })
  const r = syncDays({
    start: '2027-01-01',
    end: '2027-01-01',
    ideas: [],
    days: [
      { date: '2027-01-01', stops: [] },
      { date: '2027-01-02', stops: [ev('x', 'Desayuno'), ev('y', 'Concierto'), ev('z', 'Cena', 'donde Juan')] },
    ],
  })
  assert.deepEqual(r.ideas.map((s) => s.id), ['y', 'z'])
})

test('expensesByDay: agrupa por fecha, lo más reciente primero y sin fecha al final', () => {
  const e = (id: string, date?: string) => ({ id, desc: id, amount: 1, currency: 'COP', cat: 'otros' as const, date })
  const g = expensesByDay([e('a', '2026-12-28'), e('b'), e('c', '2026-12-29'), e('d', '2026-12-28')])
  assert.deepEqual(
    g.map((x) => [x.date, x.items.map((i) => i.id)]),
    [['2026-12-29', ['c']], ['2026-12-28', ['a', 'd']], [undefined, ['b']]],
  )
  assert.deepEqual(expensesByDay([]), [])
  // ascendente: solo cambia el orden de los días; "sin fecha" sigue al final y adentro queda igual
  const up = expensesByDay([e('a', '2026-12-28'), e('b'), e('c', '2026-12-29'), e('d', '2026-12-28')], true)
  assert.deepEqual(
    up.map((x) => [x.date, x.items.map((i) => i.id)]),
    [
      ['2026-12-28', ['a', 'd']],
      ['2026-12-29', ['c']],
      [undefined, ['b']],
    ],
  )
})
