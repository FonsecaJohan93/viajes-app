import { useState } from 'react'
import type { Stop, Trip } from '../../types'
import * as api from '../../lib/api'
import { updateTrip } from '../../lib/store'
import { clock, dayPlan, eventOf, fmtDay, isPlaceless } from '../../lib/trip'
import { fmtKm, km, mapsPlaceUrl } from '../../lib/geo'
import { DAY_COLORS } from '../../components/TripMap'
import { Button, Empty } from '../../components/ui'
import { StopEditor, fetchPhotos, photoTargets, type Loc } from './Itinerary'

const IDEA_COLOR = '#64748b'

/** Una publicación: foto grande con el lugar, la hora y las notas. */
function Post({ tripId, s, n, color, sub, prev, onEdit }: { tripId: string; s: Stop; n?: number; color: string; sub: string; prev?: Stop; onEdit: () => void }) {
  const [state, setState] = useState<'idle' | 'busy' | 'none'>('idle')
  const [broken, setBroken] = useState(false)
  const photo = !broken && s.place.photo

  const findPhoto = async () => {
    setState('busy')
    const url = await api.placePhoto(s.place).catch(() => null)
    if (!url) return setState('none')
    setBroken(false)
    updateTrip(tripId, (t) => {
      for (const x of [...t.days.flatMap((d) => d.stops), ...t.ideas]) if (x.id === s.id) x.place.photo = url
      return t
    })
    setState('idle')
  }

  return (
    <article className="overflow-hidden rounded-3xl bg-panel">
      <header className="flex items-center gap-3 px-4 py-3">
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white ring-2 ring-white ring-offset-2"
          style={{ background: color, ['--tw-ring-offset-color' as string]: color }}
        >
          {n ?? '💡'}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold leading-tight">{s.place.name}</div>
          <div className="truncate text-xs text-slate-500">{sub}</div>
        </div>
      </header>

      <button onClick={onEdit} className="block w-full" aria-label={`Abrir ${s.place.name}`}>
        {photo ? (
          <img src={photo} alt={s.place.name} loading="lazy" className="aspect-[4/5] w-full object-cover" onError={() => setBroken(true)} />
        ) : (
          <div
            className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-2 px-8 text-center text-white"
            style={{ background: `linear-gradient(160deg, ${color}, ${color}99 60%, #0f172a)` }}
          >
            <span className="text-5xl">📍</span>
            <span className="text-xl font-bold leading-tight">{s.place.name}</span>
            {s.place.kind && <span className="text-sm opacity-80 first-letter:uppercase">{s.place.kind}</span>}
          </div>
        )}
      </button>

      <div className="flex flex-wrap items-center gap-2 px-4 pt-3 text-sm">
        <a href={s.place.url ?? mapsPlaceUrl(s.place)} target="_blank" rel="noreferrer" className="rounded-full bg-accent-soft px-3 py-1.5 font-semibold text-accent">
          🧭 Ver en el mapa
        </a>
        <button onClick={onEdit} className="rounded-full bg-slate-100 px-3 py-1.5 font-semibold text-slate-700">
          ✏️ Editar
        </button>
        {!photo &&
          (state === 'none' ? (
            <span className="text-xs text-slate-500">Sin foto disponible</span>
          ) : (
            <button onClick={findPhoto} disabled={state === 'busy'} className="rounded-full bg-slate-100 px-3 py-1.5 font-semibold text-slate-700 disabled:opacity-50">
              {state === 'busy' ? 'Buscando…' : '📷 Buscar foto'}
            </button>
          ))}
        {prev && !prev.place.noLoc && !s.place.noLoc && (
          <span className="ml-auto text-xs text-slate-500">
            {fmtKm(km(prev.place, s.place))} desde {prev.place.name.split(' ').slice(0, 3).join(' ')}
          </span>
        )}
      </div>

      <div className="space-y-1 px-4 pb-4 pt-2 text-sm">
        {s.notes && <p className="font-medium text-slate-800">📝 {s.notes}</p>}
        {s.place.summary && <p className="line-clamp-3 text-slate-600">{s.place.summary}</p>}
        {!s.notes && !s.place.summary && s.place.address && <p className="text-slate-500">{s.place.address}</p>}
      </div>
    </article>
  )
}

/** Vista tipo Instagram: el viaje como un feed de fotos grandes, día por día. */
export default function Feed({ trip }: { trip: Trip }) {
  const [filter, setFilter] = useState<number | 'all' | 'ideas'>('all')
  const [editing, setEditing] = useState<Loc | null>(null)
  const [progress, setProgress] = useState<string | null>(null)
  const missing = photoTargets(trip).length
  // los eventos sin sitio van como chips, no como publicación
  const posts = (d: Trip['days'][number]) => d.stops.filter((s) => !isPlaceless(s)).length
  const total = trip.days.reduce((n, d) => n + posts(d), 0) + trip.ideas.length

  const getAll = async () => {
    const r = await fetchPhotos(trip, (i, n) => setProgress(`Buscando fotos… ${i + 1} de ${n}`))
    setProgress(r.found ? `Listo: ${r.found} ${r.found === 1 ? 'foto nueva' : 'fotos nuevas'}.` : 'No encontré fotos nuevas.')
  }

  return (
    <div className="space-y-4">
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {/* "historias": un círculo por día */}
        {[
          ['all', 'Todo', '#0f172a'] as const,
          ...trip.days.map((_d, i) => [i, `Día ${i + 1}`, DAY_COLORS[i % DAY_COLORS.length]] as const),
          ['ideas', 'Ideas', IDEA_COLOR] as const,
        ].map(([k, label, color]) => {
          const on = filter === k
          const cover =
            typeof k === 'number' ? trip.days[k].stops.find((s) => s.place.photo)?.place.photo : k === 'ideas' ? trip.ideas.find((s) => s.place.photo)?.place.photo : undefined
          return (
            <button key={String(k)} onClick={() => setFilter(k)} className="flex w-16 shrink-0 flex-col items-center gap-1">
              <span className="rounded-full p-[3px]" style={{ background: on ? color : '#e2e8f0' }}>
                <span className="block rounded-full bg-white p-[2px]">
                  {cover ? (
                    <img src={cover} alt="" className="h-12 w-12 rounded-full object-cover" />
                  ) : (
                    <span className="flex h-12 w-12 items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: color }}>
                      {typeof k === 'number' ? k + 1 : k === 'ideas' ? '💡' : '✦'}
                    </span>
                  )}
                </span>
              </span>
              <span className={`text-xs ${on ? 'font-semibold' : 'text-slate-500'}`}>{label}</span>
            </button>
          )
        })}
      </div>

      {missing > 0 && (
        <div className="flex items-center gap-2 text-sm">
          {progress ? (
            <span className="text-slate-600">📷 {progress}</span>
          ) : (
            <Button size="sm" variant="ghost" onClick={getAll}>
              📷 Fotos de Google para los lugares ({missing})
            </Button>
          )}
        </div>
      )}

      {total === 0 && <Empty icon="📸">Agrega lugares al itinerario y aquí se verán como un álbum de fotos.</Empty>}

      {trip.days.map((d, di) => {
        if (filter !== 'all' && filter !== di) return null
        if (!posts(d) && filter === 'all') return null
        const color = DAY_COLORS[di % DAY_COLORS.length]
        const plan = dayPlan(trip, di).items
        const chips = plan.filter(({ x }) => x.kind === 'block' || isPlaceless(x.s))
        return (
          <section key={d.date} className="space-y-4">
            <h2 className="flex items-baseline gap-2 px-1">
              <span className="rounded-md px-1.5 py-0.5 text-xs font-bold text-white" style={{ background: color }}>
                Día {di + 1}
              </span>
              <span className="text-sm font-semibold first-letter:uppercase">{fmtDay(d.date)}</span>
              {d.title && <span className="truncate text-sm text-slate-500">· {d.title}</span>}
            </h2>
            {chips.length > 0 && (
              <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
                {chips.map(({ x, id, start, end }) => {
                  const ev = eventOf(x)!
                  return (
                    <span key={id} className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600">
                      {ev.icon} {clock(start)}–{clock(end)} {ev.title}
                      {ev.where ? ` · 📍 ${ev.where}` : ''}
                    </span>
                  )
                })}
              </div>
            )}
            {posts(d) === 0 && <Empty icon="🗓️">Este día todavía no tiene lugares.</Empty>}
            {plan.map(({ x, start, end }, k, all) => {
              if (x.kind !== 'stop' || isPlaceless(x.s)) return null
              const { s, i } = x
              const prev = all
                .slice(0, k)
                .reverse()
                .find((y) => y.x.kind === 'stop' && !isPlaceless(y.x.s))?.x
              return (
                <Post
                  tripId={trip.id}
                  key={s.id}
                  s={s}
                  n={k + 1}
                  color={color}
                  sub={[`${clock(start)}–${clock(end)}`, s.event ? `${s.icon ?? ''} ${s.place.address ?? 'Evento'}`.trim() : s.place.kind].filter(Boolean).join(' · ')}
                  prev={prev?.kind === 'stop' ? prev.s : undefined}
                  onEdit={() => setEditing({ day: di, i })}
                />
              )
            })}
          </section>
        )
      })}

      {(filter === 'all' || filter === 'ideas') && trip.ideas.length > 0 && (
        <section className="space-y-4">
          <h2 className="px-1 text-sm font-semibold">💡 Ideas sin día</h2>
          {trip.ideas.map((s, i) => (
            <Post tripId={trip.id} key={s.id} s={s} color={IDEA_COLOR} sub={s.place.kind ?? 'Idea'} onEdit={() => setEditing({ day: -1, i })} />
          ))}
        </section>
      )}

      {editing && <StopEditor trip={trip} loc={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
