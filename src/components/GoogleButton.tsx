import { useEffect, useRef, useState } from 'react'
import * as api from '../lib/api'

// El botón oficial de Google. Su código (accounts.google.com/gsi/client) se descarga solo
// aquí, en la pantalla de entrar: quien ya tiene sesión nunca lo carga.

interface Gis {
  accounts: {
    id: {
      initialize(o: Record<string, unknown>): void
      renderButton(el: HTMLElement, o: Record<string, unknown>): void
      prompt(): void
    }
  }
}

let script: Promise<Gis> | null = null
function loadGis(): Promise<Gis> {
  return (script ??= new Promise((ok, fail) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => ok((window as unknown as { google: Gis }).google)
    s.onerror = () => ((script = null), s.remove(), fail(new Error('No se pudo cargar Google')))
    document.head.appendChild(s)
  }))
}

/** Pinta "Continuar con Google" (y la ventanita "Continuar como…" si el teléfono ya tiene Google). Nada si no está activado. */
export function GoogleButton({ onCredential, divider = true, text = 'continue_with' }: { onCredential: (credential: string) => void; divider?: boolean; text?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const cb = useRef(onCredential)
  cb.current = onCredential
  const [state, setState] = useState<'loading' | 'ready' | 'off'>('loading')

  useEffect(() => {
    let alive = true
    ;(async () => {
      const clientId = await api.googleClientId()
      if (!clientId) throw new Error('off')
      const google = await loadGis()
      if (!alive || !box.current) return
      google.accounts.id.initialize({
        client_id: clientId,
        callback: (r: { credential: string }) => cb.current(r.credential),
        ux_mode: 'popup',
        cancel_on_tap_outside: true,
      })
      google.accounts.id.renderButton(box.current, {
        theme: 'outline',
        size: 'large',
        shape: 'pill',
        text,
        locale: 'es',
        width: Math.max(200, Math.min(box.current.offsetWidth || 320, 400)),
      })
      if (divider) google.accounts.id.prompt()
      setState('ready')
    })().catch(() => alive && setState('off'))
    return () => {
      alive = false
    }
  }, [])

  if (state === 'off') return null
  return (
    <div className={divider ? 'mb-5' : ''}>
      <div ref={box} className="flex min-h-11 w-full justify-center" />
      {state === 'loading' && <p className="-mt-8 text-center text-sm text-slate-400">Cargando Google…</p>}
      {divider && (
        <div className="mt-5 flex items-center gap-3 text-xs text-slate-400">
          <span className="h-px flex-1 bg-black/10" />o con usuario y contraseña
          <span className="h-px flex-1 bg-black/10" />
        </div>
      )}
    </div>
  )
}
