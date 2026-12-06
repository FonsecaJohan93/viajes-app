import { test } from 'node:test'
import assert from 'node:assert/strict'
import { proposeDay } from './propose.ts'

const P = (name: string, lat: number, lon: number, kind?: string, rating?: number) => ({ name, lat, lon, kind, rating, ratings: 500 })
const center = { lat: 4.8143, lon: -75.6946 } // Pereira

test('proposeDay arma un recorrido con almuerzo y llega a tiempo al aeropuerto', () => {
  const r = proposeDay({
    candidates: [
      P('Plaza de Bolívar', 4.8143, -75.6946, 'Plaza', 4.7),
      P('Parque Olaya', 4.8093, -75.6962, 'Parque', 4.5),
      P('Bioparque Ukumarí', 4.802, -75.8093, 'Zoo', 4.6),
      P('Malo', 4.81, -75.69, 'Plaza', 3.2),
      P('Lejísimos', 6.25, -75.56, 'Museo', 4.9),
      P('Ya en el viaje', 4.811, -75.695, 'Museo', 4.8),
    ],
    restaurants: [P('Restaurante Bueno', 4.803, -75.8, 'Restaurante', 4.6), P('Restaurante Feo', 4.81, -75.69, 'Restaurante', 3.9)],
    center,
    start: { lat: 5.0686, lon: -75.5174 }, // Manizales
    end: { lat: 4.8125, lon: -75.7403 }, // Matecaña
    from: 8 * 60,
    until: 15 * 60 + 30,
    skip: new Set(['ya en el viaje']),
  })
  const names = r.map((x) => x.place.name)
  assert.ok(!names.includes('Malo') && !names.includes('Lejísimos') && !names.includes('Ya en el viaje') && !names.includes('Restaurante Feo'), names.join())
  assert.ok(names.includes('Restaurante Bueno'), names.join())
  for (let i = 1; i < r.length; i++) assert.ok(r[i].at >= r[i - 1].at + r[i - 1].dur, 'no se cruzan')
  const last = r[r.length - 1]
  assert.ok(last.at + last.dur <= 15 * 60 + 30, 'termina antes del tope')
  assert.ok(r[0].at >= 8 * 60 + 60, 'cuenta el viaje desde Manizales')
})

import { checkGoogleClaims, usernameFromEmail } from './account.ts'

test('Google: revisa emisor, cliente, vencimiento y correo; arma usuario desde el correo', () => {
  const ok = { iss: 'https://accounts.google.com', aud: 'cli', exp: Date.now() / 1000 + 60, email_verified: true, email: 'Johan.F+x@Gmail.com', sub: '123', name: 'Johan' }
  assert.deepEqual(checkGoogleClaims(ok, 'cli'), { sub: '123', email: 'johan.f+x@gmail.com', name: 'Johan' })
  assert.equal(checkGoogleClaims({ ...ok, aud: 'otro' }, 'cli'), null)
  assert.equal(checkGoogleClaims({ ...ok, email_verified: false }, 'cli'), null)
  assert.equal(checkGoogleClaims({ ...ok, exp: 1 }, 'cli'), null)
  assert.equal(
    usernameFromEmail('Johan.F+x@gmail.com', (u) => u === 'johan.f'),
    'johan.f2',
  )
})
