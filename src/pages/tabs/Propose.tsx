import { useState } from 'react'
import type { Place, Trip } from '../../types'
import * as api from '../../lib/api'
import { updateTrip } from '../../lib/store'
import { clock, dayPath, dayPlan, dayStart, fmtDay, fmtDur, fromMin, isRoutine, putItem, removeItem, toMin, uid } from '../../lib/trip'
import { proposeDay, type ProposedStop } from '../../lib/propose'
import LocationPicker from '../../components/LocationPicker'
import { Button, ErrorBox, Field, inputClass, Sheet } from '../../components/ui'

/** "✨ Proponer día": arma un plan con las atracciones mejor calificadas de una ciudad o zona. */
export default function ProposeSheet({ trip, day, onClose }: { trip: Trip; day: number; onClose: () => void }) {
  const d = trip.days[day]
  const last = day === trip.days.length - 1
  const leave = last && trip.departTime ? toMin(trip.departTime)! - 120 : undefined
  const [where, setWhere] = useState<Place | undefined>(trip.destination)
  const [from, setFrom] = useState(day === 0 && trip.arriveTime ? fromMin(toMin(trip.arriveTime)! + 60) : '08:30')
  const [until, setUntil] = useState(leave ? fromMin(leave) : '19:00')
  // lo que vale la pena guardar en Ideas (un desayuno sin datos no)
  const own = d.stops.filter((s) => !isRoutine(s)).length
  const [replace, setReplace] = useState(own > 0)
  const [data, setData] = useState<{ places: Place[]; eats: Place[]; google: boolean } | null>(null)
  const [skipExtra, setSkipExtra] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // si se deja lo que ya hay, la propuesta sigue desde donde termina el día
  const now = dayPlan(trip, day)
  const append = !replace && now.items.length > 0
  const stay = dayPath({ ...trip, departPlace: undefined }, day)
  const start = append ? stay[stay.length - 1] : dayStart(trip, day)
  const end = last ? trip.departPlace : undefined
  const city = where?.name.split(',')[0] ?? ''
  // lo que ya está en algún día no se vuelve a proponer
  const inTrip = new Set(trip.days.flatMap((x, i) => (i === day && replace ? [] : x.stops.map((s) => s.place.name.toLowerCase()))))

  const plan = (src = data, extra = skipExtra): ProposedStop[] =>
    src && where
      ? proposeDay({
          candidates: src.places,
          restaurants: src.eats,
          center: where,
          start,
          end,
          from: append ? now.end : (toMin(from) ?? 510),
          until: toMin(until) ?? 1140,
          skip: new Set([...inTrip, ...extra]),
        })
      : []
  const result = plan()

  const load = async () => {
    if (!where) return
    setBusy(true)
    setError(null)
    setSkipExtra(new Set())
    try {
      const [s, r] = await Promise.all([api.suggestPlaces(where, city), api.searchPlaces(`restaurantes en ${city}`, where)])
      setData({ places: s.places, eats: r.places, google: s.provider === 'google' })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const other = () => setSkipExtra(new Set([...skipExtra, ...result.filter((x) => !x.lunch).map((x) => x.place.name.toLowerCase())]))

  const apply = () => {
    const picks = result.map((x) => ({ id: uid(), x }))
    updateTrip(trip.id, (t) => {
      if (!append) {
        // las franjas con votación se quedan (van después de la propuesta)
        for (const s of [...t.days[day].stops]) isRoutine(s) ? removeItem(t, s.id) : putItem(t, { kind: 'stop', s, i: 0 }, -1)
        for (const b of [...(t.days[day].blocks ?? [])]) if (!b.options?.length) removeItem(t, b.id)
        t.days[day].start = from || undefined
      }
      const keep = append ? null : (t.days[day].order?.[0] ?? null)
      for (const { id, x } of picks) {
        // si el almuerzo espera al mediodía, esa hora queda fija
        const wait = x.lunch && x.at === 12 * 60
        const s = { id, place: x.place, dur: x.dur, notes: x.lunch ? '🍽️ Almuerzo' : undefined, ...(wait && { time: fromMin(x.at), fixed: true }) }
        putItem(t, { kind: 'stop', s, i: 0 }, day, keep)
      }
      const dd = t.days[day]
      if (!dd.title && where && city) dd.title = city
      return t
    })
    onClose()
  }

  return (
    <Sheet title={`✨ Proponer el día ${day + 1} · ${fmtDay(d.date)}`} onClose={onClose}>
      <div className="space-y-4">
        <Field label="¿Dónde?" hint="Ciudad o zona: busco lo mejor calificado cerca y lo ordeno por cercanía.">
          <LocationPicker value={where} near={trip.destination} onChange={(p) => (setWhere(p), setData(null))} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={start ? `Salir de ${start.name.split(',')[0]}` : 'Empezar'}>
            <input type="time" className={inputClass} disabled={append} value={append ? clock(now.end) : from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label={end ? `Estar en ${end.name.split(' ').slice(0, 2).join(' ')}` : 'Terminar'}>
            <input type="time" className={inputClass} value={until} onChange={(e) => setUntil(e.target.value)} />
          </Field>
        </div>
        {own > 0 && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
            Mandar a Ideas lo que ya hay este día ({own})
          </label>
        )}

        {!data && (
          <Button className="w-full" disabled={!where || busy} onClick={load}>
            {busy ? 'Buscando lo mejor de ' + city + '…' : '✨ Proponer'}
          </Button>
        )}
        {error && <ErrorBox>{error}</ErrorBox>}

        {data && (
          <div className="space-y-2">
            {!data.google && (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">Hoy no respondió Google: la propuesta sale de Wikipedia, sin calificaciones.</p>
            )}
            {result.length === 0 ? (
              <p className="rounded-xl bg-slate-100 px-3 py-3 text-sm text-slate-600">No me alcanzó el tiempo o no encontré más lugares. Prueba con otro horario u otra zona.</p>
            ) : (
              <ol className="space-y-2">
                {result.map((x, i) => (
                  <li key={x.place.name + i} className="flex gap-3 rounded-xl bg-panel p-2.5">
                    {x.place.photo ? (
                      <img src={x.place.photo} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" />
                    ) : (
                      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-xl">{x.lunch ? '🍽️' : '📍'}</span>
                    )}
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="block font-semibold leading-tight">
                        <span className="mr-1 text-accent">
                          {fromMin(x.at)}–{fromMin(x.at + x.dur)}
                        </span>
                        {x.lunch && '🍽️ '}
                        {x.place.name}
                      </span>
                      <span className="block text-xs text-slate-500">{[x.place.kind, x.place.rating && `⭐ ${x.place.rating}`, fmtDur(x.dur)].filter(Boolean).join(' · ')}</span>
                      <span className="block text-xs text-slate-400">
                        🚗 ~{fmtDur(x.travel)} desde {i === 0 ? (start?.name.split(',')[0] ?? 'el inicio') : 'el anterior'}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
            <div className="flex gap-2">
              <Button variant="ghost" onClick={other} disabled={result.length === 0}>
                🔄 Otra opción
              </Button>
              <Button className="flex-1" onClick={apply} disabled={result.length === 0}>
                Usar este plan
              </Button>
            </div>
            {skipExtra.size > 0 && (
              <button className="text-xs text-slate-500" onClick={() => setSkipExtra(new Set())}>
                Volver a la primera propuesta
              </button>
            )}
          </div>
        )}
      </div>
    </Sheet>
  )
}
