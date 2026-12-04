import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const tempDir = path.join(rootDir, "temp");
const json2Path = path.join(rootDir, "packages", "cep-extension", "jsx", "lib", "json2.js").replace(/\\/g, "/");
const aeHostPath = path.join(rootDir, "packages", "cep-extension", "jsx", "ae_host.jsx").replace(/\\/g, "/");
const resultPath = path.join(tempDir, "ae_phase3_result.json").replace(/\\/g, "/");
const pngPath = path.join(tempDir, "test_raster.png").replace(/\\/g, "/");
const projectDir = path.join(tempDir, "proyecto").replace(/\\/g, "/");
const aepPath = path.join(projectDir, "test_phase3.aep").replace(/\\/g, "/");
const AE_EXE = "C:\\Program Files\\Adobe\\Adobe After Effects 2027\\Support Files\\AfterFX.exe";

if (!fs.existsSync(AE_EXE)) {
  console.error(`No se encontró AfterFX.exe en: ${AE_EXE}`);
  process.exit(1);
}

fs.mkdirSync(tempDir, { recursive: true });
fs.mkdirSync(projectDir, { recursive: true });
if (fs.existsSync(resultPath)) {
  fs.unlinkSync(resultPath);
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function writeTestPng(filePath, width, height) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = 1 + width * 4;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < width; x += 1) {
      const px = rowStart + 1 + x * 4;
      raw[px] = 255;
      raw[px + 1] = 90;
      raw[px + 2] = 54;
      raw[px + 3] = 255;
    }
  }
  const compressed = zlib.deflateSync(raw);
  const png = Buffer.concat([
    sig,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0))
  ]);
  fs.writeFileSync(filePath, png);
}

writeTestPng(pngPath, 200, 100);

const createCompPayload = {
  version: 1,
  sourceApp: "ILST",
  action: "create_comp",
  artboard: { name: "OvertruchoPhase3Comp", width: 1080, height: 1080 }
};

const pushArtworkPayload = {
  version: 1,
  sourceApp: "ILST",
  action: "push_artwork",
  artboard: { name: "OvertruchoPhase3Comp", width: 1080, height: 1080 },
  options: { splitShapes: true, centerAnchor: true, detectParametric: true },
  nodes: [
    {
      type: "text",
      id: "t1",
      name: "PointText",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      textKind: "point",
      contents: "Hola Mundo",
      anchor: [200, 200],
      rotation: 0,
      scale: [100, 100],
      baseStyle: {
        font: "ArialMT",
        fontSize: 64,
        applyFill: true,
        fillColor: [1, 0.2, 0.2],
        applyStroke: false,
        tracking: 0,
        autoLeading: true,
        justification: "left"
      },
      runs: [
        {
          start: 0,
          end: 5,
          font: "ArialMT",
          fontSize: 64,
          applyFill: true,
          fillColor: [1, 0.2, 0.2],
          applyStroke: false,
          tracking: 0,
          baselineShift: 0
        },
        {
          start: 5,
          end: 10,
          font: "ArialMT",
          fontSize: 48,
          applyFill: true,
          fillColor: [0.1, 0.85, 1],
          applyStroke: false,
          tracking: 20,
          baselineShift: 0
        }
      ]
    },
    {
      type: "text",
      id: "t2",
      name: "AreaText",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      textKind: "area",
      contents: "Bloque de texto multilinea dentro de caja",
      box: { left: 100, top: 300, width: 420, height: 180 },
      rotation: 0,
      scale: [100, 100],
      baseStyle: {
        font: "ArialMT",
        fontSize: 32,
        applyFill: true,
        fillColor: [1, 1, 1],
        applyStroke: false,
        tracking: 0,
        autoLeading: true,
        justification: "center"
      },
      runs: []
    },
    {
      type: "text",
      id: "t3",
      name: "PathText",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      textKind: "path",
      contents: "Texto siguiendo una curva",
      textPath: {
        vertices: [[150, 750], [540, 650], [930, 750]],
        inTangents: [[0, 0], [-140, 0], [0, 0]],
        outTangents: [[0, 0], [140, 0], [0, 0]],
        closed: false
      },
      rotation: 0,
      scale: [100, 100],
      baseStyle: {
        font: "ArialMT",
        fontSize: 36,
        applyFill: true,
        fillColor: [1, 0.9, 0.2],
        applyStroke: false,
        tracking: 0,
        autoLeading: true,
        justification: "left"
      },
      runs: []
    },
    {
      type: "raster",
      id: "r1",
      name: "RasterPNG",
      visible: true,
      opacity: 90,
      blendMode: "normal",
      filePath: pngPath,
      isTempAsset: true,
      bounds: { left: 600, top: 600, width: 100, height: 50 },
      scaleFactor: 2
    }
  ]
};

const verifyJsxPath = path.join(tempDir, "run_verify_phase3.jsx").replace(/\\/g, "/");
const jsxContent = `
(function () {
  var report = { STATUS: "ERROR", error: "" };
  try {
    app.newProject();
    app.project.save(new File(${JSON.stringify(aepPath)}));
    $.evalFile(${JSON.stringify(json2Path)});
    $.evalFile(${JSON.stringify(aeHostPath)});

    var r1 = OvertruchoJSON.parse(OvertruchoAE.receiveTransfer(${JSON.stringify(JSON.stringify(createCompPayload))}));
    if (!r1.ok) throw new Error("create_comp fallo: " + r1.error);

    var r2 = OvertruchoJSON.parse(OvertruchoAE.receiveTransfer(${JSON.stringify(JSON.stringify(pushArtworkPayload))}));
    if (!r2.ok) throw new Error("push_artwork fallo: " + r2.error);

    var comp = app.project.activeItem;

    // 1. PointText + characterRange
    var ptLayer = comp.layer("PointText");
    if (!(ptLayer instanceof TextLayer)) throw new Error("PointText no es TextLayer");
    var ptDoc = ptLayer.property("ADBE Text Properties").property("ADBE Text Document").value;
    if (ptDoc.text !== "Hola Mundo") throw new Error("PointText contenido inesperado: " + ptDoc.text);
    var cr1 = ptDoc.characterRange(0, 5);
    var cr2 = ptDoc.characterRange(5, 10);
    if (Math.abs(cr1.fontSize - 64) > 0.1 || Math.abs(cr2.fontSize - 48) > 0.1) {
      throw new Error("characterRange fontSize incorrecto: " + cr1.fontSize + " / " + cr2.fontSize);
    }
    if (Math.abs(cr1.fillColor[0] - cr2.fillColor[0]) < 0.2) {
      throw new Error("characterRange fillColor no distinto entre runs");
    }

    // 2. AreaText
    var arLayer = comp.layer("AreaText");
    if (!(arLayer instanceof TextLayer)) throw new Error("AreaText no es TextLayer");
    var arDoc = arLayer.property("ADBE Text Properties").property("ADBE Text Document").value;
    if (!arDoc.boxText) throw new Error("AreaText deberia tener boxText === true");
    if (Math.abs(arDoc.boxTextSize[0] - 420) > 0.5 || Math.abs(arDoc.boxTextSize[1] - 180) > 0.5) {
      throw new Error("AreaText boxTextSize incorrecto: " + arDoc.boxTextSize);
    }
    if (Math.abs(arDoc.boxTextPos[0] - (-210)) > 0.5 || Math.abs(arDoc.boxTextPos[1] - (-90)) > 0.5) {
      throw new Error("AreaText boxTextPos incorrecto: " + arDoc.boxTextPos);
    }
    var arPos = arLayer.property("ADBE Transform Group").property("ADBE Position").value;
    if (Math.abs(arPos[0] - 310) > 0.5 || Math.abs(arPos[1] - 390) > 0.5) {
      throw new Error("AreaText Position incorrecto: " + arPos);
    }

    // 3. PathText
    var pathLayer = comp.layer("PathText");
    if (!(pathLayer instanceof TextLayer)) throw new Error("PathText no es TextLayer");
    var maskParade = pathLayer.property("ADBE Mask Parade");
    if (maskParade.numProperties !== 1) throw new Error("PathText deberia tener 1 mascara, tiene " + maskParade.numProperties);
    if (maskParade.property(1).maskMode !== MaskMode.NONE) {
      throw new Error("PathText mascara deberia ser MaskMode.NONE");
    }
    var tpIdx = pathLayer.property("ADBE Text Properties").property("ADBE Text Path Options").property("ADBE Text Path").value;
    if (tpIdx !== 1) throw new Error("ADBE Text Path deberia ser 1, obtenido " + tpIdx);

    // 4. RasterPNG
    var rsLayer = comp.layer("RasterPNG");
    if (!rsLayer || !(rsLayer instanceof AVLayer)) throw new Error("Falta capa AVLayer RasterPNG");
    if (!rsLayer.source || !rsLayer.source.parentFolder || String(rsLayer.source.parentFolder.name) !== "im\u00e1genes") {
      throw new Error("RasterPNG no se guardo en carpeta im\u00e1genes del proyecto: " + (rsLayer.source && rsLayer.source.parentFolder ? rsLayer.source.parentFolder.name : "null"));
    }
    if (!rsLayer.source.file || !rsLayer.source.file.exists) {
      throw new Error("El archivo copiado de RasterPNG no existe");
    }
    if (decodeURI(rsLayer.source.file.parent.name) !== "im\u00e1genes") {
      throw new Error("Carpeta en disco inesperada: " + decodeURI(rsLayer.source.file.parent.name));
    }
    if (rsLayer.source.file.parent.parent.fsName !== (new Folder(${JSON.stringify(projectDir)})).fsName) {
      throw new Error("La carpeta im\u00e1genes no esta junto al .aep: " + rsLayer.source.file.parent.parent.fsName);
    }
    if ((new File(${JSON.stringify(pngPath)})).exists) {
      throw new Error("No se limpio el archivo temporal de staging: " + ${JSON.stringify(pngPath)});
    }
    var rsScale = rsLayer.property("ADBE Transform Group").property("ADBE Scale").value;
    var rsPos = rsLayer.property("ADBE Transform Group").property("ADBE Position").value;
    if (Math.abs(rsScale[0] - 50) > 0.1 || Math.abs(rsScale[1] - 50) > 0.1) {
      throw new Error("RasterPNG Scale esperado [50,50], obtenido " + rsScale);
    }
    if (Math.abs(rsPos[0] - 650) > 0.1 || Math.abs(rsPos[1] - 625) > 0.1) {
      throw new Error("RasterPNG Position esperado [650,625], obtenido " + rsPos);
    }

    report = {
      STATUS: "OK",
      numLayers: comp.numLayers,
      pointRun1Size: cr1.fontSize,
      pointRun2Size: cr2.fontSize,
      areaBoxSize: [arDoc.boxTextSize[0], arDoc.boxTextSize[1]],
      areaPos: [arPos[0], arPos[1]],
      pathMaskCount: maskParade.numProperties,
      textPathIndex: tpIdx,
      rasterScale: [rsScale[0], rsScale[1]],
      rasterPos: [rsPos[0], rsPos[1]],
      rasterFolder: String(rsLayer.source.parentFolder.name),
      rasterDiskFolder: decodeURI(rsLayer.source.file.parent.name),
      stagingCleaned: !(new File(${JSON.stringify(pngPath)})).exists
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
    try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eClose) {}
    app.quit();
  }
})();
`;

fs.writeFileSync(verifyJsxPath, jsxContent, "utf8");
const bootstrap = `try{ $.evalFile('${verifyJsxPath}'); }finally{ try{ app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); }catch(e){} app.quit(); }`;

console.log("Lanzando After Effects 2027 headless para Fase 3...");
const child = spawn(AE_EXE, ["-noui", "-m", "-s", bootstrap], {
  stdio: "ignore",
  windowsHide: true
});

const TIMEOUT_MS = 45000;
let timedOut = false;
const timer = setTimeout(() => {
  timedOut = true;
  console.log(`Timeout (${TIMEOUT_MS}ms) alcanzado; cerrando PID ${child.pid}...`);
  try { child.kill("SIGKILL"); } catch {}
}, TIMEOUT_MS);

child.on("exit", (code) => {
  clearTimeout(timer);
  if (!fs.existsSync(resultPath)) {
    console.error(`AfterFX terminó (code=${code}, timedOut=${timedOut}) sin escribir ${resultPath}`);
    process.exit(1);
  }
  const parsed = JSON.parse(fs.readFileSync(resultPath, "utf8"));
  console.log("Resultado Fase 3 AE Headless:", JSON.stringify(parsed, null, 2));
  if (parsed.STATUS !== "OK") {
    process.exit(1);
  }
  fs.rmSync(tempDir, { recursive: true, force: true });
  console.log("Verificación Fase 3 AE Headless: OK (temp limpiado).");
});
