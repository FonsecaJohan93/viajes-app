import { useEffect } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { reloadTrip, useStore } from '../lib/store'
import { daysUntil, fmtRange, tripStatus } from '../lib/trip'
import { fmtKm, km, travelHint } from '../lib/geo'
import { Header } from '../components/ui'
import Itinerary from './tabs/Itinerary'
import MapTab from './tabs/MapTab'
import Feed from './tabs/Feed'
import Explore from './tabs/Explore'
import Budget from './tabs/Budget'
import Bookings from './tabs/Bookings'
import Checklist from './tabs/Checklist'
import Group from './tabs/Group'

const TABS = [
  ['itinerario', '🗓️ Itinerario'],
  ['fotos', '📸 Bio'],
  ['mapa', '🗺️ Mapa'],
  ['explorar', '✨ Explorar'],
  ['gastos', '💰 Gastos'],
  ['reservas', '🎫 Reservas'],
  ['lista', '✅ Lista'],
  ['grupo', '👥 Grupo'],
] as const
export type Tab = (typeof TABS)[number][0]

export default function TripPage() {
  const { id, tab = 'itinerario' } = useParams()
  const trip = useStore((s) => s.trips[id!])
  const loaded = useStore((s) => s.loaded)
  const home = useStore((s) => s.profile?.home)
  const saving = useStore((s) => s.saving)
  const error = useStore((s) => s.error)

  // Al abrir y al volver a la app: traer lo que hayan cambiado los demás
  useEffect(() => {
    if (!id) return
    void reloadTrip(id)
    const vis = () => document.visibilityState === 'visible' && void reloadTrip(id)
    document.addEventListener('visibilitychange', vis)
    return () => document.removeEventListener('visibilitychange', vis)
  }, [id])

  if (!trip) return loaded ? <Navigate to="/" replace /> : <p className="p-6 text-slate-500">Cargando…</p>

  const d = home ? km(home, trip.destination) : null
  const n = daysUntil(trip.start)
  const status = tripStatus(trip)

  return (
    <>
      <Header
        title={trip.name}
        sub={`${fmtRange(trip.start, trip.end)}${status === 'proximo' ? ` · faltan ${n} días` : status === 'en-curso' ? ' · en curso' : ''}`}
        menu={{ current: trip.id, tab }}
        actions={
          <>
            <span className="text-xs text-slate-400" aria-live="polite">
              {saving ? 'Guardando…' : ''}
            </span>
            <Link
              to={`/viaje/${trip.id}/grupo`}
              replace
              className="flex items-center gap-1 rounded-full bg-accent-soft px-3 py-1.5 text-sm font-semibold text-accent active:brightness-95"
            >
              👥 {trip.members.length > 1 ? trip.members.length : 'Invitar'}
            </Link>
          </>
        }
      />
      <nav className="no-scrollbar sticky top-[57px] z-[400] flex gap-1 overflow-x-auto border-b border-line bg-ink/95 px-3 py-2 backdrop-blur">
        {TABS.map(([k, label]) => (
          <Link
            key={k}
            to={`/viaje/${trip.id}/${k}`}
            replace
            className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ${tab === k ? 'bg-accent text-white' : 'text-slate-600 active:bg-black/5'}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      {d !== null && tab === 'itinerario' && (
        <div className="mx-4 mt-4 rounded-2xl bg-accent-soft px-4 py-3 text-sm text-cyan-950">
          🏠 Desde <b>{home!.name.split(',')[0]}</b> hasta {trip.destination.name.split(',')[0]}: <b>{fmtKm(d)}</b> en línea recta · {travelHint(d)}
        </div>
      )}
      {error && <p className="mx-4 mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{error}</p>}
      <div className="px-4 pb-24 pt-4">
        {tab === 'itinerario' && <Itinerary trip={trip} />}
        {tab === 'fotos' && <Feed trip={trip} />}
        {tab === 'mapa' && <MapTab trip={trip} />}
        {tab === 'explorar' && <Explore trip={trip} />}
        {tab === 'gastos' && <Budget trip={trip} />}
        {tab === 'reservas' && <Bookings trip={trip} />}
        {tab === 'lista' && <Checklist trip={trip} />}
        {tab === 'grupo' && <Group trip={trip} />}
      </div>
    </>
  )
}
