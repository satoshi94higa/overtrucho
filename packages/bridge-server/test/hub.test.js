import test from "node:test";
import assert from "node:assert/strict";
import { WebSocket } from "ws";
import { PROTOCOL_VERSION, APP_IDS } from "@overtrucho/protocol";
import { createHub } from "../src/hub.js";

function openClient(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const queue = [];
    const waiters = [];

    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString("utf8"));
      if (waiters.length > 0) {
        const w = waiters.shift();
        if (w.predicate(msg)) {
          w.resolve(msg);
          return;
        }
        // Keep waiting if predicate didn't match; push msg to queue
        waiters.unshift(w);
      }
      queue.push(msg);
    });

    ws.nextMessage = (predicate = () => true, timeoutMs = 2000) => {
      const idx = queue.findIndex(predicate);
      if (idx !== -1) {
        return Promise.resolve(queue.splice(idx, 1)[0]);
      }
      return new Promise((res, rej) => {
        const timer = setTimeout(() => {
          const wIdx = waiters.findIndex((item) => item.resolve === wrappedResolve);
          if (wIdx !== -1) waiters.splice(wIdx, 1);
          rej(new Error("Timeout esperando mensaje WS"));
        }, timeoutMs);
        function wrappedResolve(val) {
          clearTimeout(timer);
          res(val);
        }
        waiters.push({ predicate, resolve: wrappedResolve });
      });
    };

    ws.once("open", () => resolve(ws));
    ws.once("error", reject);
  });
}

test("Hub registra clientes, rutea transferencias y responde /health", async (t) => {
  const hub = createHub({ host: "127.0.0.1", port: 0 });
  const { host, port } = await hub.start();
  t.after(() => hub.stop());

  const wsUrl = `ws://${host}:${port}/ws`;
  const ai = await openClient(wsUrl);
  t.after(() => ai.close());

  ai.send(JSON.stringify({
    type: "register",
    appId: APP_IDS.AI,
    appName: "Illustrator",
    appVersion: "2027",
    documentName: "logo.ai"
  }));

  const aiReg = await ai.nextMessage((m) => m.type === "registered");
  assert.equal(aiReg.clients.length, 1);
  assert.equal(aiReg.clients[0].appId, APP_IDS.AI);

  // Sin AE conectado, debe devolver error controlado
  ai.send(JSON.stringify({
    type: "transfer",
    requestId: "req-no-target",
    targetAppId: APP_IDS.AE,
    payload: {
      version: PROTOCOL_VERSION,
      sourceApp: APP_IDS.AI,
      action: "create_comp",
      artboard: { name: "Artboard 1", width: 1080, height: 1080 }
    }
  }));

  const noTargetRes = await ai.nextMessage((m) => m.type === "transfer_result" && m.requestId === "req-no-target");
  assert.equal(noTargetRes.ok, false);
  assert.match(noTargetRes.error, /No hay instancia destino/);

  // Conectar AE
  const ae = await openClient(wsUrl);
  t.after(() => ae.close());

  ae.send(JSON.stringify({
    type: "register",
    appId: APP_IDS.AE,
    appName: "After Effects",
    appVersion: "2027",
    documentName: "Comp 1"
  }));

  const aeReg = await ae.nextMessage((m) => m.type === "registered");
  assert.equal(aeReg.clients.length, 2);

  const aiUpdate = await ai.nextMessage((m) => m.type === "clients_update" && m.clients.length === 2);
  assert.equal(aiUpdate.clients.length, 2);

  // Verificar /health
  const healthRes = await fetch(`http://${host}:${port}/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);
  assert.equal(health.clients.length, 2);

  // Transferencia válida AI -> AE
  const transferPayload = {
    version: PROTOCOL_VERSION,
    sourceApp: APP_IDS.AI,
    action: "push_artwork",
    artboard: { name: "Artboard 1", width: 1080, height: 1080 },
    options: { splitShapes: true, centerAnchor: true },
    nodes: [
      {
        type: "shape",
        id: "n1",
        name: "Cuadrado",
        visible: true,
        opacity: 100,
        path: {
          vertices: [[100, 100], [300, 100], [300, 300], [100, 300]],
          inTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
          outTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
          closed: true
        },
        fills: [{ type: "solid", color: [1, 0.2, 0.1], opacity: 100 }],
        strokes: []
      }
    ]
  };

  ai.send(JSON.stringify({
    type: "transfer",
    requestId: "req-1",
    targetAppId: APP_IDS.AE,
    payload: transferPayload
  }));

  const incoming = await ae.nextMessage((m) => m.type === "incoming_transfer");
  assert.equal(incoming.requestId, "req-1");
  assert.equal(incoming.payload.nodes.length, 1);
  assert.deepEqual(incoming.payload.nodes[0].parametric, {
    kind: "rect",
    center: [200, 200],
    size: [200, 200],
    roundness: 0
  });

  ae.send(JSON.stringify({
    type: "transfer_result",
    requestId: "req-1",
    ok: true,
    summary: "1 capa creada en Comp 1"
  }));

  const result = await ai.nextMessage((m) => m.type === "transfer_result" && m.requestId === "req-1");
  assert.equal(result.ok, true);
  assert.equal(result.summary, "1 capa creada en Comp 1");

  // Routing de push_guides y push_swatches
  ai.send(JSON.stringify({
    type: "transfer",
    requestId: "req-guides",
    targetAppId: APP_IDS.AE,
    payload: {
      version: PROTOCOL_VERSION,
      sourceApp: APP_IDS.AI,
      action: "push_guides",
      artboard: { name: "Artboard 1", width: 1080, height: 1080 },
      guides: [{ orientation: "vertical", position: 540 }]
    }
  }));
  const incomingGuides = await ae.nextMessage((m) => m.type === "incoming_transfer" && m.requestId === "req-guides");
  assert.equal(incomingGuides.payload.guides[0].position, 540);

  ai.send(JSON.stringify({
    type: "transfer",
    requestId: "req-swatches",
    targetAppId: APP_IDS.AE,
    payload: {
      version: PROTOCOL_VERSION,
      sourceApp: APP_IDS.AI,
      action: "push_swatches",
      swatches: [{ name: "Coral", color: [1, 0.35, 0.21] }]
    }
  }));
  const incomingSwatches = await ae.nextMessage((m) => m.type === "incoming_transfer" && m.requestId === "req-swatches");
  assert.equal(incomingSwatches.payload.swatches[0].name, "Coral");

  // Flujo bidireccional AE -> AI (create_artboard y pull artwork sin modificar nodos para AE)
  ae.send(JSON.stringify({
    type: "transfer",
    requestId: "req-ab",
    targetAppId: APP_IDS.AI,
    payload: {
      version: PROTOCOL_VERSION,
      sourceApp: APP_IDS.AE,
      action: "create_artboard",
      artboard: { name: "Comp Principal", width: 1920, height: 1080 }
    }
  }));
  const incomingAb = await ai.nextMessage((m) => m.type === "incoming_transfer" && m.requestId === "req-ab");
  assert.equal(incomingAb.payload.artboard.width, 1920);

  ae.send(JSON.stringify({
    type: "transfer",
    requestId: "req-pull",
    targetAppId: APP_IDS.AI,
    payload: {
      version: PROTOCOL_VERSION,
      sourceApp: APP_IDS.AE,
      action: "push_artwork",
      artboard: { name: "Comp Principal", width: 1920, height: 1080 },
      nodes: [
        {
          type: "shape",
          id: "ae_1",
          name: "PulledShape",
          path: {
            vertices: [[0, 0], [100, 0], [100, 100], [0, 100]],
            inTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
            outTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
            closed: true
          },
          fills: [{ type: "solid", color: [0, 0.5, 1], opacity: 100 }],
          strokes: []
        }
      ]
    }
  }));
  const incomingPull = await ai.nextMessage((m) => m.type === "incoming_transfer" && m.requestId === "req-pull");
  assert.equal(incomingPull.payload.nodes[0].parametric, undefined);
  assert.equal(incomingPull.payload._gradientAepxPath, undefined);
});
