import type { Config } from '@netlify/functions'
import { getUser, googleIds, json, makeToken, userFromRequest, users, type UserRecord } from '../lib/auth.mts'
import { verifyGoogleToken } from '../lib/google.mts'
import { usernameFromEmail } from '../../src/lib/account.ts'

// Entrar con Google (como en alabanza-app). GET da el id de cliente (vacío = botón oculto).
// POST {credential, mode}:
//   sin mode   → si ese Google ya está unido a un usuario, entra; si no, responde {nuevo}
//                para que la persona elija: unirlo a su usuario de siempre o crear cuenta.
//   'link'     → (con sesión) une ese Google al usuario que tiene la sesión abierta.
//   'create'   → crea una cuenta nueva sin contraseña (decisión del usuario: sin código de invitación).
// Después la sesión es el token propio de 90 días.

export default async (req: Request) => {
  const clientId = Netlify.env.get('GOOGLE_CLIENT_ID') ?? ''
  if (req.method === 'GET') return json({ clientId })
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405)
  if (!clientId) return json({ error: 'Entrar con Google todavía no está activado' }, 503)

  const body = await req.json().catch(() => ({}))
  const g = await verifyGoogleToken(body.credential, clientId).catch(() => null)
  if (!g) return json({ error: 'Google no pudo confirmar tu cuenta. Intenta otra vez.' }, 401)
  const ids = googleIds()
  const linked = (await ids.get(g.sub)) as string | null
  const session = (rec: UserRecord, isNew = false) => json({ username: rec.username, name: rec.name ?? rec.username, token: makeToken(rec.username), isNew })

  if (body.mode === 'link') {
    const me = userFromRequest(req)
    if (!me) return json({ error: 'Sesión vencida, vuelve a entrar' }, 401)
    if (linked && linked !== me) return json({ error: `Esa cuenta de Google ya está unida al usuario ${linked}.` }, 409)
    const rec = await getUser(me)
    if (!rec) return json({ error: 'Usuario no encontrado' }, 404)
    if (rec.google && rec.google !== g.sub) await ids.delete(rec.google)
    await users().setJSON(me, { ...rec, google: g.sub, email: g.email })
    await ids.set(g.sub, me)
    return session(rec)
  }

  if (linked) {
    const rec = await getUser(linked)
    if (rec) return session(rec)
  }

  if (body.mode !== 'create') return json({ nuevo: true, name: g.name, email: g.email })

  let username = ''
  const taken = new Set<string>()
  for (;;) {
    username = usernameFromEmail(g.email, (u) => taken.has(u))
    if (!(await getUser(username))) break
    taken.add(username)
  }
  const rec: UserRecord = { username, name: g.name, email: g.email, google: g.sub, salt: '', hash: '', createdAt: new Date().toISOString() }
  await users().setJSON(username, rec)
  await ids.set(g.sub, username)
  return session(rec, true)
}

export const config: Config = { path: '/api/google' }
