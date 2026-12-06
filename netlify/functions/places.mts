import type { Config } from '@netlify/functions'
import { getStore } from '@netlify/blobs'
import { json, userFromRequest } from '../lib/auth.mts'
import type { Place } from '../../src/types.ts'
import { coordsFromText, nameFromMapsUrl } from '../../src/lib/trip.ts'

// Buscador de lugares.
//   GET /api/places?q=texto[&lat=&lon=]          buscar un sitio
//   GET /api/places?suggest=1&lat=&lon=&city=    sitios turísticos cerca del destino
//   GET /api/places?rev=1&lat=&lon=              qué hay en ese punto (para agregar desde el mapa)
//   GET /api/places?photo=1&name=&lat=&lon=      una foto del lugar (Google o Wikipedia)
//   GET /api/places?link=<enlace de Google Maps>  el lugar de ese enlace (también enlaces cortos maps.app.goo.gl)
//
// Con GOOGLE_PLACES_API_KEY en Netlify usa Google Places (New): nombre, dirección,
// calificación, tipo, resumen y foto. Sin clave usa OpenStreetMap (Nominatim) para
// buscar y Wikipedia (artículos con coordenadas, ordenados por visitas) para sugerir.

const UA = {
  'User-Agent': 'Rumbo-viajes/0.1 (app personal de planeación de viajes)',
}

// Tope diario de llamadas a Google (búsqueda + cada foto cuentan una). Al llegar, se usa
// OpenStreetMap/Wikipedia hasta el día siguiente (hora de Colombia). GOOGLE_DAILY_LIMIT lo cambia.
const LIMIT = Number(Netlify.env.get('GOOGLE_DAILY_LIMIT')) || 200
const today = () => new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10)

/** Aparta n llamadas del cupo del día. false = ya no hay cupo. */
async function spend(n = 1): Promise<boolean> {
  const store = getStore({ name: 'usage', consistency: 'strong' })
  const k = `google:${today()}`
  const used = Number((await store.get(k).catch(() => null)) ?? 0)
  if (used + n > LIMIT) return false
  await store.set(k, String(used + n)).catch(() => null)
  return true
}

/** Google si hay clave, cupo y responde; si no, el plan B gratis. */
async function googleOr(
  key: string | undefined,
  run: (key: string) => Promise<Place[]>,
  fallback: () => Promise<Place[]>,
): Promise<{ places: Place[]; provider: 'google' | 'libre' }> {
  if (key) {
    const g = await run(key).catch((e) => (console.warn('Google Places:', (e as Error).message), null))
    if (g) return { places: g, provider: 'google' }
  }
  return { places: await fallback(), provider: 'libre' }
}

async function google(key: string, textQuery: string, lat?: number, lon?: number, photos = 4): Promise<Place[]> {
  if (!(await spend(1))) throw new Error('tope diario alcanzado')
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
      ...(lat !== undefined && lon !== undefined
        ? {
            locationBias: {
              circle: {
                center: { latitude: lat, longitude: lon },
                radius: 40000,
              },
            },
          }
        : {}),
    }),
  })
  if (!res.ok) throw new Error(`Google Places respondió ${res.status}`)
  const data = (await res.json()) as { places?: any[] }
  const list = data.places ?? []
  return Promise.all(
    list.map(async (p, i): Promise<Place> => {
      let photo: string | undefined
      // La foto se pide aquí para no exponer la clave: Google devuelve una URL pública
      if (i < photos && p.photos?.[0]?.name && (await spend(1))) {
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
  city: 'Ciudad',
  town: 'Pueblo',
  village: 'Pueblo',
  museum: 'Museo',
  park: 'Parque',
  restaurant: 'Restaurante',
  cafe: 'Café',
  hotel: 'Hotel',
  attraction: 'Atracción',
  viewpoint: 'Mirador',
  place_of_worship: 'Templo',
  cathedral: 'Catedral',
  church: 'Iglesia',
  aerodrome: 'Aeropuerto',
  stadium: 'Estadio',
  zoo: 'Zoológico',
  theatre: 'Teatro',
  marketplace: 'Mercado',
  mall: 'Centro comercial',
  bar: 'Bar',
  beach: 'Playa',
  monument: 'Monumento',
  memorial: 'Monumento',
  artwork: 'Obra de arte',
  gallery: 'Galería',
  square: 'Plaza',
  hostel: 'Hostal',
  guest_house: 'Hospedaje',
}

async function nominatim(q: string, lat?: number, lon?: number): Promise<Place[]> {
  const u = new URL('https://nominatim.openstreetmap.org/search')
  u.search = new URLSearchParams({
    q,
    format: 'jsonv2',
    limit: '10',
    'accept-language': 'es',
    addressdetails: '0',
  }).toString()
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
const BORING =
  /\b(barrio|comuna|corregimiento|vereda|municipio|localidad|colonia|alcaldía|calle|avenida|carrera|autopista|colegio|escuela|universidad|hospital|estación de|neighborhood|street|school|county|township|district|high school|elementary|census|departamento|department|provincia|province|región|region|país|country|state|estado de|capital de|área metropolitana|metropolitan area)\b/i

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

async function reverse(lat: number, lon: number): Promise<Place | null> {
  const u = new URL('https://nominatim.openstreetmap.org/reverse')
  u.search = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
    format: 'jsonv2',
    zoom: '18',
    'accept-language': 'es',
  }).toString()
  const res = await fetch(u, { headers: UA })
  if (!res.ok) return null
  const p = (await res.json()) as any
  if (!p?.display_name) return null
  const parts = String(p.display_name).split(', ')
  return {
    name: p.name || parts[0],
    lat,
    lon,
    address: parts.slice(p.name ? 1 : 0, 5).join(', '),
    kind: OSM_KIND[p.type] ?? (p.type && !['yes', 'administrative', 'unclassified', 'residential', 'house'].includes(p.type) ? String(p.type).replace(/_/g, ' ') : undefined),
    source: 'manual',
  }
}

const MAPS_HOST = /^(maps\.app\.goo\.gl|goo\.gl|(www\.|maps\.)?google\.[a-z.]{2,8}|consent\.google\.[a-z.]{2,8})$/

/** Sigue el enlace (solo dominios de Google Maps) hasta la URL larga, que trae coordenadas o nombre. */
async function expandMapsLink(raw: string): Promise<string | null> {
  let u: URL
  try {
    u = new URL(raw.trim())
  } catch {
    return null
  }
  for (let hop = 0; hop < 6; hop++) {
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
    if (!MAPS_HOST.test(u.hostname)) return null
    // la pantalla de cookies de Google trae el destino en ?continue=
    if (u.hostname.startsWith('consent.')) {
      const c = u.searchParams.get('continue')
      if (!c) return null
      u = new URL(c)
      continue
    }
    if (coordsFromText(u.href) || !/goo\.gl$/.test(u.hostname)) return u.href
    const r = await fetch(u, { redirect: 'manual', headers: UA }).catch(() => null)
    const next = r?.headers.get('location')
    if (!next) return u.href
    u = new URL(next, u)
  }
  return u.href
}

async function fromLink(raw: string, key?: string, lat?: number, lon?: number): Promise<Place | null> {
  const direct = coordsFromText(raw)
  if (direct && !/^https?:/.test(raw.trim())) return { ...((await reverse(direct.lat, direct.lon)) ?? { name: 'Lugar marcado' }), kind: undefined, ...direct, source: 'manual' }
  const href = await expandMapsLink(raw)
  if (!href) return null
  const c = coordsFromText(href)
  const name = nameFromMapsUrl(href)
  if (c) {
    const rev = await reverse(c.lat, c.lon).catch(() => null)
    return { ...rev, name: name ?? rev?.name ?? 'Lugar marcado', kind: undefined, ...c, url: raw.trim(), source: 'manual' }
  }
  if (!name) return null
  const [hit] = (
    await googleOr(
      key,
      (k) => google(k, name, lat, lon, 1),
      () => nominatim(name, lat, lon),
    )
  ).places
  return hit ? { ...hit, url: raw.trim() } : null
}

/** Foto de un artículo de Wikipedia con ese nombre que quede cerca (≤ 3 km). */
async function wikiPhoto(name: string, lat: number, lon: number): Promise<{ photo: string; url: string } | null> {
  for (const lang of ['es', 'en']) {
    const u = new URL(`https://${lang}.wikipedia.org/w/api.php`)
    u.search = new URLSearchParams({
      action: 'query',
      format: 'json',
      generator: 'search',
      gsrsearch: name,
      gsrlimit: '5',
      prop: 'pageimages|coordinates',
      piprop: 'thumbnail',
      pithumbsize: '480',
    }).toString()
    const res = await fetch(u, { headers: UA }).catch(() => null)
    if (!res?.ok) continue
    const pages = (Object.values(((await res.json()) as any).query?.pages ?? {}) as any[]).sort((a, b) => a.index - b.index)
    const hit = pages.find((p) => {
      const c = p.coordinates?.[0]
      if (!p.thumbnail?.source || !c) return false
      const dLat = (c.lat - lat) * 111
      const dLon = (c.lon - lon) * 111 * Math.cos((lat * Math.PI) / 180)
      return Math.hypot(dLat, dLon) <= 3
    })
    if (hit)
      return {
        photo: hit.thumbnail.source,
        url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`,
      }
  }
  return null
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
    const hasPoint = lat !== undefined && lon !== undefined && !isNaN(lat) && !isNaN(lon)
    if (sp.get('rev')) {
      if (!hasPoint) return json({ error: 'Falta el punto' }, 400)
      return json({
        place: (await reverse(lat!, lon!)) ?? {
          name: 'Lugar marcado',
          lat,
          lon,
          source: 'manual',
        },
        provider,
      })
    }
    const link = sp.get('link')?.slice(0, 2000)
    if (link) {
      const place = await fromLink(link, key, hasPoint ? lat : undefined, hasPoint ? lon : undefined)
      return place ? json({ place }) : json({ error: 'No pude sacar la ubicación de ese enlace. Prueba con el enlace de "Compartir" del lugar en Google Maps.' }, 422)
    }
    if (sp.get('photo')) {
      const name = sp.get('name')?.slice(0, 120)
      if (!hasPoint || !name) return json({ error: 'Falta el lugar' }, 400)
      if (key) {
        const [g] = await google(key, name, lat, lon, 1).catch(() => [] as Place[])
        if (g?.photo) return json({ photo: g.photo, source: 'google' })
      }
      const w = await wikiPhoto(name, lat!, lon!)
      return json(w ? { photo: w.photo, source: 'wiki' } : { photo: null })
    }
    if (sp.get('suggest')) {
      if (lat === undefined || lon === undefined || isNaN(lat) || isNaN(lon)) return json({ error: 'Falta el destino' }, 400)
      return json(
        await googleOr(
          key,
          (k) => google(k, `principales atracciones turísticas${city ? ` en ${city}` : ''}`, lat, lon, 12),
          () => wikiSuggest(lat, lon, city),
        ),
      )
    }
    if (!q || q.length < 2) return json({ places: [], provider })
    const r = await googleOr(
      key,
      (k) => google(k, q, lat, lon),
      () => nominatim(q, lat, lon),
    )
    return json({ places: r.places.filter((p) => isFinite(p.lat) && isFinite(p.lon)), provider: r.provider })
  } catch (e) {
    return json({ error: `No se pudo buscar: ${(e as Error).message}` }, 502)
  }
}

export const config: Config = { path: '/api/places' }
