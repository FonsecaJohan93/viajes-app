import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

export interface Pin {
  lat: number
  lon: number
  label: string
  /** número o emoji dentro del círculo */
  text?: string
  color: string
  /** dibuja una línea con los pines del mismo grupo, en orden */
  group?: string
}

/** Colores por día (se repiten si hay más días). */
export const DAY_COLORS = ['#0e7490', '#c2410c', '#7c3aed', '#15803d', '#be185d', '#a16207', '#1d4ed8', '#b91c1c']

const icon = (p: Pin) =>
  L.divIcon({
    className: '',
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    html: `<div style="background:${p.color};width:26px;height:26px;border-radius:999px;border:2px solid #fff;box-shadow:0 1px 3px rgb(0 0 0/.35);color:#fff;font:700 12px/22px system-ui;text-align:center">${p.text ?? ''}</div>`,
  })

/** Mapa de OpenStreetMap con Leaflet. Se ajusta para que se vean todos los pines. */
export default function TripMap({
  pins,
  center,
  className = 'h-80',
  onTap,
  keepView,
}: {
  pins: Pin[]
  center: { lat: number; lon: number }
  className?: string
  /** Si está, tocar el mapa llama a esta función con el punto (para agregar lugares a mano). */
  onTap?: (p: { lat: number; lon: number }) => void
  /** No reencuadrar al cambiar los pines (mientras se marca un punto). */
  keepView?: boolean
}) {
  const tap = useRef(onTap)
  tap.current = onTap
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.LayerGroup | null>(null)

  useEffect(() => {
    if (!el.current) return
    const m = L.map(el.current, { zoomControl: true, attributionControl: true }).setView([center.lat, center.lon], 12)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(m)
    map.current = m
    layer.current = L.layerGroup().addTo(m)
    m.on('click', (e: L.LeafletMouseEvent) => tap.current?.({ lat: +e.latlng.lat.toFixed(6), lon: +e.latlng.lng.toFixed(6) }))
    const ro = new ResizeObserver(() => m.invalidateSize())
    ro.observe(el.current)
    return () => {
      ro.disconnect()
      m.remove()
      map.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const m = map.current
    const g = layer.current
    if (!m || !g) return
    g.clearLayers()
    const groups = new Map<string, Pin[]>()
    for (const p of pins) {
      L.marker([p.lat, p.lon], { icon: icon(p), title: p.label })
        .bindPopup(p.label)
        .addTo(g)
      if (p.group) groups.set(p.group, [...(groups.get(p.group) ?? []), p])
    }
    for (const list of groups.values())
      if (list.length > 1)
        L.polyline(
          list.map((p) => [p.lat, p.lon]),
          { color: list[0].color, weight: 3, opacity: 0.6, dashArray: '6 6' },
        ).addTo(g)
    if (keepView) return
    if (pins.length > 1) m.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lon])), { padding: [30, 30], maxZoom: 15 })
    else if (pins.length === 1) m.setView([pins[0].lat, pins[0].lon], 14)
    else m.setView([center.lat, center.lon], 12)
  }, [pins, center.lat, center.lon]) // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className={`z-0 overflow-hidden rounded-2xl bg-slate-200 ${onTap ? 'cursor-crosshair' : ''} ${className}`} />
}
