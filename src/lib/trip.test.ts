import { test } from 'node:test'
import assert from 'node:assert/strict'
import { balances, datesBetween, syncDays } from './trip.ts'
import { km } from './geo.ts'
import { cleanTrip } from './clean.ts'
import { SAMPLE_TRIPS } from './seed.ts'

test('datesBetween incluye ida y regreso', () => {
  assert.deepEqual(datesBetween('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
})

test('syncDays manda a ideas las paradas de días que salen', () => {
  const stop = { id: 'a', place: { name: 'X', lat: 1, lon: 1 } }
  const r = syncDays({ start: '2027-01-01', end: '2027-01-01', days: [{ date: '2027-01-01', stops: [] }, { date: '2027-01-02', stops: [stop] }], ideas: [] })
  assert.equal(r.days.length, 1)
  assert.deepEqual(r.ideas, [stop])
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
    assert.ok(c.days.every((d) => d.stops.length > 0), t.name)
  }
})
