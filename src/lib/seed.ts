import type { CheckItem, Day, Expense, Place, Reservation, Stop, TripDraft } from '../types.ts'
import { datesBetween, uid } from './trip.ts'

// Borrador de los 4 viajes de prueba. Fechas tentativas y lugares reales con
// coordenadas aproximadas; todo se puede cambiar en la app.

type S = [name: string, lat: number, lon: number, kind?: string, time?: string, notes?: string]
const P = ([name, lat, lon, kind]: S): Place => ({ name, lat, lon, kind, source: 'manual' })
const stop = (s: S): Stop => ({ id: uid(), place: P(s), time: s[4], notes: s[5] })

function build(base: {
  name: string
  destination: Place
  start: string
  end: string
  currency: string
  budget?: number
  notes?: string
  plan: { title?: string; stops: S[] }[]
  ideas: S[]
  expenses: Omit<Expense, 'id'>[]
  reservations: Omit<Reservation, 'id'>[]
  checklist: [string, string?][]
}): TripDraft {
  const dates = datesBetween(base.start, base.end)
  const days: Day[] = dates.map((date, i) => ({ date, title: base.plan[i]?.title, stops: (base.plan[i]?.stops ?? []).map(stop) }))
  const checklist: CheckItem[] = base.checklist.map(([text, group]) => ({ id: uid(), text, group, done: false }))
  return {
    name: base.name,
    destination: base.destination,
    start: base.start,
    end: base.end,
    currency: base.currency,
    budget: base.budget,
    notes: base.notes,
    days,
    ideas: base.ideas.map(stop),
    expenses: base.expenses.map((e) => ({ ...e, id: uid() })),
    reservations: base.reservations.map((r) => ({ ...r, id: uid() })),
    checklist,
  }
}

const BASICS: [string, string][] = [
  ['Documento de identidad', 'Documentos'],
  ['Cargador y batería externa', 'Equipaje'],
  ['Medicamentos personales', 'Equipaje'],
  ['Avisar al banco del viaje', 'Antes de salir'],
]

export const SAMPLE_TRIPS: TripDraft[] = [
  build({
    name: 'Manizales y el Eje Cafetero',
    destination: { name: 'Manizales, Caldas', lat: 5.0703, lon: -75.5138, kind: 'Ciudad', source: 'manual' },
    start: '2027-01-04',
    end: '2027-01-08',
    currency: 'COP',
    budget: 2_500_000,
    notes: 'Coincide con la Feria de Manizales (primera semana de enero). Llevar ropa de frío para el nevado.',
    plan: [
      {
        title: 'Llegada y centro',
        stops: [
          ['Aeropuerto La Nubia', 5.0296, -75.4647, 'Aeropuerto', '10:00'],
          ['Catedral Basílica de Manizales', 5.0686, -75.5174, 'Iglesia', '14:00', 'Subir a la torre (mirador)'],
          ['Plaza de Bolívar de Manizales', 5.0682, -75.5180, 'Plaza', '15:30'],
          ['Teatro Los Fundadores', 5.0679, -75.5089, 'Teatro', '19:00', 'Revisar programación de la Feria'],
        ],
      },
      {
        title: 'Chipre y Los Yarumos',
        stops: [
          ['Monumento a los Colonizadores', 5.0758, -75.5303, 'Monumento', '09:00'],
          ['Torre Panorama de Chipre', 5.0727, -75.5291, 'Mirador', '10:30'],
          ['Ecoparque Los Yarumos', 5.0607, -75.4893, 'Parque', '14:00', 'Canopy y senderos'],
          ['Avenida Santander (El Cable)', 5.0587, -75.4917, 'Zona gastronómica', '19:30'],
        ],
      },
      {
        title: 'Nevado del Ruiz',
        stops: [
          ['Parque Nacional Natural Los Nevados (Brisas)', 4.9338, -75.3505, 'Parque natural', '06:00', 'Reservar con operador autorizado; mal de altura'],
          ['Termales del Otoño', 5.0221, -75.4436, 'Termales', '16:00'],
        ],
      },
      {
        title: 'Café',
        stops: [
          ['Hacienda Venecia', 4.9909, -75.6107, 'Finca cafetera', '09:00', 'Tour del café con almuerzo'],
          ['Recinto del Pensamiento', 5.0344, -75.4504, 'Jardín y mariposario', '15:00'],
        ],
      },
      { title: 'Regreso', stops: [['Aeropuerto La Nubia', 5.0296, -75.4647, 'Aeropuerto', '15:00']] },
    ],
    ideas: [
      ['Reserva Río Blanco', 5.0745, -75.4402, 'Reserva natural', undefined, 'Avistamiento de aves'],
      ['Bosque Popular El Prado', 5.0555, -75.4861, 'Parque'],
      ['Mirador Tierra Viva', 5.0478, -75.4767, 'Mirador'],
    ],
    expenses: [
      { desc: 'Vuelos ida y regreso', amount: 650_000, currency: 'COP', cat: 'transporte', planned: true },
      { desc: 'Hotel 4 noches', amount: 900_000, currency: 'COP', cat: 'alojamiento', planned: true },
      { desc: 'Tour Nevado del Ruiz', amount: 280_000, currency: 'COP', cat: 'actividades', planned: true },
    ],
    reservations: [
      { type: 'vuelo', title: 'Vuelo a Manizales', start: '2027-01-04T08:00', notes: 'Sin comprar' },
      { type: 'hotel', title: 'Hotel en El Cable', start: '2027-01-04', end: '2027-01-08', notes: 'Por definir' },
      { type: 'actividad', title: 'Tour Nevado del Ruiz', start: '2027-01-06T05:30' },
    ],
    checklist: [...BASICS, ['Chaqueta impermeable y ropa térmica', 'Equipaje'], ['Bloqueador y gafas de sol (nevado)', 'Equipaje']],
  }),

  build({
    name: 'Cali — Feria de Cali',
    destination: { name: 'Santiago de Cali, Valle del Cauca', lat: 3.4516, lon: -76.532, kind: 'Ciudad', source: 'manual' },
    start: '2026-12-26',
    end: '2026-12-30',
    currency: 'COP',
    budget: 3_000_000,
    notes: 'La Feria de Cali va del 25 al 30 de diciembre: Salsódromo el 25, desfiles y conciertos.',
    plan: [
      {
        title: 'Llegada y San Antonio',
        stops: [
          ['Aeropuerto Alfonso Bonilla Aragón', 3.5432, -76.3816, 'Aeropuerto', '11:00'],
          ['Barrio San Antonio', 3.4482, -76.5398, 'Barrio histórico', '16:00'],
          ['Colina de San Antonio', 3.4476, -76.5413, 'Mirador', '17:30', 'Atardecer'],
        ],
      },
      {
        title: 'Centro y Bulevar del Río',
        stops: [
          ['Iglesia La Ermita', 3.4536, -76.5318, 'Iglesia', '09:30'],
          ['Bulevar del Río', 3.4527, -76.5340, 'Paseo', '10:30'],
          ['El Gato del Río', 3.4507, -76.5434, 'Escultura', '12:00'],
          ['Museo La Tertulia', 3.4467, -76.5455, 'Museo', '14:30'],
        ],
      },
      {
        title: 'Cristo Rey y Zoológico',
        stops: [
          ['Zoológico de Cali', 3.4472, -76.5568, 'Zoológico', '09:00'],
          ['Cristo Rey', 3.4359, -76.5650, 'Mirador', '15:30'],
        ],
      },
      {
        title: 'Feria: desfiles y salsa',
        stops: [
          ['Autopista Sur Oriental (desfiles de la Feria)', 3.4139, -76.5220, 'Evento', '14:00', 'Comprar boletas de gradería'],
          ['Tin Tin Deo', 3.4255, -76.5425, 'Salsoteca', '21:00'],
        ],
      },
      { title: 'Regreso', stops: [['Aeropuerto Alfonso Bonilla Aragón', 3.5432, -76.3816, 'Aeropuerto', '13:00']] },
    ],
    ideas: [
      ['Cerro de las Tres Cruces', 3.4673, -76.5465, 'Mirador', undefined, 'Subir temprano'],
      ['Parque Nacional Natural Farallones (Pance)', 3.3285, -76.6386, 'Parque natural'],
      ['Galería Alameda', 3.4447, -76.5333, 'Plaza de mercado', undefined, 'Almuerzo típico y jugos'],
      ['Museo del Oro Calima', 3.4528, -76.5337, 'Museo'],
    ],
    expenses: [
      { desc: 'Vuelos', amount: 550_000, currency: 'COP', cat: 'transporte', planned: true },
      { desc: 'Hotel 4 noches', amount: 1_100_000, currency: 'COP', cat: 'alojamiento', planned: true },
      { desc: 'Boletas Salsódromo / desfiles', amount: 300_000, currency: 'COP', cat: 'actividades', planned: true },
    ],
    reservations: [
      { type: 'vuelo', title: 'Vuelo a Cali', start: '2026-12-26T08:30', notes: 'Temporada alta: comprar ya' },
      { type: 'hotel', title: 'Hotel en San Antonio / Granada', start: '2026-12-26', end: '2026-12-30' },
      { type: 'actividad', title: 'Boletas desfile de la Feria', start: '2026-12-29T14:00' },
    ],
    checklist: [...BASICS, ['Ropa fresca y zapatos para bailar', 'Equipaje'], ['Repelente', 'Equipaje']],
  }),

  build({
    name: 'Ciudad de México',
    destination: { name: 'Ciudad de México', lat: 19.4326, lon: -99.1332, kind: 'Ciudad', source: 'manual' },
    start: '2027-03-18',
    end: '2027-03-24',
    currency: 'MXN',
    budget: 25_000,
    notes: 'Pasaporte vigente. Equinoccio de primavera el 20–21 de marzo en Teotihuacán (mucha gente).',
    plan: [
      {
        title: 'Llegada y Centro Histórico',
        stops: [
          ['Aeropuerto Internacional Benito Juárez (AICM)', 19.4361, -99.0719, 'Aeropuerto', '12:00'],
          ['Zócalo', 19.4326, -99.1332, 'Plaza', '16:00'],
          ['Catedral Metropolitana', 19.4344, -99.1332, 'Iglesia', '16:30'],
          ['Torre Latinoamericana', 19.4339, -99.1406, 'Mirador', '18:30', 'Atardecer en el piso 44'],
        ],
      },
      {
        title: 'Centro: Templo Mayor y Bellas Artes',
        stops: [
          ['Templo Mayor', 19.4352, -99.1313, 'Zona arqueológica', '09:00', 'Cierra los lunes'],
          ['Palacio Nacional (murales de Diego Rivera)', 19.4326, -99.1314, 'Museo', '11:00'],
          ['Palacio de Bellas Artes', 19.4352, -99.1412, 'Museo', '14:00'],
          ['Alameda Central', 19.4356, -99.1438, 'Parque', '16:00'],
        ],
      },
      {
        title: 'Chapultepec',
        stops: [
          ['Museo Nacional de Antropología', 19.426, -99.1863, 'Museo', '09:30', 'Mínimo 3 horas'],
          ['Castillo de Chapultepec', 19.4204, -99.1819, 'Castillo y museo', '14:00'],
          ['Parque México (Condesa)', 19.4120, -99.1695, 'Parque', '18:00', 'Cena en Condesa/Roma'],
        ],
      },
      {
        title: 'Teotihuacán',
        stops: [
          ['Pirámide del Sol, Teotihuacán', 19.6925, -98.8438, 'Zona arqueológica', '07:00', 'Globo opcional al amanecer'],
          ['Pirámide de la Luna', 19.6995, -98.8441, 'Zona arqueológica', '10:30'],
        ],
      },
      {
        title: 'Coyoacán y Xochimilco',
        stops: [
          ['Museo Frida Kahlo (Casa Azul)', 19.3551, -99.1625, 'Museo', '10:00', 'Comprar boletos en línea con días de anticipación'],
          ['Centro de Coyoacán', 19.3500, -99.1622, 'Barrio', '12:30'],
          ['Embarcadero Nuevo Nativitas, Xochimilco', 19.2572, -99.1033, 'Trajineras', '15:00'],
        ],
      },
      {
        title: 'Basílica y compras',
        stops: [
          ['Basílica de Guadalupe', 19.4846, -99.1177, 'Santuario', '09:00'],
          ['Mercado de Artesanías La Ciudadela', 19.4310, -99.1490, 'Mercado', '13:00'],
        ],
      },
      { title: 'Regreso', stops: [['Aeropuerto Internacional Benito Juárez (AICM)', 19.4361, -99.0719, 'Aeropuerto', '14:00']] },
    ],
    ideas: [
      ['Lucha libre en Arena México', 19.4247, -99.1527, 'Espectáculo', undefined, 'Martes, viernes y domingo'],
      ['Museo Soumaya', 19.4406, -99.2047, 'Museo'],
      ['Mercado de Coyoacán', 19.3496, -99.1633, 'Mercado', undefined, 'Tostadas'],
      ['Biblioteca Vasconcelos', 19.4475, -99.1525, 'Biblioteca'],
    ],
    expenses: [
      { desc: 'Vuelos ida y regreso', amount: 9_000, currency: 'MXN', cat: 'transporte', planned: true },
      { desc: 'Hotel 6 noches (Roma/Condesa)', amount: 10_500, currency: 'MXN', cat: 'alojamiento', planned: true },
      { desc: 'Tour Teotihuacán', amount: 1_200, currency: 'MXN', cat: 'actividades', planned: true },
      { desc: 'Boletos Casa Azul', amount: 500, currency: 'MXN', cat: 'actividades', planned: true },
    ],
    reservations: [
      { type: 'vuelo', title: 'Vuelo a CDMX', start: '2027-03-18T06:00' },
      { type: 'hotel', title: 'Hotel en Roma Norte', start: '2027-03-18', end: '2027-03-24' },
      { type: 'actividad', title: 'Museo Frida Kahlo', start: '2027-03-22T10:00', notes: 'Se agotan: comprar con tiempo' },
    ],
    checklist: [['Pasaporte vigente', 'Documentos'], ['Formulario de entrada / requisitos migratorios', 'Documentos'], ...BASICS.slice(1), ['Pesos mexicanos en efectivo', 'Antes de salir']],
  }),

  build({
    name: 'St. Louis, Missouri',
    destination: { name: 'St. Louis, Missouri', lat: 38.627, lon: -90.1994, kind: 'Ciudad', source: 'manual' },
    start: '2027-06-10',
    end: '2027-06-14',
    currency: 'USD',
    budget: 1_800,
    notes: 'Visa de EE. UU. vigente. Junio es caluroso y húmedo. Muchos museos de Forest Park son gratis.',
    plan: [
      {
        title: 'Llegada y Downtown',
        stops: [
          ['St. Louis Lambert International Airport', 38.7487, -90.37, 'Aeropuerto', '12:00'],
          ['St. Louis Union Station', 38.6295, -90.2079, 'Estación histórica', '16:00', 'Acuario y rueda'],
          ['City Museum', 38.6336, -90.2006, 'Museo', '18:00'],
        ],
      },
      {
        title: 'Gateway Arch',
        stops: [
          ['Gateway Arch', 38.6247, -90.1848, 'Monumento', '09:00', 'Tram a la cima: reservar horario'],
          ['Old Courthouse', 38.6255, -90.1893, 'Edificio histórico', '11:30'],
          ['Busch Stadium', 38.6226, -90.1928, 'Estadio', '19:00', 'Partido de los Cardinals si hay'],
        ],
      },
      {
        title: 'Forest Park',
        stops: [
          ['Saint Louis Zoo', 38.6351, -90.2908, 'Zoológico', '09:00', 'Gratis'],
          ['Saint Louis Art Museum', 38.6393, -90.2944, 'Museo', '13:00', 'Gratis'],
          ['Missouri History Museum', 38.6452, -90.2856, 'Museo', '15:30'],
        ],
      },
      {
        title: 'Jardín botánico y The Hill',
        stops: [
          ['Missouri Botanical Garden', 38.6128, -90.2594, 'Jardín botánico', '09:30'],
          ['The Hill', 38.6155, -90.2774, 'Barrio italiano', '13:00', 'Almuerzo: toasted ravioli'],
          ['Anheuser-Busch Brewery Tour', 38.5990, -90.2132, 'Cervecería', '15:30'],
          ["Ted Drewes Frozen Custard", 38.5878, -90.3133, 'Postres', '20:00'],
        ],
      },
      { title: 'Regreso', stops: [['St. Louis Lambert International Airport', 38.7487, -90.37, 'Aeropuerto', '11:00']] },
    ],
    ideas: [
      ['Cathedral Basilica of Saint Louis', 38.6425, -90.2547, 'Catedral', undefined, 'Mosaicos impresionantes'],
      ['Delmar Loop', 38.6555, -90.3020, 'Calle de bares y música'],
      ['Grant’s Farm', 38.5506, -90.3511, 'Parque'],
      ['Soulard Farmers Market', 38.6083, -90.2108, 'Mercado'],
    ],
    expenses: [
      { desc: 'Vuelos', amount: 650, currency: 'USD', cat: 'transporte', planned: true },
      { desc: 'Hotel 4 noches', amount: 640, currency: 'USD', cat: 'alojamiento', planned: true },
      { desc: 'Tram del Arch', amount: 25, currency: 'USD', cat: 'actividades', planned: true },
      { desc: 'Uber/Lyft', amount: 120, currency: 'USD', cat: 'transporte', planned: true },
    ],
    reservations: [
      { type: 'vuelo', title: 'Vuelo a STL', start: '2027-06-10T06:00' },
      { type: 'hotel', title: 'Hotel en Downtown / Central West End', start: '2027-06-10', end: '2027-06-14' },
      { type: 'actividad', title: 'Gateway Arch — tram a la cima', start: '2027-06-11T09:00' },
    ],
    checklist: [['Pasaporte y visa de EE. UU.', 'Documentos'], ['Seguro de viaje', 'Documentos'], ...BASICS.slice(1), ['Adaptador de enchufe (tipo A/B)', 'Equipaje'], ['Dólares / tarjeta sin comisión', 'Antes de salir']],
  }),
]
