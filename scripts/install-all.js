import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

console.log("=== Instalador Unificado Overtrucho ===");

console.log("1/3 Habilitando CSXS PlayerDebugMode (CSXS.5 - CSXS.22)...");
for (let v = 5; v <= 22; v += 1) {
  try {
    execFileSync(
      "reg.exe",
      ["add", `HKCU\\Software\\Adobe\\CSXS.${v}`, "/v", "PlayerDebugMode", "/t", "REG_SZ", "/d", "1", "/f"],
      { stdio: "ignore" }
    );
  } catch {
    // ignorar si falla alguna clave puntual
  }
}

console.log("2/3 Instalando extensión CEP (Illustrator + After Effects)...");
execFileSync(process.execPath, [path.join(rootDir, "scripts", "install-cep.js")], {
  cwd: rootDir,
  stdio: "inherit"
});

console.log("3/3 Instalando plugin UXP (Photoshop 2027)...");
execFileSync(process.execPath, [path.join(rootDir, "scripts", "install-uxp-ps.js")], {
  cwd: rootDir,
  stdio: "inherit"
});

console.log("\n=== Instalación completa ===");
console.log("• Illustrator / After Effects: Ventana > Extensiones > Overtrucho");
console.log("• Photoshop 2027: Plugins > Overtrucho");
