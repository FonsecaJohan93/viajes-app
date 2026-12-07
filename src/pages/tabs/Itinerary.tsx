import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BLOCK_PRESETS, type Block, type Day, type Place, type Stop, type Trip } from '../../types'
import { updateTrip, useStore } from '../../lib/store'
import * as api from '../../lib/api'
import { VoteSheet, findBlock, leader } from './Vote'
import ProposeSheet from './Propose'
import { dayItems, dayPath, dayStart, dayWarnings, datesBetween, fmtDay, fmtDur, fromMin, itemDur, moveDay, moveItem, syncDays, toMin, uid } from '../../lib/trip'
import { fmtKm, km, mapsPlaceUrl, mapsRouteUrl, travelHint } from '../../lib/geo'
import PlaceSearch from '../../components/PlaceSearch'
import LocationPicker from '../../components/LocationPicker'
import { DAY_COLORS } from '../../components/TripMap'
import { Button, Empty, Field, inputClass, Sheet } from '../../components/ui'

/** Dónde está una parada: índice del día (-1 = ideas) e índice en la lista. */
export type Loc = { day: number; i: number }

const listOf = (t: Trip, day: number) => (day < 0 ? t.ideas : t.days[day].stops)

export function moveStop(t: Trip, from: Loc, toDay: number, toIndex?: number): Trip {
  const src = listOf(t, from.day)
  const [s] = src.splice(from.i, 1)
  const dst = listOf(t, toDay)
  dst.splice(toIndex ?? dst.length, 0, s)
  return t
}

export function addStop(tripId: string, day: number, place: Place) {
  updateTrip(tripId, (t) => (listOf(t, day).push({ id: uid(), place }), t))
}

function sortByTime(stops: Stop[]) {
  return [...stops].sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'))
}

/** Al cambiar la hora a mano, el elemento deja el orden manual y se acomoda por hora. */
function unorder(t: Trip, id: string) {
  for (const d of t.days) if (d.order) d.order = d.order.filter((x) => x !== id)
}

const DURS = [15, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480]

function DurSelect({ value, onChange, label = 'Duración' }: { value?: number; onChange: (m: number | undefined) => void; label?: string }) {
  const opts = value && !DURS.includes(value) ? [...DURS, value].sort((a, b) => a - b) : DURS
  return (
    <Field label={label}>
      <select className={inputClass} value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : undefined)}>
        <option value="">Sin definir</option>
        {opts.map((m) => (
          <option key={m} value={m}>
            {fmtDur(m)}
          </option>
        ))}
      </select>
    </Field>
  )
}

/** Hora de inicio–fin para mostrar ("14:00–15:30"). */
const range = (start?: string, dur?: number) => (start ? `${start}${dur ? `–${fromMin(toMin(start)! + dur)}` : ''}` : '')

function Arrows({ onUp, onDown }: { onUp?: () => void; onDown?: () => void }) {
  return (
    <div className="flex flex-col self-center text-slate-400">
      <button disabled={!onUp} onClick={onUp} className="px-1.5 py-0.5 leading-none disabled:opacity-20" aria-label="Subir">
        ▲
      </button>
      <button disabled={!onDown} onClick={onDown} className="px-1.5 py-0.5 leading-none disabled:opacity-20" aria-label="Bajar">
        ▼
      </button>
    </div>
  )
}

/** Icono amarillo en la esquina cuando se cruza con el anterior. */
function Warn({ text }: { text?: string }) {
  if (!text) return null
  return (
    <span
      title={text}
      onClick={(e) => (e.stopPropagation(), alert(`⚠️ ${text}`))}
      className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 text-[11px] font-bold text-amber-950 shadow ring-2 ring-white"
    >
      !
    </span>
  )
}

export function StopEditor({ trip, loc, onClose }: { trip: Trip; loc: Loc; onClose: () => void }) {
  const s = listOf(trip, loc.day)[loc.i]
  const [time, setTime] = useState(s?.time ?? '')
  const [dur, setDur] = useState<number | undefined>(s ? itemDur({ kind: 'stop', s, i: loc.i }) : undefined)
  const [notes, setNotes] = useState(s?.notes ?? '')
  const [day, setDay] = useState(loc.day)
  if (!s) return null
  if (s.event || s.place.source === 'manual') return <CustomStopSheet trip={trip} day={loc.day} loc={loc} onClose={onClose} />
  const save = () => {
    updateTrip(trip.id, (t) => {
      const st = listOf(t, loc.day)[loc.i]
      if ((st.time ?? '') !== time) unorder(t, st.id)
      st.time = time || undefined
      st.dur = dur
      st.end = undefined
      st.notes = notes || undefined
      if (day !== loc.day) moveStop(t, loc, day)
      if (day >= 0) t.days[day].stops = sortByTime(t.days[day].stops)
      return t
    })
    onClose()
  }
  const remove = () => {
    updateTrip(trip.id, (t) => (listOf(t, loc.day).splice(loc.i, 1), t))
    onClose()
  }
  return (
    <Sheet title={s.place.name} onClose={onClose}>
      <div className="space-y-4">
        {s.place.photo && <img src={s.place.photo} alt="" className="h-44 w-full rounded-2xl object-cover" onError={(e) => (e.currentTarget.style.display = 'none')} />}
        {s.place.summary && <p className="text-sm text-slate-600">{s.place.summary}</p>}
        <div className="flex flex-wrap gap-2 text-sm">
          <a className="rounded-lg bg-accent-soft px-3 py-1.5 font-medium text-accent" href={s.place.url ?? mapsPlaceUrl(s.place)} target="_blank" rel="noreferrer">
            {s.place.source === 'wiki' ? 'Wikipedia ↗' : 'Ver en Google Maps ↗'}
          </a>
          {s.place.source === 'wiki' && (
            <a className="rounded-lg bg-accent-soft px-3 py-1.5 font-medium text-accent" href={mapsPlaceUrl(s.place)} target="_blank" rel="noreferrer">
              Google Maps ↗
            </a>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Hora">
            <input type="time" className={inputClass} value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
          <Field label="Día">
            <select className={inputClass} value={day} onChange={(e) => setDay(Number(e.target.value))}>
              <option value={-1}>💡 Ideas (sin día)</option>
              {trip.days.map((d, i) => (
                <option key={d.date} value={i}>
                  Día {i + 1} · {fmtDay(d.date)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <DurSelect value={dur} onChange={setDur} label="¿Cuánto tiempo?" />
        <Field label="Notas">
          <textarea className={`${inputClass} min-h-20`} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Horario, precio, qué pedir…" />
        </Field>
        <div className="flex gap-2">
          <Button variant="danger" onClick={remove}>
            Quitar
          </Button>
          <Button className="flex-1" onClick={save}>
            Guardar
          </Button>
        </div>
      </div>
    </Sheet>
  )
}

export function AddPlaceSheet({ trip, day, onClose }: { trip: Trip; day: number; onClose: () => void }) {
  const near = trip.destination
  const [manual, setManual] = useState(false)
  if (manual) return <CustomStopSheet trip={trip} day={day} onClose={onClose} />
  return (
    <Sheet title={day < 0 ? 'Agregar a ideas' : `Agregar al día ${day + 1} · ${fmtDay(trip.days[day].date)}`} onClose={onClose}>
      {day >= 0 && trip.ideas.length > 0 && (
        <div className="mb-4">
          <div className="mb-2 text-sm font-medium text-slate-700">De tus ideas</div>
          <div className="flex flex-wrap gap-1.5">
            {trip.ideas.map((s, i) => (
              <button
                key={s.id}
                className="rounded-full bg-panel px-3 py-1.5 text-sm active:bg-accent-soft"
                onClick={() => {
                  updateTrip(trip.id, (t) => moveStop(t, { day: -1, i }, day))
                  onClose()
                }}
              >
                + {s.place.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {trip.base && (
        <button
          className="mb-3 flex w-full items-center gap-2 rounded-xl bg-accent-soft px-3 py-2.5 text-left text-sm active:opacity-80"
          onClick={() => {
            addStop(trip.id, day, { ...trip.base! })
            onClose()
          }}
        >
          <span>🛏️</span>
          <span className="min-w-0 flex-1">
            <b className="block truncate">{trip.base.name}</b>
            <span className="text-xs text-slate-600">Tu alojamiento (para marcar cuándo llegas o vuelves)</span>
          </span>
          <span className="font-semibold text-accent">+</span>
        </button>
      )}
      <PlaceSearch
        near={near}
        autoFocus
        onPick={(p) => {
          addStop(trip.id, day, p)
          onClose()
        }}
      />
      <button className="mt-4 w-full rounded-xl bg-slate-100 px-3 py-3 text-left text-sm active:bg-slate-200" onClick={() => setManual(true)}>
        <b>✍️ Escribirlo a mano</b>
        <span className="block text-xs text-slate-500">¿No aparece? Ponle nombre y, si quieres, la ubicación con un enlace de Google Maps o tocando el mapa.</span>
      </button>
    </Sheet>
  )
}

/** Saca una parada de donde esté (por id). Devuelve dónde estaba. */
function takeStop(t: Trip, id: string): { day: number; i: number } | null {
  for (const day of [...t.days.keys(), -1]) {
    const list = listOf(t, day)
    const i = list.findIndex((x) => x.id === id)
    if (i >= 0) {
      list.splice(i, 1)
      return { day, i }
    }
  }
  return null
}

/** Lugar escrito a mano o evento (concierto, partido…): nombre, hora y ubicación opcional. Nuevo o editando. */
export function CustomStopSheet({ trip, day, event, loc, onClose }: { trip: Trip; day: number; event?: boolean; loc?: Loc; onClose: () => void }) {
  const cur = loc ? listOf(trip, loc.day)[loc.i] : undefined
  const isEvent = cur ? !!cur.event : !!event
  const [name, setName] = useState(cur?.place.name ?? '')
  const [kind, setKind] = useState(cur && !cur.event ? (cur.place.kind ?? '') : '')
  const [time, setTime] = useState(cur?.time ?? '')
  const [dur, setDur] = useState<number | undefined>(cur ? itemDur({ kind: 'stop', s: cur, i: 0 }) : undefined)
  const [link, setLink] = useState(cur?.link ?? '')
  const [notes, setNotes] = useState(cur?.notes ?? '')
  const [toDay, setToDay] = useState(loc?.day ?? day)
  const [where, setWhere] = useState<Place | undefined>(cur && !cur.place.noLoc ? cur.place : undefined)
  const [id] = useState(() => cur?.id ?? uid())
  const badLink = !!link.trim() && !/^https?:\/\//.test(link.trim())
  const bad = !name.trim() || badLink

  const save = () => {
    const title = name.trim()
    const k = isEvent ? 'Evento' : kind.trim() || undefined
    // si el sitio tiene otro nombre (el teatro del concierto), queda en la dirección
    const address = !where ? undefined : where === cur?.place || where.name === title ? where.address : [where.name, where.address].filter(Boolean).join(', ')
    const place: Place = where
      ? { ...where, name: title, address, kind: k ?? where.kind, noLoc: undefined }
      : { name: title, lat: trip.destination.lat, lon: trip.destination.lon, kind: k, source: 'manual', noLoc: true }
    const stop: Stop = {
      id,
      place,
      time: time || undefined,
      dur,
      event: isEvent || undefined,
      link: link.trim() || undefined,
      notes: notes.trim() || undefined,
      done: cur?.done,
    }
    updateTrip(trip.id, (t) => {
      if ((cur?.time ?? '') !== time) unorder(t, id)
      const was = takeStop(t, id)
      const dst = listOf(t, toDay)
      dst.splice(was && was.day === toDay ? was.i : dst.length, 0, stop)
      if (toDay >= 0 && stop.time) t.days[toDay].stops = sortByTime(t.days[toDay].stops)
      return t
    })
    onClose()
  }
  const remove = () => {
    updateTrip(trip.id, (t) => (takeStop(t, id), t))
    onClose()
  }

  return (
    <Sheet title={cur ? (isEvent ? 'Editar evento' : 'Editar lugar') : isEvent ? '🎟️ Nuevo evento' : '✍️ Lugar a mano'} onClose={onClose}>
      <div className="space-y-4">
        <Field label={isEvent ? 'Evento' : 'Nombre'}>
          <input
            className={inputClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={isEvent ? 'Concierto, partido, desfile…' : 'Donde la tía, la panadería de la esquina…'}
            autoFocus={!cur}
          />
        </Field>
        {!isEvent && (
          <Field label="Tipo (opcional)">
            <input className={inputClass} value={kind} onChange={(e) => setKind(e.target.value)} placeholder="Restaurante, mirador, casa…" />
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label={isEvent ? 'Empieza' : 'Hora'}>
            <input type="time" className={inputClass} value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
          <DurSelect value={dur} onChange={setDur} />
        </div>
        {time && dur ? <p className="-mt-2 text-xs text-slate-500">Termina a las {fromMin(toMin(time)! + dur)}</p> : null}
        <DaySelect trip={trip} value={toDay} onChange={setToDay} />
        <Field label={isEvent ? 'Dónde es (opcional)' : 'Ubicación (opcional)'} hint="Con ubicación cuenta en las distancias del día y sale en el mapa.">
          <LocationPicker
            value={where}
            near={trip.destination}
            optional
            onChange={(p) => {
              setWhere(p)
              if (p && !name.trim() && !isEvent) setName(p.name)
            }}
          />
        </Field>
        {isEvent && (
          <Field label="Enlace (boletas, información)">
            <input className={inputClass} value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" inputMode="url" />
            {badLink && <p className="mt-1 text-sm text-red-700">Tiene que empezar por https://</p>}
          </Field>
        )}
        <Field label="Notas">
          <textarea
            className={`${inputClass} min-h-16`}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={isEvent ? 'Precio, con quién, qué llevar…' : 'Horario, qué pedir…'}
          />
        </Field>
        <div className="flex gap-2">
          {cur && (
            <Button variant="danger" onClick={remove}>
              Quitar
            </Button>
          )}
          <Button className="flex-1" disabled={bad} onClick={save}>
            {cur ? 'Guardar' : 'Agregar'}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}

function DaySelect({ trip, value, onChange }: { trip: Trip; value: number; onChange: (d: number) => void }) {
  return (
    <Field label="Día">
      <select className={inputClass} value={value} onChange={(e) => onChange(Number(e.target.value))}>
        <option value={-1}>💡 Ideas (sin día)</option>
        {trip.days.map((d, i) => (
          <option key={d.date} value={i}>
            Día {i + 1} · {fmtDay(d.date)}
          </option>
        ))}
      </select>
    </Field>
  )
}

/** Pasar todo lo de un día a otro: intercambiarlos o juntarlos. */
function MoveDaySheet({ trip, day, onClose }: { trip: Trip; day: number; onClose: () => void }) {
  const d = trip.days[day]
  const [to, setTo] = useState(day < trip.days.length - 1 ? day + 1 : day - 1)
  const target = trip.days[to]
  const busy = target && (target.stops.length > 0 || (target.blocks?.length ?? 0) > 0)
  const [mode, setMode] = useState<'swap' | 'merge'>('swap')
  const count = (x: Day) => x.stops.length + (x.blocks?.length ?? 0)
  const apply = () => {
    updateTrip(trip.id, (t) => moveDay(t, day, to, busy ? mode : 'swap'))
    onClose()
  }
  return (
    <Sheet title={`Mover el Día ${day + 1} · ${fmtDay(d.date)}`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          Pasa todo lo de este día ({count(d)} {count(d) === 1 ? 'cosa' : 'cosas'}
          {d.title ? ` · “${d.title}”` : ''}) a otro día. Las horas se conservan.
        </p>
        <Field label="¿A qué día?">
          <select className={inputClass} value={to} onChange={(e) => setTo(Number(e.target.value))}>
            {trip.days.map((x, i) =>
              i === day ? null : (
                <option key={x.date} value={i}>
                  Día {i + 1} · {fmtDay(x.date)}
                  {x.title ? ` · ${x.title}` : ''}
                  {count(x) ? ` (${count(x)})` : ' (libre)'}
                </option>
              ),
            )}
          </select>
        </Field>
        {busy && (
          <div className="space-y-2">
            <p className="text-sm text-slate-600">
              El Día {to + 1} ya tiene {count(target)} {count(target) === 1 ? 'cosa' : 'cosas'}. ¿Qué hago con eso?
            </p>
            {(
              [
                ['swap', '🔁 Intercambiar', `Lo del Día ${to + 1} pasa al Día ${day + 1}.`],
                ['merge', '➕ Juntar', `Todo queda en el Día ${to + 1}, acomodado por hora, y el Día ${day + 1} queda libre.`],
              ] as const
            ).map(([k, label, hint]) => (
              <label key={k} className={`flex gap-2 rounded-xl p-3 text-sm ${mode === k ? 'bg-accent-soft' : 'bg-slate-100'}`}>
                <input type="radio" name="mode" checked={mode === k} onChange={() => setMode(k)} />
                <span>
                  <b>{label}</b>
                  <span className="block text-xs text-slate-600">{hint}</span>
                </span>
              </label>
            ))}
          </div>
        )}
        <Button className="w-full" disabled={!target} onClick={apply}>
          Pasar al Día {to + 1}
        </Button>
      </div>
    </Sheet>
  )
}

/** Casa / hotel / Airbnb donde te quedas: cada día arranca desde ahí. */
function BaseSheet({ trip, onClose }: { trip: Trip; onClose: () => void }) {
  const [name, setName] = useState(trip.base?.name ?? '')
  const [where, setWhere] = useState<Place | undefined>(trip.base)
  const save = () => {
    if (!where) return
    const base: Place = { ...where, name: name.trim() || where.name, kind: 'Alojamiento' }
    updateTrip(trip.id, (t) => ((t.base = base), t))
    onClose()
  }
  const remove = () => {
    updateTrip(trip.id, (t) => ((t.base = undefined), t))
    onClose()
  }
  return (
    <Sheet title="🛏️ Dónde te quedas" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          Desde el Día 2, cada día arranca aquí: la primera distancia y la ruta salen de este punto. El Día 1 arranca donde llegas (aeropuerto o terminal); para ir a la casa ese
          día, agrégala con «+ Lugar».
        </p>
        <Field label="Nombre">
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="Airbnb en Chipre, casa de la tía, Hotel…" />
        </Field>
        <Field label="Ubicación">
          <LocationPicker
            value={where}
            near={trip.destination}
            onChange={(p) => {
              setWhere(p)
              if (p && !name.trim()) setName(p.name)
            }}
          />
        </Field>
        <div className="flex gap-2">
          {trip.base && (
            <Button variant="danger" onClick={remove}>
              Quitar
            </Button>
          )}
          <Button className="flex-1" disabled={!where} onClick={save}>
            Guardar
          </Button>
        </div>
      </div>
    </Sheet>
  )
}

/** Llegada y salida del viaje, con hora. Cambiar las fechas ajusta los días. */
function DatesSheet({ trip, onClose }: { trip: Trip; onClose: () => void }) {
  const [arrive, setArrive] = useState(`${trip.start}T${trip.arriveTime ?? ''}`)
  const [depart, setDepart] = useState(`${trip.end}T${trip.departTime ?? ''}`)
  const [arrivePlace, setArrivePlace] = useState(trip.arrivePlace)
  const [departPlace, setDepartPlace] = useState(trip.departPlace)
  const [aDate, aTime] = [arrive.slice(0, 10), arrive.slice(11, 16)]
  const [dDate, dTime] = [depart.slice(0, 10), depart.slice(11, 16)]
  const bad = !aDate || !dDate || dDate < aDate || (dDate === aDate && aTime && dTime && dTime < aTime)
  const n = aDate && dDate && !bad ? datesBetween(aDate, dDate).length : 0
  const lost = n ? trip.days.slice(n).reduce((k, d) => k + d.stops.length, 0) : 0
  const save = () => {
    updateTrip(trip.id, (t) => ({
      ...t,
      start: aDate,
      end: dDate,
      arriveTime: aTime || undefined,
      departTime: dTime || undefined,
      arrivePlace,
      departPlace,
      ...syncDays({ ...t, start: aDate, end: dDate }),
    }))
    onClose()
  }
  return (
    <Sheet title="Llegada y salida" onClose={onClose}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="🛬 Fecha de llegada">
            <input type="date" className={inputClass} value={aDate} onChange={(e) => setArrive(`${e.target.value}T${aTime}`)} />
          </Field>
          <Field label="Hora">
            <input type="time" className={inputClass} value={aTime} onChange={(e) => setArrive(`${aDate}T${e.target.value}`)} />
          </Field>
          <Field label="🛫 Fecha de salida">
            <input type="date" className={inputClass} value={dDate} min={aDate} onChange={(e) => setDepart(`${e.target.value}T${dTime}`)} />
          </Field>
          <Field label="Hora">
            <input type="time" className={inputClass} value={dTime} onChange={(e) => setDepart(`${dDate}T${e.target.value}`)} />
          </Field>
        </div>
        {bad && <p className="text-sm text-red-700">La salida tiene que ser después de la llegada.</p>}
        <Field label="🛬 ¿A dónde llegas?" hint="Aeropuerto, terminal… El Día 1 arranca desde aquí.">
          <LocationPicker value={arrivePlace} near={trip.destination} optional onChange={setArrivePlace} />
        </Field>
        <Field label="🛫 ¿Desde dónde sales?" hint="El último día termina aquí (cuenta en la distancia y en la ruta).">
          {!departPlace && arrivePlace && (
            <button type="button" className="mb-2 rounded-full bg-accent-soft px-3 py-1.5 text-sm font-semibold text-accent" onClick={() => setDepartPlace(arrivePlace)}>
              El mismo: {arrivePlace.name}
            </button>
          )}
          <LocationPicker value={departPlace} near={trip.destination} optional onChange={setDepartPlace} />
        </Field>
        {n > 0 && (
          <p className="text-sm text-slate-600">
            {n} {n === 1 ? 'día' : 'días'}. Los días conservan su plan: el Día 1 sigue siendo el Día 1 aunque cambie la fecha.{' '}
            {lost > 0 && (
              <b className="text-amber-800">
                {lost} {lost === 1 ? 'lugar queda' : 'lugares quedan'} fuera de las fechas y pasan a Ideas.
              </b>
            )}
          </p>
        )}
        <Button className="w-full" disabled={!!bad} onClick={save}>
          Guardar
        </Button>
      </div>
    </Sheet>
  )
}

/** Franja de horario (desayuno, parchar…): nueva o editando una existente. */
function BlockSheet({ trip, day, block, onClose, onVote }: { trip: Trip; day: number; block?: Block; onClose: () => void; onVote: (id: string) => void }) {
  const [b, setB] = useState<Block>(block ?? { id: uid(), title: '', icon: '☕', from: '09:00', to: '10:00' })
  const [toDay, setToDay] = useState(day)
  const bad = !b.title.trim() || !b.from || (!!b.to && b.to <= b.from)
  const save = (vote = false) => {
    updateTrip(trip.id, (t) => {
      // conservar los votos que haya ahora (pudieron llegar mientras se editaba)
      const cur = findBlock(t, b.id)
      if (cur && cur.block.from !== b.from) unorder(t, b.id)
      if (cur) t.days[cur.day].blocks = t.days[cur.day].blocks!.filter((x) => x.id !== b.id)
      const dst = t.days[toDay]
      dst.blocks = [...(dst.blocks ?? []), { ...b, title: b.title.trim(), to: b.to || undefined, options: cur?.block.options }].sort((x, y) => x.from.localeCompare(y.from))
      return t
    })
    if (vote) onVote(b.id)
    else onClose()
  }
  const remove = () => {
    updateTrip(trip.id, (t) => ((t.days[day].blocks = (t.days[day].blocks ?? []).filter((x) => x.id !== b.id)), t))
    onClose()
  }
  return (
    <Sheet title={block ? 'Editar franja' : 'Nueva franja de horario'} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {BLOCK_PRESETS.map((p) => (
            <button
              key={p.title}
              onClick={() => setB({ ...b, icon: p.icon, title: p.title })}
              className={`rounded-full px-3 py-1.5 text-sm ${b.title === p.title ? 'bg-accent text-white' : 'bg-panel'}`}
            >
              {p.icon} {p.title}
            </button>
          ))}
        </div>
        <Field label="Qué">
          <input className={inputClass} value={b.title} onChange={(e) => setB({ ...b, title: e.target.value })} placeholder="Desayuno en el hotel, siesta…" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Desde">
            <input type="time" className={inputClass} value={b.from} onChange={(e) => setB({ ...b, from: e.target.value })} />
          </Field>
          <Field label="Hasta">
            <input type="time" className={inputClass} value={b.to ?? ''} onChange={(e) => setB({ ...b, to: e.target.value || undefined })} />
          </Field>
        </div>
        {b.to && b.from && b.to <= b.from && <p className="text-sm text-red-700">"Hasta" tiene que ser después de "Desde".</p>}
        <Field label="Día">
          <select className={inputClass} value={toDay} onChange={(e) => setToDay(Number(e.target.value))}>
            {trip.days.map((d, i) => (
              <option key={d.date} value={i}>
                Día {i + 1} · {fmtDay(d.date)}
              </option>
            ))}
          </select>
        </Field>
        <div className="flex gap-2">
          {block && (
            <Button variant="danger" onClick={remove}>
              Quitar
            </Button>
          )}
          <Button className="flex-1" disabled={bad} onClick={() => save()}>
            Guardar
          </Button>
        </div>
        <Button variant="soft" className="w-full" disabled={bad} onClick={() => save(true)}>
          🗳️ {block?.options?.length ? 'Guardar e ir a la votación' : 'Guardar y poner a votación'}
        </Button>
      </div>
    </Sheet>
  )
}

type From = { name: string; lat: number; lon: number; label?: string }

/** Línea punteada con la distancia desde el lugar anterior. */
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

function BlockRow({
  b,
  n,
  prev,
  color,
  warn,
  onOpen,
  onUp,
  onDown,
}: {
  b: Block
  n: number
  prev?: From
  color: string
  warn?: string
  onOpen: () => void
  onUp?: () => void
  onDown?: () => void
}) {
  return (
    <>
      {b.place && <Leg from={prev} to={b.place} color={color} />}
      <div className="my-1.5 flex items-center gap-3">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-600">{n}</div>
        <button onClick={onOpen} className="relative flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-slate-100 px-2.5 py-2 text-left text-sm active:bg-slate-200">
          <Warn text={warn} />
          <span className="shrink-0 text-base">{b.icon ?? '⏳'}</span>
          <span className="min-w-0 flex-1 text-slate-700">
            <span className="block truncate">
              <span className="mr-1.5 font-medium text-slate-500">{range(b.from, itemDur({ kind: 'block', b }))}</span>
              {b.title}
            </span>
            {b.place && b.place.name !== b.title && <span className="block truncate text-xs text-slate-500">📍 {b.place.name}</span>}
            {b.options?.length ? (
              <span className="block truncate text-xs text-violet-700">
                🗳️ {b.options.length} {b.options.length === 1 ? 'plan' : 'planes'}
                {leader(b) ? ` · va ganando ${leader(b)!.title}` : ' · sin votos'}
              </span>
            ) : null}
            {warn && <span className="block truncate text-xs text-amber-700">⚠️ {warn}</span>}
          </span>
          {b.options?.length ? <span className="shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-700">Votar</span> : null}
        </button>
        <Arrows onUp={onUp} onDown={onDown} />
      </div>
    </>
  )
}

function StopRow({
  s,
  n,
  color,
  prev,
  warn,
  onOpen,
  onUp,
  onDown,
}: {
  s: Stop
  n: number
  color: string
  prev?: From
  warn?: string
  onOpen: () => void
  onUp?: () => void
  onDown?: () => void
}) {
  return (
    <>
      <Leg from={prev} to={s.place} color={color} />
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: color }}>
          {n}
        </div>
        <button onClick={onOpen} className="relative min-w-0 flex-1 text-left active:opacity-70">
          <Warn text={warn} />
          <div className="pr-3 font-medium leading-snug">
            {s.time && <span className="mr-1.5 text-accent">{range(s.time, itemDur({ kind: 'stop', s, i: 0 }))}</span>}
            {s.event && '🎟️ '}
            {s.place.name}
          </div>
          {s.event
            ? s.place.address && <div className="truncate text-xs text-slate-500">📍 {s.place.address}</div>
            : s.place.kind && <div className="text-xs text-slate-500 first-letter:uppercase">{s.place.kind}</div>}
          {s.place.noLoc && <div className="text-xs text-amber-700">Sin ubicación · no cuenta en distancias</div>}
          {s.link && (
            <a href={s.link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-xs font-semibold text-accent">
              Boletas / info ↗
            </a>
          )}
          {!s.time && s.dur ? <div className="text-xs text-slate-500">⏱️ {fmtDur(s.dur)}</div> : null}
          {s.notes && <div className="mt-0.5 text-sm text-slate-600">📝 {s.notes}</div>}
          {warn && <div className="mt-0.5 text-xs text-amber-700">⚠️ {warn}</div>}
        </button>
        {s.place.photo && (
          <button onClick={onOpen} className="shrink-0">
            <img src={s.place.photo} alt="" loading="lazy" className="h-12 w-12 rounded-lg object-cover" onError={(e) => (e.currentTarget.style.display = 'none')} />
          </button>
        )}
        <Arrows onUp={onUp} onDown={onDown} />
      </div>
    </>
  )
}

/** Busca foto (Google con clave, si no Wikipedia) para los lugares que no tienen. */
/** Foto sacada de Wikipedia (se puede cambiar por una de Google). */
export const isWikiPhoto = (u?: string) => !!u && /wikimedia\.org|wikipedia\.org/.test(u)

/** Lugares a los que les falta foto o tienen una de Wikipedia. */
export const photoTargets = (trip: Trip) => [...trip.days.flatMap((d) => d.stops), ...trip.ideas].filter((s) => !s.place.noLoc && (!s.place.photo || isWikiPhoto(s.place.photo)))

/** Busca foto (Google con clave, si no Wikipedia) para los que no tienen, y cambia las de Wikipedia por Google si hay. */
export async function fetchPhotos(trip: Trip, onProgress: (done: number, total: number) => void) {
  const missing = photoTargets(trip)
  let found = 0
  for (const [i, st] of missing.entries()) {
    onProgress(i, missing.length)
    const photo = await api.placePhoto(st.place).catch(() => null)
    // a una que ya tenía foto de Wikipedia solo se le cambia si llega una de Google
    if (!photo || (st.place.photo && isWikiPhoto(photo))) continue
    found++
    updateTrip(trip.id, (t) => {
      for (const x of [...t.days.flatMap((d) => d.stops), ...t.ideas]) if (x.id === st.id) x.place.photo = photo
      return t
    })
  }
  return { found, total: missing.length }
}

export default function Itinerary({ trip }: { trip: Trip }) {
  const home = useStore((s) => s.profile?.home)
  const [editing, setEditing] = useState<Loc | null>(null)
  const [adding, setAdding] = useState<number | null>(null)
  const [renaming, setRenaming] = useState<number | null>(null)
  const [dates, setDates] = useState(false)
  const [photos, setPhotos] = useState<string | null>(null)
  const noPhoto = photoTargets(trip).length
  const getPhotos = async () => {
    const r = await fetchPhotos(trip, (i, n) => setPhotos(`Buscando fotos… ${i + 1} de ${n}`))
    setPhotos(r.found ? `Listo: ${r.found} ${r.found === 1 ? 'foto nueva' : 'fotos nuevas'}.` : 'No encontré fotos nuevas.')
  }
  const [blockEdit, setBlockEdit] = useState<{ day: number; block?: Block } | null>(null)
  const [voting, setVoting] = useState<string | null>(null)
  const [eventDay, setEventDay] = useState<number | null>(null)
  const [baseEdit, setBaseEdit] = useState(false)
  const [proposing, setProposing] = useState<number | null>(null)
  const [movingDay, setMovingDay] = useState<number | null>(null)
  const openBlock = (day: number, b: Block) => (b.options?.length ? setVoting(b.id) : setBlockEdit({ day, block: b }))
  const move = (di: number, id: string, dir: -1 | 1) => updateTrip(trip.id, (t) => (moveItem(t.days[di], id, dir), t))

  return (
    <div className="space-y-4">
      <button onClick={() => setDates(true)} className="flex w-full items-center gap-3 rounded-2xl bg-panel px-4 py-3 text-left active:bg-slate-50">
        <span className="min-w-0 flex-1 text-sm">
          <span className="block">
            🛬 Llegada: <b>{fmtDay(trip.start)}</b>
            {trip.arriveTime ? ` · ${trip.arriveTime}` : ''}
          </span>
          <span className="block">
            🛫 Salida: <b>{fmtDay(trip.end)}</b>
            {trip.departTime ? ` · ${trip.departTime}` : ''}
          </span>
        </span>
        <span className="text-sm font-semibold text-accent">Cambiar</span>
      </button>
      <button onClick={() => setBaseEdit(true)} className="flex w-full items-center gap-3 rounded-2xl bg-panel px-4 py-3 text-left active:bg-slate-50">
        <span className="text-xl">🛏️</span>
        {trip.base ? (
          <span className="min-w-0 flex-1 text-sm">
            <span className="block truncate">
              Te quedas en <b>{trip.base.name}</b>
            </span>
            <span className="block text-xs text-slate-500">Desde el Día 2 cada día arranca aquí</span>
          </span>
        ) : (
          <span className="min-w-0 flex-1 text-sm">
            <span className="block font-medium">¿Dónde te quedas?</span>
            <span className="block text-xs text-slate-500">Agrega la casa, hotel o Airbnb: desde el Día 2 cada día arranca ahí.</span>
          </span>
        )}
        <span className="text-sm font-semibold text-accent">{trip.base ? 'Cambiar' : 'Agregar'}</span>
      </button>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link to={`/viaje/${trip.id}/pdf`} className="rounded-lg bg-panel px-3 py-1.5 font-semibold text-slate-700 active:bg-slate-50">
          📄 Exportar PDF
        </Link>
        {(noPhoto > 0 || photos) && (
          <>
            {photos ? (
              <span className="text-slate-600">📷 {photos}</span>
            ) : (
              <Button size="sm" variant="ghost" onClick={getPhotos}>
                📷 Fotos de Google para los lugares ({noPhoto})
              </Button>
            )}
          </>
        )}
      </div>
      {trip.notes && <p className="rounded-2xl bg-panel px-4 py-3 text-sm text-slate-600">📝 {trip.notes}</p>}
      {trip.days.map((d, di) => {
        const color = DAY_COLORS[di % DAY_COLORS.length]
        const path = dayPath(trip, di)
        const route = mapsRouteUrl(path)
        const start = dayStart(trip, di)
        const last1 = di === trip.days.length - 1
        const items = dayItems(d)
        const warns = dayWarnings(d)
        // lugar anterior con coordenadas (parada o franja con lugar) para medir distancias
        let last: From | undefined = start
          ? { ...start, label: di === 0 ? `🛬 desde ${start.name}` : '🛏️ desde el alojamiento' }
          : di === 0 && home
            ? { ...home, label: '🏠 desde tu origen' }
            : undefined
        return (
          <section key={d.date} className="rounded-2xl bg-panel p-4">
            <div className="mb-3 flex items-baseline gap-2">
              <span className="rounded-md px-1.5 py-0.5 text-xs font-bold text-white" style={{ background: color }}>
                Día {di + 1}
              </span>
              <span className="text-sm font-semibold first-letter:uppercase">{fmtDay(d.date)}</span>
              {renaming === di ? (
                <input
                  autoFocus
                  defaultValue={d.title}
                  className="min-w-0 flex-1 border-b border-accent bg-transparent text-sm outline-none"
                  onBlur={(e) => {
                    const v = e.target.value.trim()
                    updateTrip(trip.id, (t) => ((t.days[di].title = v || undefined), t))
                    setRenaming(null)
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                />
              ) : (
                <button className="min-w-0 flex-1 truncate text-left text-sm text-slate-500" onClick={() => setRenaming(di)}>
                  {d.title ?? '+ título'}
                </button>
              )}
            </div>
            {di === 0 && (
              <button onClick={() => setDates(true)} className="mb-2 block text-left text-sm text-slate-600">
                🛬{' '}
                {trip.arriveTime ? (
                  <>
                    Llegas a las <b>{trip.arriveTime}</b>
                  </>
                ) : (
                  'Llegas'
                )}
                {trip.arrivePlace ? (
                  <>
                    {' '}
                    a <b>{trip.arrivePlace.name}</b>
                  </>
                ) : (
                  <span className="font-semibold text-accent"> · ¿a qué aeropuerto o terminal?</span>
                )}
              </button>
            )}
            {d.stops.length === 0 && !d.blocks?.length && <p className="mb-2 text-sm text-slate-400">Día libre. Agrega lugares o franjas de horario.</p>}
            {items.map((x, k) => {
              const prev = last
              const id = x.kind === 'stop' ? x.s.id : x.b.id
              const nav = {
                n: k + 1,
                color,
                prev,
                warn: warns.get(id),
                onUp: k > 0 ? () => move(di, id, -1) : undefined,
                onDown: k < items.length - 1 ? () => move(di, id, 1) : undefined,
              }
              if (x.kind === 'block') {
                if (x.b.place) last = x.b.place
                return <BlockRow key={id} b={x.b} {...nav} onOpen={() => openBlock(di, x.b)} />
              }
              const { s, i } = x
              if (!s.place.noLoc) last = s.place
              return <StopRow key={id} s={s} {...nav} onOpen={() => setEditing({ day: di, i })} />
            })}
            {last1 && trip.departPlace && <Leg from={last} to={trip.departPlace} color={color} />}
            {last1 && (trip.departTime || trip.departPlace) && (
              <button onClick={() => setDates(true)} className="mt-2 block text-left text-sm text-slate-600">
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
              </button>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="soft" onClick={() => setAdding(di)}>
                + Lugar
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEventDay(di)}>
                + Evento
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setBlockEdit({ day: di })}>
                + Franja
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setProposing(di)}>
                ✨ Proponer
              </Button>
              {trip.days.length > 1 && (d.stops.length > 0 || (d.blocks?.length ?? 0) > 0) && (
                <Button size="sm" variant="ghost" onClick={() => setMovingDay(di)}>
                  ↔️ Mover día
                </Button>
              )}
              {route && (
                <a href={route} target="_blank" rel="noreferrer" className="rounded-lg bg-panel px-2.5 py-1.5 text-xs font-semibold text-slate-700">
                  🧭 Ruta del día
                </a>
              )}
            </div>
          </section>
        )
      })}

      <section className="rounded-2xl border border-dashed border-line p-4">
        <div className="mb-2 flex items-center">
          <h2 className="flex-1 font-semibold">💡 Ideas sin día ({trip.ideas.length})</h2>
          <Button size="sm" variant="soft" onClick={() => setAdding(-1)}>
            + Idea
          </Button>
        </div>
        {trip.ideas.length === 0 ? (
          <Empty icon="✨">Guarda aquí lo que quieras ver. En "Explorar" hay sugerencias del destino.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {trip.ideas.map((s, i) => (
              <li key={s.id}>
                <button className="w-full py-2 text-left active:opacity-70" onClick={() => setEditing({ day: -1, i })}>
                  <div className="font-medium">{s.place.name}</div>
                  <div className="text-xs text-slate-500">
                    {s.place.kind}
                    {s.notes ? ` · ${s.notes}` : ''}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {blockEdit && (
        <BlockSheet
          trip={trip}
          day={blockEdit.day}
          block={blockEdit.block}
          onClose={() => setBlockEdit(null)}
          onVote={(id) => {
            setBlockEdit(null)
            setVoting(id)
          }}
        />
      )}
      {voting && (
        <VoteSheet
          trip={trip}
          blockId={voting}
          onClose={() => setVoting(null)}
          onEdit={() => {
            const h = findBlock(trip, voting)
            setVoting(null)
            if (h) setBlockEdit({ day: h.day, block: h.block })
          }}
        />
      )}
      {eventDay !== null && <CustomStopSheet trip={trip} day={eventDay} event onClose={() => setEventDay(null)} />}
      {baseEdit && <BaseSheet trip={trip} onClose={() => setBaseEdit(false)} />}
      {movingDay !== null && <MoveDaySheet trip={trip} day={movingDay} onClose={() => setMovingDay(null)} />}
      {proposing !== null && <ProposeSheet trip={trip} day={proposing} onClose={() => setProposing(null)} />}
      {dates && <DatesSheet trip={trip} onClose={() => setDates(false)} />}
      {editing && <StopEditor trip={trip} loc={editing} onClose={() => setEditing(null)} />}
      {adding !== null && <AddPlaceSheet trip={trip} day={adding} onClose={() => setAdding(null)} />}
    </div>
  )
}
