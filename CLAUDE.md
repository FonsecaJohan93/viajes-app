# viajes-app ("Rumbo")

Planificador de viajes compartidos tipo Wanderlog (idea propia, sin copiar su marca ni diseño), mobile-first, todo en español. Empezado 2026-11-29.

## Stack
Igual que `../gym-app` y `../alabanza-app`: React 19 + TS + Vite + Tailwind v4 + vite-plugin-pwa; backend Netlify Functions + Netlify Blobs. Mapa con Leaflet + teselas de OpenStreetMap.

- `netlify/lib/auth.mts` — cuentas básicas (scrypt + token HMAC 90 días). Env: `AUTH_SECRET`, `INVITE_CODE` (para registrarse). Stores `users`, `trips`.
- `netlify/functions/auth.mts` — `/api/register`, `/api/login`.
- `netlify/functions/me.mts` — `/api/me` GET/PUT: nombre y **lugar de origen** (`home`), desde donde se miden las distancias (al destino y al primer lugar del día 1).
- `netlify/functions/trips.mts` — viajes compartidos, un blob por viaje. Dueño + `members`; todos los miembros editan todo. Invitación: `/unirse/:id?c=<shareCode>` (portada visible sin sesión; el dueño puede cambiar el código) o agregar por usuario. `PUT` con `baseUpdatedAt` → 409 con la versión actual.
- `netlify/functions/places.mts` — `/api/places?q=` buscar y `?suggest=1&lat&lon&city` sugerencias turísticas. Con `GOOGLE_PLACES_API_KEY` usa Google Places (New) Text Search (fotos pedidas en el servidor con `skipHttpRedirect` para no exponer la clave). Sin clave: Nominatim (OSM) para buscar y Wikipedia geosearch (es+en, ordenado por visitas de 30 días, filtro `BORING` de barrios/calles/departamentos) para sugerir.
- `src/lib/store.ts` — cada cambio es una función `updateTrip(id, t => …)`: se aplica al instante, se guarda a los 0,5 s y ante 409 se vuelve a aplicar sobre la versión del servidor (no se pisan cambios de otros). Caché en localStorage (`rumbo:cache`). Al abrir un viaje y al volver a la app se recarga (`reloadTrip`).
- `src/lib/clean.ts` — valida todo lo que llega al servidor (lo usan las funciones; imports con `.ts` para que Node lo corra en tests).
- `src/lib/trip.ts` (fechas locales, `syncDays`: al cambiar fechas, paradas de días que salen pasan a Ideas; totales y "cuentas claras"), `src/lib/geo.ts` (haversine, estimado de tiempo a pie/carro/avión, enlaces a Google Maps y ruta del día).
- `src/lib/seed.ts` — borrador de los 4 viajes de prueba del usuario (Manizales, Cali, CDMX, St. Louis) con fechas tentativas y coordenadas aproximadas; botón "Cargar los 4 viajes de prueba" en Inicio cuando no hay viajes.
- Pantalla del viaje `/viaje/:id/:tab`: itinerario, mapa, explorar, gastos, reservas, lista, grupo. El botón ☰ (`MenuButton` en `ui.tsx`, en el encabezado del viaje y en Inicio) abre `components/TripsMenu.tsx` (menú lateral: tarjeta de perfil arriba → /perfil, todos los viajes, Inicio, cerrar sesión; cambia de viaje conservando la pestaña; va con portal porque el header tiene `backdrop-blur`).
- Itinerario arriba: tarjeta de llegada/salida (`DatesSheet`): fechas + hora (`arriveTime`/`departTime` "HH:MM" en el viaje). Cambiar fechas usa `syncDays`, que conserva los días **por posición** (el Día 1 sigue siendo el Día 1 aunque se mueva el viaje; antes era por fecha y mover el viaje mandaba todo a Ideas).
- Franjas de horario (`Day.blocks`: desayuno, parchar…, desde–hasta) se intercalan por hora entre los lugares (`dayItems`/`dayPlaces` en `lib/trip.ts`). No tienen lugar en la interfaz (el usuario no lo quiso así); `Block.place` solo lo pone la votación al definir un plan que es un lugar, y entonces cuenta en distancias/mapa.
- Orden del día: lugares, eventos y franjas van en una sola lista numerada (`dayItems`). Con `Day.order` (ids) se respeta el orden a mano; lo nuevo entra por hora. ▲▼ (`moveItem`) intercambia dos vecinos y corre los horarios: el que sube toma la hora del otro y el que baja empieza cuando termina el primero (según su duración). Cambiar la hora a mano saca el elemento de `order` (vuelve a acomodarse por hora). Duración: `Stop.dur` (minutos; `end` es de eventos viejos) y en franjas desde–hasta. `dayWarnings`: icono amarillo "!" en la esquina si algo empieza antes de que termine lo anterior.
- Eventos (`Stop.event`, `dur`, `link`): botón "+ Evento" por día → `CustomStopSheet` en `Itinerary.tsx` (nombre, empieza/termina, día, dónde es, enlace de boletas, notas). Son paradas normales (cuentan en distancias, mapa, fotos); `place.name` = nombre del evento y el sitio queda en `place.address`.
- Lugar a mano: en "+ Lugar" → "✍️ Escribirlo a mano" (mismo `CustomStopSheet`). La ubicación es opcional: sin ella `place.noLoc = true` (lat/lon = destino) y no cuenta en distancias, ruta ni mapa. Paradas `source: 'manual'` y eventos se editan con ese mismo formulario.
- `components/LocationPicker.tsx`: elegir ubicación buscando, pegando un enlace de Google Maps (`/api/places?link=`: sigue enlaces cortos maps.app.goo.gl solo en dominios de Google, lee `!3d…!4d…`, `@lat,lon`, `?q=`; si solo hay nombre, lo busca) o tocando el mapa.
- Alojamiento (`Trip.base`, tarjeta "🛏️ ¿Dónde te quedas?"): desde el Día 2 cada día arranca ahí. El Día 1 arranca en `Trip.arrivePlace` (aeropuerto/terminal, en la hoja de Llegada y salida; si no hay, desde el origen del perfil) y el último día termina en `Trip.departPlace` (`dayStart`/`dayPath` en `lib/trip.ts`: ruta del día y km del mapa). En "+ Lugar" hay un atajo para agregar el alojamiento como parada (p. ej. llegar a la casa el Día 1). Pines 🛏️ y ✈️ en el mapa.
- Pestaña "📸 Fotos" (`pages/tabs/Feed.tsx`): el viaje como feed tipo Instagram, foto 4:5 por lugar (sin foto = degradado del color del día + botón "Buscar foto"), círculos tipo historias para filtrar por día/ideas, franjas como chips. Reusa `StopEditor` y `fetchPhotos` exportados de `Itinerary.tsx`.
- Votación en franjas (`pages/tabs/Vote.tsx`, `Block.options: VoteOption[]`): cada miembro propone planes (texto o lugar) y vota (aprobación: puede votar varios; quien propone vota automático). Los votos se mandan como estado deseado (no "alternar") para que el reintento ante 409 no pise votos de otros; la hoja recarga el viaje cada 8 s. "Definir" toma el que va ganando (empate = el primero propuesto): la franja toma ese nombre (y su lugar, si es lugar) y se cierra la votación. Botón "👥" en el encabezado del viaje lleva a Grupo (invitar).
- Mapa: "📍 Agregar un lugar en el mapa" → tocar el punto → nombre por geocodificación inversa (`/api/places?rev=1`, Nominatim) → a un día o a Ideas (`source: 'manual'`).
- Fotos: botón "📷 Traer fotos de los lugares" en el Itinerario → `/api/places?photo=1&name&lat&lon` (Google con clave; si no, artículo de Wikipedia con ese nombre a ≤ 3 km). Se guarda la URL en `place.photo`.

## Local
`netlify dev --offline` (launch config `viajes-app`, Vite en :5177, funciones en :8890). Offline pierde los Blobs al reiniciar: recrear cuentas de prueba (`TEST_USER*` en `.env`).
`npm test` corre `src/lib/*.test.ts`.

## Deploy
En vivo en https://rumbo-viajes-johan.netlify.app (sitio Netlify `rumbo-viajes-johan`, equipo `jefonsecar`). Repo **público** `FonsecaJohan93/viajes-app` (el usuario lo eligió igual que gym-app; LICENSE de todos los derechos reservados). Deploy = commit + push a `main` (agrupar cambios: cada deploy gasta créditos). Env en Netlify: `AUTH_SECRET`, `INVITE_CODE` (el de producción está solo en Netlify y en `.env` local como `PROD_INVITE_CODE`; **nunca escribirlo en el repo**; el `viajeros` de `.env.example` es solo para local).

## Pendiente / ideas
- Clave de Google Places (la pone el usuario en Netlify; tiene costo por uso en Google Cloud).
- Distancias son en línea recta con estimado; rutas reales = botón a Google Maps.
