import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  User,
  Lock,
  Mail,
  KeyRound,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react'

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || ''

function GoogleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29A7.22 7.22 0 0 1 4.9 12c0-.8.14-1.57.38-2.29v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.95 6.72-4.95z"
      />
    </svg>
  )
}

function GoldenVeinsBg() {
  return (
    <div className="gold-veins-bg" aria-hidden="true">
      <svg
        className="gold-veins-svg"
        viewBox="0 0 460 650"
        preserveAspectRatio="xMidYMid slice"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="goldVeinGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#8c621d" />
            <stop offset="35%" stopColor="#e2b44f" />
            <stop offset="68%" stopColor="#f8df8c" />
            <stop offset="100%" stopColor="#a97826" />
          </linearGradient>

          <linearGradient id="goldRayHot" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f5c445" stopOpacity="0.2" />
            <stop offset="50%" stopColor="#fff3c4" stopOpacity="1" />
            <stop offset="100%" stopColor="#e6ac32" stopOpacity="0.15" />
          </linearGradient>

          <filter id="goldBloom" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="3.4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <path
          className="vein-base"
          stroke="url(#goldVeinGrad)"
          strokeWidth="2.4"
          d="M 18 -10 L 48 42 L 96 76 L 128 134 L 182 178 L 198 228 L 146 276 L 106 322 L 58 378 L 22 430"
        />
        <path
          className="vein-base"
          stroke="url(#goldVeinGrad)"
          strokeWidth="2.7"
          d="M 398 -12 L 368 44 L 336 92 L 284 148 L 238 194 L 198 228 L 214 288 L 178 352 L 154 416 L 196 472 L 172 544 L 228 612 L 254 662"
        />
        <path
          className="vein-base"
          stroke="url(#goldVeinGrad)"
          strokeWidth="2.2"
          d="M 472 132 L 414 184 L 372 246 L 326 302 L 298 364 L 244 418 L 196 472 L 138 524 L 84 584 L 54 660"
        />
        <path
          className="vein-base"
          stroke="url(#goldVeinGrad)"
          strokeWidth="2.1"
          d="M -12 318 L 46 352 L 94 406 L 128 468 L 186 508 L 268 518 L 334 552 L 392 612 L 424 662"
        />
        <path
          className="vein-fine"
          stroke="url(#goldVeinGrad)"
          strokeWidth="1.2"
          d="M 294 -8 L 262 56 L 244 114 L 284 148"
        />
        <path
          className="vein-fine"
          stroke="url(#goldVeinGrad)"
          strokeWidth="1.15"
          d="M -10 148 L 52 198 L 88 264 L 146 276"
        />
        <path
          className="vein-fine"
          stroke="url(#goldVeinGrad)"
          strokeWidth="1.25"
          d="M 468 296 L 412 356 L 368 418 L 342 486 L 334 552"
        />
        <path
          className="vein-fine"
          stroke="url(#goldVeinGrad)"
          strokeWidth="1.1"
          d="M 336 92 L 386 122 L 442 152"
        />
        <path
          className="vein-fine"
          stroke="url(#goldVeinGrad)"
          strokeWidth="1.1"
          d="M 154 416 L 106 446 L 42 484 L -12 528"
        />

        <path
          className="vein-glow-pulse"
          stroke="url(#goldRayHot)"
          strokeWidth="3.2"
          filter="url(#goldBloom)"
          style={{ '--ray-dur': '6.8s', '--ray-delay': '0s' }}
          d="M 398 -12 L 368 44 L 336 92 L 284 148 L 238 194 L 198 228 L 214 288 L 178 352 L 154 416 L 196 472 L 172 544 L 228 612 L 254 662"
        />
        <path
          className="vein-glow-pulse"
          stroke="url(#goldRayHot)"
          strokeWidth="2.6"
          filter="url(#goldBloom)"
          style={{ '--ray-dur': '7.6s', '--ray-delay': '1.8s' }}
          d="M 18 -10 L 48 42 L 96 76 L 128 134 L 182 178 L 198 228 L 146 276 L 106 322 L 58 378 L 22 430"
        />
        <path
          className="vein-glow-pulse"
          stroke="url(#goldRayHot)"
          strokeWidth="2.8"
          filter="url(#goldBloom)"
          style={{ '--ray-dur': '8.2s', '--ray-delay': '3.4s' }}
          d="M 472 132 L 414 184 L 372 246 L 326 302 L 298 364 L 244 418 L 196 472 L 138 524 L 84 584 L 54 660"
        />
        <path
          className="vein-glow-pulse"
          stroke="url(#goldRayHot)"
          strokeWidth="2.5"
          filter="url(#goldBloom)"
          style={{ '--ray-dur': '7.2s', '--ray-delay': '4.6s' }}
          d="M -12 318 L 46 352 L 94 406 L 128 468 L 186 508 L 268 518 L 334 552 L 392 612 L 424 662"
        />
      </svg>
    </div>
  )
}

const HOUSE_LIGHTS = [
  { id: 'roof-1', left: '37%', top: '16.5%', w: '14%', h: '7%', dur: '4.4s', delay: '0s', variant: 'soft-wide' },
  { id: 'roof-2', left: '54%', top: '16.5%', w: '15%', h: '7%', dur: '4.8s', delay: '1.1s', variant: 'soft-wide' },
  { id: 'roof-plant', left: '83%', top: '17.5%', w: '12%', h: '6%', dur: '5.2s', delay: '0.6s', variant: 'soft-wide' },
  { id: 'bed-glow', left: '36%', top: '31%', w: '32%', h: '14%', dur: '5.5s', delay: '0.4s', variant: 'soft-wide' },
  { id: 'living-chandelier', left: '45%', top: '53.5%', w: '14%', h: '10%', dur: '3.9s', delay: '0.9s', variant: '' },
  { id: 'living-glow', left: '34%', top: '53%', w: '32%', h: '15%', dur: '6s', delay: '1.8s', variant: 'soft-wide' },
  { id: 'pendant-1', left: '87.5%', top: '36.5%', w: '8%', h: '12%', dur: '3.6s', delay: '0.3s', variant: '' },
  { id: 'wall-up-1', left: '69.5%', top: '60.5%', w: '10%', h: '11%', dur: '4.2s', delay: '1.4s', variant: 'soft-wide' },
  { id: 'wall-up-2', left: '76.5%', top: '60.5%', w: '10%', h: '11%', dur: '4.6s', delay: '2.1s', variant: 'soft-wide' },
  { id: 'garage-1', left: '29%', top: '71.5%', w: '18%', h: '6%', dur: '5s', delay: '0.7s', variant: 'soft-wide' },
  { id: 'garage-2', left: '46%', top: '71.5%', w: '16%', h: '6%', dur: '5.4s', delay: '1.9s', variant: 'soft-wide' },
  { id: 'step-1', left: '73%', top: '71.2%', w: '15%', h: '1.8%', dur: '3.6s', delay: '0.0s', variant: 'stair-led' },
  { id: 'step-2', left: '74.5%', top: '73.9%', w: '16%', h: '1.8%', dur: '3.6s', delay: '0.35s', variant: 'stair-led' },
  { id: 'step-3', left: '76%', top: '76.7%', w: '17%', h: '1.8%', dur: '3.6s', delay: '0.7s', variant: 'stair-led' },
  { id: 'step-4', left: '78%', top: '79.6%', w: '18%', h: '1.8%', dur: '3.6s', delay: '1.05s', variant: 'stair-led' },
  { id: 'step-5', left: '80%', top: '82.6%', w: '19%', h: '1.8%', dur: '3.6s', delay: '1.4s', variant: 'stair-led' },
  { id: 'step-6', left: '82%', top: '85.5%', w: '20%', h: '1.8%', dur: '3.6s', delay: '1.75s', variant: 'stair-led' },
  { id: 'garden-left', left: '6%', top: '82%', w: '10%', h: '7%', dur: '4.7s', delay: '1.2s', variant: '' },
  { id: 'garden-mid', left: '61%', top: '82%', w: '11%', h: '8%', dur: '4.3s', delay: '0.5s', variant: '' },
  { id: 'garden-right', left: '93%', top: '78%', w: '10%', h: '8%', dur: '4.9s', delay: '1.6s', variant: '' },
]

const formContainerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.06,
      delayChildren: 0.1,
    },
  },
  exit: {
    opacity: 0,
    y: -8,
    transition: { duration: 0.16 },
  },
}

const itemVariants = {
  hidden: { opacity: 0, y: 14 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.38,
      ease: [0.22, 1, 0.36, 1],
    },
  },
}

export default function LoginPage({ onLoginSuccess }) {
  const [mode, setMode] = useState('login') // 'login' | 'forgot' | 'verify' | 'reset'
  const [usuario, setUsuario] = useState(() => localStorage.getItem('remembered_user') || '')
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(() => Boolean(localStorage.getItem('remembered_user')))
  const [showPassword, setShowPassword] = useState(false)

  // Recuperación en 3 pasos: correo -> validar código -> nueva contraseña
  const [resetEmail, setResetEmail] = useState('')
  const [resetCode, setResetCode] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isShaking, setIsShaking] = useState(false)
  const [status, setStatus] = useState(null)
  const [googleReady, setGoogleReady] = useState(false)
  const googleBtnRef = useRef(null)

  const triggerShake = () => {
    setIsShaking(false)
    requestAnimationFrame(() => setIsShaking(true))
  }

  // Inicializar y renderizar el botón oficial de Google Identity Services
  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || mode !== 'login') return
    let cancelled = false

    const tryInit = () => {
      if (cancelled || !window.google?.accounts?.id || !googleBtnRef.current) return false
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async (response) => {
          if (!response?.credential) return
          setIsSubmitting(true)
          setStatus(null)
          try {
            const res = await fetch('/api/auth/google', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ credential: response.credential }),
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok) {
              triggerShake()
              setStatus({
                type: 'error',
                message: data.message || 'Tu correo de Google no está autorizado.',
              })
              return
            }
            if (data.token) {
              localStorage.setItem('auth_token', data.token)
              localStorage.setItem('auth_user', JSON.stringify(data.user))
            }
            setStatus({
              type: 'success',
              message: `¡Bienvenido, ${data.user?.nombre_completo}! Ingresando...`,
            })
            if (onLoginSuccess) {
              setTimeout(() => onLoginSuccess(data.user, data.token), 350)
            }
          } catch {
            setStatus({ type: 'error', message: 'Error al validar tu cuenta con Google.' })
          } finally {
            setIsSubmitting(false)
          }
        },
      })

      googleBtnRef.current.innerHTML = ''
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'filled_black',
        size: 'large',
        width: 365,
        text: 'continue_with',
        shape: 'rectangular',
        locale: 'es',
      })
      setGoogleReady(true)
      return true
    }

    if (!tryInit()) {
      const interval = setInterval(() => {
        if (tryInit()) clearInterval(interval)
      }, 300)
      return () => {
        cancelled = true
        clearInterval(interval)
      }
    }
    return () => {
      cancelled = true
    }
  }, [mode, onLoginSuccess])

  const handleLoginSubmit = async (e) => {
    e.preventDefault()
    setStatus(null)

    if (!usuario.trim() || usuario.trim().length < 3) {
      triggerShake()
      setStatus({ type: 'error', message: 'Por favor, ingresa un usuario válido.' })
      return
    }
    if (password.length < 4) {
      triggerShake()
      setStatus({ type: 'error', message: 'Por favor, ingresa tu contraseña.' })
      return
    }

    setIsSubmitting(true)
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario: usuario.trim(), password }),
      })
      const data = await res.json().catch(() => ({}))

      if (!res.ok) {
        triggerShake()
        setStatus({
          type: 'error',
          message:
            data.message ||
            (res.status >= 500
              ? 'El servidor backend no respondió. Intenta nuevamente.'
              : 'No se pudo iniciar sesión.'),
        })
        return
      }

      if (rememberMe) {
        localStorage.setItem('remembered_user', usuario.trim())
      } else {
        localStorage.removeItem('remembered_user')
      }

      if (data.token) {
        localStorage.setItem('auth_token', data.token)
        localStorage.setItem('auth_user', JSON.stringify(data.user))
      }

      setStatus({
        type: 'success',
        message: `¡Bienvenido, ${data.user?.nombre_completo || data.user?.usuario}! Ingresando...`,
      })
      if (onLoginSuccess) {
        setTimeout(() => onLoginSuccess(data.user, data.token), 350)
      }
    } catch {
      triggerShake()
      setStatus({ type: 'error', message: 'No se pudo conectar con el servidor.' })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleSendResetCode = async (e) => {
    e.preventDefault()
    setStatus(null)
    if (!resetEmail.trim() || !resetEmail.includes('@')) {
      triggerShake()
      setStatus({ type: 'error', message: 'Ingresa tu correo autorizado.' })
      return
    }

    setIsSubmitting(true)
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: resetEmail.trim() }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        triggerShake()
        setStatus({ type: 'error', message: data.message || 'No se pudo enviar el código.' })
        return
      }
      setStatus({ type: 'success', message: data.message })
      setResetCode('')
      setMode('verify')
    } catch {
      setStatus({ type: 'error', message: 'Error de conexión al enviar el código.' })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleVerifyCode = async (e) => {
    e.preventDefault()
    setStatus(null)
    if (resetCode.trim().length !== 6) {
      triggerShake()
      setStatus({ type: 'error', message: 'Ingresa el código completo de 6 dígitos.' })
      return
    }

    setIsSubmitting(true)
    try {
      const res = await fetch('/api/auth/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: resetEmail.trim(), codigo: resetCode.trim() }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        triggerShake()
        setStatus({ type: 'error', message: data.message || 'Código incorrecto.' })
        return
      }
      setStatus({ type: 'success', message: data.message })
      setNewPassword('')
      setConfirmPassword('')
      setMode('reset')
    } catch {
      setStatus({ type: 'error', message: 'Error al validar el código.' })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleConfirmReset = async (e) => {
    e.preventDefault()
    setStatus(null)
    if (newPassword.length < 4) {
      triggerShake()
      setStatus({ type: 'error', message: 'La nueva contraseña debe tener al menos 4 caracteres.' })
      return
    }
    if (newPassword !== confirmPassword) {
      triggerShake()
      setStatus({ type: 'error', message: 'Las contraseñas no coinciden.' })
      return
    }

    setIsSubmitting(true)
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: resetEmail.trim(),
          codigo: resetCode.trim(),
          newPassword,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        triggerShake()
        setStatus({ type: 'error', message: data.message || 'No se pudo cambiar la contraseña.' })
        return
      }
      setStatus({ type: 'success', message: data.message })
      setResetCode('')
      setNewPassword('')
      setConfirmPassword('')
      setMode('login')
    } catch {
      setStatus({ type: 'error', message: 'Error al restablecer la contraseña.' })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="page-viewport">
      <div
        className="page-blur-bg"
        style={{ backgroundImage: `url('/bg-house.jpg')` }}
        aria-hidden="true"
      />
      <div className="page-blur-tint" aria-hidden="true" />

      <main className="login-shell">
        <section className="house-showcase" aria-label="Vista del edificio inteligente">
          <img
            src="/bg-house.jpg"
            alt="Edificio moderno inteligente"
            className="house-image"
            draggable={false}
          />
          <div className="lights-overlay" aria-hidden="true">
            {HOUSE_LIGHTS.map((light) => (
              <span
                key={light.id}
                className={`house-light ${light.variant}`}
                style={{
                  left: light.left,
                  top: light.top,
                  width: light.w,
                  height: light.h,
                  '--dur': light.dur,
                  '--delay': light.delay,
                }}
              />
            ))}
          </div>
        </section>

        <div className="vertical-divider" aria-hidden="true">
          <motion.span
            className="vertical-divider-bar"
            initial={{ scaleY: 0, opacity: 0 }}
            animate={{ scaleY: 1, opacity: 1 }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
          />
        </div>

        <section className="right-panel">
          <GoldenVeinsBg />

          <AnimatePresence mode="wait">
            {mode === 'login' && (
              <motion.form
                key="login"
                className="form-card"
                onSubmit={handleLoginSubmit}
                noValidate
                variants={formContainerVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
              >
                <motion.h1 className="form-title" variants={itemVariants}>
                  Iniciar Sesión
                </motion.h1>
                <motion.p className="form-subtitle" variants={itemVariants}>
                  Bienvenido a tu edificio inteligente. Ingresa a tu cuenta.
                </motion.p>

                <motion.div
                  animate={isShaking ? { x: [0, -8, 8, -5, 5, 0] } : { x: 0 }}
                  transition={{ duration: 0.36 }}
                  onAnimationComplete={() => setIsShaking(false)}
                >
                  <motion.div className="field-group" variants={itemVariants}>
                    <label htmlFor="usuario" className="field-label">
                      Usuario
                    </label>
                    <div className="input-wrapper">
                      <span className="input-icon">
                        <User size={18} strokeWidth={1.9} />
                      </span>
                      <input
                        id="usuario"
                        type="text"
                        className="text-input"
                        placeholder="Ingresa tu usuario"
                        value={usuario}
                        onChange={(e) => setUsuario(e.target.value)}
                        autoComplete="username"
                      />
                    </div>
                  </motion.div>

                  <motion.div className="field-group compact" variants={itemVariants}>
                    <label htmlFor="password" className="field-label">
                      Contraseña
                    </label>
                    <div className="input-wrapper">
                      <span className="input-icon">
                        <Lock size={18} strokeWidth={1.9} />
                      </span>
                      <input
                        id="password"
                        type={showPassword ? 'text' : 'password'}
                        className="text-input"
                        placeholder="Ingresa tu contraseña"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete="current-password"
                      />
                      <motion.button
                        type="button"
                        className="toggle-password-btn"
                        onClick={() => setShowPassword((prev) => !prev)}
                        whileTap={{ scale: 0.88 }}
                        aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                      >
                        {showPassword ? <Eye size={19} strokeWidth={1.9} /> : <EyeOff size={19} strokeWidth={1.9} />}
                      </motion.button>
                    </div>
                  </motion.div>
                </motion.div>

                <motion.div className="options-row" variants={itemVariants}>
                  <label className="remember-label">
                    <input
                      type="checkbox"
                      className="remember-checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                    />
                    <span>Recordarme</span>
                  </label>
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => {
                      setStatus(null)
                      setMode('forgot')
                    }}
                  >
                    ¿Olvidaste tu contraseña?
                  </button>
                </motion.div>

                <motion.button
                  type="submit"
                  className="submit-btn"
                  disabled={isSubmitting}
                  variants={itemVariants}
                  whileHover={{ scale: 1.015 }}
                  whileTap={{ scale: 0.98 }}
                >
                  {isSubmitting ? (
                    <span className="spinner" aria-label="Cargando" />
                  ) : (
                    <>
                      <span>Ingresar</span>
                      <span className="arrow-icon">
                        <ArrowRight size={18} strokeWidth={2.4} />
                      </span>
                    </>
                  )}
                </motion.button>

                <motion.div className="divider-row" variants={itemVariants}>
                  <span className="divider-line" />
                  <span className="divider-text">o continúa con</span>
                  <span className="divider-line" />
                </motion.div>

                <motion.div className="social-row" variants={itemVariants}>
                  {GOOGLE_CLIENT_ID ? (
                    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      <div
                        ref={googleBtnRef}
                        style={{
                          width: '100%',
                          display: googleReady ? 'flex' : 'none',
                          justifyContent: 'center',
                          alignItems: 'center',
                        }}
                      />
                      {!googleReady && (
                        <button type="button" className="google-btn-full" disabled>
                          <GoogleIcon />
                          <span>Cargando Google...</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="google-btn-full"
                      onClick={() =>
                        setStatus({
                          type: 'info',
                          message: 'Configura VITE_GOOGLE_CLIENT_ID en Vercel/.env para habilitar Google.',
                        })
                      }
                    >
                      <GoogleIcon />
                      <span>Continuar con Google</span>
                    </button>
                  )}
                </motion.div>

                <motion.p
                  className="register-prompt"
                  variants={itemVariants}
                  style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.55)' }}
                >
                  Solo pueden ingresar cuentas y correos autorizados por el administrador.
                </motion.p>
              </motion.form>
            )}

            {mode === 'forgot' && (
              <motion.form
                key="forgot"
                className="form-card"
                onSubmit={handleSendResetCode}
                noValidate
                variants={formContainerVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
              >
                <motion.h1 className="form-title" variants={itemVariants}>
                  Recuperar Clave
                </motion.h1>
                <motion.p className="form-subtitle" variants={itemVariants}>
                  Ingresa tu correo autorizado y te enviaremos un código de 6 dígitos.
                </motion.p>

                <motion.div className="field-group" variants={itemVariants}>
                  <label htmlFor="resetEmail" className="field-label">
                    Correo autorizado
                  </label>
                  <div className="input-wrapper">
                    <span className="input-icon">
                      <Mail size={18} strokeWidth={1.9} />
                    </span>
                    <input
                      id="resetEmail"
                      type="email"
                      className="text-input"
                      placeholder="tu_correo@gmail.com"
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                    />
                  </div>
                </motion.div>

                <motion.button
                  type="submit"
                  className="submit-btn"
                  disabled={isSubmitting}
                  variants={itemVariants}
                >
                  {isSubmitting ? <span className="spinner" /> : <span>Enviar código al correo</span>}
                </motion.button>

                <motion.div className="register-prompt" variants={itemVariants} style={{ marginTop: '1rem' }}>
                  <button
                    type="button"
                    className="register-link"
                    onClick={() => {
                      setStatus(null)
                      setMode('login')
                    }}
                  >
                    <ArrowLeft size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                    Volver a Iniciar Sesión
                  </button>
                </motion.div>
              </motion.form>
            )}

            {mode === 'verify' && (
              <motion.form
                key="verify"
                className="form-card"
                onSubmit={handleVerifyCode}
                noValidate
                variants={formContainerVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
              >
                <motion.h1 className="form-title" variants={itemVariants}>
                  Validar Código
                </motion.h1>
                <motion.p className="form-subtitle" variants={itemVariants}>
                  Ingresa el código de 6 dígitos enviado a <strong>{resetEmail}</strong>.
                </motion.p>

                <motion.div className="field-group" variants={itemVariants}>
                  <label htmlFor="resetCode" className="field-label">
                    Código de verificación
                  </label>
                  <div className="input-wrapper">
                    <span className="input-icon">
                      <KeyRound size={18} strokeWidth={1.9} />
                    </span>
                    <input
                      id="resetCode"
                      type="text"
                      maxLength={6}
                      className="text-input"
                      placeholder="Ej. 754635"
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value.replace(/\D/g, ''))}
                    />
                  </div>
                </motion.div>

                <motion.button
                  type="submit"
                  className="submit-btn"
                  disabled={isSubmitting}
                  variants={itemVariants}
                >
                  {isSubmitting ? <span className="spinner" /> : <span>Validar código</span>}
                </motion.button>

                <motion.div className="register-prompt" variants={itemVariants} style={{ marginTop: '1rem' }}>
                  <button
                    type="button"
                    className="register-link"
                    onClick={() => {
                      setStatus(null)
                      setMode('forgot')
                    }}
                  >
                    <ArrowLeft size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                    Reenviar o cambiar correo
                  </button>
                </motion.div>
              </motion.form>
            )}

            {mode === 'reset' && (
              <motion.form
                key="reset"
                className="form-card"
                onSubmit={handleConfirmReset}
                noValidate
                variants={formContainerVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
              >
                <motion.h1 className="form-title" variants={itemVariants}>
                  Nueva Contraseña
                </motion.h1>
                <motion.p className="form-subtitle" variants={itemVariants}>
                  Código verificado. Define tu nueva contraseña para <strong>{resetEmail}</strong>.
                </motion.p>

                <motion.div className="field-group" variants={itemVariants}>
                  <label htmlFor="newPassword" className="field-label">
                    Nueva contraseña
                  </label>
                  <div className="input-wrapper">
                    <span className="input-icon">
                      <Lock size={18} strokeWidth={1.9} />
                    </span>
                    <input
                      id="newPassword"
                      type="password"
                      className="text-input"
                      placeholder="Mínimo 4 caracteres"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                    />
                  </div>
                </motion.div>

                <motion.div className="field-group" variants={itemVariants}>
                  <label htmlFor="confirmPassword" className="field-label">
                    Confirmar contraseña
                  </label>
                  <div className="input-wrapper">
                    <span className="input-icon">
                      <Lock size={18} strokeWidth={1.9} />
                    </span>
                    <input
                      id="confirmPassword"
                      type="password"
                      className="text-input"
                      placeholder="Repite tu nueva contraseña"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                  </div>
                </motion.div>

                <motion.button
                  type="submit"
                  className="submit-btn"
                  disabled={isSubmitting}
                  variants={itemVariants}
                >
                  {isSubmitting ? <span className="spinner" /> : <span>Guardar nueva contraseña</span>}
                </motion.button>
              </motion.form>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {status && (
              <motion.div
                className={`status-banner ${status.type}`}
                style={{ position: 'absolute', bottom: '1.1rem', left: '2.5rem', right: '2.5rem', zIndex: 5 }}
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.98 }}
                transition={{ duration: 0.25 }}
                role="status"
              >
                {status.type === 'error' ? (
                  <AlertCircle size={18} style={{ flexShrink: 0 }} />
                ) : (
                  <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
                )}
                <span>{status.message}</span>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      </main>
    </div>
  )
}
