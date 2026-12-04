(function () {
  "use strict";

  var cs = new CSInterface();
  var EXPECTED_HUB_VERSION = "0.5.0";
  var nodeLoadError = "";

  function nodeRequire(moduleName) {
    if (typeof require === "function") return require(moduleName);
    var node = typeof cep_node !== "undefined" ? cep_node : window.cep_node;
    if (node && typeof node.require === "function") return node.require(moduleName);
    throw new Error("Node.js no disponible en CEP (--enable-nodejs).");
  }

  var fs = null;
  var path = null;
  var childProcess = null;
  try {
    fs = nodeRequire("fs");
    path = nodeRequire("path");
    childProcess = nodeRequire("child_process");
  } catch (eNode) {
    nodeLoadError = eNode && eNode.message ? eNode.message : String(eNode);
  }

  var dom = {
    hubDot: document.getElementById("hubDot"),
    hubStatus: document.getElementById("hubStatus"),
    appPill: document.getElementById("appPill"),
    targetSelect: document.getElementById("targetSelect"),
    btnStartHub: document.getElementById("btnStartHub"),
    aiControls: document.getElementById("aiControls"),
    aeControls: document.getElementById("aeControls"),
    aeDocName: document.getElementById("aeDocName"),
    btnPush: document.getElementById("btnPush"),
    btnPushLabel: document.getElementById("btnPushLabel"),
    btnCreateComp: document.getElementById("btnCreateComp"),
    btnCompLabel: document.getElementById("btnCompLabel"),
    btnPushGuides: document.getElementById("btnPushGuides"),
    btnPushSwatches: document.getElementById("btnPushSwatches"),
    btnPull: document.getElementById("btnPull"),
    btnPullLabel: document.getElementById("btnPullLabel"),
    btnCreateArtboard: document.getElementById("btnCreateArtboard"),
    btnArtboardLabel: document.getElementById("btnArtboardLabel"),
    chkAeUpdateMode: document.getElementById("chkAeUpdateMode"),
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
    appId: "UNKNOWN",
    appName: "Adobe",
    appVersion: "",
    documentName: "",
    clientId: null,
    ws: null,
    clients: [],
    spawnAttempted: false,
    reconnectTimer: null,
    config: {
      hubUrl: "http://127.0.0.1:49210",
      wsUrl: "ws://127.0.0.1:49210/ws",
      nodePath: "node",
      serverScript: ""
    }
  };

  function isToggleOn(el) {
    return !!(el && el.getAttribute("data-active") === "true");
  }

  function setToggleOn(el, active) {
    if (!el) return;
    var str = active ? "true" : "false";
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
    var h = window.innerHeight || 280;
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
    dom.hubDot.className = "logo-dot " + (online ? "ok" : "err");
    dom.hubDot.title = text;
    dom.hubStatus.textContent = text;
  }

  function applyParsedConfig(parsed) {
    if (!parsed || typeof parsed !== "object") return;
    if (parsed.hubUrl) state.config.hubUrl = parsed.hubUrl;
    if (parsed.wsUrl) state.config.wsUrl = parsed.wsUrl;
    if (parsed.nodePath) state.config.nodePath = parsed.nodePath;
    if (parsed.serverScript) state.config.serverScript = parsed.serverScript;
  }

  function loadConfig(extPath) {
    if (fs && path && extPath) {
      try {
        var cfgPath = path.join(extPath, "client", "config.json");
        if (fs.existsSync(cfgPath)) {
          applyParsedConfig(JSON.parse(fs.readFileSync(cfgPath, "utf8")));
          return Promise.resolve(true);
        }
      } catch (e) {
        setStatus("Error leyendo config.json: " + e.message, "err");
      }
    }
    return fetch("./config.json")
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (parsed) {
        applyParsedConfig(parsed);
        return true;
      })
      .catch(function (err) {
        setStatus("No se pudo cargar config.json: " + err.message, "err");
        return false;
      });
  }

  function evalFileInHost(filePath) {
    return new Promise(function (resolve) {
      var normalized = filePath.replace(/\\/g, "/");
      cs.evalScript("$.evalFile(" + JSON.stringify(normalized) + ");", function (res) {
        resolve(res);
      });
    });
  }

  function evalHost(expr) {
    return new Promise(function (resolve) {
      cs.evalScript(expr, function (res) {
        resolve(res);
      });
    });
  }

  function fetchDocumentName() {
    var fn = state.appId === "ILST"
      ? "OvertruchoAI.getDocumentInfo()"
      : "OvertruchoAE.getProjectInfo()";

    return evalHost(fn).then(function (raw) {
      try {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.ok) {
          return parsed.documentName || "";
        }
      } catch (_) {}
      return "";
    });
  }

  function refreshDocumentState() {
    fetchDocumentName().then(function (docName) {
      if (state.appId === "AEFT" && dom.aeDocName) {
        dom.aeDocName.textContent = docName ? ("Comp: " + docName) : "Sin comp activa";
      }
      if (docName !== state.documentName) {
        state.documentName = docName;
        if (state.ws && state.ws.readyState === WebSocket.OPEN) {
          state.ws.send(JSON.stringify({
            type: "state_update",
            documentName: docName
          }));
        }
      }
    });
  }

  function checkHubHealth() {
    return fetch(state.config.hubUrl + "/health")
      .then(function (r) {
        if (!r.ok) return { alive: false };
        return r.json().then(function (info) {
          return { alive: true, version: info && info.version ? String(info.version) : "0.0.0" };
        });
      })
      .then(function (res) {
        if (!res.alive) return false;
        if (res.version !== EXPECTED_HUB_VERSION) {
          setStatus("Actualizando Hub v" + res.version + " → v" + EXPECTED_HUB_VERSION + "...");
          return fetch(state.config.hubUrl + "/shutdown", { method: "POST" })
            .then(function () {
              return new Promise(function (resolve) { setTimeout(function () { resolve(false); }, 500); });
            })
            .catch(function () { return false; });
        }
        return true;
      })
      .catch(function () { return false; });
  }

  function resolveHubTarget() {
    var nodePath = state.config.nodePath || "node";
    var serverScript = state.config.serverScript || "";
    var extPath = cs.getSystemPath(SystemPath.EXTENSION);
    if (!serverScript && path && extPath) {
      serverScript = path.resolve(extPath, "..", "bridge-server", "src", "server.js");
    }
    return { nodePath: nodePath, serverScript: serverScript };
  }

  function spawnHubIfNeeded() {
    if (!childProcess || !fs) {
      setStatus("No se pudo iniciar Hub: " + (nodeLoadError || "Node CEP deshabilitado"), "err");
      return Promise.resolve(false);
    }

    var target = resolveHubTarget();
    if (!target.serverScript || !fs.existsSync(target.serverScript)) {
      setStatus("No se encontró bridge-server: " + target.serverScript, "err");
      return Promise.resolve(false);
    }

    setStatus("Iniciando Overtrucho Hub...");
    try {
      var child = childProcess.spawn(target.nodePath, [target.serverScript], {
        detached: true,
        stdio: "ignore",
        windowsHide: true
      });
      child.unref();
    } catch (e) {
      setStatus("Error lanzando Node Hub: " + e.message, "err");
      return Promise.resolve(false);
    }

    return new Promise(function (resolve) {
      var attempts = 0;
      var timer = setInterval(function () {
        attempts += 1;
        checkHubHealth().then(function (alive) {
          if (alive) {
            clearInterval(timer);
            resolve(true);
          } else if (attempts >= 16) {
            clearInterval(timer);
            setStatus("El Hub no respondió en puerto 49210.", "err");
            resolve(false);
          }
        });
      }, 250);
    });
  }

  function ensureHubAndConnect() {
    state.spawnAttempted = false;
    setStatus("Conectando con Overtrucho Hub...");
    return checkHubHealth().then(function (alive) {
      if (alive) {
        connectWebSocket();
        return true;
      }
      state.spawnAttempted = true;
      return spawnHubIfNeeded().then(function (started) {
        if (!started) {
          setHubBadge(false, "Hub apagado");
        }
        connectWebSocket();
        return started;
      });
    });
  }

  function renderTargets() {
    var peers = state.clients.filter(function (c) {
      return c.clientId !== state.clientId;
    });
    var prevVal = dom.targetSelect.value;
    dom.targetSelect.innerHTML = "";

    if (peers.length === 0) {
      var emptyOpt = document.createElement("option");
      emptyOpt.value = "";
      emptyOpt.textContent = state.appId === "ILST"
        ? "Sin After Effects conectado"
        : "Sin otras apps conectadas";
      dom.targetSelect.appendChild(emptyOpt);
      updateDynamicLabels();
      return;
    }

    peers.forEach(function (c) {
      var opt = document.createElement("option");
      opt.value = c.clientId;
      var label = c.appName + (c.appVersion ? " " + c.appVersion : "");
      if (c.documentName) {
        label += " — " + c.documentName;
      }
      opt.textContent = label;
      dom.targetSelect.appendChild(opt);
    });

    if (prevVal && peers.some(function (p) { return p.clientId === prevVal; })) {
      dom.targetSelect.value = prevVal;
    } else {
      var preferredApp = state.appId === "ILST" ? "AEFT" : (state.appId === "AEFT" ? "ILST" : "");
      if (preferredApp) {
        var preferredPeer = peers.filter(function (p) { return p.appId === preferredApp; })[0];
        if (preferredPeer) {
          dom.targetSelect.value = preferredPeer.clientId;
        }
      }
    }
    updateDynamicLabels();
  }

  function getSelectedPeer() {
    var selectedId = dom.targetSelect.value || "";
    return state.clients.filter(function (c) { return c.clientId === selectedId; })[0] || null;
  }

  function getAeTargetApp() {
    var peer = getSelectedPeer();
    if (peer && (peer.appId === "PHXS" || peer.appId === "ILST")) {
      return peer.appId;
    }
    var hasPs = state.clients.some(function (c) { return c.appId === "PHXS"; });
    var hasAi = state.clients.some(function (c) { return c.appId === "ILST"; });
    if (hasPs && !hasAi) return "PHXS";
    return "ILST";
  }

  function updateDynamicLabels() {
    if (state.appId === "AEFT") {
      var targetApp = getAeTargetApp();
      if (dom.btnPullLabel) {
        dom.btnPullLabel.textContent = targetApp === "PHXS" ? "Pull → PS" : "Pull → AI";
      }
      if (dom.btnArtboardLabel) {
        dom.btnArtboardLabel.textContent = targetApp === "PHXS" ? "Doc PS" : "Artboard";
      }
    } else if (state.appId === "ILST") {
      var aiPeer = getSelectedPeer();
      var toPs = aiPeer && aiPeer.appId === "PHXS";
      if (dom.btnPushLabel) {
        dom.btnPushLabel.textContent = toPs ? "Push → PS" : "Push → AE";
      }
      if (dom.btnCompLabel) {
        dom.btnCompLabel.textContent = toPs ? "Doc PS" : "Comp";
      }
    }
  }

  function handleIncomingTransfer(msg) {
    var receiverFn = null;
    if (state.appId === "AEFT") {
      receiverFn = "OvertruchoAE.receiveTransfer";
      setStatus("Recibiendo transferencia en After Effects...");
    } else if (state.appId === "ILST") {
      receiverFn = "OvertruchoAI.receiveTransfer";
      setStatus("Recibiendo transferencia en Illustrator...");
    } else {
      if (state.ws && state.ws.readyState === WebSocket.OPEN) {
        state.ws.send(JSON.stringify({
          type: "transfer_result",
          requestId: msg.requestId,
          ok: false,
          error: "App receptora no soportada: " + state.appId
        }));
      }
      return;
    }

    var jsonArg = JSON.stringify(JSON.stringify(msg.payload));
    evalHost(receiverFn + "(" + jsonArg + ")").then(function (raw) {
      var res;
      try {
        res = JSON.parse(raw);
      } catch (e) {
        res = { ok: false, error: "Respuesta inválida del host: " + String(raw) };
      }

      if (state.ws && state.ws.readyState === WebSocket.OPEN) {
        state.ws.send(JSON.stringify({
          type: "transfer_result",
          requestId: msg.requestId,
          ok: !!res.ok,
          summary: res.summary || "",
          error: res.error || ""
        }));
      }

      if (res.ok) {
        setStatus(res.summary || "Transferencia recibida.", "ok");
        refreshDocumentState();
      } else {
        setStatus(res.error || "Error al recibir transferencia.", "err");
      }
    });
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
      ws = new WebSocket(state.config.wsUrl);
    } catch (e) {
      setHubBadge(false, "Sin conexión");
      scheduleReconnect();
      return;
    }

    state.ws = ws;

    ws.onopen = function () {
      state.spawnAttempted = false;
      setHubBadge(true, "Hub activo");
      fetchDocumentName().then(function (docName) {
        state.documentName = docName;
        ws.send(JSON.stringify({
          type: "register",
          appId: state.appId,
          appName: state.appName,
          appVersion: state.appVersion,
          documentName: docName
        }));
      });
      setStatus("Listo para transferir.", "ok");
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
        setAiButtonsDisabled(false);
        if (msg.ok) {
          setStatus(msg.summary || "Enviado correctamente.", "ok");
        } else {
          setStatus(msg.error || "Error en transferencia.", "err");
        }
      }
    };

    ws.onclose = function () {
      state.ws = null;
      setHubBadge(false, "Desconectado");
      if (!state.spawnAttempted) {
        state.spawnAttempted = true;
        spawnHubIfNeeded().then(function () {
          scheduleReconnect(700);
        });
      } else {
        scheduleReconnect(2000);
      }
    };

    ws.onerror = function () {};
  }

  function scheduleReconnect(delayMs) {
    if (state.reconnectTimer) return;
    state.reconnectTimer = setTimeout(function () {
      state.reconnectTimer = null;
      connectWebSocket();
    }, delayMs || 2000);
  }

  function setAiButtonsDisabled(disabled) {
    dom.btnPush.disabled = disabled;
    dom.btnCreateComp.disabled = disabled;
    dom.btnPushGuides.disabled = disabled;
    dom.btnPushSwatches.disabled = disabled;
    if (dom.btnPull) dom.btnPull.disabled = disabled;
    if (dom.btnCreateArtboard) dom.btnCreateArtboard.disabled = disabled;
  }

  function sendTransfer(payload, explicitTargetAppId) {
    if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
      setStatus("Hub desconectado. Reintentando...", "err");
      connectWebSocket();
      return;
    }

    var targetClientId = dom.targetSelect.value || "";
    var selectedPeer = getSelectedPeer();
    var defaultTarget = state.appId === "ILST"
      ? (selectedPeer ? selectedPeer.appId : "AEFT")
      : "ILST";
    var resolvedTargetApp = explicitTargetAppId || defaultTarget;
    var safeTargetClientId = (selectedPeer && (!explicitTargetAppId || selectedPeer.appId === explicitTargetAppId))
      ? targetClientId
      : "";
    var reqId = "req_" + Date.now() + "_" + Math.floor(Math.random() * 10000);
    setAiButtonsDisabled(true);

    state.ws.send(JSON.stringify({
      type: "transfer",
      requestId: reqId,
      targetClientId: safeTargetClientId || undefined,
      targetAppId: resolvedTargetApp,
      payload: payload
    }));
  }

  function restorePreferences() {
    bindToggleChip(dom.chkSplitShapes, "overtrucho.splitShapes", true);
    bindToggleChip(dom.chkCenterAnchor, "overtrucho.centerAnchor", true);
    bindToggleChip(dom.chkParametric, "overtrucho.detectParametric", true);
    bindToggleChip(dom.chkRasterize, "overtrucho.rasterize", false);
    bindToggleChip(dom.chkUpdateMode, "overtrucho.updateMode", false);
    bindToggleChip(dom.chkAeUpdateMode, "overtrucho.ae.updateMode", false);

    try {
      var rastScale = localStorage.getItem("overtrucho.rasterScale");
      if (rastScale !== null) dom.selRasterScale.value = rastScale;
    } catch (_) {}

    dom.selRasterScale.addEventListener("change", function () {
      try { localStorage.setItem("overtrucho.rasterScale", String(dom.selRasterScale.value)); } catch (_) {}
    });
  }

  function bindEvents() {
    window.addEventListener("resize", updateLayoutMode);
    dom.targetSelect.addEventListener("change", updateDynamicLabels);

    dom.btnStartHub.addEventListener("click", function () {
      ensureHubAndConnect();
    });

    dom.dashboardLink.addEventListener("click", function (ev) {
      ev.preventDefault();
      if (window.__adobe_cep__ && typeof window.__adobe_cep__.openURLInDefaultBrowser === "function") {
        window.__adobe_cep__.openURLInDefaultBrowser(state.config.hubUrl);
      } else {
        window.open(state.config.hubUrl, "_blank");
      }
    });

    dom.btnPush.addEventListener("click", function () {
      var options = {
        splitShapes: isToggleOn(dom.chkSplitShapes),
        centerAnchor: isToggleOn(dom.chkCenterAnchor),
        detectParametric: isToggleOn(dom.chkParametric),
        updateMode: isToggleOn(dom.chkUpdateMode),
        rasterize: isToggleOn(dom.chkRasterize),
        rasterScale: Number(dom.selRasterScale.value) || 2
      };
      var arg = JSON.stringify(JSON.stringify(options));
      setStatus("Leyendo selección en Illustrator...");
      evalHost("OvertruchoAI.extractSelection(" + arg + ")").then(function (raw) {
        var res;
        try {
          res = JSON.parse(raw);
        } catch (e) {
          setStatus("Error parseando selección de Illustrator.", "err");
          return;
        }
        if (!res.ok) {
          setStatus(res.error || "No se pudo extraer la selección.", "err");
          return;
        }
        var destPeer = getSelectedPeer();
        var destLabel = destPeer ? destPeer.appName : "AE";
        if (res.warnings && res.warnings.length > 0) {
          setStatus("Enviando (" + res.warnings[0] + ")...");
        } else {
          setStatus("Enviando " + res.payload.nodes.length + " elemento(s) a " + destLabel + "...");
        }
        sendTransfer(res.payload);
      });
    });

    dom.btnCreateComp.addEventListener("click", function () {
      evalHost("OvertruchoAI.extractArtboardForComp()").then(function (raw) {
        var res;
        try {
          res = JSON.parse(raw);
        } catch (_) {
          setStatus("Error leyendo artboard.", "err");
          return;
        }
        if (!res.ok) {
          setStatus(res.error || "Error leyendo artboard.", "err");
          return;
        }
        var destPeer = getSelectedPeer();
        setStatus(destPeer && destPeer.appId === "PHXS" ? "Creando documento en PS..." : "Creando composición en AE...");
        sendTransfer(res.payload);
      });
    });

    dom.btnPushGuides.addEventListener("click", function () {
      evalHost("OvertruchoAI.extractGuides()").then(function (raw) {
        var res;
        try {
          res = JSON.parse(raw);
        } catch (_) {
          setStatus("Error leyendo guías.", "err");
          return;
        }
        if (!res.ok) {
          setStatus(res.error || "No se pudieron extraer las guías.", "err");
          return;
        }
        setStatus("Enviando " + res.payload.guides.length + " guía(s) a AE...");
        sendTransfer(res.payload, "AEFT");
      });
    });

    dom.btnPushSwatches.addEventListener("click", function () {
      evalHost("OvertruchoAI.extractSwatches()").then(function (raw) {
        var res;
        try {
          res = JSON.parse(raw);
        } catch (_) {
          setStatus("Error leyendo muestras.", "err");
          return;
        }
        if (!res.ok) {
          setStatus(res.error || "No se pudieron extraer las muestras.", "err");
          return;
        }
        setStatus("Enviando " + res.payload.swatches.length + " muestra(s) a AE...");
        sendTransfer(res.payload, "AEFT");
      });
    });

    if (dom.btnPull) {
      dom.btnPull.addEventListener("click", function () {
        var targetApp = getAeTargetApp();
        var targetName = targetApp === "PHXS" ? "Photoshop" : "Illustrator";
        var optsArg = JSON.stringify(JSON.stringify({
          updateMode: isToggleOn(dom.chkAeUpdateMode)
        }));
        setStatus("Leyendo capas seleccionadas en AE...");
        evalHost("OvertruchoAE.extractSelection(" + optsArg + ")").then(function (raw) {
          var res;
          try {
            res = JSON.parse(raw);
          } catch (_) {
            setStatus("Error parseando selección de AE.", "err");
            return;
          }
          if (!res.ok) {
            setStatus(res.error || "No se pudo extraer selección de AE.", "err");
            return;
          }
          setStatus("Enviando " + res.payload.nodes.length + " elemento(s) a " + targetName + "...");
          sendTransfer(res.payload, targetApp);
        });
      });
    }

    if (dom.btnCreateArtboard) {
      dom.btnCreateArtboard.addEventListener("click", function () {
        var targetApp = getAeTargetApp();
        var targetName = targetApp === "PHXS" ? "Photoshop" : "Illustrator";
        evalHost("OvertruchoAE.extractCompForArtboard()").then(function (raw) {
          var res;
          try {
            res = JSON.parse(raw);
          } catch (_) {
            setStatus("Error leyendo composición de AE.", "err");
            return;
          }
          if (!res.ok) {
            setStatus(res.error || "Error leyendo composición.", "err");
            return;
          }
          setStatus(targetApp === "PHXS" ? "Creando documento en Photoshop..." : "Creando artboard en " + targetName + "...");
          sendTransfer(res.payload, targetApp);
        });
      });
    }
  }

  function init() {
    restorePreferences();
    bindEvents();
    updateLayoutMode();

    var hostEnv = cs.getHostEnvironment();
    if (hostEnv && hostEnv.appId) {
      state.appId = hostEnv.appId;
      state.appVersion = hostEnv.appVersion || "";
    }

    if (state.appId === "ILST") {
      state.appName = "Illustrator";
      dom.appPill.textContent = "AI";
      document.body.classList.add("app-ai");
      dom.aiControls.classList.remove("hidden");
    } else if (state.appId === "AEFT") {
      state.appName = "After Effects";
      dom.appPill.textContent = "AE";
      document.body.classList.add("app-ae");
      dom.aeControls.classList.remove("hidden");
    } else {
      dom.appPill.textContent = state.appId;
    }

    var extPath = cs.getSystemPath(SystemPath.EXTENSION);
    var jsonLibPath = extPath + "/jsx/lib/json2.js";
    var hostJsxPath = extPath + "/jsx/" + (state.appId === "ILST" ? "ai_host.jsx" : "ae_host.jsx");

    loadConfig(extPath)
      .then(function () { return evalFileInHost(jsonLibPath); })
      .then(function () { return evalFileInHost(hostJsxPath); })
      .catch(function (err) {
        setStatus("Error cargando ExtendScript: " + (err && err.message ? err.message : String(err)), "err");
      })
      .then(function () {
        ensureHubAndConnect();
        setInterval(refreshDocumentState, 3000);
      });
  }

  init();
})();
