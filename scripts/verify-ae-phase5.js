import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { validateTransferPayload, enrichNodesWithParametric } from "@overtrucho/protocol";
import { prepareTransferGradients } from "../packages/bridge-server/src/aepx-gradient.js";

const require = createRequire(import.meta.url);
const psIr = require("../packages/uxp-ps/lib/ps-ir.js");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const tempDir = path.join(rootDir, "temp");
const json2Path = path.join(rootDir, "packages", "cep-extension", "jsx", "lib", "json2.js").replace(/\\/g, "/");
const aeHostPath = path.join(rootDir, "packages", "cep-extension", "jsx", "ae_host.jsx").replace(/\\/g, "/");
const resultPath = path.join(tempDir, "ae_phase5_result.json").replace(/\\/g, "/");
const pngPath = path.join(tempDir, "ps_staging_raster.png").replace(/\\/g, "/");
const projectDir = path.join(tempDir, "proyecto_ps").replace(/\\/g, "/");
const aepPath = path.join(projectDir, "test_phase5.aep").replace(/\\/g, "/");
const AE_EXE = "C:\\Program Files\\Adobe\\Adobe After Effects 2027\\Support Files\\AfterFX.exe";

if (!fs.existsSync(AE_EXE)) {
  console.error(`No se encontró AfterFX.exe en: ${AE_EXE}`);
  process.exit(1);
}

fs.mkdirSync(tempDir, { recursive: true });
fs.mkdirSync(projectDir, { recursive: true });
if (fs.existsSync(resultPath)) fs.unlinkSync(resultPath);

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
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function writeTestPng(filePath, width, height) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = 1 + width * 4;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    for (let x = 0; x < width; x += 1) {
      const px = rowStart + 1 + x * 4;
      raw[px] = 49;
      raw[px + 1] = 168;
      raw[px + 2] = 255;
      raw[px + 3] = 255;
    }
  }
  const compressed = zlib.deflateSync(raw);
  fs.writeFileSync(filePath, Buffer.concat([sig, makeChunk("IHDR", ihdr), makeChunk("IDAT", compressed), makeChunk("IEND", Buffer.alloc(0))]));
}

writeTestPng(pngPath, 400, 200);

// Simular documento Photoshop a 300 PPI
const docInfo = { docId: "55", name: "PS_UI", width: 1080, height: 1080, resolution: 300 };
const origin = { x: 0, y: 0 };

function pt(px) {
  // px -> points at 300 PPI
  return { _unit: "pointsUnit", _value: (px * 72) / 300 };
}

function makePsRoundedRectVector(x0, y0, w, h, r) {
  const x1 = x0 + w;
  const y1 = y0 + h;
  const kr = r * 0.55228;
  return {
    pathContents: {
      pathComponents: [
        {
          subpathListKey: [
            {
              closedSubpath: true,
              points: [
                { anchor: { horizontal: pt(x0 + r), vertical: pt(y0) }, backward: { horizontal: pt(x0 + r - kr), vertical: pt(y0) } },
                { anchor: { horizontal: pt(x1 - r), vertical: pt(y0) }, forward: { horizontal: pt(x1 - r + kr), vertical: pt(y0) } },
                { anchor: { horizontal: pt(x1), vertical: pt(y0 + r) }, backward: { horizontal: pt(x1), vertical: pt(y0 + r - kr) } },
                { anchor: { horizontal: pt(x1), vertical: pt(y1 - r) }, forward: { horizontal: pt(x1), vertical: pt(y1 - r + kr) } },
                { anchor: { horizontal: pt(x1 - r), vertical: pt(y1) }, backward: { horizontal: pt(x1 - r + kr), vertical: pt(y1) } },
                { anchor: { horizontal: pt(x0 + r), vertical: pt(y1) }, forward: { horizontal: pt(x0 + r - kr), vertical: pt(y1) } },
                { anchor: { horizontal: pt(x0), vertical: pt(y1 - r) }, backward: { horizontal: pt(x0), vertical: pt(y1 - r + kr) } },
                { anchor: { horizontal: pt(x0), vertical: pt(y0 + r) }, forward: { horizontal: pt(x0), vertical: pt(y0 + r - kr) } }
              ]
            }
          ]
        }
      ]
    }
  };
}

function makePsCircleVector(cx, cy, r) {
  const k = r * 0.5522847498;
  return {
    pathContents: {
      pathComponents: [
        {
          subpathListKey: [
            {
              closedSubpath: true,
              points: [
                { anchor: { horizontal: pt(cx), vertical: pt(cy - r) }, backward: { horizontal: pt(cx - k), vertical: pt(cy - r) }, forward: { horizontal: pt(cx + k), vertical: pt(cy - r) } },
                { anchor: { horizontal: pt(cx + r), vertical: pt(cy) }, backward: { horizontal: pt(cx + r), vertical: pt(cy - k) }, forward: { horizontal: pt(cx + r), vertical: pt(cy + k) } },
                { anchor: { horizontal: pt(cx), vertical: pt(cy + r) }, backward: { horizontal: pt(cx + k), vertical: pt(cy + r) }, forward: { horizontal: pt(cx - k), vertical: pt(cy + r) } },
                { anchor: { horizontal: pt(cx - r), vertical: pt(cy) }, backward: { horizontal: pt(cx - r), vertical: pt(cy + k) }, forward: { horizontal: pt(cx - r), vertical: pt(cy - k) } }
              ]
            }
          ]
        }
      ]
    }
  };
}

function makePsRectVector(x0, y0, w, h) {
  return {
    pathContents: {
      pathComponents: [
        {
          subpathListKey: [
            {
              closedSubpath: true,
              points: [
                { anchor: { horizontal: pt(x0), vertical: pt(y0) } },
                { anchor: { horizontal: pt(x0 + w), vertical: pt(y0) } },
                { anchor: { horizontal: pt(x0 + w), vertical: pt(y0 + h) } },
                { anchor: { horizontal: pt(x0), vertical: pt(y0 + h) } }
              ]
            }
          ]
        }
      ]
    }
  };
}

// 1. Forma paramétrica a 300 PPI con trazo inside
const shapeRectNode = psIr.buildShapeNodeFromDescriptors(
  {
    layerID: 101,
    name: "PsCard",
    visible: true,
    opacity: 255,
    fillOpacity: 255,
    mode: { _value: "normal" },
    bounds: { left: 100, top: 100, right: 420, bottom: 260 },
    adjustment: [{ _obj: "solidColorLayer", color: { red: 255, grain: 90, blue: 54 } }],
    AGMStrokeStyleInfo: {
      strokeEnabled: true,
      fillEnabled: true,
      strokeStyleLineWidth: { _unit: "pixelsUnit", _value: 10 },
      strokeStyleLineAlignment: { _value: "strokeStyleAlignInside" },
      strokeStyleContent: { color: { red: 255, grain: 255, blue: 255 } }
    }
  },
  makePsRoundedRectVector(100, 100, 320, 160, 20),
  docInfo,
  origin,
  1
);

// 2. Gradiente lineal de 3 paradas
const gradShapeNode = psIr.buildShapeNodeFromDescriptors(
  {
    layerID: 102,
    name: "PsGradient",
    visible: true,
    opacity: 255,
    fillOpacity: 255,
    mode: { _value: "normal" },
    bounds: { left: 100, top: 320, right: 340, bottom: 440 },
    adjustment: [
      {
        _obj: "gradientLayer",
        type: { _value: "linear" },
        angle: { _unit: "angleUnit", _value: 0 },
        scale: { _unit: "percentUnit", _value: 100 },
        gradient: {
          colors: [
            { location: 0, midpoint: 50, color: { red: 255, grain: 0, blue: 128 } },
            { location: 2048, midpoint: 50, color: { red: 255, grain: 200, blue: 0 } },
            { location: 4096, midpoint: 50, color: { red: 0, grain: 180, blue: 255 } }
          ],
          transparency: []
        }
      }
    ]
  },
  makePsRectVector(100, 320, 240, 120),
  docInfo,
  origin,
  2
);

// 3. Texto en caja multi-estilo
const textNode = psIr.extractTextFromLayerDesc(
  {
    layerID: 103,
    name: "PsText",
    visible: true,
    opacity: 255,
    mode: { _value: "normal" },
    textKey: {
      textKey: "Photoshop AE",
      textShape: [
        {
          char: { _value: "box" },
          bounds: { left: pt(0), top: pt(0), right: pt(440), bottom: pt(120) }
        }
      ],
      transform: { xx: 1, xy: 0, yx: 0, yy: 1, tx: pt(500), ty: pt(100) },
      paragraphStyleRange: [{ from: 0, to: 12, paragraphStyle: { align: { _value: "left" } } }],
      textStyleRange: [
        {
          from: 0,
          to: 9,
          textStyle: { fontPostScriptName: "Arial-BoldMT", size: pt(54), color: { red: 255, grain: 255, blue: 255 } }
        },
        {
          from: 10,
          to: 12,
          textStyle: { fontPostScriptName: "ArialMT", size: pt(42), color: { red: 255, grain: 90, blue: 54 } }
        }
      ]
    }
  },
  docInfo,
  origin,
  3
);

// 4. Clipping Mask hermano (Raster clipeado encima de Shape base)
const clippedRasterNode = psIr.buildRasterNode(
  { layerID: 105, name: "PsPhoto", visible: true, opacity: 255, mode: { _value: "multiply" } },
  pngPath,
  { left: 500, top: 320, width: 200, height: 100 },
  2,
  docInfo,
  origin,
  4
);

const baseMaskNode = psIr.buildShapeNodeFromDescriptors(
  {
    layerID: 104,
    name: "PsClipBase",
    visible: true,
    opacity: 255,
    fillOpacity: 255,
    mode: { _value: "normal" },
    bounds: { left: 500, top: 320, right: 680, bottom: 420 },
    adjustment: [{ _obj: "solidColorLayer", color: { red: 255, grain: 255, blue: 255 } }]
  },
  makePsRectVector(500, 320, 180, 100),
  docInfo,
  origin,
  5
);

const circleShapeNode = psIr.buildShapeNodeFromDescriptors(
  {
    layerID: 106,
    name: "PsCircle",
    visible: true,
    opacity: 255,
    fillOpacity: 255,
    mode: { _value: "normal" },
    bounds: { left: 720, top: 320, right: 880, bottom: 480 },
    adjustment: [{ _obj: "solidColorLayer", color: { red: 60, grain: 220, blue: 140 } }]
  },
  makePsCircleVector(800, 400, 80),
  docInfo,
  origin,
  6
);

const pointTextNode = psIr.extractTextFromLayerDesc(
  {
    layerID: 107,
    name: "PsPointText",
    visible: true,
    opacity: 255,
    mode: { _value: "normal" },
    boundsNoEffects: {
      left: { _unit: "pixelsUnit", _value: 600 },
      top: { _unit: "pixelsUnit", _value: 650 },
      right: { _unit: "pixelsUnit", _value: 860 },
      bottom: { _unit: "pixelsUnit", _value: 710 }
    },
    textKey: {
      textKey: "Titulo PS",
      textShape: [{ char: { _value: "paint" } }],
      textClickPoint: {
        horizontal: { _unit: "percentUnit", _value: 10 },
        vertical: { _unit: "percentUnit", _value: 10 }
      },
      textStyleRange: [
        {
          from: 0,
          to: 9,
          textStyle: { fontPostScriptName: "ArialMT", size: pt(52), color: { red: 255, grain: 255, blue: 255 } }
        }
      ]
    }
  },
  docInfo,
  origin,
  7
);

const foldedNodes = psIr.foldClippedSiblingNodes([
  { node: shapeRectNode, isClippedToBase: false },
  { node: circleShapeNode, isClippedToBase: false },
  { node: gradShapeNode, isClippedToBase: false },
  { node: textNode, isClippedToBase: false },
  { node: pointTextNode, isClippedToBase: false },
  { node: clippedRasterNode, isClippedToBase: true },
  { node: baseMaskNode, isClippedToBase: false }
]);

const createCompPayload = {
  version: 1,
  sourceApp: "PHXS",
  action: "create_comp",
  artboard: { name: "OvertruchoPhase5Comp", width: 1080, height: 1080 }
};

const pushArtworkPayload = {
  version: 1,
  sourceApp: "PHXS",
  action: "push_artwork",
  artboard: { name: "OvertruchoPhase5Comp", width: 1080, height: 1080 },
  options: { splitShapes: true, centerAnchor: true, detectParametric: true, updateMode: false },
  nodes: foldedNodes
};

// Update Existing del rectángulo con nuevo tamaño
const updatedRectNode = psIr.buildShapeNodeFromDescriptors(
  {
    layerID: 101,
    name: "PsCard",
    visible: true,
    opacity: 255,
    fillOpacity: 255,
    mode: { _value: "normal" },
    bounds: { left: 100, top: 100, right: 500, bottom: 280 },
    adjustment: [{ _obj: "solidColorLayer", color: { red: 0, grain: 200, blue: 120 } }],
    AGMStrokeStyleInfo: {
      strokeEnabled: true,
      fillEnabled: true,
      strokeStyleLineWidth: { _unit: "pixelsUnit", _value: 10 },
      strokeStyleLineAlignment: { _value: "strokeStyleAlignInside" },
      strokeStyleContent: { color: { red: 255, grain: 255, blue: 255 } }
    }
  },
  makePsRoundedRectVector(100, 100, 400, 180, 30),
  docInfo,
  origin,
  1
);

const updatePayload = {
  version: 1,
  sourceApp: "PHXS",
  action: "push_artwork",
  artboard: { name: "OvertruchoPhase5Comp", width: 1080, height: 1080 },
  options: { splitShapes: true, centerAnchor: true, detectParametric: true, updateMode: true },
  nodes: [updatedRectNode]
};

assert.equal(validateTransferPayload(createCompPayload).valid, true);
assert.equal(validateTransferPayload(pushArtworkPayload).valid, true);
assert.equal(validateTransferPayload(updatePayload).valid, true);

enrichNodesWithParametric(pushArtworkPayload.nodes);
enrichNodesWithParametric(updatePayload.nodes);
prepareTransferGradients(pushArtworkPayload);

const verifyJsxPath = path.join(tempDir, "run_verify_phase5.jsx").replace(/\\/g, "/");
const jsxContent = `
(function () {
  var report = { STATUS: "ERROR", error: "" };
  function findPropDeep(group, matchName) {
    var i, p, found;
    if (!group || !group.numProperties) return null;
    for (i = 1; i <= group.numProperties; i += 1) {
      p = group.property(i);
      if (p.matchName === matchName) return p;
      if (p.propertyType === PropertyType.INDEXED_GROUP || p.propertyType === PropertyType.NAMED_GROUP) {
        found = findPropDeep(p, matchName);
        if (found) return found;
      }
    }
    return null;
  }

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
    if (!(comp instanceof CompItem)) throw new Error("No hay comp activa");

    // Esperamos 7 capas: PsCard, PsCircle, PsGradient, PsText, PsPointText, PsClipBase [Matte], PsClipBase
    if (comp.numLayers !== 7) {
      throw new Error("Esperadas 7 capas en comp, hay " + comp.numLayers);
    }

    var ptLayer = comp.layer("PsPointText");
    var ptPos = ptLayer.property("ADBE Transform Group").property("ADBE Position").value;
    if (Math.abs(ptPos[0] - 730) > 1 || Math.abs(ptPos[1] - 680) > 1) {
      throw new Error("PsPointText deberia quedar centrado en [730,680], obtenido: " + ptPos);
    }

    var circleLayer = comp.layer("PsCircle");
    var ellProp = findPropDeep(circleLayer.property("ADBE Root Vectors Group"), "ADBE Vector Shape - Ellipse");
    if (!ellProp) throw new Error("PsCircle no es elipse parametrica (se convirtio en trazado normal/cuadrado)");
    var circleSize = ellProp.property("ADBE Vector Ellipse Size").value;
    if (Math.abs(circleSize[0] - 160) > 1 || Math.abs(circleSize[1] - 160) > 1) {
      throw new Error("PsCircle size esperado [160,160], obtenido: " + circleSize);
    }

    var cardLayer = comp.layer("PsCard");
    var rProp = findPropDeep(cardLayer.property("ADBE Root Vectors Group"), "ADBE Vector Shape - Rect");
    if (!rProp) throw new Error("PsCard no es rectangulo parametrico");
    var cardSize = rProp.property("ADBE Vector Rect Size").value;
    if (Math.abs(cardSize[0] - 320) > 1 || Math.abs(cardSize[1] - 160) > 1) {
      throw new Error("PsCard size esperado [320,160], obtenido: " + cardSize);
    }
    var offProp = findPropDeep(cardLayer.property("ADBE Root Vectors Group"), "ADBE Vector Filter - Offset");
    if (!offProp || Math.abs(offProp.property("ADBE Vector Offset Amount").value + 5) > 0.1) {
      throw new Error("PsCard inside stroke offset incorrecto");
    }

    var gradLayer = comp.layer("PsGradient");
    var gFillProp = findPropDeep(gradLayer.property("ADBE Root Vectors Group"), "ADBE Vector Graphic - G-Fill");
    if (!gFillProp) throw new Error("PsGradient sin G-Fill");

    var textLayer = comp.layer("PsText");
    var td = textLayer.property("ADBE Text Properties").property("ADBE Text Document").value;
    if (td.text !== "Photoshop AE") throw new Error("Texto incorrecto: " + td.text);
    if (Math.round(td.boxTextSize[0]) !== 440 || Math.round(td.boxTextSize[1]) !== 120) {
      throw new Error("BoxText size incorrecto: " + td.boxTextSize);
    }
    var run2Color = td.characterRange(10, 12).fillColor;
    if (run2Color[0] < 0.9 || run2Color[2] > 0.4) {
      throw new Error("Run 2 color no naranja: " + run2Color);
    }

    var clipContent = comp.layer("PsClipBase");
    var clipMatte = comp.layer("PsClipBase [Matte]");
    if (!clipContent || !clipMatte) throw new Error("Faltan capas de clipping mask PS");
    if (clipContent.trackMatteType !== TrackMatteType.ALPHA || clipMatte.parent !== clipContent) {
      throw new Error("Clipped raster de PS no tiene Alpha Matte ni parent correcto");
    }
    var diskFile = clipContent.source && clipContent.source.file;
    var diskFolderName = diskFile && diskFile.parent ? decodeURI(String(diskFile.parent.name)) : "";
    if (diskFolderName !== "im\u00e1genes") {
      throw new Error("Raster PS no guardado en imagenes/: " + diskFolderName);
    }
    var stagingExists = new File(${JSON.stringify(pngPath)}).exists;
    if (stagingExists) {
      throw new Error("No se limpio el archivo staging");
    }

    // Update Existing desde PS usando otId ps_55_101
    var cPosProp = cardLayer.property("ADBE Transform Group").property("ADBE Position");
    cPosProp.setValueAtTime(0, [300, 300]);
    cPosProp.setValueAtTime(1, [700, 400]);

    var rUpd = OvertruchoJSON.parse(OvertruchoAE.receiveTransfer(${JSON.stringify(JSON.stringify(updatePayload))}));
    if (!rUpd.ok || rUpd.layersUpdated !== 1 || rUpd.layersCreated !== 0 || comp.numLayers !== 7) {
      throw new Error("Update Existing desde PS fallo: " + OvertruchoJSON.stringify(rUpd));
    }
    if (cPosProp.numKeys !== 2) {
      throw new Error("Update Existing desde PS perdio keyframes");
    }
    var updSize = findPropDeep(cardLayer.property("ADBE Root Vectors Group"), "ADBE Vector Shape - Rect").property("ADBE Vector Rect Size").value;
    if (Math.abs(updSize[0] - 400) > 1 || Math.abs(updSize[1] - 180) > 1) {
      throw new Error("Update Existing no actualizo PsCard a 400x180: " + updSize);
    }

    report = {
      STATUS: "OK",
      numLayers: comp.numLayers,
      cardSizeInitial: [cardSize[0], cardSize[1]],
      cardSizeUpdated: [updSize[0], updSize[1]],
      circleSize: [circleSize[0], circleSize[1]],
      pointTextPos: [ptPos[0], ptPos[1]],
      cardKeyframes: cPosProp.numKeys,
      hasGradFill: !!gFillProp,
      textBox: td.boxTextSize,
      clipMatteParentOk: clipMatte.parent === clipContent,
      rasterFolder: diskFolderName,
      stagingCleaned: !stagingExists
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

console.log("Lanzando After Effects 2027 headless para Fase 5 (PS -> AE)...");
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
  console.log("Resultado Fase 5 AE Headless:", JSON.stringify(parsed, null, 2));
  if (parsed.STATUS !== "OK") {
    process.exit(1);
  }
  fs.rmSync(tempDir, { recursive: true, force: true });
  console.log("Verificación Fase 5 AE Headless: OK (temp limpiado).");
});
