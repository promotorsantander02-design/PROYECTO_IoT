import mysql from 'mysql2/promise'
import bcrypt from 'bcryptjs'
import dotenv from 'dotenv'

dotenv.config()

const DB_NAME = process.env.TIDB_DATABASE || 'edificio_iot'

async function seed() {
  const connection = await mysql.createConnection({
    host: process.env.TIDB_HOST,
    port: Number(process.env.TIDB_PORT || 4000),
    user: process.env.TIDB_USER,
    password: process.env.TIDB_PASSWORD,
    ssl: {
      minVersion: 'TLSv1.2',
      rejectUnauthorized: true,
    },
  })

  try {
    console.log('Conectado a TiDB Cloud. Configurando base de datos...')

    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\``)
    await connection.query(`USE \`${DB_NAME}\``)

    await connection.query(`
      CREATE TABLE IF NOT EXISTS usuarios (
        id INT AUTO_INCREMENT PRIMARY KEY,
        usuario VARCHAR(60) NOT NULL UNIQUE,
        nombre_completo VARCHAR(120) NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        rol VARCHAR(30) NOT NULL DEFAULT 'residente',
        activo TINYINT(1) NOT NULL DEFAULT 1,
        creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `)

    const initialUsers = [
      {
        usuario: 'admin',
        nombre_completo: 'Administrador Edificio 347',
        password: 'admin123',
        rol: 'administrador',
      },
      {
        usuario: 'residente',
        nombre_completo: 'Residente Edificio 347',
        password: 'residente123',
        rol: 'residente',
      },
    ]

    for (const u of initialUsers) {
      const hash = await bcrypt.hash(u.password, 10)
      await connection.execute(
        `INSERT INTO usuarios (usuario, nombre_completo, password_hash, rol)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           nombre_completo = VALUES(nombre_completo),
           password_hash = VALUES(password_hash),
           rol = VALUES(rol)`,
        [u.usuario, u.nombre_completo, hash, u.rol],
      )
      console.log(`Usuario listo: ${u.usuario} (rol: ${u.rol})`)
    }

    const [rows] = await connection.query(
      'SELECT id, usuario, nombre_completo, rol, creado_en FROM usuarios',
    )
    console.log('\nUsuarios actuales en TiDB Cloud:')
    console.table(rows)
  } finally {
    await connection.end()
  }
}

seed().catch((err) => {
  console.error('Error al inicializar TiDB Cloud:', err.message)
  process.exit(1)
})
