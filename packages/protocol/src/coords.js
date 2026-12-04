/**
 * Convierte un punto [x, y] de Illustrator (eje Y hacia arriba) a coordenadas
 * relativas top-left respecto al artboard ([left, top, right, bottom]).
 *
 * @param {[number, number]} pt
 * @param {[number, number, number, number]} artboardRect
 * @returns {[number, number]}
 */
export function aiPointToArtboard(pt, artboardRect) {
  const [abLeft, abTop] = artboardRect;
  return [pt[0] - abLeft, abTop - pt[1]];
}

/**
 * Convierte un handle Bézier absoluto de Illustrator en tangente relativa
 * al punto de ancla en coordenadas top-left (+Y hacia abajo).
 *
 * @param {[number, number]} anchorPt
 * @param {[number, number]} handlePt
 * @returns {[number, number]}
 */
export function aiHandleToRelativeTangent(anchorPt, handlePt) {
  return [handlePt[0] - anchorPt[0], -(handlePt[1] - anchorPt[1])];
}

/**
 * Convierte un punto [x, y] en espacio top-left de comp/artboard a coordenadas
 * de Illustrator ([abLeft + x, abTop - y]).
 *
 * @param {[number, number]} pt
 * @param {[number, number, number, number]} artboardRect
 * @returns {[number, number]}
 */
export function compPointToAi(pt, artboardRect) {
  const [abLeft, abTop] = artboardRect;
  return [abLeft + pt[0], abTop - pt[1]];
}

/**
 * Convierte una tangente relativa (+Y hacia abajo) en handle absoluto de Illustrator.
 *
 * @param {[number, number]} anchorAi
 * @param {[number, number]} relTan
 * @returns {[number, number]}
 */
export function compTangentToAiHandle(anchorAi, relTan) {
  return [anchorAi[0] + relTan[0], anchorAi[1] - relTan[1]];
}

/**
 * Convierte valores CMYK en porcentajes [0..100] a RGB normalizado [0..1].
 *
 * @param {number} c
 * @param {number} m
 * @param {number} y
 * @param {number} k
 * @returns {[number, number, number]}
 */
export function cmykToRgb(c, m, y, k) {
  const cn = Math.min(1, Math.max(0, c / 100));
  const mn = Math.min(1, Math.max(0, m / 100));
  const yn = Math.min(1, Math.max(0, y / 100));
  const kn = Math.min(1, Math.max(0, k / 100));
  return [
    (1 - cn) * (1 - kn),
    (1 - mn) * (1 - kn),
    (1 - yn) * (1 - kn)
  ];
}

/**
 * Convierte porcentaje de negro GrayColor de Illustrator (0 = blanco, 100 = negro)
 * a RGB normalizado [0..1].
 *
 * @param {number} grayPercent
 * @returns {[number, number, number]}
 */
export function grayToRgb(grayPercent) {
  const clamped = Math.min(100, Math.max(0, grayPercent));
  const v = 1 - clamped / 100;
  return [v, v, v];
}

/**
 * Calcula la caja delimitadora (bounding box) recursiva de una lista de nodos IR.
 *
 * @param {Array<object>} nodes
 * @returns {{ left: number, top: number, right: number, bottom: number, width: number, height: number, centerX: number, centerY: number } | null}
 */
export function computeNodesBounds(nodes) {
  if (!Array.isArray(nodes) || nodes.length === 0) {
    return null;
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let hasPoints = false;

  function addVertices(vertices) {
    if (!Array.isArray(vertices)) return;
    for (const pt of vertices) {
      if (!Array.isArray(pt) || pt.length < 2) continue;
      const x = pt[0];
      const y = pt[1];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      hasPoints = true;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }

  function walk(list) {
    for (const node of list) {
      if (!node || typeof node !== "object") continue;
      if (node.type === "shape" && node.path) {
        addVertices(node.path.vertices);
      } else if (node.type === "compound" && Array.isArray(node.paths)) {
        for (const p of node.paths) {
          if (p) addVertices(p.vertices);
        }
      } else if (node.type === "raster" && node.bounds && typeof node.bounds === "object") {
        const b = node.bounds;
        if (Number.isFinite(b.left) && Number.isFinite(b.top) && Number.isFinite(b.width) && Number.isFinite(b.height)) {
          addVertices([[b.left, b.top], [b.left + b.width, b.top + b.height]]);
        }
      } else if (node.type === "text") {
        if (node.textKind === "area" && node.box && typeof node.box === "object") {
          const bx = node.box;
          if (Number.isFinite(bx.left) && Number.isFinite(bx.top) && Number.isFinite(bx.width) && Number.isFinite(bx.height)) {
            addVertices([[bx.left, bx.top], [bx.left + bx.width, bx.top + bx.height]]);
          }
        } else if (node.textKind === "path" && node.textPath && Array.isArray(node.textPath.vertices)) {
          addVertices(node.textPath.vertices);
        } else if (Array.isArray(node.anchor)) {
          addVertices([node.anchor]);
        }
      } else if (node.type === "group" && Array.isArray(node.children)) {
        walk(node.children);
      }
    }
  }

  walk(nodes);

  if (!hasPoints) {
    return null;
  }

  const width = maxX - minX;
  const height = maxY - minY;
  return {
    left: minX,
    top: minY,
    right: maxX,
    bottom: maxY,
    width,
    height,
    centerX: minX + width / 2,
    centerY: minY + height / 2
  };
}
