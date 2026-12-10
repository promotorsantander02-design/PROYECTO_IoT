#include "esp_camera.h"
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include "esp_http_server.h"

const char* ssid = "LAB11IOT";
const char* password = "12345678";

// URL en Vercel para transmitir video en vivo a cualquier celular/PC con internet (4G/5G/otro WiFi)
const char* CLOUD_CAM_URL = "https://proyecto-io-t-xi.vercel.app/api/iot/cam-frame";
#define CLOUD_FRAME_MS 450

WiFiClientSecure cloudCamClient;
HTTPClient cloudCamHttp;
bool cloudCamReady = false;
unsigned long lastCloudFrameAt = 0;

// Pinout AI Thinker ESP32-CAM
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

// LED flash integrado (GPIO 4)
#define FLASH_LED_PIN      4

httpd_handle_t camera_httpd = NULL;
httpd_handle_t stream_httpd = NULL;
bool flashState = false;

static const char* INDEX_HTML = R"rawliteral(
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Cámara Acceso — Edificio IoT</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px 16px 40px;
      background: #0f172a;
      color: #f8fafc;
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
    }
    .wrap { max-width: 640px; margin: 0 auto; }
    header {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      margin-bottom: 16px;
      padding-bottom: 10px;
      border-bottom: 1px solid #334155;
    }
    h1 { margin: 0; font-size: 1.25rem; }
    .sub { color: #94a3b8; font-size: 0.85rem; }
    .card {
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 12px;
      padding: 14px;
      margin-bottom: 14px;
    }
    .stream-wrap {
      border-radius: 8px;
      overflow: hidden;
      background: #090d16;
      border: 1px solid #334155;
      margin-bottom: 12px;
    }
    img { width: 100%; height: auto; display: block; }
    .row { display: flex; gap: 8px; }
    button {
      flex: 1;
      padding: 11px;
      font-size: 0.9rem;
      font-weight: 600;
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 8px;
      cursor: pointer;
      color: #fff;
      background: #2563eb;
    }
    button.sec { background: #334155; color: #e2e8f0; }
    button.on { background: #16a34a; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <h1>Cámara de Acceso</h1>
      <span class="sub">ESP32-CAM · LAB11IOT</span>
    </header>
    <div class="card">
      <div class="stream-wrap">
        <img id="stream" src="" alt="Transmisión en vivo" />
      </div>
      <div class="row">
        <button id="flashBtn" class="sec" onclick="toggleFlash()">Flash LED: OFF</button>
        <button class="sec" onclick="reloadStream()">Recargar Video</button>
      </div>
    </div>
  </div>
  <script>
    const host = window.location.hostname;
    const streamEl = document.getElementById("stream");
    function reloadStream() {
      streamEl.src = "http://" + host + ":81/stream?t=" + Date.now();
    }
    async function toggleFlash() {
      const r = await fetch("/flash");
      const txt = await r.text();
      const isOn = txt.trim() === "ON";
      const btn = document.getElementById("flashBtn");
      btn.textContent = "Flash LED: " + (isOn ? "ON" : "OFF");
      btn.className = isOn ? "on" : "sec";
    }
    reloadStream();
  </script>
</body>
</html>
)rawliteral";

static esp_err_t index_handler(httpd_req_t *req) {
  httpd_resp_set_type(req, "text/html");
  return httpd_resp_send(req, INDEX_HTML, HTTPD_RESP_USE_STRLEN);
}

static esp_err_t flash_handler(httpd_req_t *req) {
  flashState = !flashState;
  digitalWrite(FLASH_LED_PIN, flashState ? HIGH : LOW);
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");
  httpd_resp_set_type(req, "text/plain");
  return httpd_resp_send(req, flashState ? "ON" : "OFF", HTTPD_RESP_USE_STRLEN);
}

static esp_err_t stream_handler(httpd_req_t *req) {
  camera_fb_t *fb = NULL;
  esp_err_t res = ESP_OK;
  size_t _jpg_buf_len = 0;
  uint8_t *_jpg_buf = NULL;
  char part_buf[64];

  res = httpd_resp_set_type(req, "multipart/x-mixed-replace; boundary=frame");
  if (res != ESP_OK) return res;
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");

  while (true) {
    fb = esp_camera_fb_get();
    if (!fb) {
      Serial.println("Error capturando frame");
      res = ESP_FAIL;
    } else {
      if (fb->format != PIXFORMAT_JPEG) {
        bool jpeg_converted = frame2jpg(fb, 80, &_jpg_buf, &_jpg_buf_len);
        esp_camera_fb_return(fb);
        fb = NULL;
        if (!jpeg_converted) {
          Serial.println("Error convirtiendo a JPEG");
          res = ESP_FAIL;
        }
      } else {
        _jpg_buf_len = fb->len;
        _jpg_buf = fb->buf;
      }
    }

    if (res == ESP_OK) {
      size_t hlen = snprintf(part_buf, sizeof(part_buf),
                             "--frame\r\nContent-Type: image/jpeg\r\nContent-Length: %u\r\n\r\n",
                             _jpg_buf_len);
      res = httpd_resp_send_chunk(req, part_buf, hlen);
    }
    if (res == ESP_OK) {
      res = httpd_resp_send_chunk(req, (const char *)_jpg_buf, _jpg_buf_len);
    }
    if (res == ESP_OK) {
      res = httpd_resp_send_chunk(req, "\r\n", 2);
    }

    if (fb) {
      esp_camera_fb_return(fb);
      fb = NULL;
      _jpg_buf = NULL;
    } else if (_jpg_buf) {
      free(_jpg_buf);
      _jpg_buf = NULL;
    }

    if (res != ESP_OK) break;
  }
  return res;
}

void startCameraServer() {
  httpd_config_t config = HTTPD_DEFAULT_CONFIG();
  config.server_port = 80;

  httpd_uri_t index_uri = {
    .uri       = "/",
    .method    = HTTP_GET,
    .handler   = index_handler,
    .user_ctx  = NULL
  };

  httpd_uri_t flash_uri = {
    .uri       = "/flash",
    .method    = HTTP_GET,
    .handler   = flash_handler,
    .user_ctx  = NULL
  };

  if (httpd_start(&camera_httpd, &config) == ESP_OK) {
    httpd_register_uri_handler(camera_httpd, &index_uri);
    httpd_register_uri_handler(camera_httpd, &flash_uri);
  }

  config.server_port = 81;
  config.ctrl_port += 1;
  httpd_uri_t stream_uri = {
    .uri       = "/stream",
    .method    = HTTP_GET,
    .handler   = stream_handler,
    .user_ctx  = NULL
  };

  if (httpd_start(&stream_httpd, &config) == ESP_OK) {
    httpd_register_uri_handler(stream_httpd, &stream_uri);
  }
}

void setup() {
  Serial.begin(115200);
  delay(300);

  pinMode(FLASH_LED_PIN, OUTPUT);
  digitalWrite(FLASH_LED_PIN, LOW);

  camera_config_t config;
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer = LEDC_TIMER_0;
  config.pin_d0 = Y2_GPIO_NUM;
  config.pin_d1 = Y3_GPIO_NUM;
  config.pin_d2 = Y4_GPIO_NUM;
  config.pin_d3 = Y5_GPIO_NUM;
  config.pin_d4 = Y6_GPIO_NUM;
  config.pin_d5 = Y7_GPIO_NUM;
  config.pin_d6 = Y8_GPIO_NUM;
  config.pin_d7 = Y9_GPIO_NUM;
  config.pin_xclk = XCLK_GPIO_NUM;
  config.pin_pclk = PCLK_GPIO_NUM;
  config.pin_vsync = VSYNC_GPIO_NUM;
  config.pin_href = HREF_GPIO_NUM;
  config.pin_sccb_sda = SIOD_GPIO_NUM;
  config.pin_sccb_scl = SIOC_GPIO_NUM;
  config.pin_pwdn = PWDN_GPIO_NUM;
  config.pin_reset = RESET_GPIO_NUM;
  config.xclk_freq_hz = 20000000;
  config.pixel_format = PIXFORMAT_JPEG;

  if (psramFound()) {
    config.frame_size = FRAMESIZE_CIF; // 400x296 nitido y ultra rapido para subir a la nube
    config.jpeg_quality = 15;
    config.fb_count = 2;
  } else {
    config.frame_size = FRAMESIZE_QVGA; // 320x240 si no hay PSRAM
    config.jpeg_quality = 16;
    config.fb_count = 1;
  }

  esp_err_t err = esp_camera_init(&config);
  if (err != ESP_OK) {
    Serial.printf("Error al iniciar camara: 0x%x\n", err);
    return;
  }

  WiFi.begin(ssid, password);
  Serial.print("Conectando a WiFi");
  unsigned long startAttempt = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - startAttempt < 12000) {
    delay(400);
    Serial.print(".");
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\nESP32-CAM conectada. IP: " + WiFi.localIP().toString());
    startCameraServer();
    cloudCamClient.setInsecure();
    cloudCamHttp.setReuse(true);
    cloudCamHttp.setConnectTimeout(1500);
    cloudCamHttp.setTimeout(2500);
    cloudCamReady = true;
  } else {
    Serial.println("\nNo se pudo conectar a WiFi.");
  }
}

void pushFrameToCloud() {
  if (!cloudCamReady || WiFi.status() != WL_CONNECTED) return;
  unsigned long now = millis();
  if (now - lastCloudFrameAt < CLOUD_FRAME_MS) return;
  lastCloudFrameAt = now;

  camera_fb_t *fb = esp_camera_fb_get();
  if (!fb) return;

  if (cloudCamHttp.begin(cloudCamClient, CLOUD_CAM_URL)) {
    cloudCamHttp.addHeader("Content-Type", "image/jpeg");
    int code = cloudCamHttp.POST(fb->buf, fb->len);
    if (code == 200) {
      String reply = cloudCamHttp.getString();
      reply.trim();
      if (reply == "flash:1") {
        flashState = true;
        digitalWrite(FLASH_LED_PIN, HIGH);
      } else if (reply == "flash:0") {
        flashState = false;
        digitalWrite(FLASH_LED_PIN, LOW);
      }
    } else if (code < 0) {
      cloudCamHttp.end();
    }
  }
  esp_camera_fb_return(fb);
}

void loop() {
  pushFrameToCloud();
  delay(20);
}