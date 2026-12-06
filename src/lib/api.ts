import type { Place, Profile, Trip, TripDraft } from '../types'

export interface Session {
  username: string
  name: string
  token: string
}

const SESSION_KEY = 'rumbo:session'

export function loadSession(): Session | null {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null')
  } catch {
    return null
  }
}

export function saveSession(s: Session | null): void {
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s))
    else localStorage.removeItem(SESSION_KEY)
  } catch {
    /* modo privado */
  }
}

export class ApiError extends Error {
  status: number
  body: Record<string, unknown>
  constructor(message: string, status: number, body: Record<string, unknown>) {
    super(message)
    this.status = status
    this.body = body
  }
}

let onUnauthorized: () => void = () => {}
export const setUnauthorizedHandler = (fn: () => void) => (onUnauthorized = fn)

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = loadSession()?.token
  let res: Response
  try {
    res = await fetch(path, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    })
  } catch {
    throw new ApiError('Sin conexión', 0, {})
  }
  if (res.status === 204) return undefined as T
  const body = await res.json().catch(() => ({}))
  if (res.status === 401 && token) onUnauthorized()
  if (!res.ok) throw new ApiError(body.error ?? 'Error de conexión', res.status, body)
  return body as T
}

const send = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) })

export type People = Record<string, string>
type TripRes = { trip: Trip; people: People }

export const login = (username: string, password: string) => call<Session>('/api/login', send('POST', { username, password }))
export const register = (username: string, password: string, name: string, invite: string) => call<Session>('/api/register', send('POST', { username, password, name, invite }))

/** Id de cliente de Google ('' = entrar con Google no está activado). */
export const googleClientId = () => call<{ clientId: string }>('/api/google').then((r) => r.clientId)
export type GoogleRes = (Session & { isNew?: boolean; nuevo?: undefined }) | { nuevo: true; name: string; email: string }
/** Entrar con Google. mode 'link' une el Google a la sesión abierta; 'create' crea cuenta nueva. */
export const googleLogin = (credential: string, mode?: 'link' | 'create') => call<GoogleRes>('/api/google', send('POST', { credential, mode }))

export const fetchProfile = () => call<{ profile: Profile }>('/api/me').then((r) => r.profile)
export const saveProfile = (p: { name?: string; home?: Place | null }) => call<{ profile: Profile }>('/api/me', send('PUT', p)).then((r) => r.profile)

export const fetchTrips = () => call<{ trips: Trip[]; people: People }>('/api/trips')
export const createTrip = (d: TripDraft) => call<TripRes>('/api/trips', send('POST', d))
export const fetchTrip = (id: string) => call<TripRes>(`/api/trips/${id}`)
export const putTrip = (id: string, trip: TripDraft, baseUpdatedAt: string) => call<TripRes>(`/api/trips/${id}`, send('PUT', { trip, baseUpdatedAt }))
export const deleteTrip = (id: string) => call<void>(`/api/trips/${id}`, send('DELETE'))
export const addMember = (id: string, username: string) => call<TripRes>(`/api/trips/${id}/members`, send('POST', { username }))
export const removeMember = (id: string, who: string) => call<TripRes>(`/api/trips/${id}/members/${encodeURIComponent(who)}`, send('DELETE'))
export const newShareCode = (id: string) => call<TripRes>(`/api/trips/${id}/code`, send('POST'))
export const joinTrip = (id: string, code: string) => call<TripRes>(`/api/trips/${id}/join`, send('POST', { code }))

export interface TripPreview {
  id: string
  name: string
  destination: Place
  start: string
  end: string
  owner: string
  members: number
  isMember: boolean
}
export const previewTrip = (id: string, code: string) => call<{ preview: TripPreview }>(`/api/trips/${id}?code=${encodeURIComponent(code)}`).then((r) => r.preview)

export type Provider = 'google' | 'libre'
export const searchPlaces = (q: string, near?: { lat: number; lon: number }) =>
  call<{ places: Place[]; provider: Provider }>(`/api/places?q=${encodeURIComponent(q)}${near ? `&lat=${near.lat}&lon=${near.lon}` : ''}`)
export const suggestPlaces = (near: { lat: number; lon: number }, city?: string) =>
  call<{ places: Place[]; provider: Provider }>(`/api/places?suggest=1&lat=${near.lat}&lon=${near.lon}${city ? `&city=${encodeURIComponent(city)}` : ''}`)
export const reversePlace = (p: { lat: number; lon: number }) => call<{ place: Place }>(`/api/places?rev=1&lat=${p.lat}&lon=${p.lon}`).then((r) => r.place)
export const placeFromLink = (link: string, near?: { lat: number; lon: number }) =>
  call<{ place: Place }>(`/api/places?link=${encodeURIComponent(link)}${near ? `&lat=${near.lat}&lon=${near.lon}` : ''}`).then((r) => r.place)
export const placePhoto = (p: Place) => call<{ photo: string | null }>(`/api/places?photo=1&name=${encodeURIComponent(p.name)}&lat=${p.lat}&lon=${p.lon}`).then((r) => r.photo)
