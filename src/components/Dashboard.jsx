import { useState, useEffect, useCallback, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  LayoutDashboard,
  LogOut,
  Settings,
  ArrowUpRight,
  Search,
  Lightbulb,
  ShieldAlert,
  ShieldCheck,
  Camera,
  DoorOpen,
  DoorClosed,
  Volume2,
  CreditCard,
  RefreshCw,
  Flashlight,
  ExternalLink,
  Cpu,
  CheckCircle2,
  X,
} from 'lucide-react'
import './dashboard.css'

const ESP2_PIN_MAP = [
  { idx: 0, piso: 2, depto: 1, room: 'Sala', gpio: 32 },
  { idx: 1, piso: 2, depto: 1, room: 'Cocina', gpio: 33 },
  { idx: 2, piso: 2, depto: 1, room: 'Dormitorio', gpio: 25 },
  { idx: 3, piso: 2, depto: 1, room: 'Baño', gpio: 26 },
  { idx: 4, piso: 3, depto: 2, room: 'Sala', gpio: 27 },
  { idx: 5, piso: 3, depto: 2, room: 'Cocina', gpio: 14 },
  { idx: 6, piso: 3, depto: 2, room: 'Dormitorio', gpio: 13 },
  { idx: 7, piso: 3, depto: 2, room: 'Baño', gpio: 16 },
  { idx: 8, piso: 4, depto: 3, room: 'Sala', gpio: 17 },
  { idx: 9, piso: 4, depto: 3, room: 'Cocina', gpio: 18 },
  { idx: 10, piso: 4, depto: 3, room: 'Dormitorio', gpio: 19 },
  { idx: 11, piso: 4, depto: 3, room: 'Baño', gpio: 23 },
]

const PISO1_ROOMS = [
  { key: 'l1', room: 'Entrada Principal' },
  { key: 'l2', room: 'Cochera' },
]

const TABS = [
  { id: 'resumen', label: 'Resumen', icon: LayoutDashboard },
  { id: 'iluminacion', label: 'Iluminación', icon: Lightbulb },
  { id: 'seguridad', label: 'Seguridad', icon: ShieldCheck },
  { id: 'camara', label: 'Cámara', icon: Camera },
]

function SmartBulbIcon({ on = false, size = 32, darkSurface = false }) {
  const strokeColor = darkSurface ? (on ? '#f8ce46' : '#71717a') : '#18181b'
  const glassFill = on ? '#f8ce46' : darkSurface ? '#2e2e34' : '#e4e4e7'
  const filamentColor = on ? '#d97706' : darkSurface ? '#52525b' : '#9ca3af'
  const baseFill = on ? '#71717a' : darkSurface ? '#3f3f46' : '#a1a1aa'

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={`smart-bulb-svg ${on ? 'is-on' : ''}`}
      aria-hidden="true"
    >
      {/* Rayos de luz al encenderse */}
      <g
        className="bulb-rays"
        stroke={darkSurface ? '#f8ce46' : '#18181b'}
        strokeWidth="3.2"
        strokeLinecap="round"
        style={{ opacity: on ? 1 : 0, transform: on ? 'scale(1)' : 'scale(0.8)' }}
      >
        <line x1="32" y1="4" x2="32" y2="10" />
        <line x1="18" y1="8" x2="21" y2="13" />
        <line x1="46" y1="8" x2="43" y2="13" />
        <line x1="8" y1="18" x2="13" y2="21" />
        <line x1="56" y1="18" x2="51" y2="21" />
        <line x1="5" y1="32" x2="11" y2="32" />
        <line x1="59" y1="32" x2="53" y2="32" />
      </g>

      {/* Bulbo principal */}
      <path
        d="M32 14C22.6 14 15 21.4 15 30.6C15 36.2 17.9 40.9 21.6 44.3C22.7 45.3 23.4 46.7 23.6 48.2L24 50H40L40.4 48.2C40.6 46.7 41.3 45.3 42.4 44.3C46.1 40.9 49 36.2 49 30.6C49 21.4 41.4 14 32 14Z"
        fill={glassFill}
        stroke={strokeColor}
        strokeWidth="2.8"
        strokeLinejoin="round"
      />

      {/* Filamento interior estilo espiral */}
      <path
        d="M29 50V39.5C29 36.5 25.5 35.5 25.5 38C25.5 40.2 28.5 40.5 32 40.5C35.5 40.5 38.5 40.2 38.5 38C38.5 35.5 35 36.5 35 39.5V50"
        stroke={filamentColor}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Casquillo metálico */}
      <rect
        x="24"
        y="50"
        width="16"
        height="7"
        rx="2.2"
        fill={baseFill}
        stroke={strokeColor}
        strokeWidth="2.6"
      />
      <line x1="25" y1="53.5" x2="39" y2="53.5" stroke={strokeColor} strokeWidth="2.2" />
      <path
        d="M27.5 57H36.5C36.5 59.4 34.5 61 32 61C29.5 61 27.5 59.4 27.5 57Z"
        fill={baseFill}
        stroke={strokeColor}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
    </svg>
  )
}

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
  if (tipo === 'ACCESO_NO_AUTORIZADO' || severidad === 'danger') return 'No Autorizado'
  if (tipo === 'ACCESO_RFID') return 'RFID OK'
  if (severidad === 'warning') return 'Alerta'
  if (severidad === 'success') return 'Autorizado'
  return 'Control'
}

export default function Dashboard({ user, onLogout }) {
  const [activeTab, setActiveTab] = useState('resumen')
  const [devices, setDevices] = useState({})
  const [events, setEvents] = useState([])
  const [stats, setStats] = useState({ total_eventos: 0, total_rfid: 0, total_alertas: 0 })
  const [searchQuery, setSearchQuery] = useState('')
  const [eventFilter, setEventFilter] = useState('TODOS')
  const [camPreviewOpen, setCamPreviewOpen] = useState(false)
  const [camReloadKey, setCamReloadKey] = useState(0)
  const [configOpen, setConfigOpen] = useState(false)
  const [ipForm, setIpForm] = useState({ esp32_1_ip: '', esp32_2_ip: '', esp32_cam_ip: '' })
  const [toast, setToast] = useState(null)
  const [busyKey, setBusyKey] = useState(null)

  const token = localStorage.getItem('auth_token')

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
    const timer = setInterval(fetchState, 4000)
    return () => clearInterval(timer)
  }, [fetchState])

  useEffect(() => {
    if (configOpen) {
      setIpForm({
        esp32_1_ip: devices.esp32_1?.ip_local || '10.171.215.100',
        esp32_2_ip: devices.esp32_2?.ip_local || '10.171.215.239',
        esp32_cam_ip: devices.esp32_cam?.ip_local || '10.171.215.2',
      })
    }
  }, [configOpen, devices])

  // Envía el comando directo desde el navegador hacia la IP local del ESP32 (funciona incluso desde Vercel estando en la misma WiFi)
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
          const nextState = currentLeds[idx] ? 0 : 1
          url = `http://${ip}/led?idx=${idx}&state=${nextState}`
        } else if (action === 'floor') {
          url = `http://${ip}/floor?piso=${params.piso}&state=${params.state ? 1 : 0}`
        } else if (action === 'all_leds') {
          url = `http://${ip}/all?state=${params.state ? 1 : 0}`
        }
      } else if (device === 'esp32_cam') {
        if (action === 'toggle_flash') url = `http://${ip}/flash`
      }

      if (url) {
        fetch(url, { mode: 'no-cors', cache: 'no-store' }).catch(() => {})
      }
    } catch {
      // Ignorar si no está en la misma LAN
    }
  }

  const sendControl = async (device, action, params = {}, label = '') => {
    const key = `${device}-${action}-${JSON.stringify(params)}`
    setBusyKey(key)
    fireBrowserLanCommand(device, action, params)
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
      if (res.ok) {
        setDevices(data.devices || {})
        setEvents(data.events || [])
        fetchState()
        if (label) {
          showToast(
            data.hardware_synced
              ? `${label} · ESP32 + TiDB Cloud`
              : `${label} · Guardado en TiDB Cloud`,
          )
        }
      }
    } catch {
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
        showToast('IPs de los 3 nodos actualizadas en TiDB Cloud.')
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
  const camIp = devices.esp32_cam?.ip_local || '10.171.215.2'
  const camStreamUrl = `http://${camIp}:81/stream?t=${camReloadKey}`

  const totalLightsOn = (esp1.l1 ? 1 : 0) + (esp1.l2 ? 1 : 0) + esp2Leds.filter(Boolean).length
  const totalLightsOff = 14 - totalLightsOn
  const lightsPercent = Math.round((totalLightsOn / 14) * 100)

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

  const firstName = (user?.nombre_completo || user?.usuario || 'Usuario').split(' ')[0]

  return (
    <div className="dash-viewport">
      <div className="dash-layout">
        {/* ==================== BARRA LATERAL IZQUIERDA ==================== */}
        <aside className="dash-sidebar" aria-label="Menú lateral">
          <div className="sidebar-brand">
            <span className="brand-dot" />
            <span>Edificio IoT</span>
          </div>

          <nav className="sidebar-nav" aria-label="Navegación principal">
            <span className="sidebar-section-label">Módulos</span>
            {TABS.map((tab) => {
              const Icon = tab.icon
              return (
                <button
                  key={tab.id}
                  type="button"
                  className={`sidebar-nav-btn ${activeTab === tab.id ? 'active' : ''}`}
                  onClick={() => setActiveTab(tab.id)}
                >
                  <Icon size={17} />
                  <span>{tab.label}</span>
                  {tab.id === 'seguridad' && stats.total_alertas > 0 && (
                    <span className="sidebar-badge">{stats.total_alertas}</span>
                  )}
                </button>
              )
            })}
          </nav>

          <div className="sidebar-footer">
            <div className="sidebar-user-card">
              <span className="sidebar-avatar">
                {(firstName || 'A').charAt(0).toUpperCase()}
              </span>
              <div className="sidebar-user-info">
                <strong>{firstName}</strong>
                <span>{user?.rol || 'usuario'}</span>
              </div>
            </div>

            <button
              type="button"
              className="sidebar-nav-btn"
              onClick={() => setConfigOpen(true)}
            >
              <Settings size={17} />
              <span>Config. IPs</span>
            </button>

            <button
              type="button"
              className="sidebar-nav-btn logout-btn"
              onClick={onLogout}
            >
              <LogOut size={17} />
              <span>Cerrar Sesión</span>
            </button>
          </div>
        </aside>

        {/* ==================== CONTENIDO PRINCIPAL ==================== */}
        <div className="dash-container">
          <section className="hero-section">
            <div className="hero-title-row">
              <div>
                <h1 className="hero-greeting">Hola, {firstName}</h1>
                <p className="hero-sub">
                  2 ESP32 + ESP32-CAM · Eventos y accesos sincronizados con TiDB Cloud
                </p>
              </div>
            </div>

            <div className="hero-metrics-row">
              <div className="pill-bars">
                <div className="pill-bar-col" style={{ flex: 2 }}>
                  <span className="pill-bar-label">Iluminación</span>
                  <div className="pill-bar-track dark">
                    {lightsPercent}% · {totalLightsOn}/14 LEDs
                  </div>
                </div>
                <div className="pill-bar-col" style={{ flex: 1.3 }}>
                  <span className="pill-bar-label">Seguridad</span>
                  <div className={`pill-bar-track ${esp1.alarma || !esp1.magnet ? 'danger' : 'gold'}`}>
                    {esp1.alarma || !esp1.magnet ? '¡Alerta!' : 'Seguro'}
                  </div>
                </div>
                <div className="pill-bar-col" style={{ flex: 1.2 }}>
                  <span className="pill-bar-label">Cochera</span>
                  <div className="pill-bar-track hatched">
                    {esp1.cochera ? 'Abierta' : 'Cerrada'}
                  </div>
                </div>
              </div>

              <div className="big-kpis">
                <div className="big-kpi-item">
                  <span className="big-kpi-icon">
                    <Lightbulb size={18} />
                  </span>
                  <div>
                    <span className="big-kpi-value">{totalLightsOn}</span>
                    <span className="big-kpi-label">Luces ON</span>
                  </div>
                </div>
                <div className="big-kpi-item">
                  <span className="big-kpi-icon">
                    <CreditCard size={18} />
                  </span>
                  <div>
                    <span className="big-kpi-value">{stats.total_rfid}</span>
                    <span className="big-kpi-label">Accesos RFID</span>
                  </div>
                </div>
                <div className="big-kpi-item">
                  <span className="big-kpi-icon">
                    <ShieldAlert size={18} />
                  </span>
                  <div>
                    <span className="big-kpi-value">{stats.total_alertas}</span>
                    <span className="big-kpi-label">Alertas</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <AnimatePresence mode="wait">
            {/* ==================== TAB: RESUMEN (LIMPIO Y ORDENADO) ==================== */}
            {activeTab === 'resumen' && (
              <motion.section
                key="resumen"
                className="bento-grid"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.24 }}
              >
                {/* COL 1: Control de Acceso y Seguridad (ESP32 #1) */}
                <div className="bento-card">
                  <div className="card-top-row">
                    <h2 className="card-title">Control de Acceso</h2>
                    <button
                      type="button"
                      className="circle-arrow"
                      onClick={() => setActiveTab('seguridad')}
                      title="Ir a Seguridad"
                    >
                      <ArrowUpRight size={16} />
                    </button>
                  </div>

                  <div className="quick-timeline">
                    <div className="quick-block featured">
                      <div className="quick-block-head">
                        <div>
                          <div className="quick-block-title">Puerta de Cochera</div>
                          <div className="quick-block-sub">
                            {esp1.cochera ? 'Abierta' : 'Cerrada'}
                          </div>
                        </div>
                        {esp1.cochera ? (
                          <DoorOpen size={20} color="#f5cc4d" />
                        ) : (
                          <DoorClosed size={20} color="#a1a1aa" />
                        )}
                      </div>
                      <div className="btn-pair">
                        <button
                          type="button"
                          className="mini-btn gold"
                          onClick={() => sendControl('esp32_1', 'cochera', { open: true }, 'Cochera abierta')}
                        >
                          Abrir
                        </button>
                        <button
                          type="button"
                          className="mini-btn ghost-dark"
                          onClick={() => sendControl('esp32_1', 'cochera', { open: false }, 'Cochera cerrada')}
                        >
                          Cerrar
                        </button>
                      </div>
                    </div>

                    <div className={`quick-block ${esp1.alarma || !esp1.magnet ? 'alert-active' : ''}`}>
                      <div className="quick-block-head">
                        <div>
                          <div className="quick-block-title">
                            {esp1.alarma || !esp1.magnet ? '¡Acceso No Autorizado!' : 'Puerta Principal'}
                          </div>
                          <div className="quick-block-sub">
                            Sensor: {esp1.magnet ? 'Cerrada' : 'Abierta'}
                          </div>
                        </div>
                        {esp1.alarma || !esp1.magnet ? (
                          <ShieldAlert size={20} />
                        ) : (
                          <ShieldCheck size={20} color="#16a34a" />
                        )}
                      </div>
                      <div className="btn-pair">
                        <button
                          type="button"
                          className={esp1.alarma ? 'mini-btn ghost-dark' : 'mini-btn dark'}
                          onClick={() => sendControl('esp32_1', 'beep', {}, 'Alarma probada')}
                        >
                          <Volume2 size={14} /> Alarma
                        </button>
                        {esp1.alarma || !esp1.magnet ? (
                          <button
                            type="button"
                            className="mini-btn gold"
                            onClick={() => sendControl('esp32_1', 'clear_alarm', {}, 'Alarma silenciada')}
                          >
                            Silenciar
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="mini-btn danger"
                            onClick={() =>
                              sendControl('esp32_1', 'simulate_unauthorized', {}, 'Alerta registrada')
                            }
                          >
                            Probar Alerta
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="quick-block">
                      <div className="quick-block-head">
                        <div>
                          <div className="quick-block-title">Última Tarjeta RFID</div>
                          <div className="quick-block-sub">{esp1.uid || 'Ninguna'}</div>
                        </div>
                        <CreditCard size={18} color="#71717a" />
                      </div>
                    </div>
                  </div>
                </div>

                {/* COL 2: Registro de Eventos y Accesos (TiDB Cloud) */}
                <div className="bento-card">
                  <div className="card-top-row">
                    <h2 className="card-title">Registro de Eventos</h2>
                    <div className="search-pill">
                      <Search size={14} color="#8c8c94" />
                      <input
                        type="text"
                        placeholder="Buscar evento o UID..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="filter-pills-row">
                    {[
                      { id: 'TODOS', label: 'Todos' },
                      { id: 'ACCESO_NO_AUTORIZADO', label: 'No Autorizados' },
                      { id: 'ACCESO_RFID', label: 'RFID' },
                      { id: 'COCHERA', label: 'Cochera' },
                      { id: 'ILUMINACION', label: 'Luces' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        className={`filter-chip-btn ${eventFilter === f.id ? 'active' : ''}`}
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
                            <td style={{ maxWidth: '280px' }}>
                              <div style={{ fontWeight: 500 }}>{ev.descripcion}</div>
                              {ev.uid_rfid && (
                                <span style={{ fontSize: '0.73rem', color: '#71717a' }}>
                                  UID: {ev.uid_rfid}
                                </span>
                              )}
                            </td>
                            <td style={{ fontSize: '0.78rem', color: '#52525b', whiteSpace: 'nowrap' }}>
                              {ev.origen}
                            </td>
                            <td style={{ fontSize: '0.78rem', color: '#71717a', whiteSpace: 'nowrap' }}>
                              {formatHoraPeru(ev.creado_en)}
                            </td>
                            <td>
                              <span className={`status-chip ${ev.severidad || 'info'}`}>
                                {getSeverityLabel(ev.tipo, ev.severidad)}
                              </span>
                            </td>
                          </tr>
                        ))}
                        {filteredEvents.length === 0 && (
                          <tr>
                            <td colSpan={4} style={{ textAlign: 'center', color: '#8c8c94', padding: '1.5rem' }}>
                              No hay eventos con este filtro.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* COL 3: Matriz Oscura de 14 LEDs + Acceso Rápido Cámara */}
                <div className="bento-col-stack">
                  <div className="bento-card dark-card">
                    <div className="card-top-row">
                      <h2 className="card-title">Iluminación Pisos 1–4</h2>
                      <button
                        type="button"
                        className="circle-arrow"
                        onClick={() => setActiveTab('iluminacion')}
                        title="Ver todos los pisos"
                      >
                        <ArrowUpRight size={16} />
                      </button>
                    </div>

                    <div className="dark-stats-row">
                      <div>
                        <span className="dark-stat-num">
                          {totalLightsOn}
                          <span style={{ color: '#f5cc4d', fontSize: '1rem' }}>↗</span>
                        </span>
                        <span className="dark-stat-sub">Encendidas</span>
                      </div>
                      <div>
                        <span className="dark-stat-num">
                          {totalLightsOff}
                          <span style={{ color: '#71717a', fontSize: '1rem' }}>↘</span>
                        </span>
                        <span className="dark-stat-sub">Apagadas</span>
                      </div>
                    </div>

                    <div className="led-matrix-floors" style={{ marginBottom: '1rem' }}>
                      <div className="led-matrix-row">
                        <span className="led-floor-tag">Piso 1</span>
                        <div className="led-dots-group">
                          <button
                            type="button"
                            className={`led-dot-btn ${esp1.l1 ? 'on' : ''}`}
                            title="Piso 1 — Entrada Principal"
                            onClick={() => sendControl('esp32_1', 'toggle_led', { led: 'l1' }, 'Entrada Principal')}
                          >
                            <SmartBulbIcon on={Boolean(esp1.l1)} size={22} darkSurface />
                          </button>
                          <button
                            type="button"
                            className={`led-dot-btn ${esp1.l2 ? 'on' : ''}`}
                            title="Piso 1 — Cochera"
                            onClick={() => sendControl('esp32_1', 'toggle_led', { led: 'l2' }, 'Luz Cochera')}
                          >
                            <SmartBulbIcon on={Boolean(esp1.l2)} size={22} darkSurface />
                          </button>
                        </div>
                      </div>

                      {[2, 3, 4].map((piso) => (
                        <div key={piso} className="led-matrix-row">
                          <span className="led-floor-tag">Depto. {piso - 1}</span>
                          <div className="led-dots-group">
                            {ESP2_PIN_MAP.filter((p) => p.piso === piso).map((item) => (
                              <button
                                key={item.idx}
                                type="button"
                                className={`led-dot-btn ${esp2Leds[item.idx] ? 'on' : ''}`}
                                title={`Depto. ${item.depto} — ${item.room}`}
                                onClick={() =>
                                  sendControl(
                                    'esp32_2',
                                    'toggle_led',
                                    { idx: item.idx },
                                    `Depto. ${item.depto} — ${item.room}`,
                                  )
                                }
                              >
                                <SmartBulbIcon on={Boolean(esp2Leds[item.idx])} size={22} darkSurface />
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="btn-pair">
                      <button
                        type="button"
                        className="mini-btn gold"
                        onClick={() => sendControl('esp32_2', 'all_leds', { state: true }, 'Deptos. ON')}
                      >
                        Deptos. ON
                      </button>
                      <button
                        type="button"
                        className="mini-btn ghost-dark"
                        onClick={() => sendControl('esp32_2', 'all_leds', { state: false }, 'Deptos. OFF')}
                      >
                        Deptos. OFF
                      </button>
                    </div>
                  </div>

                  {/* Tarjeta compacta Cámara de Acceso */}
                  <div className="bento-card">
                    <div className="card-top-row" style={{ marginBottom: '0.65rem' }}>
                      <div>
                        <h2 className="card-title">Cámara de Acceso</h2>
                        <span style={{ fontSize: '0.75rem', color: '#71717a' }}>
                          ESP32-CAM · {camIp}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="circle-arrow"
                        onClick={() => {
                          setActiveTab('camara')
                          setCamPreviewOpen(true)
                        }}
                        title="Abrir cámara"
                      >
                        <Camera size={15} />
                      </button>
                    </div>
                    <div className="btn-pair">
                      <button
                        type="button"
                        className={`mini-btn ${espCam.flash ? 'gold' : 'dark'}`}
                        onClick={() =>
                          sendControl('esp32_cam', 'toggle_flash', {}, `Flash ${espCam.flash ? 'OFF' : 'ON'}`)
                        }
                      >
                        <Flashlight size={14} /> Flash {espCam.flash ? 'ON' : 'OFF'}
                      </button>
                      <button
                        type="button"
                        className="mini-btn soft"
                        onClick={() => {
                          setActiveTab('camara')
                          setCamPreviewOpen(true)
                        }}
                      >
                        <Camera size={14} /> Ver Vivo
                      </button>
                    </div>
                  </div>
                </div>
              </motion.section>
            )}

            {/* ==================== TAB: ILUMINACIÓN ==================== */}
            {activeTab === 'iluminacion' && (
              <motion.section
                key="iluminacion"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.24 }}
                style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}
              >
                <div className="lights-toolbar">
                  <div>
                    <h2 className="card-title">Control de Iluminación por Ambiente</h2>
                    <span style={{ fontSize: '0.8rem', color: '#71717a' }}>
                      {totalLightsOn} de 14 luces encendidas actualmente
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="mini-btn gold"
                      onClick={() => {
                        sendControl('esp32_1', 'all_leds', { state: true }, 'Edificio ON')
                        sendControl('esp32_2', 'all_leds', { state: true })
                      }}
                    >
                      <Lightbulb size={15} /> Encender Todo
                    </button>
                    <button
                      type="button"
                      className="mini-btn soft"
                      onClick={() => {
                        sendControl('esp32_1', 'all_leds', { state: false }, 'Edificio OFF')
                        sendControl('esp32_2', 'all_leds', { state: false })
                      }}
                    >
                      Apagar Todo
                    </button>
                  </div>
                </div>

                <div className="floors-grid">
                  {/* Piso 1: Entrada Principal y Cochera */}
                  <div className="bento-card">
                    <div className="card-top-row">
                      <div>
                        <h2 className="card-title">Piso 1 — Áreas Comunes</h2>
                        <span style={{ fontSize: '0.78rem', color: '#71717a' }}>
                          Entrada Principal y Cochera
                        </span>
                      </div>
                      <div className="btn-pair">
                        <button
                          type="button"
                          className="mini-btn gold"
                          onClick={() => sendControl('esp32_1', 'all_leds', { state: true }, 'Piso 1 encendido')}
                        >
                          ON
                        </button>
                        <button
                          type="button"
                          className="mini-btn soft"
                          onClick={() => sendControl('esp32_1', 'all_leds', { state: false }, 'Piso 1 apagado')}
                        >
                          OFF
                        </button>
                      </div>
                    </div>
                    <div className="led-control-grid">
                      {PISO1_ROOMS.map((item) => {
                        const isOn = Boolean(esp1[item.key])
                        return (
                          <button
                            key={item.key}
                            type="button"
                            className={`led-switch-btn ${isOn ? 'on' : ''}`}
                            onClick={() =>
                              sendControl('esp32_1', 'toggle_led', { led: item.key }, item.room)
                            }
                          >
                            <span className="room-btn-left">
                              <span className="bulb-circle">
                                <SmartBulbIcon on={isOn} size={32} darkSurface={isOn} />
                              </span>
                              <span className="room-meta">
                                <span>{item.room}</span>
                                <span>{isOn ? 'Encendida' : 'Apagada'}</span>
                              </span>
                            </span>
                            <span className="toggle-pill-track" aria-hidden="true">
                              <span className="toggle-pill-thumb" />
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Pisos 2, 3 y 4: Departamentos 1, 2 y 3 (Sala, Cocina, Dormitorio, Baño) */}
                  {[2, 3, 4].map((piso) => {
                    const deptoNum = piso - 1
                    const floorItems = ESP2_PIN_MAP.filter((p) => p.piso === piso)
                    const floorOnCount = floorItems.filter((p) => esp2Leds[p.idx]).length
                    return (
                      <div key={piso} className="bento-card">
                        <div className="card-top-row">
                          <div>
                            <h2 className="card-title">
                              Depto. {deptoNum} — Piso {piso}
                            </h2>
                            <span style={{ fontSize: '0.78rem', color: '#71717a' }}>
                              {floorOnCount}/4 ambientes encendidos
                            </span>
                          </div>
                          <div className="btn-pair">
                            <button
                              type="button"
                              className="mini-btn gold"
                              onClick={() =>
                                sendControl('esp32_2', 'floor', { piso, state: true }, `Depto. ${deptoNum} encendido`)
                              }
                            >
                              ON
                            </button>
                            <button
                              type="button"
                              className="mini-btn soft"
                              onClick={() =>
                                sendControl('esp32_2', 'floor', { piso, state: false }, `Depto. ${deptoNum} apagado`)
                              }
                            >
                              OFF
                            </button>
                          </div>
                        </div>
                        <div className="led-control-grid">
                          {floorItems.map((item) => {
                            const isOn = Boolean(esp2Leds[item.idx])
                            return (
                              <button
                                key={item.idx}
                                type="button"
                                className={`led-switch-btn ${isOn ? 'on' : ''}`}
                                onClick={() =>
                                  sendControl(
                                    'esp32_2',
                                    'toggle_led',
                                    { idx: item.idx },
                                    `Depto. ${deptoNum} — ${item.room}`,
                                  )
                                }
                              >
                                <span className="room-btn-left">
                                  <span className="bulb-circle">
                                    <SmartBulbIcon on={isOn} size={32} darkSurface={isOn} />
                                  </span>
                                  <span className="room-meta">
                                    <span>{item.room}</span>
                                    <span>{isOn ? 'Encendida' : 'Apagada'}</span>
                                  </span>
                                </span>
                                <span className="toggle-pill-track" aria-hidden="true">
                                  <span className="toggle-pill-thumb" />
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </motion.section>
            )}

            {/* ==================== TAB: SEGURIDAD ==================== */}
            {activeTab === 'seguridad' && (
              <motion.section
                key="seguridad"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.24 }}
                className="floors-grid"
              >
                <div className="bento-card">
                  <div className="card-top-row">
                    <h2 className="card-title">Cochera y Sensor Magnético</h2>
                    <span className={`status-chip ${esp1.magnet ? 'success' : 'danger'}`}>
                      G27: {esp1.magnet ? 'CERRADO' : 'ABIERTO'}
                    </span>
                  </div>
                  <p style={{ fontSize: '0.84rem', color: '#52525b', marginBottom: '1rem' }}>
                    Control de cochera (GPIO 25) y buzzer de alarma (GPIO 26). Todos los eventos se registran en TiDB Cloud.
                  </p>
                  <div className="btn-pair" style={{ marginBottom: '0.65rem' }}>
                    <button
                      type="button"
                      className="mini-btn gold"
                      onClick={() => sendControl('esp32_1', 'cochera', { open: true }, 'Cochera abierta')}
                    >
                      <DoorOpen size={15} /> Abrir Cochera
                    </button>
                    <button
                      type="button"
                      className="mini-btn dark"
                      onClick={() => sendControl('esp32_1', 'cochera', { open: false }, 'Cochera cerrada')}
                    >
                      <DoorClosed size={15} /> Cerrar Cochera
                    </button>
                  </div>
                  <div className="btn-pair">
                    <button
                      type="button"
                      className="mini-btn soft"
                      onClick={() => sendControl('esp32_1', 'beep', {}, 'Buzzer probado')}
                    >
                      <Volume2 size={15} /> Probar Buzzer
                    </button>
                    <button
                      type="button"
                      className="mini-btn soft"
                      onClick={() => sendControl('esp32_1', 'clear_alarm', {}, 'Alarma silenciada')}
                    >
                      <ShieldCheck size={15} /> Silenciar Alarma
                    </button>
                  </div>
                </div>

                <div className="bento-card">
                  <div className="card-top-row">
                    <h2 className="card-title">RFID y Pruebas de Alerta</h2>
                    <Cpu size={18} color="#71717a" />
                  </div>
                  <p style={{ fontSize: '0.84rem', color: '#52525b', marginBottom: '1rem' }}>
                    Último UID MFRC522: <strong>{esp1.uid || 'Ninguna'}</strong>
                  </p>
                  <div className="btn-pair">
                    <button
                      type="button"
                      className="mini-btn dark"
                      onClick={() => sendControl('esp32_1', 'simulate_rfid', { uid: 'E7:3B:91:4A' }, 'RFID registrado')}
                    >
                      <CreditCard size={15} /> Simular RFID OK
                    </button>
                    <button
                      type="button"
                      className="mini-btn danger"
                      onClick={() =>
                        sendControl('esp32_1', 'simulate_unauthorized', {}, 'Acceso no autorizado registrado')
                      }
                    >
                      <ShieldAlert size={15} /> Simular Intruso
                    </button>
                  </div>
                </div>
              </motion.section>
            )}

            {/* ==================== TAB: CÁMARA ==================== */}
            {activeTab === 'camara' && (
              <motion.section
                key="camara"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.24 }}
                className="bento-card"
              >
                <div className="card-top-row">
                  <div>
                    <h2 className="card-title">Cámara de Acceso — ESP32-CAM</h2>
                    <span style={{ fontSize: '0.8rem', color: '#71717a' }}>
                      Stream MJPEG: http://{camIp}:81/stream · Flash LED GPIO 4
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className={`mini-btn ${espCam.flash ? 'gold' : 'dark'}`}
                      onClick={() =>
                        sendControl('esp32_cam', 'toggle_flash', {}, `Flash LED ${espCam.flash ? 'OFF' : 'ON'}`)
                      }
                    >
                      <Flashlight size={15} /> Flash: {espCam.flash ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      className="mini-btn soft"
                      onClick={() => {
                        setCamPreviewOpen(true)
                        setCamReloadKey((k) => k + 1)
                      }}
                    >
                      <RefreshCw size={15} /> Recargar
                    </button>
                    <a
                      href={`http://${camIp}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mini-btn soft"
                      style={{ textDecoration: 'none' }}
                    >
                      <ExternalLink size={15} /> Abrir Cámara
                    </a>
                  </div>
                </div>

                <div className="cam-stream-frame">
                  {camPreviewOpen ? (
                    <img
                      src={camStreamUrl}
                      alt="Transmisión en vivo ESP32-CAM"
                      onError={() =>
                        showToast(`No se alcanzó http://${camIp}:81/stream desde este navegador.`)
                      }
                    />
                  ) : (
                    <div style={{ textAlign: 'center', color: '#a1a1aa', padding: '2rem' }}>
                      <Camera size={40} style={{ marginBottom: '0.75rem', opacity: 0.7 }} />
                      <p style={{ marginBottom: '1rem', fontSize: '0.9rem' }}>
                        Haz clic para iniciar el video en vivo de la ESP32-CAM ({camIp}:81)
                      </p>
                      <button
                        type="button"
                        className="mini-btn gold"
                        onClick={() => setCamPreviewOpen(true)}
                      >
                        Conectar Transmisión
                      </button>
                    </div>
                  )}
                </div>
              </motion.section>
            )}
          </AnimatePresence>
        </div>
      </div>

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
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={saveConfig}
            >
              <div className="card-top-row">
                <h2 className="card-title">Configurar IPs de Nodos ESP32</h2>
                <button
                  type="button"
                  className="circle-arrow"
                  onClick={() => setConfigOpen(false)}
                >
                  <X size={16} />
                </button>
              </div>
              <div className="modal-field">
                <label htmlFor="ip1">ESP32 #1 (Piso 1, Cochera, RFID, Alarma)</label>
                <input
                  id="ip1"
                  value={ipForm.esp32_1_ip}
                  onChange={(e) => setIpForm({ ...ipForm, esp32_1_ip: e.target.value })}
                />
              </div>
              <div className="modal-field">
                <label htmlFor="ip2">ESP32 #2 (Iluminación Pisos 2, 3 y 4)</label>
                <input
                  id="ip2"
                  value={ipForm.esp32_2_ip}
                  onChange={(e) => setIpForm({ ...ipForm, esp32_2_ip: e.target.value })}
                />
              </div>
              <div className="modal-field">
                <label htmlFor="ipcam">ESP32-CAM (Cámara de Acceso)</label>
                <input
                  id="ipcam"
                  value={ipForm.esp32_cam_ip}
                  onChange={(e) => setIpForm({ ...ipForm, esp32_cam_ip: e.target.value })}
                />
              </div>
              <div className="btn-pair" style={{ marginTop: '1.1rem' }}>
                <button
                  type="button"
                  className="mini-btn soft"
                  onClick={() => setConfigOpen(false)}
                >
                  Cancelar
                </button>
                <button type="submit" className="mini-btn dark" disabled={Boolean(busyKey)}>
                  Guardar en TiDB
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            className="dash-toast"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
          >
            <CheckCircle2 size={16} color="#f5cc4d" />
            <span>{toast}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
