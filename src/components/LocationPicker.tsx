import { useState } from 'react'
import type { Place } from '../types'
import * as api from '../lib/api'
import PlaceSearch from './PlaceSearch'
import TripMap from './TripMap'
import { Button, inputClass } from './ui'

type Mode = 'buscar' | 'enlace' | 'mapa'

/**
 * Elegir la ubicación de algo de tres formas: buscándolo, pegando un enlace de
 * Google Maps (también los cortos de "Compartir") o tocando el mapa.
 */
export default function LocationPicker({
  value,
  near,
  onChange,
  optional,
}: {
  value?: Place
  near: { lat: number; lon: number }
  onChange: (p: Place | undefined) => void
  /** muestra "Sin ubicación" para quitarla */
  optional?: boolean
}) {
  const [mode, setMode] = useState<Mode | null>(value || optional ? null : 'buscar')
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tapped, setTapped] = useState<{ lat: number; lon: number } | null>(null)

  const pick = (p: Place) => {
    onChange({ ...p, noLoc: undefined })
    setMode(null)
    setError(null)
    setLink('')
    setTapped(null)
  }

  const useLink = async () => {
    setBusy(true)
    setError(null)
    try {
      pick(await api.placeFromLink(link, near))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const onTap = async (p: { lat: number; lon: number }) => {
    setTapped(p)
    setBusy(true)
    const found = await api.reversePlace(p).catch(() => null)
    setBusy(false)
    pick({ name: 'Lugar marcado', ...found, ...p, source: 'manual' })
  }

  const tab = (m: Mode, label: string) => (
    <button
      type="button"
      onClick={() => (setMode(m), setError(null))}
      className={`shrink-0 rounded-full px-3 py-1.5 text-sm ${mode === m ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-700'}`}
    >
      {label}
    </button>
  )

  return (
    <div className="space-y-2">
      {value && !value.noLoc && (
        <div className="flex items-start gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm">
          <span>📍</span>
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{value.name}</span>
            {value.address && <span className="block truncate text-xs text-slate-500">{value.address}</span>}
          </span>
          {!mode && (
            <button type="button" className="text-xs font-semibold text-accent" onClick={() => setMode('buscar')}>
              Cambiar
            </button>
          )}
        </div>
      )}
      {!mode && (!value || value.noLoc) && (
        <button type="button" onClick={() => setMode('buscar')} className="rounded-full bg-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-700">
          📍 Agregar ubicación
        </button>
      )}
      {mode && (
        <>
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
            {tab('buscar', '🔎 Buscar')}
            {tab('enlace', '🔗 Enlace de Maps')}
            {tab('mapa', '🗺️ En el mapa')}
          </div>
          {mode === 'buscar' && <PlaceSearch near={near} onPick={pick} placeholder="Nombre o dirección…" />}
          {mode === 'enlace' && (
            <div className="space-y-1.5">
              <div className="flex gap-2">
                <input className={inputClass} value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://maps.app.goo.gl/…" inputMode="url" />
                <Button type="button" variant="soft" disabled={!link.trim() || busy} onClick={useLink}>
                  {busy ? '…' : 'Usar'}
                </Button>
              </div>
              <p className="text-xs text-slate-500">En Google Maps abre el lugar → Compartir → Copiar enlace, y pégalo aquí. También sirven coordenadas como 5.0703, -75.5138.</p>
            </div>
          )}
          {mode === 'mapa' && (
            <div className="space-y-1.5">
              <p className="text-xs text-slate-500">{busy ? 'Buscando qué hay ahí…' : 'Toca el punto exacto en el mapa.'}</p>
              <TripMap
                pins={tapped ? [{ ...tapped, label: 'Aquí', text: '+', color: '#dc2626' }] : []}
                center={value && !value.noLoc ? value : near}
                className="h-64"
                onTap={onTap}
                keepView
              />
            </div>
          )}
          {error && <p className="text-sm text-red-700">{error}</p>}
          {(value || optional) && (
            <div className="flex gap-3 text-sm">
              <button type="button" className="text-slate-500" onClick={() => setMode(null)}>
                {value && !value.noLoc ? 'Dejar como estaba' : 'Cancelar'}
              </button>
              {optional && value && !value.noLoc && (
                <button type="button" className="text-slate-500" onClick={() => (onChange(undefined), setMode(null))}>
                  Quitar ubicación
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
