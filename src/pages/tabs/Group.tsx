import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { Trip } from '../../types'
import * as api from '../../lib/api'
import { forget, removeTrip, tripAction, useStore } from '../../lib/store'
import { Button, Card, ErrorBox, inputClass } from '../../components/ui'

export default function Group({ trip }: { trip: Trip }) {
  const me = useStore((s) => s.session!.username)
  const people = useStore((s) => s.people)
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const isOwner = me === trip.owner
  const link = `${location.origin}/unirse/${trip.id}?c=${trip.shareCode}`

  const run = async (f: () => Promise<unknown>) => {
    setError(null)
    try {
      await f()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const add = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      await tripAction(api.addMember(trip.id, username))
      setUsername('')
    })
  }

  const share = async () => {
    const text = `Te invito a planear "${trip.name}" en Rumbo`
    if (navigator.share) await navigator.share({ title: trip.name, text, url: link }).catch(() => {})
    else {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <h2 className="mb-2 font-semibold">👥 Quiénes van ({trip.members.length})</h2>
        <ul className="mb-3 divide-y divide-line">
          {trip.members.map((m) => (
            <li key={m} className="flex items-center gap-2 py-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent-soft text-sm font-bold text-accent">{(people[m] ?? m)[0].toUpperCase()}</span>
              <span className="flex-1">
                {people[m] ?? m}
                {m === trip.owner && <span className="ml-1.5 text-xs text-slate-500">· creó el viaje</span>}
                {m === me && <span className="ml-1.5 text-xs text-slate-500">· tú</span>}
              </span>
              {isOwner && m !== me && (
                <button className="text-sm text-red-700" onClick={() => run(() => tripAction(api.removeMember(trip.id, m)))}>
                  Quitar
                </button>
              )}
            </li>
          ))}
        </ul>
        <p className="mb-2 text-sm text-slate-600">Todos ven y editan el itinerario, los gastos, las reservas y la lista.</p>
        <Button className="w-full" onClick={share}>
          {copied ? 'Enlace copiado ✓' : '🔗 Compartir enlace de invitación'}
        </Button>
        <form onSubmit={add} className="mt-3 flex gap-2">
          <input className={inputClass} value={username} onChange={(e) => setUsername(e.target.value)} placeholder="o agregar por usuario" autoCapitalize="none" />
          <Button type="submit" variant="soft" disabled={!username.trim()}>
            Agregar
          </Button>
        </form>
        {isOwner && (
          <button className="mt-3 text-xs text-slate-500 underline" onClick={() => run(() => tripAction(api.newShareCode(trip.id)))}>
            Cambiar el enlace (el anterior deja de servir)
          </button>
        )}
      </Card>

      {error && <ErrorBox>{error}</ErrorBox>}

      <Card className="space-y-2">
        <Link to={`/viaje/${trip.id}/editar`} className="block rounded-xl bg-accent-soft px-4 py-2.5 text-center text-sm font-semibold text-accent">
          ✏️ Editar viaje (nombre, fechas, moneda, presupuesto)
        </Link>
        {isOwner ? (
          <Button
            variant="danger"
            className="w-full"
            onClick={() =>
              confirm(`¿Borrar "${trip.name}" para todos? No se puede deshacer.`) &&
              run(async () => {
                await removeTrip(trip.id)
                navigate('/', { replace: true })
              })
            }
          >
            Borrar viaje
          </Button>
        ) : (
          <Button
            variant="danger"
            className="w-full"
            onClick={() =>
              confirm('¿Salir de este viaje?') &&
              run(async () => {
                await api.removeMember(trip.id, me)
                forget(trip.id)
                navigate('/', { replace: true })
              })
            }
          >
            Salir del viaje
          </Button>
        )}
      </Card>
      {trip.updatedBy && (
        <p className="text-center text-xs text-slate-400">
          Último cambio: {people[trip.updatedBy] ?? trip.updatedBy} · {new Date(trip.updatedAt).toLocaleString('es-CO')}
        </p>
      )}
    </div>
  )
}
