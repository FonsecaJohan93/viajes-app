import { useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import type { Place, Stop, Trip } from '../types'
import { reloadTrip, useStore } from '../lib/store'
import { clock, dayPlan, dayStart, eventOf, fmtDay, fmtDur, fmtRange, isPlaceless, type EventView, type Planned } from '../lib/trip'
import Leg, { type From } from '../components/Leg'
import { DAY_COLORS } from '../components/TripMap'

const span = (p: Planned) => `${clock(p.start)}–${clock(p.end)}`

function EventRow({ ev, p, n, prev, color }: { ev: EventView; p: Planned; n: number; prev?: From; color: string }) {
  return (
    <div className="break-inside-avoid">
      <Leg from={prev} to={ev.place} color={color} gap={p.gap} />
      <div className="my-1.5 flex items-center gap-3">
        <div
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${ev.place ? 'text-white' : 'bg-slate-200 text-slate-600'}`}
          style={ev.place && { background: color }}
        >
          {n}
        </div>
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-slate-100 px-2.5 py-2 text-sm">
          {ev.icon && <span className="shrink-0 text-base">{ev.icon}</span>}
          <span className="min-w-0 flex-1 text-slate-700">
            <span className="block">
              <span className="mr-1.5 font-medium text-slate-500">{span(p)}</span>
              {ev.title}
            </span>
            {ev.where && <span className="block text-xs text-slate-500">📍 {ev.where}</span>}
            {ev.link && (
              <a href={ev.link} target="_blank" rel="noreferrer" className="text-xs font-semibold text-accent">
                Boletas / info ↗
              </a>
            )}
            {ev.notes && <span className="block text-slate-600">📝 {ev.notes}</span>}
            {p.warn && <span className="block text-xs text-amber-700">⚠️ {p.warn}</span>}
          </span>
          {ev.place?.photo && <img src={ev.place.photo} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" onError={(e) => (e.currentTarget.style.display = 'none')} />}
        </div>
      </div>
    </div>
  )
}

function StopRow({ s, p, n, color, prev }: { s: Stop; p: Planned; n: number; color: string; prev?: From }) {
  return (
    <div className="break-inside-avoid">
      <Leg from={prev} to={s.place} color={color} gap={p.gap} />
      <div className="flex items-start gap-3 py-0.5">
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: color }}>
          {n}
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-medium leading-snug">
            <span className="mr-1.5 text-accent">{span(p)}</span>
            {s.place.name}
          </div>
          {s.place.kind && <div className="text-xs text-slate-500 first-letter:uppercase">{s.place.kind}</div>}
          {s.place.rating ? <div className="text-xs text-slate-500">⭐ {s.place.rating}</div> : null}
          {s.link && (
            <a href={s.link} target="_blank" rel="noreferrer" className="text-xs font-semibold text-accent">
              Boletas / info ↗
            </a>
          )}
          <div className="text-xs text-slate-500">⏱️ {fmtDur(p.dur)}</div>
          {s.notes && <div className="mt-0.5 text-sm text-slate-600">📝 {s.notes}</div>}
          {p.warn && <div className="mt-0.5 text-xs text-amber-700">⚠️ {p.warn}</div>}
        </div>
        {s.place.photo && <img src={s.place.photo} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" onError={(e) => (e.currentTarget.style.display = 'none')} />}
      </div>
    </div>
  )
}

function Day({ trip, di, home }: { trip: Trip; di: number; home?: Place }) {
  const d = trip.days[di]
  const color = DAY_COLORS[di % DAY_COLORS.length]
  const start = dayStart(trip, di)
  const lastDay = di === trip.days.length - 1
  const plan = dayPlan(trip, di)
  const items = plan.items
  let last: From | undefined = start
    ? { ...start, label: di === 0 ? `🛬 desde ${start.name}` : '🛏️ desde el alojamiento' }
    : di === 0 && home
      ? { ...home, label: '🏠 desde tu origen' }
      : undefined
  return (
    <section className="rounded-2xl bg-panel p-4">
      <div className="mb-3 flex items-baseline gap-2 break-after-avoid">
        <span className="rounded-md px-1.5 py-0.5 text-xs font-bold text-white" style={{ background: color }}>
          Día {di + 1}
        </span>
        <span className="text-sm font-semibold first-letter:uppercase">{fmtDay(d.date)}</span>
        {d.title && <span className="min-w-0 flex-1 truncate text-sm text-slate-500">{d.title}</span>}
      </div>
      {di === 0 && (trip.arriveTime || trip.arrivePlace) && (
        <p className="mb-2 text-sm text-slate-600">
          🛬 Llegas
          {trip.arriveTime && (
            <>
              {' '}
              a las <b>{trip.arriveTime}</b>
            </>
          )}
          {trip.arrivePlace && (
            <>
              {' '}
              a <b>{trip.arrivePlace.name}</b>
            </>
          )}
        </p>
      )}
      {items.length === 0 && <p className="mb-2 text-sm text-slate-400">Día libre.</p>}
      {items.length > 0 && (
        <p className="mb-2 text-sm text-slate-600">
          ⏰ {start ? 'Sales a las' : 'Empiezas a las'} <b>{clock(plan.start)}</b>
        </p>
      )}
      {items.map((p, k) => {
        const { x, id } = p
        const prev = last
        const nav = { p, n: k + 1, color, prev }
        const ev = eventOf(x)
        if (ev) {
          if (ev.place) last = ev.place
          return <EventRow key={id} ev={ev} {...nav} />
        }
        if (x.kind !== 'stop') return null
        if (!x.s.place.noLoc) last = x.s.place
        return <StopRow key={id} s={x.s} {...nav} />
      })}
      {lastDay && trip.departPlace && <Leg from={last} to={trip.departPlace} color={color} />}
      {plan.leave?.warn && <p className="mt-1 text-xs text-amber-700">⚠️ {plan.leave.warn}</p>}
      {lastDay && (trip.departTime || trip.departPlace) && (
        <p className="mt-2 text-sm text-slate-600">
          🛫 Sales
          {trip.departTime && (
            <>
              {' '}
              a las <b>{trip.departTime}</b>
            </>
          )}
          {trip.departPlace && (
            <>
              {' '}
              desde <b>{trip.departPlace.name}</b>
            </>
          )}
        </p>
      )}
    </section>
  )
}

/** El itinerario completo en una sola página, lista para "Guardar como PDF" desde el celular. */
export default function TripPdf() {
  const { id } = useParams()
  const trip = useStore((s) => s.trips[id!])
  const loaded = useStore((s) => s.loaded)
  const home = useStore((s) => s.profile?.home)
  const [ideas, setIdeas] = useState(false)

  useEffect(() => {
    if (id) void reloadTrip(id)
  }, [id])
  // el nombre del archivo PDF sale del título de la página
  useEffect(() => {
    if (!trip) return
    const old = document.title
    document.title = `${trip.name} · Itinerario`
    return () => {
      document.title = old
    }
  }, [trip?.name])

  if (!trip) return loaded ? <Navigate to="/" replace /> : <p className="p-6 text-slate-500">Cargando…</p>

  const stops = trip.days.reduce((s, d) => s + d.stops.filter((x) => !isPlaceless(x)).length, 0)

  return (
    <div className="pdf">
      <div className="no-print sticky top-0 z-[500] flex items-center gap-2 border-b border-line bg-ink/90 px-4 py-3 backdrop-blur">
        <Link to={`/viaje/${trip.id}/itinerario`} replace className="rounded-full px-2 py-1 text-sm font-semibold text-slate-600 active:bg-black/5">
          ← Volver
        </Link>
        <label className="ml-auto flex items-center gap-1.5 text-sm text-slate-600">
          <input type="checkbox" checked={ideas} onChange={(e) => setIdeas(e.target.checked)} />
          Ideas
        </label>
        <button onClick={() => window.print()} className="rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-white active:brightness-95">
          📄 Guardar PDF
        </button>
      </div>
      <p className="no-print px-4 pt-3 text-xs text-slate-500">
        En el celular: “Guardar PDF” → en la ventana de imprimir, comparte o guarda como PDF (iPhone: toca Compartir/Opciones → Guardar en Archivos).
      </p>

      <div className="space-y-4 px-4 pb-10 pt-4">
        <header className="overflow-hidden rounded-3xl bg-panel">
          <div className="bg-gradient-to-br from-cyan-700 to-teal-500 px-5 pb-5 pt-6 text-white">
            <div className="text-xs font-semibold uppercase tracking-wide opacity-80">Itinerario</div>
            <h1 className="mt-1 text-2xl font-bold leading-tight">{trip.name}</h1>
            <div className="text-sm opacity-90">{fmtRange(trip.start, trip.end)}</div>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 px-5 py-3 text-sm text-slate-600">
            <span>🗓️ {trip.days.length} días</span>
            <span>📍 {stops} lugares</span>
            {trip.members.length > 1 && <span>👥 {trip.members.length} viajeros</span>}
          </div>
        </header>

        <div className="rounded-2xl bg-panel px-4 py-3 text-sm">
          <div>
            🛬 Llegada: <b>{fmtDay(trip.start)}</b>
            {trip.arriveTime ? ` · ${trip.arriveTime}` : ''}
            {trip.arrivePlace ? ` · ${trip.arrivePlace.name}` : ''}
          </div>
          <div>
            🛫 Salida: <b>{fmtDay(trip.end)}</b>
            {trip.departTime ? ` · ${trip.departTime}` : ''}
            {trip.departPlace ? ` · ${trip.departPlace.name}` : ''}
          </div>
          {trip.base && (
            <div className="mt-1">
              🛏️ Te quedas en <b>{trip.base.name}</b>
              {trip.base.address && <span className="block text-xs text-slate-500">{trip.base.address}</span>}
            </div>
          )}
        </div>
        {trip.notes && <p className="rounded-2xl bg-panel px-4 py-3 text-sm text-slate-600">📝 {trip.notes}</p>}

        {trip.days.map((_, di) => (
          <Day key={di} trip={trip} di={di} home={home} />
        ))}

        {ideas && trip.ideas.length > 0 && (
          <section className="rounded-2xl border border-dashed border-line p-4">
            <h2 className="mb-2 font-semibold">💡 Ideas sin día ({trip.ideas.length})</h2>
            <ul className="divide-y divide-line">
              {trip.ideas.map((s) => (
                <li key={s.id} className="break-inside-avoid py-2">
                  <div className="font-medium">
                    {s.icon} {s.place.name}
                  </div>
                  <div className="text-xs text-slate-500">
                    {s.place.kind}
                    {s.notes ? ` · ${s.notes}` : ''}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="text-center text-xs text-slate-400">Hecho con Rumbo · rumbo-viajes-johan.netlify.app</p>
      </div>
    </div>
  )
}
