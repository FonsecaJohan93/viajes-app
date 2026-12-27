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
 * Minutos de camino para una distancia en línea recta (estimado gordo): a pie hasta 1,5 km,
 * carro en ciudad hasta 60 km, carretera hasta 700 km y avión más allá. Redondea hacia arriba
 * a 5 min. Es el mismo número que se muestra y el que corre los horarios del día.
 */
export function travelMinKm(d: number): number {
  if (d < 0.03) return 0
  const h = d <= 1.5 ? d / 4.5 : d <= 60 ? d / 25 + 0.1 : d <= 700 ? (d * 1.3) / 60 : d / 750 + 2
  return Math.ceil((h * 60) / 5) * 5
}

export const travelMin = (a: LatLon, b: LatLon): number => travelMinKm(km(a, b))

/** El estimado de travelMinKm con su icono. Solo orienta; Google Maps da el real. */
export function travelHint(d: number): string {
  const m = travelMinKm(d)
  if (!m) return 'mismo lugar'
  const t = m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`
  return `${d <= 1.5 ? '🚶' : d <= 700 ? '🚗' : '✈️'} ~${t}`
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
