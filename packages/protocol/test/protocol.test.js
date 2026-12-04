import test from "node:test";
import assert from "node:assert/strict";
import {
  PROTOCOL_VERSION,
  APP_IDS,
  aiPointToArtboard,
  aiHandleToRelativeTangent,
  compPointToAi,
  compTangentToAiHandle,
  cmykToRgb,
  grayToRgb,
  computeNodesBounds,
  validateTransferPayload
} from "../src/index.js";

test("aiPointToArtboard convierte coordenadas de Illustrator (Y arriba) a top-left", () => {
  const artboardRect = [100, 500, 1180, -580]; // 1080x1080
  assert.deepEqual(aiPointToArtboard([100, 500], artboardRect), [0, 0]);
  assert.deepEqual(aiPointToArtboard([640, -40], artboardRect), [540, 540]);
  assert.deepEqual(aiPointToArtboard([1180, -580], artboardRect), [1080, 1080]);
});

test("aiHandleToRelativeTangent invierte el eje Y de la tangente", () => {
  assert.deepEqual(aiHandleToRelativeTangent([100, 200], [150, 260]), [50, -60]);
  assert.deepEqual(aiHandleToRelativeTangent([100, 200], [70, 160]), [-30, 40]);
});

test("cmykToRgb normaliza porcentajes 0..100 a 0..1", () => {
  assert.deepEqual(cmykToRgb(0, 0, 0, 0), [1, 1, 1]);
  assert.deepEqual(cmykToRgb(0, 0, 0, 100), [0, 0, 0]);
  assert.deepEqual(cmykToRgb(0, 100, 100, 0), [1, 0, 0]);
});

test("grayToRgb convierte porcentaje de negro a RGB", () => {
  assert.deepEqual(grayToRgb(0), [1, 1, 1]);
  assert.deepEqual(grayToRgb(100), [0, 0, 0]);
  assert.deepEqual(grayToRgb(50), [0.5, 0.5, 0.5]);
});

test("computeNodesBounds calcula bounds recursivamente", () => {
  const nodes = [
    {
      type: "shape",
      path: { vertices: [[10, 20], [110, 20], [110, 120], [10, 120]] }
    },
    {
      type: "group",
      children: [
        {
          type: "compound",
          paths: [
            { vertices: [[200, 50], [300, 250]] }
          ]
        }
      ]
    }
  ];

  const bounds = computeNodesBounds(nodes);
  assert.deepEqual(bounds, {
    left: 10,
    top: 20,
    right: 300,
    bottom: 250,
    width: 290,
    height: 230,
    centerX: 155,
    centerY: 135
  });
  assert.equal(computeNodesBounds([]), null);
});

test("validateTransferPayload acepta payloads válidos y rechaza inválidos", () => {
  const validPayload = {
    version: PROTOCOL_VERSION,
    sourceApp: APP_IDS.AI,
    action: "push_artwork",
    artboard: { name: "Artboard 1", width: 1080, height: 1080 },
    nodes: []
  };
  assert.deepEqual(validateTransferPayload(validPayload), { valid: true, errors: [] });

  const validComp = {
    version: PROTOCOL_VERSION,
    sourceApp: APP_IDS.AI,
    action: "create_comp",
    artboard: { name: "Artboard 1", width: 1920, height: 1080 }
  };
  assert.deepEqual(validateTransferPayload(validComp), { valid: true, errors: [] });

  const invalid = validateTransferPayload({
    version: 99,
    sourceApp: "FIGMA",
    action: "push_artwork",
    artboard: { width: 0, height: -10 }
  });
  assert.equal(invalid.valid, false);
  assert.equal(invalid.errors.length, 5);

  const validGuides = validateTransferPayload({
    version: PROTOCOL_VERSION,
    sourceApp: APP_IDS.AI,
    action: "push_guides",
    artboard: { name: "Artboard 1", width: 1080, height: 1080 },
    guides: [{ orientation: "horizontal", position: 540 }]
  });
  assert.deepEqual(validGuides, { valid: true, errors: [] });

  const validSwatches = validateTransferPayload({
    version: PROTOCOL_VERSION,
    sourceApp: APP_IDS.AI,
    action: "push_swatches",
    swatches: [{ name: "Coral", color: [1, 0.35, 0.21] }]
  });
  assert.deepEqual(validSwatches, { valid: true, errors: [] });

  const invalidSwatches = validateTransferPayload({
    version: PROTOCOL_VERSION,
    sourceApp: APP_IDS.AI,
    action: "push_swatches"
  });
  assert.equal(invalidSwatches.valid, false);
});

test("computeNodesBounds y validateTransferPayload soportan nodos text y raster", () => {
  const textNode = {
    type: "text",
    id: "t1",
    name: "Titulo",
    textKind: "area",
    contents: "Hola",
    box: { left: 50, top: 60, width: 200, height: 80 }
  };
  const rasterNode = {
    type: "raster",
    id: "r1",
    name: "Foto",
    filePath: "C:/tmp/foto.png",
    bounds: { left: 300, top: 100, width: 120, height: 90 }
  };

  const bounds = computeNodesBounds([textNode, rasterNode]);
  assert.deepEqual(bounds, {
    left: 50,
    top: 60,
    right: 420,
    bottom: 190,
    width: 370,
    height: 130,
    centerX: 235,
    centerY: 125
  });

  const valid = validateTransferPayload({
    version: PROTOCOL_VERSION,
    sourceApp: APP_IDS.AI,
    action: "push_artwork",
    artboard: { name: "AB", width: 1080, height: 1080 },
    nodes: [textNode, rasterNode]
  });
  assert.deepEqual(valid, { valid: true, errors: [] });

  const invalid = validateTransferPayload({
    version: PROTOCOL_VERSION,
    sourceApp: APP_IDS.AI,
    action: "push_artwork",
    artboard: { name: "AB", width: 1080, height: 1080 },
    nodes: [
      { type: "text", contents: 123 },
      { type: "raster", filePath: "", bounds: { width: 0, height: 10 } }
    ]
  });
  assert.equal(invalid.valid, false);
  assert.equal(invalid.errors.length, 3);
});

test("compPointToAi y compTangentToAiHandle son inversas exactas de Ai→Comp", () => {
  const artboardRect = [100, 500, 1180, -580];
  const compPt = aiPointToArtboard([640, -40], artboardRect);
  assert.deepEqual(compPointToAi(compPt, artboardRect), [640, -40]);

  const relTan = aiHandleToRelativeTangent([100, 200], [150, 260]);
  assert.deepEqual(compTangentToAiHandle([100, 200], relTan), [150, 260]);

  const validAb = validateTransferPayload({
    version: PROTOCOL_VERSION,
    sourceApp: APP_IDS.AE,
    action: "create_artboard",
    artboard: { name: "Comp 1", width: 1920, height: 1080 }
  });
  assert.deepEqual(validAb, { valid: true, errors: [] });
});
