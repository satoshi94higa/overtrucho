import http from "node:http";
import { DEFAULT_HOST, DEFAULT_PORT } from "@overtrucho/protocol";
import { createHub } from "./hub.js";

const host = process.env.OVERTRUCHO_HOST || DEFAULT_HOST;
const port = Number(process.env.OVERTRUCHO_PORT || DEFAULT_PORT);

function checkExistingHub(targetHost, targetPort) {
  return new Promise((resolve) => {
    const req = http.get(`http://${targetHost}:${targetPort}/health`, (res) => {
      let body = "";
      res.on("data", (chunk) => {
        body += chunk;
      });
      res.on("end", () => {
        try {
          const parsed = JSON.parse(body);
          resolve(Boolean(parsed && parsed.ok && parsed.name === "Overtrucho Hub"));
        } catch {
          resolve(false);
        }
      });
    });
    req.on("error", () => resolve(false));
    req.setTimeout(1500, () => {
      req.destroy();
      resolve(false);
    });
  });
}

const hub = createHub({ host, port });

try {
  const info = await hub.start();
  console.log(`Overtrucho Hub escuchando en http://${info.host}:${info.port} (WS: /ws)`);
} catch (err) {
  if (err && err.code === "EADDRINUSE") {
    const alive = await checkExistingHub(host, port);
    if (alive) {
      console.log(`Overtrucho Hub ya está corriendo en http://${host}:${port}`);
      process.exit(0);
    }
  }
  console.error("No se pudo iniciar Overtrucho Hub:", err);
  process.exit(1);
}

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, async () => {
    await hub.stop();
    process.exit(0);
  });
}
