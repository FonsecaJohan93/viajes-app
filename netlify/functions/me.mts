import type { Config } from '@netlify/functions'
import { getUser, json, userFromRequest, users } from '../lib/auth.mts'
import { cleanPlace } from '../../src/lib/clean.ts'

// Mi perfil: nombre y lugar de origen (desde donde se miden las distancias).
export default async (req: Request) => {
  const username = userFromRequest(req)
  if (!username) return json({ error: 'Sesión vencida, vuelve a entrar' }, 401)
  const rec = await getUser(username)
  if (!rec) return json({ error: 'Usuario no encontrado' }, 404)

  if (req.method === 'PUT') {
    const body = await req.json().catch(() => ({}))
    if (typeof body.name === 'string' && body.name.trim()) rec.name = body.name.trim().slice(0, 40)
    if (body.home === null) delete rec.home
    else if (body.home) {
      const home = cleanPlace(body.home)
      if (!home) return json({ error: 'Lugar no válido' }, 400)
      rec.home = home
    }
    await users().setJSON(username, rec)
  } else if (req.method !== 'GET') return json({ error: 'Método no permitido' }, 405)

  return json({ profile: { username, name: rec.name ?? username, home: rec.home, google: rec.google ? (rec.email ?? true) : undefined } })
}

export const config: Config = { path: '/api/me' }
