import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_PATH = path.resolve(__dirname, "..", "templates", "grad-base.aepx");
const VECTOR_GROUP_TDMN = '<tdmn bdata="4144424520566563746f722047726f75700000000000000000000000000000000000000000000000"/>';
const GROUP_END_TDMN = '<tdmn bdata="414442452047726f757020456e640000000000000000000000000000000000000000000000000000"/>';

function clamp01(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  if (n < 0) return 0;
  if (n > 1) return 1;
  return n;
}

function fmtFloat(n) {
  return String(Number(n.toFixed(6)));
}

function escapeGCkyString(rawXml) {
  return rawXml
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "&#xA;");
}

function normalizeStops(stops) {
  const list = Array.isArray(stops) ? stops.slice() : [];
  const normalized = list
    .filter((s) => s && typeof s === "object")
    .map((s) => {
      const c = Array.isArray(s.color) ? s.color : [0, 0, 0];
      return {
        rampPoint: clamp01(s.rampPoint),
        midPoint: s.midPoint !== undefined ? Math.min(0.87, Math.max(0.13, clamp01(s.midPoint))) : 0.5,
        color: [clamp01(c[0]), clamp01(c[1]), clamp01(c[2])],
        opacity: s.opacity !== undefined ? clamp01(s.opacity) : 1
      };
    })
    .sort((a, b) => a.rampPoint - b.rampPoint);

  if (normalized.length === 0) {
    return [
      { rampPoint: 0, midPoint: 0.5, color: [1, 1, 1], opacity: 1 },
      { rampPoint: 1, midPoint: 0.5, color: [0, 0, 0], opacity: 1 }
    ];
  }
  if (normalized.length === 1) {
    const only = normalized[0];
    return [
      { ...only, rampPoint: 0 },
      { ...only, rampPoint: 1 }
    ];
  }
  return normalized;
}

/**
 * Genera el XML `<prop.map version='4'>` de `ADBE Vector Grad Colors` para AE 2027.
 *
 * @param {Array<{ rampPoint: number, midPoint?: number, color: [number, number, number], opacity?: number }>} stops
 * @returns {string}
 */
export function encodeGradientPropMap(stops) {
  const norm = normalizeStops(stops);
  const count = norm.length;

  const alphaStopsXml = norm
    .map((s, idx) => [
      "<prop.pair>",
      `<key>Stop-${idx}</key>`,
      "<prop.list>",
      "<prop.pair>",
      "<key>Stops Alpha</key>",
      "<array>",
      "<array.type><float/></array.type>",
      `<float>${fmtFloat(s.rampPoint)}</float>`,
      `<float>${fmtFloat(s.midPoint)}</float>`,
      `<float>${fmtFloat(s.opacity)}</float>`,
      "</array>",
      "</prop.pair>",
      "</prop.list>",
      "</prop.pair>"
    ].join("\n"))
    .join("\n");

  const colorStopsXml = norm
    .map((s, idx) => [
      "<prop.pair>",
      `<key>Stop-${idx}</key>`,
      "<prop.list>",
      "<prop.pair>",
      "<key>Stops Color</key>",
      "<array>",
      "<array.type><float/></array.type>",
      `<float>${fmtFloat(s.rampPoint)}</float>`,
      `<float>${fmtFloat(s.midPoint)}</float>`,
      `<float>${fmtFloat(s.color[0])}</float>`,
      `<float>${fmtFloat(s.color[1])}</float>`,
      `<float>${fmtFloat(s.color[2])}</float>`,
      "<float>1</float>",
      "</array>",
      "</prop.pair>",
      "</prop.list>",
      "</prop.pair>"
    ].join("\n"))
    .join("\n");

  return [
    "<?xml version='1.0'?>",
    "<prop.map version='4'>",
    "<prop.list>",
    "<prop.pair>",
    "<key>Gradient Color Data</key>",
    "<prop.list>",
    "<prop.pair>",
    "<key>Alpha Stops</key>",
    "<prop.list>",
    "<prop.pair>",
    "<key>Stops List</key>",
    "<prop.list>",
    alphaStopsXml,
    "</prop.list>",
    "</prop.pair>",
    "<prop.pair>",
    "<key>Stops Size</key>",
    `<int type='unsigned' size='32'>${count}</int>`,
    "</prop.pair>",
    "</prop.list>",
    "</prop.pair>",
    "<prop.pair>",
    "<key>Color Stops</key>",
    "<prop.list>",
    "<prop.pair>",
    "<key>Stops List</key>",
    "<prop.list>",
    colorStopsXml,
    "</prop.list>",
    "</prop.pair>",
    "<prop.pair>",
    "<key>Stops Size</key>",
    `<int type='unsigned' size='32'>${count}</int>`,
    "</prop.pair>",
    "</prop.list>",
    "</prop.pair>",
    "</prop.list>",
    "</prop.pair>",
    "<prop.pair>",
    "<key>Gradient Colors</key>",
    "<string>1.0</string>",
    "</prop.pair>",
    "</prop.list>",
    "</prop.map>",
    ""
  ].join("\n");
}

function findGroupSpan(templateXml) {
  const startIdx = templateXml.indexOf(VECTOR_GROUP_TDMN);
  if (startIdx === -1) {
    throw new Error("Plantilla grad-base.aepx inválida: falta VECTOR_GROUP_TDMN.");
  }

  const gradNameIdx = templateXml.indexOf("<string>GradGroup</string>", startIdx);
  if (gradNameIdx === -1) {
    throw new Error("Plantilla grad-base.aepx inválida: falta GradGroup.");
  }

  // Encontrar el </tdgp> que cierra el ADBE Vector Group (justo antes del Group End del Root Vectors Group)
  const firstTdgpIdx = templateXml.indexOf("<tdgp>", startIdx);
  let depth = 0;
  let pos = firstTdgpIdx;
  while (pos < templateXml.length) {
    const nextOpen = templateXml.indexOf("<tdgp>", pos);
    const nextClose = templateXml.indexOf("</tdgp>", pos);
    if (nextClose === -1) break;
    if (nextOpen !== -1 && nextOpen < nextClose) {
      depth += 1;
      pos = nextOpen + 6;
    } else {
      depth -= 1;
      pos = nextClose + 7;
      if (depth === 0) {
        const endCheck = templateXml.slice(pos, pos + 200);
        if (!endCheck.includes(GROUP_END_TDMN)) {
          throw new Error("Plantilla grad-base.aepx inválida: estructura inesperada tras </tdgp>.");
        }
        return { startIdx, endIdx: pos };
      }
    }
  }
  throw new Error("No se pudo delimitar el bloque GradGroup en grad-base.aepx.");
}

function replaceGCkyByIndex(groupXml, gckyIndex, encodedXml) {
  let count = 0;
  return groupXml.replace(/<GCky>\s*<string>[\s\S]*?<\/string>\s*<\/GCky>/g, (match) => {
    const current = count;
    count += 1;
    if (current !== gckyIndex) {
      return match;
    }
    return `<GCky>\n\t\t\t\t\t\t\t\t\t\t\t<string>${escapeGCkyString(encodedXml)}</string>\n\t\t\t\t\t\t\t\t\t\t</GCky>`;
  });
}

/**
 * Construye un archivo `.aepx` temporal que contiene `Grad_0..Grad_(N-1)` con sus stops nativos.
 *
 * @param {Array<{ kind: "fill" | "stroke", stops: Array<object> }>} gradients
 * @param {string} outputPath
 * @returns {string}
 */
export function buildGradientAepx(gradients, outputPath) {
  const templateXml = fs.readFileSync(TEMPLATE_PATH, "utf8");
  const { startIdx, endIdx } = findGroupSpan(templateXml);
  const groupTemplate = templateXml.slice(startIdx, endIdx);

  const blocks = gradients.map((grad, idx) => {
    const propMapXml = encodeGradientPropMap(grad.stops);
    const gckyIdx = grad.kind === "stroke" ? 1 : 0;
    let block = groupTemplate.replace("<string>GradGroup</string>", `<string>Grad_${idx}</string>`);
    block = replaceGCkyByIndex(block, gckyIdx, propMapXml);
    return block;
  });

  const finalXml = templateXml.slice(0, startIdx) + blocks.join("\n\t\t\t\t\t\t") + templateXml.slice(endIdx);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, finalXml, "utf8");
  return outputPath;
}

function cleanupOldTempFiles(dir, maxAgeMs = 10 * 60 * 1000) {
  try {
    const now = Date.now();
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".aepx")) continue;
      const fullPath = path.join(dir, entry.name);
      try {
        const st = fs.statSync(fullPath);
        if (now - st.mtimeMs > maxAgeMs) {
          fs.unlinkSync(fullPath);
        }
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore
  }
}

/**
 * Recolecta todos los gradientes de `payload.nodes`, asigna `gradIndex` a cada uno
 * y genera el `.aepx` temporal si hay al menos un gradiente.
 *
 * @param {object} payload
 * @returns {string | null}
 */
export function prepareTransferGradients(payload) {
  if (!payload || !Array.isArray(payload.nodes)) {
    return null;
  }

  const gradients = [];

  function scanStyles(styles, kind) {
    if (!Array.isArray(styles)) return;
    for (const st of styles) {
      if (st && st.type === "gradient" && Array.isArray(st.stops)) {
        st.gradIndex = gradients.length;
        gradients.push({ kind, stops: st.stops });
      }
    }
  }

  function walk(nodes) {
    for (const node of nodes) {
      if (!node || typeof node !== "object") continue;
      if (node.type === "shape" || node.type === "compound") {
        scanStyles(node.fills, "fill");
        scanStyles(node.strokes, "stroke");
      } else if (node.type === "group" && Array.isArray(node.children)) {
        walk(node.children);
      }
    }
  }

  walk(payload.nodes);

  if (gradients.length === 0) {
    return null;
  }

  const dir = path.join(os.tmpdir(), "overtrucho-gradients");
  fs.mkdirSync(dir, { recursive: true });
  cleanupOldTempFiles(dir);
  const outPath = path.join(dir, `grad_${Date.now()}_${randomUUID().slice(0, 8)}.aepx`);
  buildGradientAepx(gradients, outPath);
  payload._gradientAepxPath = outPath;
  return outPath;
}
