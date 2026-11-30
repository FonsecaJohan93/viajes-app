import { useState } from 'react'
import { Link } from 'react-router-dom'
import { createTrip, getState, useStore } from '../lib/store'
import { SAMPLE_TRIPS } from '../lib/seed'
import { daysUntil, fmtRange, tripStatus } from '../lib/trip'
import { fmtKm, km, travelHint } from '../lib/geo'
import type { Trip } from '../types'
import { Button, ErrorBox } from '../components/ui'

const GRADIENTS = ['from-cyan-700 to-teal-500', 'from-orange-600 to-amber-400', 'from-violet-700 to-fuchsia-500', 'from-emerald-700 to-lime-500', 'from-rose-700 to-orange-400']

function TripCard({ t, i }: { t: Trip; i: number }) {
  const home = useStore((s) => s.profile?.home)
  const status = tripStatus(t)
  const n = daysUntil(t.start)
  const stops = t.days.reduce((s, d) => s + d.stops.length, 0)
  const d = home ? km(home, t.destination) : null
  return (
    <Link to={`/viaje/${t.id}`} className="block overflow-hidden rounded-3xl bg-panel active:opacity-80">
      <div className={`bg-gradient-to-br ${GRADIENTS[i % GRADIENTS.length]} px-5 pb-4 pt-6 text-white`}>
        <div className="text-xs font-semibold uppercase tracking-wide opacity-80">
          {status === 'en-curso' ? '● En curso' : status === 'pasado' ? 'Ya pasó' : n === 0 ? 'Hoy' : `Faltan ${n} días`}
        </div>
        <div className="mt-1 text-xl font-bold leading-tight">{t.name}</div>
        <div className="text-sm opacity-90">{fmtRange(t.start, t.end)}</div>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 px-5 py-3 text-sm text-slate-600">
        <span>📍 {stops} lugares</span>
        <span>🗓️ {t.days.length} días</span>
        {d !== null && (
          <span>
            🏠 {fmtKm(d)} · {travelHint(d)}
          </span>
        )}
        {t.members.length > 1 && <span>👥 {t.members.length}</span>}
      </div>
    </Link>
  )
}

export default function Home() {
  const session = useStore((s) => s.session)!
  const tripsMap = useStore((s) => s.trips)
  const loaded = useStore((s) => s.loaded)
  const error = useStore((s) => s.error)
  const home = useStore((s) => s.profile?.home)
  const [busy, setBusy] = useState(false)
  const trips = Object.values(tripsMap).sort((a, b) => a.start.localeCompare(b.start))
  const upcoming = trips.filter((t) => tripStatus(t) !== 'pasado')
  const past = trips.filter((t) => tripStatus(t) === 'pasado')

  async function loadSamples() {
    setBusy(true)
    try {
      const have = new Set(Object.values(getState().trips).map((t) => t.name))
      for (const d of SAMPLE_TRIPS) if (!have.has(d.name)) await createTrip(d)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="px-4 pb-16 pt-5">
      <div className="mb-5 flex items-center gap-3">
        <div className="flex-1">
          <div className="text-sm text-slate-500">Hola, {session.name.split(' ')[0]}</div>
          <h1 className="text-2xl font-bold">Mis viajes</h1>
        </div>
        <Link to="/perfil" className="rounded-full bg-panel px-3 py-2 text-sm font-medium">
          👤 Perfil
        </Link>
      </div>

      {!home && (
        <Link to="/perfil" className="mb-4 block rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          🏠 <b>Pon tu lugar de origen</b> para ver a qué distancia queda cada viaje y cada primer paso. →
        </Link>
      )}
      {error && <div className="mb-4"><ErrorBox>{error}</ErrorBox></div>}

      <div className="space-y-4">
        {upcoming.map((t, i) => (
          <TripCard key={t.id} t={t} i={i} />
        ))}
      </div>

      {loaded && trips.length === 0 && (
        <div className="rounded-3xl bg-panel p-6 text-center">
          <div className="text-4xl">🧭</div>
          <h2 className="mt-2 text-lg font-semibold">Aún no tienes viajes</h2>
          <p className="mb-4 text-sm text-slate-600">Crea uno o carga el borrador de prueba: Manizales, Cali, Ciudad de México y St. Louis.</p>
          <Button onClick={loadSamples} disabled={busy} variant="soft" className="w-full">
            {busy ? 'Creando…' : 'Cargar los 4 viajes de prueba'}
          </Button>
        </div>
      )}

      <Link to="/nuevo" className="mt-4 block rounded-2xl border-2 border-dashed border-accent/40 py-4 text-center font-semibold text-accent active:bg-accent-soft">
        + Nuevo viaje
      </Link>

      {past.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 text-sm font-semibold uppercase tracking-wide text-slate-500">Viajes pasados</h2>
          <div className="space-y-4 opacity-80">
            {past.map((t, i) => (
              <TripCard key={t.id} t={t} i={i + 2} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}
