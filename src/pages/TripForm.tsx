import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { createTrip, updateTrip, useStore } from '../lib/store'
import { syncDays } from '../lib/trip'
import type { Place } from '../types'
import PlaceSearch from '../components/PlaceSearch'
import { Button, ErrorBox, Field, Header, inputClass } from '../components/ui'

const CURRENCIES = ['COP', 'USD', 'MXN', 'EUR', 'PEN', 'CLP', 'ARS', 'BRL', 'CAD', 'GBP']

/** Crear viaje (/nuevo) o editar sus datos básicos (/viaje/:id/editar). */
export default function TripForm() {
  const { id } = useParams()
  const trip = useStore((s) => (id ? s.trips[id] : undefined))
  const navigate = useNavigate()
  const [name, setName] = useState(trip?.name ?? '')
  const [dest, setDest] = useState<Place | null>(trip?.destination ?? null)
  const [start, setStart] = useState(trip?.start ?? '')
  const [end, setEnd] = useState(trip?.end ?? '')
  const [currency, setCurrency] = useState(trip?.currency ?? 'COP')
  const [budget, setBudget] = useState(trip?.budget ? String(trip.budget) : '')
  const [notes, setNotes] = useState(trip?.notes ?? '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!dest) return setError('Elige el destino en el buscador')
    if (!start || !end) return setError('Pon las fechas de ida y regreso')
    if (end < start) return setError('El regreso no puede ser antes de la ida')
    const base = { name: name.trim() || dest.name.split(',')[0], destination: dest, start, end, currency, budget: budget ? Number(budget) : undefined, notes: notes || undefined }
    setBusy(true)
    setError(null)
    try {
      if (trip) {
        updateTrip(trip.id, (t) => ({ ...t, ...base, ...syncDays({ ...t, start, end }) }))
        navigate(`/viaje/${trip.id}`, { replace: true })
      } else {
        const t = await createTrip({ ...base, ...syncDays({ start, end, days: [], ideas: [] }), expenses: [], reservations: [], checklist: [] })
        navigate(`/viaje/${t.id}`, { replace: true })
      }
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <>
      <Header title={trip ? 'Editar viaje' : 'Nuevo viaje'} back={trip ? `/viaje/${trip.id}` : '/'} />
      <form onSubmit={submit} className="space-y-4 px-4 py-5">
        <div>
          <span className="mb-1 block text-sm font-medium text-slate-700">Destino</span>
          {dest ? (
            <div className="flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-2.5">
              <span className="flex-1">📍 {dest.name}</span>
              <button type="button" className="text-sm text-accent" onClick={() => setDest(null)}>
                Cambiar
              </button>
            </div>
          ) : (
            <PlaceSearch onPick={setDest} placeholder="Ciudad o lugar: Cartagena, Madrid…" />
          )}
        </div>
        <Field label="Nombre del viaje" hint="Opcional: si lo dejas vacío se usa el destino">
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="Vacaciones en…" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Ida">
            <input type="date" className={inputClass} value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="Regreso">
            <input type="date" className={inputClass} value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Moneda">
            <select className={inputClass} value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label="Presupuesto">
            <input inputMode="decimal" className={inputClass} value={budget} onChange={(e) => setBudget(e.target.value.replace(/[^\d.]/g, ''))} placeholder="Opcional" />
          </Field>
        </div>
        <Field label="Notas">
          <textarea className={`${inputClass} min-h-24`} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {trip && <p className="text-xs text-slate-500">Si acortas las fechas, los lugares de los días que salen pasan a "Ideas".</p>}
        {error && <ErrorBox>{error}</ErrorBox>}
        <Button type="submit" disabled={busy} className="w-full">
          {trip ? 'Guardar' : 'Crear viaje'}
        </Button>
      </form>
    </>
  )
}
