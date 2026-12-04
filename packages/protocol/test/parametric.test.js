import test from "node:test";
import assert from "node:assert/strict";
import { detectParametric, enrichNodesWithParametric } from "../src/index.js";

test("detectParametric detecta rectángulo recto axis-aligned", () => {
  const rect = {
    vertices: [[100, 50], [400, 50], [400, 250], [100, 250]],
    inTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
    outTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
    closed: true
  };
  assert.deepEqual(detectParametric(rect), {
    kind: "rect",
    center: [250, 150],
    size: [300, 200],
    roundness: 0
  });
});

test("detectParametric detecta elipse axis-aligned con tangentes kappa", () => {
  const rx = 120;
  const ry = 80;
  const k = 0.5522847498;
  const cx = 300;
  const cy = 200;
  const ellipse = {
    vertices: [
      [cx, cy - ry],
      [cx + rx, cy],
      [cx, cy + ry],
      [cx - rx, cy]
    ],
    inTangents: [
      [-rx * k, 0],
      [0, -ry * k],
      [rx * k, 0],
      [0, ry * k]
    ],
    outTangents: [
      [rx * k, 0],
      [0, ry * k],
      [-rx * k, 0],
      [0, -ry * k]
    ],
    closed: true
  };
  assert.deepEqual(detectParametric(ellipse), {
    kind: "ellipse",
    center: [300, 200],
    size: [240, 160]
  });
});

test("detectParametric detecta rectángulo redondeado de 8 vértices", () => {
  const x0 = 100;
  const y0 = 100;
  const x1 = 400;
  const y1 = 300;
  const r = 24;
  const kr = r * 0.55228;
  const rounded = {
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
    inTangents: [
      [-kr, 0],
      [0, 0],
      [0, -kr],
      [0, 0],
      [kr, 0],
      [0, 0],
      [0, kr],
      [0, 0]
    ],
    outTangents: [
      [0, 0],
      [kr, 0],
      [0, 0],
      [0, kr],
      [0, 0],
      [-kr, 0],
      [0, 0],
      [0, -kr]
    ],
    closed: true
  };
  assert.deepEqual(detectParametric(rounded), {
    kind: "rect",
    center: [250, 200],
    size: [300, 200],
    roundness: 24
  });
});

test("detectParametric devuelve null para trazados abiertos o polígonos irregulares", () => {
  assert.equal(detectParametric({
    vertices: [[0, 0], [100, 0], [100, 100], [0, 100]],
    closed: false
  }), null);

  assert.equal(detectParametric({
    vertices: [[0, 0], [120, 20], [100, 100], [10, 90]],
    inTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
    outTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
    closed: true
  }), null);
});

test("enrichNodesWithParametric adjunta parametric recursivamente sin borrar path", () => {
  const nodes = [
    {
      type: "group",
      children: [
        {
          type: "shape",
          name: "Box",
          path: {
            vertices: [[0, 0], [50, 0], [50, 50], [0, 50]],
            inTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
            outTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
            closed: true
          }
        }
      ]
    }
  ];

  enrichNodesWithParametric(nodes);
  assert.equal(nodes[0].children[0].parametric.kind, "rect");
  assert.ok(nodes[0].children[0].path);
});
