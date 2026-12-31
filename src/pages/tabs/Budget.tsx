import { useState } from 'react'
import { CAT_LABEL, EXPENSE_CATS, type Expense, type Guest, type Trip } from '../../types'
import { updateTrip, useStore } from '../../lib/store'
import { balances, closeTrip, expensesByDay, fmtDay, fmtMoney, inExpenses, isCounted, iso, linkGuest, paidBy, payers, settlement, totalsByCat, totalsByCurrency, uid } from '../../lib/trip'
import { Button, Card, Empty, Field, inputClass, Sheet } from '../../components/ui'

/** Nombre de un miembro o de una persona agregada a mano. */
function useNames(trip: Trip) {
  const people = useStore((s) => s.people)
  return (id: string) => trip.guests?.find((g) => g.id === id)?.name ?? people[id] ?? id
}

/** Agregar a alguien que no tiene cuenta, solo para los gastos. */
function AddGuest({ trip, onAdd, onClose }: { trip: Trip; onAdd?: (id: string) => void; onClose: () => void }) {
  const nameOf = useNames(trip)
  const [name, setName] = useState('')
  const clean = name.trim()
  const taken = payers(trip).some((p) => nameOf(p).toLowerCase() === clean.toLowerCase())
  const add = () => {
    if (!clean || taken) return
    const g: Guest = { id: `g:${uid()}`, name: clean }
    updateTrip(trip.id, (t) => ((t.guests = [...(t.guests ?? []), g]), t))
    onAdd?.(g.id)
    onClose()
  }
  return (
    <div className="mt-2">
      <div className="flex gap-2">
        <input
          autoFocus
          aria-label="Nombre de la persona"
          className={inputClass}
          maxLength={40}
          value={name}
          onChange={(x) => setName(x.target.value)}
          onKeyDown={(x) => x.key === 'Enter' && add()}
          placeholder="Nombre"
        />
        <Button type="button" variant="soft" disabled={!clean || taken} onClick={add}>
          Agregar
        </Button>
        <Button type="button" variant="ghost" aria-label="Cancelar" onClick={onClose}>
          ✕
        </Button>
      </div>
      <p className={`mt-1 text-xs ${taken ? 'text-red-700' : 'text-slate-500'}`}>
        {taken ? 'Ya hay alguien con ese nombre.' : 'No necesita cuenta. También entra en los gastos divididos entre «Todos».'}
      </p>
    </div>
  )
}

/** Persona agregada a mano: cambiar el nombre, pasarla a un miembro que ya se unió o quitarla. */
function GuestSheet({ trip, guest, onClose }: { trip: Trip; guest: Guest; onClose: () => void }) {
  const nameOf = useNames(trip)
  const [name, setName] = useState(guest.name)
  const [member, setMember] = useState('')
  const used = inExpenses(trip, guest.id)
  const taken = payers(trip).some((p) => p !== guest.id && nameOf(p).toLowerCase() === name.trim().toLowerCase())
  const done = (f: (t: Trip) => Trip) => {
    updateTrip(trip.id, f)
    onClose()
  }
  return (
    <Sheet title={guest.name} onClose={onClose}>
      <div className="space-y-4">
        <Field label="Nombre" hint={taken ? 'Ya hay alguien con ese nombre.' : undefined}>
          <input className={inputClass} maxLength={40} value={name} onChange={(x) => setName(x.target.value)} />
        </Field>
        <Button
          className="w-full"
          disabled={!name.trim() || taken}
          onClick={() => done((t) => ((t.guests = t.guests?.map((g) => (g.id === guest.id ? { ...g, name: name.trim() } : g))), t))}
        >
          Guardar
        </Button>
        <Field label="¿Ya se unió al viaje?" hint="Sus gastos pasan a esa cuenta y no sale dos veces.">
          <select className={inputClass} value={member} onChange={(x) => setMember(x.target.value)}>
            <option value="">Elige quién es…</option>
            {trip.members.map((m) => (
              <option key={m} value={m}>
                {nameOf(m)}
              </option>
            ))}
          </select>
        </Field>
        {member && (
          <Button
            variant="soft"
            className="w-full"
            onClick={() => confirm(`¿Pasar los gastos de ${guest.name} a ${nameOf(member)}? No se puede deshacer.`) && done((t) => linkGuest(t, guest.id, member))}
          >
            {guest.name} es {nameOf(member)}
          </Button>
        )}
        <Button
          variant="danger"
          className="w-full disabled:opacity-50"
          disabled={used}
          onClick={() => done((t) => (t.closed || inExpenses(t, guest.id) ? t : ((t.guests = t.guests?.filter((g) => g.id !== guest.id)), t)))}
        >
          Quitar
        </Button>
        {used && <p className="text-xs text-slate-500">Para quitar a {guest.name}, primero cambia los gastos donde pagó o donde aparece en «Dividir entre».</p>}
      </div>
    </Sheet>
  )
}

function ExpenseForm({ trip, initial, onClose }: { trip: Trip; initial?: Expense; onClose: () => void }) {
  const me = useStore((s) => s.session!.username)
  const nameOf = useNames(trip)
  const pals = payers(trip)
  const [adding, setAdding] = useState(false)
  const today = iso(new Date())
  const [e, setE] = useState<Expense>(
    initial ?? { id: uid(), desc: '', amount: 0, currency: trip.currency, cat: 'comida', paidBy: me, planned: false, date: today },
  )
  // lo nuevo empieza con la fecha de hoy, salvo los estimados (aún no se sabe qué día serán)
  const setPlanned = (planned: boolean) => {
    const date = initial ? e.date : planned && e.date === today ? undefined : !planned && !e.date ? today : e.date
    setE({ ...e, planned, date })
  }
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '')
  // quien ya no está en el viaje sigue saliendo si quedó en este gasto
  const everyone = [...new Set([...pals, ...(initial?.split ?? [])])]
  const among = e.split ?? pals
  const all = !e.split
  const toggle = (m: string) => {
    const next = everyone.filter((x) => (x === m ? !among.includes(x) : among.includes(x)))
    const isAll = next.length === pals.length && pals.every((x) => next.includes(x))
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
              {pals.map((m) => (
                <option key={m} value={m}>
                  {nameOf(m)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Fecha">
            <input type="date" className={inputClass} value={e.date ?? ''} onChange={(x) => setE({ ...e, date: x.target.value || undefined })} />
          </Field>
        </div>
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
                  {nameOf(m)}
                </button>
              )
            })}
            {!adding && (
              <button type="button" onClick={() => setAdding(true)} className="rounded-full border border-dashed border-accent px-3 py-1.5 text-sm font-semibold text-accent">
                + Persona
              </button>
            )}
          </div>
          {adding && <AddGuest trip={trip} onAdd={(id) => setE((x) => (x.split ? { ...x, split: [...x.split, id] } : x))} onClose={() => setAdding(false)} />}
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
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={!!e.planned} onChange={(x) => setPlanned(x.target.checked)} />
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

/** Cerrar el paseo y, ya cerrado, la propuesta de quién le paga a quién. */
function ClosingCard({ trip }: { trip: Trip }) {
  const me = useStore((s) => s.session!.username)
  const nameOf = useNames(trip)
  const left = trip.expenses.filter((e) => !isCounted(e)).length
  const leftText = left === 1 ? '1 gasto estimado o sin quién pagó no entra' : `${left} gastos estimados o sin quién pagó no entran`

  if (!trip.closed) {
    const any = trip.expenses.some(isCounted)
    const close = () =>
      confirm(`¿Cerrar el paseo? No se podrán agregar ni cambiar gastos hasta reabrirlo.${left ? `\n\nOjo: ${leftText} en las cuentas.` : ''}`) &&
      updateTrip(trip.id, (t) => closeTrip(t, me, iso(new Date())))
    return (
      <Card>
        <h2 className="mb-1 font-semibold">¿Ya se acabó el paseo?</h2>
        <p className="mb-3 text-xs text-slate-500">
          {any ? 'Al cerrarlo, los gastos quedan quietos y sale una propuesta de quién le paga a quién.' : 'Para cerrarlo, primero anota al menos un gasto ya pagado.'}
        </p>
        <Button className="w-full" disabled={!any} onClick={close}>
          🏁 Cerrar paseo
        </Button>
      </Card>
    )
  }

  const { at, by } = trip.closed
  const groups = settlement(trip)
  const pending = groups.filter((g) => g.transfers.length)
  return (
    <Card>
      <h2 className="font-semibold">🏁 Paseo cerrado</h2>
      <p className="mb-3 text-xs text-slate-500">
        {fmtDay(at)}
        {by ? ` · lo cerró ${nameOf(by)}` : ''}
      </p>
      {pending.length === 0 ? (
        <p className="text-sm">Todos están a paz y salvo: nadie le debe a nadie.</p>
      ) : (
        <>
          <h3 className="text-sm font-semibold">Quién le paga a quién</h3>
          {pending.map(({ currency, transfers }) => (
            <div key={currency} className="mt-2">
              {groups.length > 1 && <div className="text-xs font-semibold text-slate-500">En {currency}</div>}
              <ul className="divide-y divide-line">
                {transfers.map((p) => (
                  <li key={`${p.from}>${p.to}`} className="flex items-center gap-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 break-words">
                      <b>{nameOf(p.from)}</b> le paga a <b>{nameOf(p.to)}</b>
                    </span>
                    <span className="font-semibold tabular-nums">{fmtMoney(p.amount, currency)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
      {left > 0 && <p className="mt-2 text-xs text-slate-500">{leftText} en las cuentas.</p>}
      <Button
        size="sm"
        variant="soft"
        className="mt-3"
        onClick={() =>
          confirm('¿Reabrir el paseo? Se podrán cambiar los gastos y la propuesta se calcula otra vez al cerrarlo.') &&
          updateTrip(trip.id, (t) => (delete t.closed, t))
        }
      >
        Reabrir paseo
      </Button>
    </Card>
  )
}

/** Orden de los días en la lista de gastos: se recuerda en este teléfono, no se comparte. */
const ORDER_KEY = 'rumbo:gastos-asc'
const readAsc = () => {
  try {
    return localStorage.getItem(ORDER_KEY) === '1'
  } catch {
    return false
  }
}

export default function Budget({ trip }: { trip: Trip }) {
  const nameOf = useNames(trip)
  const closed = !!trip.closed
  const pals = trip.closed?.who ?? payers(trip)
  const [adding, setAdding] = useState(false)
  const [guest, setGuest] = useState<Guest | null>(null)
  const [form, setForm] = useState<Expense | 'new' | null>(null)
  const totals = totalsByCurrency(trip.expenses)
  const main = totals[trip.currency] ?? { paid: 0, planned: 0 }
  const used = main.paid + main.planned
  const pct = trip.budget ? Math.min(100, (used / trip.budget) * 100) : 0
  const cats = totalsByCat(trip.expenses, trip.currency)
  const maxCat = Math.max(1, ...Object.values(cats))
  const bal = balances(trip.expenses, trip.currency, pals)
  const paid = paidBy(trip.expenses)
  // lo que pagó en cada moneda, la del viaje primero
  const paidText = (m: string) => {
    const { [trip.currency]: own = 0, ...rest } = paid[m] ?? {}
    const parts = Object.entries(rest).map(([c, n]) => fmtMoney(n, c))
    return [...(own || !parts.length ? [fmtMoney(own, trip.currency)] : []), ...parts].join(' + ')
  }
  // quien ya no está en el viaje sale si pagó algo o quedó debiendo
  const gone = [...new Set([...Object.keys(paid), ...Object.keys(bal).filter((m) => Math.abs(bal[m]) > 0.5)])].filter((m) => !pals.includes(m))
  const [asc, setAsc] = useState(readAsc)
  const flip = () => {
    setAsc(!asc)
    try {
      localStorage.setItem(ORDER_KEY, asc ? '0' : '1')
    } catch {
      /* sin espacio o modo privado */
    }
  }
  const groups = expensesByDay(trip.expenses, asc)
  const today = iso(new Date())

  return (
    <div className="space-y-4">
      {closed && <ClosingCard trip={trip} />}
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

      <Card>
        <h2 className="mb-1 font-semibold">Cuentas claras</h2>
        <p className="mb-2 text-xs text-slate-500">Lo ya pagado en {trip.currency}, cada gasto en partes iguales entre quienes lo comparten.</p>
        {[...pals, ...gone].map((m) => (
          <div key={m} className="flex items-start justify-between gap-3 py-1.5 text-sm">
            <div className="min-w-0">
              {!closed && trip.guests?.some((g) => g.id === m) ? (
                <button className="text-left" onClick={() => setGuest(trip.guests!.find((g) => g.id === m)!)}>
                  {nameOf(m)} <span className="text-xs font-semibold text-accent">sin cuenta · editar</span>
                </button>
              ) : (
                <span>{nameOf(m)}</span>
              )}
              <div className="text-xs text-slate-500 tabular-nums">Pagó en total {paidText(m)}</div>
            </div>
            <span className={`shrink-0 text-right font-semibold tabular-nums ${bal[m] > 0.5 ? 'text-emerald-700' : bal[m] < -0.5 ? 'text-red-700' : 'text-slate-500'}`}>
              {bal[m] > 0.5 ? `le deben ${fmtMoney(bal[m], trip.currency)}` : bal[m] < -0.5 ? `debe ${fmtMoney(-bal[m], trip.currency)}` : 'a paz y salvo'}
            </span>
          </div>
        ))}
        {closed ? null : adding ? (
          <AddGuest trip={trip} onClose={() => setAdding(false)} />
        ) : (
          <Button size="sm" variant="soft" className="mt-2" onClick={() => setAdding(true)}>
            + Agregar persona sin cuenta
          </Button>
        )}
      </Card>

      {!closed && <ClosingCard trip={trip} />}

      <div className="flex items-center gap-2">
        <h2 className="flex-1 font-semibold">Gastos ({trip.expenses.length})</h2>
        {groups.filter((g) => g.date).length > 1 && (
          <button
            onClick={flip}
            aria-label={asc ? 'Ordenar: día más reciente primero' : 'Ordenar: día más antiguo primero'}
            title={asc ? 'Más antiguo primero' : 'Más reciente primero'}
            className="rounded-full p-2 text-accent active:bg-black/5"
          >
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d={asc ? 'M5 16V4M2 7l3-3 3 3M11 5h3M11 10h5M11 15h7' : 'M5 4v12M2 13l3 3 3-3M11 5h7M11 10h5M11 15h3'} />
            </svg>
          </button>
        )}
        {closed ? (
          <span className="text-xs text-slate-500">🔒 Reabre el paseo para cambiarlos</span>
        ) : (
          <Button size="sm" onClick={() => setForm('new')}>
            + Gasto
          </Button>
        )}
      </div>
      {groups.length === 0 ? (
        <Empty icon="💸">Anota lo que vas gastando o lo que piensas gastar (estimados).</Empty>
      ) : (
        <div className="space-y-4">
          {groups.map(({ date, items }) => {
            const n = trip.days.findIndex((d) => d.date === date)
            return (
              <section key={date ?? 'sin-fecha'}>
                <div className="mb-1.5 flex items-baseline gap-3 px-1 text-sm">
                  <h3 className="flex-1 font-semibold">
                    {date ? `${n >= 0 ? `Día ${n + 1} · ` : ''}${fmtDay(date)}${date === today ? ' · hoy' : ''}` : 'Sin fecha'}
                  </h3>
                  <span className="text-right tabular-nums text-slate-600">
                    {Object.entries(totalsByCurrency(items))
                      .map(([c, t]) => fmtMoney(t.paid + t.planned, c))
                      .join(' + ')}
                  </span>
                </div>
                <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-panel">
                  {items.map((e) => (
                    <li key={e.id}>
                      <button className="flex w-full items-center gap-3 px-4 py-3 text-left enabled:active:bg-slate-50" disabled={closed} onClick={() => setForm(e)}>
                        <span className="text-lg">{CAT_LABEL[e.cat].split(' ')[0]}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{e.desc}</span>
                          <span className="block text-xs text-slate-500">
                            {e.planned ? 'Estimado' : `Pagó ${e.paidBy ? nameOf(e.paidBy) : '—'}`}
                            {e.split ? ` · entre ${e.split.map(nameOf).join(', ')}` : ''}
                          </span>
                        </span>
                        <span className={`tabular-nums font-semibold ${e.planned ? 'text-slate-400' : ''}`}>{fmtMoney(e.amount, e.currency)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      )}
      {guest && <GuestSheet trip={trip} guest={guest} onClose={() => setGuest(null)} />}
      {form && <ExpenseForm trip={trip} initial={form === 'new' ? undefined : form} onClose={() => setForm(null)} />}
    </div>
  )
}
