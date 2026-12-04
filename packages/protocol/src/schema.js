export const PROTOCOL_VERSION = 1;
export const DEFAULT_HOST = "127.0.0.1";
export const DEFAULT_PORT = 49210;

export const APP_IDS = Object.freeze({
  AE: "AEFT",
  AI: "ILST",
  PS: "PHXS"
});

export const BLEND_MODES = Object.freeze([
  "normal",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "color_dodge",
  "color_burn",
  "hard_light",
  "soft_light",
  "difference",
  "exclusion",
  "hue",
  "saturation",
  "color",
  "luminosity"
]);

const VALID_APP_IDS = new Set(Object.values(APP_IDS));
const VALID_ACTIONS = new Set([
  "push_artwork",
  "create_comp",
  "create_artboard",
  "push_guides",
  "push_swatches",
  "ping"
]);

/**
 * Valida un payload de transferencia IR v1 de Overtrucho.
 *
 * @param {unknown} payload
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateTransferPayload(payload) {
  const errors = [];

  if (!payload || typeof payload !== "object") {
    return { valid: false, errors: ["El payload debe ser un objeto JSON."] };
  }

  if (payload.version !== PROTOCOL_VERSION) {
    errors.push(`Versión de protocolo inválida: se esperaba ${PROTOCOL_VERSION}.`);
  }

  if (!VALID_APP_IDS.has(payload.sourceApp)) {
    errors.push(`sourceApp inválido: "${String(payload.sourceApp)}".`);
  }

  if (!VALID_ACTIONS.has(payload.action)) {
    errors.push(`action inválido: "${String(payload.action)}".`);
  }

  if (
    payload.action === "push_artwork" ||
    payload.action === "create_comp" ||
    payload.action === "create_artboard" ||
    payload.action === "push_guides"
  ) {
    if (!payload.artboard || typeof payload.artboard !== "object") {
      errors.push("El payload requiere un objeto 'artboard'.");
    } else {
      if (typeof payload.artboard.width !== "number" || !Number.isFinite(payload.artboard.width) || payload.artboard.width <= 0) {
        errors.push("artboard.width debe ser un número mayor a 0.");
      }
      if (typeof payload.artboard.height !== "number" || !Number.isFinite(payload.artboard.height) || payload.artboard.height <= 0) {
        errors.push("artboard.height debe ser un número mayor a 0.");
      }
    }
  }

  function validateNodesList(nodes, pathLabel) {
    for (let i = 0; i < nodes.length; i += 1) {
      const node = nodes[i];
      if (!node || typeof node !== "object") {
        errors.push(`${pathLabel}[${i}] debe ser un objeto.`);
        continue;
      }
      if (node.type === "text") {
        if (typeof node.contents !== "string") {
          errors.push(`${pathLabel}[${i}] (text) requiere 'contents' string.`);
        }
      } else if (node.type === "raster") {
        if (typeof node.filePath !== "string" || node.filePath.length === 0) {
          errors.push(`${pathLabel}[${i}] (raster) requiere 'filePath' string.`);
        }
        if (
          !node.bounds ||
          typeof node.bounds !== "object" ||
          typeof node.bounds.width !== "number" ||
          typeof node.bounds.height !== "number" ||
          node.bounds.width <= 0 ||
          node.bounds.height <= 0
        ) {
          errors.push(`${pathLabel}[${i}] (raster) requiere 'bounds' con width/height > 0.`);
        }
      } else if (node.type === "group" && Array.isArray(node.children)) {
        validateNodesList(node.children, `${pathLabel}[${i}].children`);
      }
    }
  }

  if (payload.action === "push_artwork") {
    if (!Array.isArray(payload.nodes)) {
      errors.push("push_artwork requiere un arreglo 'nodes'.");
    } else {
      validateNodesList(payload.nodes, "nodes");
    }
  }

  if (payload.action === "push_guides") {
    if (!Array.isArray(payload.guides)) {
      errors.push("push_guides requiere un arreglo 'guides'.");
    }
  }

  if (payload.action === "push_swatches") {
    if (!Array.isArray(payload.swatches)) {
      errors.push("push_swatches requiere un arreglo 'swatches'.");
    }
  }

  return {
    valid: errors.length === 0,
    errors
  };
}
