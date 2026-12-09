import express from 'express'
import cors from 'cors'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import dotenv from 'dotenv'
import path from 'path'
import { fileURLToPath } from 'url'
import fs from 'fs'
import pool from './db.js'

dotenv.config()

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const app = express()
const PORT = Number(process.env.PORT || 3001)
const JWT_SECRET = process.env.JWT_SECRET || 'edificio_iot_peru_clave_secreta_2026'

app.use(cors())
app.use(express.json())

// Helper: registra un evento en TiDB Cloud
async function logEvent({
  tipo,
  origen,
  descripcion,
  severidad = 'info',
  usuario = null,
  uid_rfid = null,
}) {
  await pool.execute(
    `INSERT INTO eventos_iot (tipo, origen, descripcion, severidad, usuario, uid_rfid)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [tipo, origen, descripcion, severidad, usuario, uid_rfid],
  )
}

// Helper: envía petición HTTP directa a un ESP32 en red local (timeout corto para no bloquear)
async function forwardToEsp(url) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 1300)
  try {
    const res = await fetch(url, { signal: controller.signal })
    return { reachable: res.ok, status: res.status }
  } catch {
    return { reachable: false }
  } finally {
    clearTimeout(timer)
  }
}

// Helper: obtiene los 3 dispositivos desde TiDB Cloud
async function getDevicesMap() {
  const [rows] = await pool.query(
    'SELECT device_id, nombre, ip_local, estado_json, online, actualizado_en FROM dispositivos_estado',
  )
  const map = {}
  for (const r of rows) {
    let parsed = {}
    try {
      parsed = JSON.parse(r.estado_json || '{}')
    } catch {
      parsed = {}
    }
    map[r.device_id] = {
      device_id: r.device_id,
      nombre: r.nombre,
      ip_local: r.ip_local,
      online: Boolean(r.online),
      actualizado_en: r.actualizado_en,
      estado: parsed,
    }
  }
  return map
}

// Middleware JWT opcional/obligatorio para acciones del dashboard
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || ''
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
  if (!token) {
    return res.status(401).json({ message: 'Sesión no válida. Inicia sesión nuevamente.' })
  }
  try {
    req.user = jwt.verify(token, JWT_SECRET)
    next()
  } catch {
    return res.status(401).json({ message: 'Tu sesión expiró. Vuelve a iniciar sesión.' })
  }
}

/* ==================== HEALTH & AUTH ==================== */

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1')
    res.json({ ok: true, database: process.env.TIDB_DATABASE || 'edificio_iot' })
  } catch (err) {
    res.status(500).json({ ok: false, message: 'Error de conexión con TiDB Cloud', error: err.message })
  }
})

app.post('/api/login', async (req, res) => {
  try {
    const { usuario, password } = req.body || {}
    if (!usuario || !password) {
      return res.status(400).json({ message: 'Ingresa tu usuario y contraseña.' })
    }

    const [rows] = await pool.execute(
      'SELECT id, usuario, nombre_completo, password_hash, rol, piso_asignado, activo FROM usuarios WHERE usuario = ? LIMIT 1',
      [String(usuario).trim()],
    )

    if (rows.length === 0) {
      await logEvent({
        tipo: 'ACCESO_NO_AUTORIZADO',
        origen: 'DASHBOARD',
        descripcion: `Intento de acceso fallido con usuario inexistente "${String(usuario).trim()}"`,
        severidad: 'warning',
        usuario: String(usuario).trim(),
      }).catch(() => {})
      return res.status(401).json({ message: 'Usuario o contraseña incorrectos.' })
    }

    const user = rows[0]
    if (!user.activo) {
      return res.status(403).json({ message: 'Esta cuenta se encuentra desactivada.' })
    }

    const isMatch = await bcrypt.compare(String(password), user.password_hash)
    if (!isMatch) {
      await logEvent({
        tipo: 'ACCESO_NO_AUTORIZADO',
        origen: 'DASHBOARD',
        descripcion: `Contraseña incorrecta para el usuario "${user.usuario}"`,
        severidad: 'warning',
        usuario: user.usuario,
      }).catch(() => {})
      return res.status(401).json({ message: 'Usuario o contraseña incorrectos.' })
    }

    const token = jwt.sign(
      {
        id: user.id,
        usuario: user.usuario,
        rol: user.rol,
        nombre_completo: user.nombre_completo,
        piso_asignado: user.piso_asignado ?? null,
      },
      JWT_SECRET,
      { expiresIn: '24h' },
    )

    await logEvent({
      tipo: 'SISTEMA',
      origen: 'DASHBOARD',
      descripcion: `Inicio de sesión exitoso de ${user.nombre_completo}`,
      severidad: 'success',
      usuario: user.usuario,
    }).catch(() => {})

    return res.json({
      message: 'Inicio de sesión exitoso.',
      token,
      user: {
        id: user.id,
        usuario: user.usuario,
        nombre_completo: user.nombre_completo,
        rol: user.rol,
        piso_asignado: user.piso_asignado ?? null,
      },
    })
  } catch (err) {
    console.error('Error en /api/login:', err)
    return res.status(500).json({ message: 'Error interno al iniciar sesión.' })
  }
})

app.post('/api/register', async (req, res) => {
  try {
    const { usuario, password, nombre_completo } = req.body || {}
    if (!usuario || !password || !nombre_completo) {
      return res.status(400).json({ message: 'Completa todos los campos obligatorios.' })
    }

    const cleanUser = String(usuario).trim().toLowerCase()
    if (cleanUser.length < 3) {
      return res.status(400).json({ message: 'El usuario debe tener al menos 3 caracteres.' })
    }
    if (String(password).length < 4) {
      return res.status(400).json({ message: 'La contraseña debe tener al menos 4 caracteres.' })
    }

    const hash = await bcrypt.hash(String(password), 10)
    const [result] = await pool.execute(
      'INSERT INTO usuarios (usuario, nombre_completo, password_hash, rol) VALUES (?, ?, ?, ?)',
      [cleanUser, String(nombre_completo).trim(), hash, 'residente'],
    )

    await logEvent({
      tipo: 'SISTEMA',
      origen: 'DASHBOARD',
      descripcion: `Nuevo usuario registrado: ${cleanUser}`,
      severidad: 'info',
      usuario: cleanUser,
    }).catch(() => {})

    return res.status(201).json({
      message: 'Usuario registrado correctamente.',
      user: {
        id: result.insertId,
        usuario: cleanUser,
        nombre_completo: String(nombre_completo).trim(),
        rol: 'residente',
      },
    })
  } catch (err) {
    if (err?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Ese nombre de usuario ya está registrado.' })
    }
    console.error('Error en /api/register:', err)
    return res.status(500).json({ message: 'Error interno al registrar el usuario.' })
  }
})

/* ==================== IOT STATE & EVENTS ==================== */

app.get('/api/iot/state', requireAuth, async (req, res) => {
  try {
    const isAdmin = req.user?.rol === 'administrador'
    const assignedFloor = req.user?.piso_asignado ? Number(req.user.piso_asignado) : null
    const devices = await getDevicesMap()

    // Para residentes, ocultar el estado de los LEDs de departamentos ajenos
    if (!isAdmin && assignedFloor && devices.esp32_2?.estado?.leds) {
      const maskedLeds = devices.esp32_2.estado.leds.map((val, idx) => {
        const piso = Math.floor(idx / 4) + 2
        return piso === assignedFloor ? val : false
      })
      devices.esp32_2 = {
        ...devices.esp32_2,
        estado: { ...devices.esp32_2.estado, leds: maskedLeds },
      }
    }

    const [rawEvents] = await pool.query(
      `SELECT id, tipo, origen, descripcion, severidad, usuario, uid_rfid, creado_en
       FROM eventos_iot
       ORDER BY id DESC
       LIMIT 60`,
    )

    // Filtrar eventos de otros departamentos si es residente
    const events = isAdmin
      ? rawEvents.slice(0, 40)
      : rawEvents
          .filter((ev) => {
            if (!assignedFloor) return true
            const myDepto = `Depto. ${assignedFloor - 1}`
            const otherDeptos = [1, 2, 3]
              .filter((d) => d !== assignedFloor - 1)
              .map((d) => `Depto. ${d}`)
            const text = `${ev.origen || ''} ${ev.descripcion || ''}`
            if (otherDeptos.some((tag) => text.includes(tag))) return false
            const otherFloors = [2, 3, 4]
              .filter((p) => p !== assignedFloor)
              .map((p) => `Piso ${p}`)
            if (otherFloors.some((tag) => text.includes(tag))) return false
            if (ev.tipo === 'SISTEMA' && ev.usuario && ev.usuario !== req.user.usuario) return false
            return true || text.includes(myDepto)
          })
          .slice(0, 40)

    const [[counts]] = await pool.query(`
      SELECT
        COUNT(*) AS total_eventos,
        SUM(CASE WHEN tipo = 'ACCESO_RFID' THEN 1 ELSE 0 END) AS total_rfid,
        SUM(CASE WHEN tipo = 'ACCESO_NO_AUTORIZADO' OR severidad = 'danger' THEN 1 ELSE 0 END) AS total_alertas
      FROM eventos_iot
    `)

    res.json({
      devices,
      events,
      stats: {
        total_eventos: Number(counts.total_eventos || 0),
        total_rfid: Number(counts.total_rfid || 0),
        total_alertas: Number(counts.total_alertas || 0),
      },
    })
  } catch (err) {
    console.error('Error en /api/iot/state:', err)
    res.status(500).json({ message: 'Error al consultar el estado IoT en TiDB Cloud.' })
  }
})

app.post('/api/iot/control', requireAuth, async (req, res) => {
  try {
    const { device, action, params = {} } = req.body || {}
    const actor = req.user?.usuario || 'dashboard'
    const isAdmin = req.user?.rol === 'administrador'
    const assignedFloor = req.user?.piso_asignado ? Number(req.user.piso_asignado) : null

    // Validación estricta de permisos por rol y piso asignado
    if (!isAdmin) {
      if (device === 'esp32_2') {
        if (!assignedFloor) {
          return res.status(403).json({ message: 'No tienes un departamento asignado.' })
        }
        if (action === 'all_leds') {
          return res.status(403).json({
            message: 'Solo el administrador puede controlar todos los departamentos.',
          })
        }
        if (action === 'floor' && Number(params.piso) !== assignedFloor) {
          return res.status(403).json({
            message: `Acceso denegado: solo puedes controlar tu Departamento ${assignedFloor - 1} (Piso ${assignedFloor}).`,
          })
        }
        if (action === 'toggle_led') {
          const targetFloor = Math.floor(Number(params.idx) / 4) + 2
          if (targetFloor !== assignedFloor) {
            return res.status(403).json({
              message: `Acceso denegado: solo puedes controlar las luces de tu Departamento ${assignedFloor - 1}.`,
            })
          }
        }
      }
      if (device === 'esp32_1' && (action === 'simulate_unauthorized' || action === 'simulate_rfid')) {
        return res.status(403).json({ message: 'Solo el administrador puede ejecutar simulaciones.' })
      }
    }

    const devices = await getDevicesMap()

    let hardwareSync = { reachable: false }

    if (device === 'esp32_1') {
      const current = devices.esp32_1?.estado || {
        l1: false,
        l2: false,
        cochera: false,
        magnet: true,
        alarma: false,
        uid: 'Ninguna',
      }
      const ip = devices.esp32_1?.ip_local

      if (action === 'toggle_led') {
        const led = params.led === 'l2' ? 'l2' : 'l1'
        const roomName = led === 'l1' ? 'Entrada Principal' : 'Cochera'
        current[led] = !current[led]
        if (ip) hardwareSync = await forwardToEsp(`http://${ip}/toggle?led=${led}`)
        await logEvent({
          tipo: 'ILUMINACION',
          origen: 'Piso 1',
          descripcion: `Luz ${roomName} (Piso 1) → ${current[led] ? 'ENCENDIDA' : 'APAGADA'}`,
          severidad: 'info',
          usuario: actor,
        })
      } else if (action === 'all_leds') {
        const state = Boolean(params.state)
        current.l1 = state
        current.l2 = state
        if (ip) hardwareSync = await forwardToEsp(`http://${ip}/all?state=${state ? 1 : 0}`)
        await logEvent({
          tipo: 'ILUMINACION',
          origen: 'Piso 1',
          descripcion: `Piso 1 (Entrada y Cochera) → ${state ? 'ENCENDIDAS' : 'APAGADAS'}`,
          severidad: 'info',
          usuario: actor,
        })
      } else if (action === 'cochera') {
        const open = Boolean(params.open)
        current.cochera = open
        if (ip) hardwareSync = await forwardToEsp(`http://${ip}/cochera?open=${open ? 1 : 0}`)
        await logEvent({
          tipo: 'COCHERA',
          origen: 'Cochera',
          descripcion: `Puerta de Cochera ${open ? 'ABIERTA' : 'CERRADA'} desde el panel`,
          severidad: open ? 'success' : 'info',
          usuario: actor,
        })
      } else if (action === 'beep') {
        if (ip) hardwareSync = await forwardToEsp(`http://${ip}/beep`)
        await logEvent({
          tipo: 'ALARMA',
          origen: 'Seguridad',
          descripcion: 'Prueba de alarma sonora (buzzer) ejecutada',
          severidad: 'warning',
          usuario: actor,
        })
      } else if (action === 'simulate_unauthorized') {
        current.magnet = false
        current.alarma = true
        await logEvent({
          tipo: 'ACCESO_NO_AUTORIZADO',
          origen: 'Puerta Principal',
          descripcion: '¡ALERTA! Apertura de puerta sin tarjeta RFID — Alarma activada',
          severidad: 'danger',
          usuario: actor,
        })
      } else if (action === 'clear_alarm') {
        current.magnet = true
        current.alarma = false
        await logEvent({
          tipo: 'ALARMA',
          origen: 'Seguridad',
          descripcion: 'Alarma silenciada y puerta principal marcada como cerrada',
          severidad: 'success',
          usuario: actor,
        })
      } else if (action === 'simulate_rfid') {
        const uid = params.uid || 'E7:3B:91:4A'
        current.uid = uid
        current.cochera = true
        current.alarma = false
        await logEvent({
          tipo: 'ACCESO_RFID',
          origen: 'Puerta Principal',
          descripcion: `Acceso permitido con tarjeta RFID (${uid})`,
          severidad: 'success',
          usuario: actor,
          uid_rfid: uid,
        })
      }

      await pool.execute(
        'UPDATE dispositivos_estado SET estado_json = ? WHERE device_id = ?',
        [JSON.stringify(current), 'esp32_1'],
      )
      await pool.execute(
        'INSERT INTO comandos_pendientes (device_id, accion, payload_json) VALUES (?, ?, ?)',
        ['esp32_1', action, JSON.stringify(params)],
      )
    } else if (device === 'esp32_2') {
      const current = devices.esp32_2?.estado || { leds: new Array(12).fill(false) }
      if (!Array.isArray(current.leds) || current.leds.length !== 12) {
        current.leds = new Array(12).fill(false)
      }
      const ip = devices.esp32_2?.ip_local

      if (action === 'toggle_led') {
        const idx = Number(params.idx)
        const roomNames = ['Sala', 'Cocina', 'Dormitorio', 'Baño']
        if (idx >= 0 && idx < 12) {
          current.leds[idx] = !current.leds[idx]
          const piso = Math.floor(idx / 4) + 2
          const depto = piso - 1
          const room = roomNames[idx % 4]
          if (ip) {
            hardwareSync = await forwardToEsp(
              `http://${ip}/led?idx=${idx}&state=${current.leds[idx] ? 1 : 0}`,
            )
          }
          await logEvent({
            tipo: 'ILUMINACION',
            origen: `Depto. ${depto}`,
            descripcion: `Depto. ${depto} (Piso ${piso}) — ${room} → ${current.leds[idx] ? 'ENCENDIDA' : 'APAGADA'}`,
            severidad: 'info',
            usuario: actor,
          })
        }
      } else if (action === 'floor') {
        const piso = Number(params.piso)
        const depto = piso - 1
        const state = Boolean(params.state)
        const start = (piso - 2) * 4
        if (start >= 0 && start <= 8) {
          for (let i = start; i < start + 4; i++) current.leds[i] = state
          if (ip) {
            hardwareSync = await forwardToEsp(
              `http://${ip}/floor?piso=${piso}&state=${state ? 1 : 0}`,
            )
          }
          await logEvent({
            tipo: 'ILUMINACION',
            origen: `Depto. ${depto}`,
            descripcion: `Depto. ${depto} (Piso ${piso}) completo → ${state ? 'ENCENDIDO' : 'APAGADO'}`,
            severidad: 'info',
            usuario: actor,
          })
        }
      } else if (action === 'all_leds') {
        const state = Boolean(params.state)
        current.leds = new Array(12).fill(state)
        if (ip) hardwareSync = await forwardToEsp(`http://${ip}/all?state=${state ? 1 : 0}`)
        await logEvent({
          tipo: 'ILUMINACION',
          origen: 'Departamentos',
          descripcion: `Departamentos 1, 2 y 3 — Todas las luces ${state ? 'ENCENDIDAS' : 'APAGADAS'}`,
          severidad: 'info',
          usuario: actor,
        })
      }

      await pool.execute(
        'UPDATE dispositivos_estado SET estado_json = ? WHERE device_id = ?',
        [JSON.stringify(current), 'esp32_2'],
      )
      await pool.execute(
        'INSERT INTO comandos_pendientes (device_id, accion, payload_json) VALUES (?, ?, ?)',
        ['esp32_2', action, JSON.stringify(params)],
      )
    } else if (device === 'esp32_cam') {
      const current = devices.esp32_cam?.estado || { flash: false, stream_port: 81 }
      const ip = devices.esp32_cam?.ip_local

      if (action === 'toggle_flash') {
        current.flash = !current.flash
        if (ip) hardwareSync = await forwardToEsp(`http://${ip}/flash`)
        await logEvent({
          tipo: 'CAMARA',
          origen: 'ESP32_CAM',
          descripcion: `Flash LED de cámara (GPIO 4) → ${current.flash ? 'ENCENDIDO' : 'APAGADO'}`,
          severidad: 'info',
          usuario: actor,
        })
      }

      await pool.execute(
        'UPDATE dispositivos_estado SET estado_json = ? WHERE device_id = ?',
        [JSON.stringify(current), 'esp32_cam'],
      )
      await pool.execute(
        'INSERT INTO comandos_pendientes (device_id, accion, payload_json) VALUES (?, ?, ?)',
        ['esp32_cam', action, JSON.stringify(params)],
      )
    }

    const updatedDevices = await getDevicesMap()
    const [events] = await pool.query(
      `SELECT id, tipo, origen, descripcion, severidad, usuario, uid_rfid, creado_en
       FROM eventos_iot
       ORDER BY id DESC
       LIMIT 40`,
    )

    res.json({
      ok: true,
      hardware_synced: hardwareSync.reachable,
      devices: updatedDevices,
      events,
    })
  } catch (err) {
    console.error('Error en /api/iot/control:', err)
    res.status(500).json({ message: 'Error ejecutando el comando IoT.' })
  }
})

app.post('/api/iot/config', requireAuth, async (req, res) => {
  try {
    if (req.user?.rol !== 'administrador') {
      return res.status(403).json({ message: 'Solo el administrador puede cambiar las IPs de los dispositivos.' })
    }
    const { esp32_1_ip, esp32_2_ip, esp32_cam_ip } = req.body || {}
    if (esp32_1_ip) {
      await pool.execute('UPDATE dispositivos_estado SET ip_local = ? WHERE device_id = ?', [
        String(esp32_1_ip).trim(),
        'esp32_1',
      ])
    }
    if (esp32_2_ip) {
      await pool.execute('UPDATE dispositivos_estado SET ip_local = ? WHERE device_id = ?', [
        String(esp32_2_ip).trim(),
        'esp32_2',
      ])
    }
    if (esp32_cam_ip) {
      await pool.execute('UPDATE dispositivos_estado SET ip_local = ? WHERE device_id = ?', [
        String(esp32_cam_ip).trim(),
        'esp32_cam',
      ])
    }

    await logEvent({
      tipo: 'SISTEMA',
      origen: 'DASHBOARD',
      descripcion: 'Direcciones IP de nodos ESP32 actualizadas en base de datos',
      severidad: 'info',
      usuario: req.user?.usuario || 'admin',
    })

    const devices = await getDevicesMap()
    res.json({ ok: true, devices })
  } catch (err) {
    console.error('Error en /api/iot/config:', err)
    res.status(500).json({ message: 'No se pudo guardar la configuración de IPs.' })
  }
})

/* ==================== HARDWARE ENDPOINTS (PARA ESP32 DESPLEGADO) ==================== */

// Los ESP32 pueden enviar eventos (RFID, sensor magnético, alarma) directo a la nube
app.post('/api/iot/telemetry', async (req, res) => {
  try {
    const { device_id, estado, evento } = req.body || {}
    if (!device_id) {
      return res.status(400).json({ message: 'Falta device_id.' })
    }

    if (estado) {
      await pool.execute(
        'UPDATE dispositivos_estado SET estado_json = ?, online = 1 WHERE device_id = ?',
        [JSON.stringify(estado), device_id],
      )
    }

    if (evento?.descripcion) {
      await logEvent({
        tipo: evento.tipo || 'SISTEMA',
        origen: device_id.toUpperCase(),
        descripcion: evento.descripcion,
        severidad: evento.severidad || 'info',
        uid_rfid: evento.uid_rfid || null,
      })
    }

    res.json({ ok: true })
  } catch (err) {
    console.error('Error en /api/iot/telemetry:', err)
    res.status(500).json({ message: 'Error registrando telemetría.' })
  }
})

// Los ESP32 pueden consultar comandos pendientes cuando están desplegados en internet
app.get('/api/iot/commands', async (req, res) => {
  try {
    const device = String(req.query.device || '')
    if (!device) return res.status(400).json({ message: 'Falta parámetro device.' })

    const [rows] = await pool.execute(
      `SELECT id, accion, payload_json, creado_en
       FROM comandos_pendientes
       WHERE device_id = ? AND ejecutado = 0
       ORDER BY id ASC
       LIMIT 10`,
      [device],
    )

    if (rows.length > 0) {
      const ids = rows.map((r) => r.id)
      await pool.query(
        `UPDATE comandos_pendientes SET ejecutado = 1 WHERE id IN (${ids.map(() => '?').join(',')})`,
        ids,
      )
    }

    res.json({
      commands: rows.map((r) => ({
        id: r.id,
        accion: r.accion,
        payload: JSON.parse(r.payload_json || '{}'),
      })),
    })
  } catch (err) {
    console.error('Error en /api/iot/commands:', err)
    res.status(500).json({ message: 'Error leyendo comandos pendientes.' })
  }
})

/* ==================== SERVIR FRONTEND EN PRODUCCIÓN (NO VERCEL) ==================== */

const distDir = path.resolve(__dirname, '..', 'dist')
if (!process.env.VERCEL && fs.existsSync(distDir)) {
  app.use(express.static(distDir))
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) return next()
    res.sendFile(path.join(distDir, 'index.html'))
  })
}

export default app
