import { useMemo, useState } from 'react'
import type { Trip } from '../../types'
import { useStore } from '../../lib/store'
import { fmtDay } from '../../lib/trip'
import { fmtKm, km } from '../../lib/geo'
import TripMap, { DAY_COLORS, type Pin } from '../../components/TripMap'

export default function MapTab({ trip }: { trip: Trip }) {
  const home = useStore((s) => s.profile?.home)
  const [day, setDay] = useState<number | 'all'>('all')
  const [ideas, setIdeas] = useState(true)
  const [showHome, setShowHome] = useState(false)

  const pins = useMemo(() => {
    const out: Pin[] = []
    trip.days.forEach((d, di) => {
      if (day !== 'all' && day !== di) return
      d.stops.forEach((s, i) =>
        out.push({ ...s.place, label: `Día ${di + 1} · ${i + 1}. ${s.place.name}`, text: String(i + 1), color: DAY_COLORS[di % DAY_COLORS.length], group: `d${di}` }),
      )
    })
    if (ideas) trip.ideas.forEach((s) => out.push({ ...s.place, label: `💡 ${s.place.name}`, text: '•', color: '#94a3b8' }))
    if (showHome && home) out.push({ ...home, label: `🏠 ${home.name}`, text: '⌂', color: '#0f172a' })
    return out
  }, [trip, day, ideas, showHome, home])

  // Total recorrido por día (en línea recta entre paradas)
  const dayKm = (di: number) => trip.days[di].stops.reduce((s, st, i, a) => (i ? s + km(a[i - 1].place, st.place) : 0), 0)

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
      <TripMap pins={pins} center={trip.destination} className="h-[60dvh]" />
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
          <b>{fmtDay(trip.days[day].date)}</b>: {trip.days[day].stops.length} paradas · ~{fmtKm(dayKm(day))} de recorrido (línea recta)
        </p>
      )}
    </div>
  )
}
