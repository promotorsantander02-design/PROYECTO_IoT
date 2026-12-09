import { useState, useEffect, useCallback, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  LayoutDashboard,
  Bell,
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
  ListChecks,
  X,
} from 'lucide-react'
import './dashboard.css'

const ESP2_PIN_MAP = [
  { idx: 0, piso: 2, num: 1, gpio: 32 },
  { idx: 1, piso: 2, num: 2, gpio: 33 },
  { idx: 2, piso: 2, num: 3, gpio: 25 },
  { idx: 3, piso: 2, num: 4, gpio: 26 },
  { idx: 4, piso: 3, num: 1, gpio: 27 },
  { idx: 5, piso: 3, num: 2, gpio: 14 },
  { idx: 6, piso: 3, num: 3, gpio: 13 },
  { idx: 7, piso: 3, num: 4, gpio: 16 },
  { idx: 8, piso: 4, num: 1, gpio: 17 },
  { idx: 9, piso: 4, num: 2, gpio: 18 },
  { idx: 10, piso: 4, num: 3, gpio: 19 },
  { idx: 11, piso: 4, num: 4, gpio: 23 },
]

const TABS = [
  { id: 'resumen', label: 'Resumen', icon: LayoutDashboard },
  { id: 'iluminacion', label: 'Iluminación', icon: Lightbulb },
  { id: 'seguridad', label: 'Seguridad', icon: ShieldCheck },
  { id: 'camara', label: 'Cámara', icon: Camera },
  { id: 'eventos', label: 'Eventos', icon: ListChecks },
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

function formatFechaPeru(isoStr) {
  if (!isoStr) return ''
  try {
    return new Date(isoStr).toLocaleString('es-PE', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return ''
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
    setTimeout(() => setToast(null), 2800)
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
      // Silencioso en polling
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

  const sendControl = async (device, action, params = {}, label = '') => {
    const key = `${device}-${action}-${JSON.stringify(params)}`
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
      if (res.ok) {
        setDevices(data.devices || {})
        setEvents(data.events || [])
        fetchState()
        if (label) {
          showToast(
            data.hardware_synced
              ? `${label} (ESP32 + TiDB Cloud)`
              : `${label} (Registrado en TiDB Cloud)`,
          )
        }
      }
    } catch {
      showToast('Error de conexión con el servidor backend.')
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
        showToast('IPs de los 3 nodos guardadas en TiDB Cloud.')
      }
    } catch {
      showToast('No se pudo guardar la configuración.')
    }
  }

  // Estados derivados de los 3 dispositivos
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

  const weekDays = useMemo(() => {
    const names = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']
    const today = new Date()
    const currentDayIdx = today.getDay()
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(today)
      d.setDate(today.getDate() - currentDayIdx + i)
      return {
        label: names[i],
        num: d.getDate(),
        isToday: i === currentDayIdx,
      }
    })
  }, [])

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

  // Donut SVG math
  const radius = 52
  const circumference = 2 * Math.PI * radius
  const dashOffset = circumference - (lightsPercent / 100) * circumference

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
            <span className="sidebar-section-label">Panel</span>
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
              className="sidebar-nav-btn"
              onClick={() => setActiveTab('seguridad')}
            >
              <Bell size={17} />
              <span>Alertas</span>
              {stats.total_alertas > 0 && (
                <span className="sidebar-badge">{stats.total_alertas}</span>
              )}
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

        <div className="dash-container">

        {/* ==================== GREETING + PROGRESS PILLS + BIG KPIS ==================== */}
        <section className="hero-section">
          <div className="hero-title-row">
            <div>
              <h1 className="hero-greeting">Hola, {firstName}</h1>
              <p className="hero-sub">
                Control general en tiempo real · 2 ESP32 + ESP32-CAM conectados a TiDB Cloud
              </p>
            </div>
          </div>

          <div className="hero-metrics-row">
            <div className="pill-bars">
              <div className="pill-bar-col" style={{ flex: 2.3 }}>
                <span className="pill-bar-label">Luces activas</span>
                <div className="pill-bar-track dark">
                  {lightsPercent}% · {totalLightsOn}/14 LEDs
                </div>
              </div>
              <div className="pill-bar-col" style={{ flex: 1.4 }}>
                <span className="pill-bar-label">Seguridad</span>
                <div className={`pill-bar-track ${esp1.alarma || !esp1.magnet ? 'danger' : 'gold'}`}>
                  {esp1.alarma || !esp1.magnet ? '¡Alerta!' : 'Seguro'}
                </div>
              </div>
              <div className="pill-bar-col" style={{ flex: 1.3 }}>
                <span className="pill-bar-label">Cochera</span>
                <div className="pill-bar-track hatched">
                  {esp1.cochera ? 'Abierta' : 'Cerrada'}
                </div>
              </div>
              <div className="pill-bar-col" style={{ flex: 0.9 }}>
                <span className="pill-bar-label">Nodos</span>
                <div className="pill-bar-track outline">3/3</div>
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

        {/* ==================== MAIN VIEW BY TAB ==================== */}
        <AnimatePresence mode="wait">
          {activeTab === 'resumen' && (
            <motion.section
              key="resumen"
              className="bento-grid"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.28 }}
            >
              {/* 1. LEFT TALL CARD: Control Rápido & Estado Puerta/Cochera */}
              <div className="bento-card tall-left">
                <div className="card-top-row">
                  <h2 className="card-title">Control Rápido</h2>
                  <button
                    type="button"
                    className="circle-arrow"
                    onClick={() => setActiveTab('seguridad')}
                    title="Ver seguridad"
                  >
                    <ArrowUpRight size={16} />
                  </button>
                </div>

                <div className="week-strip">
                  {weekDays.map((d) => (
                    <div key={d.label} className={`week-day ${d.isToday ? 'today' : ''}`}>
                      <span>{d.label}</span>
                      <strong>{d.num}</strong>
                    </div>
                  ))}
                </div>

                <div className="quick-timeline">
                  {/* Cochera Servo GPIO 25 */}
                  <div className="quick-block featured">
                    <div className="quick-block-head">
                      <div>
                        <div className="quick-block-title">Cochera (GPIO 25)</div>
                        <div className="quick-block-sub">
                          Estado: {esp1.cochera ? 'ABIERTA (110°)' : 'CERRADA (0°)'}
                        </div>
                      </div>
                      {esp1.cochera ? <DoorOpen size={20} color="#f5cc4d" /> : <DoorClosed size={20} color="#a1a1aa" />}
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

                  {/* Alarma y Sensor Magnético GPIO 27 / Buzzer GPIO 26 */}
                  <div className={`quick-block ${esp1.alarma || !esp1.magnet ? 'alert-active' : ''}`}>
                    <div className="quick-block-head">
                      <div>
                        <div className="quick-block-title">
                          {esp1.alarma || !esp1.magnet ? '¡Acceso No Autorizado!' : 'Puerta y Alarma'}
                        </div>
                        <div className="quick-block-sub">
                          Magnético G27: {esp1.magnet ? 'CERRADO' : 'ABIERTO'}
                        </div>
                      </div>
                      {esp1.alarma || !esp1.magnet ? <ShieldAlert size={20} /> : <ShieldCheck size={20} color="#16a34a" />}
                    </div>
                    <div className="btn-pair">
                      <button
                        type="button"
                        className={esp1.alarma ? 'mini-btn ghost-dark' : 'mini-btn dark'}
                        onClick={() => sendControl('esp32_1', 'beep', {}, 'Buzzer activado')}
                      >
                        <Volume2 size={14} /> Buzzer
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
                          Simular Alerta
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Último RFID + Iluminación Global */}
                  <div className="quick-block">
                    <div className="quick-block-head">
                      <div>
                        <div className="quick-block-title">Último UID RFID</div>
                        <div className="quick-block-sub">{esp1.uid || 'Ninguna'}</div>
                      </div>
                      <CreditCard size={18} color="#71717a" />
                    </div>
                    <div className="btn-pair">
                      <button
                        type="button"
                        className="mini-btn soft"
                        onClick={() => sendControl('esp32_2', 'all_leds', { state: true }, 'Pisos 2–4 ON')}
                      >
                        Pisos 2–4 ON
                      </button>
                      <button
                        type="button"
                        className="mini-btn soft"
                        onClick={() => sendControl('esp32_2', 'all_leds', { state: false }, 'Pisos 2–4 OFF')}
                      >
                        Pisos 2–4 OFF
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. CENTER-TOP WIDE CARD: Registro de Eventos y Accesos (TiDB Cloud) */}
              <div className="bento-card center-top">
                <div className="card-top-row">
                  <h2 className="card-title">Registro de Accesos y Eventos</h2>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div className="search-pill">
                      <Search size={14} color="#8c8c94" />
                      <input
                        type="text"
                        placeholder="Buscar evento o UID..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                      />
                    </div>
                    <button
                      type="button"
                      className="circle-arrow"
                      onClick={() => setActiveTab('eventos')}
                      title="Ver todos los eventos"
                    >
                      <ArrowUpRight size={16} />
                    </button>
                  </div>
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
                      {filteredEvents.slice(0, 5).map((ev) => (
                        <tr key={ev.id}>
                          <td style={{ maxWidth: '250px' }}>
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
                            No hay eventos que coincidan con tu búsqueda.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 3. RIGHT-TOP DARK CARD: Matriz Interactiva de 14 LEDs (Pisos 1 a 4) */}
              <div className="bento-card dark-right">
                <div className="card-top-row">
                  <h2 className="card-title">Iluminación Pisos 1–4</h2>
                  <button
                    type="button"
                    className="circle-arrow"
                    onClick={() => setActiveTab('iluminacion')}
                    title="Abrir panel de iluminación"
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

                <div className="led-matrix-floors">
                  {/* Piso 1 (ESP32 #1: G33, G32) */}
                  <div className="led-matrix-row">
                    <span className="led-floor-tag">Piso 1</span>
                    <div className="led-dots-group">
                      <button
                        type="button"
                        className={`led-dot-btn ${esp1.l1 ? 'on' : ''}`}
                        title="Piso 1 — LED 1 (GPIO 33)"
                        onClick={() => sendControl('esp32_1', 'toggle_led', { led: 'l1' }, 'Piso 1 LED 1')}
                      />
                      <button
                        type="button"
                        className={`led-dot-btn ${esp1.l2 ? 'on' : ''}`}
                        title="Piso 1 — LED 2 (GPIO 32)"
                        onClick={() => sendControl('esp32_1', 'toggle_led', { led: 'l2' }, 'Piso 1 LED 2')}
                      />
                    </div>
                  </div>

                  {/* Pisos 2, 3 y 4 (ESP32 #2: 12 LEDs) */}
                  {[2, 3, 4].map((piso) => (
                    <div key={piso} className="led-matrix-row">
                      <span className="led-floor-tag">Piso {piso}</span>
                      <div className="led-dots-group">
                        {ESP2_PIN_MAP.filter((p) => p.piso === piso).map((item) => (
                          <button
                            key={item.idx}
                            type="button"
                            className={`led-dot-btn ${esp2Leds[item.idx] ? 'on' : ''}`}
                            title={`Piso ${piso} — LED ${item.num} (G${item.gpio})`}
                            onClick={() =>
                              sendControl(
                                'esp32_2',
                                'toggle_led',
                                { idx: item.idx },
                                `Piso ${piso} LED ${item.num}`,
                              )
                            }
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 4. CENTER-BOTTOM CARD: Estadísticas de Actividad (Crextio Dual Wave Chart) */}
              <div className="bento-card center-bottom">
                <div className="card-top-row">
                  <div>
                    <h2 className="card-title">Actividad del Edificio</h2>
                  </div>
                  <div className="chart-legend">
                    <span>
                      <i className="legend-dot" style={{ background: '#f5cc4d' }} />
                      Accesos & Control
                    </span>
                    <span>
                      <i className="legend-dot" style={{ background: '#222225' }} />
                      Alertas
                    </span>
                  </div>
                </div>

                <svg viewBox="0 0 520 165" className="wave-svg" aria-label="Gráfico de actividad IoT">
                  <defs>
                    <linearGradient id="goldArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#f5cc4d" stopOpacity="0.32" />
                      <stop offset="100%" stopColor="#f5cc4d" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  {/* Grid lines */}
                  {[35, 75, 115].map((y) => (
                    <line key={y} x1="20" y1={y} x2="500" y2={y} stroke="rgba(31,31,35,0.06)" />
                  ))}
                  {/* Golden smooth curve */}
                  <path
                    d="M 20 112 C 80 86, 110 120, 170 92 C 230 64, 270 105, 330 76 C 390 48, 435 88, 500 54 L 500 140 L 20 140 Z"
                    fill="url(#goldArea)"
                  />
                  <path
                    d="M 20 112 C 80 86, 110 120, 170 92 C 230 64, 270 105, 330 76 C 390 48, 435 88, 500 54"
                    fill="none"
                    stroke="#f5cc4d"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                  {/* Charcoal dashed alert curve */}
                  <path
                    d="M 20 96 C 75 118, 125 78, 185 104 C 245 128, 285 68, 345 96 C 405 122, 445 76, 500 88"
                    fill="none"
                    stroke="#27272a"
                    strokeWidth="2"
                    strokeDasharray="4 4"
                    strokeLinecap="round"
                  />
                  {/* Highlight marker */}
                  <line x1="330" y1="45" x2="330" y2="138" stroke="rgba(31,31,35,0.22)" />
                  <circle cx="330" cy="76" r="5" fill="#222225" stroke="#ffffff" strokeWidth="2" />
                  <rect x="275" y="20" width="112" height="24" rx="12" fill="#222225" />
                  <text x="331" y="36" textAnchor="middle" fill="#ffffff" fontSize="10.5" fontWeight="600">
                    Eventos: {stats.total_eventos}
                  </text>
                  {/* X labels */}
                  {['06h', '09h', '12h', '15h', '18h', '21h', '00h'].map((h, i) => (
                    <text
                      key={h}
                      x={28 + i * 76}
                      y="157"
                      fill="#8c8c94"
                      fontSize="10"
                      textAnchor="middle"
                    >
                      {h}
                    </text>
                  ))}
                </svg>
              </div>

              {/* 5. RIGHT-BOTTOM CARD: Composición de Energía + Acceso Rápido Cámara */}
              <div className="bento-card right-bottom">
                <div className="card-top-row">
                  <h2 className="card-title">Cámara & Consumo</h2>
                  <button
                    type="button"
                    className="circle-arrow"
                    onClick={() => setActiveTab('camara')}
                    title="Abrir ESP32-CAM"
                  >
                    <Camera size={15} />
                  </button>
                </div>

                <div className="donut-wrap">
                  <div className="donut-svg-box">
                    <svg width="136" height="136" viewBox="0 0 136 136">
                      <circle
                        cx="68"
                        cy="68"
                        r={radius}
                        fill="none"
                        stroke="#222225"
                        strokeWidth="12"
                      />
                      <circle
                        cx="68"
                        cy="68"
                        r={radius}
                        fill="none"
                        stroke="#f5cc4d"
                        strokeWidth="12"
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        strokeDashoffset={dashOffset}
                        transform="rotate(-90 68 68)"
                        style={{ transition: 'stroke-dashoffset 0.5s ease' }}
                      />
                    </svg>
                    <div className="donut-center">
                      <strong>{lightsPercent}%</strong>
                      <span>Luces ON</span>
                    </div>
                  </div>

                  <div className="btn-pair" style={{ width: '100%' }}>
                    <button
                      type="button"
                      className={`mini-btn ${espCam.flash ? 'gold' : 'dark'}`}
                      onClick={() =>
                        sendControl('esp32_cam', 'toggle_flash', {}, `Flash cámara ${espCam.flash ? 'OFF' : 'ON'}`)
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

          {/* ==================== TAB: ILUMINACIÓN (ESP32 #1 + ESP32 #2) ==================== */}
          {activeTab === 'iluminacion' && (
            <motion.section
              key="iluminacion"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
              style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}
            >
              <div className="floors-grid">
                {/* Piso 1 — ESP32 #1 */}
                <div className="bento-card">
                  <div className="card-top-row">
                    <div>
                      <h2 className="card-title">Piso 1 — ESP32 #1</h2>
                      <span style={{ fontSize: '0.78rem', color: '#71717a' }}>
                        IP: {devices.esp32_1?.ip_local || '10.171.215.100'} · GPIO 33 y 32
                      </span>
                    </div>
                    <div className="btn-pair">
                      <button
                        type="button"
                        className="mini-btn gold"
                        onClick={() => sendControl('esp32_1', 'all_leds', { state: true }, 'Piso 1 ON')}
                      >
                        Todos ON
                      </button>
                      <button
                        type="button"
                        className="mini-btn soft"
                        onClick={() => sendControl('esp32_1', 'all_leds', { state: false }, 'Piso 1 OFF')}
                      >
                        Todos OFF
                      </button>
                    </div>
                  </div>
                  <div className="led-control-grid">
                    <button
                      type="button"
                      className={`led-switch-btn ${esp1.l1 ? 'on' : ''}`}
                      onClick={() => sendControl('esp32_1', 'toggle_led', { led: 'l1' }, 'Piso 1 LED 1')}
                    >
                      <span>LED 1 (G33)</span>
                      <span className="led-pill-tag">{esp1.l1 ? 'ON' : 'OFF'}</span>
                    </button>
                    <button
                      type="button"
                      className={`led-switch-btn ${esp1.l2 ? 'on' : ''}`}
                      onClick={() => sendControl('esp32_1', 'toggle_led', { led: 'l2' }, 'Piso 1 LED 2')}
                    >
                      <span>LED 2 (G32)</span>
                      <span className="led-pill-tag">{esp1.l2 ? 'ON' : 'OFF'}</span>
                    </button>
                  </div>
                </div>

                {/* Pisos 2, 3 y 4 — ESP32 #2 */}
                {[2, 3, 4].map((piso) => (
                  <div key={piso} className="bento-card">
                    <div className="card-top-row">
                      <div>
                        <h2 className="card-title">Piso {piso} — ESP32 #2</h2>
                        <span style={{ fontSize: '0.78rem', color: '#71717a' }}>
                          IP: {devices.esp32_2?.ip_local || '10.171.215.239'}
                        </span>
                      </div>
                      <div className="btn-pair">
                        <button
                          type="button"
                          className="mini-btn gold"
                          onClick={() => sendControl('esp32_2', 'floor', { piso, state: true }, `Piso ${piso} ON`)}
                        >
                          Piso ON
                        </button>
                        <button
                          type="button"
                          className="mini-btn soft"
                          onClick={() => sendControl('esp32_2', 'floor', { piso, state: false }, `Piso ${piso} OFF`)}
                        >
                          Piso OFF
                        </button>
                      </div>
                    </div>
                    <div className="led-control-grid">
                      {ESP2_PIN_MAP.filter((p) => p.piso === piso).map((item) => (
                        <button
                          key={item.idx}
                          type="button"
                          className={`led-switch-btn ${esp2Leds[item.idx] ? 'on' : ''}`}
                          onClick={() =>
                            sendControl(
                              'esp32_2',
                              'toggle_led',
                              { idx: item.idx },
                              `Piso ${piso} LED ${item.num}`,
                            )
                          }
                        >
                          <span>
                            LED {item.num} (G{item.gpio})
                          </span>
                          <span className="led-pill-tag">{esp2Leds[item.idx] ? 'ON' : 'OFF'}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </motion.section>
          )}

          {/* ==================== TAB: SEGURIDAD Y ACCESO (ESP32 #1) ==================== */}
          {activeTab === 'seguridad' && (
            <motion.section
              key="seguridad"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
              className="floors-grid"
            >
              <div className="bento-card">
                <div className="card-top-row">
                  <h2 className="card-title">Cochera y Puerta Principal</h2>
                  <span className={`status-chip ${esp1.magnet ? 'success' : 'danger'}`}>
                    Magnético: {esp1.magnet ? 'CERRADO' : 'ABIERTO'}
                  </span>
                </div>
                <p style={{ fontSize: '0.84rem', color: '#52525b', marginBottom: '1rem' }}>
                  Control directo del servo de cochera (GPIO 25), buzzer de alarma (GPIO 26) y sensor magnético (GPIO 27). Cada acción queda registrada en TiDB Cloud.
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
                    onClick={() => sendControl('esp32_1', 'clear_alarm', {}, 'Alarma restablecida')}
                  >
                    <ShieldCheck size={15} /> Silenciar Alarma
                  </button>
                </div>
              </div>

              <div className="bento-card">
                <div className="card-top-row">
                  <h2 className="card-title">Pruebas de Auditoría en Base de Datos</h2>
                  <Cpu size={18} color="#71717a" />
                </div>
                <p style={{ fontSize: '0.84rem', color: '#52525b', marginBottom: '1rem' }}>
                  Último UID leído por MFRC522: <strong>{esp1.uid || 'Ninguna'}</strong>. Puedes simular eventos para validar el registro en TiDB Cloud antes de flashear la URL pública en los ESP32.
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

          {/* ==================== TAB: CÁMARA (ESP32-CAM) ==================== */}
          {activeTab === 'camara' && (
            <motion.section
              key="camara"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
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
                    <RefreshCw size={15} /> Recargar Stream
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
                      Haz clic para iniciar la vista en vivo de la ESP32-CAM ({camIp}:81)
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

          {/* ==================== TAB: EVENTOS COMPLETOS (TIDB CLOUD) ==================== */}
          {activeTab === 'eventos' && (
            <motion.section
              key="eventos"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25 }}
              className="bento-card"
            >
              <div className="card-top-row" style={{ flexWrap: 'wrap' }}>
                <h2 className="card-title">Historial Completo en TiDB Cloud</h2>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                  {['TODOS', 'ACCESO_NO_AUTORIZADO', 'ACCESO_RFID', 'COCHERA', 'ILUMINACION', 'CAMARA'].map(
                    (f) => (
                      <button
                        key={f}
                        type="button"
                        className={`mini-btn ${eventFilter === f ? 'dark' : 'soft'}`}
                        onClick={() => setEventFilter(f)}
                      >
                        {f === 'TODOS'
                          ? 'Todos'
                          : f === 'ACCESO_NO_AUTORIZADO'
                            ? 'No Autorizados'
                            : f === 'ACCESO_RFID'
                              ? 'RFID'
                              : f.charAt(0) + f.slice(1).toLowerCase()}
                      </button>
                    ),
                  )}
                </div>
              </div>

              <div className="events-table-wrap">
                <table className="events-table">
                  <thead>
                    <tr>
                      <th>Fecha y Hora</th>
                      <th>Origen</th>
                      <th>Descripción</th>
                      <th>Usuario / UID</th>
                      <th>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEvents.map((ev) => (
                      <tr key={ev.id}>
                        <td style={{ whiteSpace: 'nowrap', color: '#71717a', fontSize: '0.8rem' }}>
                          {formatFechaPeru(ev.creado_en)}
                        </td>
                        <td style={{ fontWeight: 600, fontSize: '0.8rem' }}>{ev.origen}</td>
                        <td>{ev.descripcion}</td>
                        <td style={{ fontSize: '0.8rem', color: '#52525b' }}>
                          {ev.uid_rfid ? `UID: ${ev.uid_rfid}` : ev.usuario || '—'}
                        </td>
                        <td>
                          <span className={`status-chip ${ev.severidad || 'info'}`}>
                            {getSeverityLabel(ev.tipo, ev.severidad)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
        </div>
      </div>

      {/* ==================== MODAL DE CONFIGURACIÓN DE IPs ==================== */}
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
                  placeholder="10.171.215.100"
                />
              </div>
              <div className="modal-field">
                <label htmlFor="ip2">ESP32 #2 (Iluminación Pisos 2, 3 y 4)</label>
                <input
                  id="ip2"
                  value={ipForm.esp32_2_ip}
                  onChange={(e) => setIpForm({ ...ipForm, esp32_2_ip: e.target.value })}
                  placeholder="10.171.215.239"
                />
              </div>
              <div className="modal-field">
                <label htmlFor="ipcam">ESP32-CAM (Cámara de Acceso)</label>
                <input
                  id="ipcam"
                  value={ipForm.esp32_cam_ip}
                  onChange={(e) => setIpForm({ ...ipForm, esp32_cam_ip: e.target.value })}
                  placeholder="10.171.215.2"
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

      {/* ==================== TOAST ==================== */}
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
