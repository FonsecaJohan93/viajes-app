import type { Config } from '@netlify/functions'
import { json, userFromRequest } from '../lib/auth.mts'
import type { Place } from '../../src/types.ts'

// Buscador de lugares.
//   GET /api/places?q=texto[&lat=&lon=]          buscar un sitio
//   GET /api/places?suggest=1&lat=&lon=&city=    sitios turísticos cerca del destino
//
// Con GOOGLE_PLACES_API_KEY en Netlify usa Google Places (New): nombre, dirección,
// calificación, tipo, resumen y foto. Sin clave usa OpenStreetMap (Nominatim) para
// buscar y Wikipedia (artículos con coordenadas, ordenados por visitas) para sugerir.

const UA = { 'User-Agent': 'Rumbo-viajes/0.1 (app personal de planeación de viajes)' }

async function google(key: string, textQuery: string, lat?: number, lon?: number, photos = 6): Promise<Place[]> {
  const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask':
        'places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.googleMapsUri,places.primaryTypeDisplayName,places.editorialSummary,places.photos',
    },
    body: JSON.stringify({
      textQuery,
      languageCode: 'es',
      maxResultCount: 12,
      ...(lat !== undefined && lon !== undefined ? { locationBias: { circle: { center: { latitude: lat, longitude: lon }, radius: 40000 } } } : {}),
    }),
  })
  if (!res.ok) throw new Error(`Google Places respondió ${res.status}`)
  const data = (await res.json()) as { places?: any[] }
  const list = data.places ?? []
  return Promise.all(
    list.map(async (p, i): Promise<Place> => {
      let photo: string | undefined
      // La foto se pide aquí para no exponer la clave: Google devuelve una URL pública
      if (i < photos && p.photos?.[0]?.name) {
        const r = await fetch(`https://places.googleapis.com/v1/${p.photos[0].name}/media?maxWidthPx=480&skipHttpRedirect=true&key=${key}`).catch(() => null)
        photo = r?.ok ? ((await r.json()) as { photoUri?: string }).photoUri : undefined
      }
      return {
        name: p.displayName?.text ?? 'Lugar',
        lat: p.location?.latitude,
        lon: p.location?.longitude,
        address: p.formattedAddress,
        kind: p.primaryTypeDisplayName?.text,
        rating: p.rating,
        ratings: p.userRatingCount,
        summary: p.editorialSummary?.text,
        photo,
        url: p.googleMapsUri,
        source: 'google',
      }
    }),
  )
}

// Tipos de OpenStreetMap más comunes, en español
const OSM_KIND: Record<string, string> = {
  city: 'Ciudad', town: 'Pueblo', village: 'Pueblo', museum: 'Museo', park: 'Parque', restaurant: 'Restaurante', cafe: 'Café', hotel: 'Hotel',
  attraction: 'Atracción', viewpoint: 'Mirador', place_of_worship: 'Templo', cathedral: 'Catedral', church: 'Iglesia', aerodrome: 'Aeropuerto',
  stadium: 'Estadio', zoo: 'Zoológico', theatre: 'Teatro', marketplace: 'Mercado', mall: 'Centro comercial', bar: 'Bar', beach: 'Playa',
  monument: 'Monumento', memorial: 'Monumento', artwork: 'Obra de arte', gallery: 'Galería', square: 'Plaza', hostel: 'Hostal', guest_house: 'Hospedaje',
}

async function nominatim(q: string, lat?: number, lon?: number): Promise<Place[]> {
  const u = new URL('https://nominatim.openstreetmap.org/search')
  u.search = new URLSearchParams({ q, format: 'jsonv2', limit: '10', 'accept-language': 'es', addressdetails: '0' }).toString()
  if (lat !== undefined && lon !== undefined) u.searchParams.set('viewbox', `${lon - 0.6},${lat + 0.6},${lon + 0.6},${lat - 0.6}`)
  const res = await fetch(u, { headers: UA })
  if (!res.ok) throw new Error(`OpenStreetMap respondió ${res.status}`)
  const list = (await res.json()) as any[]
  return list.map((p) => {
    const [name, ...rest] = String(p.display_name).split(', ')
    return {
      name: p.name || name,
      lat: Number(p.lat),
      lon: Number(p.lon),
      address: rest.slice(0, 4).join(', '),
      kind: OSM_KIND[p.type] ?? (p.type && !['yes', 'administrative', 'unclassified'].includes(p.type) ? String(p.type).replace(/_/g, ' ') : undefined),
      source: 'osm',
    }
  })
}

async function wikiNear(lang: string, lat: number, lon: number): Promise<(Place & { views: number })[]> {
  const u = new URL(`https://${lang}.wikipedia.org/w/api.php`)
  u.search = new URLSearchParams({
    action: 'query',
    format: 'json',
    generator: 'geosearch',
    ggscoord: `${lat}|${lon}`,
    ggsradius: '10000',
    ggslimit: '50',
    prop: 'coordinates|pageimages|description|extracts|pageviews',
    exintro: '1',
    explaintext: '1',
    exsentences: '2',
    exlimit: '50',
    piprop: 'thumbnail',
    pithumbsize: '480',
    pvipdays: '30',
  }).toString()
  const res = await fetch(u, { headers: UA })
  if (!res.ok) return []
  const pages = Object.values(((await res.json()) as any).query?.pages ?? {}) as any[]
  return pages
    .filter((p) => p.coordinates?.[0])
    .map((p) => ({
      name: p.title,
      lat: p.coordinates[0].lat,
      lon: p.coordinates[0].lon,
      kind: p.description,
      summary: p.extract,
      photo: p.thumbnail?.source,
      url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`,
      source: 'wiki' as const,
      views: Object.values((p.pageviews ?? {}) as Record<string, number | null>).reduce<number>((s, v) => s + (v ?? 0), 0),
    }))
}

// Lo que no es "para visitar": barrios, calles, colegios, divisiones administrativas…
const BORING = /\b(barrio|comuna|corregimiento|vereda|municipio|localidad|colonia|alcaldía|calle|avenida|carrera|autopista|colegio|escuela|universidad|hospital|estación de|neighborhood|street|school|county|township|district|high school|elementary|census|departamento|department|provincia|province|región|region|país|country|state|estado de|capital de|área metropolitana|metropolitan area)\b/i

async function wikiSuggest(lat: number, lon: number, city?: string): Promise<Place[]> {
  const [es, en] = await Promise.all([wikiNear('es', lat, lon), wikiNear('en', lat, lon)])
  const seen = new Set<string>()
  const all = [...es, ...en.map((p) => ({ ...p, views: p.views * 0.6 }))]
    .filter((p) => !BORING.test(`${p.name} ${p.kind ?? ''}`) && (!city || p.name.toLowerCase() !== city.toLowerCase()))
    .sort((a, b) => b.views - a.views)
    .filter((p) => {
      // el mismo sitio en los dos idiomas cae casi en el mismo punto
      const k = `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
  return all.slice(0, 20).map(({ views: _v, ...p }) => p)
}

export default async (req: Request) => {
  if (!userFromRequest(req)) return json({ error: 'Sesión vencida, vuelve a entrar' }, 401)
  const sp = new URL(req.url).searchParams
  const q = sp.get('q')?.trim().slice(0, 120)
  const lat = sp.has('lat') ? Number(sp.get('lat')) : undefined
  const lon = sp.has('lon') ? Number(sp.get('lon')) : undefined
  const city = sp.get('city')?.slice(0, 80) ?? undefined
  const key = Netlify.env.get('GOOGLE_PLACES_API_KEY')
  const provider = key ? 'google' : 'libre'

  try {
    if (sp.get('suggest')) {
      if (lat === undefined || lon === undefined || isNaN(lat) || isNaN(lon)) return json({ error: 'Falta el destino' }, 400)
      const places = key ? await google(key, `principales atracciones turísticas${city ? ` en ${city}` : ''}`, lat, lon, 12) : await wikiSuggest(lat, lon, city)
      return json({ places, provider })
    }
    if (!q || q.length < 2) return json({ places: [], provider })
    const places = key ? await google(key, q, lat, lon) : await nominatim(q, lat, lon)
    return json({ places: places.filter((p) => isFinite(p.lat) && isFinite(p.lon)), provider })
  } catch (e) {
    return json({ error: `No se pudo buscar: ${(e as Error).message}` }, 502)
  }
}

export const config: Config = { path: '/api/places' }
