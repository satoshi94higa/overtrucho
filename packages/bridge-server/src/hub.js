import http from "node:http";
import { randomUUID } from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import {
  DEFAULT_HOST,
  DEFAULT_PORT,
  validateTransferPayload,
  enrichNodesWithParametric
} from "@overtrucho/protocol";
import { prepareTransferGradients } from "./aepx-gradient.js";

export const HUB_VERSION = "0.5.0";

const DASHBOARD_HTML = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Overtrucho Hub</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #141518;
      --panel: #1d1f24;
      --border: #2c3038;
      --text: #e8eaed;
      --muted: #9aa0a6;
      --accent: #ff5a36;
      --ok: #34c759;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
    }
    .wrap { max-width: 780px; margin: 0 auto; }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 20px;
      padding-bottom: 14px;
      border-bottom: 1px solid var(--border);
    }
    h1 { margin: 0; font-size: 20px; letter-spacing: 0.3px; }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      padding: 4px 10px;
      border-radius: 999px;
      background: var(--panel);
      border: 1px solid var(--border);
    }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--ok); }
    .card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 16px;
      margin-bottom: 16px;
    }
    .card h2 { margin: 0 0 12px; font-size: 13px; text-transform: uppercase; color: var(--muted); letter-spacing: 0.6px; }
    .client {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 10px 12px;
      border-radius: 8px;
      background: #17181c;
      border: 1px solid var(--border);
      margin-bottom: 8px;
    }
    .client:last-child { margin-bottom: 0; }
    .app-tag {
      font-size: 11px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 4px;
      background: rgba(255, 90, 54, 0.18);
      color: #ff8c73;
      margin-right: 8px;
    }
    .muted { color: var(--muted); font-size: 12px; }
    .log {
      font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
      font-size: 12px;
      max-height: 240px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .log-row { padding: 6px 8px; border-radius: 6px; background: #17181c; border: 1px solid #24272e; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <h1>Overtrucho Hub</h1>
      <span class="badge"><span class="dot" id="dot"></span><span id="status">Conectado</span></span>
    </header>
    <div class="card">
      <h2>Aplicaciones Creative Cloud conectadas</h2>
      <div id="clients"><div class="muted">Ninguna app conectada todavía.</div></div>
    </div>
    <div class="card">
      <h2>Registro en vivo</h2>
      <div class="log" id="log"><div class="muted">Esperando actividad...</div></div>
    </div>
  </div>
  <script>
    const clientsEl = document.getElementById("clients");
    const logEl = document.getElementById("log");
    const statusEl = document.getElementById("status");
    const dotEl = document.getElementById("dot");

    function appendLog(msg) {
      if (logEl.firstElementChild && logEl.firstElementChild.classList.contains("muted")) {
        logEl.innerHTML = "";
      }
      const row = document.createElement("div");
      row.className = "log-row";
      row.textContent = "[" + new Date().toLocaleTimeString() + "] " + msg;
      logEl.prepend(row);
    }

    function renderClients(clients) {
      if (!clients || clients.length === 0) {
        clientsEl.innerHTML = '<div class="muted">Ninguna app conectada todavía.</div>';
        return;
      }
      clientsEl.innerHTML = clients.map(c =>
        '<div class="client">' +
          '<div><span class="app-tag">' + c.appId + '</span><strong>' + c.appName + ' ' + (c.appVersion || '') + '</strong></div>' +
          '<div class="muted">' + (c.documentName || 'Sin documento') + '</div>' +
        '</div>'
      ).join("");
    }

    function connect() {
      const proto = location.protocol === "https:" ? "wss://" : "ws://";
      const ws = new WebSocket(proto + location.host + "/ws");
      ws.onopen = () => {
        statusEl.textContent = "En línea";
        dotEl.style.background = "#34c759";
        ws.send(JSON.stringify({ type: "watch" }));
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === "clients_update" || msg.type === "watch_ack") {
            renderClients(msg.clients);
          } else if (msg.type === "activity_log") {
            appendLog(msg.message);
          }
        } catch (_) {}
      };
      ws.onclose = () => {
        statusEl.textContent = "Reconectando...";
        dotEl.style.background = "#ff9f0a";
        setTimeout(connect, 2000);
      };
    }
    connect();
  </script>
</body>
</html>`;

/**
 * Crea una instancia del Hub local HTTP + WebSocket de Overtrucho.
 */
export function createHub({ host = DEFAULT_HOST, port = DEFAULT_PORT } = {}) {
  const clients = new Map();
  const watchers = new Set();
  const pendingTransfers = new Map();
  let heartbeatTimer = null;
  let actualPort = port;

  function serializeClients() {
    return Array.from(clients.values()).map((c) => ({
      clientId: c.clientId,
      appId: c.appId,
      appName: c.appName,
      appVersion: c.appVersion,
      documentName: c.documentName,
      connectedAt: c.connectedAt
    }));
  }

  function safeSend(ws, data) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data));
    }
  }

  function broadcastClients() {
    const payload = { type: "clients_update", clients: serializeClients() };
    for (const c of clients.values()) {
      safeSend(c.ws, payload);
    }
    for (const w of watchers) {
      safeSend(w, payload);
    }
  }

  function broadcastLog(message) {
    const payload = { type: "activity_log", message, ts: Date.now() };
    for (const w of watchers) {
      safeSend(w, payload);
    }
  }

  const server = http.createServer((req, res) => {
    const origin = req.headers.origin || "";
    if (
      origin.startsWith("http://localhost") ||
      origin.startsWith("http://127.0.0.1") ||
      origin === "file://" ||
      origin === "null"
    ) {
      res.setHeader("Access-Control-Allow-Origin", origin);
    } else {
      res.setHeader("Access-Control-Allow-Origin", "*");
    }
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || "/", `http://${req.headers.host || `${host}:${actualPort}`}`);

    if (req.method === "GET" && url.pathname === "/health") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(
        JSON.stringify({
          ok: true,
          name: "Overtrucho Hub",
          version: HUB_VERSION,
          port: actualPort,
          clients: serializeClients()
        })
      );
      return;
    }

    if (req.method === "POST" && url.pathname === "/shutdown") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true }));
      setTimeout(() => {
        stop().then(() => process.exit(0));
      }, 50);
      return;
    }

    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(DASHBOARD_HTML);
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: false, error: "Not found" }));
  });

  const wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", (ws) => {
    let registeredClientId = null;
    ws.isAlive = true;

    ws.on("pong", () => {
      ws.isAlive = true;
    });

    ws.on("message", (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString("utf8"));
      } catch {
        safeSend(ws, { type: "error", error: "JSON inválido" });
        return;
      }

      if (!msg || typeof msg !== "object") return;

      if (msg.type === "ping") {
        safeSend(ws, { type: "pong", ts: Date.now() });
        return;
      }

      if (msg.type === "watch") {
        watchers.add(ws);
        safeSend(ws, { type: "watch_ack", clients: serializeClients() });
        return;
      }

      if (msg.type === "register") {
        const clientId = msg.clientId || randomUUID();
        registeredClientId = clientId;
        clients.set(clientId, {
          clientId,
          appId: msg.appId || "UNKNOWN",
          appName: msg.appName || msg.appId || "Adobe App",
          appVersion: msg.appVersion || "",
          documentName: msg.documentName || "",
          connectedAt: Date.now(),
          ws
        });

        safeSend(ws, {
          type: "registered",
          clientId,
          clients: serializeClients()
        });
        broadcastClients();
        broadcastLog(`Conectado: ${msg.appName || msg.appId} (${msg.documentName || "Sin documento"})`);
        return;
      }

      if (msg.type === "state_update") {
        if (registeredClientId && clients.has(registeredClientId)) {
          const info = clients.get(registeredClientId);
          info.documentName = msg.documentName || "";
          broadcastClients();
        }
        return;
      }

      if (msg.type === "transfer") {
        const requestId = msg.requestId || randomUUID();
        const validation = validateTransferPayload(msg.payload);
        if (!validation.valid) {
          safeSend(ws, {
            type: "transfer_result",
            requestId,
            ok: false,
            error: `Payload inválido: ${validation.errors.join("; ")}`
          });
          return;
        }

        let target = null;
        if (msg.targetClientId && clients.has(msg.targetClientId)) {
          target = clients.get(msg.targetClientId);
        } else if (msg.targetAppId) {
          for (const c of clients.values()) {
            if (c.appId === msg.targetAppId && c.clientId !== registeredClientId) {
              target = c;
              break;
            }
          }
        }

        if (!target) {
          safeSend(ws, {
            type: "transfer_result",
            requestId,
            ok: false,
            error: "No hay instancia destino conectada"
          });
          broadcastLog(`Transferencia fallida (${msg.payload.action}): sin destino conectado.`);
          return;
        }

        if (msg.payload.action === "push_artwork" && target.appId === "AEFT") {
          if (!msg.payload.options || msg.payload.options.detectParametric !== false) {
            enrichNodesWithParametric(msg.payload.nodes);
          }
          prepareTransferGradients(msg.payload);
        }

        if (registeredClientId) {
          pendingTransfers.set(requestId, registeredClientId);
        }

        safeSend(target.ws, {
          type: "incoming_transfer",
          requestId,
          fromClientId: registeredClientId,
          payload: msg.payload
        });
        broadcastLog(
          `Transferencia ${msg.payload.action}: ${msg.payload.sourceApp} → ${target.appId} (${msg.payload.nodes ? msg.payload.nodes.length : 0} nodos)`
        );
        return;
      }

      if (msg.type === "transfer_result") {
        const senderId = pendingTransfers.get(msg.requestId);
        pendingTransfers.delete(msg.requestId);
        if (senderId && clients.has(senderId)) {
          safeSend(clients.get(senderId).ws, {
            type: "transfer_result",
            requestId: msg.requestId,
            ok: !!msg.ok,
            summary: msg.summary || "",
            error: msg.error || ""
          });
        }
        broadcastLog(
          msg.ok
            ? `Resultado OK: ${msg.summary || "Transferencia completada"}`
            : `Resultado ERROR: ${msg.error || "Error desconocido"}`
        );
      }
    });

    ws.on("close", () => {
      watchers.delete(ws);
      if (registeredClientId && clients.has(registeredClientId)) {
        const removed = clients.get(registeredClientId);
        clients.delete(registeredClientId);
        broadcastClients();
        broadcastLog(`Desconectado: ${removed.appName || removed.appId}`);
      }
    });
  });

  function start() {
    return new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, host, () => {
        server.removeListener("error", reject);
        const addr = server.address();
        actualPort = typeof addr === "object" && addr ? addr.port : port;
        heartbeatTimer = setInterval(() => {
          for (const ws of wss.clients) {
            if (ws.isAlive === false) {
              ws.terminate();
              continue;
            }
            ws.isAlive = false;
            ws.ping();
          }
        }, 15000);
        if (heartbeatTimer.unref) heartbeatTimer.unref();
        resolve({ host, port: actualPort });
      });
    });
  }

  function stop() {
    return new Promise((resolve) => {
      if (heartbeatTimer) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
      for (const ws of wss.clients) {
        try {
          ws.terminate();
        } catch {
          // ignore
        }
      }
      wss.close(() => {
        server.close(() => {
          clients.clear();
          watchers.clear();
          pendingTransfers.clear();
          resolve();
        });
      });
    });
  }

  return { start, stop, getClients: serializeClients };
}
