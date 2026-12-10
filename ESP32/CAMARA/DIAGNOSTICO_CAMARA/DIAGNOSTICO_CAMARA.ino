/*
 * =====================================================================
 *  DIAGNÓSTICO EXHAUSTIVO DE HARDWARE — AI-THINKER ESP32-CAM
 *  Detecta la causa exacta de errores 0x106, 0x105, 0x20004, Brownout,
 *  cable flex flojo, clones OV2640/OV3660, PSRAM y captura JPEG.
 *
 *  Placa en Arduino IDE: AI Thinker ESP32-CAM
 *  Monitor Serie: 115200 baudios
 * =====================================================================
 */

#include <Arduino.h>
#include <Wire.h>
#include "esp_camera.h"
#include "esp_system.h"

// Pinout AI-Thinker ESP32-CAM
#define PWDN_GPIO_NUM     32
#define RESET_GPIO_NUM    -1
#define XCLK_GPIO_NUM      0
#define SIOD_GPIO_NUM     26
#define SIOC_GPIO_NUM     27
#define Y9_GPIO_NUM       35
#define Y8_GPIO_NUM       34
#define Y7_GPIO_NUM       39
#define Y6_GPIO_NUM       36
#define Y5_GPIO_NUM       21
#define Y4_GPIO_NUM       19
#define Y3_GPIO_NUM       18
#define Y2_GPIO_NUM        5
#define VSYNC_GPIO_NUM    25
#define HREF_GPIO_NUM     23
#define PCLK_GPIO_NUM     22
#define FLASH_LED_PIN      4

const char* resetReasonText(esp_reset_reason_t reason) {
  switch (reason) {
    case ESP_RST_POWERON:  return "POWERON (Encendido normal)";
    case ESP_RST_SW:       return "SW (Reinicio por software)";
    case ESP_RST_PANIC:    return "PANIC (Excepcion / Crash)";
    case ESP_RST_INT_WDT:  return "INT_WDT (Watchdog interrupcion)";
    case ESP_RST_TASK_WDT: return "TASK_WDT (Watchdog tarea)";
    case ESP_RST_BROWNOUT: return "BROWNOUT (CAIDA DE VOLTAJE! Fuente 5V insuficiente)";
    case ESP_RST_EXT:      return "EXT (Boton RST presionado)";
    default:               return "OTRO";
  }
}

camera_config_t buildConfig(int xclkHz, framesize_t frameSize, int fbCount) {
  camera_config_t config;
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer   = LEDC_TIMER_0;
  config.pin_d0       = Y2_GPIO_NUM;
  config.pin_d1       = Y3_GPIO_NUM;
  config.pin_d2       = Y4_GPIO_NUM;
  config.pin_d3       = Y5_GPIO_NUM;
  config.pin_d4       = Y6_GPIO_NUM;
  config.pin_d5       = Y7_GPIO_NUM;
  config.pin_d6       = Y8_GPIO_NUM;
  config.pin_d7       = Y9_GPIO_NUM;
  config.pin_xclk     = XCLK_GPIO_NUM;
  config.pin_pclk     = PCLK_GPIO_NUM;
  config.pin_vsync    = VSYNC_GPIO_NUM;
  config.pin_href     = HREF_GPIO_NUM;
  config.pin_sccb_sda = SIOD_GPIO_NUM;
  config.pin_sccb_scl = SIOC_GPIO_NUM;
  config.pin_pwdn     = PWDN_GPIO_NUM;
  config.pin_reset    = RESET_GPIO_NUM;
  config.xclk_freq_hz = xclkHz;
  config.pixel_format = PIXFORMAT_JPEG;
  config.frame_size   = frameSize;
  config.jpeg_quality = 14;
  config.fb_count     = fbCount;
  config.grab_mode    = CAMERA_GRAB_WHEN_EMPTY;
  return config;
}

uint8_t sccbReadReg(uint8_t addr, uint8_t reg) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  if (Wire.endTransmission(true) != 0) return 0xEE;
  Wire.requestFrom((int)addr, 1);
  if (Wire.available()) return Wire.read();
  return 0xEE;
}

void sccbWriteReg(uint8_t addr, uint8_t reg, uint8_t val) {
  Wire.beginTransmission(addr);
  Wire.write(reg);
  Wire.write(val);
  Wire.endTransmission(true);
}

void runFullDiagnostics() {
  Serial.println("\n=======================================================");
  Serial.println("   DIAGNOSTICO EXHAUSTIVO — AI-THINKER ESP32-CAM");
  Serial.println("=======================================================");

  // 1. CHIP, MEMORIA Y VOLTAJE
  Serial.println("\n[1/6] Sistema, Memoria y Motivo de Reinicio:");
  esp_reset_reason_t reason = esp_reset_reason();
  Serial.printf("  - Chip: %s (Rev %d) @ %d MHz\n", ESP.getChipModel(), ESP.getChipRevision(), ESP.getCpuFreqMHz());
  Serial.printf("  - Motivo reset: %s\n", resetReasonText(reason));
  Serial.printf("  - Heap libre: %u bytes\n", ESP.getFreeHeap());
  if (psramFound()) {
    Serial.printf("  - PSRAM: DETECTADA (%u bytes libres) [OK]\n", ESP.getFreePsram());
  } else {
    Serial.println("  - PSRAM: NO DETECTADA [ALERTA: habilita PSRAM en Herramientas -> PSRAM: Enabled]");
  }

  // 2. PRUEBA DE FLASH LED
  Serial.println("\n[2/6] Prueba de Flash LED (GPIO 4):");
  pinMode(FLASH_LED_PIN, OUTPUT);
  digitalWrite(FLASH_LED_PIN, HIGH);
  delay(120);
  digitalWrite(FLASH_LED_PIN, LOW);
  Serial.println("  - Pulso breve enviado al Flash LED (GPIO 4).");

  // 3. DESPERTAR SENSOR + XCLK + ESCANEO I2C (SCCB)
  Serial.println("\n[3/6] Escaneo de Bus I2C/SCCB de la Camara (SDA=26, SCL=27):");
  pinMode(PWDN_GPIO_NUM, OUTPUT);
  digitalWrite(PWDN_GPIO_NUM, HIGH); // Reset de energia al sensor
  delay(80);
  digitalWrite(PWDN_GPIO_NUM, LOW);  // Encender sensor
  delay(80);

  // Generar reloj XCLK de 10 MHz en GPIO 0 para que el sensor responda I2C
  bool xclkOk = ledcAttach(XCLK_GPIO_NUM, 10000000, 1);
  if (xclkOk) {
    ledcWrite(XCLK_GPIO_NUM, 1);
    Serial.println("  - Reloj XCLK (10 MHz en GPIO 0): ACTIVO [OK]");
  } else {
    Serial.println("  - Reloj XCLK en GPIO 0: ERROR al iniciar");
  }
  delay(80);

  Wire.begin(SIOD_GPIO_NUM, SIOC_GPIO_NUM, 100000);
  int foundCount = 0;
  uint8_t foundAddr = 0;

  for (uint8_t addr = 1; addr < 127; addr++) {
    Wire.beginTransmission(addr);
    uint8_t err = Wire.endTransmission();
    if (err == 0) {
      foundCount++;
      foundAddr = addr;
      Serial.printf("  -> Dispositivo I2C encontrado en 0x%02X ", addr);
      if (addr == 0x30)      Serial.println("(OV2640 — Sensor estandar ESP32-CAM!)");
      else if (addr == 0x3C) Serial.println("(OV3660 / OV5640)");
      else if (addr == 0x21) Serial.println("(OV7670 / OV7725)");
      else if (addr == 0x60) Serial.println("(OV2640 direccion escritura 0x60/2=0x30)");
      else                   Serial.println("(Sensor desconocido / posible corto)");
    }
  }

  if (foundCount == 0) {
    Serial.println("  [FALLO CRITICO] Ningun sensor respondio en I2C (SDA=26, SCL=27).");
    Serial.println("  Causas probables:");
    Serial.println("    1) Cable flex del lente flojo, mal encajado o doblado.");
    Serial.println("    2) Puente IO0->GND aun conectado o cable tocando GPIO 0/26/27/32.");
    Serial.println("    3) Sensor de camara danado o voltaje insuficiente (<4.7V).");
  }

  // 4. LECTURA DIRECTA DE REGISTROS PID / VER SI RESPONDIO 0x30
  Serial.println("\n[4/6] Lectura de Identificador de Chip del Sensor (PID / VER):");
  if (foundAddr == 0x30) {
    sccbWriteReg(0x30, 0xFF, 0x01); // Banco de registros del sensor OV2640
    delay(10);
    uint8_t pid = sccbReadReg(0x30, 0x0A);
    uint8_t ver = sccbReadReg(0x30, 0x0B);
    uint8_t midh = sccbReadReg(0x30, 0x1C);
    uint8_t midl = sccbReadReg(0x30, 0x1D);
    Serial.printf("  - PID=0x%02X, VER=0x%02X, MIDH=0x%02X, MIDL=0x%02X\n", pid, ver, midh, midl);
    if (pid == 0x26 && (ver == 0x41 || ver == 0x42)) {
      Serial.println("  - Sensor identificado: OV2640 ORIGINAL/COMPATIBLE [OK]");
    } else if (pid == 0x00 || pid == 0xFF || pid == 0xEE) {
      Serial.println("  - [ERROR] El sensor responde ACK pero devuelve registros vacios (flex danado o mala alimentacion).");
    } else {
      Serial.printf("  - [AVISO] PID inesperado (0x%02X 0x%02X). Esto explica el error 0x106 ESP_ERR_NOT_SUPPORTED.\n", pid, ver);
    }
  } else if (foundAddr != 0) {
    Serial.printf("  - Sensor en direccion 0x%02X (no es OV2640 en 0x30).\n", foundAddr);
  } else {
    Serial.println("  - Omitido (no hubo respuesta I2C).");
  }

  // Liberar Wire y LEDC antes de llamar a esp_camera_init()
  Wire.end();
  ledcDetach(XCLK_GPIO_NUM);
  delay(80);

  // 5. PRUEBA DE INICIALIZACION esp_camera_init() (20 MHz y fallback 10 MHz)
  Serial.println("\n[5/6] Prueba de inicializacion esp_camera_init():");
  esp_camera_deinit();
  camera_config_t cfg20 = buildConfig(20000000, FRAMESIZE_QVGA, 1);
  esp_err_t err = esp_camera_init(&cfg20);

  if (err == ESP_OK) {
    Serial.println("  - Intento A (XCLK 20 MHz, QVGA): EXITOSO [OK]");
  } else {
    Serial.printf("  - Intento A (20 MHz) fallo con error: 0x%x\n", err);
    esp_camera_deinit();
    delay(150);
    Serial.println("  - Probando Intento B (XCLK 10 MHz, QQVGA — modo seguro para clones)...");
    camera_config_t cfg10 = buildConfig(10000000, FRAMESIZE_QQVGA, 1);
    err = esp_camera_init(&cfg10);
    if (err == ESP_OK) {
      Serial.println("  - Intento B (XCLK 10 MHz): EXITOSO [OK -> Tu camara requiere XCLK = 10 MHz!]");
    } else {
      Serial.printf("  - Intento B (10 MHz) tambien fallo con error: 0x%x\n", err);
    }
  }

  // 6. PRUEBA DE CAPTURA REAL DE FRAMES JPEG
  Serial.println("\n[6/6] Prueba de captura de 3 frames JPEG:");
  if (err == ESP_OK) {
    sensor_t* s = esp_camera_sensor_get();
    if (s) {
      Serial.printf("  - Driver detecto PID: 0x%04X\n", s->id.PID);
    }
    int okFrames = 0;
    for (int i = 1; i <= 3; i++) {
      unsigned long t0 = millis();
      camera_fb_t* fb = esp_camera_fb_get();
      unsigned long dt = millis() - t0;
      if (fb && fb->len > 0) {
        Serial.printf("  - Frame %d: OK (%u bytes, %lu ms)\n", i, (unsigned)fb->len, dt);
        esp_camera_fb_return(fb);
        okFrames++;
      } else {
        Serial.printf("  - Frame %d: FALLO (fb nulo o 0 bytes)\n", i);
      }
      delay(150);
    }
    Serial.println("\n=== VEREDICTO FINAL ===");
    if (okFrames == 3) {
      Serial.println("  [OK] HARDWARE DE CAMARA 100% FUNCIONAL. Puedes volver a cargar CAMARA.ino.");
    } else {
      Serial.println("  [FALLO PARCIAL] Inicializa pero falla al capturar frames (revisa PSRAM o pines D0-D7/VSYNC/PCLK).");
    }
  } else {
    Serial.println("  - Omitido porque esp_camera_init() fallo.");
    Serial.println("\n=== VEREDICTO FINAL ===");
    if (reason == ESP_RST_BROWNOUT) {
      Serial.println("  [CAUSA: ENERGIA] Se detecto BROWNOUT. Cambia cable USB o usa fuente externa 5V 2A.");
    } else if (foundCount == 0) {
      Serial.println("  [CAUSA: FISICA / FLEX] El lente no responde en I2C. Reencaja el cable flex o reemplaza el lente OV2640.");
    } else {
      Serial.printf("  [CAUSA: SENSOR / ERROR 0x%x] El bus I2C responde en 0x%02X pero el driver rechaza el ID del sensor.\n", err, foundAddr);
    }
  }
  Serial.println("=======================================================");
  Serial.println("Escribe 'r' y Enter para repetir el diagnostico.\n");
}

void setup() {
  Serial.begin(115200);
  delay(800);
  runFullDiagnostics();
}

void loop() {
  if (Serial.available()) {
    char c = Serial.read();
    if (c == 'r' || c == 'R') {
      runFullDiagnostics();
    }
  }
  delay(100);
}
