import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useStore } from '../lib/store'
import { fmtRange, tripStatus } from '../lib/trip'

/** Menú lateral con todos los viajes para saltar de uno a otro. */
export default function TripsMenu({ current, tab, onClose }: { current?: string; tab?: string; onClose: () => void }) {
  const tripsMap = useStore((s) => s.trips)
  const name = useStore((s) => s.profile?.name ?? s.session?.username)
  const trips = Object.values(tripsMap).sort((a, b) => a.start.localeCompare(b.start))
  const upcoming = trips.filter((t) => tripStatus(t) !== 'pasado')
  const past = trips.filter((t) => tripStatus(t) === 'pasado')

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', k)
      document.body.style.overflow = ''
    }
  }, [onClose])

  const item = (t: (typeof trips)[number]) => {
    const on = t.id === current
    const status = tripStatus(t)
    return (
      <Link
        key={t.id}
        to={`/viaje/${t.id}${tab ? `/${tab}` : ''}`}
        replace={!!current}
        onClick={onClose}
        aria-current={on ? 'page' : undefined}
        className={`block rounded-xl px-3 py-2.5 ${on ? 'bg-accent-soft text-accent' : 'active:bg-black/5'}`}
      >
        <span className="block truncate font-medium">
          {status === 'en-curso' && <span className="mr-1 text-emerald-600">●</span>}
          {t.name}
        </span>
        <span className={`block truncate text-xs ${on ? 'text-accent/80' : 'text-slate-500'}`}>
          {fmtRange(t.start, t.end)} · {t.destination.name.split(',')[0]}
        </span>
      </Link>
    )
  }

  return createPortal(
    <div className="fixed inset-0 z-[1000] bg-black/40" onClick={onClose}>
      <nav
        aria-label="Mis viajes"
        onClick={(e) => e.stopPropagation()}
        className="pt-safe pb-safe flex h-full w-[min(20rem,85vw)] flex-col bg-ink shadow-xl"
        style={{ animation: 'slide-in .18s ease-out' }}
      >
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <span className="flex-1 text-lg font-bold">🧭 Rumbo</span>
          <button onClick={onClose} className="rounded-full p-1.5 text-slate-500 active:bg-black/5" aria-label="Cerrar menú">
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-2 py-3">
          <div className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Mis viajes</div>
          {upcoming.map(item)}
          {trips.length === 0 && <p className="px-3 py-2 text-sm text-slate-500">Aún no tienes viajes.</p>}
          {past.length > 0 && (
            <>
              <div className="mt-3 px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Ya pasaron</div>
              {past.map(item)}
            </>
          )}
          <Link to="/nuevo" onClick={onClose} className="mt-2 block rounded-xl px-3 py-2.5 font-medium text-accent active:bg-black/5">
            + Nuevo viaje
          </Link>
        </div>
        <div className="border-t border-line px-2 py-2">
          <Link to="/" onClick={onClose} className="block rounded-xl px-3 py-2.5 text-sm active:bg-black/5">
            🏠 Inicio
          </Link>
          <Link to="/perfil" onClick={onClose} className="block rounded-xl px-3 py-2.5 text-sm active:bg-black/5">
            👤 Perfil{name ? ` · ${name}` : ''}
          </Link>
        </div>
      </nav>
    </div>,
    document.body,
  )
}
