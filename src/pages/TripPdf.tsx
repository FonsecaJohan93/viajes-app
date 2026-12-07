import { useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import type { Block, Place, Stop, Trip } from '../types'
import { reloadTrip, useStore } from '../lib/store'
import { dayItems, dayStart, dayWarnings, fmtDay, fmtDur, fmtRange, fromMin, itemDur, toMin } from '../lib/trip'
import { fmtKm, km, travelHint } from '../lib/geo'
import { DAY_COLORS } from '../components/TripMap'

type From = { name: string; lat: number; lon: number; label?: string }

const range = (start?: string, dur?: number) => (start ? `${start}${dur ? `–${fromMin(toMin(start)! + dur)}` : ''}` : '')

function Leg({ from, to, color }: { from?: From; to: Place; color: string }) {
  if (!from || to.noLoc) return null
  const d = km(from, to)
  return (
    <div className="ml-[13px] border-l-2 border-dashed py-1 pl-5 text-xs text-slate-500" style={{ borderColor: `${color}55` }}>
      {from.label ? `${from.label} · ` : ''}
      {fmtKm(d)} · {travelHint(d)}
    </div>
  )
}

function BlockRow({ b, n, prev, color, warn }: { b: Block; n: number; prev?: From; color: string; warn?: string }) {
  return (
    <div className="break-inside-avoid">
      {b.place && <Leg from={prev} to={b.place} color={color} />}
      <div className="my-1.5 flex items-center gap-3">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-600">{n}</div>
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-slate-100 px-2.5 py-2 text-sm">
          <span className="shrink-0 text-base">{b.icon ?? '⏳'}</span>
          <span className="min-w-0 flex-1 text-slate-700">
            <span className="block">
              <span className="mr-1.5 font-medium text-slate-500">{range(b.from, itemDur({ kind: 'block', b }))}</span>
              {b.title}
            </span>
            {b.place && b.place.name !== b.title && <span className="block text-xs text-slate-500">📍 {b.place.name}</span>}
            {warn && <span className="block text-xs text-amber-700">⚠️ {warn}</span>}
          </span>
        </div>
      </div>
    </div>
  )
}

function StopRow({ s, n, color, prev, warn }: { s: Stop; n: number; color: string; prev?: From; warn?: string }) {
  return (
    <div className="break-inside-avoid">
      <Leg from={prev} to={s.place} color={color} />
      <div className="flex items-start gap-3 py-0.5">
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: color }}>
          {n}
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-medium leading-snug">
            {s.time && <span className="mr-1.5 text-accent">{range(s.time, itemDur({ kind: 'stop', s, i: 0 }))}</span>}
            {s.event && '🎟️ '}
            {s.place.name}
          </div>
          {s.event
            ? s.place.address && <div className="text-xs text-slate-500">📍 {s.place.address}</div>
            : s.place.kind && <div className="text-xs text-slate-500 first-letter:uppercase">{s.place.kind}</div>}
          {s.place.rating ? <div className="text-xs text-slate-500">⭐ {s.place.rating}</div> : null}
          {s.link && (
            <a href={s.link} target="_blank" rel="noreferrer" className="text-xs font-semibold text-accent">
              Boletas / info ↗
            </a>
          )}
          {!s.time && s.dur ? <div className="text-xs text-slate-500">⏱️ {fmtDur(s.dur)}</div> : null}
          {s.notes && <div className="mt-0.5 text-sm text-slate-600">📝 {s.notes}</div>}
          {warn && <div className="mt-0.5 text-xs text-amber-700">⚠️ {warn}</div>}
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
  const items = dayItems(d)
  const warns = dayWarnings(d)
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
      {items.map((x, k) => {
        const prev = last
        const id = x.kind === 'stop' ? x.s.id : x.b.id
        const nav = { n: k + 1, color, prev, warn: warns.get(id) }
        if (x.kind === 'block') {
          if (x.b.place) last = x.b.place
          return <BlockRow key={id} b={x.b} {...nav} />
        }
        if (!x.s.place.noLoc) last = x.s.place
        return <StopRow key={id} s={x.s} {...nav} />
      })}
      {lastDay && trip.departPlace && <Leg from={last} to={trip.departPlace} color={color} />}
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

  const stops = trip.days.reduce((s, d) => s + d.stops.length, 0)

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
                  <div className="font-medium">{s.place.name}</div>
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
