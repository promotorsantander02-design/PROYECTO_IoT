import express from 'express'
import cors from 'cors'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import dotenv from 'dotenv'
import pool from './db.js'

dotenv.config()

const app = express()
const PORT = Number(process.env.PORT || 3001)
const JWT_SECRET = process.env.JWT_SECRET || 'edificio_iot_peru_clave_secreta_2026'

app.use(cors())
app.use(express.json())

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
      'SELECT id, usuario, nombre_completo, password_hash, rol, activo FROM usuarios WHERE usuario = ? LIMIT 1',
      [String(usuario).trim()],
    )

    if (rows.length === 0) {
      return res.status(401).json({ message: 'Usuario o contraseña incorrectos.' })
    }

    const user = rows[0]

    if (!user.activo) {
      return res.status(403).json({ message: 'Esta cuenta se encuentra desactivada.' })
    }

    const isMatch = await bcrypt.compare(String(password), user.password_hash)
    if (!isMatch) {
      return res.status(401).json({ message: 'Usuario o contraseña incorrectos.' })
    }

    const token = jwt.sign(
      { id: user.id, usuario: user.usuario, rol: user.rol },
      JWT_SECRET,
      { expiresIn: '12h' },
    )

    return res.json({
      message: 'Inicio de sesión exitoso.',
      token,
      user: {
        id: user.id,
        usuario: user.usuario,
        nombre_completo: user.nombre_completo,
        rol: user.rol,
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

app.listen(PORT, () => {
  console.log(`Backend IoT escuchando en http://localhost:${PORT}`)
})
