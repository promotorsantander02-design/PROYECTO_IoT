import { useState, useEffect, useCallback, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Building2,
  LayoutGrid,
  Lightbulb,
  ShieldCheck,
  ShieldAlert,
  Camera,
  CameraOff,
  Cloud,
  User,
  Users,
  UserPlus,
  UserX,
  UserCheck,
  Pencil,
  Trash2,
  Settings,
  LogOut,
  ArrowUpRight,
  Search,
  DoorClosed,
  DoorOpen,
  CreditCard,
  Volume2,
  Flashlight,
  RefreshCw,
  Power,
  CheckCircle2,
  X,
} from 'lucide-react'
import './dashboard.css'

const ESP2_PIN_MAP = [
  { idx: 0, piso: 2, depto: 1, room: 'Sala', gpio: 32 },
  { idx: 1, piso: 2, depto: 1, room: 'Dormitorio', gpio: 33 },
  { idx: 2, piso: 2, depto: 1, room: 'Cocina', gpio: 25 },
  { idx: 3, piso: 2, depto: 1, room: 'Baño', gpio: 26 },
  { idx: 4, piso: 3, depto: 2, room: 'Dormitorio', gpio: 27 },
  { idx: 5, piso: 3, depto: 2, room: 'Sala', gpio: 14 },
  { idx: 6, piso: 3, depto: 2, room: 'Cocina', gpio: 13 },
  { idx: 7, piso: 3, depto: 2, room: 'Baño', gpio: 16 },
  { idx: 8, piso: 4, depto: 3, room: 'Cocina', gpio: 17 },
  { idx: 9, piso: 4, depto: 3, room: 'Sala', gpio: 18 },
  { idx: 10, piso: 4, depto: 3, room: 'Baño', gpio: 19 },
  { idx: 11, piso: 4, depto: 3, room: 'Dormitorio', gpio: 23 },
]

const PISO1_ROOMS = [
  { key: 'l1', room: 'Cochera' },
  { key: 'l2', room: 'Entrada principal' },
]

const ADMIN_TABS = [
  { id: 'resumen', label: 'Resumen', icon: LayoutGrid },
  { id: 'iluminacion', label: 'Iluminación', icon: Lightbulb },
  { id: 'seguridad', label: 'Seguridad', icon: ShieldCheck },
  { id: 'camara', label: 'Cámara', icon: Camera },
  { id: 'usuarios', label: 'Usuarios', icon: Users },
]

const RESIDENT_TABS = [
  { id: 'iluminacion', label: 'Mi Departamento', icon: Lightbulb },
  { id: 'seguridad', label: 'Cochera y Puerta', icon: DoorClosed },
  { id: 'camara', label: 'Cámara', icon: Camera },
]

function formatHoraPeru(isoStr) {
  if (!isoStr) return '--:--'
  try {
    return new Date(isoStr).toLocaleTimeString('es-PE', {
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return '--:--'
  }
}

function getSeverityLabel(tipo, severidad) {
  if (tipo === 'ACCESO_NO_AUTORIZADO' || severidad === 'danger') return 'No autorizado'
  if (tipo === 'ACCESO_RFID') return 'RFID OK'
  if (severidad === 'warning') return 'Alerta'
  if (severidad === 'success') return 'Autorizado'
  return 'Control'
}

export default function Dashboard({ user, onLogout }) {
  const isAdmin = user?.rol === 'administrador'
  const assignedFloor = user?.piso_asignado ? Number(user.piso_asignado) : null
  const assignedDepto = assignedFloor ? assignedFloor - 1 : null
  const tabsList = isAdmin ? ADMIN_TABS : RESIDENT_TABS

  const [activeTab, setActiveTab] = useState(isAdmin ? 'resumen' : 'iluminacion')
  const [devices, setDevices] = useState({})
  const [events, setEvents] = useState([])
  const [stats, setStats] = useState({ total_eventos: 0, total_rfid: 0, total_alertas: 0 })
  const [usersList, setUsersList] = useState([])
  const [newUserForm, setNewUserForm] = useState({
    usuario: '',
    nombre_completo: '',
    email: '',
    password: '',
    rol: 'residente',
    piso_asignado: '2',
  })
  const [editingUser, setEditingUser] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [eventFilter, setEventFilter] = useState('TODOS')
  const [camMode, setCamMode] = useState('cloud') // 'cloud' (cualquier internet) | 'local' (LAN)
  const [camCloudSrc, setCamCloudSrc] = useState('')
  const [camPreviewOpen, setCamPreviewOpen] = useState(true)
  const [camError, setCamError] = useState(false)
  const [camReloadKey, setCamReloadKey] = useState(0)
  const [configOpen, setConfigOpen] = useState(false)
  const [ipForm, setIpForm] = useState({ esp32_1_ip: '', esp32_2_ip: '', esp32_cam_ip: '' })
  const [toast, setToast] = useState(null)
  const [busyKey, setBusyKey] = useState(null)

  const token = localStorage.getItem('auth_token')
  const allowedFloorsAsc = isAdmin ? [2, 3, 4] : assignedFloor ? [assignedFloor] : []
  const allowedFloorsDesc = isAdmin ? [4, 3, 2] : assignedFloor ? [assignedFloor] : []

  const showToast = useCallback((msg) => {
    setToast(msg)
    setTimeout(() => setToast(null), 2600)
  }, [])

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/api/iot/state', {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.status === 401) {
        onLogout()
        return
      }
      if (!res.ok) return
      const data = await res.json()
      setDevices(data.devices || {})
      setEvents(data.events || [])
      if (data.stats) setStats(data.stats)
    } catch {
      // Polling silencioso
    }
  }, [token, onLogout])

  useEffect(() => {
    fetchState()
    const timer = setInterval(fetchState, 1500)
    return () => clearInterval(timer)
  }, [fetchState])

  // Streaming global HTTPS sin parpadeo: precarga cada frame JPEG desde la nube mientras la pestaña Cámara está abierta
  useEffect(() => {
    if (activeTab !== 'camara' || camMode !== 'cloud') return undefined
    let active = true
    let timerId = null

    const loadNextFrame = () => {
      if (!active) return
      const nextUrl = `/api/iot/cam-frame?t=${Date.now()}`
      const preloader = new Image()
      preloader.onload = () => {
        if (!active) return
        setCamCloudSrc(nextUrl)
        setCamError(false)
        setCamPreviewOpen(true)
        timerId = setTimeout(loadNextFrame, 550)
      }
      preloader.onerror = () => {
        if (!active) return
        setCamError(true)
        timerId = setTimeout(loadNextFrame, 1800)
      }
      preloader.src = nextUrl
    }

    loadNextFrame()
    return () => {
      active = false
      if (timerId) clearTimeout(timerId)
    }
  }, [activeTab, camMode, camReloadKey])

  const fetchUsers = useCallback(async () => {
    if (!isAdmin) return
    try {
      const res = await fetch('/api/users', {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.status === 401) {
        onLogout()
        return
      }
      if (!res.ok) return
      const data = await res.json()
      setUsersList(data.users || [])
    } catch {
      // Silencioso
    }
  }, [isAdmin, token, onLogout])

  useEffect(() => {
    if (isAdmin && activeTab === 'usuarios') {
      fetchUsers()
    }
  }, [isAdmin, activeTab, fetchUsers])

  const handleCreateUser = async (e) => {
    e.preventDefault()
    setBusyKey('create-user')
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          ...newUserForm,
          piso_asignado: newUserForm.rol === 'administrador' ? null : Number(newUserForm.piso_asignado),
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        showToast(data.message || 'No se pudo crear el usuario.')
        return
      }
      setNewUserForm({
        usuario: '',
        nombre_completo: '',
        email: '',
        password: '',
        rol: 'residente',
        piso_asignado: '2',
      })
      fetchUsers()
      showToast(`Usuario "${data.user.usuario}" creado en TiDB Cloud.`)
    } catch {
      showToast('Error al crear el usuario.')
    } finally {
      setBusyKey(null)
    }
  }

  const handleSaveEditUser = async (e) => {
    e.preventDefault()
    if (!editingUser) return
    setBusyKey(`edit-${editingUser.id}`)
    try {
      const res = await fetch(`/api/users/${editingUser.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          usuario: editingUser.usuario,
          nombre_completo: editingUser.nombre_completo,
          email: editingUser.email || '',
          password: editingUser.password || '',
          rol: editingUser.rol,
          piso_asignado: editingUser.rol === 'administrador' ? null : Number(editingUser.piso_asignado),
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        showToast(data.message || 'No se pudo actualizar el usuario.')
        return
      }
      setEditingUser(null)
      fetchUsers()
      showToast(`Usuario "${editingUser.usuario}" actualizado en TiDB Cloud.`)
    } catch {
      showToast('Error actualizando el usuario.')
    } finally {
      setBusyKey(null)
    }
  }

  const handleToggleUserStatus = async (u) => {
    setBusyKey(`status-${u.id}`)
    try {
      const res = await fetch(`/api/users/${u.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ activo: !u.activo }),
      })
      const data = await res.json()
      if (!res.ok) {
        showToast(data.message || 'No se pudo actualizar el estado.')
        return
      }
      fetchUsers()
      showToast(`Usuario "${u.usuario}" ${u.activo ? 'deshabilitado' : 'habilitado'}.`)
    } catch {
      showToast('Error actualizando el usuario.')
    } finally {
      setBusyKey(null)
    }
  }

  const handleDeleteUser = async (u) => {
    if (!window.confirm(`¿Eliminar permanentemente la cuenta "${u.usuario}"?`)) return
    setBusyKey(`del-${u.id}`)
    try {
      const res = await fetch(`/api/users/${u.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await res.json()
      if (!res.ok) {
        showToast(data.message || 'No se pudo eliminar el usuario.')
        return
      }
      fetchUsers()
      showToast(`Usuario "${u.usuario}" eliminado de TiDB Cloud.`)
    } catch {
      showToast('Error eliminando el usuario.')
    } finally {
      setBusyKey(null)
    }
  }

  const openConfigModal = () => {
    setIpForm({
      esp32_1_ip: devices.esp32_1?.ip_local || '',
      esp32_2_ip: devices.esp32_2?.ip_local || '',
      esp32_cam_ip: devices.esp32_cam?.ip_local || '',
    })
    setConfigOpen(true)
  }

  // Control directo LAN desde navegador (funciona incluso desde Vercel en la misma WiFi)
  const fireBrowserLanCommand = (device, action, params = {}) => {
    try {
      const ip = devices[device]?.ip_local
      if (!ip) return
      let url = null

      if (device === 'esp32_1') {
        if (action === 'toggle_led') url = `http://${ip}/toggle?led=${params.led === 'l2' ? 'l2' : 'l1'}`
        else if (action === 'all_leds') url = `http://${ip}/all?state=${params.state ? 1 : 0}`
        else if (action === 'cochera') url = `http://${ip}/cochera?open=${params.open ? 1 : 0}`
        else if (action === 'beep') url = `http://${ip}/beep`
      } else if (device === 'esp32_2') {
        const currentLeds = Array.isArray(devices.esp32_2?.estado?.leds)
          ? devices.esp32_2.estado.leds
          : new Array(12).fill(false)
        if (action === 'toggle_led') {
          const idx = Number(params.idx)
          const targetFloor = Math.floor(idx / 4) + 2
          if (!isAdmin && targetFloor !== assignedFloor) return
          const nextState = currentLeds[idx] ? 0 : 1
          url = `http://${ip}/led?idx=${idx}&state=${nextState}`
        } else if (action === 'floor') {
          if (!isAdmin && Number(params.piso) !== assignedFloor) return
          url = `http://${ip}/floor?piso=${params.piso}&state=${params.state ? 1 : 0}`
        } else if (action === 'all_leds') {
          if (!isAdmin) return
          url = `http://${ip}/all?state=${params.state ? 1 : 0}`
        }
      } else if (device === 'esp32_cam') {
        const camBase = /^https?:\/\//i.test(ip) ? ip.replace(/\/$/, '') : `http://${ip}`
        if (action === 'toggle_flash') url = `${camBase}/flash`
      }

      if (url) {
        fetch(url, { mode: 'no-cors', cache: 'no-store' }).catch(() => {})
      }
    } catch {
      // Ignorar si no está en la misma LAN
    }
  }

  // Actualización optimista inmediata (0 ms en pantalla) mientras llega respuesta de TiDB Cloud
  const applyOptimisticControl = (device, action, params = {}) => {
    setDevices((prev) => {
      const next = { ...prev }
      if (device === 'esp32_1') {
        const cur = { ...(prev.esp32_1?.estado || { l1: false, l2: false, cochera: false, magnet: true, alarma: false, uid: 'Ninguna' }) }
        if (action === 'toggle_led') {
          const k = params.led === 'l2' ? 'l2' : 'l1'
          cur[k] = !cur[k]
        } else if (action === 'all_leds') {
          cur.l1 = Boolean(params.state)
          cur.l2 = Boolean(params.state)
        } else if (action === 'cochera') {
          cur.cochera = Boolean(params.open)
        } else if (action === 'clear_alarm') {
          cur.alarma = false
          cur.magnet = true
        }
        next.esp32_1 = { ...(prev.esp32_1 || {}), estado: cur }
      } else if (device === 'esp32_2') {
        const prevLeds = Array.isArray(prev.esp32_2?.estado?.leds)
          ? [...prev.esp32_2.estado.leds]
          : new Array(12).fill(false)
        if (action === 'toggle_led') {
          const idx = Number(params.idx)
          if (idx >= 0 && idx < 12) prevLeds[idx] = !prevLeds[idx]
        } else if (action === 'floor') {
          const start = (Number(params.piso) - 2) * 4
          if (start >= 0 && start <= 8) {
            for (let i = start; i < start + 4; i++) prevLeds[i] = Boolean(params.state)
          }
        } else if (action === 'all_leds') {
          for (let i = 0; i < 12; i++) prevLeds[i] = Boolean(params.state)
        }
        next.esp32_2 = { ...(prev.esp32_2 || {}), estado: { ...(prev.esp32_2?.estado || {}), leds: prevLeds } }
      } else if (device === 'esp32_cam' && action === 'toggle_flash') {
        const cur = { ...(prev.esp32_cam?.estado || { flash: false, stream_port: 81 }) }
        cur.flash = !cur.flash
        next.esp32_cam = { ...(prev.esp32_cam || {}), estado: cur }
      }
      return next
    })
  }

  const sendControl = async (device, action, params = {}, label = '') => {
    const key = `${device}-${action}-${JSON.stringify(params)}`
    applyOptimisticControl(device, action, params)
    fireBrowserLanCommand(device, action, params)
    setBusyKey(key)
    try {
      const res = await fetch('/api/iot/control', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ device, action, params }),
      })
      if (res.status === 401) {
        onLogout()
        return
      }
      const data = await res.json()
      if (!res.ok) {
        fetchState()
        showToast(data.message || 'No tienes permiso para esta acción.')
        return
      }
      setDevices(data.devices || {})
      setEvents(data.events || [])
      if (label) showToast(`${label} · Sincronizado`)
    } catch {
      fetchState()
      showToast('Error de conexión con el servidor.')
    } finally {
      setBusyKey(null)
    }
  }

  const saveConfig = async (e) => {
    e.preventDefault()
    try {
      const res = await fetch('/api/iot/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(ipForm),
      })
      const data = await res.json()
      if (res.ok) {
        setDevices(data.devices || {})
        setConfigOpen(false)
        showToast('IPs guardadas en TiDB Cloud.')
      }
    } catch {
      showToast('No se pudo guardar la configuración.')
    }
  }

  const esp1 = devices.esp32_1?.estado || {
    l1: false,
    l2: false,
    cochera: false,
    magnet: true,
    alarma: false,
    uid: 'Ninguna',
  }
  const esp2Leds = Array.isArray(devices.esp32_2?.estado?.leds)
    ? devices.esp32_2.estado.leds
    : new Array(12).fill(false)
  const espCam = devices.esp32_cam?.estado || { flash: false, stream_port: 81 }
  const camIp = (devices.esp32_cam?.ip_local || '10.221.37.2').trim()
  const isCamFullUrl = /^https?:\/\//i.test(camIp)
  const camBaseUrl = isCamFullUrl ? camIp.replace(/\/$/, '') : `http://${camIp}`
  const camStreamUrl = isCamFullUrl
    ? `${camBaseUrl}/stream?t=${camReloadKey}`
    : `http://${camIp}:81/stream?t=${camReloadKey}`
  const camStreamDisplay = isCamFullUrl ? `${camBaseUrl}/stream` : `http://${camIp}:81/stream`

  const piso1On = (esp1.l1 ? 1 : 0) + (esp1.l2 ? 1 : 0)
  const allowedEsp2Items = ESP2_PIN_MAP.filter((p) => allowedFloorsAsc.includes(p.piso))
  const totalLightsCount = 2 + allowedEsp2Items.length
  const totalLightsOn = piso1On + allowedEsp2Items.filter((p) => esp2Leds[p.idx]).length
  const totalLightsOff = totalLightsCount - totalLightsOn
  const lightsPercent = totalLightsCount > 0 ? Math.round((totalLightsOn / totalLightsCount) * 100) : 0
  const isAlarm = Boolean(esp1.alarma || !esp1.magnet)
  // El servomotor físico está montado invertido: 0° (false) = Abierta, 110° (true) = Cerrada
  const isGarageOpen = !esp1.cochera

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return events.filter((ev) => {
      if (eventFilter !== 'TODOS' && ev.tipo !== eventFilter) return false
      if (!q) return true
      return (
        (ev.descripcion || '').toLowerCase().includes(q) ||
        (ev.origen || '').toLowerCase().includes(q) ||
        (ev.usuario || '').toLowerCase().includes(q) ||
        (ev.uid_rfid || '').toLowerCase().includes(q)
      )
    })
  }, [events, searchQuery, eventFilter])

  const activeTabLabel = tabsList.find((t) => t.id === activeTab)?.label || tabsList[0].label
  const displayName = user?.nombre_completo || user?.usuario || 'Administrador'

  const openCameraTab = () => {
    setActiveTab('camara')
    setCamError(false)
    setCamPreviewOpen(true)
    setCamReloadKey((k) => k + 1)
  }

  return (
    <div className="dash-shell">
      {/* ==================== BARRA LATERAL OSCURA ==================== */}
      <aside className="dash-sidebar" aria-label="Menú lateral">
        <div className="sidebar-brand">
          <span className="brand-icon-box">
            <Building2 size={19} strokeWidth={2} />
          </span>
          <div className="brand-text">
            <strong>Edificio IoT</strong>
            <span>CENTRO DE CONTROL</span>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Módulos">
          <span className="sidebar-section-label">MÓDULOS</span>
          {tabsList.map((tab) => {
            const Icon = tab.icon
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                className={`sidebar-nav-btn ${isActive ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <Icon size={16} strokeWidth={1.9} />
                <span>{tab.label}</span>
                {isAdmin && tab.id === 'seguridad' && stats.total_alertas > 0 ? (
                  <span className="sidebar-alert-badge">{stats.total_alertas}</span>
                ) : (
                  isActive && <span className="active-gold-dot" />
                )}
              </button>
            )
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-user-row">
            <span className="sidebar-user-avatar">
              <User size={15} />
            </span>
            <div className="sidebar-user-meta">
              <strong>{displayName}</strong>
              <span>{isAdmin ? 'Cuenta de gestión' : `Depto. ${assignedDepto} · Piso ${assignedFloor}`}</span>
            </div>
          </div>

          {isAdmin && (
            <button
              type="button"
              className="sidebar-nav-btn"
              onClick={openConfigModal}
            >
              <Settings size={15} />
              <span>Config. IPs</span>
            </button>
          )}

          <button type="button" className="sidebar-nav-btn" onClick={onLogout}>
            <LogOut size={15} />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </aside>

      {/* ==================== ÁREA PRINCIPAL ==================== */}
      <div className="dash-main">
        <header className="dash-topbar">
          <div className="topbar-crumb">
            <span>Operaciones</span>
            <span>/</span>
            <strong>{activeTabLabel}</strong>
          </div>
          <div className="topbar-cloud">
            <Cloud size={15} />
            <span>TiDB Cloud</span>
          </div>
        </header>

        <main className="dash-content">
          <AnimatePresence mode="wait">
            {/* ==================== 01 / RESUMEN (SOLO ADMINISTRADOR) ==================== */}
            {isAdmin && activeTab === 'resumen' && (
              <motion.div
                key="resumen"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}
              >
                <div className="page-head">
                  <div>
                    <div className="page-kicker">01 / VISTA GENERAL</div>
                    <h1 className="page-title">Estado del edificio</h1>
                    <p className="page-sub">
                      Supervisa la iluminación, los accesos y la actividad reciente.
                    </p>
                  </div>
                  <span className={`status-pill ${esp1.alarma ? 'danger' : !esp1.magnet ? 'gold' : 'safe'}`}>
                    {esp1.alarma ? (
                      <ShieldAlert size={14} />
                    ) : !esp1.magnet ? (
                      <DoorOpen size={14} />
                    ) : (
                      <ShieldCheck size={14} />
                    )}
                    <span>
                      {esp1.alarma
                        ? '¡INTRUSO EN PUERTA PRINCIPAL!'
                        : !esp1.magnet
                          ? 'Puerta principal abierta'
                          : 'Edificio seguro · Puerta cerrada'}
                    </span>
                  </span>
                </div>

                {/* 4 KPI Cards */}
                <div className="kpi-grid-4">
                  <div className="kpi-card">
                    <div className="kpi-card-top">
                      <span className="kpi-label">Luces encendidas</span>
                      <span className="kpi-icon-badge gold">
                        <Lightbulb size={15} />
                      </span>
                    </div>
                    <div className="kpi-value">
                      {totalLightsOn} / {totalLightsCount}
                    </div>
                    <div className="kpi-sub">{lightsPercent} % del total</div>
                  </div>

                  <div className="kpi-card">
                    <div className="kpi-card-top">
                      <span className="kpi-label">Accesos RFID</span>
                      <span className="kpi-icon-badge neutral">
                        <CreditCard size={15} />
                      </span>
                    </div>
                    <div className="kpi-value">{stats.total_rfid}</div>
                    <div className="kpi-sub">Lecturas registradas</div>
                  </div>

                  <div className="kpi-card">
                    <div className="kpi-card-top">
                      <span className="kpi-label">Alertas</span>
                      <span className="kpi-icon-badge rose">
                        <ShieldAlert size={15} />
                      </span>
                    </div>
                    <div className="kpi-value">{stats.total_alertas}</div>
                    <div className="kpi-sub">Registradas en seguridad</div>
                  </div>

                  <div className="kpi-card">
                    <div className="kpi-card-top">
                      <span className="kpi-label">Cochera</span>
                      <span className="kpi-icon-badge sage">
                        {isGarageOpen ? <DoorOpen size={15} /> : <DoorClosed size={15} />}
                      </span>
                    </div>
                    <div className="kpi-value">{isGarageOpen ? 'Abierta' : 'Cerrada'}</div>
                    <div className="kpi-sub">
                      Sensor magnético G27 {esp1.magnet ? 'cerrado' : 'abierto'}
                    </div>
                  </div>
                </div>

                {/* Middle Row: Luces del edificio (Dark) + Control de acceso */}
                <div className="split-2-1">
                  <section className="editorial-card dark">
                    <div className="card-header">
                      <div>
                        <div className="card-kicker">
                          {isAdmin ? 'ILUMINACIÓN · PISOS 1–4' : `ILUMINACIÓN · PISO 1 Y DEPTO. ${assignedDepto}`}
                        </div>
                        <h2 className="card-serif-title">
                          {isAdmin ? 'Luces del edificio' : `Tus luces (Piso ${assignedFloor})`}
                        </h2>
                      </div>
                      <button
                        type="button"
                        className="btn btn-dark-outline"
                        onClick={() => setActiveTab('iluminacion')}
                      >
                        <span>Iluminación</span>
                        <ArrowUpRight size={14} />
                      </button>
                    </div>

                    <div className="lights-hero-body">
                      <div>
                        <div className="lights-big-count">
                          {totalLightsOn} de {totalLightsCount}
                        </div>
                        <div className="lights-big-sub">
                          Encendidas · {totalLightsOff} apagadas
                        </div>
                        <div className="lights-legend">
                          <span>
                            <i className="legend-dot" style={{ background: '#dfc072' }} />
                            Encendida
                          </span>
                          <span>
                            <i className="legend-dot" style={{ background: '#53554d' }} />
                            Apagada
                          </span>
                        </div>
                      </div>

                      <div className="floor-bars-list">
                        {allowedFloorsDesc.map((piso) => {
                          const items = ESP2_PIN_MAP.filter((p) => p.piso === piso)
                          const onCount = items.filter((p) => esp2Leds[p.idx]).length
                          return (
                            <div key={piso} className="floor-bar-row">
                              <span className="floor-bar-name">Piso {piso}</span>
                              <div className="floor-bar-dots">
                                {items.map((item) => (
                                  <button
                                    key={item.idx}
                                    type="button"
                                    className={`matrix-dot-btn ${esp2Leds[item.idx] ? 'on' : ''}`}
                                    title={`Depto. ${item.depto} (Piso ${piso}) — ${item.room}`}
                                    onClick={() =>
                                      sendControl(
                                        'esp32_2',
                                        'toggle_led',
                                        { idx: item.idx },
                                        `Depto. ${item.depto} — ${item.room}`,
                                      )
                                    }
                                  />
                                ))}
                              </div>
                              <span className="floor-bar-count">{onCount} / 4</span>
                            </div>
                          )
                        })}

                        <div className="floor-bar-row">
                          <span className="floor-bar-name">Piso 1</span>
                          <div className="floor-bar-dots">
                            {PISO1_ROOMS.map((item) => (
                              <button
                                key={item.key}
                                type="button"
                                className={`matrix-dot-btn ${esp1[item.key] ? 'on' : ''}`}
                                title={`Piso 1 — ${item.room}`}
                                onClick={() =>
                                  sendControl('esp32_1', 'toggle_led', { led: item.key }, item.room)
                                }
                              />
                            ))}
                          </div>
                          <span className="floor-bar-count">{piso1On} / 2</span>
                        </div>
                      </div>
                    </div>
                  </section>

                  <section className="editorial-card">
                    <div className="card-header">
                      <h2 className="card-serif-title">Control de acceso</h2>
                      <span className={`status-pill ${esp1.alarma ? 'danger' : !esp1.magnet ? 'gold' : 'safe'}`}>
                        {esp1.alarma ? <ShieldAlert size={13} /> : !esp1.magnet ? <DoorOpen size={13} /> : <ShieldCheck size={13} />}
                        <span>
                          {esp1.alarma ? 'Intruso' : esp1.magnet ? 'Puerta cerrada' : 'Puerta abierta'}
                        </span>
                      </span>
                    </div>

                    <div className="access-row">
                      <div className="access-row-info">
                        <strong>Cochera</strong>
                        <span>
                          {isGarageOpen ? 'Abierta (0°)' : 'Cerrada (110°)'} · GPIO 25
                        </span>
                      </div>
                      <div className="access-btn-group">
                        <button
                          type="button"
                          className="btn btn-gold"
                          onClick={() => sendControl('esp32_1', 'cochera', { open: true }, 'Cochera cerrada')}
                        >
                          Cerrar
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => sendControl('esp32_1', 'cochera', { open: false }, 'Cochera abierta')}
                        >
                          Abrir
                        </button>
                      </div>
                    </div>

                    <div className="access-row">
                      <div className="access-row-info">
                        <strong>Puerta principal y alarma</strong>
                        <span>
                          {esp1.alarma
                            ? '¡INTRUSO! Apertura sin RFID · Buzzer activo'
                            : !esp1.magnet
                              ? 'Puerta abierta (acceso autorizado)'
                              : 'Puerta cerrada · Sensor G27 seguro'}
                        </span>
                      </div>
                      <div className="access-btn-group">
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => sendControl('esp32_1', 'beep', {}, 'Buzzer activado')}
                        >
                          Buzzer
                        </button>
                        {isAlarm ? (
                          <button
                            type="button"
                            className="btn btn-gold"
                            onClick={() => sendControl('esp32_1', 'clear_alarm', {}, 'Alarma silenciada')}
                          >
                            Silenciar
                          </button>
                        ) : isAdmin ? (
                          <button
                            type="button"
                            className="btn btn-rose"
                            onClick={() =>
                              sendControl('esp32_1', 'simulate_unauthorized', {}, 'Alerta registrada')
                            }
                          >
                            Probar alerta
                          </button>
                        ) : null}
                      </div>
                    </div>

                    <div className="access-row">
                      <div className="access-row-info">
                        <span>Último UID RFID</span>
                      </div>
                      <span className="uid-mono">{esp1.uid || 'Ninguna'}</span>
                    </div>
                  </section>
                </div>

                {/* Bottom Row: Registro de eventos + Cámara de acceso */}
                <div className="split-2-1">
                  <section className="editorial-card">
                    <div className="card-header" style={{ flexWrap: 'wrap' }}>
                      <h2 className="card-serif-title">Registro de eventos</h2>
                      <div className="search-input-box">
                        <Search size={14} color="#9a968c" />
                        <input
                          type="text"
                          placeholder="Buscar evento o UID..."
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="filter-tabs-row">
                      {[
                        { id: 'TODOS', label: 'Todos' },
                        { id: 'ACCESO_NO_AUTORIZADO', label: 'Intrusos' },
                        { id: 'PUERTA_PRINCIPAL', label: 'Puerta principal' },
                        { id: 'ACCESO_RFID', label: 'RFID' },
                        { id: 'COCHERA', label: 'Cochera' },
                        { id: 'ILUMINACION', label: 'Luces' },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          className={`filter-tab-btn ${eventFilter === f.id ? 'active' : ''}`}
                          onClick={() => setEventFilter(f.id)}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    <div className="events-table-wrap">
                      <table className="events-table">
                        <thead>
                          <tr>
                            <th>Evento</th>
                            <th>Origen</th>
                            <th>Hora</th>
                            <th>Estado</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredEvents.slice(0, 7).map((ev) => (
                            <tr key={ev.id}>
                              <td>
                                <div>{ev.descripcion}</div>
                                {ev.uid_rfid && (
                                  <span style={{ fontSize: '0.7rem', color: '#8f8b81' }}>
                                    UID: {ev.uid_rfid}
                                  </span>
                                )}
                              </td>
                              <td style={{ color: '#6f6c65', whiteSpace: 'nowrap' }}>{ev.origen}</td>
                              <td style={{ color: '#8f8b81', whiteSpace: 'nowrap' }}>
                                {formatHoraPeru(ev.creado_en)}
                              </td>
                              <td>
                                <span className={`ev-badge ${ev.severidad || 'info'}`}>
                                  {getSeverityLabel(ev.tipo, ev.severidad)}
                                </span>
                              </td>
                            </tr>
                          ))}
                          {filteredEvents.length === 0 && (
                            <tr>
                              <td colSpan={4} style={{ textAlign: 'center', color: '#9a968c', padding: '1.5rem' }}>
                                No hay eventos para este filtro.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className="editorial-card">
                    <div className="card-header">
                      <h2 className="card-serif-title">Cámara de acceso</h2>
                      <span className="kpi-icon-badge neutral">
                        <Camera size={15} />
                      </span>
                    </div>

                    <div className="cam-mini-screen" onClick={openCameraTab} role="button" tabIndex={0}>
                      <Camera size={24} color="#dfc072" />
                      <strong>Entrada principal</strong>
                      <span>Abre el visor para ver la transmisión</span>
                    </div>

                    <div className="cam-mini-caption">ESP32-CAM · {camIp}</div>

                    <div className="access-btn-group">
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ flex: 1 }}
                        onClick={() =>
                          sendControl(
                            'esp32_cam',
                            'toggle_flash',
                            {},
                            `Flash ${espCam.flash ? 'apagado' : 'encendido'}`,
                          )
                        }
                      >
                        <Flashlight size={14} />
                        <span>Flash: {espCam.flash ? 'ON' : 'OFF'}</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-gold"
                        style={{ flex: 1 }}
                        onClick={openCameraTab}
                      >
                        <ArrowUpRight size={14} />
                        <span>Ver cámara</span>
                      </button>
                    </div>
                  </section>
                </div>
              </motion.div>
            )}

            {/* ==================== 02 / ILUMINACIÓN ==================== */}
            {activeTab === 'iluminacion' && (
              <motion.div
                key="iluminacion"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}
              >
                <div className="page-head">
                  <div>
                    <div className="page-kicker">02 / CONTROL POR AMBIENTE</div>
                    <h1 className="page-title">Iluminación</h1>
                    <p className="page-sub">Controla las luces por ambiente o por piso.</p>
                  </div>
                </div>

                {/* Dark Global Status Banner */}
                <div className="lights-banner">
                  <div className="lights-banner-top">
                    <div>
                      <div className="card-kicker" style={{ color: '#dfc072' }}>
                        ESTADO DE ILUMINACIÓN
                      </div>
                      <h2 className="card-serif-title" style={{ fontSize: '1.65rem', marginTop: '4px' }}>
                        {totalLightsOn} de {totalLightsCount} luces encendidas
                      </h2>
                      <p style={{ fontSize: '0.78rem', color: '#9e9b92', marginTop: '4px' }}>
                        {isAdmin
                          ? `${totalLightsOff} apagadas en los cuatro pisos.`
                          : `${totalLightsOff} apagadas en tu Departamento ${assignedDepto} (Piso ${assignedFloor}).`}
                      </p>
                    </div>

                    <div className="access-btn-group">
                      {isAdmin ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-gold"
                            onClick={() => {
                              sendControl('esp32_1', 'all_leds', { state: true }, 'Todas las luces encendidas')
                              sendControl('esp32_2', 'all_leds', { state: true })
                            }}
                          >
                            <Lightbulb size={14} />
                            <span>Encender todo</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-dark-outline"
                            onClick={() => {
                              sendControl('esp32_1', 'all_leds', { state: false }, 'Todas las luces apagadas')
                              sendControl('esp32_2', 'all_leds', { state: false })
                            }}
                          >
                            <Power size={14} />
                            <span>Apagar todo</span>
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="btn btn-gold"
                            onClick={() =>
                              sendControl(
                                'esp32_2',
                                'floor',
                                { piso: assignedFloor, state: true },
                                `Departamento ${assignedDepto} encendido`,
                              )
                            }
                          >
                            <Lightbulb size={14} />
                            <span>Encender mi depto.</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-dark-outline"
                            onClick={() =>
                              sendControl(
                                'esp32_2',
                                'floor',
                                { piso: assignedFloor, state: false },
                                `Departamento ${assignedDepto} apagado`,
                              )
                            }
                          >
                            <Power size={14} />
                            <span>Apagar mi depto.</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="lights-progress-track">
                    <div className="lights-progress-fill" style={{ width: `${lightsPercent}%` }} />
                  </div>
                </div>

                <div className="section-bar">
                  <h2>{isAdmin ? 'Control por piso' : `Áreas comunes y tu Departamento ${assignedDepto}`}</h2>
                  <span>
                    {isAdmin
                      ? '4 pisos · 14 luces'
                      : `Piso 1 + Depto. ${assignedDepto} · 6 luces`}
                  </span>
                </div>

                <div className="split-1-1">
                  {/* PISO 01: Áreas comunes (accesible para Admin y Residentes) */}
                  <section className="editorial-card">
                    <div className="card-header">
                      <div>
                        <div className="card-kicker">PISO 01</div>
                        <h3 className="card-serif-title">Áreas comunes</h3>
                        <span style={{ fontSize: '0.74rem', color: '#8f8b81' }}>
                          {piso1On} de 2 luces encendidas
                        </span>
                      </div>
                      <div className="access-btn-group">
                        <button
                          type="button"
                          className={`btn ${piso1On === 2 ? 'btn-gold' : 'btn-outline'}`}
                          onClick={() => sendControl('esp32_1', 'all_leds', { state: true }, 'Piso 1 encendido')}
                        >
                          Encender
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => sendControl('esp32_1', 'all_leds', { state: false }, 'Piso 1 apagado')}
                        >
                          Apagar
                        </button>
                      </div>
                    </div>

                    <div className="rooms-stack">
                      {PISO1_ROOMS.map((item) => {
                        const isOn = Boolean(esp1[item.key])
                        return (
                          <button
                            key={item.key}
                            type="button"
                            className={`room-tile ${isOn ? 'on' : ''}`}
                            onClick={() =>
                              sendControl('esp32_1', 'toggle_led', { led: item.key }, item.room)
                            }
                          >
                            <span className="room-tile-left">
                              <span className="room-bulb-box">
                                <Lightbulb size={16} />
                              </span>
                              <span className="room-tile-text">
                                <strong>{item.room}</strong>
                                <span>{isOn ? 'Encendida' : 'Apagada'}</span>
                              </span>
                            </span>
                            <span className="figma-switch" aria-hidden="true">
                              <span className="figma-switch-knob" />
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </section>

                  {/* Departamentos permitidos según rol */}
                  {allowedFloorsAsc.map((piso) => {
                    const deptoNum = piso - 1
                    const items = ESP2_PIN_MAP.filter((p) => p.piso === piso)
                    const onCount = items.filter((p) => esp2Leds[p.idx]).length
                    return (
                      <section key={piso} className="editorial-card">
                        <div className="card-header">
                          <div>
                            <div className="card-kicker">PISO 0{piso}</div>
                            <h3 className="card-serif-title">Departamento {deptoNum}</h3>
                            <span style={{ fontSize: '0.74rem', color: '#8f8b81' }}>
                              {onCount} de 4 luces encendidas
                            </span>
                          </div>
                          <div className="access-btn-group">
                            <button
                              type="button"
                              className={`btn ${onCount === 4 ? 'btn-gold' : 'btn-outline'}`}
                              onClick={() =>
                                sendControl(
                                  'esp32_2',
                                  'floor',
                                  { piso, state: true },
                                  `Departamento ${deptoNum} encendido`,
                                )
                              }
                            >
                              Encender
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline"
                              onClick={() =>
                                sendControl(
                                  'esp32_2',
                                  'floor',
                                  { piso, state: false },
                                  `Departamento ${deptoNum} apagado`,
                                )
                              }
                            >
                              Apagar
                            </button>
                          </div>
                        </div>

                        <div className="rooms-grid-2">
                          {items.map((item) => {
                            const isOn = Boolean(esp2Leds[item.idx])
                            return (
                              <button
                                key={item.idx}
                                type="button"
                                className={`room-tile ${isOn ? 'on' : ''}`}
                                onClick={() =>
                                  sendControl(
                                    'esp32_2',
                                    'toggle_led',
                                    { idx: item.idx },
                                    `Depto. ${deptoNum} — ${item.room}`,
                                  )
                                }
                              >
                                <span className="room-tile-left">
                                  <span className="room-bulb-box">
                                    <Lightbulb size={16} />
                                  </span>
                                  <span className="room-tile-text">
                                    <strong>{item.room}</strong>
                                    <span>{isOn ? 'Encendida' : 'Apagada'}</span>
                                  </span>
                                </span>
                                <span className="figma-switch" aria-hidden="true">
                                  <span className="figma-switch-knob" />
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      </section>
                    )
                  })}
                </div>
              </motion.div>
            )}

            {/* ==================== 03 / SEGURIDAD ==================== */}
            {activeTab === 'seguridad' && (
              <motion.div
                key="seguridad"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}
              >
                <div className="page-head">
                  <div>
                    <div className="page-kicker">
                      {isAdmin ? '03 / GESTIÓN DE ACCESOS' : '02 / ACCESOS DEL EDIFICIO'}
                    </div>
                    <h1 className="page-title">{isAdmin ? 'Seguridad' : 'Cochera y Puerta Principal'}</h1>
                    <p className="page-sub">
                      {isAdmin
                        ? 'Gestiona la cochera, el sensor magnético y las pruebas de acceso RFID.'
                        : 'Controla la apertura de la cochera y verifica el estado de la puerta principal.'}
                    </p>
                  </div>
                </div>

                {isAdmin && (
                  <div className="kpi-grid-3">
                    <div className="kpi-card">
                      <div className="kpi-card-top">
                        <span className="kpi-label">Estado del edificio</span>
                        <span className={`kpi-icon-badge ${isAlarm ? 'rose' : 'sage'}`}>
                          {isAlarm ? <ShieldAlert size={15} /> : <ShieldCheck size={15} />}
                        </span>
                      </div>
                      <div className="kpi-value">{isAlarm ? 'Alerta' : 'Seguro'}</div>
                      <div className="kpi-sub">
                        Sensor magnético G27 {esp1.magnet ? 'cerrado' : 'abierto'}
                      </div>
                    </div>

                    <div className="kpi-card">
                      <div className="kpi-card-top">
                        <span className="kpi-label">Accesos RFID</span>
                        <span className="kpi-icon-badge gold">
                          <CreditCard size={15} />
                        </span>
                      </div>
                      <div className="kpi-value">{stats.total_rfid}</div>
                      <div className="kpi-sub">Lecturas registradas</div>
                    </div>

                    <div className="kpi-card">
                      <div className="kpi-card-top">
                        <span className="kpi-label">Alertas</span>
                        <span className="kpi-icon-badge rose">
                          <ShieldAlert size={15} />
                        </span>
                      </div>
                      <div className="kpi-value">{stats.total_alertas}</div>
                      <div className="kpi-sub">Registradas en seguridad</div>
                    </div>
                  </div>
                )}

                <div className={isAdmin ? 'split-1-1' : ''}>
                  {/* Cochera y sensor magnético */}
                  <section className="editorial-card">
                    <div className="card-header">
                      <h2 className="card-serif-title">Cochera y sensor magnético</h2>
                      <span className={`status-pill ${esp1.magnet ? 'safe' : 'danger'}`}>
                        {esp1.magnet ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
                        <span>G27 {esp1.magnet ? 'cerrado' : 'abierto'}</span>
                      </span>
                    </div>

                    <div className="garage-visual-box">
                      <div className="garage-shutter-frame" aria-hidden="true">
                        <div className={`shutter-slats ${isGarageOpen ? 'open' : ''}`}>
                          <span className="shutter-slat" />
                          <span className="shutter-slat" />
                          <span className="shutter-slat" />
                          <span className="shutter-slat" />
                          <span className="shutter-slat gold-lip" />
                        </div>
                      </div>
                      <div>
                        <div className="card-kicker" style={{ color: '#9e9b92' }}>
                          POSICIÓN DE LA COCHERA
                        </div>
                        <div className="card-serif-title" style={{ fontSize: '1.65rem', color: '#ffffff', marginTop: '2px' }}>
                          {isGarageOpen ? 'Abierta (0°)' : 'Cerrada (110°)'}
                        </div>
                        <span style={{ fontSize: '0.74rem', color: '#8f8c83' }}>
                          Motor GPIO 25 · Sensor G27
                        </span>
                      </div>
                    </div>

                    <div className="access-btn-group" style={{ marginBottom: '1.1rem' }}>
                      <button
                        type="button"
                        className="btn btn-gold"
                        onClick={() => sendControl('esp32_1', 'cochera', { open: true }, 'Cochera cerrada')}
                      >
                        <DoorClosed size={15} />
                        <span>Cerrar cochera</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => sendControl('esp32_1', 'cochera', { open: false }, 'Cochera abierta')}
                      >
                        <DoorOpen size={15} />
                        <span>Abrir cochera</span>
                      </button>
                    </div>

                    <div className="access-row" style={{ borderTop: '1px solid #f0ece4', paddingTop: '1rem' }}>
                      <div className="access-row-info">
                        <strong>Alarma</strong>
                        <span>Buzzer · GPIO 26</span>
                      </div>
                      <div className="access-btn-group">
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => sendControl('esp32_1', 'beep', {}, 'Buzzer probado')}
                        >
                          <Volume2 size={14} />
                          <span>Probar buzzer</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => sendControl('esp32_1', 'clear_alarm', {}, 'Alarma silenciada')}
                        >
                          Silenciar alarma
                        </button>
                      </div>
                    </div>
                  </section>

                  {/* RFID y pruebas de alerta (Solo Administrador) */}
                  {isAdmin && (
                    <section className="editorial-card">
                      <div className="card-header">
                        <h2 className="card-serif-title">RFID y pruebas de alerta</h2>
                        <span className="kpi-icon-badge gold">
                          <CreditCard size={15} />
                        </span>
                      </div>

                      <div className="rfid-display-box">
                        <div className="card-kicker" style={{ color: '#8f8b81' }}>
                          ÚLTIMO UID REGISTRADO
                        </div>
                        <div className="rfid-uid-large">{esp1.uid || 'Ninguna'}</div>
                        <span style={{ fontSize: '0.75rem', color: '#8f8b81' }}>
                          Lector RFID · MFRC522
                        </span>
                      </div>

                      <div style={{ marginBottom: '0.85rem' }}>
                        <strong style={{ fontSize: '0.85rem', display: 'block' }}>Pruebas de acceso</strong>
                        <span style={{ fontSize: '0.76rem', color: '#8f8b81' }}>
                          Los eventos de prueba se registran en TiDB Cloud.
                        </span>
                      </div>

                      <div className="access-btn-group">
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() =>
                            sendControl('esp32_1', 'simulate_rfid', { uid: 'E7:3B:91:4A' }, 'RFID simulado')
                          }
                        >
                          <CreditCard size={14} />
                          <span>Simular RFID OK</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-rose"
                          onClick={() =>
                            sendControl('esp32_1', 'simulate_unauthorized', {}, 'Alerta de intruso registrada')
                          }
                        >
                          <ShieldAlert size={14} />
                          <span>Simular intruso</span>
                        </button>
                      </div>
                    </section>
                  )}
                </div>
              </motion.div>
            )}

            {/* ==================== 04 / CÁMARA ==================== */}
            {activeTab === 'camara' && (
              <motion.div
                key="camara"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}
              >
                <div className="page-head">
                  <div>
                    <div className="page-kicker">04 / MONITOREO</div>
                    <h1 className="page-title">Cámara de acceso</h1>
                    <p className="page-sub">
                      Consulta la transmisión de la entrada principal y controla el flash.
                    </p>
                  </div>
                </div>

                <section className="editorial-card">
                  <div className="card-header" style={{ flexWrap: 'wrap' }}>
                    <div>
                      <div className="card-kicker">ESP32-CAM · ENTRADA PRINCIPAL</div>
                      <h2 className="card-serif-title">Transmisión de acceso</h2>
                    </div>

                    <div className="access-btn-group">
                      <button
                        type="button"
                        className={`btn ${camMode === 'cloud' ? 'btn-gold' : 'btn-outline'}`}
                        onClick={() => {
                          setCamMode('cloud')
                          setCamError(false)
                          setCamPreviewOpen(true)
                          setCamReloadKey((k) => k + 1)
                        }}
                      >
                        <Cloud size={14} />
                        <span>Nube (Global)</span>
                      </button>
                      <button
                        type="button"
                        className={`btn ${camMode === 'local' ? 'btn-gold' : 'btn-outline'}`}
                        onClick={() => {
                          setCamMode('local')
                          setCamError(false)
                          setCamPreviewOpen(true)
                          setCamReloadKey((k) => k + 1)
                        }}
                      >
                        <span>Local (Wi-Fi)</span>
                      </button>
                      <button
                        type="button"
                        className={`btn ${espCam.flash ? 'btn-gold' : 'btn-outline'}`}
                        onClick={() =>
                          sendControl(
                            'esp32_cam',
                            'toggle_flash',
                            {},
                            `Flash ${espCam.flash ? 'apagado' : 'encendido'}`,
                          )
                        }
                      >
                        <Flashlight size={14} />
                        <span>Flash: {espCam.flash ? 'ON' : 'OFF'}</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => {
                          setCamError(false)
                          setCamPreviewOpen(true)
                          setCamReloadKey((k) => k + 1)
                        }}
                      >
                        <RefreshCw size={14} />
                        <span>Recargar</span>
                      </button>
                      {camMode === 'local' && (
                        <a
                          href={camBaseUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-outline"
                        >
                          <ArrowUpRight size={14} />
                          <span>Abrir cámara</span>
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="cam-viewport-dark">
                    <span className="cam-corner-tag tl">
                      {camMode === 'cloud' ? 'EN VIVO · NUBE HTTPS' : 'MJPEG · LOCAL'}
                    </span>
                    <span className="cam-corner-tag tr">ESP32-CAM</span>

                    {camMode === 'cloud' ? (
                      camCloudSrc && !camError ? (
                        <img src={camCloudSrc} alt="Transmisión en vivo ESP32-CAM (Nube)" />
                      ) : (
                        <div className="cam-empty-state">
                          <span className="kpi-icon-badge" style={{ background: 'rgba(223,192,114,0.14)', color: '#dfc072', width: 42, height: 42 }}>
                            <CameraOff size={20} />
                          </span>
                          <h3>Esperando señal de la ESP32-CAM</h3>
                          <p>
                            Asegúrate de que la ESP32-CAM tenga el firmware actualizado y Wi-Fi con internet. Se conectará automáticamente.
                          </p>
                          <button
                            type="button"
                            className="btn btn-gold"
                            onClick={() => {
                              setCamError(false)
                              setCamReloadKey((k) => k + 1)
                            }}
                          >
                            Reintentar ahora
                          </button>
                        </div>
                      )
                    ) : camPreviewOpen && !camError ? (
                      <img
                        src={camStreamUrl}
                        alt="Transmisión en vivo ESP32-CAM"
                        onError={() => setCamError(true)}
                      />
                    ) : (
                      <div className="cam-empty-state">
                        <span className="kpi-icon-badge" style={{ background: 'rgba(223,192,114,0.14)', color: '#dfc072', width: 42, height: 42 }}>
                          <CameraOff size={20} />
                        </span>
                        <h3>Sin imagen en modo local</h3>
                        <p>El modo Local requiere estar en el mismo Wi-Fi. Prueba el modo Nube (Global) para ver desde cualquier internet.</p>
                        <button
                          type="button"
                          className="btn btn-gold"
                          onClick={() => {
                            setCamMode('cloud')
                            setCamError(false)
                            setCamReloadKey((k) => k + 1)
                          }}
                        >
                          Cambiar a Nube (Global)
                        </button>
                      </div>
                    )}

                    <span className="cam-corner-tag bl">Entrada principal</span>
                    <span className="cam-corner-tag br">Flash LED · GPIO 4</span>
                  </div>

                  <div className="cam-footer-bar">
                    <span>
                      {camMode === 'cloud'
                        ? 'Transmisión global segura (HTTPS · accesible desde cualquier internet y dispositivo)'
                        : `Fuente local MJPEG: ${camStreamDisplay}`}
                    </span>
                    <span className={`status-pill ${espCam.flash ? 'gold' : 'safe'}`}>
                      <Flashlight size={13} />
                      <span>{espCam.flash ? 'Flash encendido' : 'Flash apagado'}</span>
                    </span>
                  </div>
                </section>
              </motion.div>
            )}

            {/* ==================== 05 / USUARIOS (SOLO ADMINISTRADOR) ==================== */}
            {isAdmin && activeTab === 'usuarios' && (
              <motion.div
                key="usuarios"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}
              >
                <div className="page-head">
                  <div>
                    <div className="page-kicker">05 / ADMINISTRACIÓN</div>
                    <h1 className="page-title">Usuarios y residentes</h1>
                    <p className="page-sub">
                      Crea cuentas nuevas, asigna departamentos, deshabilita o elimina accesos cuando cambie un residente.
                    </p>
                  </div>
                </div>

                <div className="split-2-1">
                  {/* Tabla de usuarios registrados en TiDB Cloud */}
                  <section className="editorial-card">
                    <div className="card-header">
                      <div>
                        <div className="card-kicker">CUENTAS EN TIDB CLOUD</div>
                        <h2 className="card-serif-title">Lista de accesos ({usersList.length})</h2>
                      </div>
                    </div>

                    <div className="events-table-wrap">
                      <table className="events-table">
                        <thead>
                          <tr>
                            <th>Usuario</th>
                            <th>Rol / Piso</th>
                            <th>Estado</th>
                            <th style={{ textAlign: 'right' }}>Acciones</th>
                          </tr>
                        </thead>
                        <tbody>
                          {usersList.map((u) => {
                            const isSelf = u.id === user?.id
                            return (
                              <tr key={u.id}>
                                <td>
                                  <strong style={{ display: 'block' }}>{u.nombre_completo}</strong>
                                  <span style={{ fontSize: '0.73rem', color: '#8f8b81' }}>
                                    @{u.usuario}
                                    {u.email ? ` · ${u.email}` : ' · Sin correo'}
                                  </span>
                                </td>
                                <td style={{ color: '#5b5851', whiteSpace: 'nowrap' }}>
                                  {u.rol === 'administrador'
                                    ? 'Administrador (Todo)'
                                    : `Depto. ${Number(u.piso_asignado) - 1} · Piso ${u.piso_asignado}`}
                                </td>
                                <td>
                                  <span className={`ev-badge ${u.activo ? 'success' : 'danger'}`}>
                                    {u.activo ? 'Activo' : 'Deshabilitado'}
                                  </span>
                                </td>
                                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                  <div className="access-btn-group">
                                    <button
                                      type="button"
                                      className="btn btn-outline"
                                      title="Editar usuario y correo autorizado"
                                      onClick={() =>
                                        setEditingUser({
                                          id: u.id,
                                          usuario: u.usuario,
                                          nombre_completo: u.nombre_completo,
                                          email: u.email || '',
                                          rol: u.rol,
                                          piso_asignado: u.piso_asignado ? String(u.piso_asignado) : '2',
                                          password: '',
                                        })
                                      }
                                    >
                                      <Pencil size={13} />
                                      <span>Editar</span>
                                    </button>
                                    {!isSelf && (
                                      <>
                                        <button
                                          type="button"
                                          className={`btn ${u.activo ? 'btn-outline' : 'btn-gold'}`}
                                          onClick={() => handleToggleUserStatus(u)}
                                          disabled={busyKey === `status-${u.id}`}
                                        >
                                          {u.activo ? <UserX size={13} /> : <UserCheck size={13} />}
                                          <span>{u.activo ? 'Deshabilitar' : 'Habilitar'}</span>
                                        </button>
                                        <button
                                          type="button"
                                          className="btn btn-rose"
                                          onClick={() => handleDeleteUser(u)}
                                          disabled={busyKey === `del-${u.id}`}
                                          title="Eliminar usuario"
                                        >
                                          <Trash2 size={13} />
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  {/* Formulario para crear nuevo residente o administrador */}
                  <section className="editorial-card">
                    <div className="card-header">
                      <div>
                        <div className="card-kicker">NUEVO ACCESO</div>
                        <h2 className="card-serif-title">Crear usuario</h2>
                      </div>
                      <span className="kpi-icon-badge gold">
                        <UserPlus size={15} />
                      </span>
                    </div>

                    <form onSubmit={handleCreateUser}>
                      <div className="modal-field">
                        <label htmlFor="nu-name">Nombre completo</label>
                        <input
                          id="nu-name"
                          required
                          placeholder="Ej. Carlos Mendoza"
                          value={newUserForm.nombre_completo}
                          onChange={(e) =>
                            setNewUserForm({ ...newUserForm, nombre_completo: e.target.value })
                          }
                        />
                      </div>

                      <div className="modal-field">
                        <label htmlFor="nu-email">Correo autorizado (Google y recuperación)</label>
                        <input
                          id="nu-email"
                          type="email"
                          placeholder="residente@gmail.com"
                          value={newUserForm.email}
                          onChange={(e) =>
                            setNewUserForm({ ...newUserForm, email: e.target.value })
                          }
                        />
                      </div>

                      <div className="user-form-grid">
                        <div className="modal-field">
                          <label htmlFor="nu-user">Usuario</label>
                          <input
                            id="nu-user"
                            required
                            placeholder="ej. depto1_nuevo"
                            value={newUserForm.usuario}
                            onChange={(e) =>
                              setNewUserForm({ ...newUserForm, usuario: e.target.value })
                            }
                          />
                        </div>

                        <div className="modal-field">
                          <label htmlFor="nu-pass">Contraseña</label>
                          <input
                            id="nu-pass"
                            type="text"
                            required
                            placeholder="Mín. 4 caracteres"
                            value={newUserForm.password}
                            onChange={(e) =>
                              setNewUserForm({ ...newUserForm, password: e.target.value })
                            }
                          />
                        </div>
                      </div>

                      <div className="user-form-grid">
                        <div className="modal-field">
                          <label htmlFor="nu-rol">Rol</label>
                          <select
                            id="nu-rol"
                            value={newUserForm.rol}
                            onChange={(e) => setNewUserForm({ ...newUserForm, rol: e.target.value })}
                          >
                            <option value="residente">Residente</option>
                            <option value="administrador">Administrador</option>
                          </select>
                        </div>

                        {newUserForm.rol === 'residente' && (
                          <div className="modal-field">
                            <label htmlFor="nu-floor">Departamento</label>
                            <select
                              id="nu-floor"
                              value={newUserForm.piso_asignado}
                              onChange={(e) =>
                                setNewUserForm({ ...newUserForm, piso_asignado: e.target.value })
                              }
                            >
                              <option value="2">Departamento 1 (Piso 2)</option>
                              <option value="3">Departamento 2 (Piso 3)</option>
                              <option value="4">Departamento 3 (Piso 4)</option>
                            </select>
                          </div>
                        )}
                      </div>

                      <button
                        type="submit"
                        className="btn btn-gold"
                        style={{ width: '100%', marginTop: '0.5rem', padding: '0.68rem' }}
                        disabled={busyKey === 'create-user'}
                      >
                        <UserPlus size={15} />
                        <span>Crear cuenta en TiDB</span>
                      </button>
                    </form>
                  </section>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </main>
      </div>

      {/* ==================== MODAL EDITAR USUARIO ==================== */}
      <AnimatePresence>
        {editingUser && (
          <motion.div
            className="modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setEditingUser(null)}
          >
            <motion.form
              className="modal-box"
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSaveEditUser}
            >
              <div className="card-header">
                <h2 className="card-serif-title">Editar usuario</h2>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ padding: '0.35rem' }}
                  onClick={() => setEditingUser(null)}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="modal-field">
                <label htmlFor="eu-name">Nombre completo</label>
                <input
                  id="eu-name"
                  required
                  value={editingUser.nombre_completo}
                  onChange={(e) => setEditingUser({ ...editingUser, nombre_completo: e.target.value })}
                />
              </div>

              <div className="modal-field">
                <label htmlFor="eu-email">Correo autorizado (Google y recuperación)</label>
                <input
                  id="eu-email"
                  type="email"
                  placeholder="correo@gmail.com"
                  value={editingUser.email}
                  onChange={(e) => setEditingUser({ ...editingUser, email: e.target.value })}
                />
              </div>

              <div className="user-form-grid">
                <div className="modal-field">
                  <label htmlFor="eu-user">Usuario</label>
                  <input
                    id="eu-user"
                    required
                    value={editingUser.usuario}
                    onChange={(e) => setEditingUser({ ...editingUser, usuario: e.target.value })}
                  />
                </div>
                <div className="modal-field">
                  <label htmlFor="eu-pass">Nueva contraseña (opcional)</label>
                  <input
                    id="eu-pass"
                    type="text"
                    placeholder="Dejar vacío para no cambiar"
                    value={editingUser.password}
                    onChange={(e) => setEditingUser({ ...editingUser, password: e.target.value })}
                  />
                </div>
              </div>

              {editingUser.id !== user?.id && (
                <div className="user-form-grid">
                  <div className="modal-field">
                    <label htmlFor="eu-rol">Rol</label>
                    <select
                      id="eu-rol"
                      value={editingUser.rol}
                      onChange={(e) => setEditingUser({ ...editingUser, rol: e.target.value })}
                    >
                      <option value="residente">Residente</option>
                      <option value="administrador">Administrador</option>
                    </select>
                  </div>
                  {editingUser.rol === 'residente' && (
                    <div className="modal-field">
                      <label htmlFor="eu-floor">Departamento</label>
                      <select
                        id="eu-floor"
                        value={editingUser.piso_asignado}
                        onChange={(e) => setEditingUser({ ...editingUser, piso_asignado: e.target.value })}
                      >
                        <option value="2">Departamento 1 (Piso 2)</option>
                        <option value="3">Departamento 2 (Piso 3)</option>
                        <option value="4">Departamento 3 (Piso 4)</option>
                      </select>
                    </div>
                  )}
                </div>
              )}

              <div className="access-btn-group" style={{ width: '100%', marginTop: '0.75rem' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ flex: 1 }}
                  onClick={() => setEditingUser(null)}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn btn-gold"
                  style={{ flex: 1 }}
                  disabled={busyKey === `edit-${editingUser.id}`}
                >
                  Guardar cambios
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ==================== MODAL CONFIG. IPs ==================== */}
      <AnimatePresence>
        {configOpen && (
          <motion.div
            className="modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setConfigOpen(false)}
          >
            <motion.form
              className="modal-box"
              autoComplete="off"
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={saveConfig}
            >
              <div className="card-header">
                <h2 className="card-serif-title">Configurar IPs</h2>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ padding: '0.35rem' }}
                  onClick={() => setConfigOpen(false)}
                >
                  <X size={16} />
                </button>
              </div>
              <div className="modal-field">
                <label htmlFor="ip1">ESP32 #1 (Piso 1, Cochera, RFID, Alarma)</label>
                <input
                  id="ip1"
                  name="esp_node_1_addr"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Ej. 10.221.37.10"
                  value={ipForm.esp32_1_ip}
                  onChange={(e) => setIpForm({ ...ipForm, esp32_1_ip: e.target.value })}
                />
              </div>
              <div className="modal-field">
                <label htmlFor="ip2">ESP32 #2 (Iluminación Pisos 2, 3 y 4)</label>
                <input
                  id="ip2"
                  name="esp_node_2_addr"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Ej. 10.221.37.20"
                  value={ipForm.esp32_2_ip}
                  onChange={(e) => setIpForm({ ...ipForm, esp32_2_ip: e.target.value })}
                />
              </div>
              <div className="modal-field">
                <label htmlFor="ipcam">ESP32-CAM (IP local o URL de túnel HTTPS)</label>
                <input
                  id="ipcam"
                  name="esp_cam_addr"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Ej. 10.221.37.2 o https://tu-tunel.trycloudflare.com"
                  value={ipForm.esp32_cam_ip}
                  onChange={(e) => setIpForm({ ...ipForm, esp32_cam_ip: e.target.value })}
                />
              </div>
              <div className="access-btn-group" style={{ width: '100%', marginTop: '0.75rem' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ flex: 1 }}
                  onClick={() => setConfigOpen(false)}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn btn-gold"
                  style={{ flex: 1 }}
                  disabled={Boolean(busyKey)}
                >
                  Guardar en TiDB
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ==================== NAVEGACIÓN INFERIOR MÓVIL ==================== */}
      <nav className="mobile-bottom-nav" aria-label="Navegación móvil">
        {tabsList.map((tab) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id
          return (
            <button
              key={`mob-${tab.id}`}
              type="button"
              className={`mobile-nav-btn ${isActive ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <span className="mobile-nav-icon-wrap">
                <Icon size={19} strokeWidth={isActive ? 2.2 : 1.8} />
                {isAdmin && tab.id === 'seguridad' && stats.total_alertas > 0 && (
                  <span className="mobile-nav-badge">{stats.total_alertas}</span>
                )}
              </span>
              <span className="mobile-nav-label">{tab.label}</span>
            </button>
          )
        })}
      </nav>

      <AnimatePresence>
        {toast && (
          <motion.div
            className="dash-toast"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
          >
            <CheckCircle2 size={15} color="#dfc072" />
            <span>{toast}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
