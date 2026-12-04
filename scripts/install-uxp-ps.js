import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const uxpDir = path.join(rootDir, "packages", "uxp-ps");
const distDir = path.join(rootDir, "dist");
const stageDir = path.join(rootDir, "temp", "ccx-stage");
const zipPath = path.join(distDir, "overtrucho-ps.zip");
const ccxPath = path.join(distDir, "overtrucho-ps.ccx");

const UPI_EXE =
  "C:\\Program Files\\Common Files\\Adobe\\Adobe Desktop Common\\RemoteComponents\\UPI\\UnifiedPluginInstallerAgent\\UnifiedPluginInstallerAgent.exe";

const INCLUDE_TOP_LEVEL = [
  "manifest.json",
  "package.json",
  "index.html",
  "styles.css",
  "main.js",
  "lib",
  "icons"
];

const manifest = JSON.parse(fs.readFileSync(path.join(uxpDir, "manifest.json"), "utf8"));

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });
fs.mkdirSync(distDir, { recursive: true });

for (const name of INCLUDE_TOP_LEVEL) {
  const src = path.join(uxpDir, name);
  if (fs.existsSync(src)) {
    copyRecursive(src, path.join(stageDir, name));
  }
}

if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
if (fs.existsSync(ccxPath)) fs.unlinkSync(ccxPath);

execFileSync(
  "powershell.exe",
  [
    "-NoProfile",
    "-Command",
    `Compress-Archive -Path '${stageDir}\\*' -DestinationPath '${zipPath}' -CompressionLevel Optimal -Force`
  ],
  { stdio: "inherit" }
);

fs.renameSync(zipPath, ccxPath);
fs.rmSync(stageDir, { recursive: true, force: true });

console.log(`CCX generado (${manifest.version}): ${ccxPath}`);

if (!fs.existsSync(UPI_EXE)) {
  console.log("UnifiedPluginInstallerAgent.exe no encontrado; podés cargar packages/uxp-ps/manifest.json desde Adobe UXP Developer Tools.");
  process.exit(0);
}

console.log(`Removiendo instalación previa ('${manifest.name}') en Adobe UPI...`);
const removeRes = spawnSync(UPI_EXE, ["/remove", manifest.name], {
  stdio: "pipe",
  encoding: "utf8"
});
if (removeRes.stdout && removeRes.stdout.trim()) console.log(removeRes.stdout.trim());

console.log(`Instalando ${manifest.name} v${manifest.version} (.ccx) para Photoshop 2027...`);
const installRes = spawnSync(UPI_EXE, ["/install", ccxPath], {
  stdio: "pipe",
  encoding: "utf8"
});

if (installRes.stdout) console.log(installRes.stdout.trim());
if (installRes.stderr) console.error(installRes.stderr.trim());

if (installRes.status !== 0) {
  console.error(`UPI /install devolvió código ${installRes.status}.`);
  console.log(`Alternativa dev: cargá ${path.join(uxpDir, "manifest.json")} en Adobe UXP Developer Tools.`);
  process.exit(installRes.status || 1);
}

const appData = process.env.APPDATA || "";
const deployedDir = path.join(
  appData,
  "Adobe",
  "UXP",
  "Plugins",
  "External",
  `${manifest.id}_${manifest.version}`
);
const verifyRelPaths = [
  "index.html",
  "styles.css",
  "main.js",
  path.join("lib", "ps-ir.js")
];

for (const rel of verifyRelPaths) {
  const deployedFile = path.join(deployedDir, rel);
  const sourceFile = path.join(uxpDir, rel);
  if (!fs.existsSync(deployedFile)) {
    console.error(`ERROR: No se encontró el archivo desplegado en ${deployedFile}`);
    process.exit(1);
  }
  const deployedBytes = fs.readFileSync(deployedFile);
  const sourceBytes = fs.readFileSync(sourceFile);
  if (!deployedBytes.equals(sourceBytes)) {
    console.error(`ERROR: ${deployedFile} no coincide byte-a-byte con ${sourceFile}`);
    process.exit(1);
  }
}

console.log(`Verificado en disco (${deployedDir}): archivos idénticos al repositorio.`);
console.log("Instalación UXP completada. Reiniciá Photoshop 2027 y abrí Plugins > Overtrucho.");
