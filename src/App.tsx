import { useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useSession } from './lib/store'
import Login from './pages/Login'
import Home from './pages/Home'
import TripForm from './pages/TripForm'
import TripPage from './pages/TripPage'
import Profile from './pages/Profile'
import Join from './pages/Join'
import TripPdf from './pages/TripPdf'

export default function App() {
  const { pathname } = useLocation()
  const session = useSession()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  // El enlace de invitación se abre con o sin sesión (sin sesión pide entrar)
  if (!session) return pathname.startsWith('/unirse/') ? <Join /> : <Login />

  return (
    <div className="mx-auto min-h-dvh max-w-2xl">
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/nuevo" element={<TripForm />} />
        <Route path="/viaje/:id" element={<TripPage />} />
        <Route path="/viaje/:id/:tab" element={<TripPage />} />
        <Route path="/viaje/:id/editar" element={<TripForm />} />
        <Route path="/viaje/:id/pdf" element={<TripPdf />} />
        <Route path="/perfil" element={<Profile />} />
        <Route path="/unirse/:id" element={<Join />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  )
}
