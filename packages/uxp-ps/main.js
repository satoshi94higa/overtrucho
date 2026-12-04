"use strict";

var uxp = require("uxp");
var photoshop = require("photoshop");
var psHost = require("./lib/ps-host.js");

var HUB_URL = "http://127.0.0.1:49210";
var WS_URL = "ws://127.0.0.1:49210/ws";

var dom = {
  hubDot: document.getElementById("hubDot"),
  hubStatus: document.getElementById("hubStatus"),
  targetSelect: document.getElementById("targetSelect"),
  btnReconnect: document.getElementById("btnReconnect"),
  btnPush: document.getElementById("btnPush"),
  btnPushLabel: document.getElementById("btnPushLabel"),
  btnCreateComp: document.getElementById("btnCreateComp"),
  btnCompLabel: document.getElementById("btnCompLabel"),
  btnPushGuides: document.getElementById("btnPushGuides"),
  btnPushSwatches: document.getElementById("btnPushSwatches"),
  chkSplitShapes: document.getElementById("chkSplitShapes"),
  chkCenterAnchor: document.getElementById("chkCenterAnchor"),
  chkParametric: document.getElementById("chkParametric"),
  chkRasterize: document.getElementById("chkRasterize"),
  selRasterScale: document.getElementById("selRasterScale"),
  chkUpdateMode: document.getElementById("chkUpdateMode"),
  statusLog: document.getElementById("statusLog"),
  dashboardLink: document.getElementById("dashboardLink")
};

var state = {
  clientId: null,
  ws: null,
  clients: [],
  documentName: "",
  reconnectTimer: null
};

function isToggleOn(el) {
  return !!(el && (el.classList.contains("is-active") || el.getAttribute("data-active") === "true"));
}

function setToggleOn(el, active) {
  if (!el) return;
  var on = !!active;
  var str = on ? "true" : "false";
  el.classList.toggle("is-active", on);
  el.setAttribute("data-active", str);
  el.setAttribute("aria-pressed", str);
}

function bindToggleChip(el, storageKey, defaultActive) {
  if (!el) return;
  try {
    var saved = localStorage.getItem(storageKey);
    if (saved !== null) {
      setToggleOn(el, saved === "true");
    } else {
      setToggleOn(el, defaultActive);
    }
  } catch (_) {
    setToggleOn(el, defaultActive);
  }

  el.addEventListener("click", function () {
    var next = !isToggleOn(el);
    setToggleOn(el, next);
    try { localStorage.setItem(storageKey, String(next)); } catch (_) {}
  });
}

function updateLayoutMode() {
  var w = window.innerWidth || 250;
  var h = window.innerHeight || 290;
  document.body.classList.remove("mode-full", "mode-narrow", "mode-ultra-narrow", "mode-strip");
  if (h < 130) {
    document.body.classList.add("mode-strip");
  } else if (w < 175) {
    document.body.classList.add("mode-narrow");
    if (w < 100) {
      document.body.classList.add("mode-ultra-narrow");
    }
  } else {
    document.body.classList.add("mode-full");
  }
}

function setStatus(msg, level) {
  dom.statusLog.textContent = msg;
  dom.statusLog.title = msg;
  dom.statusLog.className = "status-log" + (level ? " " + level : "");
}

function setHubBadge(online, text) {
  dom.hubDot.className = "logo-dot" + (online ? " ok" : " err");
  dom.hubDot.title = text;
  dom.hubStatus.textContent = text;
}

function setButtonsDisabled(disabled) {
  var on = !!disabled;
  dom.btnPush.classList.toggle("is-disabled", on);
  dom.btnCreateComp.classList.toggle("is-disabled", on);
  dom.btnPushGuides.classList.toggle("is-disabled", on);
  dom.btnPushSwatches.classList.toggle("is-disabled", on);
}

function updatePushLabel() {
  var selectedId = dom.targetSelect.value;
  var peer = state.clients.find(function (c) { return c.clientId === selectedId; });
  if (peer && peer.appId === "ILST") {
    if (dom.btnPushLabel) dom.btnPushLabel.textContent = "Push → AI";
    if (dom.btnCompLabel) dom.btnCompLabel.textContent = "Artboard";
  } else {
    if (dom.btnPushLabel) dom.btnPushLabel.textContent = "Push → AE";
    if (dom.btnCompLabel) dom.btnCompLabel.textContent = "Comp";
  }
}

function renderTargets() {
  var peers = state.clients.filter(function (c) {
    return c.clientId !== state.clientId && (c.appId === "AEFT" || c.appId === "ILST");
  });
  var prevVal = dom.targetSelect.value;
  dom.targetSelect.innerHTML = "";

  if (peers.length === 0) {
    var emptyOpt = document.createElement("option");
    emptyOpt.value = "";
    emptyOpt.textContent = "Sin AE / AI conectado";
    dom.targetSelect.appendChild(emptyOpt);
    updatePushLabel();
    return;
  }

  peers.forEach(function (c) {
    var opt = document.createElement("option");
    opt.value = c.clientId;
    var label = c.appName + (c.appVersion ? " " + c.appVersion : "");
    if (c.documentName) label += " — " + c.documentName;
    opt.textContent = label;
    dom.targetSelect.appendChild(opt);
  });

  if (prevVal && peers.some(function (p) { return p.clientId === prevVal; })) {
    dom.targetSelect.value = prevVal;
  } else {
    var aePeer = peers.find(function (p) { return p.appId === "AEFT"; });
    if (aePeer) dom.targetSelect.value = aePeer.clientId;
  }
  updatePushLabel();
}

function scheduleReconnect() {
  if (state.reconnectTimer) return;
  state.reconnectTimer = setTimeout(function () {
    state.reconnectTimer = null;
    connectWebSocket();
  }, 2500);
}

function getPsVersionSafe() {
  try {
    if (uxp.host && uxp.host.version) return String(uxp.host.version);
    if (photoshop.app && photoshop.app.version) return String(photoshop.app.version);
  } catch (_) {}
  return "";
}

function connectWebSocket() {
  if (state.reconnectTimer) {
    clearTimeout(state.reconnectTimer);
    state.reconnectTimer = null;
  }
  if (state.ws && (state.ws.readyState === WebSocket.OPEN || state.ws.readyState === WebSocket.CONNECTING)) {
    return;
  }

  var ws;
  try {
    ws = new WebSocket(WS_URL);
  } catch (e) {
    setHubBadge(false, "Sin Hub");
    setStatus("Iniciá Overtrucho en AE/AI o ejecutá npm run start:hub.", "err");
    scheduleReconnect();
    return;
  }

  state.ws = ws;

  ws.onopen = function () {
    setHubBadge(true, "Hub activo");
    var info = psHost.getDocumentInfo();
    state.documentName = info.ok ? info.documentName : "";
    ws.send(JSON.stringify({
      type: "register",
      appId: "PHXS",
      appName: "Photoshop",
      appVersion: getPsVersionSafe(),
      documentName: state.documentName
    }));
    setStatus("Listo para transferir desde Photoshop.", "ok");
  };

  ws.onmessage = function (ev) {
    var msg;
    try {
      msg = JSON.parse(ev.data);
    } catch (_) {
      return;
    }
    if (msg.type === "registered") {
      state.clientId = msg.clientId;
      state.clients = msg.clients || [];
      renderTargets();
    } else if (msg.type === "clients_update") {
      state.clients = msg.clients || [];
      renderTargets();
    } else if (msg.type === "incoming_transfer") {
      handleIncomingTransfer(msg);
    } else if (msg.type === "transfer_result") {
      setButtonsDisabled(false);
      if (msg.ok) {
        setStatus(msg.summary || "Enviado correctamente.", "ok");
      } else {
        setStatus(msg.error || "Error en transferencia.", "err");
      }
    }
  };

  ws.onclose = function () {
    state.ws = null;
    setButtonsDisabled(false);
    setHubBadge(false, "Desconectado");
    setStatus("Esperando Overtrucho Hub (iniciá el panel en AE/AI o el Hub).", "err");
    scheduleReconnect();
  };

  ws.onerror = function () {};
}

async function handleIncomingTransfer(msg) {
  setStatus("Recibiendo transferencia en Photoshop...");
  var res;
  try {
    res = await psHost.receiveTransfer(msg.payload);
  } catch (err) {
    res = {
      ok: false,
      error: "Error en Photoshop: " + (err && err.message ? err.message : String(err))
    };
  }

  if (state.ws && state.ws.readyState === WebSocket.OPEN) {
    state.ws.send(JSON.stringify({
      type: "transfer_result",
      requestId: msg.requestId,
      ok: !!(res && res.ok),
      summary: (res && res.summary) || "",
      error: (res && res.error) || ""
    }));
  }

  if (res && res.ok) {
    setStatus(res.summary || "Recibido en Photoshop.", "ok");
  } else {
    setStatus((res && res.error) || "Error recibiendo en Photoshop.", "err");
  }
}

function sendTransfer(payload, explicitTargetAppId) {
  if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
    setStatus("Hub desconectado. Reintentando...", "err");
    connectWebSocket();
    return;
  }

  var selectedId = dom.targetSelect.value || "";
  var selectedPeer = state.clients.find(function (c) { return c.clientId === selectedId; });
  var targetApp = explicitTargetAppId || (selectedPeer ? selectedPeer.appId : "AEFT");

  if (targetApp === "ILST" && payload.action === "create_comp") {
    payload = Object.assign({}, payload, { action: "create_artboard" });
  }

  setButtonsDisabled(true);
  var reqId = "ps_req_" + Date.now() + "_" + Math.floor(Math.random() * 10000);
  state.ws.send(JSON.stringify({
    type: "transfer",
    requestId: reqId,
    targetClientId: (selectedPeer && (!explicitTargetAppId || selectedPeer.appId === explicitTargetAppId))
      ? selectedId
      : undefined,
    targetAppId: targetApp,
    payload: payload
  }));
}

function restorePreferences() {
  bindToggleChip(dom.chkSplitShapes, "overtrucho.ps.splitShapes", true);
  bindToggleChip(dom.chkCenterAnchor, "overtrucho.ps.centerAnchor", true);
  bindToggleChip(dom.chkParametric, "overtrucho.ps.detectParametric", true);
  bindToggleChip(dom.chkRasterize, "overtrucho.ps.rasterize", false);
  bindToggleChip(dom.chkUpdateMode, "overtrucho.ps.updateMode", false);

  try {
    var rs = localStorage.getItem("overtrucho.ps.rasterScale");
    if (rs !== null) dom.selRasterScale.value = rs;
  } catch (_) {}

  dom.selRasterScale.addEventListener("change", function () {
    try { localStorage.setItem("overtrucho.ps.rasterScale", String(dom.selRasterScale.value)); } catch (_) {}
  });
}

function bindEvents() {
  window.addEventListener("resize", updateLayoutMode);
  dom.targetSelect.addEventListener("change", updatePushLabel);

  dom.btnReconnect.addEventListener("click", function () {
    connectWebSocket();
  });

  dom.dashboardLink.addEventListener("click", function (ev) {
    ev.preventDefault();
    try {
      uxp.shell.openExternal(HUB_URL);
    } catch (_) {}
  });

  dom.btnPush.addEventListener("click", async function () {
    if (dom.btnPush.classList.contains("is-disabled")) return;
    try {
      setStatus("Leyendo capas seleccionadas en Photoshop...");
      var options = {
        splitShapes: isToggleOn(dom.chkSplitShapes),
        centerAnchor: isToggleOn(dom.chkCenterAnchor),
        detectParametric: isToggleOn(dom.chkParametric),
        updateMode: isToggleOn(dom.chkUpdateMode),
        rasterize: isToggleOn(dom.chkRasterize),
        rasterScale: Number(dom.selRasterScale.value) || 2
      };
      var res = await psHost.extractSelection(options);
      if (!res.ok) {
        setStatus(res.error || "No se pudo extraer las capas.", "err");
        return;
      }
      if (res.warnings && res.warnings.length > 0) {
        setStatus("Enviando (" + res.warnings[0] + ")...");
      } else {
        setStatus("Enviando " + res.payload.nodes.length + " elemento(s)...");
      }
      sendTransfer(res.payload);
    } catch (err) {
      setButtonsDisabled(false);
      setStatus("Error en Photoshop: " + (err && err.message ? err.message : String(err)), "err");
    }
  });

  dom.btnCreateComp.addEventListener("click", async function () {
    if (dom.btnCreateComp.classList.contains("is-disabled")) return;
    try {
      var res = await psHost.extractCanvasForComp();
      if (!res.ok) {
        setStatus(res.error || "Error leyendo lienzo.", "err");
        return;
      }
      setStatus("Creando composición / artboard...");
      sendTransfer(res.payload);
    } catch (err) {
      setStatus("Error leyendo lienzo: " + (err && err.message ? err.message : String(err)), "err");
    }
  });

  dom.btnPushGuides.addEventListener("click", async function () {
    if (dom.btnPushGuides.classList.contains("is-disabled")) return;
    try {
      var res = await psHost.extractGuides();
      if (!res.ok) {
        setStatus(res.error || "No se pudieron leer las guías.", "err");
        return;
      }
      setStatus("Enviando " + res.payload.guides.length + " guía(s)...");
      sendTransfer(res.payload, "AEFT");
    } catch (err) {
      setStatus("Error leyendo guías: " + (err && err.message ? err.message : String(err)), "err");
    }
  });

  dom.btnPushSwatches.addEventListener("click", async function () {
    if (dom.btnPushSwatches.classList.contains("is-disabled")) return;
    try {
      var res = await psHost.extractSwatches();
      if (!res.ok) {
        setStatus(res.error || "No se pudieron extraer muestras.", "err");
        return;
      }
      setStatus("Enviando " + res.payload.swatches.length + " muestra(s)...");
      sendTransfer(res.payload, "AEFT");
    } catch (err) {
      setStatus("Error extrayendo muestras: " + (err && err.message ? err.message : String(err)), "err");
    }
  });
}

restorePreferences();
bindEvents();
updateLayoutMode();
connectWebSocket();

setInterval(function () {
  if (!state.ws || state.ws.readyState !== WebSocket.OPEN) return;
  var info = psHost.getDocumentInfo();
  if (info && info.ok && info.documentName !== state.documentName) {
    state.documentName = info.documentName;
    state.ws.send(JSON.stringify({
      type: "state_update",
      documentName: info.documentName
    }));
  }
}, 3000);
