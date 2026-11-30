import { useState, type FormEvent } from 'react'
import type { Trip } from '../../types'
import { updateTrip } from '../../lib/store'
import { uid } from '../../lib/trip'
import { Button, inputClass } from '../../components/ui'

const GROUPS = ['Documentos', 'Equipaje', 'Antes de salir', 'Otros']

export default function Checklist({ trip }: { trip: Trip }) {
  const [text, setText] = useState('')
  const [group, setGroup] = useState('Equipaje')
  const [hideDone, setHideDone] = useState(false)
  const done = trip.checklist.filter((c) => c.done).length
  const groups = [...new Set([...GROUPS, ...trip.checklist.map((c) => c.group ?? 'Otros')])]

  const add = (e: FormEvent) => {
    e.preventDefault()
    const t = text.trim()
    if (!t) return
    updateTrip(trip.id, (tr) => (tr.checklist.push({ id: uid(), text: t, group, done: false }), tr))
    setText('')
  }
  const toggle = (id: string) => updateTrip(trip.id, (t) => (t.checklist.forEach((c) => c.id === id && (c.done = !c.done)), t))
  const remove = (id: string) => updateTrip(trip.id, (t) => ((t.checklist = t.checklist.filter((c) => c.id !== id)), t))

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200">
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${trip.checklist.length ? (done / trip.checklist.length) * 100 : 0}%` }} />
        </div>
        <span className="text-sm text-slate-600">
          {done}/{trip.checklist.length}
        </span>
        <button className="text-sm text-accent" onClick={() => setHideDone(!hideDone)}>
          {hideDone ? 'Ver todo' : 'Ocultar hechos'}
        </button>
      </div>

      <form onSubmit={add} className="flex gap-2">
        <input className={inputClass} value={text} onChange={(e) => setText(e.target.value)} placeholder="Agregar: protector solar, reservar taxi…" />
        <select className="rounded-xl border border-line bg-white px-2 text-sm" value={group} onChange={(e) => setGroup(e.target.value)}>
          {GROUPS.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <Button type="submit">+</Button>
      </form>

      {groups.map((g) => {
        const items = trip.checklist.filter((c) => (c.group ?? 'Otros') === g && !(hideDone && c.done))
        if (!items.length) return null
        return (
          <section key={g}>
            <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">{g}</h2>
            <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-panel">
              {items.map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-4 py-2.5">
                  <input type="checkbox" className="h-5 w-5 accent-[var(--color-accent)]" checked={c.done} onChange={() => toggle(c.id)} id={`c-${c.id}`} />
                  <label htmlFor={`c-${c.id}`} className={`flex-1 ${c.done ? 'text-slate-400 line-through' : ''}`}>
                    {c.text}
                  </label>
                  <button onClick={() => remove(c.id)} className="px-1 text-slate-300 active:text-red-600" aria-label="Quitar">
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
