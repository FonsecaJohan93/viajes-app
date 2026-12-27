import type { Config, Context } from '@netlify/functions'
import { randomBytes } from 'node:crypto'
import { getUser, json, namesOf, normalizeUsername, trips, userFromRequest } from '../lib/auth.mts'
import { cleanTrip } from '../../src/lib/clean.ts'
import type { Trip } from '../../src/types.ts'

// Viajes compartidos: un blob por viaje en el store `trips`. Cada viaje tiene
// dueño y miembros; todos los miembros ven y editan todo. Se entra con el
// enlace de invitación (código del viaje) o porque alguien te agrega por usuario.
//
//   GET    /api/trips                       mis viajes
//   POST   /api/trips                       crear
//   GET    /api/trips/:id[?code=]           ver (con código: solo la portada para unirse)
//   PUT    /api/trips/:id                   guardar { trip, baseUpdatedAt } → 409 si alguien lo cambió
//   DELETE /api/trips/:id                   borrar (solo el dueño)
//   POST   /api/trips/:id/join              { code }
//   POST   /api/trips/:id/members           { username }
//   DELETE /api/trips/:id/members/:who      sacar (dueño) o salirse (uno mismo)

const code = () => randomBytes(6).toString('base64url')
const load = (id: string) => trips().get(id, { type: 'json' }) as Promise<Trip | null>
const save = (t: Trip) => trips().setJSON(t.id, t)

async function withPeople(list: Trip[]) {
  const people = await namesOf(list.flatMap((t) => t.members))
  return people
}

export default async (req: Request, context: Context) => {
  const me = userFromRequest(req)
  const { id, action, who } = context.params
  const url = new URL(req.url)

  // Portada pública para el enlace de invitación (sin sesión también)
  if (req.method === 'GET' && id && !action && url.searchParams.get('code')) {
    const t = await load(id)
    if (!t || t.shareCode !== url.searchParams.get('code')) return json({ error: 'El enlace no es válido o ya cambió' }, 404)
    const owner = await getUser(t.owner)
    return json({ preview: { id: t.id, name: t.name, destination: t.destination, start: t.start, end: t.end, owner: owner?.name ?? t.owner, members: t.members.length, isMember: !!me && t.members.includes(me) } })
  }

  if (!me) return json({ error: 'Sesión vencida, vuelve a entrar' }, 401)
  const body = req.method === 'GET' || req.method === 'DELETE' ? {} : await req.json().catch(() => ({}))

  if (!id) {
    if (req.method === 'GET') {
      const store = trips()
      const { blobs } = await store.list()
      const all = (await Promise.all(blobs.map((b) => load(b.key)))).filter((t): t is Trip => !!t && t.members.includes(me))
      all.sort((a, b) => a.start.localeCompare(b.start))
      return json({ trips: all, people: await withPeople(all) })
    }
    if (req.method === 'POST') {
      const draft = cleanTrip(body)
      if (!draft) return json({ error: 'Faltan el nombre, el destino o las fechas' }, 400)
      const now = new Date().toISOString()
      const t: Trip = { ...draft, id: randomBytes(8).toString('hex'), owner: me, members: [me], shareCode: code(), createdAt: now, updatedAt: now, updatedBy: me }
      await save(t)
      return json({ trip: t, people: await withPeople([t]) }, 201)
    }
    return json({ error: 'Método no permitido' }, 405)
  }

  const t = await load(id)
  if (!t) return json({ error: 'Ese viaje no existe' }, 404)

  if (action === 'join' && req.method === 'POST') {
    if (body.code !== t.shareCode) return json({ error: 'El enlace no es válido o ya cambió' }, 400)
    if (!t.members.includes(me)) t.members.push(me)
    await save(t)
    return json({ trip: t, people: await withPeople([t]) })
  }

  if (!t.members.includes(me)) return json({ error: 'No estás en este viaje' }, 400)

  if (action === 'members') {
    if (req.method === 'POST') {
      const u = normalizeUsername(body.username)
      if (!u || !(await getUser(u))) return json({ error: 'No hay nadie con ese usuario' }, 404)
      if (!t.members.includes(u)) t.members.push(u)
    } else if (req.method === 'DELETE' && who) {
      if (who === t.owner) return json({ error: 'El dueño no puede salir del viaje' }, 400)
      if (who !== me && me !== t.owner) return json({ error: 'Solo el dueño puede sacar a alguien' }, 400)
      t.members = t.members.filter((m) => m !== who)
    } else return json({ error: 'Método no permitido' }, 405)
    await save(t)
    return json({ trip: t, people: await withPeople([t]) })
  }

  if (action === 'code' && req.method === 'POST') {
    if (me !== t.owner) return json({ error: 'Solo el dueño puede cambiar el enlace' }, 400)
    t.shareCode = code()
    await save(t)
    return json({ trip: t, people: await withPeople([t]) })
  }

  if (action) return json({ error: 'No encontrado' }, 404)

  if (req.method === 'GET') return json({ trip: t, people: await withPeople([t]) })

  if (req.method === 'PUT') {
    if (body.baseUpdatedAt && body.baseUpdatedAt !== t.updatedAt) return json({ error: 'Alguien cambió el viaje', trip: t, people: await withPeople([t]) }, 409)
    const draft = cleanTrip(body.trip)
    if (!draft) return json({ error: 'Faltan el nombre, el destino o las fechas' }, 400)
    // solo se conserva lo que maneja el servidor: lo que no viene en el borrador es porque lo quitaron
    const { id: tid, owner, members, shareCode, createdAt } = t
    const next: Trip = { ...draft, id: tid, owner, members, shareCode, createdAt, updatedAt: new Date().toISOString(), updatedBy: me }
    await save(next)
    return json({ trip: next, people: await withPeople([next]) })
  }

  if (req.method === 'DELETE') {
    if (me !== t.owner) return json({ error: 'Solo el dueño puede borrar el viaje' }, 400)
    await trips().delete(id)
    return new Response(null, { status: 204 })
  }

  return json({ error: 'Método no permitido' }, 405)
}

export const config: Config = { path: ['/api/trips', '/api/trips/:id', '/api/trips/:id/:action', '/api/trips/:id/:action/:who'] }
