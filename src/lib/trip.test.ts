import { test } from 'node:test'
import assert from 'node:assert/strict'
import { balances, coordsFromText, dayItems, dayPath, dayPlaces, dayWarnings, itemId, moveDay, moveItem, datesBetween, nameFromMapsUrl, syncDays } from './trip.ts'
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

test('moveItem: subir/bajar intercambia el orden y corre los horarios según la duración', () => {
  const P = (name: string) => ({ name, lat: 1, lon: 1 })
  const d = {
    date: 'a',
    stops: [{ id: 'cat', place: P('Catedral'), time: '14:00', dur: 60 }],
    blocks: [
      { id: 'parchar', title: 'Parchar', from: '10:00', to: '12:00' },
      { id: 'alm', title: 'Almuerzo', from: '12:00', to: '13:30' },
    ],
  } as any
  assert.deepEqual(dayItems(d).map(itemId), ['parchar', 'alm', 'cat'])
  moveItem(d, 'alm', -1) // almuerzo antes de parchar
  assert.deepEqual(dayItems(d).map(itemId), ['alm', 'parchar', 'cat'])
  assert.deepEqual([d.blocks[1].from, d.blocks[1].to, d.blocks[0].from, d.blocks[0].to], ['10:00', '11:30', '11:30', '13:30'])
  moveItem(d, 'cat', -1) // la catedral antes de parchar: toma las 11:30 y parchar empieza a las 12:30
  assert.deepEqual(dayItems(d).map(itemId), ['alm', 'cat', 'parchar'])
  assert.equal(d.stops[0].time, '11:30')
  assert.deepEqual([d.blocks[0].from, d.blocks[0].to], ['12:30', '14:30'])
  assert.equal(dayWarnings(d).size, 0)
  // algo nuevo con hora entra por hora aunque haya orden manual
  d.stops.push({ id: 'cafe', place: P('Café'), time: '12:00' })
  assert.deepEqual(dayItems(d).map(itemId), ['alm', 'cat', 'cafe', 'parchar'])
  assert.match(dayWarnings(d).get('cafe')!, /Catedral.*12:30/)
})

test('km Manizales–Cali ≈ 180 km', () => {
  const d = km({ lat: 5.0703, lon: -75.5138 }, { lat: 3.4516, lon: -76.532 })
  assert.ok(d > 170 && d < 220, String(d))
})

test('balances reparte por partes iguales', () => {
  const b = balances([{ id: '1', desc: 'x', amount: 100, currency: 'COP', cat: 'comida', paidBy: 'a' }], 'COP', ['a', 'b'])
  assert.deepEqual(b, { a: 50, b: -50 })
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
  assert.equal(m.days[1].order, undefined)
})
