"use strict";

var test = require("node:test");
var assert = require("node:assert/strict");
var psIr = require("../lib/ps-ir.js");

test("unitToPx convierte pixels, points a 300 PPI y porcentajes", function () {
  assert.equal(psIr.unitToPx({ _unit: "pixelsUnit", _value: 250 }, 300, 1080), 250);
  // 72 points a 300 PPI = 300 px
  assert.equal(psIr.unitToPx({ _unit: "pointsUnit", _value: 72 }, 300, 1080), 300);
  // 50% de 1080 = 540
  assert.equal(psIr.unitToPx({ _unit: "percentUnit", _value: 50 }, 72, 1080), 540);
  assert.equal(psIr.unitToPx({ _unit: "inchesUnit", _value: 2 }, 300, 1080), 600);
});

test("psColorToRgb normaliza RGB, CMYK y Grayscale", function () {
  var rgb = psIr.psColorToRgb({ red: 255, grain: 127.5, blue: 0 });
  assert.equal(rgb[0], 1);
  assert.ok(Math.abs(rgb[1] - 0.5) < 0.001);
  assert.equal(rgb[2], 0);

  var cmyk = psIr.psColorToRgb({ cyan: 0, magenta: 100, yellowColor: 100, black: 0 });
  assert.deepEqual(cmyk, [1, 0, 0]);

  var gray = psIr.psColorToRgb({ gray: 25 });
  assert.deepEqual(gray, [0.75, 0.75, 0.75]);
});

test("mapPsBlendMode mapea modos de Photoshop a IR v1", function () {
  assert.equal(psIr.mapPsBlendMode({ _enum: "blendMode", _value: "multiply" }), "multiply");
  assert.equal(psIr.mapPsBlendMode({ _enum: "blendMode", _value: "colorDodge" }), "color_dodge");
  assert.equal(psIr.mapPsBlendMode({ _enum: "blendMode", _value: "passThrough" }), "normal");
  assert.equal(psIr.mapPsBlendMode("softLight"), "soft_light");
});

test("extractPathsFromVectorMask convierte 300 PPI pointsUnit y tangentes relativas", function () {
  var docInfo = { docId: "10", width: 1080, height: 1080, resolution: 300 };
  // 24 pts a 300 PPI = 100 px; 48 pts = 200 px
  var pathContents = {
    pathComponents: [
      {
        subpathListKey: [
          {
            closedSubpath: true,
            points: [
              {
                anchor: {
                  horizontal: { _unit: "pointsUnit", _value: 24 },
                  vertical: { _unit: "pointsUnit", _value: 24 }
                }
              },
              {
                anchor: {
                  horizontal: { _unit: "pointsUnit", _value: 72 },
                  vertical: { _unit: "pointsUnit", _value: 24 }
                },
                backwardDirection: {
                  horizontal: { _unit: "pointsUnit", _value: 60 },
                  vertical: { _unit: "pointsUnit", _value: 24 }
                }
              },
              {
                anchor: {
                  horizontal: { _unit: "pointsUnit", _value: 72 },
                  vertical: { _unit: "pointsUnit", _value: 48 }
                }
              }
            ]
          }
        ]
      }
    ]
  };

  var paths = psIr.extractPathsFromVectorMask(pathContents, docInfo, { x: 20, y: 10 });
  assert.equal(paths.length, 1);
  assert.deepEqual(paths[0].vertices[0], [80, 90]);
  assert.deepEqual(paths[0].vertices[1], [280, 90]);
  // backwardDirection 60pt = 250px -> relX = (250 - 20) - (300 - 20) = -50
  assert.ok(Math.abs(paths[0].inTangents[1][0] - (-50)) < 1e-6);
  assert.equal(paths[0].inTangents[1][1], 0);
  assert.equal(paths[0].closed, true);
});

test("extractFillsFromLayerDesc y extractStrokeFromLayerDesc soportan gradiente multi-stop y trazo inside", function () {
  var layerDesc = {
    layerID: 42,
    name: "Tarjeta",
    visible: true,
    opacity: 255,
    fillOpacity: 204, // ~80%
    mode: { _value: "screen" },
    bounds: { left: 100, top: 100, right: 300, bottom: 200 },
    adjustment: [
      {
        _obj: "gradientLayer",
        type: { _value: "linear" },
        angle: { _unit: "angleUnit", _value: 0 },
        scale: { _unit: "percentUnit", _value: 100 },
        gradient: {
          colors: [
            { location: 0, midpoint: 50, color: { red: 255, grain: 0, blue: 0 } },
            { location: 2048, midpoint: 50, color: { red: 0, grain: 255, blue: 0 } },
            { location: 4096, midpoint: 50, color: { red: 0, grain: 0, blue: 255 } }
          ],
          transparency: [
            { location: 0, opacity: { _unit: "percentUnit", _value: 100 } },
            { location: 4096, opacity: { _unit: "percentUnit", _value: 50 } }
          ]
        }
      }
    ],
    AGMStrokeStyleInfo: {
      strokeEnabled: true,
      fillEnabled: true,
      strokeStyleLineWidth: { _unit: "pixelsUnit", _value: 6 },
      strokeStyleOpacity: { _unit: "percentUnit", _value: 100 },
      strokeStyleLineCapType: { _value: "strokeStyleRoundCap" },
      strokeStyleLineJoinType: { _value: "strokeStyleRoundJoin" },
      strokeStyleLineAlignment: { _value: "strokeStyleAlignInside" },
      strokeStyleLineDashSet: [2, 1],
      strokeStyleContent: { color: { red: 255, grain: 255, blue: 255 } }
    }
  };

  var fills = psIr.extractFillsFromLayerDesc(layerDesc, { left: 100, top: 100, width: 200, height: 100 }, 72);
  assert.equal(fills.length, 1);
  assert.equal(fills[0].type, "gradient");
  assert.equal(fills[0].gradientType, "linear");
  assert.equal(fills[0].stops.length, 3);
  assert.equal(fills[0].stops[2].opacity, 50);
  assert.equal(fills[0].opacity, 80);

  var strokes = psIr.extractStrokeFromLayerDesc(layerDesc, 72);
  assert.equal(strokes.length, 1);
  assert.equal(strokes[0].align, "inside");
  assert.equal(strokes[0].cap, "round");
  assert.equal(strokes[0].join, "round");
  assert.deepEqual(strokes[0].dashes, [12, 6]);
});

test("extractTextFromLayerDesc convierte caja de texto y runs multi-estilo", function () {
  var docInfo = { docId: "7", width: 1080, height: 1080, resolution: 72 };
  var layerDesc = {
    layerID: 99,
    name: "Titulo",
    visible: true,
    opacity: 255,
    mode: { _value: "normal" },
    textKey: {
      textKey: "Hola\nMundo",
      textShape: [
        {
          char: { _value: "box" },
          bounds: {
            left: { _unit: "pointsUnit", _value: 0 },
            top: { _unit: "pointsUnit", _value: 0 },
            right: { _unit: "pointsUnit", _value: 400 },
            bottom: { _unit: "pointsUnit", _value: 160 }
          }
        }
      ],
      transform: { xx: 1, xy: 0, yx: 0, yy: 1, tx: 100, ty: 200 },
      paragraphStyleRange: [
        { from: 0, to: 10, paragraphStyle: { align: { _value: "center" } } }
      ],
      textStyleRange: [
        {
          from: 0,
          to: 5,
          textStyle: {
            fontPostScriptName: "Arial-BoldMT",
            size: { _unit: "pointsUnit", _value: 48 },
            color: { red: 255, grain: 90, blue: 54 },
            tracking: 20
          }
        },
        {
          from: 5,
          to: 10,
          textStyle: {
            fontPostScriptName: "ArialMT",
            size: { _unit: "pointsUnit", _value: 32 },
            color: { red: 255, grain: 255, blue: 255 },
            tracking: 0
          }
        }
      ]
    }
  };

  var node = psIr.extractTextFromLayerDesc(layerDesc, docInfo, { x: 0, y: 0 }, 1);
  assert.equal(node.type, "text");
  assert.equal(node.otId, "ps_7_99");
  assert.equal(node.textKind, "area");
  assert.equal(node.contents, "Hola\rMundo");
  assert.deepEqual(node.box, { left: 100, top: 200, width: 400, height: 160 });
  assert.equal(node.baseStyle.justification, "center");
  assert.equal(node.runs.length, 2);
  assert.equal(node.runs[0].font, "Arial-BoldMT");
  assert.equal(node.runs[1].fontSize, 32);
});

test("foldClippedSiblingNodes agrupa capas clipeadas encima de la capa base en grupo clipped", function () {
  var topClipped = {
    isClippedToBase: true,
    node: { type: "raster", id: "r1", otId: "ps_1_30", name: "Foto", filePath: "a.png", bounds: { left: 0, top: 0, width: 100, height: 100 } }
  };
  var midClipped = {
    isClippedToBase: true,
    node: { type: "shape", id: "s1", otId: "ps_1_29", name: "Brillo", path: { vertices: [[0, 0]], inTangents: [[0, 0]], outTangents: [[0, 0]], closed: true }, fills: [], strokes: [] }
  };
  var baseShape = {
    isClippedToBase: false,
    node: {
      type: "shape",
      id: "b1",
      otId: "ps_1_28",
      name: "MascaraBase",
      visible: true,
      blendMode: "normal",
      path: { vertices: [[0, 0], [100, 0], [100, 100], [0, 100]], inTangents: [[0, 0], [0, 0], [0, 0], [0, 0]], outTangents: [[0, 0], [0, 0], [0, 0], [0, 0]], closed: true },
      fills: [{ type: "solid", color: [1, 1, 1], opacity: 100 }],
      strokes: []
    }
  };
  var standalone = {
    isClippedToBase: false,
    node: { type: "shape", id: "s2", otId: "ps_1_27", name: "Fondo" }
  };

  var folded = psIr.foldClippedSiblingNodes([topClipped, midClipped, baseShape, standalone]);
  assert.equal(folded.length, 2);
  assert.equal(folded[0].type, "group");
  assert.equal(folded[0].clipped, true);
  assert.equal(folded[0].otId, "ps_1_28");
  assert.equal(folded[0].children.length, 3);
  assert.equal(folded[0].children[0].isClippingMask, true);
  assert.equal(folded[0].children[1].name, "Foto");
  assert.equal(folded[0].children[2].name, "Brillo");
  assert.equal(folded[1].name, "Fondo");
});

test("extractGuidesFromDescriptors y collectSwatchesFromNodes", function () {
  var docInfo = { docId: "1", width: 1080, height: 1080, resolution: 72 };
  var guides = psIr.extractGuidesFromDescriptors(
    [
      { orientation: { _value: "horizontal" }, position: { _unit: "pixelsUnit", _value: 200 } },
      { orientation: { _value: "vertical" }, position: { _unit: "pixelsUnit", _value: 540 } }
    ],
    docInfo,
    { x: 100, y: 50 }
  );
  assert.deepEqual(guides, [
    { orientation: "horizontal", position: 150 },
    { orientation: "vertical", position: 440 }
  ]);

  var swatches = psIr.collectSwatchesFromNodes([], { red: 255, green: 0, blue: 0 }, { red: 0, green: 0, blue: 255 });
  assert.equal(swatches.length, 2);
  assert.deepEqual(swatches[0].color, [1, 0, 0]);
  assert.deepEqual(swatches[1].color, [0, 0, 1]);
});

test("extractPathsFromVectorMask soporta claves reales batchPlay (forward/backward) para circulo y compound rect+circulo", function () {
  var protocol = require("@overtrucho/protocol");
  var docInfo = { docId: "12", width: 1080, height: 1080, resolution: 300 };
  function p(px) { return { _unit: "pointsUnit", _value: (px * 72) / 300 }; }
  function mkCircleSubpath(cx, cy, r) {
    var k = r * 0.5522847498;
    return {
      closedSubpath: true,
      points: [
        {
          anchor: { horizontal: p(cx), vertical: p(cy - r) },
          backward: { horizontal: p(cx - k), vertical: p(cy - r) },
          forward: { horizontal: p(cx + k), vertical: p(cy - r) }
        },
        {
          anchor: { horizontal: p(cx + r), vertical: p(cy) },
          backward: { horizontal: p(cx + r), vertical: p(cy - k) },
          forward: { horizontal: p(cx + r), vertical: p(cy + k) }
        },
        {
          anchor: { horizontal: p(cx), vertical: p(cy + r) },
          backward: { horizontal: p(cx + k), vertical: p(cy + r) },
          forward: { horizontal: p(cx - k), vertical: p(cy + r) }
        },
        {
          anchor: { horizontal: p(cx - r), vertical: p(cy) },
          backward: { horizontal: p(cx - r), vertical: p(cy + k) },
          forward: { horizontal: p(cx - r), vertical: p(cy - k) }
        }
      ]
    };
  }

  var circlePaths = psIr.extractPathsFromVectorMask(
    { pathComponents: [{ subpathListKey: [mkCircleSubpath(500, 500, 100)] }] },
    docInfo,
    { x: 0, y: 0 }
  );
  assert.equal(circlePaths.length, 1);
  assert.ok(Math.abs(circlePaths[0].outTangents[0][0] - 55.228475) < 0.05);
  assert.ok(Math.abs(circlePaths[0].inTangents[0][0] + 55.228475) < 0.05);
  var param = protocol.detectParametric(circlePaths[0]);
  assert.ok(param && param.kind === "ellipse");
  assert.ok(Math.abs(param.size[0] - 200) < 0.1);

  // Compound: rectangulo + circulo en la misma capa
  var compoundDesc = {
    pathComponents: [
      {
        subpathListKey: [
          {
            closedSubpath: true,
            points: [
              { anchor: { horizontal: p(100), vertical: p(100) } },
              { anchor: { horizontal: p(300), vertical: p(100) } },
              { anchor: { horizontal: p(300), vertical: p(200) } },
              { anchor: { horizontal: p(100), vertical: p(200) } }
            ]
          },
          mkCircleSubpath(500, 500, 80)
        ]
      }
    ]
  };
  var node = psIr.buildShapeNodeFromDescriptors(
    {
      layerID: 201,
      name: "RectYCirculo",
      visible: true,
      opacity: 255,
      adjustment: [{ _obj: "solidColorLayer", color: { red: 255, grain: 255, blue: 255 } }]
    },
    compoundDesc,
    docInfo,
    { x: 0, y: 0 },
    1
  );
  assert.equal(node.type, "compound");
  assert.equal(node.paths.length, 2);
  assert.ok(protocol.detectParametric(node.paths[1]).kind === "ellipse");
});

test("extractPathsFromVectorMask invierte automaticamente tangentes si forward/backward estan cruzados", function () {
  var docInfo = { docId: "12", width: 1080, height: 1080, resolution: 72 };
  var r = 100;
  var k = r * 0.55228;
  // Mismo circulo horario pero con forward/backward invertidos a proposito
  var swapped = {
    pathComponents: [
      {
        subpathListKey: [
          {
            closedSubpath: true,
            points: [
              { anchor: { horizontal: 200, vertical: 100 }, forward: { horizontal: 200 - k, vertical: 100 }, backward: { horizontal: 200 + k, vertical: 100 } },
              { anchor: { horizontal: 300, vertical: 200 }, forward: { horizontal: 300, vertical: 200 - k }, backward: { horizontal: 300, vertical: 200 + k } },
              { anchor: { horizontal: 200, vertical: 300 }, forward: { horizontal: 200 + k, vertical: 300 }, backward: { horizontal: 200 - k, vertical: 300 } },
              { anchor: { horizontal: 100, vertical: 200 }, forward: { horizontal: 100, vertical: 200 + k }, backward: { horizontal: 100, vertical: 200 - k } }
            ]
          }
        ]
      }
    ]
  };
  var paths = psIr.extractPathsFromVectorMask(swapped, docInfo, { x: 0, y: 0 });
  // outTangent[0] debe apuntar en +X hacia punto 1 (x=300)
  assert.ok(paths[0].outTangents[0][0] > 0);
  // inTangent[0] debe apuntar en -X hacia punto 3 (x=100)
  assert.ok(paths[0].inTangents[0][0] < 0);
});

test("extractTextFromLayerDesc usa visualBounds, convierte tx/ty a 300 PPI y corrige cajas movidas", function () {
  var docInfo = { docId: "15", width: 1080, height: 1080, docWidth: 2160, docHeight: 1080, resolution: 300 };
  var movedBoxDesc = {
    layerID: 301,
    name: "CajaMovida",
    visible: true,
    opacity: 255,
    boundsNoEffects: {
      left: { _unit: "pixelsUnit", _value: 600 },
      top: { _unit: "pixelsUnit", _value: 400 },
      right: { _unit: "pixelsUnit", _value: 900 },
      bottom: { _unit: "pixelsUnit", _value: 520 }
    },
    textKey: {
      textKey: "Hola PS",
      textShape: [
        {
          char: { _value: "box" },
          bounds: {
            left: { _unit: "pointsUnit", _value: 0 },
            top: { _unit: "pointsUnit", _value: 0 },
            right: { _unit: "pointsUnit", _value: (300 * 72) / 300 },
            bottom: { _unit: "pointsUnit", _value: (120 * 72) / 300 }
          }
        }
      ],
      // tx/ty desactualizados (en 20, 20 pts) mientras boundsNoEffects está en (600, 400)
      transform: { xx: 1, xy: 0, yx: 0, yy: 1, tx: 20, ty: 20 },
      paragraphStyleRange: [{ from: 0, to: 7, paragraphStyle: { align: { _value: "left" } } }],
      textStyleRange: [
        { from: 0, to: 7, textStyle: { fontPostScriptName: "ArialMT", size: { _unit: "pointsUnit", _value: 12 }, color: { red: 255, grain: 255, blue: 255 } } }
      ]
    }
  };

  var node = psIr.extractTextFromLayerDesc(movedBoxDesc, docInfo, { x: 100, y: 50 }, 1);
  assert.deepEqual(node.visualBounds, { left: 500, top: 350, width: 300, height: 120 });
  assert.equal(node.box.left, 500);
  assert.equal(node.box.top, 350);

  // Point text a 300 PPI con textClickPoint en percentUnit sobre docWidth completo (2160)
  var pointDesc = {
    layerID: 302,
    name: "PuntoPS",
    visible: true,
    opacity: 255,
    boundsNoEffects: { left: 1100, top: 200, right: 1300, bottom: 260 },
    textKey: {
      textKey: "Hola",
      textShape: [{ char: { _value: "paint" } }],
      textClickPoint: {
        horizontal: { _unit: "percentUnit", _value: 50 },
        vertical: { _unit: "percentUnit", _value: 25 }
      },
      textStyleRange: [
        { from: 0, to: 4, textStyle: { fontPostScriptName: "ArialMT", size: { _unit: "pointsUnit", _value: 12 }, color: { red: 255, grain: 255, blue: 255 } } }
      ]
    }
  };
  var ptNode = psIr.extractTextFromLayerDesc(pointDesc, docInfo, { x: 100, y: 50 }, 2);
  // 50% de 2160 - 100 = 980; 25% de 1080 - 50 = 220
  assert.deepEqual(ptNode.anchor, [980, 220]);
  assert.deepEqual(ptNode.visualBounds, { left: 1000, top: 150, width: 200, height: 60 });
});

test("parsePsLayerIdFromOtId, rgbToPsColor y mapBlendModeToPs convierten ida y vuelta", function () {
  assert.deepEqual(psIr.parsePsLayerIdFromOtId("ps_55_101"), { docId: "55", layerId: 101 });
  assert.equal(psIr.parsePsLayerIdFromOtId("ot_123_1"), null);

  var c = psIr.rgbToPsColor([1, 0.5, 0]);
  assert.equal(c.red, 255);
  assert.equal(c.grain, 128);
  assert.equal(c.blue, 0);

  assert.equal(psIr.mapBlendModeToPs("color_dodge"), "colorDodge");
  assert.equal(psIr.mapBlendModeToPs("soft_light"), "softLight");
  assert.equal(psIr.mapBlendModeToPs("multiply"), "multiply");
});

test("buildPathComponentsFromIR y buildStrokeStyleDescriptor generan descriptores PS validos", function () {
  var comps = psIr.buildPathComponentsFromIR(
    [
      {
        vertices: [[0, 0], [100, 0], [100, 100]],
        inTangents: [[0, 0], [-20, 0], [0, 0]],
        outTangents: [[20, 0], [0, 20], [0, 0]],
        closed: true
      },
      {
        vertices: [[10, 10], [20, 20]],
        inTangents: [[0, 0], [0, 0]],
        outTangents: [[0, 0], [0, 0]],
        closed: false
      }
    ],
    50,
    25
  );
  assert.equal(comps.length, 2);
  assert.equal(comps[0].subpathListKey[0].points[0].anchor.horizontal._value, 50);
  assert.equal(comps[0].subpathListKey[0].points[0].anchor.vertical._value, 25);
  assert.equal(comps[0].subpathListKey[0].points[0].forward.horizontal._value, 70);
  assert.equal(comps[0].subpathListKey[0].points[0].smooth, true);
  assert.equal(comps[1].subpathListKey[0].closedSubpath, false);

  var st = psIr.buildStrokeStyleDescriptor({
    fills: [{ type: "solid", color: [1, 0, 0], opacity: 100 }],
    strokes: [{ type: "solid", color: [0, 0, 1], opacity: 80, width: 10, cap: "round", join: "bevel", align: "inside", dashes: [20, 10] }]
  });
  assert.equal(st.fillEnabled, true);
  assert.equal(st.strokeEnabled, true);
  assert.equal(st.strokeStyleLineWidth._value, 10);
  assert.equal(st.strokeStyleLineCapType._value, "strokeStyleRoundCap");
  assert.equal(st.strokeStyleLineJoinType._value, "strokeStyleBevelJoin");
  assert.equal(st.strokeStyleLineAlignment._value, "strokeStyleAlignInside");
  assert.deepEqual(st.strokeStyleLineDashSet, [2, 1]);
});

test("buildTextLayerDescriptor convierte texto point y area a puntos y preserva existingTextKey en Update", function () {
  var docInfo = { docId: "8", width: 1080, height: 1080, docWidth: 1080, docHeight: 1080, resolution: 300 };
  var boxDesc = psIr.buildTextLayerDescriptor(
    {
      type: "text",
      textKind: "area",
      contents: "Linea 1\rLinea 2",
      box: { left: 100, top: 200, width: 400, height: 150 },
      baseStyle: { font: "Arial-BoldMT", fontSize: 100, fillColor: [1, 1, 1], justification: "center" },
      runs: []
    },
    docInfo,
    0,
    0,
    null
  );
  assert.equal(boxDesc.textKey, "Linea 1\rLinea 2");
  assert.equal(boxDesc.textShape[0].char._value, "box");
  // 100 px a 300 PPI = 24 pt
  assert.equal(boxDesc.textStyleRange[0].textStyle.size._value, 24);
  assert.equal(boxDesc.paragraphStyleRange[0].paragraphStyle.align._value, "center");

  var existingTk = {
    textClickPoint: { _obj: "paint", horizontal: { _unit: "percentUnit", _value: 75 }, vertical: { _unit: "percentUnit", _value: 75 } },
    transform: { _obj: "transform", xx: 1, xy: 0, yx: 0, yy: 1, tx: 10, ty: 10 }
  };
  var updDesc = psIr.buildTextLayerDescriptor(
    {
      type: "text",
      textKind: "point",
      contents: "Actualizado",
      anchor: [0, 0],
      baseStyle: { font: "ArialMT", fontSize: 50, fillColor: [0, 1, 0] }
    },
    docInfo,
    0,
    0,
    existingTk
  );
  assert.equal(updDesc.textClickPoint.horizontal._value, 75);
  assert.equal(updDesc.transform.tx, 10);
});
