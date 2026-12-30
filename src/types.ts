/** Un punto en el mapa: lo que devuelve el buscador de lugares. */
export interface Place {
  name: string
  lat: number
  lon: number
  address?: string
  /** Tipo legible: "Museo", "Parque"… */
  kind?: string
  rating?: number
  ratings?: number
  summary?: string
  photo?: string
  /** Enlace para abrir el lugar (Google Maps o Wikipedia). */
  url?: string
  source?: 'google' | 'osm' | 'wiki' | 'manual'
  /** Agregado a mano sin ubicación: lat/lon son las del destino y no cuenta en distancias ni en el mapa. */
  noLoc?: boolean
}

export interface Stop {
  id: string
  place: Place
  /** Hora fija "HH:MM" (con `fixed`, o eventos). Sin hora fija el inicio se calcula: ver dayPlan. */
  time?: string
  /** Empieza sí o sí a `time` (reserva, función…) */
  fixed?: boolean
  /** Hora de fin (eventos viejos; ahora se usa dur) */
  end?: string
  /** Duración en minutos */
  dur?: number
  /** Es un evento (desayuno, descanso, concierto…): place.name es el nombre del evento */
  event?: boolean
  /** Icono elegido para el evento */
  icon?: string
  /** Enlace del evento (boletas, información) */
  link?: string
  notes?: string
  done?: boolean
}

/** Un plan propuesto para votar en una franja. */
export interface VoteOption {
  id: string
  title: string
  place?: Place
  /** usuario que lo propuso */
  by?: string
  /** usuarios que votaron por este plan (se puede votar por varios) */
  votes: string[]
}

/** Evento con votación de planes (y las franjas de horario viejas). En la interfaz es lo mismo que una parada con `event`. */
export interface Block {
  id: string
  title: string
  icon?: string
  /** "HH:MM": solo manda con `fixed`; si no, el inicio se calcula (ver dayPlan) */
  from: string
  to?: string
  /** Duración en minutos (franjas viejas: hasta − desde) */
  dur?: number
  fixed?: boolean
  /** lugar opcional (restaurante del desayuno…): cuenta en distancias y en el mapa */
  place?: Place
  link?: string
  notes?: string
  options?: VoteOption[]
}

export const BLOCK_PRESETS: { icon: string; title: string }[] = [
  { icon: '☕', title: 'Desayuno' },
  { icon: '🍽️', title: 'Almuerzo' },
  { icon: '🌙', title: 'Cena' },
  { icon: '🛋️', title: 'Parchar' },
  { icon: '😴', title: 'Descanso' },
  { icon: '🚗', title: 'Traslado' },
  { icon: '🧳', title: 'Empacar' },
  { icon: '⏳', title: 'Libre' },
  { icon: '🗳️', title: 'Por decidir' },
]

/** Iconos para elegir en un evento. */
export const EVENT_ICONS: { icon: string; label: string }[] = [
  { icon: '🍽️', label: 'Comer' },
  { icon: '☕', label: 'Desayuno o café' },
  { icon: '🍻', label: 'Tomar algo' },
  { icon: '🌙', label: 'Noche' },
  { icon: '😴', label: 'Descansar' },
  { icon: '🛋️', label: 'Parchar' },
  { icon: '🏊', label: 'Piscina o playa' },
  { icon: '🥾', label: 'Caminar' },
  { icon: '🎵', label: 'Música o fiesta' },
  { icon: '🎭', label: 'Función o show' },
  { icon: '⚽', label: 'Deporte' },
  { icon: '🛍️', label: 'Compras' },
  { icon: '🚗', label: 'Traslado' },
  { icon: '🧳', label: 'Maletas' },
  { icon: '⏳', label: 'Tiempo libre' },
  { icon: '🗳️', label: 'Por decidir' },
]

export interface Day {
  /** AAAA-MM-DD */
  date: string
  title?: string
  /** Hora a la que arranca el día ("HH:MM"); de ahí se encadenan las actividades */
  start?: string
  stops: Stop[]
  blocks?: Block[]
  /** Orden elegido a mano (ids de paradas y franjas). Lo que no esté aquí se acomoda por hora. */
  order?: string[]
}

export const EXPENSE_CATS = ['transporte', 'alojamiento', 'comida', 'actividades', 'compras', 'otros'] as const
export type ExpenseCat = (typeof EXPENSE_CATS)[number]
export const CAT_LABEL: Record<ExpenseCat, string> = {
  transporte: '✈️ Transporte',
  alojamiento: '🏨 Alojamiento',
  comida: '🍽️ Comida',
  actividades: '🎟️ Actividades',
  compras: '🛍️ Compras',
  otros: '📦 Otros',
}

export interface Expense {
  id: string
  desc: string
  amount: number
  currency: string
  cat: ExpenseCat
  /** quién pagó: usuario o persona agregada a mano */
  paidBy?: string
  /** entre quiénes se divide (usuarios o personas agregadas a mano); sin definir = todos */
  split?: string[]
  date?: string
  /** true = estimado (aún no se paga) */
  planned?: boolean
}

export const RES_TYPES = ['vuelo', 'hotel', 'bus', 'auto', 'actividad', 'restaurante', 'otro'] as const
export type ResType = (typeof RES_TYPES)[number]
export const RES_ICON: Record<ResType, string> = {
  vuelo: '✈️',
  hotel: '🏨',
  bus: '🚌',
  auto: '🚗',
  actividad: '🎟️',
  restaurante: '🍽️',
  otro: '📌',
}

export interface Reservation {
  id: string
  type: ResType
  title: string
  /** "AAAA-MM-DDTHH:MM" o solo fecha */
  start?: string
  end?: string
  code?: string
  notes?: string
  place?: Place
}

/** Persona agregada a mano para los gastos: no tiene cuenta ni entra al viaje. */
export interface Guest {
  /** empieza por "g:" (un usuario no puede tener ":") */
  id: string
  name: string
}

/** Cierre del paseo: los gastos quedan quietos y se propone quién le paga a quién. */
export interface Closing {
  /** AAAA-MM-DD */
  at: string
  /** usuario que lo cerró */
  by?: string
  /** quiénes compartían gastos al cerrar: quien se una después no cambia las cuentas */
  who: string[]
}

export interface CheckItem {
  id: string
  text: string
  done: boolean
  group?: string
}

export interface Trip {
  id: string
  name: string
  destination: Place
  start: string
  end: string
  /** Hora de llegada el primer día ("HH:MM") */
  arriveTime?: string
  /** Hora de salida el último día ("HH:MM") */
  departTime?: string
  /** Moneda principal del viaje (COP, MXN, USD…) */
  currency: string
  budget?: number
  cover?: string
  notes?: string
  /** Casa / hotel / Airbnb: punto de partida de cada día (menos el primero) */
  base?: Place
  /** Aeropuerto / terminal de llegada: el Día 1 arranca desde aquí */
  arrivePlace?: Place
  /** Aeropuerto / terminal de salida: el último día termina aquí */
  departPlace?: Place
  days: Day[]
  /** Lugares guardados sin día todavía */
  ideas: Stop[]
  expenses: Expense[]
  /** Personas sin cuenta que comparten gastos */
  guests?: Guest[]
  /** Paseo cerrado: no se tocan los gastos hasta reabrirlo */
  closed?: Closing
  reservations: Reservation[]
  checklist: CheckItem[]
  owner: string
  members: string[]
  /** Código para unirse con el enlace de invitación */
  shareCode: string
  createdAt: string
  updatedAt: string
  updatedBy?: string
}

/** Lo que el cliente puede mandar al crear/guardar (lo demás lo pone el servidor). */
export type TripDraft = Omit<Trip, 'id' | 'owner' | 'members' | 'shareCode' | 'createdAt' | 'updatedAt' | 'updatedBy'>

export interface Member {
  username: string
  name: string
}

export interface Profile {
  username: string
  name: string
  /** Lugar de origen: desde aquí se miden las distancias iniciales */
  home?: Place
  /** Correo de la cuenta de Google unida (true si no se sabe el correo) */
  google?: string | true
}
