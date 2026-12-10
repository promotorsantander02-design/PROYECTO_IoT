#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <WebServer.h>
#include <SPI.h>
#include <MFRC522.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <ESP32Servo.h>

const char* ssid = "LAB11IOT";
const char* password = "12345678";

// URLs de tu backend desplegado en Vercel (control remoto desde cualquier internet + TiDB Cloud)
const char* CLOUD_TELEMETRY_URL = "https://proyecto-io-t-xi.vercel.app/api/iot/telemetry";
const char* CLOUD_COMMANDS_URL  = "https://proyecto-io-t-xi.vercel.app/api/iot/commands?device=esp32_1&format=plain";
#define CLOUD_POLL_MS 250

// Cola segura entre Núcleo 0 (red nube) y Núcleo 1 (servo, RFID, LEDs, web local)
#define CLOUD_QUEUE_SIZE 16
String cloudQueue[CLOUD_QUEUE_SIZE];
volatile int cloudQueueHead = 0;
volatile int cloudQueueTail = 0;
portMUX_TYPE cloudQueueMux = portMUX_INITIALIZER_UNLOCKED;

void enqueueCloudCommand(const String& line) {
  String trimmed = line;
  trimmed.trim();
  if (trimmed.length() == 0) return;
  portENTER_CRITICAL(&cloudQueueMux);
  int nextTail = (cloudQueueTail + 1) % CLOUD_QUEUE_SIZE;
  if (nextTail != cloudQueueHead) {
    cloudQueue[cloudQueueTail] = trimmed;
    cloudQueueTail = nextTail;
  }
  portEXIT_CRITICAL(&cloudQueueMux);
}

// Cola de telemetría (Núcleo 1 -> Núcleo 0) para enviar eventos de puerta/RFID/intruso en 0ms sin bloquear
#define TELEMETRY_QUEUE_SIZE 12
String telemetryQueue[TELEMETRY_QUEUE_SIZE];
volatile int telemetryHead = 0;
volatile int telemetryTail = 0;

void enqueueTelemetryPayload(const String& jsonPayload) {
  portENTER_CRITICAL(&cloudQueueMux);
  int nextTail = (telemetryTail + 1) % TELEMETRY_QUEUE_SIZE;
  if (nextTail != telemetryHead) {
    telemetryQueue[telemetryTail] = jsonPayload;
    telemetryTail = nextTail;
  }
  portEXIT_CRITICAL(&cloudQueueMux);
}

bool dequeueTelemetryPayload(String& out) {
  bool ok = false;
  portENTER_CRITICAL(&cloudQueueMux);
  if (telemetryHead != telemetryTail) {
    out = telemetryQueue[telemetryHead];
    telemetryHead = (telemetryHead + 1) % TELEMETRY_QUEUE_SIZE;
    ok = true;
  }
  portEXIT_CRITICAL(&cloudQueueMux);
  return ok;
}

bool dequeueCloudCommand(String& out) {
  bool ok = false;
  portENTER_CRITICAL(&cloudQueueMux);
  if (cloudQueueHead != cloudQueueTail) {
    out = cloudQueue[cloudQueueHead];
    cloudQueueHead = (cloudQueueHead + 1) % CLOUD_QUEUE_SIZE;
    ok = true;
  }
  portEXIT_CRITICAL(&cloudQueueMux);
  return ok;
}

// IPs locales de respaldo (modo dashboard local embebido)
const char* ESP32_2_IP = "10.171.215.239";
const char* ESP32_CAM_IP = "10.221.37.2";

// ============================================================
// 3 TARJETAS RFID AUTORIZADAS PARA LA PUERTA PRINCIPAL (PISO 1)
// ============================================================
const char* AUTHORIZED_UIDS[] = {
  "B3:9F:51:25", // Tarjeta 1 (0xB3 0x9F 0x51 0x25) -> Depto. 1
  "73:91:93:CD", // Tarjeta 2 (0x73 0x91 0x93 0xCD) -> Depto. 2
  "47:6E:34:25"  // Tarjeta 3 (0x47 0x6E 0x34 0x25) -> Depto. 3
};
const char* AUTHORIZED_LABELS[] = {
  "Depto. 1",
  "Depto. 2",
  "Depto. 3"
};
const int NUM_AUTHORIZED_UIDS = sizeof(AUTHORIZED_UIDS) / sizeof(AUTHORIZED_UIDS[0]);

// Pines ESP32 #1 (Primer piso, puerta principal, cochera y seguridad)
#define SS_PIN     5
#define RST_PIN    4
#define BUZZER_PIN 26
#define SERVO_PIN  25
#define MAGNET_PIN 27
#define LED1_PIN   33
#define LED2_PIN   32
#define SDA_PIN    21
#define SCL_PIN    22

#define MAGNET_ACTIVE_LOW true

#define ANGULO_CERRADA 0
#define ANGULO_ABIERTA 110
#define TIEMPO_APERTURA_MS 3000

#define ALARM_ON_MS  150
#define ALARM_OFF_MS 250
#define RFID_GRACE_MS 5000
#define LCD_MESSAGE_MS 2500

MFRC522 rfid(SS_PIN, RST_PIN);
LiquidCrystal_I2C lcd(0x27, 16, 2);
Servo cocheraServo;
WebServer server(80);

bool led1State = false;
bool led2State = false;
bool cocheraAbierta = false;
bool magnetClosed = false;
bool lastMagnetClosed = false;
bool alarmActive = false;
bool unauthorizedReported = false;

unsigned long cocheraCloseAt = 0;
unsigned long rfidAuthorizedUntil = 0;
unsigned long lcdRestoreAt = 0;
String lastUid = "Ninguna";

bool buzzerPinOn = false;
unsigned long buzzerNextToggleAt = 0;

void sendCorsHeaders() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "*");
}

bool readMagnetClosed() {
  int raw = digitalRead(MAGNET_PIN);
  return MAGNET_ACTIVE_LOW ? (raw == LOW) : (raw == HIGH);
}

int findAuthorizedUidIndex(const String& uid) {
  for (int i = 0; i < NUM_AUTHORIZED_UIDS; i++) {
    if (uid.equalsIgnoreCase(AUTHORIZED_UIDS[i])) {
      return i;
    }
  }
  return -1;
}

void setBuzzerDirect(bool on) {
  buzzerPinOn = on;
  digitalWrite(BUZZER_PIN, on ? HIGH : LOW);
}

void beep(int ms = 120) {
  setBuzzerDirect(true);
  delay(ms);
  setBuzzerDirect(false);
}

void showTemporaryLcd(const String& line1, const String& line2, unsigned long durationMs = LCD_MESSAGE_MS) {
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print(line1.substring(0, 16));
  lcd.setCursor(0, 1);
  lcd.print(line2.substring(0, 16));
  lcdRestoreAt = millis() + durationMs;
}

void updateDisplay() {
  lcd.clear();
  if (alarmActive) {
    lcd.setCursor(0, 0);
    lcd.print("ALERTA INTRUSO!");
    lcd.setCursor(0, 1);
    lcd.print("Puerta sin RFID");
    return;
  }

  lcd.setCursor(0, 0);
  lcd.print("Edificio IoT");

  lcd.setCursor(0, 1);
  lcd.print("L1:");
  lcd.print(led1State ? "ON " : "OFF");
  lcd.print(" L2:");
  lcd.print(led2State ? "ON " : "OFF");
  lcd.print(magnetClosed ? " P:CE" : " P:AB");
}

void showBootMessage() {
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Edificio IoT");
  lcd.setCursor(0, 1);
  lcd.print("Iniciando...");
}

// Encola eventos y estado hacia TiDB Cloud en 0ms (el Núcleo 0 realiza el envío HTTPS sin bloquear Core 1)
void sendTelemetryToCloud(const String& tipo, const String& descripcion, const String& severidad, const String& uidRfid = "") {
  if (WiFi.status() != WL_CONNECTED) {
    return; // Modo local offline: no hace nada y el hardware sigue funcionando
  }

  String payload = "{";
  payload += "\"device_id\":\"esp32_1\",";
  payload += "\"estado\":{";
  payload += "\"l1\":" + String(led1State ? "true" : "false") + ",";
  payload += "\"l2\":" + String(led2State ? "true" : "false") + ",";
  payload += "\"cochera\":" + String(cocheraAbierta ? "true" : "false") + ",";
  payload += "\"magnet\":" + String(magnetClosed ? "true" : "false") + ",";
  payload += "\"alarma\":" + String(alarmActive ? "true" : "false") + ",";
  payload += "\"uid\":\"" + lastUid + "\"";
  payload += "},";
  payload += "\"evento\":{";
  payload += "\"tipo\":\"" + tipo + "\",";
  payload += "\"descripcion\":\"" + descripcion + "\",";
  payload += "\"severidad\":\"" + severidad + "\"";
  if (uidRfid.length() > 0) {
    payload += ",\"uid_rfid\":\"" + uidRfid + "\"";
  }
  payload += "}}";

  enqueueTelemetryPayload(payload);
}

void setCochera(bool abrir, unsigned long autoCloseMs = 0, bool sonarBuzzer = false) {
  cocheraAbierta = abrir;
  cocheraServo.write(abrir ? ANGULO_ABIERTA : ANGULO_CERRADA);
  cocheraCloseAt = (abrir && autoCloseMs > 0) ? (millis() + autoCloseMs) : 0;

  if (abrir && sonarBuzzer) {
    beep(140);
  }

  if (lcdRestoreAt == 0) {
    updateDisplay();
  }
  Serial.printf("Cochera (GPIO 25): %s\n", abrir ? "ABIERTA" : "CERRADA");
}

void updateCocheraTimer() {
  if (cocheraAbierta && cocheraCloseAt > 0 && millis() >= cocheraCloseAt) {
    setCochera(false, 0, false);
  }
}

void updateLcdTimer() {
  if (lcdRestoreAt > 0 && millis() >= lcdRestoreAt) {
    lcdRestoreAt = 0;
    updateDisplay();
  }
}

void updateMagnetAndAlarm() {
  unsigned long now = millis();
  magnetClosed = readMagnetClosed();

  if (magnetClosed != lastMagnetClosed) {
    lastMagnetClosed = magnetClosed;
    Serial.printf("Sensor magnetico (GPIO 27): %s\n", magnetClosed ? "CERRADO" : "ABIERTO");

    if (magnetClosed) {
      alarmActive = false;
      unauthorizedReported = false;
      setBuzzerDirect(false);
      buzzerNextToggleAt = 0;
      lcdRestoreAt = 0;
      updateDisplay();
      sendTelemetryToCloud("PUERTA_PRINCIPAL", "Puerta principal CERRADA (Sensor magnetico G27)", "info");
    } else {
      if (now < rfidAuthorizedUntil) {
        // Apertura autorizada dentro del periodo de gracia RFID
        alarmActive = false;
        showTemporaryLcd("Puerta Abierta", "Acceso Valido", 2000);
        sendTelemetryToCloud(
          "PUERTA_PRINCIPAL",
          "Puerta principal ABIERTA con acceso RFID valido (Sensor magnetico G27)",
          "success",
          lastUid
        );
      } else {
        // Apertura NO autorizada sin RFID previo
        alarmActive = true;
        setBuzzerDirect(true);
        buzzerNextToggleAt = now + ALARM_ON_MS;
        lcdRestoreAt = 0;
        updateDisplay();
        if (!unauthorizedReported) {
          unauthorizedReported = true;
          sendTelemetryToCloud(
            "ACCESO_NO_AUTORIZADO",
            "ALERTA INTRUSO: Puerta principal abierta sin tarjeta RFID (Sensor G27) - Alarma activada",
            "danger"
          );
        }
      }
    }
  }

  if (magnetClosed) {
    if (buzzerPinOn) setBuzzerDirect(false);
    return;
  }

  if (now < rfidAuthorizedUntil) {
    if (buzzerPinOn) setBuzzerDirect(false);
    alarmActive = false;
    return;
  }

  // Si expiró el tiempo de gracia y la puerta sigue abierta -> activar alarma
  if (!alarmActive) {
    alarmActive = true;
    lcdRestoreAt = 0;
    updateDisplay();
    if (!unauthorizedReported) {
      unauthorizedReported = true;
      sendTelemetryToCloud(
        "ACCESO_NO_AUTORIZADO",
        "ALERTA: Puerta abierta sin autorizacion RFID vigente - Buzzer activado",
        "danger"
      );
    }
  }

  if (buzzerNextToggleAt == 0) {
    setBuzzerDirect(true);
    buzzerNextToggleAt = now + ALARM_ON_MS;
  } else if (now >= buzzerNextToggleAt) {
    if (buzzerPinOn) {
      setBuzzerDirect(false);
      buzzerNextToggleAt = now + ALARM_OFF_MS;
    } else {
      setBuzzerDirect(true);
      buzzerNextToggleAt = now + ALARM_ON_MS;
    }
  }
}

void printMenu() {
  Serial.println("\n=== EDIFICIO IOT - PISO 1 ===");
  Serial.println("1 -> Alternar LED 1 (GPIO 33)");
  Serial.println("2 -> Alternar LED 2 (GPIO 32)");
  Serial.println("3 -> Encender ambos LEDs");
  Serial.println("4 -> Apagar ambos LEDs");
  Serial.println("5 -> Probar Buzzer (GPIO 26)");
  Serial.println("6 -> Mostrar estado e IP en LCD");
  Serial.println("7 -> Abrir cochera (GPIO 25)");
  Serial.println("8 -> Cerrar cochera (GPIO 25)");
  Serial.println("0 -> Mostrar menu");
}

void setLed1(bool state) {
  led1State = state;
  digitalWrite(LED1_PIN, led1State ? HIGH : LOW);
  updateDisplay();
  Serial.printf("LED 1 (GPIO 33): %s\n", led1State ? "ON" : "OFF");
}

void setLed2(bool state) {
  led2State = state;
  digitalWrite(LED2_PIN, led2State ? HIGH : LOW);
  updateDisplay();
  Serial.printf("LED 2 (GPIO 32): %s\n", led2State ? "ON" : "OFF");
}

String readUidHex() {
  String uidStr = "";
  for (byte i = 0; i < rfid.uid.size; i++) {
    if (i > 0) uidStr += ":";
    if (rfid.uid.uidByte[i] < 0x10) uidStr += "0";
    uidStr += String(rfid.uid.uidByte[i], HEX);
  }
  uidStr.toUpperCase();
  return uidStr;
}

void handleRfidScan() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) {
    return;
  }

  String scannedUid = readUidHex();
  lastUid = scannedUid;
  Serial.println("Tarjeta RFID detectada UID: " + scannedUid);

  int authIdx = findAuthorizedUidIndex(scannedUid);
  if (authIdx >= 0) {
    String label = String(AUTHORIZED_LABELS[authIdx]);
    rfidAuthorizedUntil = millis() + RFID_GRACE_MS;
    alarmActive = false;
    unauthorizedReported = false;
    setBuzzerDirect(false);
    beep(120);

    // Mensaje exigido en LCD: Acceso Permitido + Departamento (solo puerta principal, NO abre la cochera)
    showTemporaryLcd("Acceso Permitido", label + " OK", LCD_MESSAGE_MS);

    sendTelemetryToCloud(
      "ACCESO_RFID",
      "Acceso permitido en puerta principal por tarjeta RFID — " + label + " (" + scannedUid + ")",
      "success",
      scannedUid
    );
  } else {
    // Tarjeta NO autorizada
    beep(130);
    delay(90);
    beep(130);

    showTemporaryLcd("Acceso Denegado", scannedUid, LCD_MESSAGE_MS);
    Serial.println("ACCESO DENEGADO para UID: " + scannedUid);

    sendTelemetryToCloud(
      "ACCESO_NO_AUTORIZADO",
      "Intento de acceso con tarjeta RFID NO autorizada (" + scannedUid + ")",
      "danger",
      scannedUid
    );
  }

  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
}

void handleOptions() {
  sendCorsHeaders();
  server.send(204);
}

void handleStatus() {
  sendCorsHeaders();
  String json = "{\"l1\":" + String(led1State ? "true" : "false") +
                ",\"l2\":" + String(led2State ? "true" : "false") +
                ",\"cochera\":" + String(cocheraAbierta ? "true" : "false") +
                ",\"magnet\":" + String(magnetClosed ? "true" : "false") +
                ",\"alarma\":" + String(alarmActive ? "true" : "false") +
                ",\"uid\":\"" + lastUid + "\"}";
  server.send(200, "application/json", json);
}

void handleToggle() {
  String led = server.arg("led");
  if (led == "l1") setLed1(!led1State);
  else if (led == "l2") setLed2(!led2State);
  handleStatus();
}

void handleAll() {
  bool state = (server.arg("state") == "1");
  led1State = state;
  led2State = state;
  digitalWrite(LED1_PIN, led1State ? HIGH : LOW);
  digitalWrite(LED2_PIN, led2State ? HIGH : LOW);
  updateDisplay();
  handleStatus();
}

void handleCochera() {
  bool abrir = (server.arg("open") == "1" || server.arg("open") == "true");
  setCochera(abrir, 0, false);
  handleStatus();
}

void handleBeep() {
  sendCorsHeaders();
  beep(140);
  server.send(200, "application/json", "{\"beep\":\"ok\"}");
}

void handleSerialCommand() {
  while (Serial.available() > 0) {
    char c = Serial.read();
    if (c == '\n' || c == '\r') continue;

    switch (c) {
      case '1': setLed1(!led1State); break;
      case '2': setLed2(!led2State); break;
      case '3':
        led1State = true; led2State = true;
        digitalWrite(LED1_PIN, HIGH); digitalWrite(LED2_PIN, HIGH);
        updateDisplay();
        Serial.println("Ambos LEDs: ON");
        break;
      case '4':
        led1State = false; led2State = false;
        digitalWrite(LED1_PIN, LOW); digitalWrite(LED2_PIN, LOW);
        updateDisplay();
        Serial.println("Ambos LEDs: OFF");
        break;
      case '5': beep(150); Serial.println("Buzzer activado"); break;
      case '6':
        showTemporaryLcd(
          "IP ESP32 #1",
          WiFi.status() == WL_CONNECTED ? WiFi.localIP().toString() : "Modo Local",
          3000
        );
        Serial.printf("LED1:%s LED2:%s Cochera:%s Mag:%s Alarma:%s UID:%s IP:%s\n",
                      led1State ? "ON" : "OFF", led2State ? "ON" : "OFF",
                      cocheraAbierta ? "ABIERTA" : "CERRADA",
                      magnetClosed ? "CERRADO" : "ABIERTO",
                      alarmActive ? "SI" : "NO",
                      lastUid.c_str(), WiFi.localIP().toString().c_str());
        break;
      case '7': setCochera(true, 0, false); break;
      case '8': setCochera(false, 0, false); break;
      case '0':
      default: printMenu(); break;
    }
  }
}

void cloudPollTask(void* pvParameters);

void setup() {
  Serial.begin(115200);
  delay(300);

  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(LED1_PIN, OUTPUT);
  pinMode(LED2_PIN, OUTPUT);
  pinMode(MAGNET_PIN, INPUT_PULLUP);
  setBuzzerDirect(false);
  digitalWrite(LED1_PIN, LOW);
  digitalWrite(LED2_PIN, LOW);

  magnetClosed = readMagnetClosed();
  lastMagnetClosed = magnetClosed;

  cocheraServo.setPeriodHertz(50);
  cocheraServo.attach(SERVO_PIN, 500, 2400);
  cocheraServo.write(ANGULO_CERRADA);

  Wire.begin(SDA_PIN, SCL_PIN);
  lcd.init();
  lcd.backlight();
  showBootMessage();

  SPI.begin();
  rfid.PCD_Init();

  WiFi.begin(ssid, password);
  unsigned long startAttempt = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startAttempt < 8000) {
    delay(400);
    Serial.print(".");
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\nWiFi conectado. IP: " + WiFi.localIP().toString());
    showTemporaryLcd("WiFi Conectado", WiFi.localIP().toString(), 2500);
  } else {
    Serial.println("\nSin WiFi (modo local activo).");
    showTemporaryLcd("Modo Local", "Sin Internet", 2500);
  }

  printMenu();

  server.on("/status", HTTP_GET, handleStatus);
  server.on("/toggle", HTTP_GET, handleToggle);
  server.on("/all", HTTP_GET, handleAll);
  server.on("/cochera", HTTP_GET, handleCochera);
  server.on("/beep", HTTP_GET, handleBeep);
  server.onNotFound([]() {
    if (server.method() == HTTP_OPTIONS) {
      handleOptions();
    } else {
      sendCorsHeaders();
      server.send(404, "text/plain", "No encontrado");
    }
  });
  server.begin();

  // Tarea dedicada en Núcleo 0 con HTTPS Keep-Alive: 0ms de bloqueo en servo, RFID y web local
  xTaskCreatePinnedToCore(
    cloudPollTask,
    "CloudPoll1",
    8192,
    NULL,
    1,
    NULL,
    0
  );
}

void executeCloudCommandLine(String cmd) {
  cmd.trim();
  if (cmd.length() == 0) return;
  Serial.println("Comando nube recibido: " + cmd);

  if (cmd == "set_led:l1:1") {
    setLed1(true);
  } else if (cmd == "set_led:l1:0") {
    setLed1(false);
  } else if (cmd == "set_led:l2:1") {
    setLed2(true);
  } else if (cmd == "set_led:l2:0") {
    setLed2(false);
  } else if (cmd == "toggle_led:l1") {
    setLed1(!led1State);
  } else if (cmd == "toggle_led:l2") {
    setLed2(!led2State);
  } else if (cmd == "all_leds:1" || cmd == "all_leds:0") {
    bool st = cmd.endsWith(":1");
    led1State = st;
    led2State = st;
    digitalWrite(LED1_PIN, st ? HIGH : LOW);
    digitalWrite(LED2_PIN, st ? HIGH : LOW);
    updateDisplay();
  } else if (cmd == "cochera:1") {
    setCochera(true, 0, false);
  } else if (cmd == "cochera:0") {
    setCochera(false, 0, false);
  } else if (cmd == "beep") {
    beep(140);
  } else if (cmd == "clear_alarm") {
    alarmActive = false;
    unauthorizedReported = false;
    setBuzzerDirect(false);
    buzzerNextToggleAt = 0;
    updateDisplay();
  }
}

void cloudPollTask(void* pvParameters) {
  WiFiClientSecure client;
  client.setInsecure();
  HTTPClient http;
  http.setReuse(true);
  http.setConnectTimeout(1000);
  http.setTimeout(1200);

  for (;;) {
    if (WiFi.status() == WL_CONNECTED) {
      // 1) Enviar primero cualquier evento de puerta/RFID/intruso pendiente
      String tPayload;
      while (dequeueTelemetryPayload(tPayload)) {
        if (http.begin(client, CLOUD_TELEMETRY_URL)) {
          http.addHeader("Content-Type", "application/json");
          int tCode = http.POST(tPayload);
          Serial.printf("Telemetria nube enviada -> HTTP %d\n", tCode);
          if (tCode < 0) http.end();
        }
      }

      // 2) Consultar comandos remotos pendientes
      if (http.begin(client, CLOUD_COMMANDS_URL)) {
        int code = http.GET();
        if (code == 200) {
          String body = http.getString();
          int start = 0;
          while (start < (int)body.length()) {
            int nl = body.indexOf('\n', start);
            if (nl < 0) nl = body.length();
            enqueueCloudCommand(body.substring(start, nl));
            start = nl + 1;
          }
        } else if (code < 0) {
          http.end();
        }
      }
    }
    vTaskDelay(pdMS_TO_TICKS(CLOUD_POLL_MS));
  }
}

void processQueuedCloudCommands() {
  String cmd;
  while (dequeueCloudCommand(cmd)) {
    executeCloudCommandLine(cmd);
  }
}

void loop() {
  server.handleClient();
  processQueuedCloudCommands();
  handleSerialCommand();
  handleRfidScan();
  updateCocheraTimer();
  updateMagnetAndAlarm();
  updateLcdTimer();
}
