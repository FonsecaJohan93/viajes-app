import { useState, type FormEvent, type ReactNode } from 'react'
import * as api from '../lib/api'
import { signIn } from '../lib/store'
import { Button, ErrorBox, Field, inputClass } from '../components/ui'
import { GoogleButton } from '../components/GoogleButton'

export default function Login({ intro }: { intro?: ReactNode }) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [invite, setInvite] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Google respondió pero ese Google no está unido a ningún usuario todavía
  const [pending, setPending] = useState<{ credential: string; name: string; email: string } | null>(null)

  async function google(credential: string, mode?: 'create') {
    setBusy(true)
    setError(null)
    try {
      const r = await api.googleLogin(credential, mode)
      if (r.nuevo) setPending({ credential, name: r.name, email: r.email })
      else signIn(r)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      if (pending && mode === 'login') {
        // entra con su usuario de siempre y le une el Google para la próxima vez
        const s = await api.login(username, password)
        api.saveSession(s)
        await api.googleLogin(pending.credential, 'link')
        signIn(s)
        return
      }
      signIn(mode === 'login' ? await api.login(username, password) : await api.register(username, password, name, invite))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
      <img src="/pwa-192x192.png" alt="" className="mb-4 h-16 w-16 rounded-2xl" />
      <h1 className="text-2xl font-bold">Rumbo</h1>
      <p className="mb-6 text-slate-600">Planea tus viajes con tu gente: itinerario, mapa, gastos y reservas.</p>
      {intro}
      {pending ? (
        <div className="mb-5 space-y-3 rounded-2xl bg-panel p-4 text-sm">
          <p>
            Hola <b>{pending.name}</b>. Es la primera vez que entras con <b>{pending.email}</b>.
          </p>
          <p className="text-slate-600">¿Ya tienes usuario en Rumbo? Entra abajo con tu usuario y contraseña una vez y quedan unidos: la próxima vez entras solo con Google.</p>
          <Button variant="ghost" className="w-full" disabled={busy} onClick={() => google(pending.credential, 'create')}>
            Soy nuevo: crear cuenta con Google
          </Button>
          <button className="text-xs text-slate-500" onClick={() => setPending(null)}>
            Cancelar
          </button>
        </div>
      ) : (
        <GoogleButton onCredential={(c) => void google(c)} />
      )}
      <div className="mb-5 grid grid-cols-2 rounded-xl bg-black/5 p-1 text-sm font-medium">
        {(['login', 'register'] as const).map((m) => (
          <button key={m} type="button" onClick={() => (setMode(m), setError(null))} className={`rounded-lg py-2 ${mode === m ? 'bg-white shadow-sm' : 'text-slate-600'}`}>
            {m === 'login' ? 'Entrar' : 'Crear cuenta'}
          </button>
        ))}
      </div>
      <form onSubmit={submit} className="space-y-4">
        {mode === 'register' && (
          <Field label="Tu nombre" hint="Así te verán en los viajes compartidos">
            <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </Field>
        )}
        <Field label="Usuario" hint={mode === 'register' ? 'Letras, números, punto o guion; sin espacios' : undefined}>
          <input className={inputClass} value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" autoComplete="username" />
        </Field>
        <Field label="Contraseña">
          <input
            type="password"
            className={inputClass}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          />
        </Field>
        {mode === 'register' && (
          <Field label="Código de invitación" hint="Pídeselo a quien te invitó a Rumbo">
            <input className={inputClass} value={invite} onChange={(e) => setInvite(e.target.value)} autoCapitalize="none" />
          </Field>
        )}
        {error && <ErrorBox>{error}</ErrorBox>}
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? 'Un momento…' : mode === 'login' ? (pending ? 'Entrar y unir con Google' : 'Entrar') : 'Crear cuenta'}
        </Button>
      </form>
    </div>
  )
}
