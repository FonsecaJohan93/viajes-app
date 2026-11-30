import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import * as api from '../lib/api'
import { tripAction, useSession } from '../lib/store'
import { fmtRange } from '../lib/trip'
import { Button, ErrorBox } from '../components/ui'
import Login from './Login'

/** /unirse/:id?c=código — enlace de invitación a un viaje. */
export default function Join() {
  const { id } = useParams()
  const [sp] = useSearchParams()
  const code = sp.get('c') ?? ''
  const session = useSession()
  const navigate = useNavigate()
  const [preview, setPreview] = useState<api.TripPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (id) api.previewTrip(id, code).then(setPreview, (e) => setError(e.message))
  }, [id, code, session])

  const card = preview && (
    <div className="mb-6 rounded-2xl bg-accent-soft p-4">
      <div className="text-sm text-slate-600">{preview.owner} te invita a</div>
      <div className="text-lg font-bold">{preview.name}</div>
      <div className="text-sm text-slate-600">
        {fmtRange(preview.start, preview.end)} · {preview.members} {preview.members === 1 ? 'persona' : 'personas'}
      </div>
    </div>
  )

  if (!session) return <Login intro={card ?? (error && <div className="mb-4"><ErrorBox>{error}</ErrorBox></div>)} />

  async function join() {
    setBusy(true)
    try {
      await tripAction(api.joinTrip(id!, code))
      navigate(`/viaje/${id}`, { replace: true })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
      {card}
      {error && <ErrorBox>{error}</ErrorBox>}
      {preview &&
        (preview.isMember ? (
          <Button onClick={() => navigate(`/viaje/${id}`, { replace: true })}>Ya estás en este viaje → Abrir</Button>
        ) : (
          <Button onClick={join} disabled={busy}>
            {busy ? 'Uniéndote…' : 'Unirme al viaje'}
          </Button>
        ))}
    </div>
  )
}
