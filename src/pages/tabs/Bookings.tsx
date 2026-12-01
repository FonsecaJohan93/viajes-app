import { useState } from 'react'
import { RES_ICON, RES_TYPES, type Reservation, type Trip } from '../../types'
import { updateTrip } from '../../lib/store'
import { fmtDay, uid } from '../../lib/trip'
import { mapsPlaceUrl } from '../../lib/geo'
import PlaceSearch from '../../components/PlaceSearch'
import { Button, Empty, Field, inputClass, Sheet } from '../../components/ui'

const TYPE_LABEL: Record<Reservation['type'], string> = {
  vuelo: 'Vuelo',
  hotel: 'Hotel',
  bus: 'Bus',
  auto: 'Carro',
  actividad: 'Actividad',
  restaurante: 'Restaurante',
  otro: 'Otro',
}

const when = (v?: string) => (v ? `${fmtDay(v.slice(0, 10))}${v.length > 10 ? ` · ${v.slice(11, 16)}` : ''}` : 'Sin fecha')

function ResForm({ trip, initial, onClose }: { trip: Trip; initial?: Reservation; onClose: () => void }) {
  const [r, setR] = useState<Reservation>(initial ?? { id: uid(), type: 'hotel', title: '', start: trip.start })
  const [findPlace, setFindPlace] = useState(false)
  const timed = r.type !== 'hotel'
  const save = () => {
    updateTrip(trip.id, (t) => {
      const i = t.reservations.findIndex((x) => x.id === r.id)
      if (i >= 0) t.reservations[i] = r
      else t.reservations.push(r)
      return t
    })
    onClose()
  }
  return (
    <Sheet title={initial ? 'Editar reserva' : 'Nueva reserva'} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {RES_TYPES.map((k) => (
            <button key={k} onClick={() => setR({ ...r, type: k })} className={`rounded-full px-3 py-1.5 text-sm ${r.type === k ? 'bg-accent text-white' : 'bg-panel'}`}>
              {RES_ICON[k]} {TYPE_LABEL[k]}
            </button>
          ))}
        </div>
        <Field label="Nombre">
          <input
            className={inputClass}
            value={r.title}
            onChange={(e) => setR({ ...r, title: e.target.value })}
            placeholder={r.type === 'vuelo' ? 'AV 9312 Bogotá → Cali' : 'Hotel…'}
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={r.type === 'hotel' ? 'Entrada' : 'Sale / empieza'}>
            <input
              type={timed ? 'datetime-local' : 'date'}
              className={inputClass}
              value={(timed ? r.start : r.start?.slice(0, 10)) ?? ''}
              onChange={(e) => setR({ ...r, start: e.target.value || undefined })}
            />
          </Field>
          <Field label={r.type === 'hotel' ? 'Salida' : 'Llega / termina'}>
            <input
              type={timed ? 'datetime-local' : 'date'}
              className={inputClass}
              value={(timed ? r.end : r.end?.slice(0, 10)) ?? ''}
              onChange={(e) => setR({ ...r, end: e.target.value || undefined })}
            />
          </Field>
        </div>
        <Field label="Código de confirmación">
          <input className={`${inputClass} font-mono uppercase`} value={r.code ?? ''} onChange={(e) => setR({ ...r, code: e.target.value || undefined })} />
        </Field>
        <div>
          <span className="mb-1 block text-sm font-medium text-slate-700">Lugar</span>
          {r.place && !findPlace ? (
            <div className="flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-2.5 text-sm">
              <span className="flex-1">📍 {r.place.name}</span>
              <button className="text-accent" onClick={() => setFindPlace(true)}>
                Cambiar
              </button>
            </div>
          ) : findPlace ? (
            <PlaceSearch near={trip.destination} onPick={(p) => (setR({ ...r, place: p }), setFindPlace(false))} />
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setFindPlace(true)}>
              + Buscar el lugar
            </Button>
          )}
        </div>
        <Field label="Notas">
          <textarea
            className={`${inputClass} min-h-20`}
            value={r.notes ?? ''}
            onChange={(e) => setR({ ...r, notes: e.target.value || undefined })}
            placeholder="Equipaje, check-in, teléfono…"
          />
        </Field>
        <div className="flex gap-2">
          {initial && (
            <Button
              variant="danger"
              onClick={() => {
                updateTrip(trip.id, (t) => ((t.reservations = t.reservations.filter((x) => x.id !== r.id)), t))
                onClose()
              }}
            >
              Borrar
            </Button>
          )}
          <Button className="flex-1" disabled={!r.title.trim()} onClick={save}>
            Guardar
          </Button>
        </div>
      </div>
    </Sheet>
  )
}

export default function Bookings({ trip }: { trip: Trip }) {
  const [form, setForm] = useState<Reservation | 'new' | null>(null)
  const list = [...trip.reservations].sort((a, b) => (a.start ?? '9').localeCompare(b.start ?? '9'))
  return (
    <div className="space-y-3">
      <div className="flex items-center">
        <h2 className="flex-1 font-semibold">Reservas y confirmaciones</h2>
        <Button size="sm" onClick={() => setForm('new')}>
          + Reserva
        </Button>
      </div>
      {list.length === 0 && <Empty icon="🎫">Vuelos, hoteles, buses y entradas con su código de confirmación, todo en un solo lugar.</Empty>}
      {list.map((r) => (
        <button key={r.id} onClick={() => setForm(r)} className="flex w-full gap-3 rounded-2xl bg-panel p-4 text-left active:bg-slate-50">
          <span className="text-2xl">{RES_ICON[r.type]}</span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{r.title}</span>
            <span className="block text-sm text-slate-600">
              {when(r.start)}
              {r.end ? ` → ${when(r.end)}` : ''}
            </span>
            {r.code ? (
              <span className="mt-1 inline-block rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-sm font-semibold text-emerald-800">{r.code}</span>
            ) : (
              <span className="mt-1 inline-block rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">Sin confirmar</span>
            )}
            {r.notes && <span className="mt-1 block text-sm text-slate-500">{r.notes}</span>}
            {r.place && (
              <a href={mapsPlaceUrl(r.place)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="mt-1 block text-sm text-accent">
                📍 {r.place.name} ↗
              </a>
            )}
          </span>
        </button>
      ))}
      {form && <ResForm trip={trip} initial={form === 'new' ? undefined : form} onClose={() => setForm(null)} />}
    </div>
  )
}
