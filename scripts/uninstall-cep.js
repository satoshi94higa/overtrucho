import fs from "node:fs";
import path from "node:path";

const appData = process.env.APPDATA;
if (!appData) {
  console.error("ERROR: Variable de entorno APPDATA no definida.");
  process.exit(1);
}

const targetDir = path.join(appData, "Adobe", "CEP", "extensions", "com.overtrucho.cep");

try {
  const stat = fs.lstatSync(targetDir);
  if (stat.isSymbolicLink()) {
    fs.unlinkSync(targetDir);
    console.log(`Extensión Overtrucho desinstalada: ${targetDir}`);
  } else {
    console.error(`ERROR: ${targetDir} no es un symlink/junction; no se eliminó.`);
    process.exit(1);
  }
} catch (err) {
  if (err.code === "ENOENT") {
    console.log("La extensión Overtrucho no estaba instalada.");
  } else {
    throw err;
  }
}
