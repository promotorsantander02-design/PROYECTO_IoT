#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <WebServer.h>

const char* ssid = "LAB11IOT";
const char* password = "12345678";

// URL de tu backend en Vercel para recibir comandos desde cualquier internet (4G/5G/otro WiFi)
const char* CLOUD_COMMANDS_URL = "https://proyecto-io-t-xi.vercel.app/api/iot/commands?device=esp32_2&format=plain";
#define CLOUD_POLL_MS 2200
unsigned long lastCloudPollAt = 0;

// Piso 2 (Depto. 1): 32, 33, 25, 26
// Piso 3 (Depto. 2): 27, 14, 13, 16
// Piso 4 (Depto. 3): 17, 18, 19, 23
const int NUM_LEDS = 12;
const int LED_PINS[NUM_LEDS] = {
  32, 33, 25, 26, // Piso 2 (indices 0..3)
  27, 14, 13, 16, // Piso 3 (indices 4..7)
  17, 18, 19, 23  // Piso 4 (indices 8..11)
};

bool ledStates[NUM_LEDS] = {false};

WebServer server(80);

void sendCorsHeaders() {
  server.sendHeader("Access-Control-Allow-Origin", "*");
  server.sendHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  server.sendHeader("Access-Control-Allow-Headers", "*");
}

void setSingleLed(int idx, bool on) {
  if (idx < 0 || idx >= NUM_LEDS) return;
  ledStates[idx] = on;
  digitalWrite(LED_PINS[idx], on ? HIGH : LOW);
}

void setFloorLeds(int floorNum, bool on) {
  int startIdx = -1;
  if (floorNum == 2) startIdx = 0;
  else if (floorNum == 3) startIdx = 4;
  else if (floorNum == 4) startIdx = 8;

  if (startIdx < 0) return;
  for (int i = startIdx; i < startIdx + 4; i++) {
    setSingleLed(i, on);
  }
}

void setAllLeds(bool on) {
  for (int i = 0; i < NUM_LEDS; i++) {
    setSingleLed(i, on);
  }
}

String buildStatusJson() {
  String json = "{\"leds\":[";
  for (int i = 0; i < NUM_LEDS; i++) {
    if (i > 0) json += ",";
    json += (ledStates[i] ? "true" : "false");
  }
  json += "]}";
  return json;
}

void handleOptions() {
  sendCorsHeaders();
  server.send(204);
}

void handleStatus() {
  sendCorsHeaders();
  server.send(200, "application/json", buildStatusJson());
}

void handleLed() {
  sendCorsHeaders();
  if (server.hasArg("idx") && server.hasArg("state")) {
    int idx = server.arg("idx").toInt();
    bool on = (server.arg("state") == "1" || server.arg("state") == "true");
    setSingleLed(idx, on);
  }
  server.send(200, "application/json", buildStatusJson());
}

void handleFloor() {
  sendCorsHeaders();
  if (server.hasArg("piso") && server.hasArg("state")) {
    int piso = server.arg("piso").toInt();
    bool on = (server.arg("state") == "1" || server.arg("state") == "true");
    setFloorLeds(piso, on);
  }
  server.send(200, "application/json", buildStatusJson());
}

void handleAll() {
  sendCorsHeaders();
  if (server.hasArg("state")) {
    bool on = (server.arg("state") == "1" || server.arg("state") == "true");
    setAllLeds(on);
  }
  server.send(200, "application/json", buildStatusJson());
}

void executeCloudCommandLine(String cmd) {
  cmd.trim();
  if (cmd.length() == 0) return;
  Serial.println("Comando nube ESP32 #2: " + cmd);

  if (cmd.startsWith("set_led:")) {
    int sep = cmd.indexOf(':', 8);
    if (sep > 0) {
      int idx = cmd.substring(8, sep).toInt();
      bool st = cmd.substring(sep + 1) == "1";
      setSingleLed(idx, st);
    }
  } else if (cmd.startsWith("toggle_led:")) {
    int idx = cmd.substring(11).toInt();
    if (idx >= 0 && idx < NUM_LEDS) {
      setSingleLed(idx, !ledStates[idx]);
    }
  } else if (cmd.startsWith("floor:")) {
    int sep = cmd.indexOf(':', 6);
    if (sep > 0) {
      int piso = cmd.substring(6, sep).toInt();
      bool st = cmd.substring(sep + 1) == "1";
      setFloorLeds(piso, st);
    }
  } else if (cmd == "all_leds:1" || cmd == "all_leds:0") {
    setAllLeds(cmd.endsWith(":1"));
  }
}

void pollCloudCommands() {
  if (WiFi.status() != WL_CONNECTED) return;
  unsigned long now = millis();
  if (now - lastCloudPollAt < CLOUD_POLL_MS) return;
  lastCloudPollAt = now;

  WiFiClientSecure client;
  client.setInsecure();
  HTTPClient http;
  http.setConnectTimeout(1200);
  http.setTimeout(1500);

  if (!http.begin(client, CLOUD_COMMANDS_URL)) return;
  int code = http.GET();
  if (code == 200) {
    String body = http.getString();
    int start = 0;
    while (start < (int)body.length()) {
      int nl = body.indexOf('\n', start);
      if (nl < 0) nl = body.length();
      executeCloudCommandLine(body.substring(start, nl));
      start = nl + 1;
    }
  }
  http.end();
}

void setup() {
  Serial.begin(115200);
  delay(300);

  for (int i = 0; i < NUM_LEDS; i++) {
    pinMode(LED_PINS[i], OUTPUT);
    digitalWrite(LED_PINS[i], LOW);
    ledStates[i] = false;
  }

  WiFi.begin(ssid, password);
  unsigned long startAttempt = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startAttempt < 10000) {
    delay(400);
    Serial.print(".");
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\nESP32 #2 conectada. IP: " + WiFi.localIP().toString());
  } else {
    Serial.println("\nESP32 #2 sin WiFi.");
  }

  server.on("/status", HTTP_GET, handleStatus);
  server.on("/led", HTTP_GET, handleLed);
  server.on("/floor", HTTP_GET, handleFloor);
  server.on("/all", HTTP_GET, handleAll);

  server.onNotFound([]() {
    if (server.method() == HTTP_OPTIONS) {
      handleOptions();
    } else {
      sendCorsHeaders();
      server.send(404, "text/plain", "No encontrado");
    }
  });

  server.begin();
}

void loop() {
  server.handleClient();
  pollCloudCommands();
}
