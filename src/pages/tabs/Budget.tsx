import { useState } from 'react'
import { CAT_LABEL, EXPENSE_CATS, type Expense, type Trip } from '../../types'
import { updateTrip, useStore } from '../../lib/store'
import { balances, fmtMoney, totalsByCat, totalsByCurrency, uid } from '../../lib/trip'
import { Button, Card, Empty, Field, inputClass, Sheet } from '../../components/ui'

function ExpenseForm({ trip, initial, onClose }: { trip: Trip; initial?: Expense; onClose: () => void }) {
  const me = useStore((s) => s.session!.username)
  const people = useStore((s) => s.people)
  const [e, setE] = useState<Expense>(initial ?? { id: uid(), desc: '', amount: 0, currency: trip.currency, cat: 'comida', paidBy: me, planned: false })
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '')
  // quien ya no está en el viaje sigue saliendo si quedó en este gasto
  const everyone = [...new Set([...trip.members, ...(initial?.split ?? [])])]
  const among = e.split ?? trip.members
  const all = !e.split
  const toggle = (m: string) => {
    const next = everyone.filter((x) => (x === m ? !among.includes(x) : among.includes(x)))
    const isAll = next.length === trip.members.length && trip.members.every((x) => next.includes(x))
    setE({ ...e, split: isAll ? undefined : next })
  }
  const save = () => {
    const next = { ...e, amount: Number(amount) || 0, desc: e.desc.trim() || 'Gasto' }
    updateTrip(trip.id, (t) => {
      const i = t.expenses.findIndex((x) => x.id === next.id)
      if (i >= 0) t.expenses[i] = next
      else t.expenses.push(next)
      return t
    })
    onClose()
  }
  const currencies = [...new Set([trip.currency, 'COP', 'USD', 'MXN', 'EUR'])]
  return (
    <Sheet title={initial ? 'Editar gasto' : 'Nuevo gasto'} onClose={onClose}>
      <div className="space-y-4">
        <Field label="Qué fue">
          <input className={inputClass} value={e.desc} onChange={(x) => setE({ ...e, desc: x.target.value })} placeholder="Almuerzo, taxi, entradas…" autoFocus />
        </Field>
        <div className="grid grid-cols-[1fr_6rem] gap-3">
          <Field label="Valor">
            <input inputMode="decimal" className={inputClass} value={amount} onChange={(x) => setAmount(x.target.value.replace(/[^\d.]/g, ''))} />
          </Field>
          <Field label="Moneda">
            <select className={inputClass} value={e.currency} onChange={(x) => setE({ ...e, currency: x.target.value })}>
              {currencies.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Categoría">
          <div className="flex flex-wrap gap-1.5">
            {EXPENSE_CATS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setE({ ...e, cat: c })}
                className={`rounded-full px-3 py-1.5 text-sm ${e.cat === c ? 'bg-accent text-white' : 'bg-panel'}`}
              >
                {CAT_LABEL[c]}
              </button>
            ))}
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Pagó">
            <select className={inputClass} value={e.paidBy ?? ''} onChange={(x) => setE({ ...e, paidBy: x.target.value || undefined })}>
              {trip.members.map((m) => (
                <option key={m} value={m}>
                  {people[m] ?? m}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Fecha">
            <input type="date" className={inputClass} value={e.date ?? ''} onChange={(x) => setE({ ...e, date: x.target.value || undefined })} />
          </Field>
        </div>
        {everyone.length > 1 && (
          <div role="group" aria-label="Dividir entre">
            <div className="mb-1 text-sm font-medium text-slate-700">Dividir entre</div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                aria-pressed={all}
                onClick={() => setE({ ...e, split: all ? [] : undefined })}
                className={`rounded-full px-3 py-1.5 text-sm font-semibold ${all ? 'bg-accent text-white' : 'bg-panel'}`}
              >
                👥 Todos
              </button>
              {everyone.map((m) => {
                const on = among.includes(m)
                return (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(m)}
                    className={`rounded-full px-3 py-1.5 text-sm ${on ? 'bg-accent-soft font-semibold text-accent ring-1 ring-accent' : 'bg-panel text-slate-500'}`}
                  >
                    {on ? '✓ ' : ''}
                    {people[m] ?? m}
                  </button>
                )
              })}
            </div>
            {among.length === 0 ? (
              <p className="mt-1 text-xs text-red-700">Elige al menos a una persona.</p>
            ) : (
              <p className="mt-1 text-xs text-slate-500">
                {Number(amount) > 0 && among.length > 1
                  ? `${fmtMoney(Number(amount) / among.length, e.currency)} por persona (${among.length})`
                  : 'Toca a cada persona para ponerla o quitarla.'}
              </p>
            )}
          </div>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={!!e.planned} onChange={(x) => setE({ ...e, planned: x.target.checked })} />
          Es un estimado (aún no se ha pagado)
        </label>
        <div className="flex gap-2">
          {initial && (
            <Button
              variant="danger"
              onClick={() => {
                updateTrip(trip.id, (t) => ((t.expenses = t.expenses.filter((x) => x.id !== e.id)), t))
                onClose()
              }}
            >
              Borrar
            </Button>
          )}
          <Button className="flex-1" onClick={save} disabled={!amount || among.length === 0}>
            Guardar
          </Button>
        </div>
      </div>
    </Sheet>
  )
}

export default function Budget({ trip }: { trip: Trip }) {
  const people = useStore((s) => s.people)
  const [form, setForm] = useState<Expense | 'new' | null>(null)
  const totals = totalsByCurrency(trip.expenses)
  const main = totals[trip.currency] ?? { paid: 0, planned: 0 }
  const used = main.paid + main.planned
  const pct = trip.budget ? Math.min(100, (used / trip.budget) * 100) : 0
  const cats = totalsByCat(trip.expenses, trip.currency)
  const maxCat = Math.max(1, ...Object.values(cats))
  const bal = balances(trip.expenses, trip.currency, trip.members)
  const list = [...trip.expenses].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))

  return (
    <div className="space-y-4">
      <Card>
        <div className="text-sm text-slate-500">Total en {trip.currency}</div>
        <div className="text-3xl font-bold">{fmtMoney(used, trip.currency)}</div>
        <div className="mt-1 text-sm text-slate-600">
          {fmtMoney(main.paid, trip.currency)} pagado · {fmtMoney(main.planned, trip.currency)} estimado
        </div>
        {trip.budget ? (
          <div className="mt-3">
            <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
              <div className={`h-full rounded-full ${used > trip.budget ? 'bg-red-500' : 'bg-accent'}`} style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {used > trip.budget
                ? `Te pasaste por ${fmtMoney(used - trip.budget, trip.currency)}`
                : `Quedan ${fmtMoney(trip.budget - used, trip.currency)} de ${fmtMoney(trip.budget, trip.currency)}`}
            </div>
          </div>
        ) : (
          <p className="mt-2 text-xs text-slate-500">Pon un presupuesto en "Editar viaje" (pestaña Grupo) para ver cuánto queda.</p>
        )}
        {Object.entries(totals)
          .filter(([c]) => c !== trip.currency)
          .map(([c, t]) => (
            <div key={c} className="mt-2 text-sm text-slate-600">
              + {fmtMoney(t.paid + t.planned, c)} en {c}
            </div>
          ))}
      </Card>

      {Object.keys(cats).length > 0 && (
        <Card>
          <h2 className="mb-2 font-semibold">Por categoría</h2>
          <div className="space-y-2">
            {EXPENSE_CATS.filter((c) => cats[c]).map((c) => (
              <div key={c} className="grid grid-cols-[8.5rem_1fr_auto] items-center gap-2 text-sm">
                <span>{CAT_LABEL[c]}</span>
                <div className="h-2 rounded-full bg-accent/80" style={{ width: `${(cats[c] / maxCat) * 100}%` }} />
                <span className="tabular-nums text-slate-600">{fmtMoney(cats[c], trip.currency)}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {trip.members.length > 1 && (
        <Card>
          <h2 className="mb-1 font-semibold">Cuentas claras</h2>
          <p className="mb-2 text-xs text-slate-500">Lo ya pagado en {trip.currency}, cada gasto en partes iguales entre quienes lo comparten.</p>
          {[...trip.members, ...Object.keys(bal).filter((m) => !trip.members.includes(m) && Math.abs(bal[m]) > 0.5)].map((m) => (
            <div key={m} className="flex justify-between py-1 text-sm">
              <span>{people[m] ?? m}</span>
              <span className={`font-semibold tabular-nums ${bal[m] > 0.5 ? 'text-emerald-700' : bal[m] < -0.5 ? 'text-red-700' : 'text-slate-500'}`}>
                {bal[m] > 0.5 ? `le deben ${fmtMoney(bal[m], trip.currency)}` : bal[m] < -0.5 ? `debe ${fmtMoney(-bal[m], trip.currency)}` : 'a paz y salvo'}
              </span>
            </div>
          ))}
        </Card>
      )}

      <div className="flex items-center">
        <h2 className="flex-1 font-semibold">Gastos ({trip.expenses.length})</h2>
        <Button size="sm" onClick={() => setForm('new')}>
          + Gasto
        </Button>
      </div>
      {list.length === 0 ? (
        <Empty icon="💸">Anota lo que vas gastando o lo que piensas gastar (estimados).</Empty>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-panel">
          {list.map((e) => (
            <li key={e.id}>
              <button className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-slate-50" onClick={() => setForm(e)}>
                <span className="text-lg">{CAT_LABEL[e.cat].split(' ')[0]}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{e.desc}</span>
                  <span className="block text-xs text-slate-500">
                    {e.planned ? 'Estimado' : `Pagó ${people[e.paidBy ?? ''] ?? e.paidBy ?? '—'}`}
                    {e.split ? ` · entre ${e.split.map((m) => people[m] ?? m).join(', ')}` : ''}
                    {e.date ? ` · ${e.date}` : ''}
                  </span>
                </span>
                <span className={`tabular-nums font-semibold ${e.planned ? 'text-slate-400' : ''}`}>{fmtMoney(e.amount, e.currency)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {form && <ExpenseForm trip={trip} initial={form === 'new' ? undefined : form} onClose={() => setForm(null)} />}
    </div>
  )
}
