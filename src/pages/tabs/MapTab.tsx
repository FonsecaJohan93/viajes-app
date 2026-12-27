import { useMemo, useState } from 'react'
import type { Place, Trip } from '../../types'
import { useStore } from '../../lib/store'
import * as api from '../../lib/api'
import { clock, dayPath, dayPlan, dayPlaces, fmtDay } from '../../lib/trip'
import { fmtKm, km } from '../../lib/geo'
import TripMap, { DAY_COLORS, type Pin } from '../../components/TripMap'
import { Button, Field, inputClass, Sheet } from '../../components/ui'
import { addStop } from './Itinerary'

/** Lugar marcado a mano en el mapa: se le pone nombre y se manda a un día o a ideas. */
function MarkSheet({ trip, place, day, onClose }: { trip: Trip; place: Place; day: number; onClose: () => void }) {
  const [name, setName] = useState(place.name)
  const [to, setTo] = useState(day)
  const save = () => {
    addStop(trip.id, to, { ...place, name: name.trim() || 'Lugar marcado', source: 'manual' })
    onClose()
  }
  return (
    <Sheet title="Agregar este punto" onClose={onClose}>
      <div className="space-y-4">
        <Field label="Nombre" hint={place.address}>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </Field>
        <Field label="¿Cuándo?">
          <select className={inputClass} value={to} onChange={(e) => setTo(Number(e.target.value))}>
            <option value={-1}>💡 Ideas (sin día)</option>
            {trip.days.map((d, i) => (
              <option key={d.date} value={i}>
                Día {i + 1} · {fmtDay(d.date)}
              </option>
            ))}
          </select>
        </Field>
        <Button className="w-full" disabled={!name.trim()} onClick={save}>
          Agregar
        </Button>
      </div>
    </Sheet>
  )
}

export default function MapTab({ trip }: { trip: Trip }) {
  const home = useStore((s) => s.profile?.home)
  const [day, setDay] = useState<number | 'all'>('all')
  const [ideas, setIdeas] = useState(true)
  const [showHome, setShowHome] = useState(false)
  const [marking, setMarking] = useState(false)
  const [mark, setMark] = useState<Place | null>(null)
  const [naming, setNaming] = useState(false)

  const onTap = async (p: { lat: number; lon: number }) => {
    setMark({ name: 'Buscando el nombre…', ...p })
    const found = await api.reversePlace(p).catch(() => null)
    setMark({ name: 'Lugar marcado', ...found, ...p })
    setNaming(true)
  }

  const pins = useMemo(() => {
    const out: Pin[] = []
    trip.days.forEach((_d, di) => {
      if (day !== 'all' && day !== di) return
      const color = DAY_COLORS[di % DAY_COLORS.length]
      // en el orden del día (franjas con lugar entre las paradas) para que la línea siga el recorrido
      dayPlan(trip, di).items.forEach(({ x, start }, k) => {
        if (x.kind === 'stop' && !x.s.place.noLoc) out.push({ ...x.s.place, label: `Día ${di + 1} · ${k + 1}. ${x.s.place.name}`, text: String(k + 1), color, group: `d${di}` })
        else if (x.kind === 'block' && x.b.place)
          out.push({ ...x.b.place, label: `Día ${di + 1} · ${clock(start)} ${x.b.icon ?? ''} ${x.b.title}`, text: x.b.icon ?? '⏳', color, group: `d${di}` })
      })
    })
    if (trip.base) out.push({ ...trip.base, label: `🛏️ ${trip.base.name}`, text: '🛏️', color: '#0f172a' })
    if (trip.arrivePlace) out.push({ ...trip.arrivePlace, label: `🛬 Llegada: ${trip.arrivePlace.name}`, text: '✈️', color: '#0f172a' })
    if (trip.departPlace && (trip.departPlace.lat !== trip.arrivePlace?.lat || trip.departPlace.lon !== trip.arrivePlace?.lon))
      out.push({ ...trip.departPlace, label: `🛫 Salida: ${trip.departPlace.name}`, text: '✈️', color: '#0f172a' })
    if (ideas) trip.ideas.filter((s) => !s.place.noLoc).forEach((s) => out.push({ ...s.place, label: `💡 ${s.place.name}`, text: '•', color: '#94a3b8' }))
    if (showHome && home) out.push({ ...home, label: `🏠 ${home.name}`, text: '⌂', color: '#0f172a' })
    if (mark) out.push({ ...mark, label: mark.name, text: '+', color: '#dc2626' })
    return out
  }, [trip, day, ideas, showHome, home, mark])

  // Total recorrido por día (en línea recta entre paradas)
  const dayKm = (di: number) => dayPath(trip, di).reduce((s, p, i, a) => (i ? s + km(a[i - 1], p) : 0), 0)

  return (
    <div className="space-y-3">
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
        <button onClick={() => setDay('all')} className={`shrink-0 rounded-full px-3 py-1.5 text-sm ${day === 'all' ? 'bg-slate-800 text-white' : 'bg-panel'}`}>
          Todo
        </button>
        {trip.days.map((d, di) => (
          <button
            key={d.date}
            onClick={() => setDay(di)}
            className="shrink-0 rounded-full px-3 py-1.5 text-sm"
            style={day === di ? { background: DAY_COLORS[di % DAY_COLORS.length], color: '#fff' } : { background: '#fff', boxShadow: '0 0 0 1px var(--color-line)' }}
          >
            Día {di + 1}
          </button>
        ))}
      </div>
      {marking ? (
        <div className="flex items-center gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-900">
          <span className="flex-1">📍 Toca el mapa donde está el lugar.</span>
          <button className="font-semibold" onClick={() => (setMarking(false), setMark(null))}>
            Cancelar
          </button>
        </div>
      ) : (
        <Button size="sm" variant="soft" onClick={() => setMarking(true)}>
          📍 Agregar un lugar en el mapa
        </Button>
      )}
      <TripMap pins={pins} center={trip.destination} className="h-[60dvh]" onTap={marking ? onTap : undefined} keepView={marking} />
      <div className="flex flex-wrap gap-4 text-sm text-slate-600">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={ideas} onChange={(e) => setIdeas(e.target.checked)} /> Ideas
        </label>
        {home && (
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={showHome} onChange={(e) => setShowHome(e.target.checked)} /> Mi origen
          </label>
        )}
      </div>
      {day !== 'all' && (
        <p className="text-sm text-slate-600">
          <b>{fmtDay(trip.days[day].date)}</b>: {dayPlaces(trip.days[day]).length} paradas · ~{fmtKm(dayKm(day))} de recorrido (línea recta)
        </p>
      )}
      {naming && mark && (
        <MarkSheet
          trip={trip}
          place={mark}
          day={day === 'all' ? -1 : day}
          onClose={() => {
            setNaming(false)
            setMark(null)
            setMarking(false)
          }}
        />
      )}
    </div>
  )
}
