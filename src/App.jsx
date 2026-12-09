import { useState, useEffect } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import LoginPage from './components/LoginPage'
import Dashboard from './components/Dashboard'

export default function App() {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('auth_user')
      const token = localStorage.getItem('auth_token')
      return saved && token ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })

  useEffect(() => {
    document.title = user ? 'Edificio IoT — Panel de Control' : 'Iniciar Sesión'
  }, [user])

  const handleLoginSuccess = (loggedUser) => {
    setUser(loggedUser)
  }

  const handleLogout = () => {
    localStorage.removeItem('auth_token')
    localStorage.removeItem('auth_user')
    setUser(null)
  }

  return (
    <AnimatePresence mode="wait">
      {user ? (
        <motion.div
          key="dashboard"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
        >
          <Dashboard user={user} onLogout={handleLogout} />
        </motion.div>
      ) : (
        <motion.div
          key="login"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
        >
          <LoginPage onLoginSuccess={handleLoginSuccess} />
        </motion.div>
      )}
    </AnimatePresence>
  )
}
