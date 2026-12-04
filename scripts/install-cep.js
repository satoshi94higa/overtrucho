import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_HOST, DEFAULT_PORT } from "@overtrucho/protocol";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const cepSourceDir = path.join(rootDir, "packages", "cep-extension");
const serverScript = path.join(rootDir, "packages", "bridge-server", "src", "server.js");
const configPath = path.join(cepSourceDir, "client", "config.json");

const appData = process.env.APPDATA;
if (!appData) {
  console.error("ERROR: Variable de entorno APPDATA no definida.");
  process.exit(1);
}

const extensionsDir = path.join(appData, "Adobe", "CEP", "extensions");
const targetDir = path.join(extensionsDir, "com.overtrucho.cep");

const config = {
  hubUrl: `http://${DEFAULT_HOST}:${DEFAULT_PORT}`,
  wsUrl: `ws://${DEFAULT_HOST}:${DEFAULT_PORT}/ws`,
  nodePath: process.execPath,
  serverScript
};

fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n", "utf8");
console.log(`Config escrita en: ${configPath}`);

fs.mkdirSync(extensionsDir, { recursive: true });

try {
  const stat = fs.lstatSync(targetDir);
  if (stat.isSymbolicLink()) {
    fs.unlinkSync(targetDir);
  } else {
    console.error(`ERROR: Existe un directorio real en ${targetDir}. Removelo manualmente antes de instalar.`);
    process.exit(1);
  }
} catch (err) {
  if (err.code !== "ENOENT") {
    throw err;
  }
}

fs.symlinkSync(cepSourceDir, targetDir, "junction");

const manifestVerify = path.join(targetDir, "CSXS", "manifest.xml");
if (!fs.existsSync(manifestVerify)) {
  console.error(`ERROR: No se pudo verificar ${manifestVerify} tras crear el junction.`);
  process.exit(1);
}

console.log(`Extensión Overtrucho instalada: ${targetDir} -> ${cepSourceDir}`);
console.log(`Manifest verificado: ${manifestVerify}`);
