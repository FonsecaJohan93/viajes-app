/** Distancias y enlaces de mapas. Código puro (cliente y servidor). */

export interface LatLon {
  lat: number
  lon: number
}

/** Distancia en línea recta (km), fórmula del haversine. */
export function km(a: LatLon, b: LatLon): number {
  const R = 6371
  const rad = (d: number) => (d * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLon = rad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function fmtKm(d: number): string {
  if (d < 1) return `${Math.round(d * 1000)} m`
  if (d < 10) return `${d.toFixed(1).replace('.', ',')} km`
  return `${Math.round(d).toLocaleString('es-CO')} km`
}

/**
 * Estimado gordo del tiempo: a pie hasta 1,5 km, carro en ciudad hasta 60 km,
 * carretera hasta 700 km y avión más allá. Solo orienta; Google Maps da el real.
 */
export function travelHint(d: number): string {
  const t = (h: number) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : `${Math.floor(h)} h${Math.round((h % 1) * 60) ? ` ${Math.round((h % 1) * 60)} min` : ''}`)
  if (d <= 1.5) return `🚶 ~${t(d / 4.5)}`
  if (d <= 60) return `🚗 ~${t(d / 25 + 0.1)}`
  if (d <= 700) return `🚗 ~${t((d * 1.3) / 60)}`
  return `✈️ ~${t(d / 750 + 2)}`
}

/** Abre el lugar en Google Maps (por nombre + dirección si la hay; si no, por coordenadas). */
export const mapsPlaceUrl = (p: LatLon & { name?: string; address?: string }) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.name ? [p.name, p.address].filter(Boolean).join(', ') : `${p.lat},${p.lon}`)}`

/** Ruta en Google Maps por varios puntos (máx. 9 paradas intermedias en el enlace). */
export function mapsRouteUrl(points: LatLon[], origin?: LatLon): string | null {
  const pts = origin ? [origin, ...points] : points
  if (pts.length < 2) return null
  const ll = (p: LatLon) => `${p.lat},${p.lon}`
  const mid = pts.slice(1, -1).slice(0, 9).map(ll).join('|')
  return `https://www.google.com/maps/dir/?api=1&origin=${ll(pts[0])}&destination=${ll(pts[pts.length - 1])}${mid ? `&waypoints=${encodeURIComponent(mid)}` : ''}`
}
