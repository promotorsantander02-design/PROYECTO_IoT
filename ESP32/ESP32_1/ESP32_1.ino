#include <WiFi.h>
#include <WebServer.h>
#include <SPI.h>
#include <MFRC522.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <ESP32Servo.h>

const char* ssid = "LAB11IOT";
const char* password = "12345678";

// IP de la ESP32 #2 (Pisos 2, 3 y 4)
const char* ESP32_2_IP = "10.171.215.239";

// Cambia esta IP por la que imprima tu ESP32-CAM al conectarse a LAB11IOT
const char* ESP32_CAM_IP = "10.171.215.2";

// Pines ESP32 #1 (Primer piso)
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

MFRC522 rfid(SS_PIN, RST_PIN);
LiquidCrystal_I2C lcd(0x27, 16, 2);
Servo cocheraServo;
WebServer server(80);

bool led1State = false;
bool led2State = false;
bool cocheraAbierta = false;
bool magnetClosed = false;
bool lastMagnetClosed = false;
unsigned long cocheraCloseAt = 0;
unsigned long rfidAuthorizedUntil = 0;
String lastUid = "Ninguna";

bool buzzerPinOn = false;
unsigned long buzzerNextToggleAt = 0;

bool readMagnetClosed() {
  int raw = digitalRead(MAGNET_PIN);
  return MAGNET_ACTIVE_LOW ? (raw == LOW) : (raw == HIGH);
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

void updateDisplay() {
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Edificio IoT");

  lcd.setCursor(0, 1);
  lcd.print("L1:");
  lcd.print(led1State ? "ON " : "OFF");
  lcd.print(" L2:");
  lcd.print(led2State ? "ON " : "OFF");
  lcd.print(magnetClosed ? " M:CE" : " M:AB");
}

void showBootMessage() {
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Edificio IoT");
  lcd.setCursor(0, 1);
  lcd.print("Iniciando...");
}

void setCochera(bool abrir, unsigned long autoCloseMs = 0, bool sonarBuzzer = false) {
  cocheraAbierta = abrir;
  cocheraServo.write(abrir ? ANGULO_ABIERTA : ANGULO_CERRADA);
  cocheraCloseAt = (abrir && autoCloseMs > 0) ? (millis() + autoCloseMs) : 0;

  if (abrir && sonarBuzzer) {
    beep(140);
  }

  updateDisplay();
  Serial.printf("Cochera (GPIO 25): %s\n", abrir ? "ABIERTA" : "CERRADA");
}

void updateCocheraTimer() {
  if (cocheraAbierta && cocheraCloseAt > 0 && millis() >= cocheraCloseAt) {
    setCochera(false, 0, false);
  }
}

void updateMagnetAndAlarm() {
  unsigned long now = millis();
  magnetClosed = readMagnetClosed();

  if (magnetClosed != lastMagnetClosed) {
    lastMagnetClosed = magnetClosed;
    Serial.printf("Sensor magnetico (GPIO 27): %s\n", magnetClosed ? "CERRADO" : "ABIERTO");

    if (magnetClosed) {
      setBuzzerDirect(false);
      buzzerNextToggleAt = 0;
    } else {
      setBuzzerDirect(true);
      buzzerNextToggleAt = now + ALARM_ON_MS;
    }
    updateDisplay();
  }

  if (magnetClosed) {
    if (buzzerPinOn) setBuzzerDirect(false);
    return;
  }

  if (now < rfidAuthorizedUntil) {
    if (buzzerPinOn) setBuzzerDirect(false);
    return;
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

  lastUid = readUidHex();
  rfidAuthorizedUntil = millis() + RFID_GRACE_MS;
  Serial.println("Tarjeta RFID detectada UID: " + lastUid);
  beep(120);

  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("Acceso RFID OK");
  lcd.setCursor(0, 1);
  lcd.print(lastUid.substring(0, 16));

  setCochera(true, TIEMPO_APERTURA_MS, false);

  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
}

String buildHtmlPage() {
  String html = R"rawliteral(
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Edificio IoT</title>
  <style>
    :root {
      --bg: #0f172a;
      --card: #1e293b;
      --line: #334155;
      --text: #f8fafc;
      --muted: #94a3b8;
      --green: #16a34a;
      --blue: #2563eb;
      --amber: #d97706;
      --neutral: #334155;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px 16px 48px;
      background: var(--bg);
      color: var(--text);
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      line-height: 1.45;
    }
    .wrap { max-width: 560px; margin: 0 auto; }
    header {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      margin-bottom: 18px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--line);
    }
    h1 { margin: 0; font-size: 1.35rem; font-weight: 700; }
    .sub { font-size: 0.85rem; color: var(--muted); }
    .card {
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: 12px;
      padding: 16px;
      margin-bottom: 14px;
    }
    .card-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
      gap: 8px;
    }
    h2 { margin: 0; font-size: 1rem; font-weight: 600; color: #e2e8f0; }
    .badge {
      font-size: 0.78rem;
      padding: 3px 9px;
      border-radius: 999px;
      background: #0f172a;
      color: #cbd5e1;
      border: 1px solid var(--line);
      white-space: nowrap;
    }
    button, .btn-link {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      padding: 11px 12px;
      margin-bottom: 8px;
      font-family: inherit;
      font-size: 0.92rem;
      font-weight: 600;
      color: var(--text);
      background: var(--neutral);
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 8px;
      cursor: pointer;
      text-decoration: none;
      transition: filter 0.12s ease, opacity 0.12s ease;
    }
    button:hover, .btn-link:hover { filter: brightness(1.08); }
    button.on { background: var(--green); color: #fff; }
    button.off { background: var(--neutral); color: #e2e8f0; }
    button.act, .btn-link.act { background: var(--blue); color: #fff; }
    button.warn { background: var(--amber); color: #fff; }
    button.ghost { background: #0f172a; color: #cbd5e1; border: 1px solid var(--line); }
    .row { display: flex; gap: 8px; }
    .row > * { flex: 1; }
    .grid4 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; margin-top: 2px; }
    .grid4 button { font-size: 0.85rem; padding: 10px; margin-bottom: 0; }
    .card > button:last-child, .row:last-child > *, .grid4 { margin-bottom: 0; }
    .meta {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 8px 0;
      font-size: 0.9rem;
      gap: 12px;
    }
    .meta + .meta { border-top: 1px solid var(--line); }
    .meta span:first-child { color: var(--muted); }
    .meta strong { font-weight: 600; text-align: right; word-break: break-all; }
    .cam-box {
      margin-top: 10px;
      border-radius: 8px;
      overflow: hidden;
      border: 1px solid var(--line);
      background: #0f172a;
      display: none;
    }
    .cam-box.show { display: block; }
    .cam-box img { width: 100%; height: auto; display: block; }
    .hint { font-size: 0.8rem; color: var(--muted); margin-top: 6px; }
    @media (max-width: 440px) {
      .grid4 { grid-template-columns: 1fr; }
      .row { flex-direction: column; gap: 0; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <h1>Edificio IoT</h1>
      <span class="sub">Control General</span>
    </header>

    <section class="card">
      <div class="card-head">
        <h2>Piso 1 — Iluminación</h2>
        <span class="badge">ESP32 #1</span>
      </div>
      <button id="b1" class="off" onclick="toggle('l1')">LED 1 (GPIO 33): <span id="t1">OFF</span></button>
      <button id="b2" class="off" onclick="toggle('l2')">LED 2 (GPIO 32): <span id="t2">OFF</span></button>
      <div class="row">
        <button class="act" onclick="setAll(1)">Todos ON</button>
        <button class="off" onclick="setAll(0)">Todos OFF</button>
      </div>
    </section>

    <section class="card">
      <div class="card-head">
        <h2>Cochera y Alarma</h2>
        <span class="badge" id="gateTxt">CERRADA</span>
      </div>
      <div class="row">
        <button class="on" onclick="setGate(1)">Abrir Cochera</button>
        <button class="warn" onclick="setGate(0)">Cerrar Cochera</button>
      </div>
      <button class="act" onclick="testBeep()">Probar Buzzer</button>
    </section>

    <section class="card">
      <div class="card-head">
        <h2>Cámara de Acceso</h2>
        <span class="badge" id="camIpBadge"></span>
      </div>
      <div class="row">
        <a id="camLink" class="btn-link act" href="#" target="_blank" rel="noopener">Abrir Cámara</a>
        <button class="ghost" onclick="togglePreview()">Vista Rápida</button>
      </div>
      <div id="camBox" class="cam-box">
        <img id="camImg" alt="Vista ESP32-CAM" />
      </div>
      <div class="hint">Si la vista rápida no carga por el puerto de stream, usa "Abrir Cámara".</div>
    </section>

    <section class="card">
      <div class="card-head">
        <h2>Piso 2</h2>
        <span class="badge">G32 · G33 · G25 · G26</span>
      </div>
      <div class="row">
        <button class="on" onclick="setFloor(2, 1)">Piso 2 ON</button>
        <button class="off" onclick="setFloor(2, 0)">Piso 2 OFF</button>
      </div>
      <div class="grid4" id="floor2Leds"></div>
    </section>

    <section class="card">
      <div class="card-head">
        <h2>Piso 3</h2>
        <span class="badge">G27 · G14 · G13 · G16</span>
      </div>
      <div class="row">
        <button class="on" onclick="setFloor(3, 1)">Piso 3 ON</button>
        <button class="off" onclick="setFloor(3, 0)">Piso 3 OFF</button>
      </div>
      <div class="grid4" id="floor3Leds"></div>
    </section>

    <section class="card">
      <div class="card-head">
        <h2>Piso 4</h2>
        <span class="badge">G17 · G18 · G19 · G23</span>
      </div>
      <div class="row">
        <button class="on" onclick="setFloor(4, 1)">Piso 4 ON</button>
        <button class="off" onclick="setFloor(4, 0)">Piso 4 OFF</button>
      </div>
      <div class="grid4" id="floor4Leds"></div>
    </section>

    <section class="card">
      <div class="card-head">
        <h2>Pisos 2–4</h2>
        <span class="badge" id="esp2IpBadge"></span>
      </div>
      <div class="row">
        <button class="act" onclick="setAllEsp2(1)">Todos ON</button>
        <button class="off" onclick="setAllEsp2(0)">Todos OFF</button>
      </div>
    </section>

    <section class="card">
      <div class="card-head">
        <h2>Seguridad y Acceso</h2>
      </div>
      <div class="meta"><span>Sensor Magnético (GPIO 27)</span><strong id="magTxt">CERRADO</strong></div>
      <div class="meta"><span>Último UID RFID</span><strong id="uid">Ninguna</strong></div>
    </section>
  </div>

  <script>
    const ESP2_IP = ")rawliteral" + String(ESP32_2_IP) + R"rawliteral(";
    const CAM_IP  = ")rawliteral" + String(ESP32_CAM_IP) + R"rawliteral(";
    const ESP2_BASE = "http://" + ESP2_IP;
    const CAM_URL   = "http://" + CAM_IP;

    document.getElementById("esp2IpBadge").textContent = ESP2_IP;
    document.getElementById("camIpBadge").textContent = CAM_IP;
    document.getElementById("camLink").href = CAM_URL;

    let previewOpen = false;
    function togglePreview() {
      previewOpen = !previewOpen;
      const box = document.getElementById("camBox");
      const img = document.getElementById("camImg");
      if (previewOpen) {
        img.src = CAM_URL + ":81/stream";
        box.classList.add("show");
      } else {
        img.src = "";
        box.classList.remove("show");
      }
    }

    const pinMap = [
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
      { idx: 11, piso: 4, num: 4, gpio: 23 }
    ];
    let esp2States = new Array(12).fill(false);

    function renderLedButtons() {
      for (const item of pinMap) {
        const container = document.getElementById("floor" + item.piso + "Leds");
        const btn = document.createElement("button");
        btn.id = "ledBtn_" + item.idx;
        btn.className = "off";
        btn.innerHTML = `LED ${item.num} (G${item.gpio}): <span id="ledTxt_${item.idx}">OFF</span>`;
        btn.onclick = () => toggleEsp2Led(item.idx);
        container.appendChild(btn);
      }
    }

    function applyEsp2Ui() {
      for (let i = 0; i < 12; i++) {
        const val = !!esp2States[i];
        const b = document.getElementById("ledBtn_" + i);
        const t = document.getElementById("ledTxt_" + i);
        if (b && t) {
          t.textContent = val ? "ON" : "OFF";
          b.className = val ? "on" : "off";
        }
      }
    }

    async function refreshEsp2() {
      try {
        const r = await fetch(ESP2_BASE + "/status", { cache: "no-store" });
        const d = await r.json();
        if (Array.isArray(d.leds) && d.leds.length === 12) {
          esp2States = d.leds;
          applyEsp2Ui();
        }
      } catch (e) {}
    }

    async function toggleEsp2Led(idx) {
      const nextState = esp2States[idx] ? 0 : 1;
      try {
        const r = await fetch(`${ESP2_BASE}/led?idx=${idx}&state=${nextState}`);
        const d = await r.json();
        if (Array.isArray(d.leds)) esp2States = d.leds;
        applyEsp2Ui();
      } catch (e) {}
    }

    async function setFloor(piso, state) {
      try {
        const r = await fetch(`${ESP2_BASE}/floor?piso=${piso}&state=${state}`);
        const d = await r.json();
        if (Array.isArray(d.leds)) esp2States = d.leds;
        applyEsp2Ui();
      } catch (e) {}
    }

    async function setAllEsp2(state) {
      try {
        const r = await fetch(`${ESP2_BASE}/all?state=${state}`);
        const d = await r.json();
        if (Array.isArray(d.leds)) esp2States = d.leds;
        applyEsp2Ui();
      } catch (e) {}
    }

    async function refresh() {
      const r = await fetch('/status');
      const d = await r.json();
      applyUi('b1', 't1', d.l1);
      applyUi('b2', 't2', d.l2);
      document.getElementById('gateTxt').textContent = d.cochera ? 'ABIERTA' : 'CERRADA';
      document.getElementById('magTxt').textContent = d.magnet ? 'CERRADO' : 'ABIERTO';
      document.getElementById('uid').textContent = d.uid;
      refreshEsp2();
    }

    function applyUi(btnId, txtId, val) {
      const b = document.getElementById(btnId);
      const t = document.getElementById(txtId);
      t.textContent = val ? 'ON' : 'OFF';
      b.className = val ? 'on' : 'off';
    }

    async function toggle(led) {
      await fetch('/toggle?led=' + led);
      refresh();
    }

    async function setAll(val) {
      await fetch('/all?state=' + val);
      refresh();
    }

    async function setGate(open) {
      await fetch('/cochera?open=' + open);
      refresh();
    }

    async function testBeep() {
      await fetch('/beep');
    }

    renderLedButtons();
    refresh();
    setInterval(refresh, 1000);
  </script>
</body>
</html>
)rawliteral";
  return html;
}

void handleRoot() {
  server.send(200, "text/html", buildHtmlPage());
}

void handleStatus() {
  String json = "{\"l1\":" + String(led1State ? "true" : "false") +
                ",\"l2\":" + String(led2State ? "true" : "false") +
                ",\"cochera\":" + String(cocheraAbierta ? "true" : "false") +
                ",\"magnet\":" + String(magnetClosed ? "true" : "false") +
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
        lcd.clear();
        lcd.setCursor(0, 0);
        lcd.print("Edificio IoT");
        lcd.setCursor(0, 1);
        lcd.print(WiFi.status() == WL_CONNECTED ? WiFi.localIP().toString() : "Sin WiFi");
        Serial.printf("LED1:%s LED2:%s Cochera:%s Mag:%s UID:%s IP:%s\n",
                      led1State ? "ON" : "OFF", led2State ? "ON" : "OFF",
                      cocheraAbierta ? "ABIERTA" : "CERRADA",
                      magnetClosed ? "CERRADO" : "ABIERTO",
                      lastUid.c_str(), WiFi.localIP().toString().c_str());
        break;
      case '7': setCochera(true, 0, false); break;
      case '8': setCochera(false, 0, false); break;
      case '0':
      default: printMenu(); break;
    }
  }
}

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
  } else {
    Serial.println("\nSin WiFi (modo local activo).");
  }

  delay(1000);
  updateDisplay();
  printMenu();

  server.on("/", HTTP_GET, handleRoot);
  server.on("/status", HTTP_GET, handleStatus);
  server.on("/toggle", HTTP_GET, handleToggle);
  server.on("/all", HTTP_GET, handleAll);
  server.on("/cochera", HTTP_GET, handleCochera);
  server.on("/beep", HTTP_GET, handleBeep);
  server.begin();
}

void loop() {
  server.handleClient();
  handleSerialCommand();
  handleRfidScan();
  updateCocheraTimer();
  updateMagnetAndAlarm();
}