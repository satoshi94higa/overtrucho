function dist(dx, dy) {
  return Math.hypot(dx, dy);
}

function getBounds(vertices) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const v of vertices) {
    if (!Array.isArray(v) || v.length < 2) return null;
    const [x, y] = v;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

function getTangent(arr, idx) {
  if (!Array.isArray(arr) || !Array.isArray(arr[idx]) || arr[idx].length < 2) {
    return [0, 0];
  }
  return [Number(arr[idx][0]) || 0, Number(arr[idx][1]) || 0];
}

function detectSharpRect(pathData, b) {
  const { vertices, inTangents, outTangents } = pathData;
  const tol = 0.5;
  for (let i = 0; i < 4; i += 1) {
    const it = getTangent(inTangents, i);
    const ot = getTangent(outTangents, i);
    if (dist(it[0], it[1]) >= 0.05 || dist(ot[0], ot[1]) >= 0.05) {
      return null;
    }
  }

  const corners = new Set();
  for (let i = 0; i < 4; i += 1) {
    const [x, y] = vertices[i];
    const nearLeft = Math.abs(x - b.minX) <= tol;
    const nearRight = Math.abs(x - b.maxX) <= tol;
    const nearTop = Math.abs(y - b.minY) <= tol;
    const nearBottom = Math.abs(y - b.maxY) <= tol;
    if (!((nearLeft || nearRight) && (nearTop || nearBottom))) {
      return null;
    }
    const cx = nearLeft ? "L" : "R";
    const cy = nearTop ? "T" : "B";
    corners.add(cx + cy);

    const [nx, ny] = vertices[(i + 1) % 4];
    const dx = Math.abs(nx - x);
    const dy = Math.abs(ny - y);
    const isHorizontal = dy <= tol && dx > 0.1;
    const isVertical = dx <= tol && dy > 0.1;
    if (!isHorizontal && !isVertical) {
      return null;
    }
  }

  if (corners.size !== 4) {
    return null;
  }

  return {
    kind: "rect",
    center: [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2],
    size: [b.w, b.h],
    roundness: 0
  };
}

function detectEllipse(pathData, b) {
  const { vertices, inTangents, outTangents } = pathData;
  const tol = Math.max(0.5, Math.min(2, Math.max(b.w, b.h) * 0.002));
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const rx = b.w / 2;
  const ry = b.h / 2;
  if (rx <= 0.1 || ry <= 0.1) return null;

  // Cardinal index: 0=Top, 1=Right, 2=Bottom, 3=Left
  const cardinals = [];
  for (let i = 0; i < 4; i += 1) {
    const [x, y] = vertices[i];
    let card = -1;
    if (Math.abs(x - cx) <= tol && Math.abs(y - b.minY) <= tol) card = 0;
    else if (Math.abs(x - b.maxX) <= tol && Math.abs(y - cy) <= tol) card = 1;
    else if (Math.abs(x - cx) <= tol && Math.abs(y - b.maxY) <= tol) card = 2;
    else if (Math.abs(x - b.minX) <= tol && Math.abs(y - cy) <= tol) card = 3;
    if (card === -1) return null;
    cardinals.push(card);
  }

  if (new Set(cardinals).size !== 4) return null;
  const step = (cardinals[1] - cardinals[0] + 4) % 4;
  if (step !== 1 && step !== 3) return null;
  for (let i = 0; i < 4; i += 1) {
    if ((cardinals[i] + step) % 4 !== cardinals[(i + 1) % 4]) {
      return null;
    }
  }

  for (let i = 0; i < 4; i += 1) {
    const it = getTangent(inTangents, i);
    const ot = getTangent(outTangents, i);
    const card = cardinals[i];
    if (card === 0 || card === 2) {
      if (Math.abs(it[1]) >= tol || Math.abs(ot[1]) >= tol) return null;
      if (it[0] * ot[0] >= 0) return null;
      const ratioIn = Math.abs(it[0]) / rx;
      const ratioOut = Math.abs(ot[0]) / rx;
      if (ratioIn < 0.5 || ratioIn > 0.6 || ratioOut < 0.5 || ratioOut > 0.6) return null;
    } else {
      if (Math.abs(it[0]) >= tol || Math.abs(ot[0]) >= tol) return null;
      if (it[1] * ot[1] >= 0) return null;
      const ratioIn = Math.abs(it[1]) / ry;
      const ratioOut = Math.abs(ot[1]) / ry;
      if (ratioIn < 0.5 || ratioIn > 0.6 || ratioOut < 0.5 || ratioOut > 0.6) return null;
    }
  }

  return {
    kind: "ellipse",
    center: [cx, cy],
    size: [b.w, b.h]
  };
}

function detectRoundedRect(pathData, b) {
  const { vertices, inTangents, outTangents } = pathData;
  const tol = 0.5;
  if (b.w <= 0.2 || b.h <= 0.2) return null;

  const sideGroups = { T: [], R: [], B: [], L: [] };
  const vertexSides = [];
  for (let i = 0; i < 8; i += 1) {
    const [x, y] = vertices[i];
    const onT = Math.abs(y - b.minY) <= tol;
    const onB = Math.abs(y - b.maxY) <= tol;
    const onL = Math.abs(x - b.minX) <= tol;
    const onR = Math.abs(x - b.maxX) <= tol;
    const count = Number(onT) + Number(onB) + Number(onL) + Number(onR);
    if (count !== 1) return null;
    if (onT) { sideGroups.T.push(i); vertexSides.push("T"); }
    else if (onR) { sideGroups.R.push(i); vertexSides.push("R"); }
    else if (onB) { sideGroups.B.push(i); vertexSides.push("B"); }
    else { sideGroups.L.push(i); vertexSides.push("L"); }
  }

  if (
    sideGroups.T.length !== 2 ||
    sideGroups.R.length !== 2 ||
    sideGroups.B.length !== 2 ||
    sideGroups.L.length !== 2
  ) {
    return null;
  }

  const radii = [];
  for (const idx of sideGroups.T) {
    const x = vertices[idx][0];
    radii.push(Math.min(x - b.minX, b.maxX - x));
  }
  for (const idx of sideGroups.B) {
    const x = vertices[idx][0];
    radii.push(Math.min(x - b.minX, b.maxX - x));
  }
  for (const idx of sideGroups.L) {
    const y = vertices[idx][1];
    radii.push(Math.min(y - b.minY, b.maxY - y));
  }
  for (const idx of sideGroups.R) {
    const y = vertices[idx][1];
    radii.push(Math.min(y - b.minY, b.maxY - y));
  }

  const avgR = radii.reduce((acc, v) => acc + v, 0) / radii.length;
  if (avgR <= 0.1 || avgR > Math.min(b.w, b.h) / 2 + 0.5) return null;
  for (const r of radii) {
    if (Math.abs(r - avgR) > 1.0) return null;
  }

  let straightEdges = 0;
  for (let i = 0; i < 8; i += 1) {
    const next = (i + 1) % 8;
    if (vertexSides[i] === vertexSides[next]) {
      const ot = getTangent(outTangents, i);
      const itNext = getTangent(inTangents, next);
      if (dist(ot[0], ot[1]) >= 0.5 || dist(itNext[0], itNext[1]) >= 0.5) {
        return null;
      }
      straightEdges += 1;
    }
  }

  if (straightEdges !== 4) return null;

  return {
    kind: "rect",
    center: [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2],
    size: [b.w, b.h],
    roundness: Number(avgR.toFixed(3))
  };
}

/**
 * Detecta si un path Bézier cerrado corresponde a una forma paramétrica
 * axis-aligned de After Effects (rectángulo, rectángulo redondeado o elipse).
 *
 * @param {{ vertices: number[][], inTangents?: number[][], outTangents?: number[][], closed?: boolean }} pathData
 * @returns {{ kind: "rect" | "ellipse", center: [number, number], size: [number, number], roundness?: number } | null}
 */
export function detectParametric(pathData) {
  if (!pathData || pathData.closed !== true || !Array.isArray(pathData.vertices)) {
    return null;
  }
  const len = pathData.vertices.length;
  if (len !== 4 && len !== 8) {
    return null;
  }
  const b = getBounds(pathData.vertices);
  if (!b || b.w <= 0.1 || b.h <= 0.1) {
    return null;
  }

  if (len === 4) {
    return detectSharpRect(pathData, b) || detectEllipse(pathData, b);
  }
  return detectRoundedRect(pathData, b);
}

/**
 * Recorre recursivamente nodos IR y adjunta `node.parametric` en formas detectables.
 *
 * @param {Array<object>} nodes
 * @returns {Array<object>}
 */
export function enrichNodesWithParametric(nodes) {
  if (!Array.isArray(nodes)) return nodes;
  for (const node of nodes) {
    if (!node || typeof node !== "object") continue;
    if (node.type === "shape" && node.path) {
      const param = detectParametric(node.path);
      if (param) {
        node.parametric = param;
      }
    } else if (node.type === "group" && Array.isArray(node.children)) {
      enrichNodesWithParametric(node.children);
    }
  }
  return nodes;
}
