import { useEffect, useState, type FormEvent } from 'react'
import type { Block, Place, Trip, VoteOption } from '../../types'
import { reloadTrip, updateTrip, useStore } from '../../lib/store'
import { fmtDay, uid } from '../../lib/trip'
import { mapsPlaceUrl } from '../../lib/geo'
import PlaceSearch from '../../components/PlaceSearch'
import { Button, Sheet, inputClass } from '../../components/ui'

/** Busca la franja por id en cualquier día (alguien pudo moverla). */
export function findBlock(t: Trip, id: string): { day: number; block: Block } | null {
  for (const [day, d] of t.days.entries()) {
    const block = d.blocks?.find((b) => b.id === id)
    if (block) return { day, block }
  }
  return null
}

/** Cambia una franja dentro del viaje (para usar en updateTrip). */
function editBlock(id: string, f: (b: Block) => void) {
  return (t: Trip) => {
    const hit = findBlock(t, id)
    if (hit) f(hit.block)
    return t
  }
}

/** Plan que va ganando (más votos; empate = el que se propuso primero). */
export function leader(b: Block): VoteOption | undefined {
  const top = Math.max(0, ...(b.options ?? []).map((o) => o.votes.length))
  return top > 0 ? b.options!.find((o) => o.votes.length === top) : undefined
}

/** Votación de planes para una franja: cada uno propone y vota (se puede votar por varios). */
export function VoteSheet({ trip, blockId, onEdit, onClose }: { trip: Trip; blockId: string; onEdit: () => void; onClose: () => void }) {
  const me = useStore((s) => s.session!.username)
  const people = useStore((s) => s.people)
  const [text, setText] = useState('')
  const [searching, setSearching] = useState(false)
  const hit = findBlock(trip, blockId)

  // Mientras está abierta, traer los votos de los demás cada pocos segundos
  useEffect(() => {
    const t = setInterval(() => document.visibilityState === 'visible' && void reloadTrip(trip.id), 8000)
    return () => clearInterval(t)
  }, [trip.id])

  if (!hit) return null
  const { day, block } = hit
  const options = [...(block.options ?? [])].sort((a, b) => b.votes.length - a.votes.length)
  const lead = leader(block)
  const name = (u: string) => (u === me ? 'tú' : (people[u] ?? u))
  const pending = trip.members.filter((m) => !(block.options ?? []).some((o) => o.votes.includes(m)))

  const propose = (title: string, place?: Place) =>
    updateTrip(
      trip.id,
      editBlock(blockId, (b) => {
        if ((b.options ?? []).some((o) => o.title.toLowerCase() === title.toLowerCase())) return
        b.options = [...(b.options ?? []), { id: uid(), title, place, by: me, votes: [me] }]
      }),
    )

  const addText = (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim()) return
    propose(text.trim())
    setText('')
  }

  // Se manda el estado deseado (no "alternar") para que no se pise con votos de otros
  const vote = (o: VoteOption, on: boolean) =>
    updateTrip(
      trip.id,
      editBlock(blockId, (b) => {
        const x = b.options?.find((y) => y.id === o.id)
        if (x) x.votes = on ? [...new Set([...x.votes, me])] : x.votes.filter((u) => u !== me)
      }),
    )

  const removeOption = (o: VoteOption) => updateTrip(trip.id, editBlock(blockId, (b) => (b.options = b.options?.filter((y) => y.id !== o.id))))

  const decide = (o: VoteOption) => {
    const msg = o.place
      ? `¿Definir "${o.title}"? Se agrega al día ${day + 1} a las ${block.from} y la votación se cierra.`
      : `¿Definir "${o.title}"? La franja queda con ese plan y la votación se cierra.`
    if (!confirm(msg)) return
    updateTrip(trip.id, (t) => {
      const h = findBlock(t, blockId)
      if (!h) return t
      const d = t.days[h.day]
      const n = o.votes.length
      if (o.place) {
        d.blocks = d.blocks!.filter((b) => b.id !== blockId)
        d.stops.push({
          id: uid(),
          place: o.place,
          time: h.block.from,
          notes: `🗳️ Elegido por votación (${n} ${n === 1 ? 'voto' : 'votos'})${h.block.to ? ` · hasta las ${h.block.to}` : ''}`,
        })
        d.stops.sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'))
      } else {
        h.block.title = o.title
        if (h.block.icon === '🗳️') h.block.icon = '✅'
        h.block.options = undefined
      }
      return t
    })
    onClose()
  }

  return (
    <Sheet title="🗳️ Votación" onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="font-semibold">
              {block.icon} {block.title}
            </div>
            <div className="text-sm text-slate-500">
              Día {day + 1} · {fmtDay(trip.days[day].date)} · {block.from}
              {block.to ? `–${block.to}` : ''}
            </div>
          </div>
          <button className="text-sm font-semibold text-accent" onClick={onEdit}>
            Editar franja
          </button>
        </div>

        {options.length === 0 && <p className="rounded-xl bg-slate-100 px-3 py-3 text-sm text-slate-600">Aún no hay planes. Propón el primero y comparte el viaje para que los demás voten.</p>}

        <ul className="space-y-2">
          {options.map((o) => {
            const mine = o.votes.includes(me)
            const win = lead?.id === o.id
            const pct = trip.members.length ? Math.round((o.votes.length / trip.members.length) * 100) : 0
            return (
              <li key={o.id} className={`rounded-2xl p-3 ${win ? 'bg-emerald-50 ring-2 ring-emerald-300' : 'bg-panel'}`}>
                <div className="flex items-start gap-3">
                  {o.place?.photo && <img src={o.place.photo} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" onError={(e) => (e.currentTarget.style.display = 'none')} />}
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold leading-tight">
                      {win && <span className="mr-1">🏆</span>}
                      {o.title}
                    </div>
                    <div className="text-xs text-slate-500">
                      {o.place && (
                        <a href={o.place.url ?? mapsPlaceUrl(o.place)} target="_blank" rel="noreferrer" className="text-accent">
                          📍 {o.place.kind ?? 'Lugar'} ↗
                        </a>
                      )}
                      {o.place && o.by ? ' · ' : ''}
                      {o.by && `propuso ${name(o.by)}`}
                    </div>
                  </div>
                  <button
                    onClick={() => vote(o, !mine)}
                    aria-pressed={mine}
                    className={`shrink-0 rounded-xl px-3 py-2 text-sm font-semibold ${mine ? 'bg-accent text-white' : 'bg-accent-soft text-accent'}`}
                  >
                    {mine ? '✓ Votaste' : '👍 Votar'}
                  </button>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
                  <div className={`h-full rounded-full ${win ? 'bg-emerald-500' : 'bg-accent'}`} style={{ width: `${pct}%` }} />
                </div>
                <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-600">
                  <span className="flex-1">
                    <b>
                      {o.votes.length} {o.votes.length === 1 ? 'voto' : 'votos'}
                    </b>
                    {o.votes.length > 0 && `: ${o.votes.map(name).join(', ')}`}
                  </span>
                  {(o.by === me || trip.owner === me) && (
                    <button className="text-slate-400" onClick={() => removeOption(o)}>
                      Quitar
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>

        {searching ? (
          <div className="space-y-2">
            <PlaceSearch
              near={trip.destination}
              autoFocus
              onPick={(p) => {
                propose(p.name, p)
                setSearching(false)
              }}
            />
            <Button size="sm" variant="ghost" onClick={() => setSearching(false)}>
              Cancelar
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            <form onSubmit={addText} className="flex gap-2">
              <input className={inputClass} value={text} onChange={(e) => setText(e.target.value)} placeholder="Proponer un plan: piscina, siesta…" />
              <Button type="submit" variant="soft" disabled={!text.trim()}>
                Proponer
              </Button>
            </form>
            <Button size="sm" variant="ghost" onClick={() => setSearching(true)}>
              📍 Proponer un lugar
            </Button>
          </div>
        )}

        {options.length > 0 && (
          <p className="text-xs text-slate-500">
            {pending.length === 0 ? 'Ya votaron todos.' : `Falta votar: ${pending.map(name).join(', ')}.`} Puedes votar por varios planes.
          </p>
        )}

        {lead && (
          <Button className="w-full" onClick={() => decide(lead)}>
            ✅ Definir: {lead.title}
          </Button>
        )}
      </div>
    </Sheet>
  )
}
