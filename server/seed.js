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

    // 1. Tabla de usuarios (con email autorizado y piso_asignado)
    await connection.query(`
      CREATE TABLE IF NOT EXISTS usuarios (
        id INT AUTO_INCREMENT PRIMARY KEY,
        usuario VARCHAR(60) NOT NULL UNIQUE,
        nombre_completo VARCHAR(120) NOT NULL,
        email VARCHAR(160) UNIQUE DEFAULT NULL,
        password_hash VARCHAR(255) NOT NULL,
        rol VARCHAR(30) NOT NULL DEFAULT 'residente',
        piso_asignado INT DEFAULT NULL,
        activo TINYINT(1) NOT NULL DEFAULT 1,
        creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `)

    // Asegurar columnas nuevas si la tabla ya existía antes
    const [colsPiso] = await connection.query(`SHOW COLUMNS FROM usuarios LIKE 'piso_asignado'`)
    if (colsPiso.length === 0) {
      await connection.query(`ALTER TABLE usuarios ADD COLUMN piso_asignado INT DEFAULT NULL AFTER rol`)
    }
    const [colsEmail] = await connection.query(`SHOW COLUMNS FROM usuarios LIKE 'email'`)
    if (colsEmail.length === 0) {
      await connection.query(`ALTER TABLE usuarios ADD COLUMN email VARCHAR(160) DEFAULT NULL AFTER nombre_completo`)
      await connection.query(`ALTER TABLE usuarios ADD UNIQUE INDEX idx_usuarios_email (email)`)
    }

    // Tabla de códigos de recuperación de contraseña (6 dígitos con expiración)
    await connection.query(`
      CREATE TABLE IF NOT EXISTS codigos_recuperacion (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        email VARCHAR(160) NOT NULL,
        codigo VARCHAR(6) NOT NULL,
        expira_en DATETIME NOT NULL,
        usado TINYINT(1) NOT NULL DEFAULT 0,
        creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_reset_email_code (email, codigo)
      )
    `)

    // 2. Tabla de estado en tiempo real de dispositivos IoT (ESP32_1, ESP32_2, ESP32_CAM)
    await connection.query(`
      CREATE TABLE IF NOT EXISTS dispositivos_estado (
        device_id VARCHAR(40) PRIMARY KEY,
        nombre VARCHAR(80) NOT NULL,
        ip_local VARCHAR(64) NOT NULL,
        estado_json TEXT NOT NULL,
        online TINYINT(1) NOT NULL DEFAULT 1,
        actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `)

    // 3. Tabla de auditoría de eventos y accesos (RFID, accesos no autorizados, cochera, luces, cámara)
    await connection.query(`
      CREATE TABLE IF NOT EXISTS eventos_iot (
        id INT AUTO_INCREMENT PRIMARY KEY,
        tipo VARCHAR(40) NOT NULL,
        origen VARCHAR(40) NOT NULL,
        descripcion VARCHAR(255) NOT NULL,
        severidad VARCHAR(20) NOT NULL DEFAULT 'info',
        usuario VARCHAR(60) DEFAULT NULL,
        uid_rfid VARCHAR(40) DEFAULT NULL,
        creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_eventos_tipo (tipo),
        INDEX idx_eventos_creado (creado_en)
      )
    `)

    // 4. Cola de comandos pendientes para operación remota en la nube
    await connection.query(`
      CREATE TABLE IF NOT EXISTS comandos_pendientes (
        id INT AUTO_INCREMENT PRIMARY KEY,
        device_id VARCHAR(40) NOT NULL,
        accion VARCHAR(60) NOT NULL,
        payload_json TEXT,
        ejecutado TINYINT(1) NOT NULL DEFAULT 0,
        creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_cmd_device (device_id, ejecutado)
      )
    `)

    // Limpiar usuario genérico anterior para dejar exactamente los 4 usuarios oficiales (1 admin + 3 residentes)
    await connection.execute(`DELETE FROM usuarios WHERE usuario = 'residente'`)

    // 4 Usuarios oficiales (1 Administrador + 3 Residentes, uno por departamento)
    const initialUsers = [
      {
        usuario: 'admin',
        nombre_completo: 'Administrador',
        password: 'admin123',
        rol: 'administrador',
        piso_asignado: null,
      },
      {
        usuario: 'depto1',
        nombre_completo: 'Residente Depto. 1',
        password: 'depto123',
        rol: 'residente',
        piso_asignado: 2,
      },
      {
        usuario: 'depto2',
        nombre_completo: 'Residente Depto. 2',
        password: 'depto234',
        rol: 'residente',
        piso_asignado: 3,
      },
      {
        usuario: 'depto3',
        nombre_completo: 'Residente Depto. 3',
        password: 'depto345',
        rol: 'residente',
        piso_asignado: 4,
      },
    ]

    for (const u of initialUsers) {
      const hash = await bcrypt.hash(u.password, 10)
      await connection.execute(
        `INSERT INTO usuarios (usuario, nombre_completo, password_hash, rol, piso_asignado)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           nombre_completo = VALUES(nombre_completo),
           password_hash = VALUES(password_hash),
           rol = VALUES(rol),
           piso_asignado = VALUES(piso_asignado)`,
        [u.usuario, u.nombre_completo, hash, u.rol, u.piso_asignado],
      )
    }

    // Dispositivos IoT iniciales (basados en ESP32_1.ino, ESP32-2.ino y CAMARA.ino)
    const initialDevices = [
      {
        device_id: 'esp32_1',
        nombre: 'ESP32 #1 — Piso 1, Cochera y Seguridad',
        ip_local: '10.171.215.100',
        estado_json: JSON.stringify({
          l1: false,
          l2: false,
          cochera: false,
          magnet: true,
          alarma: false,
          uid: 'A4:9F:12:8B',
        }),
      },
      {
        device_id: 'esp32_2',
        nombre: 'ESP32 #2 — Iluminación Pisos 2, 3 y 4',
        ip_local: '10.171.215.239',
        estado_json: JSON.stringify({
          leds: [true, false, true, false, false, true, false, false, true, false, false, false],
        }),
      },
      {
        device_id: 'esp32_cam',
        nombre: 'ESP32-CAM — Cámara de Acceso',
        ip_local: '10.171.215.2',
        estado_json: JSON.stringify({
          flash: false,
          stream_port: 81,
        }),
      },
    ]

    for (const d of initialDevices) {
      await connection.execute(
        `INSERT INTO dispositivos_estado (device_id, nombre, ip_local, estado_json, online)
         VALUES (?, ?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE nombre = VALUES(nombre)`,
        [d.device_id, d.nombre, d.ip_local, d.estado_json],
      )
    }

    // Sembrar eventos iniciales solo si la tabla está vacía
    const [[{ total }]] = await connection.query('SELECT COUNT(*) AS total FROM eventos_iot')
    if (Number(total) === 0) {
      const sampleEvents = [
        ['ACCESO_RFID', 'ESP32_1', 'Acceso autorizado por tarjeta RFID — Cochera abierta (3s)', 'success', 'admin', 'A4:9F:12:8B'],
        ['ACCESO_NO_AUTORIZADO', 'ESP32_1', 'Sensor magnético abierto sin autorización RFID — Alarma buzzer activada', 'danger', null, null],
        ['ILUMINACION', 'ESP32_2', 'Encendido de iluminación Piso 2 (G32, G25)', 'info', 'admin', null],
        ['CAMARA', 'ESP32_CAM', 'Stream de cámara de acceso verificado (640x480)', 'info', 'admin', null],
        ['COCHERA', 'ESP32_1', 'Cierre automático de cochera completado (GPIO 25)', 'info', 'sistema', null],
        ['ACCESO_RFID', 'ESP32_1', 'Ingreso registrado en puerta principal con RFID', 'success', 'residente', 'C2:41:0E:77'],
      ]
      for (const ev of sampleEvents) {
        await connection.execute(
          `INSERT INTO eventos_iot (tipo, origen, descripcion, severidad, usuario, uid_rfid)
           VALUES (?, ?, ?, ?, ?, ?)`,
          ev,
        )
      }
      console.log('Eventos iniciales sembrados en eventos_iot.')
    }

    // Limpiar cualquier referencia previa a "Edificio 347" en eventos existentes
    await connection.execute(
      `UPDATE eventos_iot
       SET descripcion = REPLACE(descripcion, ' Edificio 347', '')
       WHERE descripcion LIKE '%Edificio 347%'`,
    )

    const [rows] = await connection.query(
      'SELECT id, usuario, nombre_completo, rol, piso_asignado, creado_en FROM usuarios ORDER BY id ASC',
    )
    console.log('\nUsuarios en TiDB Cloud:')
    console.table(rows)

    const [devRows] = await connection.query(
      'SELECT device_id, nombre, ip_local, online FROM dispositivos_estado',
    )
    console.log('Dispositivos IoT en TiDB Cloud:')
    console.table(devRows)
  } finally {
    await connection.end()
  }
}

seed().catch((err) => {
  console.error('Error al inicializar TiDB Cloud:', err.message)
  process.exit(1)
})
