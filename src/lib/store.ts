import { useSyncExternalStore } from 'react'
import type { Profile, Trip, TripDraft } from '../types'
import * as api from './api'

// Estado global pequeño: sesión, perfil y viajes. Los viajes se guardan también en
// el teléfono para verlos sin señal. Cada cambio es una función sobre el viaje: se
// aplica al instante y se manda al servidor; si alguien más lo cambió (409) se
// vuelve a aplicar sobre la versión nueva, así no se pisan los cambios de nadie.

interface State {
  session: api.Session | null
  profile: Profile | null
  trips: Record<string, Trip>
  people: api.People
  loaded: boolean
  error: string | null
  saving: boolean
}

const CACHE = 'rumbo:cache'
const readCache = (): Pick<State, 'trips' | 'people' | 'profile'> => {
  try {
    return { trips: {}, people: {}, profile: null, ...JSON.parse(localStorage.getItem(CACHE) ?? '{}') }
  } catch {
    return { trips: {}, people: {}, profile: null }
  }
}

let state: State = { session: api.loadSession(), ...readCache(), loaded: false, error: null, saving: false }
const listeners = new Set<() => void>()

function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  if ('trips' in patch || 'people' in patch || 'profile' in patch) {
    try {
      localStorage.setItem(CACHE, JSON.stringify({ trips: state.trips, people: state.people, profile: state.profile }))
    } catch {
      /* sin espacio */
    }
  }
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l))
export const useStore = <T>(sel: (s: State) => T) => useSyncExternalStore(subscribe, () => sel(state))
export const useSession = () => useStore((s) => s.session)
export const getState = () => state

export function signIn(s: api.Session) {
  api.saveSession(s)
  set({ session: s })
  void refresh()
}

export function signOut() {
  api.saveSession(null)
  localStorage.removeItem(CACHE)
  server.clear()
  pending.clear()
  set({ session: null, profile: null, trips: {}, people: {}, loaded: false })
}
api.setUnauthorizedHandler(signOut)

/** Última versión confirmada por el servidor y cambios aún sin confirmar, por viaje. */
const server = new Map<string, Trip>()
const pending = new Map<string, ((t: Trip) => Trip)[]>()

export async function refresh() {
  if (!state.session) return
  try {
    const [{ trips, people }, profile] = await Promise.all([api.fetchTrips(), api.fetchProfile()])
    const byId: Record<string, Trip> = {}
    for (const t of trips) {
      server.set(t.id, t)
      byId[t.id] = applyPending(t)
    }
    set({ trips: byId, people: { ...state.people, ...people }, profile, loaded: true, error: null })
  } catch (e) {
    set({ loaded: true, error: (e as Error).message })
  }
}

function applyPending(t: Trip): Trip {
  return (pending.get(t.id) ?? []).reduce((acc, f) => f(acc), t)
}

function accept(r: { trip: Trip; people: api.People }) {
  server.set(r.trip.id, r.trip)
  set({ trips: { ...state.trips, [r.trip.id]: applyPending(r.trip) }, people: { ...state.people, ...r.people } })
}

export const draftOf = (t: Trip): TripDraft => {
  const { id: _i, owner: _o, members: _m, shareCode: _s, createdAt: _c, updatedAt: _u, updatedBy: _b, ...d } = t
  return d
}

const timers = new Map<string, number>()
const running = new Set<string>()

/** Cambia un viaje: se ve de inmediato y se guarda en ~0,5 s. */
export function updateTrip(id: string, fn: (t: Trip) => Trip) {
  const cur = state.trips[id]
  if (!cur) return
  const clone = (t: Trip) => fn(structuredClone(t))
  pending.set(id, [...(pending.get(id) ?? []), clone])
  set({ trips: { ...state.trips, [id]: clone(cur) } })
  clearTimeout(timers.get(id))
  timers.set(
    id,
    window.setTimeout(() => void flush(id), 500),
  )
}

async function flush(id: string) {
  if (running.has(id)) return
  const fns = pending.get(id) ?? []
  const base = server.get(id)
  if (!fns.length || !base) return
  running.add(id)
  set({ saving: true })
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const b = server.get(id)!
      const draft = draftOf(fns.reduce((acc, f) => f(acc), structuredClone(b)))
      try {
        const r = await api.putTrip(id, draft, b.updatedAt)
        pending.set(id, (pending.get(id) ?? []).slice(fns.length))
        accept(r)
        break
      } catch (e) {
        if (e instanceof api.ApiError && e.status === 409 && e.body.trip) {
          server.set(id, e.body.trip as Trip)
          continue
        }
        throw e
      }
    }
    set({ error: null })
  } catch (e) {
    set({ error: `No se guardó: ${(e as Error).message}. Se reintenta al volver la conexión.` })
  } finally {
    running.delete(id)
    set({ saving: false })
    if ((pending.get(id) ?? []).length)
      timers.set(
        id,
        window.setTimeout(() => void flush(id), 2000),
      )
  }
}

window.addEventListener('online', () => pending.forEach((_f, id) => void flush(id)))

/** Trae la versión del servidor (al abrir un viaje, para ver lo que hicieron los demás). */
export async function reloadTrip(id: string) {
  if ((pending.get(id) ?? []).length) return
  try {
    accept(await api.fetchTrip(id))
  } catch {
    /* sin señal: queda lo guardado en el teléfono */
  }
}

export async function createTrip(d: TripDraft): Promise<Trip> {
  const r = await api.createTrip(d)
  accept(r)
  return r.trip
}

export async function removeTrip(id: string) {
  await api.deleteTrip(id)
  server.delete(id)
  const { [id]: _gone, ...rest } = state.trips
  set({ trips: rest })
}

/** Acciones de miembros/enlace: el servidor devuelve el viaje actualizado. */
export async function tripAction(p: Promise<{ trip: Trip; people: api.People }>) {
  accept(await p)
}

export function forget(id: string) {
  server.delete(id)
  const { [id]: _gone, ...rest } = state.trips
  set({ trips: rest })
}

export async function saveProfile(p: Parameters<typeof api.saveProfile>[0]) {
  const profile = await api.saveProfile(p)
  set({ profile, people: { ...state.people, [profile.username]: profile.name } })
}

if (state.session) void refresh()
