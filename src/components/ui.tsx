import { useEffect, useState, type ReactNode } from 'react'
import TripsMenu from './TripsMenu'
import { useNavigate } from 'react-router-dom'

export function Header({
  title,
  sub,
  back,
  actions,
  menu,
}: {
  title: ReactNode
  sub?: ReactNode
  back?: string
  actions?: ReactNode
  /** Muestra el botón del menú lateral de viajes (con el viaje y pestaña actuales). */
  menu?: { current?: string; tab?: string }
}) {
  const navigate = useNavigate()
  const goBack = () => ((window.history.state?.idx ?? 0) > 0 ? navigate(-1) : navigate(back ?? '/', { replace: true }))
  return (
    <header className="sticky top-0 z-[500] flex items-center gap-2 border-b border-line bg-ink/90 px-4 py-3 backdrop-blur">
      {menu && <MenuButton current={menu.current} tab={menu.tab} />}
      {back && !menu && (
        <button onClick={goBack} aria-label="Volver" className="-my-1 -ml-2 rounded-full p-2 text-slate-600 active:bg-black/5">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12.5 4 6.5 10l6 6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-lg font-semibold leading-tight">{title}</h1>
        {sub && <div className="truncate text-xs text-slate-500">{sub}</div>}
      </div>
      {actions}
    </header>
  )
}

/** Botón ☰ que abre el menú lateral (perfil + viajes). */
export function MenuButton({ current, tab }: { current?: string; tab?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)} aria-label="Menú" className="-my-1 -ml-2 rounded-full p-2 text-slate-600 active:bg-black/5">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M3 5h14M3 10h14M3 15h14" />
        </svg>
      </button>
      {open && <TripsMenu current={current} tab={tab} onClose={() => setOpen(false)} />}
    </>
  )
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' | 'soft'; size?: 'sm' | 'md' }) {
  const styles = {
    primary: 'bg-accent text-white active:brightness-110 disabled:opacity-50',
    ghost: 'bg-panel text-slate-700 active:bg-slate-50 disabled:opacity-50',
    soft: 'bg-accent-soft text-accent active:brightness-95 disabled:opacity-50',
    danger: 'bg-panel text-red-700 active:bg-red-50',
  }[variant]
  const sz = size === 'sm' ? 'rounded-lg px-2.5 py-1.5 text-xs' : 'rounded-xl px-4 py-2.5 text-sm'
  return (
    <button className={`${sz} font-semibold ${styles} ${className}`} {...props}>
      {children}
    </button>
  )
}

export function Field({ label, hint, children, className = '' }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  )
}

export const inputClass =
  'w-full rounded-xl border border-line bg-white px-3 py-2.5 text-base outline-none focus:border-accent focus:ring-2 focus:ring-accent/20'

export function ErrorBox({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{children}</p>
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl bg-panel p-4 ${className}`}>{children}</div>
}

/** Hoja que sube desde abajo (en pantallas anchas, ventana centrada). */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', k)
      document.body.style.overflow = ''
    }
  }, [onClose])
  return (
    <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div
        className="pb-safe flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-3xl bg-ink sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={title}
      >
        <div className="flex items-center gap-2 border-b border-line px-5 py-3">
          <h2 className="flex-1 text-base font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded-full p-1.5 text-slate-500 active:bg-black/5" aria-label="Cerrar">
            ✕
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  )
}

export function Empty({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-slate-500">
      <div className="mb-1 text-2xl">{icon}</div>
      {children}
    </div>
  )
}
