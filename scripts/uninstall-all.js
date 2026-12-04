import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const UPI_EXE =
  "C:\\Program Files\\Common Files\\Adobe\\Adobe Desktop Common\\RemoteComponents\\UPI\\UnifiedPluginInstallerAgent\\UnifiedPluginInstallerAgent.exe";

console.log("=== Desinstalador Unificado Overtrucho ===");

console.log("1/2 Desinstalando extensión CEP (Illustrator + After Effects)...");
execFileSync(process.execPath, [path.join(rootDir, "scripts", "uninstall-cep.js")], {
  cwd: rootDir,
  stdio: "inherit"
});

console.log("2/2 Desinstalando plugin UXP (Photoshop 2027)...");
if (fs.existsSync(UPI_EXE)) {
  const res = spawnSync(UPI_EXE, ["/remove", "Overtrucho"], { stdio: "pipe", encoding: "utf8" });
  if (res.stdout && res.stdout.trim()) console.log(res.stdout.trim());
  if (res.stderr && res.stderr.trim()) console.error(res.stderr.trim());
} else {
  console.log("UnifiedPluginInstallerAgent.exe no encontrado; omitiendo remoción UXP.");
}

console.log("\n=== Desinstalación completa ===");
