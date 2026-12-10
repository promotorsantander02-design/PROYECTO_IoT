# Edificio IoT — Sistema Inteligente de Control de Acceso, Seguridad e Iluminación

Sistema IoT integral para la administración automatizada de un edificio residencial de **4 pisos (áreas comunes + 3 departamentos)**, combinando hardware **ESP32 (2 nodos + ESP32-CAM)** con una aplicación web desplegada en **Vercel** y base de datos en la nube **TiDB Cloud**.

---

## Arquitectura del Proyecto

```text
├── ESP32/
│   ├── ESP32_1/ESP32_1.ino     # Piso 1: RFID MFRC522, Sensor Magnético, Buzzer, Servo Cochera, LCD 16x2, 2 LEDs + Telemetría HTTPS
│   ├── ESP32-2/ESP32-2.ino     # Pisos 2, 3 y 4: 12 LEDs independientes (Sala, Cocina, Dormitorio y Baño por departamento)
│   └── CAMARA/CAMARA.ino       # ESP32-CAM AI-Thinker: Stream MJPEG (:81/stream) + Flash LED (GPIO 4)
├── src/
│   ├── components/
│   │   ├── LoginPage.jsx       # Login animado con mármol negro/dorado, Google OAuth y recuperación por código de 6 dígitos
│   │   ├── Dashboard.jsx       # Panel editorial con control por roles (Admin / Residentes)
│   │   └── dashboard.css       # Estilos del panel + barra lateral de mármol iluminado
│   ├── App.jsx
│   └── index.css
├── server/
│   ├── app.js                  # API REST Express (Auth, RBAC, CRUD Usuarios, Control IoT, Telemetría, Gmail SMTP)
│   ├── db.js                   # Pool de conexión MySQL2 + TLS hacia TiDB Cloud
│   ├── index.js                # Servidor local (puerto 3001)
│   └── seed.js                 # Inicialización de tablas y usuarios base en TiDB Cloud
├── api/
│   └── index.js                # Adaptador Serverless para Vercel
├── vercel.json                 # Rewrites SPA + /api/*
└── .env.example                # Plantilla de variables de entorno
```

---

## Funcionalidades Principales

- **Control de acceso RFID (Piso 1 — `ESP32_1.ino`):**
  - Valida únicamente las **3 tarjetas RFID autorizadas** para la puerta principal:
    - `B3:9F:51:25` (`0xB3 0x9F 0x51 0x25`) → **Depto. 1**
    - `73:91:93:CD` (`0x73 0x91 0x93 0xCD`) → **Depto. 2**
    - `47:6E:34:25` (`0x47 0x6E 0x34 0x25`) → **Depto. 3**
  - Muestra `Acceso Permitido` o `Acceso Denegado` en la pantalla **LCD 16x2 I2C** y registra automáticamente cada lectura en **TiDB Cloud**.
- **Alarma por apertura no autorizada:**
  - Sensor magnético (`GPIO 27`) en la puerta principal. Si se abre sin una lectura RFID válida previa, activa el buzzer (`GPIO 26`), muestra `ALERTA INTRUSO!` en el LCD y envía la alerta a **TiDB Cloud**.
- **Puerta de cochera automatizada:**
  - Servomotor (`GPIO 25`, `0°` cerrada / `110°` abierta) controlable desde el panel web y con apertura temporizada por RFID.
- **Iluminación por ambientes (14 LEDs):**
  - **Piso 1 (Áreas comunes):** Entrada principal (`GPIO 33`) y Cochera (`GPIO 32`).
  - **Departamentos 1, 2 y 3 (Pisos 2, 3 y 4):** 4 ambientes independientes por piso (**Sala, Cocina, Dormitorio y Baño**).
- **Cámara de acceso (`ESP32-CAM`):**
  - Video en vivo MJPEG (`:81/stream`) integrado en el visor del Dashboard y control de Flash LED (`GPIO 4`).
- **Modo offline garantizado:**
  - Si no hay Wi-Fi o Internet, `ESP32_1` mantiene activas todas las funciones locales de seguridad (RFID, sensor magnético, buzzer, servo y LCD).
- **Seguridad y Roles (RBAC):**
  - **Administrador:** acceso total al edificio, historial de eventos, configuración de IPs y módulo **Usuarios** (crear, editar, asignar correo autorizado, deshabilitar/habilitar y eliminar cuentas).
  - **Residentes (`depto1`, `depto2`, `depto3`):** solo acceden a las luces de áreas comunes + su propio departamento, puerta de cochera/puerta principal y cámara.
  - **Google Sign-In y recuperación de contraseña por código (6 dígitos):** restringidos exclusivamente a correos previamente registrados y activos por el administrador.

---

## Mapa de Pines (Hardware)

### ESP32 #1 (`ESP32/ESP32_1/ESP32_1.ino`)
| Componente | GPIO |
| :--- | :--- |
| RFID MFRC522 (SS / RST) | `GPIO 5` / `GPIO 4` |
| LCD 16x2 I2C (SDA / SCL) | `GPIO 21` / `GPIO 22` |
| Servomotor Cochera | `GPIO 25` |
| Buzzer Alarma | `GPIO 26` |
| Sensor Magnético Puerta | `GPIO 27` |
| LED Entrada Principal / Cochera | `GPIO 33` / `GPIO 32` |

### ESP32 #2 (`ESP32/ESP32-2/ESP32-2.ino`)
| Departamento | Sala | Cocina | Dormitorio | Baño |
| :--- | :---: | :---: | :---: | :---: |
| **Depto. 1 (Piso 2)** | `GPIO 32` | `GPIO 33` | `GPIO 25` | `GPIO 26` |
| **Depto. 2 (Piso 3)** | `GPIO 27` | `GPIO 14` | `GPIO 13` | `GPIO 16` |
| **Depto. 3 (Piso 4)** | `GPIO 17` | `GPIO 18` | `GPIO 19` | `GPIO 23` |

### ESP32-CAM (`ESP32/CAMARA/CAMARA.ino`)
- Placa **AI-Thinker ESP32-CAM** · Stream en `:81/stream` · Flash LED en `GPIO 4`.

---

## Instalación y Ejecución Local

1. **Instalar dependencias:**
   ```bash
   npm install
   ```
2. **Configurar variables de entorno:**
   Copia `.env.example` a `.env` y completa tus credenciales de **TiDB Cloud**, **Google OAuth** y **Gmail App Password**:
   ```env
   TIDB_HOST=gateway01.ap-northeast-1.prod.aws.tidbcloud.com
   TIDB_PORT=4000
   TIDB_USER=tu_usuario.root
   TIDB_PASSWORD=tu_password
   TIDB_DATABASE=edificio_iot
   PORT=3001
   JWT_SECRET=tu_clave_secreta
   GOOGLE_CLIENT_ID=tu_client_id.apps.googleusercontent.com
   VITE_GOOGLE_CLIENT_ID=tu_client_id.apps.googleusercontent.com
   SMTP_USER=tu_correo@gmail.com
   SMTP_PASS=tu_clave_de_aplicacion_gmail
   ```
3. **Inicializar base de datos y usuarios base en TiDB Cloud:**
   ```bash
   npm run seed
   ```
4. **Ejecutar Frontend + Backend juntos:**
   ```bash
   npm run dev:full
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:3001`

---

## Cuentas Iniciales

| Usuario | Contraseña | Rol | Departamento |
| :--- | :--- | :--- | :--- |
| `admin` | `admin123` | Administrador | Todo el edificio |
| `depto1` | `depto123` | Residente | Depto. 1 (Piso 2) |
| `depto2` | `depto234` | Residente | Depto. 2 (Piso 3) |
| `depto3` | `depto345` | Residente | Depto. 3 (Piso 4) |

---

## Despliegue en Vercel

1. Conecta este repositorio en **Vercel** (detecta Vite automáticamente y usa [vercel.json](vercel.json) + [api/index.js](api/index.js) para el backend).
2. Agrega las mismas variables del `.env` en **Vercel → Settings → Environment Variables**.
3. En **TiDB Cloud → Networking**, permite el acceso de red necesario para las funciones serverless.
