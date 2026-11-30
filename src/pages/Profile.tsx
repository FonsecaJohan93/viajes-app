import { useState } from 'react'
import { saveProfile, signOut, useStore } from '../lib/store'
import PlaceSearch from '../components/PlaceSearch'
import { Button, Card, ErrorBox, Field, Header, inputClass } from '../components/ui'

export default function Profile() {
  const session = useStore((s) => s.session)!
  const profile = useStore((s) => s.profile)
  const [name, setName] = useState(profile?.name ?? session.name)
  const [editingHome, setEditingHome] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const run = async (p: Parameters<typeof saveProfile>[0]) => {
    setError(null)
    try {
      await saveProfile(p)
      setSaved(true)
      setTimeout(() => setSaved(false), 1500)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <>
      <Header title="Mi perfil" back="/" />
      <div className="space-y-4 px-4 py-5">
        <Card>
          <Field label="Nombre" hint={`Usuario: ${session.username} (con esto te agregan a un viaje)`}>
            <div className="flex gap-2">
              <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
              <Button onClick={() => run({ name })}>Guardar</Button>
            </div>
          </Field>
        </Card>
        <Card>
          <h2 className="font-semibold">🏠 Lugar de origen</h2>
          <p className="mb-3 text-sm text-slate-600">Desde aquí se miden las distancias a cada destino y al primer lugar del viaje.</p>
          {profile?.home && !editingHome ? (
            <div className="flex items-center gap-2 rounded-xl bg-accent-soft px-3 py-2.5">
              <span className="flex-1 font-medium">{profile.home.name}</span>
              <button className="text-sm text-accent" onClick={() => setEditingHome(true)}>
                Cambiar
              </button>
            </div>
          ) : (
            <PlaceSearch
              placeholder="Tu ciudad o dirección"
              onPick={(home) => {
                setEditingHome(false)
                void run({ home })
              }}
            />
          )}
        </Card>
        {saved && <p className="text-center text-sm text-emerald-700">Guardado ✓</p>}
        {error && <ErrorBox>{error}</ErrorBox>}
        <Button variant="danger" className="w-full" onClick={signOut}>
          Cerrar sesión
        </Button>
        <p className="text-center text-xs text-slate-400">Rumbo v{__APP_VERSION__}</p>
      </div>
    </>
  )
}
