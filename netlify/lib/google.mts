import { createPublicKey, verify, type JsonWebKey } from 'node:crypto'
import { checkGoogleClaims, type GoogleClaims } from '../../src/lib/account.ts'

type Jwk = JsonWebKey & { kid?: string }

let cache: { at: number; keys: Jwk[] } | null = null

/** Llaves públicas de Google (cambian cada tantos días): se guardan una hora. */
export async function googleKeys(fresh = false): Promise<Jwk[]> {
  if (!fresh && cache && Date.now() - cache.at < 3_600_000) return cache.keys
  const res = await fetch('https://www.googleapis.com/oauth2/v3/certs')
  if (!res.ok) throw new Error('No se pudieron leer las llaves de Google')
  const { keys } = (await res.json()) as { keys: Jwk[] }
  cache = { at: Date.now(), keys }
  return keys
}

const part = (s: string) => JSON.parse(Buffer.from(s, 'base64url').toString()) as Record<string, unknown>

/** Revisa firma y datos del token que da el botón de Google. null si no es válido. */
export async function verifyGoogleToken(token: unknown, clientId: string, keys = googleKeys): Promise<GoogleClaims | null> {
  if (typeof token !== 'string') return null
  const [h, p, sig, extra] = token.split('.')
  if (!h || !p || !sig || extra !== undefined) return null
  let header: Record<string, unknown>, payload: Record<string, unknown>
  try {
    header = part(h)
    payload = part(p)
  } catch {
    return null
  }
  if (header.alg !== 'RS256') return null
  const jwk = (await keys()).find((k) => k.kid === header.kid) ?? (await keys(true)).find((k) => k.kid === header.kid)
  if (!jwk) return null
  const ok = verify('RSA-SHA256', Buffer.from(`${h}.${p}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(sig, 'base64url'))
  return ok ? checkGoogleClaims(payload, clientId) : null
}
