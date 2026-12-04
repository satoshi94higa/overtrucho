import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const tempDir = path.join(rootDir, "temp");
const json2Path = path.join(rootDir, "packages", "cep-extension", "jsx", "lib", "json2.js").replace(/\\/g, "/");
const aeHostPath = path.join(rootDir, "packages", "cep-extension", "jsx", "ae_host.jsx").replace(/\\/g, "/");
const resultPath = path.join(tempDir, "ae_verify_result.json").replace(/\\/g, "/");

const AE_EXE = "C:\\Program Files\\Adobe\\Adobe After Effects 2027\\Support Files\\AfterFX.exe";

if (!fs.existsSync(AE_EXE)) {
  console.error(`No se encontró AfterFX.exe en: ${AE_EXE}`);
  process.exit(1);
}

fs.mkdirSync(tempDir, { recursive: true });
if (fs.existsSync(resultPath)) {
  fs.unlinkSync(resultPath);
}

const createCompPayload = {
  version: 1,
  sourceApp: "ILST",
  action: "create_comp",
  artboard: { name: "OvertruchoTestComp", width: 1080, height: 1080 }
};

const pushArtworkPayload = {
  version: 1,
  sourceApp: "ILST",
  action: "push_artwork",
  artboard: { name: "OvertruchoTestComp", width: 1080, height: 1080 },
  options: { splitShapes: true, centerAnchor: true },
  nodes: [
    {
      type: "shape",
      id: "n1",
      name: "Rectangulo",
      visible: true,
      opacity: 100,
      path: {
        vertices: [[140, 140], [440, 140], [440, 340], [140, 340]],
        inTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
        outTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
        closed: true
      },
      fills: [{ type: "solid", color: [1, 0.35, 0.21], opacity: 100 }],
      strokes: [{ color: [1, 1, 1], opacity: 100, width: 6, cap: "round", join: "round", miterLimit: 4, dashes: [] }]
    },
    {
      type: "shape",
      id: "n2",
      name: "Curva",
      visible: true,
      opacity: 85,
      path: {
        vertices: [[140, 540], [540, 540], [940, 540]],
        inTangents: [[0, 0], [-120, -140], [-100, 100]],
        outTangents: [[100, 100], [120, 140], [0, 0]],
        closed: false
      },
      fills: [],
      strokes: [{ color: [0.2, 0.8, 1], opacity: 100, width: 10, cap: "round", join: "miter", miterLimit: 4, dashes: [24, 14] }]
    },
    {
      type: "compound",
      id: "n3",
      name: "Compuesto",
      visible: true,
      opacity: 100,
      paths: [
        {
          vertices: [[600, 620], [920, 620], [920, 940], [600, 940]],
          inTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
          outTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
          closed: true
        },
        {
          vertices: [[680, 700], [840, 700], [840, 860], [680, 860]],
          inTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
          outTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
          closed: true
        }
      ],
      fills: [{ type: "solid", color: [0.3, 0.9, 0.5], opacity: 100 }],
      strokes: []
    }
  ]
};

const verifyJsxPath = path.join(tempDir, "run_verify.jsx").replace(/\\/g, "/");
const jsxContent = `
(function () {
  var report = { STATUS: "ERROR", error: "" };
  try {
    app.newProject();
    $.evalFile(${JSON.stringify(json2Path)});
    $.evalFile(${JSON.stringify(aeHostPath)});

    var resCompRaw = OvertruchoAE.receiveTransfer(${JSON.stringify(JSON.stringify(createCompPayload))});
    var resComp = OvertruchoJSON.parse(resCompRaw);
    if (!resComp.ok) {
      throw new Error("create_comp fallo: " + resComp.error);
    }

    var resArtRaw = OvertruchoAE.receiveTransfer(${JSON.stringify(JSON.stringify(pushArtworkPayload))});
    var resArt = OvertruchoJSON.parse(resArtRaw);
    if (!resArt.ok) {
      throw new Error("push_artwork fallo: " + resArt.error);
    }

    var comp = app.project.activeItem;
    if (!(comp instanceof CompItem)) {
      throw new Error("No hay CompItem activo tras receiveTransfer");
    }

    var layers = [];
    var i, layer, rect, tr, anchor, pos, expectedAx, expectedAy, dx, dy;
    for (i = 1; i <= comp.numLayers; i += 1) {
      layer = comp.layer(i);
      rect = layer.sourceRectAtTime(comp.time, false);
      tr = layer.property("ADBE Transform Group");
      anchor = tr.property("ADBE Anchor Point").value;
      pos = tr.property("ADBE Position").value;
      expectedAx = rect.left + rect.width / 2;
      expectedAy = rect.top + rect.height / 2;
      dx = Math.abs(anchor[0] - expectedAx);
      dy = Math.abs(anchor[1] - expectedAy);
      layers.push({
        index: i,
        name: String(layer.name),
        width: rect.width,
        height: rect.height,
        anchor: [anchor[0], anchor[1]],
        position: [pos[0], pos[1]],
        anchorCentered: dx < 0.01 && dy < 0.01
      });
    }

    if (layers.length !== 3) {
      throw new Error("Se esperaban 3 capas, se crearon " + layers.length);
    }
    if (layers[0].name !== "Rectangulo" || layers[1].name !== "Curva" || layers[2].name !== "Compuesto") {
      throw new Error("Orden de capas inesperado: " + OvertruchoJSON.stringify(layers));
    }
    for (i = 0; i < layers.length; i += 1) {
      if (layers[i].width <= 0 || layers[i].height <= 0) {
        throw new Error("Bounding box vacia en capa " + layers[i].name);
      }
      if (!layers[i].anchorCentered) {
        throw new Error("Anchor point no centrado en capa " + layers[i].name);
      }
    }

    report = {
      STATUS: "OK",
      compName: String(comp.name),
      compSize: [comp.width, comp.height],
      resComp: resComp,
      resArt: resArt,
      layers: layers
    };
  } catch (e) {
    report = {
      STATUS: "ERROR",
      error: String(e) + " (linea " + (e.line || "?") + ")"
    };
  } finally {
    try {
      var f = new File(${JSON.stringify(resultPath)});
      f.encoding = "UTF-8";
      f.open("w");
      f.write(OvertruchoJSON.stringify(report));
      f.close();
    } catch (eFile) {}
    try {
      app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES);
    } catch (eClose) {}
    app.quit();
  }
})();
`;

fs.writeFileSync(verifyJsxPath, jsxContent, "utf8");

const bootstrap = `try{ $.evalFile('${verifyJsxPath}'); }finally{ try{ app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); }catch(e){} app.quit(); }`;
console.log("Lanzando After Effects 2027 headless (-noui -m -s)...");

const child = spawn(AE_EXE, ["-noui", "-m", "-s", bootstrap], {
  stdio: "ignore",
  windowsHide: true
});

const TIMEOUT_MS = 45000;
let timedOut = false;
const timer = setTimeout(() => {
  timedOut = true;
  console.error(`Timeout (${TIMEOUT_MS}ms) alcanzado; cerrando PID ${child.pid}...`);
  try {
    child.kill("SIGKILL");
  } catch {}
}, TIMEOUT_MS);

child.on("exit", (code) => {
  clearTimeout(timer);
  if (!fs.existsSync(resultPath)) {
    console.error(`AfterFX terminó (code=${code}, timedOut=${timedOut}) sin escribir ${resultPath}`);
    process.exit(1);
  }
  const raw = fs.readFileSync(resultPath, "utf8");
  const parsed = JSON.parse(raw);
  console.log("Resultado AE Headless:", JSON.stringify(parsed, null, 2));

  if (parsed.STATUS !== "OK") {
    process.exit(1);
  }

  // Limpiar carpeta temp tras verificación exitosa
  fs.rmSync(tempDir, { recursive: true, force: true });
  console.log("Verificación AE Headless: OK (temp limpiado).");
});
