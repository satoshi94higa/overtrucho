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
const resultPath = path.join(tempDir, "ae_phase4_result.json").replace(/\\/g, "/");
const AE_EXE = "C:\\Program Files\\Adobe\\Adobe After Effects 2027\\Support Files\\AfterFX.exe";

if (!fs.existsSync(AE_EXE)) {
  console.error(`No se encontró AfterFX.exe en: ${AE_EXE}`);
  process.exit(1);
}

fs.mkdirSync(tempDir, { recursive: true });
if (fs.existsSync(resultPath)) {
  fs.unlinkSync(resultPath);
}

function makeRectPath(x0, y0, w, h) {
  return {
    vertices: [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]],
    inTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
    outTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
    closed: true
  };
}

function makeRoundedRectPath(x0, y0, w, h, r) {
  const x1 = x0 + w;
  const y1 = y0 + h;
  const kr = r * 0.55228;
  return {
    vertices: [
      [x0 + r, y0], [x1 - r, y0],
      [x1, y0 + r], [x1, y1 - r],
      [x1 - r, y1], [x0 + r, y1],
      [x0, y1 - r], [x0, y0 + r]
    ],
    inTangents: [[-kr, 0], [0, 0], [0, -kr], [0, 0], [kr, 0], [0, 0], [0, kr], [0, 0]],
    outTangents: [[0, 0], [kr, 0], [0, 0], [0, kr], [0, 0], [-kr, 0], [0, 0], [0, -kr]],
    closed: true
  };
}

const createCompPayload = {
  version: 1,
  sourceApp: "ILST",
  action: "create_comp",
  artboard: { name: "OvertruchoPhase4Comp", width: 1080, height: 1080 }
};

const initialPushPayload = {
  version: 1,
  sourceApp: "ILST",
  action: "push_artwork",
  artboard: { name: "OvertruchoPhase4Comp", width: 1080, height: 1080 },
  options: { splitShapes: true, centerAnchor: true, detectParametric: true, updateMode: false },
  nodes: [
    {
      type: "shape",
      id: "n1",
      otId: "ot_rect_1",
      name: "RectUpdate",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      path: makeRectPath(100, 100, 200, 100),
      fills: [{ type: "solid", color: [1, 0, 0], opacity: 100 }],
      strokes: []
    },
    {
      type: "text",
      id: "n2",
      otId: "ot_text_1",
      name: "TextUpdate",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      textKind: "point",
      contents: "Antes",
      anchor: [200, 300],
      rotation: 0,
      scale: [100, 100],
      baseStyle: {
        font: "ArialMT",
        fontSize: 48,
        applyFill: true,
        fillColor: [1, 0, 0],
        applyStroke: false,
        tracking: 0,
        autoLeading: true,
        justification: "left"
      },
      runs: []
    }
  ]
};

const updatedPushPayload = {
  version: 1,
  sourceApp: "ILST",
  action: "push_artwork",
  artboard: { name: "OvertruchoPhase4Comp", width: 1080, height: 1080 },
  options: { splitShapes: true, centerAnchor: true, detectParametric: true, updateMode: true },
  nodes: [
    {
      type: "shape",
      id: "n1_u",
      otId: "ot_rect_1",
      name: "RectUpdate",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      path: makeRoundedRectPath(100, 100, 320, 140, 16),
      fills: [{ type: "solid", color: [0, 0.2, 1], opacity: 100 }],
      strokes: []
    },
    {
      type: "text",
      id: "n2_u",
      otId: "ot_text_1",
      name: "TextUpdate",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      textKind: "point",
      contents: "Despues",
      anchor: [200, 300],
      rotation: 0,
      scale: [100, 100],
      baseStyle: {
        font: "ArialMT",
        fontSize: 56,
        applyFill: true,
        fillColor: [0.1, 0.9, 0.2],
        applyStroke: false,
        tracking: 0,
        autoLeading: true,
        justification: "left"
      },
      runs: []
    }
  ]
};

enrichNodesWithParametric(initialPushPayload.nodes);
enrichNodesWithParametric(updatedPushPayload.nodes);

const selectionFallbackPayload = {
  version: 1,
  sourceApp: "ILST",
  action: "push_artwork",
  artboard: { name: "OvertruchoPhase4Comp", width: 1080, height: 1080 },
  options: { splitShapes: true, centerAnchor: true, detectParametric: true, updateMode: true },
  nodes: [
    {
      type: "shape",
      id: "n1_sel",
      otId: "ot_rect_sel_new",
      name: "OtraCapaSinMismoNombre",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      path: makeRoundedRectPath(120, 120, 400, 180, 24),
      fills: [{ type: "solid", color: [1, 0.5, 0], opacity: 100 }],
      strokes: []
    }
  ]
};
enrichNodesWithParametric(selectionFallbackPayload.nodes);

const polygonBezierPayload = {
  version: 1,
  sourceApp: "ILST",
  action: "push_artwork",
  artboard: { name: "OvertruchoPhase4Comp", width: 1080, height: 1080 },
  options: { splitShapes: true, centerAnchor: true, detectParametric: true, updateMode: true },
  nodes: [
    {
      type: "shape",
      id: "n1_poly",
      otId: "ot_rect_sel_new",
      name: "RectUpdate",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      path: {
        vertices: [[200, 100], [320, 180], [270, 300], [130, 300], [80, 180]],
        inTangents: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]],
        outTangents: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]],
        closed: true
      },
      fills: [{ type: "solid", color: [0.6, 0.2, 0.9], opacity: 100 }],
      strokes: []
    }
  ]
};
enrichNodesWithParametric(polygonBezierPayload.nodes);

const groupInitialPayload = {
  version: 1,
  sourceApp: "ILST",
  action: "push_artwork",
  artboard: { name: "OvertruchoPhase4Comp", width: 1080, height: 1080 },
  options: { splitShapes: true, centerAnchor: true, detectParametric: true, updateMode: false },
  nodes: [
    {
      type: "group",
      id: "g1",
      otId: "ot_grp_1",
      name: "MiGrupo",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      clipped: false,
      children: [
        {
          type: "shape",
          id: "g1_a",
          otId: "ot_grp_1a",
          name: "SubA",
          visible: true,
          opacity: 100,
          blendMode: "normal",
          path: makeRectPath(400, 400, 120, 120),
          fills: [{ type: "solid", color: [1, 1, 0], opacity: 100 }],
          strokes: []
        },
        {
          type: "shape",
          id: "g1_b",
          otId: "ot_grp_1b",
          name: "SubB",
          visible: true,
          opacity: 100,
          blendMode: "normal",
          path: makeRectPath(460, 460, 80, 80),
          fills: [{ type: "solid", color: [0, 1, 1], opacity: 100 }],
          strokes: []
        }
      ]
    }
  ]
};
enrichNodesWithParametric(groupInitialPayload.nodes);

const groupUpdatedPayload = {
  version: 1,
  sourceApp: "ILST",
  action: "push_artwork",
  artboard: { name: "OvertruchoPhase4Comp", width: 1080, height: 1080 },
  options: { splitShapes: true, centerAnchor: true, detectParametric: true, updateMode: true },
  nodes: [
    {
      type: "group",
      id: "g1_u",
      otId: "ot_grp_new_id",
      name: "MiGrupo",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      clipped: false,
      children: [
        {
          type: "shape",
          id: "g1_au",
          otId: "ot_grp_1au",
          name: "SubA",
          visible: true,
          opacity: 100,
          blendMode: "normal",
          path: makeRoundedRectPath(400, 400, 180, 140, 20),
          fills: [{ type: "solid", color: [1, 0, 1], opacity: 100 }],
          strokes: []
        }
      ]
    }
  ]
};
enrichNodesWithParametric(groupUpdatedPayload.nodes);

const clippedInitialPayload = {
  version: 1,
  sourceApp: "ILST",
  action: "push_artwork",
  artboard: { name: "OvertruchoPhase4Comp", width: 1080, height: 1080 },
  options: { splitShapes: true, centerAnchor: true, detectParametric: true, updateMode: false },
  nodes: [
    {
      type: "group",
      id: "cg1",
      otId: "ot_clip_1",
      name: "ClipGrupo",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      clipped: true,
      children: [
        {
          type: "shape",
          id: "cg_mask",
          otId: "ot_clip_mask",
          name: "Mask",
          visible: true,
          opacity: 100,
          blendMode: "normal",
          isClippingMask: true,
          path: makeRectPath(600, 600, 200, 200),
          fills: [],
          strokes: []
        },
        {
          type: "shape",
          id: "cg_body",
          otId: "ot_clip_body",
          name: "Body",
          visible: true,
          opacity: 100,
          blendMode: "normal",
          path: makeRectPath(550, 550, 300, 300),
          fills: [{ type: "solid", color: [0.2, 0.8, 0.4], opacity: 100 }],
          strokes: []
        }
      ]
    }
  ]
};
enrichNodesWithParametric(clippedInitialPayload.nodes);

const clippedUpdatedPayload = {
  version: 1,
  sourceApp: "ILST",
  action: "push_artwork",
  artboard: { name: "OvertruchoPhase4Comp", width: 1080, height: 1080 },
  options: { splitShapes: true, centerAnchor: true, detectParametric: true, updateMode: true },
  nodes: [
    {
      type: "group",
      id: "cg1_u",
      otId: "ot_clip_1",
      name: "ClipGrupo",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      clipped: true,
      children: [
        {
          type: "shape",
          id: "cg_mask_u",
          otId: "ot_clip_mask_u",
          name: "Mask",
          visible: true,
          opacity: 100,
          blendMode: "normal",
          isClippingMask: true,
          path: makeRoundedRectPath(600, 600, 260, 260, 30),
          fills: [],
          strokes: []
        },
        {
          type: "shape",
          id: "cg_body_u",
          otId: "ot_clip_body_u",
          name: "Body",
          visible: true,
          opacity: 100,
          blendMode: "normal",
          path: makeRectPath(550, 550, 320, 320),
          fills: [{ type: "solid", color: [0.9, 0.3, 0.1], opacity: 100 }],
          strokes: []
        }
      ]
    }
  ]
};
enrichNodesWithParametric(clippedUpdatedPayload.nodes);

const multiSelInitPayload = {
  version: 1,
  sourceApp: "ILST",
  action: "push_artwork",
  artboard: { name: "OvertruchoPhase4Comp", width: 1080, height: 1080 },
  options: { splitShapes: true, centerAnchor: true, detectParametric: true, updateMode: false },
  nodes: [
    {
      type: "shape",
      id: "ms1",
      otId: "ot_ms1",
      name: "OrigA",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      path: makeRectPath(100, 700, 120, 80),
      fills: [{ type: "solid", color: [0.8, 0.2, 0.2], opacity: 100 }],
      strokes: []
    },
    {
      type: "shape",
      id: "ms2",
      otId: "ot_ms2",
      name: "OrigB",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      path: makeRectPath(300, 700, 120, 80),
      fills: [{ type: "solid", color: [0.2, 0.8, 0.2], opacity: 100 }],
      strokes: []
    }
  ]
};
enrichNodesWithParametric(multiSelInitPayload.nodes);

const multiSelUpdPayload = {
  version: 1,
  sourceApp: "ILST",
  action: "push_artwork",
  artboard: { name: "OvertruchoPhase4Comp", width: 1080, height: 1080 },
  options: { splitShapes: true, centerAnchor: true, detectParametric: true, updateMode: true },
  nodes: [
    {
      type: "shape",
      id: "ms1_u",
      otId: "ot_ms1_new",
      name: "NuevoA",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      path: makeRoundedRectPath(100, 700, 160, 90, 14),
      fills: [{ type: "solid", color: [0.1, 0.5, 0.9], opacity: 100 }],
      strokes: []
    },
    {
      type: "shape",
      id: "ms2_u",
      otId: "ot_ms2_new",
      name: "NuevoB",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      path: makeRoundedRectPath(300, 700, 160, 90, 14),
      fills: [{ type: "solid", color: [0.9, 0.5, 0.1], opacity: 100 }],
      strokes: []
    }
  ]
};
enrichNodesWithParametric(multiSelUpdPayload.nodes);

const gradUpdatePayload = {
  version: 1,
  sourceApp: "ILST",
  action: "push_artwork",
  artboard: { name: "OvertruchoPhase4Comp", width: 1080, height: 1080 },
  options: { splitShapes: true, centerAnchor: true, detectParametric: true, updateMode: true },
  nodes: [
    {
      type: "shape",
      id: "gr1_u",
      otId: "ot_grad_new",
      name: "ConDegradado",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      path: makeRectPath(600, 800, 220, 100),
      fills: [
        {
          type: "gradient",
          gradientType: "linear",
          opacity: 100,
          startPoint: [600, 850],
          endPoint: [820, 850],
          stops: [
            { color: [1, 0, 0], opacity: 100, offset: 0, midPoint: 0.5 },
            { color: [0, 0, 1], opacity: 100, offset: 1, midPoint: 0.5 }
          ]
        }
      ],
      strokes: []
    }
  ]
};
enrichNodesWithParametric(gradUpdatePayload.nodes);
prepareTransferGradients(gradUpdatePayload);

const verifyJsxPath = path.join(tempDir, "run_verify_phase4.jsx").replace(/\\/g, "/");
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

    var r2 = OvertruchoJSON.parse(OvertruchoAE.receiveTransfer(${JSON.stringify(JSON.stringify(initialPushPayload))}));
    if (!r2.ok) throw new Error("initial push fallo: " + r2.error);

    var comp = app.project.activeItem;
    var rectLayer = comp.layer("RectUpdate");
    var textLayer = comp.layer("TextUpdate");
    if (!rectLayer || !textLayer) throw new Error("Faltan capas iniciales");

    // Animar Position en ambas capas
    var rPosProp = rectLayer.property("ADBE Transform Group").property("ADBE Position");
    rPosProp.setValueAtTime(0, [200, 200]);
    rPosProp.setValueAtTime(2, [800, 600]);

    var tPosProp = textLayer.property("ADBE Transform Group").property("ADBE Position");
    tPosProp.setValueAtTime(0, [200, 200]);
    tPosProp.setValueAtTime(2, [800, 600]);

    // Test 1: Update Mode
    var rUpd = OvertruchoJSON.parse(OvertruchoAE.receiveTransfer(${JSON.stringify(JSON.stringify(updatedPushPayload))}));
    if (!rUpd.ok) throw new Error("update push fallo: " + rUpd.error);
    if (rUpd.layersUpdated !== 2 || rUpd.layersCreated !== 0) {
      throw new Error("Esperado 2 actualizadas y 0 creadas, obtenido: " + OvertruchoJSON.stringify(rUpd));
    }
    if (comp.numLayers !== 2) throw new Error("Se duplicaron capas en Update Mode: " + comp.numLayers);

    // Verificar keyframes intactos
    if (rPosProp.numKeys !== 2 || tPosProp.numKeys !== 2) {
      throw new Error("Se perdieron keyframes de Position en Update Mode");
    }
    var k0 = rPosProp.keyValue(1);
    var k1 = rPosProp.keyValue(2);
    if (Math.abs(k0[0] - 200) > 0.1 || Math.abs(k1[0] - 800) > 0.1) {
      throw new Error("Valores de keyframes alterados: " + k0 + " / " + k1);
    }

    // Verificar contenido actualizado
    var rProp = findPropDeep(rectLayer.property("ADBE Root Vectors Group"), "ADBE Vector Shape - Rect");
    var fProp = findPropDeep(rectLayer.property("ADBE Root Vectors Group"), "ADBE Vector Graphic - Fill");
    var newSize = rProp.property("ADBE Vector Rect Size").value;
    var newRound = rProp.property("ADBE Vector Rect Roundness").value;
    var newColor = fProp.property("ADBE Vector Fill Color").value;
    if (Math.abs(newSize[0] - 320) > 0.1 || Math.abs(newSize[1] - 140) > 0.1 || Math.abs(newRound - 16) > 0.1) {
      throw new Error("RectUpdate no actualizo geometria: " + newSize + " r=" + newRound);
    }
    if (Math.abs(newColor[2] - 1) > 0.05 || newColor[0] > 0.1) {
      throw new Error("RectUpdate no actualizo color a azul: " + newColor);
    }

    var tdUpd = textLayer.property("ADBE Text Properties").property("ADBE Text Document").value;
    if (tdUpd.text !== "Despues") throw new Error("TextUpdate no actualizo texto: " + tdUpd.text);
    if (Math.abs(tdUpd.fillColor[1] - 0.9) > 0.05) throw new Error("TextUpdate no actualizo color verde: " + tdUpd.fillColor);

    // Test 2: Pull (AE -> IR) en t = 0 con updateMode
    comp.time = 0;
    rectLayer.selected = true;
    textLayer.selected = true;
    var pullRes = OvertruchoJSON.parse(OvertruchoAE.extractSelection(OvertruchoJSON.stringify({ updateMode: true })));
    if (!pullRes.ok) throw new Error("extractSelection fallo: " + pullRes.error);
    var pullPayload = pullRes.payload;
    if (pullPayload.sourceApp !== "AEFT" || pullPayload.nodes.length !== 2) {
      throw new Error("pullPayload invalido: " + OvertruchoJSON.stringify(pullRes));
    }
    if (!pullPayload.options || pullPayload.options.updateMode !== true) {
      throw new Error("pullPayload deberia incluir options.updateMode === true");
    }

    var pulledShape = pullPayload.nodes[0];
    var pulledText = pullPayload.nodes[1];
    if (pulledShape.otId !== "ot_rect_1" || pulledText.otId !== "ot_text_1") {
      throw new Error("extractSelection no preservo otId: " + pulledShape.otId + " / " + pulledText.otId);
    }
    if (!pulledText.visualBounds || pulledText.visualBounds.width <= 0) {
      throw new Error("pulledText deberia incluir visualBounds");
    }
    if (pulledShape.type !== "shape" || !pulledShape.path || pulledShape.path.vertices.length !== 8) {
      throw new Error("PulledShape deberia tener 8 vertices (rounded rect): " + OvertruchoJSON.stringify(pulledShape));
    }
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, vi, pt;
    for (vi = 0; vi < pulledShape.path.vertices.length; vi += 1) {
      pt = pulledShape.path.vertices[vi];
      if (pt[0] < minX) minX = pt[0];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[1] > maxY) maxY = pt[1];
    }
    var pulledCx = (minX + maxX) / 2;
    var pulledCy = (minY + maxY) / 2;
    var pulledW = maxX - minX;
    var pulledH = maxY - minY;
    if (Math.abs(pulledCx - 200) > 1 || Math.abs(pulledCy - 200) > 1 || Math.abs(pulledW - 320) > 1 || Math.abs(pulledH - 140) > 1) {
      throw new Error("Bounds de pulledShape incorrectos: cx=" + pulledCx + " cy=" + pulledCy + " w=" + pulledW + " h=" + pulledH);
    }
    if (pulledText.type !== "text" || pulledText.contents !== "Despues") {
      throw new Error("pulledText invalido: " + OvertruchoJSON.stringify(pulledText));
    }

    // Test 3: Comp -> Artboard
    var abRes = OvertruchoJSON.parse(OvertruchoAE.extractCompForArtboard());
    if (!abRes.ok || abRes.payload.action !== "create_artboard" || abRes.payload.artboard.width !== 1080) {
      throw new Error("extractCompForArtboard fallo: " + OvertruchoJSON.stringify(abRes));
    }

    // Test 4: Selection fallback (sin otId en comment)
    rectLayer.comment = "";
    rectLayer.selected = true;
    textLayer.selected = false;
    var rSelUpd = OvertruchoJSON.parse(OvertruchoAE.receiveTransfer(${JSON.stringify(JSON.stringify(selectionFallbackPayload))}));
    if (!rSelUpd.ok || rSelUpd.layersUpdated !== 1 || rSelUpd.layersCreated !== 0 || comp.numLayers !== 2) {
      throw new Error("Selection fallback fallo: " + OvertruchoJSON.stringify(rSelUpd) + " layers=" + comp.numLayers);
    }
    if (rPosProp.numKeys !== 2) {
      throw new Error("Selection fallback perdio keyframes de Position");
    }
    if (String(rectLayer.comment).indexOf("[otId:ot_rect_sel_new]") === -1) {
      throw new Error("Selection fallback no re-etiqueto comment: " + rectLayer.comment);
    }

    // Test 5: Parametric -> Bezier conversion en Update Mode (preservando Trim Paths, Fill Color y Vector Group Scale keyframes)
    var rFirstGrp = findPropDeep(rectLayer.property("ADBE Root Vectors Group"), "ADBE Vector Group");
    var rVg = rFirstGrp.property("ADBE Vectors Group");
    var rTrim = rVg.addProperty("ADBE Vector Filter - Trim");
    var rTrimEnd = rTrim.property("ADBE Vector Trim End");
    rTrimEnd.setValueAtTime(0, 0);
    rTrimEnd.setValueAtTime(1, 100);
    var rFillProp = findPropDeep(rectLayer.property("ADBE Root Vectors Group"), "ADBE Vector Graphic - Fill");
    var rFillColorProp = rFillProp.property("ADBE Vector Fill Color");
    rFillColorProp.setValueAtTime(0, [1, 0, 0, 1]);
    rFillColorProp.setValueAtTime(1, [0, 1, 0, 1]);
    var rVecScaleProp = rFirstGrp.property("ADBE Vector Transform Group").property("ADBE Vector Scale");
    rVecScaleProp.setValueAtTime(0, [100, 100]);
    rVecScaleProp.setValueAtTime(1, [120, 120]);

    var rPolyUpd = OvertruchoJSON.parse(OvertruchoAE.receiveTransfer(${JSON.stringify(JSON.stringify(polygonBezierPayload))}));
    if (!rPolyUpd.ok || rPolyUpd.layersUpdated !== 1 || rPolyUpd.layersCreated !== 0 || comp.numLayers !== 2) {
      throw new Error("Parametric->Bezier conversion fallo: " + OvertruchoJSON.stringify(rPolyUpd) + " layers=" + comp.numLayers);
    }
    if (rPosProp.numKeys !== 2) {
      throw new Error("Parametric->Bezier perdio keyframes de Position");
    }
    var polyGroupProp = findPropDeep(rectLayer.property("ADBE Root Vectors Group"), "ADBE Vector Shape - Group");
    if (!polyGroupProp) {
      throw new Error("Parametric->Bezier no creo ADBE Vector Shape - Group");
    }
    var trimAfter = findPropDeep(rectLayer.property("ADBE Root Vectors Group"), "ADBE Vector Filter - Trim");
    if (!trimAfter || trimAfter.property("ADBE Vector Trim End").numKeys !== 2) {
      throw new Error("Parametric->Bezier perdio Trim Paths o sus keyframes");
    }
    var fillAfter = findPropDeep(rectLayer.property("ADBE Root Vectors Group"), "ADBE Vector Graphic - Fill");
    if (!fillAfter || fillAfter.property("ADBE Vector Fill Color").numKeys !== 2) {
      throw new Error("Parametric->Bezier perdio keyframes de Fill Color");
    }
    var vecScaleAfter = findPropDeep(rectLayer.property("ADBE Root Vectors Group"), "ADBE Vector Group").property("ADBE Vector Transform Group").property("ADBE Vector Scale");
    if (vecScaleAfter.numKeys !== 2) {
      throw new Error("Parametric->Bezier perdio keyframes de Vector Scale");
    }

    // Test 6: GroupItem name fallback (sin otId, deseleccionado, Scale keyframes)
    var rGrpInit = OvertruchoJSON.parse(OvertruchoAE.receiveTransfer(${JSON.stringify(JSON.stringify(groupInitialPayload))}));
    if (!rGrpInit.ok || rGrpInit.layersCreated !== 1) {
      throw new Error("Group initial push fallo: " + OvertruchoJSON.stringify(rGrpInit));
    }
    var grpLayer = comp.layer("MiGrupo");
    if (!grpLayer) throw new Error("Falta capa MiGrupo");
    var gScaleProp = grpLayer.property("ADBE Transform Group").property("ADBE Scale");
    gScaleProp.setValueAtTime(0, [100, 100]);
    gScaleProp.setValueAtTime(1, [140, 140]);
    grpLayer.comment = "";
    rectLayer.selected = false;
    textLayer.selected = false;
    grpLayer.selected = false;
    var layersBeforeGrpUpd = comp.numLayers;

    var rGrpUpd = OvertruchoJSON.parse(OvertruchoAE.receiveTransfer(${JSON.stringify(JSON.stringify(groupUpdatedPayload))}));
    if (!rGrpUpd.ok || rGrpUpd.layersUpdated !== 1 || rGrpUpd.layersCreated !== 0 || comp.numLayers !== layersBeforeGrpUpd) {
      throw new Error("Group name fallback fallo: " + OvertruchoJSON.stringify(rGrpUpd) + " layers=" + comp.numLayers);
    }
    if (gScaleProp.numKeys !== 2) {
      throw new Error("Group update perdio keyframes de Scale");
    }

    // Test 7: Clipped group update (preserva Position keyframes y matteLayer.parent === contentLayer)
    var rClipInit = OvertruchoJSON.parse(OvertruchoAE.receiveTransfer(${JSON.stringify(JSON.stringify(clippedInitialPayload))}));
    if (!rClipInit.ok || rClipInit.layersCreated !== 2) {
      throw new Error("Clipped group initial fallo: " + OvertruchoJSON.stringify(rClipInit));
    }
    var clipContent = comp.layer("ClipGrupo");
    var clipMatte = comp.layer("ClipGrupo [Matte]");
    if (!clipContent || !clipMatte) throw new Error("Faltan capas de ClipGrupo");
    var cPosProp = clipContent.property("ADBE Transform Group").property("ADBE Position");
    cPosProp.setValueAtTime(0, [500, 500]);
    cPosProp.setValueAtTime(2, [700, 700]);
    var layersBeforeClipUpd = comp.numLayers;

    var rClipUpd = OvertruchoJSON.parse(OvertruchoAE.receiveTransfer(${JSON.stringify(JSON.stringify(clippedUpdatedPayload))}));
    if (!rClipUpd.ok || rClipUpd.layersUpdated !== 1 || rClipUpd.layersCreated !== 0 || comp.numLayers !== layersBeforeClipUpd) {
      throw new Error("Clipped group update fallo: " + OvertruchoJSON.stringify(rClipUpd) + " layers=" + comp.numLayers);
    }
    if (cPosProp.numKeys !== 2) {
      throw new Error("Clipped group update perdio keyframes de Position");
    }
    if (clipMatte.parent !== clipContent) {
      throw new Error("Clipped group update rompio matteLayer.parent === contentLayer");
    }

    // Test 8: Multi-layer 1-a-1 selection fallback con capas renombradas y sin otId
    var rMsInit = OvertruchoJSON.parse(OvertruchoAE.receiveTransfer(${JSON.stringify(JSON.stringify(multiSelInitPayload))}));
    if (!rMsInit.ok || rMsInit.layersCreated !== 2) {
      throw new Error("Multi-sel init fallo: " + OvertruchoJSON.stringify(rMsInit));
    }
    var layerA = comp.layer("OrigA");
    var layerB = comp.layer("OrigB");
    layerA.name = "AnimA";
    layerB.name = "AnimB";
    layerA.comment = "";
    layerB.comment = "";
    var aPos = layerA.property("ADBE Transform Group").property("ADBE Position");
    var bPos = layerB.property("ADBE Transform Group").property("ADBE Position");
    aPos.setValueAtTime(0, [160, 740]);
    aPos.setValueAtTime(1, [260, 740]);
    bPos.setValueAtTime(0, [360, 740]);
    bPos.setValueAtTime(1, [460, 740]);
    for (var sIdx = 1; sIdx <= comp.numLayers; sIdx += 1) {
      comp.layer(sIdx).selected = false;
    }
    layerA.selected = true;
    layerB.selected = true;
    var layersBeforeMs = comp.numLayers;

    var rMsUpd = OvertruchoJSON.parse(OvertruchoAE.receiveTransfer(${JSON.stringify(JSON.stringify(multiSelUpdPayload))}));
    if (!rMsUpd.ok || rMsUpd.layersUpdated !== 2 || rMsUpd.layersCreated !== 0 || comp.numLayers !== layersBeforeMs) {
      throw new Error("Multi-sel 1:1 fallback fallo: " + OvertruchoJSON.stringify(rMsUpd) + " layers=" + comp.numLayers);
    }
    if (aPos.numKeys !== 2 || bPos.numKeys !== 2) {
      throw new Error("Multi-sel 1:1 perdio keyframes");
    }

    // Test 9: Gradient shape update cuando hay seleccion previa en AE (poolLayer no debe robar la seleccion)
    for (var sIdx2 = 1; sIdx2 <= comp.numLayers; sIdx2 += 1) {
      comp.layer(sIdx2).selected = false;
    }
    layerA.selected = true;
    layerA.comment = "";
    var layersBeforeGrad = comp.numLayers;
    var rGradUpd = OvertruchoJSON.parse(OvertruchoAE.receiveTransfer(${JSON.stringify(JSON.stringify(gradUpdatePayload))}));
    if (!rGradUpd.ok || rGradUpd.layersUpdated !== 1 || rGradUpd.layersCreated !== 0 || comp.numLayers !== layersBeforeGrad) {
      throw new Error("Gradient update con seleccion previa fallo: " + OvertruchoJSON.stringify(rGradUpd) + " layers=" + comp.numLayers);
    }
    if (aPos.numKeys !== 2) {
      throw new Error("Gradient update perdio keyframes");
    }

    report = {
      STATUS: "OK",
      layersUpdated: rUpd.layersUpdated,
      layersCreated: rUpd.layersCreated,
      compLayers: comp.numLayers,
      rectKeyframes: rPosProp.numKeys,
      textKeyframes: tPosProp.numKeys,
      trimEndKeyframes: trimAfter.property("ADBE Vector Trim End").numKeys,
      fillColorKeyframes: fillAfter.property("ADBE Vector Fill Color").numKeys,
      vecScaleKeyframes: vecScaleAfter.numKeys,
      selectionFallbackUpdated: rSelUpd.layersUpdated,
      polyBezierUpdated: rPolyUpd.layersUpdated,
      multiSelUpdated: rMsUpd.layersUpdated,
      gradSelUpdated: rGradUpd.layersUpdated,
      groupScaleKeyframes: gScaleProp.numKeys,
      groupFallbackUpdated: rGrpUpd.layersUpdated,
      clipPosKeyframes: cPosProp.numKeys,
      clipMatteParentOk: clipMatte.parent === clipContent,
      pulledNodes: pullPayload.nodes.length,
      pulledShapeCenter: [pulledCx, pulledCy],
      pulledShapeSize: [pulledW, pulledH],
      pulledText: pulledText.contents,
      artboardAction: abRes.payload.action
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

console.log("Lanzando After Effects 2027 headless para Fase 4...");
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
  console.log("Resultado Fase 4 AE Headless:", JSON.stringify(parsed, null, 2));
  if (parsed.STATUS !== "OK") {
    process.exit(1);
  }
  fs.rmSync(tempDir, { recursive: true, force: true });
  console.log("Verificación Fase 4 AE Headless: OK (temp limpiado).");
});
