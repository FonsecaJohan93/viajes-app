import { useEffect, useState } from 'react'
import type { Place, Trip } from '../../types'
import * as api from '../../lib/api'
import { fmtDay } from '../../lib/trip'
import { mapsPlaceUrl } from '../../lib/geo'
import { PlaceCard } from '../../components/PlaceSearch'
import PlaceSearch from '../../components/PlaceSearch'
import { addStop } from './Itinerary'
import { Button, Empty, ErrorBox, Sheet } from '../../components/ui'

const cacheKey = (t: Trip) => `rumbo:sug:${t.destination.lat.toFixed(3)},${t.destination.lon.toFixed(3)}`

/** Sugerencias de sitios turísticos del destino + buscador. */
export default function Explore({ trip }: { trip: Trip }) {
  const [places, setPlaces] = useState<Place[] | null>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(cacheKey(trip)) ?? 'null')
    } catch {
      return null
    }
  })
  const [provider, setProvider] = useState<api.Provider | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [picking, setPicking] = useState<Place | null>(null)
  const [added, setAdded] = useState<Set<string>>(new Set())
  const saved = new Set([...trip.ideas, ...trip.days.flatMap((d) => d.stops)].map((s) => s.place.name.toLowerCase()))

  useEffect(() => {
    if (places) return
    api.suggestPlaces(trip.destination, trip.destination.name.split(',')[0]).then(
      (r) => {
        setPlaces(r.places)
        setProvider(r.provider)
        try {
          sessionStorage.setItem(cacheKey(trip), JSON.stringify(r.places))
        } catch {
          /* nada */
        }
      },
      (e) => setError(e.message),
    )
  }, [trip.destination.lat, trip.destination.lon]) // eslint-disable-line react-hooks/exhaustive-deps

  const put = (p: Place, day: number) => {
    addStop(trip.id, day, p)
    setAdded(new Set(added).add(p.name.toLowerCase()))
    setPicking(null)
  }

  return (
    <div className="space-y-5">
      <section>
        <h2 className="mb-2 font-semibold">🔎 Buscar un lugar</h2>
        <PlaceSearch near={trip.destination} onPick={setPicking} placeholder={`Restaurantes, museos… en ${trip.destination.name.split(',')[0]}`} />
      </section>

      <section>
        <h2 className="mb-1 font-semibold">✨ Qué ver en {trip.destination.name.split(',')[0]}</h2>
        <p className="mb-3 text-xs text-slate-500">
          {provider === 'google' || places?.[0]?.source === 'google'
            ? 'Principales atracciones según Google.'
            : 'Los sitios con artículo en Wikipedia más visitados cerca del destino. Con una clave de Google Places se verían calificaciones y fotos de Google.'}
        </p>
        {error && <ErrorBox>{error}</ErrorBox>}
        {!places && !error && <p className="text-sm text-slate-500">Buscando sugerencias…</p>}
        {places?.length === 0 && <Empty icon="🤷">No encontré sugerencias para este destino.</Empty>}
        <div className="space-y-2">
          {places?.map((p) => {
            const have = saved.has(p.name.toLowerCase()) || added.has(p.name.toLowerCase())
            return (
              <PlaceCard key={`${p.lat},${p.lon}`} p={p} from={trip.destination}>
                {have ? (
                  <span className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700">✓ En el viaje</span>
                ) : (
                  <>
                    <Button size="sm" variant="soft" onClick={() => put(p, -1)}>
                      💡 A ideas
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setPicking(p)}>
                      + A un día
                    </Button>
                  </>
                )}
                <a href={p.url ?? mapsPlaceUrl(p)} target="_blank" rel="noreferrer" className="px-1 py-1.5 text-xs font-semibold text-accent">
                  Ver ↗
                </a>
              </PlaceCard>
            )
          })}
        </div>
      </section>

      {picking && (
        <Sheet title={`¿Cuándo vas a ${picking.name}?`} onClose={() => setPicking(null)}>
          <div className="grid gap-2">
            <Button variant="soft" onClick={() => put(picking, -1)}>
              💡 Guardar en ideas (sin día)
            </Button>
            {trip.days.map((d, i) => (
              <Button key={d.date} variant="ghost" onClick={() => put(picking, i)} className="text-left first-letter:uppercase">
                Día {i + 1} · {fmtDay(d.date)}
                {d.title ? ` — ${d.title}` : ''}
              </Button>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  )
}
