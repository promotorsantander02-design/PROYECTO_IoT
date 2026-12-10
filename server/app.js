import express from 'express'
import cors from 'cors'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import nodemailer from 'nodemailer'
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

function getMailTransporter() {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) return null
  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: String(process.env.SMTP_USER).trim(),
      pass: String(process.env.SMTP_PASS).replace(/\s+/g, ''),
    },
  })
}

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

// Helper: envía petición HTTP directa a un ESP32 en red local (solo en servidor local; en Vercel retorna en 0ms)
async function forwardToEsp(url) {
  if (
    process.env.VERCEL &&
    /^http:\/\/(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.|localhost)/i.test(url)
  ) {
    return { reachable: false }
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 350)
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

// Middleware JWT con verificación en vivo de cuenta activa en TiDB Cloud
async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || ''
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
  if (!token) {
    return res.status(401).json({ message: 'Sesión no válida. Inicia sesión nuevamente.' })
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET)
    const [rows] = await pool.execute(
      'SELECT id, usuario, nombre_completo, rol, piso_asignado, activo FROM usuarios WHERE id = ? LIMIT 1',
      [decoded.id],
    )
    if (rows.length === 0 || !rows[0].activo) {
      return res.status(401).json({ message: 'Tu cuenta fue deshabilitada o eliminada por el administrador.' })
    }
    req.user = {
      id: rows[0].id,
      usuario: rows[0].usuario,
      nombre_completo: rows[0].nombre_completo,
      rol: rows[0].rol,
      piso_asignado: rows[0].piso_asignado ?? null,
    }
    next()
  } catch {
    return res.status(401).json({ message: 'Tu sesión expiró. Vuelve a iniciar sesión.' })
  }
}

function requireAdmin(req, res, next) {
  if (req.user?.rol !== 'administrador') {
    return res.status(403).json({ message: 'Acceso denegado: solo el administrador puede realizar esta acción.' })
  }
  next()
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

// Registro público deshabilitado: solo el administrador crea cuentas
app.post('/api/register', (_req, res) => {
  return res.status(403).json({
    message: 'El registro público está deshabilitado. Solicita tu acceso al administrador del edificio.',
  })
})

/* ==================== GOOGLE SIGN-IN (SOLO CORREOS AUTORIZADOS) ==================== */

app.post('/api/auth/google', async (req, res) => {
  try {
    const { credential } = req.body || {}
    if (!credential) {
      return res.status(400).json({ message: 'No se recibió la credencial de Google.' })
    }

    const googleRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`,
    )
    if (!googleRes.ok) {
      return res.status(401).json({ message: 'Token de Google inválido o expirado.' })
    }
    const gData = await googleRes.json()

    const expectedClientId = process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID
    if (expectedClientId && gData.aud !== expectedClientId) {
      return res.status(401).json({ message: 'El token de Google no corresponde a esta aplicación.' })
    }

    const email = String(gData.email || '').trim().toLowerCase()
    if (!email || gData.email_verified !== 'true') {
      return res.status(401).json({ message: 'Tu correo de Google no está verificado.' })
    }

    const [rows] = await pool.execute(
      'SELECT id, usuario, nombre_completo, email, rol, piso_asignado, activo FROM usuarios WHERE LOWER(email) = ? LIMIT 1',
      [email],
    )

    if (rows.length === 0) {
      await logEvent({
        tipo: 'ACCESO_NO_AUTORIZADO',
        origen: 'Google OAuth',
        descripcion: `Intento de ingreso con correo Google no autorizado: ${email}`,
        severidad: 'warning',
        usuario: email,
      }).catch(() => {})
      return res.status(403).json({
        message: `El correo ${email} no está autorizado. Solo los correos registrados por el administrador pueden ingresar.`,
      })
    }

    const user = rows[0]
    if (!user.activo) {
      return res.status(403).json({ message: 'Esta cuenta se encuentra deshabilitada por el administrador.' })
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
      origen: 'Google OAuth',
      descripcion: `Inicio de sesión con Google de ${user.nombre_completo} (${email})`,
      severidad: 'success',
      usuario: user.usuario,
    }).catch(() => {})

    return res.json({
      message: 'Inicio de sesión con Google exitoso.',
      token,
      user: {
        id: user.id,
        usuario: user.usuario,
        nombre_completo: user.nombre_completo,
        email: user.email,
        rol: user.rol,
        piso_asignado: user.piso_asignado ?? null,
      },
    })
  } catch (err) {
    console.error('Error en /api/auth/google:', err)
    return res.status(500).json({ message: 'Error al validar tu cuenta de Google.' })
  }
})

/* ==================== RECUPERAR CONTRASEÑA CON CÓDIGO AL CORREO ==================== */

app.post('/api/auth/forgot-password', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase()
    if (!email || !email.includes('@')) {
      return res.status(400).json({ message: 'Ingresa un correo electrónico válido.' })
    }

    const [rows] = await pool.execute(
      'SELECT id, usuario, nombre_completo, email, activo FROM usuarios WHERE LOWER(email) = ? LIMIT 1',
      [email],
    )

    if (rows.length === 0) {
      return res.status(404).json({
        message: 'Este correo no está registrado por el administrador. No tienes acceso autorizado.',
      })
    }

    const user = rows[0]
    if (!user.activo) {
      return res.status(403).json({
        message: 'Tu cuenta está deshabilitada. Comunícate con el administrador.',
      })
    }

    const transporter = getMailTransporter()
    if (!transporter) {
      return res.status(503).json({
        message: 'Falta configurar SMTP_USER y SMTP_PASS (Gmail) en las variables de entorno.',
      })
    }

    const codigo = String(Math.floor(100000 + Math.random() * 900000))
    const expiraEn = new Date(Date.now() + 15 * 60 * 1000)

    // Invalidar códigos anteriores sin usar para este correo
    await pool.execute(
      'UPDATE codigos_recuperacion SET usado = 1 WHERE LOWER(email) = ? AND usado = 0',
      [email],
    )

    await pool.execute(
      'INSERT INTO codigos_recuperacion (user_id, email, codigo, expira_en) VALUES (?, ?, ?, ?)',
      [user.id, email, codigo, expiraEn],
    )

    await transporter.sendMail({
      from: `"Edificio IoT" <${process.env.SMTP_USER}>`,
      to: email,
      subject: `Código de recuperación: ${codigo} — Edificio IoT`,
      html: `
        <div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#f6f4ef;border-radius:14px;color:#1a1b18;">
          <h2 style="margin:0 0 8px;">Recuperación de contraseña</h2>
          <p style="margin:0 0 18px;color:#555;">Hola <strong>${user.nombre_completo}</strong>, usa este código para restablecer tu contraseña en <strong>Edificio IoT</strong>:</p>
          <div style="background:#181916;color:#dfc072;font-size:32px;font-weight:700;letter-spacing:8px;text-align:center;padding:18px;border-radius:10px;margin-bottom:18px;">
            ${codigo}
          </div>
          <p style="font-size:13px;color:#666;margin:0;">Este código vence en <strong>15 minutos</strong>. Si no solicitaste este cambio, ignora este mensaje.</p>
        </div>
      `,
    })

    await logEvent({
      tipo: 'SISTEMA',
      origen: 'Seguridad',
      descripcion: `Código de recuperación enviado al correo de "${user.usuario}"`,
      severidad: 'info',
      usuario: user.usuario,
    }).catch(() => {})

    return res.json({
      ok: true,
      message: `Código de 6 dígitos enviado a ${email}. Revisa tu bandeja de entrada o spam.`,
    })
  } catch (err) {
    console.error('Error en /api/auth/forgot-password:', err)
    return res.status(500).json({ message: 'No se pudo enviar el correo de recuperación.' })
  }
})

app.post('/api/auth/verify-code', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase()
    const codigo = String(req.body?.codigo || '').trim()

    if (!email || codigo.length !== 6) {
      return res.status(400).json({ message: 'Ingresa el código de 6 dígitos.' })
    }

    const [rows] = await pool.execute(
      `SELECT id, expira_en
       FROM codigos_recuperacion
       WHERE LOWER(email) = ? AND codigo = ? AND usado = 0
       ORDER BY id DESC
       LIMIT 1`,
      [email, codigo],
    )

    if (rows.length === 0) {
      return res.status(400).json({ message: 'Código incorrecto o ya utilizado.' })
    }

    if (new Date(rows[0].expira_en) < new Date()) {
      return res.status(400).json({ message: 'El código expiró. Solicita uno nuevo.' })
    }

    return res.json({ ok: true, message: 'Código validado correctamente. Ahora define tu nueva contraseña.' })
  } catch (err) {
    console.error('Error en /api/auth/verify-code:', err)
    return res.status(500).json({ message: 'Error al validar el código.' })
  }
})

app.post('/api/auth/reset-password', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase()
    const codigo = String(req.body?.codigo || '').trim()
    const newPassword = String(req.body?.newPassword || '')

    if (!email || codigo.length !== 6 || newPassword.length < 4) {
      return res.status(400).json({
        message: 'Ingresa el correo, el código de 6 dígitos y la nueva contraseña (mín. 4 caracteres).',
      })
    }

    const [rows] = await pool.execute(
      `SELECT id, user_id, expira_en
       FROM codigos_recuperacion
       WHERE LOWER(email) = ? AND codigo = ? AND usado = 0
       ORDER BY id DESC
       LIMIT 1`,
      [email, codigo],
    )

    if (rows.length === 0) {
      return res.status(400).json({ message: 'El código ingresado es incorrecto o ya fue usado.' })
    }

    if (new Date(rows[0].expira_en) < new Date()) {
      return res.status(400).json({ message: 'El código expiró. Solicita uno nuevo.' })
    }

    const hash = await bcrypt.hash(newPassword, 10)
    await pool.execute('UPDATE usuarios SET password_hash = ? WHERE id = ?', [hash, rows[0].user_id])
    await pool.execute('UPDATE codigos_recuperacion SET usado = 1 WHERE id = ?', [rows[0].id])

    await logEvent({
      tipo: 'SISTEMA',
      origen: 'Seguridad',
      descripcion: `Contraseña restablecida mediante código de correo (${email})`,
      severidad: 'success',
      usuario: email,
    }).catch(() => {})

    return res.json({
      ok: true,
      message: '¡Contraseña actualizada correctamente! Ya puedes iniciar sesión.',
    })
  } catch (err) {
    console.error('Error en /api/auth/reset-password:', err)
    return res.status(500).json({ message: 'Error al restablecer la contraseña.' })
  }
})

/* ==================== GESTIÓN DE USUARIOS (SOLO ADMINISTRADOR) ==================== */

app.get('/api/users', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, usuario, nombre_completo, email, rol, piso_asignado, activo, creado_en FROM usuarios ORDER BY rol ASC, piso_asignado ASC, id ASC',
    )
    res.json({ users: rows })
  } catch (err) {
    console.error('Error en GET /api/users:', err)
    res.status(500).json({ message: 'No se pudo cargar la lista de usuarios.' })
  }
})

app.post('/api/users', requireAuth, requireAdmin, async (req, res) => {
  try {
    const {
      usuario,
      nombre_completo,
      email = '',
      password,
      rol = 'residente',
      piso_asignado = null,
    } = req.body || {}
    const cleanUser = String(usuario || '').trim().toLowerCase()
    const cleanName = String(nombre_completo || '').trim()
    const cleanEmail = String(email || '').trim().toLowerCase() || null
    const cleanRol = rol === 'administrador' ? 'administrador' : 'residente'
    const cleanFloor = cleanRol === 'administrador' ? null : Number(piso_asignado)

    if (cleanUser.length < 3 || !cleanName || String(password || '').length < 4) {
      return res.status(400).json({
        message: 'Completa usuario (mín. 3), nombre y contraseña (mín. 4 caracteres).',
      })
    }

    if (cleanRol === 'residente' && ![2, 3, 4].includes(cleanFloor)) {
      return res.status(400).json({
        message: 'Selecciona el departamento asignado (Piso 2, 3 o 4).',
      })
    }

    const hash = await bcrypt.hash(String(password), 10)
    const [result] = await pool.execute(
      'INSERT INTO usuarios (usuario, nombre_completo, email, password_hash, rol, piso_asignado, activo) VALUES (?, ?, ?, ?, ?, ?, 1)',
      [cleanUser, cleanName, cleanEmail, hash, cleanRol, cleanFloor],
    )

    await logEvent({
      tipo: 'SISTEMA',
      origen: 'Administración',
      descripcion: `Usuario "${cleanUser}" creado (${cleanRol === 'administrador' ? 'Administrador' : `Depto. ${cleanFloor - 1}`})`,
      severidad: 'success',
      usuario: req.user.usuario,
    }).catch(() => {})

    res.status(201).json({
      ok: true,
      user: {
        id: result.insertId,
        usuario: cleanUser,
        nombre_completo: cleanName,
        email: cleanEmail,
        rol: cleanRol,
        piso_asignado: cleanFloor,
        activo: 1,
      },
    })
  } catch (err) {
    if (err?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Ese usuario o correo ya está registrado.' })
    }
    console.error('Error en POST /api/users:', err)
    res.status(500).json({ message: 'Error al crear el usuario.' })
  }
})

app.put('/api/users/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const targetId = Number(req.params.id)
    const { usuario, nombre_completo, email = '', password = '', rol, piso_asignado } = req.body || {}

    const [existingRows] = await pool.execute(
      'SELECT id, usuario, rol FROM usuarios WHERE id = ? LIMIT 1',
      [targetId],
    )
    if (existingRows.length === 0) {
      return res.status(404).json({ message: 'Usuario no encontrado.' })
    }

    const cleanUser = String(usuario || '').trim().toLowerCase()
    const cleanName = String(nombre_completo || '').trim()
    const cleanEmail = String(email || '').trim().toLowerCase() || null
    const cleanRol = targetId === req.user.id ? 'administrador' : rol === 'administrador' ? 'administrador' : 'residente'
    const cleanFloor = cleanRol === 'administrador' ? null : Number(piso_asignado)

    if (cleanUser.length < 3 || !cleanName) {
      return res.status(400).json({ message: 'Usuario y nombre completo son obligatorios.' })
    }
    if (cleanRol === 'residente' && ![2, 3, 4].includes(cleanFloor)) {
      return res.status(400).json({ message: 'Selecciona un departamento válido (Piso 2, 3 o 4).' })
    }

    if (String(password).trim().length > 0) {
      if (String(password).trim().length < 4) {
        return res.status(400).json({ message: 'La nueva contraseña debe tener al menos 4 caracteres.' })
      }
      const hash = await bcrypt.hash(String(password).trim(), 10)
      await pool.execute(
        'UPDATE usuarios SET usuario = ?, nombre_completo = ?, email = ?, rol = ?, piso_asignado = ?, password_hash = ? WHERE id = ?',
        [cleanUser, cleanName, cleanEmail, cleanRol, cleanFloor, hash, targetId],
      )
    } else {
      await pool.execute(
        'UPDATE usuarios SET usuario = ?, nombre_completo = ?, email = ?, rol = ?, piso_asignado = ? WHERE id = ?',
        [cleanUser, cleanName, cleanEmail, cleanRol, cleanFloor, targetId],
      )
    }

    await logEvent({
      tipo: 'SISTEMA',
      origen: 'Administración',
      descripcion: `Usuario "${cleanUser}" actualizado por el administrador`,
      severidad: 'info',
      usuario: req.user.usuario,
    }).catch(() => {})

    res.json({ ok: true })
  } catch (err) {
    if (err?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Ese usuario o correo ya pertenece a otra cuenta.' })
    }
    console.error('Error en PUT /api/users/:id:', err)
    res.status(500).json({ message: 'Error al actualizar el usuario.' })
  }
})

app.patch('/api/users/:id/status', requireAuth, requireAdmin, async (req, res) => {
  try {
    const targetId = Number(req.params.id)
    const activo = req.body?.activo ? 1 : 0
    if (targetId === req.user.id) {
      return res.status(400).json({ message: 'No puedes deshabilitar tu propia cuenta de administrador.' })
    }

    const [rows] = await pool.execute('SELECT usuario FROM usuarios WHERE id = ? LIMIT 1', [targetId])
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Usuario no encontrado.' })
    }

    await pool.execute('UPDATE usuarios SET activo = ? WHERE id = ?', [activo, targetId])

    await logEvent({
      tipo: 'SISTEMA',
      origen: 'Administración',
      descripcion: `Acceso de "${rows[0].usuario}" ${activo ? 'HABILITADO' : 'DESHABILITADO'}`,
      severidad: activo ? 'success' : 'warning',
      usuario: req.user.usuario,
    }).catch(() => {})

    res.json({ ok: true, id: targetId, activo })
  } catch (err) {
    console.error('Error en PATCH /api/users/:id/status:', err)
    res.status(500).json({ message: 'Error actualizando el estado del usuario.' })
  }
})

app.delete('/api/users/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const targetId = Number(req.params.id)
    if (targetId === req.user.id) {
      return res.status(400).json({ message: 'No puedes eliminar tu propia cuenta de administrador.' })
    }

    const [rows] = await pool.execute('SELECT usuario FROM usuarios WHERE id = ? LIMIT 1', [targetId])
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Usuario no encontrado.' })
    }

    await pool.execute('DELETE FROM usuarios WHERE id = ?', [targetId])

    await logEvent({
      tipo: 'SISTEMA',
      origen: 'Administración',
      descripcion: `Usuario "${rows[0].usuario}" eliminado permanentemente`,
      severidad: 'danger',
      usuario: req.user.usuario,
    }).catch(() => {})

    res.json({ ok: true, id: targetId })
  } catch (err) {
    console.error('Error en DELETE /api/users/:id:', err)
    res.status(500).json({ message: 'Error eliminando el usuario.' })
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
        const roomName = led === 'l1' ? 'Cochera' : 'Entrada principal'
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
          descripcion: `Puerta de Cochera ${open ? 'CERRADA' : 'ABIERTA'} desde el panel`,
          severidad: open ? 'info' : 'success',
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
        const uid = params.uid || 'B3:9F:51:25'
        current.uid = uid
        current.alarma = false
        await logEvent({
          tipo: 'ACCESO_RFID',
          origen: 'Puerta Principal',
          descripcion: `Acceso permitido en puerta principal con tarjeta RFID (${uid})`,
          severidad: 'success',
          usuario: actor,
          uid_rfid: uid,
        })
      }

      const queuePayload =
        action === 'toggle_led'
          ? { led: params.led === 'l2' ? 'l2' : 'l1', state: current[params.led === 'l2' ? 'l2' : 'l1'] }
          : params
      await Promise.all([
        pool.execute('UPDATE dispositivos_estado SET estado_json = ? WHERE device_id = ?', [
          JSON.stringify(current),
          'esp32_1',
        ]),
        pool.execute(
          'INSERT INTO comandos_pendientes (device_id, accion, payload_json) VALUES (?, ?, ?)',
          ['esp32_1', action, JSON.stringify(queuePayload)],
        ),
      ])
    } else if (device === 'esp32_2') {
      const current = devices.esp32_2?.estado || { leds: new Array(12).fill(false) }
      if (!Array.isArray(current.leds) || current.leds.length !== 12) {
        current.leds = new Array(12).fill(false)
      }
      const ip = devices.esp32_2?.ip_local

      if (action === 'toggle_led') {
        const idx = Number(params.idx)
        const roomNamesByIdx = [
          'Sala', 'Dormitorio', 'Cocina', 'Baño', // Depto. 1 (Piso 2)
          'Dormitorio', 'Sala', 'Cocina', 'Baño', // Depto. 2 (Piso 3)
          'Cocina', 'Sala', 'Baño', 'Dormitorio', // Depto. 3 (Piso 4)
        ]
        if (idx >= 0 && idx < 12) {
          current.leds[idx] = !current.leds[idx]
          const piso = Math.floor(idx / 4) + 2
          const depto = piso - 1
          const room = roomNamesByIdx[idx]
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

      const queuePayload2 =
        action === 'toggle_led'
          ? { idx: Number(params.idx), state: Boolean(current.leds[Number(params.idx)]) }
          : params
      await Promise.all([
        pool.execute('UPDATE dispositivos_estado SET estado_json = ? WHERE device_id = ?', [
          JSON.stringify(current),
          'esp32_2',
        ]),
        pool.execute(
          'INSERT INTO comandos_pendientes (device_id, accion, payload_json) VALUES (?, ?, ?)',
          ['esp32_2', action, JSON.stringify(queuePayload2)],
        ),
      ])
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

      await Promise.all([
        pool.execute('UPDATE dispositivos_estado SET estado_json = ? WHERE device_id = ?', [
          JSON.stringify(current),
          'esp32_cam',
        ]),
        pool.execute(
          'INSERT INTO comandos_pendientes (device_id, accion, payload_json) VALUES (?, ?, ?)',
          ['esp32_cam', action, JSON.stringify({ state: current.flash })],
        ),
      ])
    }

    const [updatedDevices, [events]] = await Promise.all([
      getDevicesMap(),
      pool.query(
        `SELECT id, tipo, origen, descripcion, severidad, usuario, uid_rfid, creado_en
         FROM eventos_iot
         ORDER BY id DESC
         LIMIT 40`,
      ),
    ])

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

// Los ESP32 consultan comandos pendientes desde cualquier red con internet (JSON o texto plano ligero)
app.get('/api/iot/commands', async (req, res) => {
  try {
    const device = String(req.query.device || '')
    const format = String(req.query.format || 'json')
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

    if (format === 'plain') {
      const lines = rows.map((r) => {
        const p = JSON.parse(r.payload_json || '{}')
        if (r.accion === 'toggle_led' && p.led) {
          return p.state !== undefined ? `set_led:${p.led}:${p.state ? 1 : 0}` : `toggle_led:${p.led}`
        }
        if (r.accion === 'toggle_led' && p.idx !== undefined) {
          return p.state !== undefined ? `set_led:${p.idx}:${p.state ? 1 : 0}` : `toggle_led:${p.idx}`
        }
        if (r.accion === 'all_leds') return `all_leds:${p.state ? 1 : 0}`
        if (r.accion === 'cochera') return `cochera:${p.open ? 1 : 0}`
        if (r.accion === 'floor') return `floor:${p.piso}:${p.state ? 1 : 0}`
        if (r.accion === 'toggle_flash' && p.state !== undefined) return `flash:${p.state ? 1 : 0}`
        return r.accion
      })
      res.setHeader('Content-Type', 'text/plain; charset=utf-8')
      return res.send(lines.join('\n'))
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

/* ==================== STREAMING GLOBAL ESP32-CAM (CUALQUIER INTERNET) ==================== */

let camTableReady = false
async function ensureCamTable() {
  if (camTableReady) return
  await pool.query(`
    CREATE TABLE IF NOT EXISTS camara_frames (
      id INT PRIMARY KEY,
      frame_b64 MEDIUMTEXT NOT NULL,
      actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `)
  camTableReady = true
}

// ESP32-CAM sube cada frame JPEG directo a la nube y recibe comando de Flash en la misma respuesta
app.post(
  '/api/iot/cam-frame',
  express.raw({ type: ['image/jpeg', 'application/octet-stream'], limit: '1mb' }),
  async (req, res) => {
    try {
      const buf = req.body
      if (!Buffer.isBuffer(buf) || buf.length < 100) {
        return res.status(400).send('Frame invalido')
      }
      await ensureCamTable()
      const b64 = buf.toString('base64')

      const [, [cmdRows]] = await Promise.all([
        pool.execute(
          `INSERT INTO camara_frames (id, frame_b64) VALUES (1, ?)
           ON DUPLICATE KEY UPDATE frame_b64 = VALUES(frame_b64)`,
          [b64],
        ),
        pool.execute(
          `SELECT id, accion, payload_json
           FROM comandos_pendientes
           WHERE device_id = 'esp32_cam' AND ejecutado = 0
           ORDER BY id ASC
           LIMIT 5`,
        ),
      ])

      let replyCmd = 'ok'
      if (cmdRows.length > 0) {
        const ids = cmdRows.map((r) => r.id)
        await pool.query(
          `UPDATE comandos_pendientes SET ejecutado = 1 WHERE id IN (${ids.map(() => '?').join(',')})`,
          ids,
        )
        const last = cmdRows[cmdRows.length - 1]
        const p = JSON.parse(last.payload_json || '{}')
        if (last.accion === 'toggle_flash' && p.state !== undefined) {
          replyCmd = `flash:${p.state ? 1 : 0}`
        }
      }

      res.setHeader('Content-Type', 'text/plain; charset=utf-8')
      return res.send(replyCmd)
    } catch (err) {
      console.error('Error en POST /api/iot/cam-frame:', err)
      return res.status(500).send('error')
    }
  },
)

// Cualquier usuario (Admin o Residente desde 4G/5G/WiFi) visualiza el último frame en vivo por HTTPS
app.get('/api/iot/cam-frame', async (_req, res) => {
  try {
    await ensureCamTable()
    const [rows] = await pool.query(
      'SELECT frame_b64, actualizado_en FROM camara_frames WHERE id = 1 LIMIT 1',
    )
    if (rows.length === 0 || !rows[0].frame_b64) {
      return res.status(404).json({ message: 'Sin señal de cámara en la nube todavía.' })
    }
    const imgBuf = Buffer.from(rows[0].frame_b64, 'base64')
    res.setHeader('Content-Type', 'image/jpeg')
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
    return res.send(imgBuf)
  } catch (err) {
    console.error('Error en GET /api/iot/cam-frame:', err)
    return res.status(500).json({ message: 'Error leyendo imagen de cámara.' })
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
