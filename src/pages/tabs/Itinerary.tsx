import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BLOCK_PRESETS, EVENT_ICONS, type Block, type Day, type Place, type Stop, type Trip } from '../../types'
import { updateTrip, useStore } from '../../lib/store'
import * as api from '../../lib/api'
import { VoteSheet, findBlock, leader } from './Vote'
import ProposeSheet from './Propose'
import {
  clock,
  dayPath,
  dayPlan,
  dayStart,
  datesBetween,
  durOf,
  eventOf,
  findItem,
  fixedAt,
  fmtDay,
  fmtDur,
  isRoutine,
  itemDur,
  itemId,
  itemStart,
  moveDay,
  moveItem,
  moveTo,
  putItem,
  removeItem,
  saveItem,
  setDur as setItemDur,
  syncDays,
  toMin,
  uid,
  type DayItem,
  type EventView,
  type Planned,
} from '../../lib/trip'
import { mapsPlaceUrl, mapsRouteUrl } from '../../lib/geo'
import { useCollapsed } from '../../lib/useCollapsed'
import { useDrag } from '../../lib/useDrag'
import Leg, { type From } from '../../components/Leg'
import PlaceSearch from '../../components/PlaceSearch'
import LocationPicker from '../../components/LocationPicker'
import { DAY_COLORS } from '../../components/TripMap'
import { Button, Empty, Field, inputClass, Sheet } from '../../components/ui'

/** Dónde está una parada: índice del día (-1 = ideas) e índice en la lista. */
export type Loc = { day: number; i: number }

const listOf = (t: Trip, day: number) => (day < 0 ? t.ideas : t.days[day].stops)

const asItem = (s: Stop): DayItem => ({ kind: 'stop', s, i: 0 })

export function addStop(tripId: string, day: number, place: Place) {
  const id = uid()
  updateTrip(tripId, (t) => putItem(t, asItem({ id, place }), day))
}

const DURS = [15, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480]

const dursWith = (v?: number) => (v && !DURS.includes(v) ? [...DURS, v].sort((a, b) => a - b) : DURS)

function DurSelect({ value, onChange, label = 'Duración', auto }: { value?: number; onChange: (m: number | undefined) => void; label?: string; auto?: number }) {
  return (
    <Field label={label}>
      <select className={inputClass} value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : undefined)}>
        {auto && <option value="">Auto · {fmtDur(auto)}</option>}
        {dursWith(value).map((m) => (
          <option key={m} value={m}>
            {fmtDur(m)}
          </option>
        ))}
      </select>
    </Field>
  )
}

/** Hora fija opcional: sin ella, empieza al terminar lo anterior más el camino. */
function FixedTime({ on, time, auto, onChange }: { on: boolean; time: string; auto?: string; onChange: (on: boolean, time: string) => void }) {
  return (
    <div className="rounded-xl bg-slate-100 p-3">
      <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
        <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked, time || auto || '')} />
        📌 Empieza a una hora fija
      </label>
      {on ? (
        <input type="time" aria-label="Hora fija" className={`${inputClass} mt-2`} value={time} onChange={(e) => onChange(true, e.target.value)} />
      ) : (
        <p className="mt-1 text-xs text-slate-500">
          {auto ? `Ahora empieza a las ${auto}. ` : ''}La hora se calcula sola, al terminar lo anterior más el camino. Fíjala si hay reserva, boletas o función.
        </p>
      )}
    </div>
  )
}

/** Inicio calculado de algo que ya está en un día. */
function plannedStart(trip: Trip, day: number, id: string): string | undefined {
  const p = day >= 0 ? dayPlan(trip, day).items.find((x) => x.id === id) : undefined
  return p && clock(p.start)
}

type RowNav = {
  p: Planned
  n: number
  prev?: From
  color: string
  onOpen: () => void
  onUp?: () => void
  onDown?: () => void
  onDur: (m: number | undefined) => void
  onGrab: (e: React.PointerEvent) => void
}

/** Subir, arrastrar y bajar. */
function Handle({ onUp, onDown, onGrab }: Pick<RowNav, 'onUp' | 'onDown' | 'onGrab'>) {
  return (
    <div className="flex shrink-0 select-none flex-col items-center self-center text-slate-400">
      <button disabled={!onUp} onClick={onUp} className="px-2 py-1 text-xs leading-none disabled:opacity-20" aria-label="Subir">
        ▲
      </button>
      <span onPointerDown={onGrab} title="Arrastra para mover" className="cursor-grab touch-none px-2.5 py-2 text-xl leading-none active:cursor-grabbing">
        ⠿
      </span>
      <button disabled={!onDown} onClick={onDown} className="px-2 py-1 text-xs leading-none disabled:opacity-20" aria-label="Bajar">
        ▼
      </button>
    </div>
  )
}

/** Duración que se cambia con un toque; lo que sigue se corre solo. */
function DurChip({ p, onDur }: Pick<RowNav, 'p' | 'onDur'>) {
  const own = itemDur(p.x)
  return (
    <span className="relative mt-1 inline-flex items-center rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent">
      ⏱️ {own ? '' : '~'}
      {fmtDur(p.dur)} ▾
      <select
        aria-label="Cambiar duración"
        className="absolute inset-0 w-full cursor-pointer text-base opacity-0"
        value={own ?? ''}
        onChange={(e) => onDur(e.target.value ? Number(e.target.value) : undefined)}
      >
        {p.x.kind === 'stop' && <option value="">Automática</option>}
        {p.x.kind === 'block' && !own && <option value="">{fmtDur(p.dur)}</option>}
        {dursWith(own).map((m) => (
          <option key={m} value={m}>
            {fmtDur(m)}
          </option>
        ))}
      </select>
    </span>
  )
}

const span = (p: Planned) => `${p.fixed ? '📌 ' : ''}${clock(p.start)}–${clock(p.end)}`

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

export function StopEditor({ trip, loc, onClose, onVote }: { trip: Trip; loc: Loc; onClose: () => void; onVote?: (id: string) => void }) {
  const s = listOf(trip, loc.day)[loc.i]
  const [time, setTime] = useState(s?.time ?? '')
  const [fixed, setFixed] = useState(!!s && fixedAt(asItem(s)) !== undefined)
  const [dur, setDur] = useState<number | undefined>(s ? itemDur(asItem(s)) : undefined)
  const [notes, setNotes] = useState(s?.notes ?? '')
  const [day, setDay] = useState(loc.day)
  if (!s) return null
  if (s.event) return <EventSheet trip={trip} day={loc.day} cur={asItem(s)} onClose={onClose} onVote={onVote} />
  if (s.place.source === 'manual') return <CustomStopSheet trip={trip} day={loc.day} loc={loc} onClose={onClose} />
  const save = () => {
    updateTrip(trip.id, (t) => {
      // por id: alguien más pudo moverlo mientras se editaba
      const cur = findItem(t, s.id)
      if (cur?.x.kind !== 'stop') return t
      const at = fixed && time ? time : undefined
      return saveItem(t, asItem({ ...cur.x.s, time: at, fixed: at ? true : undefined, dur, end: undefined, notes: notes || undefined }), day === loc.day ? cur.day : day)
    })
    onClose()
  }
  const remove = () => {
    updateTrip(trip.id, (t) => removeItem(t, s.id))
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
          <DurSelect value={dur} onChange={setDur} label="¿Cuánto tiempo?" auto={durOf(asItem({ ...s, dur: undefined, end: undefined }))} />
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
        {day >= 0 && <FixedTime on={fixed} time={time} auto={plannedStart(trip, loc.day, s.id)} onChange={(on, v) => (setFixed(on), setTime(v))} />}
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
            {trip.ideas.map((s) => (
              <button
                key={s.id}
                className="rounded-full bg-panel px-3 py-1.5 text-sm active:bg-accent-soft"
                onClick={() => {
                  updateTrip(trip.id, (t) => moveTo(t, s.id, day, null))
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

/** Lugar escrito a mano: nombre, hora y ubicación opcional. Nuevo o editando. */
function CustomStopSheet({ trip, day, loc, onClose }: { trip: Trip; day: number; loc?: Loc; onClose: () => void }) {
  const cur = loc ? listOf(trip, loc.day)[loc.i] : undefined
  const [name, setName] = useState(cur?.place.name ?? '')
  const [kind, setKind] = useState(cur?.place.kind ?? '')
  const [time, setTime] = useState(cur?.time ?? '')
  const [fixed, setFixed] = useState(!!cur && fixedAt(asItem(cur)) !== undefined)
  const [dur, setDur] = useState<number | undefined>(cur ? itemDur(asItem(cur)) : undefined)
  const [notes, setNotes] = useState(cur?.notes ?? '')
  const [toDay, setToDay] = useState(loc?.day ?? day)
  const [where, setWhere] = useState<Place | undefined>(cur && !cur.place.noLoc ? cur.place : undefined)
  const [id] = useState(() => cur?.id ?? uid())
  const bad = !name.trim()

  const save = () => {
    const title = name.trim()
    const place = namedPlace(trip, title, where, where === cur?.place, kind.trim() || undefined)
    const at = fixed && time ? time : undefined
    const stop: Stop = {
      id,
      place,
      time: at,
      fixed: at ? true : undefined,
      dur,
      link: cur?.link,
      notes: notes.trim() || undefined,
      done: cur?.done,
    }
    updateTrip(trip.id, (t) => saveItem(t, asItem(stop), toDay))
    onClose()
  }
  const remove = () => {
    updateTrip(trip.id, (t) => removeItem(t, id))
    onClose()
  }

  return (
    <Sheet title={cur ? 'Editar lugar' : '✍️ Lugar a mano'} onClose={onClose}>
      <div className="space-y-4">
        <Field label="Nombre">
          <input
            className={inputClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Donde la tía, la panadería de la esquina…"
            autoFocus={!cur}
          />
        </Field>
        <Field label="Tipo (opcional)">
          <input className={inputClass} value={kind} onChange={(e) => setKind(e.target.value)} placeholder="Restaurante, mirador, casa…" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <DurSelect value={dur} onChange={setDur} auto={durOf(asItem({ id, place: { name, lat: 0, lon: 0, kind } }))} />
          <DaySelect trip={trip} value={toDay} onChange={setToDay} />
        </div>
        {toDay >= 0 && <FixedTime on={fixed} time={time} auto={cur && loc && plannedStart(trip, loc.day, id)} onChange={(on, v) => (setFixed(on), setTime(v))} />}
        <Field label="Ubicación (opcional)" hint="Con ubicación cuenta en las distancias del día y sale en el mapa.">
          <LocationPicker
            value={where}
            near={trip.destination}
            optional
            onChange={(p) => {
              setWhere(p)
              if (p && !name.trim()) setName(p.name)
            }}
          />
        </Field>
        <Field label="Notas">
          <textarea
            className={`${inputClass} min-h-16`}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Horario, qué pedir…"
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

/** Lugar con el nombre que puso el usuario. Si el sitio se llama distinto (el teatro del concierto), queda en la dirección. */
function namedPlace(trip: Trip, name: string, where: Place | undefined, same: boolean, kind?: string): Place {
  if (!where) return { name, lat: trip.destination.lat, lon: trip.destination.lon, kind, source: 'manual', noLoc: true }
  const address = same || where.name === name ? where.address : [where.name, where.address].filter(Boolean).join(', ')
  return { ...where, name, address, kind: kind ?? where.kind, noLoc: undefined }
}

function DaySelect({ trip, value, onChange, ideas = true }: { trip: Trip; value: number; onChange: (d: number) => void; ideas?: boolean }) {
  return (
    <Field label="Día">
      <select className={inputClass} value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {ideas && <option value={-1}>💡 Ideas (sin día)</option>}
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
          {d.title ? ` · “${d.title}”` : ''}) a otro día. Se conservan el orden, las duraciones y las horas fijas.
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
                ['merge', '➕ Juntar', `Todo queda en el Día ${to + 1}, intercalado por hora, y el Día ${day + 1} queda libre.`],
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
  const lost = n ? trip.days.slice(n).reduce((k, d) => k + d.stops.filter((s) => !isRoutine(s)).length, 0) : 0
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

/** Evento (desayuno, descanso, concierto…): nuevo o editando. Con votación se guarda como franja; si no, como parada. */
function EventSheet({ trip, day, cur, onClose, onVote }: { trip: Trip; day: number; cur?: DayItem; onClose: () => void; onVote?: (id: string) => void }) {
  const old = cur && eventOf(cur)
  const [id] = useState(() => (cur ? itemId(cur) : uid()))
  const [name, setName] = useState(old?.title ?? '')
  const [icon, setIcon] = useState(old?.icon)
  const [time, setTime] = useState((cur && fixedAt(cur) !== undefined && itemStart(cur)) || '')
  const [fixed, setFixed] = useState(!!time)
  const [dur, setDur] = useState<number | undefined>(cur ? durOf(cur) : 60)
  const [where, setWhere] = useState(old?.place)
  const [link, setLink] = useState(old?.link ?? '')
  const [notes, setNotes] = useState(old?.notes ?? '')
  const [toDay, setToDay] = useState(day)
  const voting = !!old?.options
  const badLink = !!link.trim() && !/^https?:\/\//.test(link.trim())
  const bad = !name.trim() || badLink
  // un evento viejo puede tener un icono que ya no está en la lista
  const icons = icon && !EVENT_ICONS.some((x) => x.icon === icon) ? [{ icon, label: 'Actual' }, ...EVENT_ICONS] : EVENT_ICONS

  const save = (vote = false) => {
    const title = name.trim()
    const at = fixed && time ? time : undefined
    const place = namedPlace(trip, title, where, cur?.kind === 'stop' && where === cur.s.place, 'Evento')
    const common = { id, icon, dur, fixed: at ? true : undefined, link: link.trim() || undefined, notes: notes.trim() || undefined }
    updateTrip(trip.id, (t) => {
      // conservar los votos que haya ahora (pudieron llegar mientras se editaba)
      const options = findBlock(t, id)?.block.options
      if (vote || options?.length) {
        const b: Block = { ...common, title, from: at ?? '09:00', place: where && place, options }
        return saveItem(t, { kind: 'block', b }, toDay)
      }
      return saveItem(t, asItem({ ...common, place, time: at, event: true, done: cur?.kind === 'stop' ? cur.s.done : undefined }), toDay)
    })
    if (vote) onVote?.(id)
    else onClose()
  }
  const remove = () => {
    updateTrip(trip.id, (t) => removeItem(t, id))
    onClose()
  }

  return (
    <Sheet title={cur ? 'Editar evento' : 'Nuevo evento'} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {BLOCK_PRESETS.map((p) => (
            <button
              key={p.title}
              onClick={() => (setName(p.title), setIcon(p.icon))}
              className={`rounded-full px-3 py-1.5 text-sm ${name === p.title ? 'bg-accent text-white' : 'bg-panel'}`}
            >
              {p.icon} {p.title}
            </button>
          ))}
        </div>
        <Field label="Qué">
          <input className={inputClass} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Desayuno en el hotel, siesta, concierto…" />
        </Field>
        <div>
          <div className="mb-1 text-sm font-medium text-slate-700">Icono</div>
          <div className="flex flex-wrap gap-1.5">
            {[{ icon: undefined, label: 'Sin icono' }, ...icons].map((x) => (
              <button
                key={x.label}
                onClick={() => setIcon(x.icon)}
                aria-label={x.label}
                title={x.label}
                aria-pressed={icon === x.icon}
                className={`flex h-10 w-10 items-center justify-center rounded-xl text-xl ${icon === x.icon ? 'bg-accent-soft ring-2 ring-accent' : 'bg-panel'}`}
              >
                {x.icon ?? <span className="text-sm text-slate-400">✕</span>}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <DurSelect value={dur} onChange={setDur} />
          <DaySelect trip={trip} value={toDay} onChange={setToDay} ideas={!voting} />
        </div>
        {toDay >= 0 && <FixedTime on={fixed} time={time} auto={cur && plannedStart(trip, day, id)} onChange={(on, v) => (setFixed(on), setTime(v))} />}
        <Field label="Dónde es (opcional)" hint="Con ubicación cuenta en las distancias del día y sale en el mapa.">
          <LocationPicker value={where} near={trip.destination} optional onChange={setWhere} />
        </Field>
        <Field label="Enlace (boletas, información)">
          <input className={inputClass} value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" inputMode="url" />
          {badLink && <p className="mt-1 text-sm text-red-700">Tiene que empezar por https://</p>}
        </Field>
        <Field label="Notas">
          <textarea className={`${inputClass} min-h-16`} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Precio, con quién, qué llevar…" />
        </Field>
        <div className="flex gap-2">
          {cur && (
            <Button variant="danger" onClick={remove}>
              Quitar
            </Button>
          )}
          <Button className="flex-1" disabled={bad} onClick={() => save()}>
            {cur ? 'Guardar' : 'Agregar'}
          </Button>
        </div>
        {onVote && toDay >= 0 && (
          <Button variant="soft" className="w-full" disabled={bad} onClick={() => save(true)}>
            🗳️ {voting ? 'Guardar e ir a la votación' : 'Guardar y poner a votación'}
          </Button>
        )}
      </div>
    </Sheet>
  )
}

function EventRow({ ev, p, n, prev, color, onOpen, onDur, ...grip }: RowNav & { ev: EventView }) {
  const warn = p.warn
  const lead = ev.options && leader(ev.options)
  return (
    <>
      <Leg from={prev} to={ev.place} color={color} gap={p.gap} />
      <div className="my-1.5 flex items-center gap-3">
        <div
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${ev.place ? 'text-white' : 'bg-slate-200 text-slate-600'}`}
          style={ev.place && { background: color }}
        >
          {n}
        </div>
        <div className="relative min-w-0 flex-1 rounded-xl bg-slate-100 px-2.5 py-2">
          <button onClick={onOpen} className="flex w-full items-center gap-2 text-left text-sm active:opacity-70">
            <Warn text={warn} />
            {ev.icon && <span className="shrink-0 text-base">{ev.icon}</span>}
            <span className="min-w-0 flex-1 text-slate-700">
              <span className="block">
                <span className="mr-1.5 font-medium text-slate-500">{span(p)}</span>
                {ev.title}
              </span>
              {ev.where && <span className="block truncate text-xs text-slate-500">📍 {ev.where}</span>}
              {ev.link && (
                <a href={ev.link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-xs font-semibold text-accent">
                  Boletas / info ↗
                </a>
              )}
              {ev.notes && <span className="block text-slate-600">📝 {ev.notes}</span>}
              {ev.options && (
                <span className="block truncate text-xs text-violet-700">
                  🗳️ {ev.options.length} {ev.options.length === 1 ? 'plan' : 'planes'}
                  {lead ? ` · va ganando ${lead.title}` : ' · sin votos'}
                </span>
              )}
              {warn && <span className="block truncate text-xs text-amber-700">⚠️ {warn}</span>}
            </span>
            {ev.options && <span className="shrink-0 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-700">Votar</span>}
            {ev.place?.photo && (
              <img src={ev.place.photo} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-lg object-cover" onError={(e) => (e.currentTarget.style.display = 'none')} />
            )}
          </button>
          <DurChip p={p} onDur={onDur} />
        </div>
        <Handle {...grip} />
      </div>
    </>
  )
}

function StopRow({ s, p, n, color, prev, onOpen, onDur, ...grip }: RowNav & { s: Stop }) {
  const warn = p.warn
  return (
    <>
      <Leg from={prev} to={s.place} color={color} gap={p.gap} />
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white" style={{ background: color }}>
          {n}
        </div>
        <div className="relative min-w-0 flex-1">
          <button onClick={onOpen} className="block w-full text-left active:opacity-70">
            <Warn text={warn} />
            <div className="pr-3 font-medium leading-snug">
              <span className="mr-1.5 text-accent">{span(p)}</span>
              {s.place.name}
            </div>
            {s.place.kind && <div className="text-xs text-slate-500 first-letter:uppercase">{s.place.kind}</div>}
            {s.place.noLoc && <div className="text-xs text-amber-700">Sin ubicación · no cuenta en distancias</div>}
            {s.link && (
              <a href={s.link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-xs font-semibold text-accent">
                Boletas / info ↗
              </a>
            )}
            {s.notes && <div className="mt-0.5 text-sm text-slate-600">📝 {s.notes}</div>}
            {warn && <div className="mt-0.5 text-xs text-amber-700">⚠️ {warn}</div>}
          </button>
          <DurChip p={p} onDur={onDur} />
        </div>
        {s.place.photo && (
          <button onClick={onOpen} className="shrink-0">
            <img src={s.place.photo} alt="" loading="lazy" className="h-12 w-12 rounded-lg object-cover" onError={(e) => (e.currentTarget.style.display = 'none')} />
          </button>
        )}
        <Handle {...grip} />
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
  const [eventEdit, setEventEdit] = useState<{ day: number; cur?: DayItem } | null>(null)
  const [voting, setVoting] = useState<string | null>(null)
  const [baseEdit, setBaseEdit] = useState(false)
  const [proposing, setProposing] = useState<number | null>(null)
  const [movingDay, setMovingDay] = useState<number | null>(null)
  const openEvent = (day: number, x: DayItem) => (x.kind === 'block' && x.b.options?.length ? setVoting(x.b.id) : setEventEdit({ day, cur: x }))
  const goVote = (id: string) => {
    setEventEdit(null)
    setEditing(null)
    setVoting(id)
  }
  const move = (id: string, dir: -1 | 1) => updateTrip(trip.id, (t) => moveItem(t, id, dir))
  const { isClosed, setClosed } = useCollapsed(trip.id)
  const allDates = trip.days.map((d) => d.date)
  const allClosed = allDates.every(isClosed)
  const { drag, start: grab } = useDrag((id, day, before) => updateTrip(trip.id, (t) => moveTo(t, id, day, before)))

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
        {trip.days.length > 1 && (
          <Button size="sm" variant="ghost" onClick={() => setClosed(allDates, !allClosed)}>
            {allClosed ? '▾ Abrir días' : '▸ Colapsar días'}
          </Button>
        )}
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
        const plan = dayPlan(trip, di)
        const items = plan.items
        const closed = isClosed(d.date)
        // lugar anterior con coordenadas (parada o franja con lugar) para medir distancias
        let last: From | undefined = start
          ? { ...start, label: di === 0 ? `🛬 desde ${start.name}` : '🛏️ desde el alojamiento' }
          : di === 0 && home
            ? { ...home, label: '🏠 desde tu origen' }
            : undefined
        return (
          <section key={d.date} data-day={di} className={`rounded-2xl bg-panel p-4 ${drag?.day === di ? 'ring-2 ring-accent/40' : ''}`}>
            <div className={`flex items-baseline gap-2 ${closed ? 'mb-1' : 'mb-3'}`}>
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
              <button
                onClick={() => setClosed([d.date], !closed)}
                aria-expanded={!closed}
                aria-label={`${closed ? 'Abrir' : 'Colapsar'} el día ${di + 1}`}
                className="-my-2 -mr-2 shrink-0 self-center px-3 py-2 text-slate-400"
              >
                <span className={`inline-block transition-transform ${closed ? '-rotate-90' : ''}`}>▼</span>
              </button>
            </div>
            {closed ? (
              <button onClick={() => setClosed([d.date], false)} className="block w-full text-left text-sm text-slate-500">
                {items.length === 0 ? 'Día libre' : `${items.length} ${items.length === 1 ? 'actividad' : 'actividades'} · ${clock(items[0].start)}–${clock(plan.end)}`}
              </button>
            ) : (
              <>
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
                {d.stops.length === 0 && !d.blocks?.length && <p className="mb-2 text-sm text-slate-400">Día libre. Agrega lugares o eventos.</p>}
                {items.length > 0 && (
                  <label className="mb-2 flex w-fit items-center gap-2 text-sm text-slate-600">
                    ⏰ {start ? 'Sales a las' : 'Empiezas a las'}
                    <input
                      type="time"
                      className="rounded-lg border border-line bg-white px-2 py-1 text-base font-semibold text-accent outline-none focus:border-accent"
                      value={clock(plan.start)}
                      min={di === 0 ? trip.arriveTime : undefined}
                      onChange={(e) => {
                        const v = e.target.value
                        if (toMin(v) !== undefined) updateTrip(trip.id, (t) => ((t.days[di].start = v), t))
                      }}
                    />
                  </label>
                )}
                {items.map((p, k) => {
                  const { x, id } = p
                  const prev = last
                  const held = drag?.id === id
                  const nav = {
                    p,
                    n: k + 1,
                    color,
                    prev,
                    onUp: k > 0 ? () => move(id, -1) : undefined,
                    onDown: k < items.length - 1 ? () => move(id, 1) : undefined,
                    onDur: (m: number | undefined) => updateTrip(trip.id, (t) => setItemDur(t, id, m)),
                    onGrab: (e: React.PointerEvent) => grab(e, id),
                  }
                  const row = (el: React.ReactNode) => (
                    <div
                      key={id}
                      data-item={id}
                      className={`relative ${held ? 'pointer-events-none z-10 rounded-xl bg-white/90 shadow-lg ring-1 ring-accent' : ''}`}
                      style={held ? { transform: `translateY(${drag.dy}px)` } : undefined}
                    >
                      {drag?.day === di && drag.before === id && <div className="absolute inset-x-0 -top-0.5 h-1 rounded-full bg-accent" />}
                      {el}
                    </div>
                  )
                  const ev = eventOf(x)
                  if (ev) {
                    if (ev.place) last = ev.place
                    return row(<EventRow ev={ev} {...nav} onOpen={() => openEvent(di, x)} />)
                  }
                  if (x.kind !== 'stop') return null
                  const { s, i } = x
                  if (!s.place.noLoc) last = s.place
                  return row(<StopRow s={s} {...nav} onOpen={() => setEditing({ day: di, i })} />)
                })}
                {drag?.day === di && drag.before === null && <div className="h-1 rounded-full bg-accent" />}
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
                {plan.leave && (
                  <p className={`mt-1 text-xs ${plan.leave.warn ? 'text-amber-700' : 'text-slate-500'}`}>
                    {plan.leave.warn ? `⚠️ ${plan.leave.warn}` : `Llegarías a las ${clock(plan.leave.at)}`}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" variant="soft" onClick={() => setAdding(di)}>
                    + Lugar
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setEventEdit({ day: di })}>
                    + Evento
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
              </>
            )}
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
                  <div className="font-medium">
                    {s.icon} {s.place.name}
                  </div>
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

      {eventEdit && <EventSheet trip={trip} day={eventEdit.day} cur={eventEdit.cur} onClose={() => setEventEdit(null)} onVote={goVote} />}
      {voting && (
        <VoteSheet
          trip={trip}
          blockId={voting}
          onClose={() => setVoting(null)}
          onEdit={() => {
            const h = findBlock(trip, voting)
            setVoting(null)
            if (h) setEventEdit({ day: h.day, cur: { kind: 'block', b: h.block } })
          }}
        />
      )}
      {baseEdit && <BaseSheet trip={trip} onClose={() => setBaseEdit(false)} />}
      {movingDay !== null && <MoveDaySheet trip={trip} day={movingDay} onClose={() => setMovingDay(null)} />}
      {proposing !== null && <ProposeSheet trip={trip} day={proposing} onClose={() => setProposing(null)} />}
      {dates && <DatesSheet trip={trip} onClose={() => setDates(false)} />}
      {editing && <StopEditor trip={trip} loc={editing} onClose={() => setEditing(null)} onVote={goVote} />}
      {adding !== null && <AddPlaceSheet trip={trip} day={adding} onClose={() => setAdding(null)} />}
    </div>
  )
}
