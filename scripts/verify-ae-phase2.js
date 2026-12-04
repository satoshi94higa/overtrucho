import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { enrichNodesWithParametric } from "@overtrucho/protocol";
import { prepareTransferGradients } from "../packages/bridge-server/src/aepx-gradient.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const tempDir = path.join(rootDir, "temp");
const json2Path = path.join(rootDir, "packages", "cep-extension", "jsx", "lib", "json2.js").replace(/\\/g, "/");
const aeHostPath = path.join(rootDir, "packages", "cep-extension", "jsx", "ae_host.jsx").replace(/\\/g, "/");
const resultPath = path.join(tempDir, "ae_phase2_result.json").replace(/\\/g, "/");
const AE_EXE = "C:\\Program Files\\Adobe\\Adobe After Effects 2027\\Support Files\\AfterFX.exe";

if (!fs.existsSync(AE_EXE)) {
  console.error(`No se encontró AfterFX.exe en: ${AE_EXE}`);
  process.exit(1);
}

fs.mkdirSync(tempDir, { recursive: true });
if (fs.existsSync(resultPath)) {
  fs.unlinkSync(resultPath);
}

function makeRoundedRectPath(x0, y0, w, h, r) {
  const x1 = x0 + w;
  const y1 = y0 + h;
  const kr = r * 0.55228;
  return {
    vertices: [
      [x0 + r, y0],
      [x1 - r, y0],
      [x1, y0 + r],
      [x1, y1 - r],
      [x1 - r, y1],
      [x0 + r, y1],
      [x0, y1 - r],
      [x0, y0 + r]
    ],
    inTangents: [[-kr, 0], [0, 0], [0, -kr], [0, 0], [kr, 0], [0, 0], [0, kr], [0, 0]],
    outTangents: [[0, 0], [kr, 0], [0, 0], [0, kr], [0, 0], [-kr, 0], [0, 0], [0, -kr]],
    closed: true
  };
}

function makeEllipsePath(cx, cy, w, h) {
  const rx = w / 2;
  const ry = h / 2;
  const k = 0.5522847498;
  return {
    vertices: [[cx, cy - ry], [cx + rx, cy], [cx, cy + ry], [cx - rx, cy]],
    inTangents: [[-rx * k, 0], [0, -ry * k], [rx * k, 0], [0, ry * k]],
    outTangents: [[rx * k, 0], [0, ry * k], [-rx * k, 0], [0, -ry * k]],
    closed: true
  };
}

function makeRectPath(x0, y0, w, h) {
  return {
    vertices: [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]],
    inTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
    outTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
    closed: true
  };
}

const createCompPayload = {
  version: 1,
  sourceApp: "ILST",
  action: "create_comp",
  artboard: { name: "OvertruchoPhase2Comp", width: 1080, height: 1080 }
};

const pushArtworkPayload = {
  version: 1,
  sourceApp: "ILST",
  action: "push_artwork",
  artboard: { name: "OvertruchoPhase2Comp", width: 1080, height: 1080 },
  options: { splitShapes: true, centerAnchor: true, detectParametric: true },
  nodes: [
    {
      type: "shape",
      id: "p1",
      name: "RectParam",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      path: makeRoundedRectPath(100, 100, 300, 200, 24),
      fills: [{ type: "solid", color: [0.9, 0.2, 0.2], opacity: 100 }],
      strokes: []
    },
    {
      type: "shape",
      id: "p2",
      name: "EllipseParam",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      path: makeEllipsePath(600, 200, 240, 160),
      fills: [{ type: "solid", color: [0.2, 0.7, 0.9], opacity: 100 }],
      strokes: []
    },
    {
      type: "shape",
      id: "p3_ref",
      name: "SolidRef",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      path: makeRectPath(100, 400, 300, 200),
      fills: [{ type: "solid", color: [0.2, 0.2, 0.2], opacity: 100 }],
      strokes: []
    },
    {
      type: "shape",
      id: "p3",
      name: "GradLinear",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      path: makeRectPath(100, 400, 300, 200),
      fills: [
        {
          type: "gradient",
          gradientType: "linear",
          startPoint: [100, 500],
          endPoint: [400, 500],
          hiliteLength: 0,
          hiliteAngle: 0,
          opacity: 100,
          stops: [
            { rampPoint: 0, midPoint: 0.5, color: [1, 0, 0], opacity: 1 },
            { rampPoint: 0.5, midPoint: 0.5, color: [1, 1, 0], opacity: 1 },
            { rampPoint: 1, midPoint: 0.5, color: [0, 0, 1], opacity: 1 }
          ]
        }
      ],
      strokes: []
    },
    {
      type: "shape",
      id: "p4",
      name: "GradRadial",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      path: makeEllipsePath(700, 500, 220, 220),
      fills: [
        {
          type: "gradient",
          gradientType: "radial",
          startPoint: [700, 500],
          endPoint: [810, 500],
          hiliteLength: 0,
          hiliteAngle: 0,
          opacity: 100,
          stops: [
            { rampPoint: 0, midPoint: 0.5, color: [0, 1, 0.5], opacity: 1 },
            { rampPoint: 1, midPoint: 0.5, color: [0, 0.2, 0.8], opacity: 0.3 }
          ]
        }
      ],
      strokes: []
    },
    {
      type: "shape",
      id: "p5",
      name: "InsideStroke",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      path: makeRectPath(100, 700, 260, 180),
      fills: [{ type: "solid", color: [0.3, 0.3, 0.3], opacity: 100 }],
      strokes: [
        {
          type: "solid",
          color: [1, 1, 1],
          opacity: 100,
          width: 12,
          cap: "butt",
          join: "miter",
          miterLimit: 4,
          dashes: [],
          align: "inside"
        }
      ]
    },
    {
      type: "group",
      id: "p6",
      name: "ClipGroup",
      visible: true,
      opacity: 100,
      blendMode: "multiply",
      clipped: true,
      children: [
        {
          type: "shape",
          id: "p6_mask",
          name: "MaskShape",
          visible: true,
          opacity: 100,
          isClippingMask: true,
          path: makeRectPath(540, 700, 260, 220),
          fills: [],
          strokes: []
        },
        {
          type: "shape",
          id: "p6_content",
          name: "MaskedCircle",
          visible: true,
          opacity: 100,
          path: makeEllipsePath(670, 810, 320, 320),
          fills: [{ type: "solid", color: [1, 0.4, 0], opacity: 100 }],
          strokes: []
        }
      ]
    }
  ]
};

enrichNodesWithParametric(pushArtworkPayload.nodes);
const gradAepxPath = prepareTransferGradients(pushArtworkPayload);

const pushGuidesPayload = {
  version: 1,
  sourceApp: "ILST",
  action: "push_guides",
  artboard: { name: "OvertruchoPhase2Comp", width: 1080, height: 1080 },
  guides: [
    { orientation: "horizontal", position: 540 },
    { orientation: "vertical", position: 540 }
  ]
};

const pushSwatchesPayload = {
  version: 1,
  sourceApp: "ILST",
  action: "push_swatches",
  swatches: [
    { name: "Coral", color: [1, 0.35, 0.21] },
    { name: "Teal", color: [0.1, 0.8, 0.7] },
    { name: "Gold", color: [1, 0.84, 0] }
  ]
};

const verifyJsxPath = path.join(tempDir, "run_verify_phase2.jsx").replace(/\\/g, "/");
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
    $.evalFile(${JSON.stringify(json2Path)});
    $.evalFile(${JSON.stringify(aeHostPath)});

    var r1 = OvertruchoJSON.parse(OvertruchoAE.receiveTransfer(${JSON.stringify(JSON.stringify(createCompPayload))}));
    if (!r1.ok) throw new Error("create_comp fallo: " + r1.error);

    var r2 = OvertruchoJSON.parse(OvertruchoAE.receiveTransfer(${JSON.stringify(JSON.stringify(pushArtworkPayload))}));
    if (!r2.ok) throw new Error("push_artwork fallo: " + r2.error);

    var r3 = OvertruchoJSON.parse(OvertruchoAE.receiveTransfer(${JSON.stringify(JSON.stringify(pushGuidesPayload))}));
    if (!r3.ok) throw new Error("push_guides fallo: " + r3.error);

    var r4 = OvertruchoJSON.parse(OvertruchoAE.receiveTransfer(${JSON.stringify(JSON.stringify(pushSwatchesPayload))}));
    if (!r4.ok) throw new Error("push_swatches fallo: " + r4.error);

    if (app.project.numItems !== 1) {
      throw new Error("Quedaron items importados sin limpiar en app.project: " + app.project.numItems);
    }

    var comp = app.project.activeItem;

    // 1. RectParam
    var rectLayer = comp.layer("RectParam");
    var rectProp = findPropDeep(rectLayer.property("ADBE Root Vectors Group"), "ADBE Vector Shape - Rect");
    if (!rectProp) throw new Error("Falta ADBE Vector Shape - Rect en RectParam");
    var rSize = rectProp.property("ADBE Vector Rect Size").value;
    var rRound = rectProp.property("ADBE Vector Rect Roundness").value;
    if (Math.abs(rSize[0] - 300) > 0.1 || Math.abs(rSize[1] - 200) > 0.1 || Math.abs(rRound - 24) > 0.5) {
      throw new Error("RectParam valores incorrectos: " + rSize + ", roundness=" + rRound);
    }

    // 2. EllipseParam
    var ellLayer = comp.layer("EllipseParam");
    var ellProp = findPropDeep(ellLayer.property("ADBE Root Vectors Group"), "ADBE Vector Shape - Ellipse");
    if (!ellProp) throw new Error("Falta ADBE Vector Shape - Ellipse en EllipseParam");
    var eSize = ellProp.property("ADBE Vector Ellipse Size").value;
    if (Math.abs(eSize[0] - 240) > 0.1 || Math.abs(eSize[1] - 160) > 0.1) {
      throw new Error("EllipseParam size incorrecto: " + eSize);
    }

    // 3. GradLinear vs SolidRef parity
    var refLayer = comp.layer("SolidRef");
    var glLayer = comp.layer("GradLinear");
    var glFill = findPropDeep(glLayer.property("ADBE Root Vectors Group"), "ADBE Vector Graphic - G-Fill");
    if (!glFill) throw new Error("Falta G-Fill en GradLinear");
    if (glFill.property("ADBE Vector Grad Type").value !== 1) throw new Error("GradLinear no es tipo 1");
    if (glFill.property("ADBE Vector Grad Colors").numKeys !== 0) throw new Error("GradLinear conservo keyframe en Grad Colors");

    var refTr = refLayer.property("ADBE Transform Group");
    var glTr = glLayer.property("ADBE Transform Group");
    var refPos = refTr.property("ADBE Position").value;
    var glPos = glTr.property("ADBE Position").value;
    var refAnch = refTr.property("ADBE Anchor Point").value;
    var glAnch = glTr.property("ADBE Anchor Point").value;
    var refScale = refTr.property("ADBE Scale").value;
    var glScale = glTr.property("ADBE Scale").value;
    var refRect = refLayer.sourceRectAtTime(comp.time, false);
    var glRect = glLayer.sourceRectAtTime(comp.time, false);

    if (Math.abs(refPos[0] - glPos[0]) > 0.01 || Math.abs(refPos[1] - glPos[1]) > 0.01 || Math.abs(glPos[0] - 250) > 0.01 || Math.abs(glPos[1] - 500) > 0.01) {
      throw new Error("GradLinear Position no coincide con SolidRef: ref=" + refPos + " grad=" + glPos);
    }
    if (Math.abs(refAnch[0] - glAnch[0]) > 0.01 || Math.abs(refAnch[1] - glAnch[1]) > 0.01) {
      throw new Error("GradLinear Anchor Point no coincide con SolidRef: ref=" + refAnch + " grad=" + glAnch);
    }
    if (Math.abs(glScale[0] - 100) > 0.01 || Math.abs(glScale[1] - 100) > 0.01 || Math.abs(refScale[0] - 100) > 0.01) {
      throw new Error("Scale inesperado: ref=" + refScale + " grad=" + glScale);
    }
    if (Math.abs(refRect.left - glRect.left) > 0.01 || Math.abs(refRect.top - glRect.top) > 0.01 || Math.abs(glRect.width - 300) > 0.01 || Math.abs(glRect.height - 200) > 0.01) {
      throw new Error("GradLinear sourceRectAtTime no coincide: ref=" + [refRect.left, refRect.top, refRect.width, refRect.height] + " grad=" + [glRect.left, glRect.top, glRect.width, glRect.height]);
    }
    if (Math.abs(glLayer.outPoint - comp.duration) > 0.01) {
      throw new Error("GradLinear outPoint (" + glLayer.outPoint + ") != comp.duration (" + comp.duration + ")");
    }

    // 4. GradRadial
    var grLayer = comp.layer("GradRadial");
    var grFill = findPropDeep(grLayer.property("ADBE Root Vectors Group"), "ADBE Vector Graphic - G-Fill");
    if (!grFill) throw new Error("Falta G-Fill en GradRadial");
    if (grFill.property("ADBE Vector Grad Type").value !== 2) throw new Error("GradRadial no es tipo 2");

    // 5. InsideStroke
    var inLayer = comp.layer("InsideStroke");
    var offProp = findPropDeep(inLayer.property("ADBE Root Vectors Group"), "ADBE Vector Filter - Offset");
    if (!offProp) throw new Error("Falta ADBE Vector Filter - Offset en InsideStroke");
    var offAmt = offProp.property("ADBE Vector Offset Amount").value;
    if (Math.abs(offAmt - (-6)) > 0.01) throw new Error("Offset Amount esperado -6, obtenido " + offAmt);

    // 6. ClipGroup Track Matte + BlendMode
    var clipLayer = comp.layer("ClipGroup");
    var matteLayer = comp.layer("ClipGroup [Matte]");
    if (!clipLayer || !matteLayer) throw new Error("Faltan capas de ClipGroup");
    if (clipLayer.trackMatteType !== TrackMatteType.ALPHA) throw new Error("TrackMatteType no es ALPHA");
    if (clipLayer.trackMatteLayer !== matteLayer) throw new Error("trackMatteLayer no apunta a matteLayer");
    if (matteLayer.enabled !== false) throw new Error("matteLayer deberia estar deshabilitado");
    if (matteLayer.parent !== clipLayer) throw new Error("matteLayer no esta emparentada con clipLayer");
    if (clipLayer.blendingMode !== BlendingMode.MULTIPLY) throw new Error("BlendingMode no es MULTIPLY");

    // 7. Guides
    if (!comp.guides || comp.guides.length < 2) {
      throw new Error("Se esperaban al menos 2 guias, hay " + (comp.guides ? comp.guides.length : 0));
    }

    // 8. Swatches
    var swLayer = comp.layer("Overtrucho Swatches");
    if (!swLayer || swLayer.guideLayer !== true) throw new Error("Falta capa guia Overtrucho Swatches");
    var effParade = swLayer.property("ADBE Effect Parade");
    if (effParade.numProperties !== 3) throw new Error("Se esperaban 3 Color Controls, hay " + effParade.numProperties);
    var sw1Color = effParade.property(1).property("ADBE Color Control-0001").value;
    if (Math.abs(sw1Color[0] - 1) > 0.01 || Math.abs(sw1Color[1] - 0.35) > 0.01) {
      throw new Error("Color del swatch 1 incorrecto: " + sw1Color);
    }

    report = {
      STATUS: "OK",
      projectItems: app.project.numItems,
      numLayers: comp.numLayers,
      guidesCount: comp.guides.length,
      swatchesCount: effParade.numProperties,
      rectSize: [rSize[0], rSize[1]],
      rectRoundness: rRound,
      ellipseSize: [eSize[0], eSize[1]],
      insideOffset: offAmt,
      clipBlendMultiply: clipLayer.blendingMode === BlendingMode.MULTIPLY,
      clipAlphaMatte: clipLayer.trackMatteType === TrackMatteType.ALPHA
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

console.log("Lanzando After Effects 2027 headless para Fase 2...");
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
  if (gradAepxPath && fs.existsSync(gradAepxPath)) {
    try { fs.unlinkSync(gradAepxPath); } catch {}
  }
  if (!fs.existsSync(resultPath)) {
    console.error(`AfterFX terminó (code=${code}, timedOut=${timedOut}) sin escribir ${resultPath}`);
    process.exit(1);
  }
  const parsed = JSON.parse(fs.readFileSync(resultPath, "utf8"));
  console.log("Resultado Fase 2 AE Headless:", JSON.stringify(parsed, null, 2));
  if (parsed.STATUS !== "OK") {
    process.exit(1);
  }
  fs.rmSync(tempDir, { recursive: true, force: true });
  console.log("Verificación Fase 2 AE Headless: OK (temp limpiado).");
});
