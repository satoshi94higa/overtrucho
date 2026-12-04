import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const uxpManifest = JSON.parse(
  fs.readFileSync(path.join(rootDir, "packages", "uxp-ps", "manifest.json"), "utf8")
);
const version = uxpManifest.version || "0.5.5";
const distDir = path.join(rootDir, "dist");
const stageDir = path.join(rootDir, "temp", "release-stage");
const outZip = path.join(distDir, `Overtrucho-Installer-v${version}.zip`);

const TOP_ITEMS = [
  "package.json",
  "package-lock.json",
  "README.md",
  "Instalar Overtrucho.bat",
  "Desinstalar Overtrucho.bat",
  "packages",
  "scripts"
];

const EXCLUDE_NAMES = new Set([
  "node_modules",
  "temp",
  "dist",
  ".git",
  "config.json"
]);

function copyFiltered(src, dest) {
  const base = path.basename(src);
  if (EXCLUDE_NAMES.has(base)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyFiltered(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });
fs.mkdirSync(distDir, { recursive: true });

for (const item of TOP_ITEMS) {
  const src = path.join(rootDir, item);
  if (fs.existsSync(src)) {
    copyFiltered(src, path.join(stageDir, item));
  }
}

if (fs.existsSync(outZip)) fs.unlinkSync(outZip);

execFileSync(
  "powershell.exe",
  [
    "-NoProfile",
    "-Command",
    `Compress-Archive -Path '${stageDir}\\*' -DestinationPath '${outZip}' -CompressionLevel Optimal -Force`
  ],
  { stdio: "inherit" }
);

fs.rmSync(stageDir, { recursive: true, force: true });
console.log(`Instalador ZIP generado: ${outZip}`);
