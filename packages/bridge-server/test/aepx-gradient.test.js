import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { encodeGradientPropMap, buildGradientAepx, prepareTransferGradients } from "../src/aepx-gradient.js";

test("encodeGradientPropMap genera Stops Alpha y Stops Color con cantidad exacta", () => {
  const xml = encodeGradientPropMap([
    { rampPoint: 0, midPoint: 0.5, color: [1, 0, 0], opacity: 1 },
    { rampPoint: 0.5, midPoint: 0.4, color: [0, 1, 0], opacity: 0.5 },
    { rampPoint: 1, midPoint: 0.5, color: [0, 0, 1], opacity: 0.2 }
  ]);

  assert.match(xml, /<key>Stops Size<\/key>\s*<int type='unsigned' size='32'>3<\/int>/);
  assert.match(xml, /<key>Stop-2<\/key>/);
  assert.match(xml, /<float>0\.2<\/float>/);
});

test("buildGradientAepx clona grupos Grad_0..Grad_N sin dejar GradGroup", (t) => {
  const out = path.join(os.tmpdir(), `test-grad-${Date.now()}.aepx`);
  t.after(() => {
    if (fs.existsSync(out)) fs.unlinkSync(out);
  });

  buildGradientAepx([
    {
      kind: "fill",
      stops: [
        { rampPoint: 0, color: [1, 0.2, 0.1], opacity: 1 },
        { rampPoint: 1, color: [0.1, 0.2, 1], opacity: 1 }
      ]
    },
    {
      kind: "stroke",
      stops: [
        { rampPoint: 0, color: [1, 1, 0], opacity: 1 },
        { rampPoint: 0.5, color: [0, 1, 1], opacity: 0.5 },
        { rampPoint: 1, color: [1, 0, 1], opacity: 1 }
      ]
    }
  ], out);

  const xml = fs.readFileSync(out, "utf8");
  assert.equal(xml.includes("<string>GradGroup</string>"), false);
  assert.equal(xml.includes("<string>Grad_0</string>"), true);
  assert.equal(xml.includes("<string>Grad_1</string>"), true);
  assert.equal(xml.includes("Stop-2"), true);
});

test("prepareTransferGradients asigna gradIndex y genera _gradientAepxPath", (t) => {
  const payload = {
    action: "push_artwork",
    nodes: [
      {
        type: "shape",
        fills: [
          {
            type: "gradient",
            gradientType: "linear",
            stops: [
              { rampPoint: 0, color: [1, 0, 0], opacity: 1 },
              { rampPoint: 1, color: [0, 0, 1], opacity: 1 }
            ]
          }
        ],
        strokes: []
      }
    ]
  };

  const aepxPath = prepareTransferGradients(payload);
  t.after(() => {
    if (aepxPath && fs.existsSync(aepxPath)) fs.unlinkSync(aepxPath);
  });

  assert.ok(aepxPath);
  assert.equal(payload._gradientAepxPath, aepxPath);
  assert.equal(payload.nodes[0].fills[0].gradIndex, 0);
  assert.equal(fs.existsSync(aepxPath), true);
});
