import { useEffect, useState } from 'react'
import type { Place } from '../types'
import * as api from '../lib/api'
import { fmtKm, km } from '../lib/geo'
import { inputClass } from './ui'

/** Tarjeta de un lugar con lo que se sepa: foto, tipo, calificación, resumen. */
export function PlaceCard({ p, from, children }: { p: Place; from?: { lat: number; lon: number }; children?: React.ReactNode }) {
  return (
    <div className="flex gap-3 rounded-2xl bg-panel p-3">
      {p.photo ? (
        <img src={p.photo} alt="" loading="lazy" className="h-20 w-20 shrink-0 rounded-xl object-cover" />
      ) : (
        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-2xl">📍</div>
      )}
      <div className="min-w-0 flex-1">
        <div className="font-semibold leading-tight">{p.name}</div>
        <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-slate-500">
          {p.kind && <span className="first-letter:uppercase">{p.kind}</span>}
          {p.rating !== undefined && (
            <span className="text-amber-700">
              ★ {p.rating.toFixed(1)}
              {p.ratings ? ` (${p.ratings.toLocaleString('es-CO')})` : ''}
            </span>
          )}
          {from && <span>{fmtKm(km(from, p))} del centro</span>}
        </div>
        {p.summary && <p className="mt-1 line-clamp-2 text-xs text-slate-600">{p.summary}</p>}
        {!p.summary && p.address && <p className="mt-1 line-clamp-1 text-xs text-slate-600">{p.address}</p>}
        {children && <div className="mt-2 flex flex-wrap gap-1.5">{children}</div>}
      </div>
    </div>
  )
}

/** Buscador de lugares (Google si hay clave; si no OpenStreetMap). */
export default function PlaceSearch({
  near,
  onPick,
  placeholder = 'Buscar un lugar, museo, restaurante…',
  autoFocus,
}: {
  near?: { lat: number; lon: number }
  onPick: (p: Place) => void
  placeholder?: string
  autoFocus?: boolean
}) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Place[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [provider, setProvider] = useState<api.Provider | null>(null)

  useEffect(() => {
    if (q.trim().length < 3) return setResults([])
    const t = setTimeout(async () => {
      setBusy(true)
      setError(null)
      try {
        const r = await api.searchPlaces(q, near)
        setResults(r.places)
        setProvider(r.provider)
      } catch (e) {
        setError((e as Error).message)
      } finally {
        setBusy(false)
      }
    }, 450)
    return () => clearTimeout(t)
  }, [q, near?.lat, near?.lon]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-2">
      <input className={inputClass} value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} autoFocus={autoFocus} enterKeyHint="search" />
      {busy && <p className="text-xs text-slate-500">Buscando…</p>}
      {error && <p className="text-xs text-red-700">{error}</p>}
      {results.map((p, i) => (
        <button key={`${p.lat},${p.lon},${i}`} onClick={() => onPick(p)} className="block w-full text-left active:opacity-70">
          <PlaceCard p={p} />
        </button>
      ))}
      {!busy && q.trim().length >= 3 && !results.length && !error && <p className="text-xs text-slate-500">Sin resultados. Prueba con otro nombre o agrega la ciudad.</p>}
      {provider && results.length > 0 && (
        <p className="text-[11px] text-slate-400">{provider === 'google' ? 'Datos de Google Places' : 'Datos de © OpenStreetMap'}</p>
      )}
    </div>
  )
}
