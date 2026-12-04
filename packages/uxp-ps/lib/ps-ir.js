"use strict";

function unwrapEnum(val) {
  if (val && typeof val === "object" && typeof val._value === "string") {
    return val._value;
  }
  return typeof val === "string" ? val : "";
}

function unitToPx(val, docResolution, dimPx) {
  var res = Number(docResolution) || 72;
  var dim = Number(dimPx) || 0;
  if (typeof val === "number") {
    return val;
  }
  if (!val || typeof val !== "object") {
    return 0;
  }
  var num = Number(val._value);
  if (!Number.isFinite(num)) {
    num = Number(val.value);
  }
  if (!Number.isFinite(num)) {
    return 0;
  }
  var unit = val._unit || "pixelsUnit";
  if (unit === "pixelsUnit" || unit === "distanceUnit") {
    return num;
  }
  if (unit === "pointsUnit") {
    return num * (res / 72);
  }
  if (unit === "percentUnit") {
    return (num / 100) * dim;
  }
  if (unit === "inchesUnit") {
    return num * res;
  }
  if (unit === "centimetersUnit") {
    return num * (res / 2.54);
  }
  if (unit === "millimetersUnit") {
    return num * (res / 25.4);
  }
  return num;
}

function clamp01(v) {
  if (!Number.isFinite(v) || v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

function clampOpacity(val) {
  var n = Number(val);
  if (!Number.isFinite(n)) return 100;
  if (n < 0) return 0;
  if (n > 100) return 100;
  return n;
}

function psColorToRgb(colorObj) {
  if (!colorObj || typeof colorObj !== "object") {
    return [0, 0, 0];
  }
  if (typeof colorObj.red === "number") {
    var r = colorObj.red / 255;
    var g = (typeof colorObj.grain === "number" ? colorObj.grain : Number(colorObj.green || 0)) / 255;
    var b = Number(colorObj.blue || 0) / 255;
    return [clamp01(r), clamp01(g), clamp01(b)];
  }
  if (typeof colorObj.cyan === "number") {
    var c = clamp01(colorObj.cyan / 100);
    var m = clamp01((colorObj.magenta || 0) / 100);
    var y = clamp01((colorObj.yellowColor !== undefined ? colorObj.yellowColor : (colorObj.yellow || 0)) / 100);
    var k = clamp01((colorObj.black || 0) / 100);
    return [
      clamp01((1 - c) * (1 - k)),
      clamp01((1 - m) * (1 - k)),
      clamp01((1 - y) * (1 - k))
    ];
  }
  if (typeof colorObj.gray === "number") {
    // Photoshop GrayColor: 0% black = white (1), 100% black = black (0)
    var grayVal = clamp01(1 - colorObj.gray / 100);
    return [grayVal, grayVal, grayVal];
  }
  return [0, 0, 0];
}

var BLEND_MAP = {
  normal: "normal",
  passThrough: "normal",
  multiply: "multiply",
  screen: "screen",
  overlay: "overlay",
  darken: "darken",
  lighten: "lighten",
  colorDodge: "color_dodge",
  colorBurn: "color_burn",
  hardLight: "hard_light",
  softLight: "soft_light",
  difference: "difference",
  exclusion: "exclusion",
  hue: "hue",
  saturation: "saturation",
  color: "color",
  luminosity: "luminosity"
};

function mapPsBlendMode(modeVal) {
  var key = unwrapEnum(modeVal);
  return BLEND_MAP[key] || "normal";
}

function getBoundsPx(boundsDesc, docInfo) {
  if (!boundsDesc || typeof boundsDesc !== "object") {
    return null;
  }
  var res = docInfo.resolution || 72;
  var left = unitToPx(boundsDesc.left, res, docInfo.width);
  var top = unitToPx(boundsDesc.top, res, docInfo.height);
  var right = boundsDesc.right !== undefined
    ? unitToPx(boundsDesc.right, res, docInfo.width)
    : left + unitToPx(boundsDesc.width, res, docInfo.width);
  var bottom = boundsDesc.bottom !== undefined
    ? unitToPx(boundsDesc.bottom, res, docInfo.height)
    : top + unitToPx(boundsDesc.height, res, docInfo.height);

  return {
    left: left,
    top: top,
    right: right,
    bottom: bottom,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top)
  };
}

function readPt(ptObj, docInfo, origin) {
  var res = docInfo.resolution || 72;
  var ox = origin ? origin.x : 0;
  var oy = origin ? origin.y : 0;
  var fullW = docInfo.docWidth || docInfo.width;
  var fullH = docInfo.docHeight || docInfo.height;
  var x = unitToPx(ptObj && ptObj.horizontal !== undefined ? ptObj.horizontal : (ptObj ? ptObj.x : 0), res, fullW) - ox;
  var y = unitToPx(ptObj && ptObj.vertical !== undefined ? ptObj.vertical : (ptObj ? ptObj.y : 0), res, fullH) - oy;
  return [x, y];
}

function extractPathsFromVectorMask(pathContents, docInfo, origin) {
  var paths = [];
  if (!pathContents || !Array.isArray(pathContents.pathComponents)) {
    return paths;
  }

  for (var i = 0; i < pathContents.pathComponents.length; i += 1) {
    var comp = pathContents.pathComponents[i];
    var subList = comp && Array.isArray(comp.subpathListKey) ? comp.subpathListKey : [];
    for (var s = 0; s < subList.length; s += 1) {
      var sub = subList[s];
      var pts = sub && Array.isArray(sub.points) ? sub.points : [];
      if (pts.length === 0) continue;

      var vertices = [];
      var inTangents = [];
      var outTangents = [];

      for (var p = 0; p < pts.length; p += 1) {
        var kp = pts[p];
        var anc = readPt(kp.anchor, docInfo, origin);
        vertices.push(anc);

        var backObj = kp.backward || kp.backwardDirection || kp.leftDirection;
        if (backObj) {
          var back = readPt(backObj, docInfo, origin);
          inTangents.push([back[0] - anc[0], back[1] - anc[1]]);
        } else {
          inTangents.push([0, 0]);
        }

        var fwdObj = kp.forward || kp.forwardDirection || kp.rightDirection;
        if (fwdObj) {
          var fwd = readPt(fwdObj, docInfo, origin);
          outTangents.push([fwd[0] - anc[0], fwd[1] - anc[1]]);
        } else {
          outTangents.push([0, 0]);
        }
      }

      if (vertices.length >= 2) {
        var isClosed = sub.closedSubpath !== false;
        var segCount = isClosed ? vertices.length : (vertices.length - 1);
        var alignedScore = 0;
        var swappedScore = 0;
        for (var seg = 0; seg < segCount; seg += 1) {
          var nIdx = (seg + 1) % vertices.length;
          var vx = vertices[nIdx][0] - vertices[seg][0];
          var vy = vertices[nIdx][1] - vertices[seg][1];
          alignedScore +=
            outTangents[seg][0] * vx + outTangents[seg][1] * vy +
            inTangents[nIdx][0] * -vx + inTangents[nIdx][1] * -vy;
          swappedScore +=
            inTangents[seg][0] * vx + inTangents[seg][1] * vy +
            outTangents[nIdx][0] * -vx + outTangents[nIdx][1] * -vy;
        }
        if (swappedScore > alignedScore + 1e-3) {
          var tmpTangents = inTangents;
          inTangents = outTangents;
          outTangents = tmpTangents;
        }
      }

      paths.push({
        vertices: vertices,
        inTangents: inTangents,
        outTangents: outTangents,
        closed: sub.closedSubpath !== false
      });
    }
  }

  return paths;
}

function interpolateAlphaAt(transparencyStops, offset) {
  if (!Array.isArray(transparencyStops) || transparencyStops.length === 0) {
    return 100;
  }
  var sorted = transparencyStops
    .map(function (t) {
      return {
        offset: clamp01((Number(t.location) || 0) / 4096),
        opacity: clampOpacity(unitToPx(t.opacity, 72, 100))
      };
    })
    .sort(function (a, b) { return a.offset - b.offset; });

  if (offset <= sorted[0].offset) return sorted[0].opacity;
  if (offset >= sorted[sorted.length - 1].offset) return sorted[sorted.length - 1].opacity;

  for (var i = 0; i < sorted.length - 1; i += 1) {
    var s0 = sorted[i];
    var s1 = sorted[i + 1];
    if (offset >= s0.offset && offset <= s1.offset) {
      var span = s1.offset - s0.offset;
      if (span <= 0.0001) return s0.opacity;
      var ratio = (offset - s0.offset) / span;
      return s0.opacity + (s1.opacity - s0.opacity) * ratio;
    }
  }
  return 100;
}

function buildGradientSpecFromAdj(adj, boundsLocal, fillOpacity, docResolution) {
  var grad = adj.gradient || {};
  var colors = Array.isArray(grad.colors) ? grad.colors : [];
  var transparencies = Array.isArray(grad.transparency) ? grad.transparency : [];
  var reverse = !!adj.reverse;

  var stops = colors.map(function (cStop) {
    var rawOff = clamp01((Number(cStop.location) || 0) / 4096);
    var off = reverse ? (1 - rawOff) : rawOff;
    var mid = Number(cStop.midpoint);
    return {
      color: psColorToRgb(cStop.color),
      opacity: interpolateAlphaAt(transparencies, rawOff),
      offset: off,
      midPoint: Number.isFinite(mid) ? clamp01(mid / 100) : 0.5
    };
  }).sort(function (a, b) { return a.offset - b.offset; });

  if (stops.length < 2) {
    return null;
  }

  var gTypeEnum = unwrapEnum(adj.type);
  var isRadial = gTypeEnum === "radial";
  var b = boundsLocal || { left: 0, top: 0, width: 100, height: 100 };
  var w = Math.max(1, b.width);
  var h = Math.max(1, b.height);
  var offsetObj = adj.offset || {};
  var offX = (unitToPx(offsetObj.horizontal, docResolution, 100) / 100) * w;
  var offY = (unitToPx(offsetObj.vertical, docResolution, 100) / 100) * h;
  var cx = b.left + w / 2 + offX;
  var cy = b.top + h / 2 + offY;
  var scalePct = adj.scale !== undefined ? clampOpacity(unitToPx(adj.scale, docResolution, 100)) : 100;
  var scale = Math.max(0.05, scalePct / 100);

  var angleDeg = unitToPx(adj.angle, docResolution, 360);
  if (!Number.isFinite(angleDeg)) angleDeg = 90;
  var rad = (angleDeg * Math.PI) / 180;
  // En Photoshop un ángulo +90 apunta hacia arriba; en coords Y-abajo cos(rad), -sin(rad)
  var dx = Math.cos(rad);
  var dy = -Math.sin(rad);

  var halfSpan = isRadial
    ? (Math.max(w, h) / 2) * scale
    : (Math.abs(w * dx) + Math.abs(h * dy)) * 0.5 * scale;

  var startPoint = isRadial ? [cx, cy] : [cx - dx * halfSpan, cy - dy * halfSpan];
  var endPoint = isRadial ? [cx + halfSpan, cy] : [cx + dx * halfSpan, cy + dy * halfSpan];

  return {
    type: "gradient",
    gradientType: isRadial ? "radial" : "linear",
    opacity: clampOpacity(fillOpacity),
    startPoint: startPoint,
    endPoint: endPoint,
    hiliteLength: 0,
    hiliteAngle: 0,
    stops: stops
  };
}

function getLayerFillOpacity(layerDesc) {
  if (layerDesc && layerDesc.fillOpacity !== undefined) {
    var raw = Number(layerDesc.fillOpacity);
    if (Number.isFinite(raw)) {
      return raw <= 255 && !layerDesc._fillOpacityIsPercent ? Math.round((raw / 255) * 1000) / 10 : clampOpacity(raw);
    }
  }
  return 100;
}

function getLayerOpacity(layerDesc) {
  if (layerDesc && layerDesc.opacity !== undefined) {
    var raw = Number(layerDesc.opacity);
    if (Number.isFinite(raw)) {
      return raw <= 255 && !layerDesc._opacityIsPercent ? Math.round((raw / 255) * 1000) / 10 : clampOpacity(raw);
    }
  }
  return 100;
}

function extractFillsFromLayerDesc(layerDesc, boundsLocal, docResolution) {
  var fills = [];
  if (!layerDesc) return fills;
  var fillEnabled = true;
  if (layerDesc.AGMStrokeStyleInfo && typeof layerDesc.AGMStrokeStyleInfo.fillEnabled === "boolean") {
    fillEnabled = layerDesc.AGMStrokeStyleInfo.fillEnabled;
  }
  if (!fillEnabled) return fills;

  var adjList = Array.isArray(layerDesc.adjustment) ? layerDesc.adjustment : [];
  if (adjList.length === 0) return fills;

  var adj = adjList[0];
  var objType = adj && adj._obj ? adj._obj : "";
  var fillOpacity = getLayerFillOpacity(layerDesc);

  if (objType === "solidColorLayer") {
    fills.push({
      type: "solid",
      color: psColorToRgb(adj.color),
      opacity: fillOpacity
    });
  } else if (objType === "gradientLayer") {
    var gradFill = buildGradientSpecFromAdj(adj, boundsLocal, fillOpacity, docResolution);
    if (gradFill) {
      fills.push(gradFill);
    }
  }
  return fills;
}

function mapPsCap(capVal) {
  var s = unwrapEnum(capVal);
  if (s.indexOf("Round") !== -1 || s === "round") return "round";
  if (s.indexOf("Square") !== -1 || s === "projecting") return "projecting";
  return "butt";
}

function mapPsJoin(joinVal) {
  var s = unwrapEnum(joinVal);
  if (s.indexOf("Round") !== -1 || s === "round") return "round";
  if (s.indexOf("Bevel") !== -1 || s === "bevel") return "bevel";
  return "miter";
}

function mapPsStrokeAlign(alignVal) {
  var s = unwrapEnum(alignVal);
  if (s.indexOf("Inside") !== -1 || s === "inside") return "inside";
  if (s.indexOf("Outside") !== -1 || s === "outside") return "outside";
  return "center";
}

function extractStrokeFromLayerDesc(layerDesc, docResolution) {
  var strokes = [];
  var stInfo = layerDesc && layerDesc.AGMStrokeStyleInfo;
  if (!stInfo || stInfo.strokeEnabled !== true) {
    return strokes;
  }

  var width = unitToPx(stInfo.strokeStyleLineWidth, docResolution, 100);
  if (!(width > 0)) width = 1;

  var content = stInfo.strokeStyleContent || {};
  var color = psColorToRgb(content.color);
  var opacity = stInfo.strokeStyleOpacity !== undefined
    ? clampOpacity(unitToPx(stInfo.strokeStyleOpacity, docResolution, 100))
    : 100;

  var dashes = [];
  if (Array.isArray(stInfo.strokeStyleLineDashSet) && stInfo.strokeStyleLineDashSet.length > 0) {
    for (var i = 0; i < stInfo.strokeStyleLineDashSet.length; i += 1) {
      var dVal = unitToPx(stInfo.strokeStyleLineDashSet[i], docResolution, 100);
      if (dVal > 0) dashes.push(dVal * width);
    }
  }

  strokes.push({
    type: "solid",
    color: color,
    opacity: opacity,
    width: width,
    cap: mapPsCap(stInfo.strokeStyleLineCapType),
    join: mapPsJoin(stInfo.strokeStyleLineJoinType),
    miterLimit: Number(stInfo.strokeStyleMiterLimit) || 4,
    align: mapPsStrokeAlign(stInfo.strokeStyleLineAlignment),
    dashes: dashes
  });

  return strokes;
}

function computePathsBounds(paths) {
  var minX = Infinity;
  var minY = Infinity;
  var maxX = -Infinity;
  var maxY = -Infinity;
  for (var i = 0; i < paths.length; i += 1) {
    var verts = paths[i].vertices || [];
    for (var j = 0; j < verts.length; j += 1) {
      var v = verts[j];
      if (v[0] < minX) minX = v[0];
      if (v[1] < minY) minY = v[1];
      if (v[0] > maxX) maxX = v[0];
      if (v[1] > maxY) maxY = v[1];
    }
  }
  if (!Number.isFinite(minX)) return null;
  return {
    left: minX,
    top: minY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY)
  };
}

function buildOtId(docInfo, layerDesc, fallbackCounter) {
  var docId = docInfo && docInfo.docId ? String(docInfo.docId) : "doc";
  var lyrId = layerDesc && layerDesc.layerID !== undefined
    ? String(layerDesc.layerID)
    : String(fallbackCounter || 0);
  return "ps_" + docId + "_" + lyrId;
}

function buildShapeNodeFromDescriptors(layerDesc, vectorMaskDesc, docInfo, origin, nodeCounter) {
  var ox = origin ? origin.x : 0;
  var oy = origin ? origin.y : 0;
  var res = (docInfo && docInfo.resolution) || 72;
  var pathContents = vectorMaskDesc && vectorMaskDesc.pathContents ? vectorMaskDesc.pathContents : vectorMaskDesc;
  var paths = extractPathsFromVectorMask(pathContents, docInfo, origin);
  if (paths.length === 0) {
    return null;
  }

  var boundsRaw = getBoundsPx(layerDesc.boundsNoEffects || layerDesc.bounds, docInfo);
  var boundsLocal = boundsRaw
    ? {
        left: boundsRaw.left - ox,
        top: boundsRaw.top - oy,
        width: boundsRaw.width,
        height: boundsRaw.height
      }
    : computePathsBounds(paths);

  var fills = extractFillsFromLayerDesc(layerDesc, boundsLocal, res);
  var strokes = extractStrokeFromLayerDesc(layerDesc, res);

  var common = {
    id: "ps_node_" + (nodeCounter || 1),
    otId: buildOtId(docInfo, layerDesc, nodeCounter),
    name: String((layerDesc && layerDesc.name) || ("Forma " + (nodeCounter || 1))),
    visible: layerDesc ? (layerDesc.visible !== false) : true,
    opacity: getLayerOpacity(layerDesc),
    blendMode: mapPsBlendMode(layerDesc && layerDesc.mode),
    fills: fills,
    strokes: strokes
  };

  if (paths.length === 1) {
    common.type = "shape";
    common.path = paths[0];
  } else {
    common.type = "compound";
    common.paths = paths;
  }
  return common;
}

function mapPsJustification(alignVal) {
  var s = unwrapEnum(alignVal);
  if (s === "center") return "center";
  if (s === "right") return "right";
  if (s.indexOf("justify") !== -1 || s === "full") return "full";
  return "left";
}

function extractTextStyleProps(ts, docResolution, scaleFactor) {
  var s = ts || {};
  var rawSize = unitToPx(s.impliedFontSize !== undefined ? s.impliedFontSize : s.size, docResolution, 100);
  if (!(rawSize > 0)) {
    rawSize = 24;
  } else if (s.impliedFontSize === undefined && Number.isFinite(scaleFactor) && scaleFactor > 0) {
    rawSize = rawSize * scaleFactor;
  }

  var hasColor = !!s.color;
  var leadingRaw = s.leading !== undefined ? unitToPx(s.leading, docResolution, 100) : 0;
  var autoLeading = s.autoLeading !== false && !(leadingRaw > 0);

  return {
    font: String(s.fontPostScriptName || s.fontName || "ArialMT"),
    fontSize: rawSize,
    applyFill: s.syntheticFill !== false && hasColor !== false,
    fillColor: hasColor ? psColorToRgb(s.color) : [1, 1, 1],
    applyStroke: false,
    strokeColor: [0, 0, 0],
    strokeWidth: 0,
    tracking: Number(s.tracking) || 0,
    baselineShift: s.baselineShift !== undefined ? unitToPx(s.baselineShift, docResolution, 100) : 0,
    horizontalScale: Number(s.horizontalScale) || 100,
    verticalScale: Number(s.verticalScale) || 100,
    autoLeading: autoLeading,
    leading: leadingRaw > 0 ? leadingRaw : rawSize * 1.2
  };
}

function extractTextFromLayerDesc(layerDesc, docInfo, origin, nodeCounter) {
  var tk = layerDesc && layerDesc.textKey;
  if (!tk) return null;

  var ox = origin ? origin.x : 0;
  var oy = origin ? origin.y : 0;
  var res = (docInfo && docInfo.resolution) || 72;

  var contents = String(tk.textKey || "")
    .replace(/\r\n/g, "\r")
    .replace(/\n/g, "\r");

  var shapes = Array.isArray(tk.textShape) ? tk.textShape : [];
  var ts0 = shapes[0] || {};
  var shapeChar = unwrapEnum(ts0.char);
  var textKind = shapeChar === "box" ? "area" : "point";

  var mat = tk.transform || ts0.transform || {};
  var xx = Number(mat.xx);
  var xy = Number(mat.xy);
  if (!Number.isFinite(xx)) xx = 1;
  if (!Number.isFinite(xy)) xy = 0;
  var scaleFactor = Math.hypot(xx, xy) || 1;
  var rotDeg = Math.atan2(xy, xx) * (180 / Math.PI);

  var clickPt = tk.textClickPoint
    ? readPt(tk.textClickPoint, docInfo, origin)
    : null;
  var lyrBounds = getBoundsPx(layerDesc.boundsNoEffects || layerDesc.bounds, docInfo);
  var fallbackLeft = lyrBounds ? (lyrBounds.left - ox) : 0;
  var fallbackTop = lyrBounds ? (lyrBounds.top - oy) : 0;
  var visualBounds = (lyrBounds && lyrBounds.width > 0 && lyrBounds.height > 0)
    ? {
        left: lyrBounds.left - ox,
        top: lyrBounds.top - oy,
        width: lyrBounds.width,
        height: lyrBounds.height
      }
    : null;

  var styleRanges = Array.isArray(tk.textStyleRange) ? tk.textStyleRange : [];
  var paraRanges = Array.isArray(tk.paragraphStyleRange) ? tk.paragraphStyleRange : [];
  var just = "left";
  if (paraRanges[0] && paraRanges[0].paragraphStyle && paraRanges[0].paragraphStyle.align) {
    just = mapPsJustification(paraRanges[0].paragraphStyle.align);
  }

  var anchor = clickPt || [fallbackLeft, fallbackTop + 24];
  var box = null;

  if (textKind === "area") {
    var bObj = ts0.bounds || tk.bounds || {};
    var fullW = docInfo.docWidth || docInfo.width;
    var fullH = docInfo.docHeight || docInfo.height;
    var bLeft = unitToPx(bObj.left, res, fullW);
    var bTop = unitToPx(bObj.top, res, fullH);
    var bRight = unitToPx(bObj.right, res, fullW);
    var bBottom = unitToPx(bObj.bottom, res, fullH);
    var bw = Math.max(4, Math.abs(bRight - bLeft) * scaleFactor);
    var bh = Math.max(4, Math.abs(bBottom - bTop) * scaleFactor);

    var tx = mat.tx !== undefined
      ? ((typeof mat.tx === "number" ? mat.tx * (res / 72) : unitToPx(mat.tx, res, fullW)) - ox)
      : (clickPt ? clickPt[0] : fallbackLeft);
    var ty = mat.ty !== undefined
      ? ((typeof mat.ty === "number" ? mat.ty * (res / 72) : unitToPx(mat.ty, res, fullH)) - oy)
      : (clickPt ? clickPt[1] : fallbackTop);

    box = {
      left: tx + bLeft * scaleFactor,
      top: ty + bTop * scaleFactor,
      width: bw,
      height: bh
    };

    if (visualBounds && Math.abs(rotDeg) < 1) {
      var overlapsVisual =
        visualBounds.left >= box.left - 8 &&
        visualBounds.left <= box.left + bw + 8 &&
        visualBounds.top >= box.top - 8 &&
        visualBounds.top <= box.top + bh + 8;
      if (!overlapsVisual) {
        if (just === "center") {
          box.left = visualBounds.left + (visualBounds.width - bw) / 2;
        } else if (just === "right") {
          box.left = visualBounds.left + visualBounds.width - bw;
        } else {
          box.left = visualBounds.left;
        }
        box.top = visualBounds.top;
      }
    }
  }

  var baseStyle = extractTextStyleProps(
    styleRanges[0] ? styleRanges[0].textStyle : {},
    res,
    scaleFactor
  );
  baseStyle.justification = just;

  var runs = [];
  for (var i = 0; i < styleRanges.length; i += 1) {
    var sr = styleRanges[i];
    if (!sr || typeof sr.from !== "number" || typeof sr.to !== "number") continue;
    var sIdx = Math.max(0, Math.min(contents.length, sr.from));
    var eIdx = Math.max(0, Math.min(contents.length, sr.to));
    if (eIdx > sIdx) {
      var st = extractTextStyleProps(sr.textStyle, res, scaleFactor);
      runs.push({
        start: sIdx,
        end: eIdx,
        font: st.font,
        fontSize: st.fontSize,
        applyFill: st.applyFill,
        fillColor: st.fillColor,
        applyStroke: st.applyStroke,
        strokeColor: st.strokeColor,
        strokeWidth: st.strokeWidth,
        tracking: st.tracking,
        baselineShift: st.baselineShift,
        horizontalScale: st.horizontalScale,
        verticalScale: st.verticalScale
      });
    }
  }

  var firstLine = contents.split("\r")[0].trim();
  var defaultName = firstLine ? firstLine.slice(0, 32) : ("Texto " + (nodeCounter || 1));

  return {
    type: "text",
    id: "ps_node_" + (nodeCounter || 1),
    otId: buildOtId(docInfo, layerDesc, nodeCounter),
    name: String((layerDesc && layerDesc.name) || defaultName),
    visible: layerDesc ? (layerDesc.visible !== false) : true,
    opacity: getLayerOpacity(layerDesc),
    blendMode: mapPsBlendMode(layerDesc && layerDesc.mode),
    textKind: textKind,
    contents: contents,
    anchor: anchor,
    box: box,
    visualBounds: visualBounds,
    textPath: null,
    rotation: rotDeg,
    scale: [100, 100],
    baseStyle: baseStyle,
    runs: runs
  };
}

function buildRasterNode(layerDesc, filePath, boundsPx, scaleFactor, docInfo, origin, nodeCounter) {
  var ox = origin ? origin.x : 0;
  var oy = origin ? origin.y : 0;
  return {
    type: "raster",
    id: "ps_node_" + (nodeCounter || 1),
    otId: buildOtId(docInfo, layerDesc, nodeCounter),
    name: String((layerDesc && layerDesc.name) || ("Imagen " + (nodeCounter || 1))),
    visible: layerDesc ? (layerDesc.visible !== false) : true,
    opacity: getLayerOpacity(layerDesc),
    blendMode: mapPsBlendMode(layerDesc && layerDesc.mode),
    filePath: String(filePath),
    isTempAsset: true,
    bounds: {
      left: boundsPx.left - ox,
      top: boundsPx.top - oy,
      width: Math.max(1, boundsPx.width),
      height: Math.max(1, boundsPx.height)
    },
    scaleFactor: Number(scaleFactor) || 1
  };
}

function ensureMaskGeometry(baseNode) {
  if (baseNode.type === "shape" && baseNode.path) {
    return Object.assign({}, baseNode, { isClippingMask: true });
  }
  if (baseNode.type === "compound" && Array.isArray(baseNode.paths) && baseNode.paths.length > 0) {
    return Object.assign({}, baseNode, { isClippingMask: true });
  }
  if (baseNode.type === "raster" && baseNode.bounds) {
    var b = baseNode.bounds;
    return {
      type: "shape",
      id: baseNode.id + "_mask",
      otId: baseNode.otId,
      name: baseNode.name + " [Mask]",
      visible: true,
      opacity: 100,
      blendMode: "normal",
      isClippingMask: true,
      path: {
        vertices: [
          [b.left, b.top],
          [b.left + b.width, b.top],
          [b.left + b.width, b.top + b.height],
          [b.left, b.top + b.height]
        ],
        inTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
        outTangents: [[0, 0], [0, 0], [0, 0], [0, 0]],
        closed: true
      },
      fills: [],
      strokes: []
    };
  }
  return null;
}

/**
 * En Photoshop los clipping masks son capas hermanas ENCIMA de una capa base
 * marcadas con `group: true` (`isClippedToBase: true`).
 * Esta función agrupa la racha consecutiva de capas clipeadas + la capa base
 * inmediatamente debajo en un grupo IR v1 con `clipped: true`.
 */
function foldClippedSiblingNodes(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return [];
  }
  var result = [];
  var pendingClipped = [];

  for (var i = 0; i < items.length; i += 1) {
    var item = items[i];
    if (!item || !item.node) continue;

    if (item.isClippedToBase) {
      pendingClipped.push(item.node);
      continue;
    }

    if (pendingClipped.length > 0) {
      var maskNode = ensureMaskGeometry(item.node);
      if (maskNode) {
        result.push({
          type: "group",
          id: "ps_clip_" + (item.node.id || i),
          otId: item.node.otId,
          name: item.node.name || "Clip",
          visible: item.node.visible !== false,
          opacity: 100,
          blendMode: item.node.blendMode || "normal",
          clipped: true,
          children: [maskNode].concat(pendingClipped)
        });
      } else {
        result = result.concat(pendingClipped);
        result.push(item.node);
      }
      pendingClipped = [];
    } else {
      result.push(item.node);
    }
  }

  if (pendingClipped.length > 0) {
    result = result.concat(pendingClipped);
  }
  return result;
}

function extractGuidesFromDescriptors(guidesList, docInfo, origin) {
  var ox = origin ? origin.x : 0;
  var oy = origin ? origin.y : 0;
  var res = (docInfo && docInfo.resolution) || 72;
  var out = [];
  if (!Array.isArray(guidesList)) return out;

  for (var i = 0; i < guidesList.length; i += 1) {
    var g = guidesList[i];
    if (!g) continue;
    var ori = unwrapEnum(g.orientation);
    var pos = unitToPx(g.position, res, ori === "horizontal" ? docInfo.height : docInfo.width);
    if (ori === "horizontal") {
      out.push({ orientation: "horizontal", position: pos - oy });
    } else if (ori === "vertical") {
      out.push({ orientation: "vertical", position: pos - ox });
    }
  }
  return out;
}

function collectSwatchesFromNodes(nodes, fgColor, bgColor) {
  var seen = {};
  var swatches = [];

  function addRgb(rgb, label) {
    if (!Array.isArray(rgb) || rgb.length < 3) return;
    var r = Math.round(clamp01(rgb[0]) * 255);
    var g = Math.round(clamp01(rgb[1]) * 255);
    var b = Math.round(clamp01(rgb[2]) * 255);
    var key = r + "," + g + "," + b;
    if (seen[key]) return;
    seen[key] = true;
    swatches.push({
      name: label || ("PS " + r + "-" + g + "-" + b),
      color: [r / 255, g / 255, b / 255]
    });
  }

  function walk(list) {
    if (!Array.isArray(list)) return;
    for (var i = 0; i < list.length; i += 1) {
      var n = list[i];
      if (!n) continue;
      if (Array.isArray(n.fills)) {
        for (var f = 0; f < n.fills.length; f += 1) {
          var fl = n.fills[f];
          if (fl && fl.type === "solid") addRgb(fl.color);
          if (fl && fl.type === "gradient" && Array.isArray(fl.stops)) {
            for (var s = 0; s < fl.stops.length; s += 1) addRgb(fl.stops[s].color);
          }
        }
      }
      if (Array.isArray(n.strokes)) {
        for (var k = 0; k < n.strokes.length; k += 1) {
          if (n.strokes[k] && n.strokes[k].color) addRgb(n.strokes[k].color);
        }
      }
      if (n.type === "text" && n.baseStyle && n.baseStyle.fillColor) {
        addRgb(n.baseStyle.fillColor);
      }
      if (n.type === "group" && Array.isArray(n.children)) {
        walk(n.children);
      }
    }
  }

  walk(nodes);
  if (swatches.length === 0) {
    if (fgColor) addRgb(psColorToRgb(fgColor), "Frontal PS");
    if (bgColor) addRgb(psColorToRgb(bgColor), "Fondo PS");
  }
  return swatches;
}

function parsePsLayerIdFromOtId(otId) {
  if (!otId || typeof otId !== "string") return null;
  var m = otId.match(/^ps_([^_]+)_(\d+)$/);
  if (!m) return null;
  var layerId = parseInt(m[2], 10);
  if (!Number.isFinite(layerId) || layerId <= 0) return null;
  return {
    docId: String(m[1]),
    layerId: layerId
  };
}

function rgbToPsColor(rgb) {
  var c = Array.isArray(rgb) ? rgb : [0, 0, 0];
  return {
    _obj: "RGBColor",
    red: Math.round(clamp01(Number(c[0]) || 0) * 255),
    grain: Math.round(clamp01(Number(c[1]) || 0) * 255),
    blue: Math.round(clamp01(Number(c[2]) || 0) * 255)
  };
}

var REVERSE_BLEND_MAP = {
  normal: "normal",
  multiply: "multiply",
  screen: "screen",
  overlay: "overlay",
  darken: "darken",
  lighten: "lighten",
  color_dodge: "colorDodge",
  color_burn: "colorBurn",
  hard_light: "hardLight",
  soft_light: "softLight",
  difference: "difference",
  exclusion: "exclusion",
  hue: "hue",
  saturation: "saturation",
  color: "color",
  luminosity: "luminosity"
};

function mapBlendModeToPs(modeStr) {
  return REVERSE_BLEND_MAP[String(modeStr || "normal")] || "normal";
}

function makePsPaintPt(x, y) {
  return {
    _obj: "paint",
    horizontal: { _unit: "pixelsUnit", _value: Number(x) || 0 },
    vertical: { _unit: "pixelsUnit", _value: Number(y) || 0 }
  };
}

function buildPathComponentsFromIR(paths, offsetX, offsetY) {
  var ox = Number(offsetX) || 0;
  var oy = Number(offsetY) || 0;
  var list = Array.isArray(paths) ? paths : [];
  var components = [];

  for (var i = 0; i < list.length; i += 1) {
    var pathData = list[i];
    if (!pathData || !Array.isArray(pathData.vertices) || pathData.vertices.length === 0) {
      continue;
    }
    var verts = pathData.vertices;
    var inT = Array.isArray(pathData.inTangents) ? pathData.inTangents : [];
    var outT = Array.isArray(pathData.outTangents) ? pathData.outTangents : [];
    var points = [];

    for (var p = 0; p < verts.length; p += 1) {
      var v = verts[p];
      var ax = (Number(v[0]) || 0) + ox;
      var ay = (Number(v[1]) || 0) + oy;
      var it = Array.isArray(inT[p]) ? inT[p] : [0, 0];
      var ot = Array.isArray(outT[p]) ? outT[p] : [0, 0];
      var ix = Number(it[0]) || 0;
      var iy = Number(it[1]) || 0;
      var otx = Number(ot[0]) || 0;
      var oty = Number(ot[1]) || 0;
      var smooth = Math.hypot(ix, iy) > 0.01 || Math.hypot(otx, oty) > 0.01;

      points.push({
        _obj: "pathPoint",
        anchor: makePsPaintPt(ax, ay),
        backward: makePsPaintPt(ax + ix, ay + iy),
        forward: makePsPaintPt(ax + otx, ay + oty),
        smooth: smooth
      });
    }

    components.push({
      _obj: "pathComponent",
      shapeOperation: { _enum: "shapeOperation", _value: "add" },
      subpathListKey: [
        {
          _obj: "subpathsList",
          closedSubpath: pathData.closed !== false,
          points: points
        }
      ]
    });
  }

  return components;
}

function buildFillContentDescriptor(node) {
  var fills = node && Array.isArray(node.fills) ? node.fills : [];
  var color = [1, 1, 1];
  if (fills.length > 0 && fills[0]) {
    if (fills[0].type === "gradient" && Array.isArray(fills[0].stops) && fills[0].stops.length > 0) {
      color = fills[0].stops[0].color || color;
    } else if (fills[0].color) {
      color = fills[0].color;
    }
  }
  return {
    _obj: "solidColorLayer",
    color: rgbToPsColor(color)
  };
}

function buildStrokeStyleDescriptor(node) {
  var fills = node && Array.isArray(node.fills) ? node.fills : [];
  var strokes = node && Array.isArray(node.strokes) ? node.strokes : [];
  var fillEnabled = fills.length > 0;
  var hasStroke = strokes.length > 0 && !!strokes[0];
  var st = hasStroke ? strokes[0] : {};
  var width = hasStroke && Number(st.width) > 0 ? Number(st.width) : 1;
  var opacity = hasStroke ? clampOpacity(st.opacity) : 100;
  var color = [0, 0, 0];
  if (hasStroke) {
    if (st.type === "gradient" && Array.isArray(st.stops) && st.stops.length > 0) {
      color = st.stops[0].color || color;
    } else if (st.color) {
      color = st.color;
    }
  }

  var capEnum = st.cap === "round"
    ? "strokeStyleRoundCap"
    : (st.cap === "projecting" ? "strokeStyleSquareCap" : "strokeStyleButtCap");
  var joinEnum = st.join === "round"
    ? "strokeStyleRoundJoin"
    : (st.join === "bevel" ? "strokeStyleBevelJoin" : "strokeStyleMiterJoin");
  var alignEnum = st.align === "inside"
    ? "strokeStyleAlignInside"
    : (st.align === "outside" ? "strokeStyleAlignOutside" : "strokeStyleAlignCenter");

  var dashSet = [];
  if (hasStroke && Array.isArray(st.dashes)) {
    for (var i = 0; i < st.dashes.length; i += 1) {
      var d = Number(st.dashes[i]);
      if (d > 0) dashSet.push(d / width);
    }
  }

  return {
    _obj: "strokeStyle",
    strokeStyleVersion: 2,
    strokeEnabled: hasStroke,
    fillEnabled: fillEnabled,
    strokeStyleLineWidth: { _unit: "pixelsUnit", _value: width },
    strokeStyleLineDashSet: dashSet,
    strokeStyleLineDashOffset: { _unit: "pointsUnit", _value: 0 },
    strokeStyleMiterLimit: Number(st.miterLimit) >= 1 ? Number(st.miterLimit) : 4,
    strokeStyleLineCapType: { _enum: "strokeStyleLineCapType", _value: capEnum },
    strokeStyleLineJoinType: { _enum: "strokeStyleLineJoinType", _value: joinEnum },
    strokeStyleLineAlignment: { _enum: "strokeStyleLineAlignment", _value: alignEnum },
    strokeStyleScaleLock: false,
    strokeStyleStrokeAdjust: false,
    strokeStyleLineArrowheadStart: false,
    strokeStyleLineArrowheadEnd: false,
    strokeStyleBlendMode: { _enum: "blendMode", _value: "normal" },
    strokeStyleOpacity: { _unit: "percentUnit", _value: opacity },
    strokeStyleContent: {
      _obj: "solidColorLayer",
      color: rgbToPsColor(color)
    }
  };
}

function reverseJustToPs(just) {
  if (just === "center") return "center";
  if (just === "right") return "right";
  if (just === "full") return "justifyLeft";
  return "left";
}

function buildTextStyleDesc(st, res) {
  var s = st || {};
  var fontSizePx = Number(s.fontSize) > 0 ? Number(s.fontSize) : 24;
  var fontSizePt = (fontSizePx * 72) / res;
  var out = {
    _obj: "textStyle",
    fontPostScriptName: String(s.font || "ArialMT"),
    size: { _unit: "pointsUnit", _value: fontSizePt },
    color: rgbToPsColor(s.applyFill === false ? [1, 1, 1] : (s.fillColor || [1, 1, 1])),
    tracking: Number(s.tracking) || 0,
    autoLeading: s.autoLeading !== false
  };
  if (s.autoLeading === false && Number(s.leading) > 0) {
    out.leading = { _unit: "pointsUnit", _value: (Number(s.leading) * 72) / res };
  }
  if (typeof s.baselineShift === "number" && s.baselineShift !== 0) {
    out.baselineShift = { _unit: "pointsUnit", _value: (Number(s.baselineShift) * 72) / res };
  }
  if (typeof s.horizontalScale === "number" && s.horizontalScale > 0) {
    out.horizontalScale = Number(s.horizontalScale);
  }
  if (typeof s.verticalScale === "number" && s.verticalScale > 0) {
    out.verticalScale = Number(s.verticalScale);
  }
  return out;
}

function buildTextLayerDescriptor(node, docInfo, offsetX, offsetY, existingTextKey) {
  var res = (docInfo && docInfo.resolution) || 72;
  var fullW = Math.max(1, (docInfo && (docInfo.docWidth || docInfo.width)) || 1080);
  var fullH = Math.max(1, (docInfo && (docInfo.docHeight || docInfo.height)) || 1080);
  var ox = Number(offsetX) || 0;
  var oy = Number(offsetY) || 0;

  var contents = String((node && node.contents) || "").replace(/\r\n/g, "\r").replace(/\n/g, "\r");
  var isArea = node && node.textKind === "area";
  var base = (node && node.baseStyle) || {};

  var clickX = 100;
  var clickY = 100;
  var textShape;

  if (isArea) {
    var b = (node && node.box) || { left: 0, top: 0, width: 300, height: 150 };
    var bwPt = (Math.max(4, Number(b.width) || 300) * 72) / res;
    var bhPt = (Math.max(4, Number(b.height) || 150) * 72) / res;
    clickX = (Number(b.left) || 0) + ox;
    clickY = (Number(b.top) || 0) + oy;
    textShape = [
      {
        _obj: "textShape",
        char: { _enum: "char", _value: "box" },
        orientation: { _enum: "orientation", _value: "horizontal" },
        bounds: {
          _obj: "rectangle",
          top: { _unit: "pointsUnit", _value: 0 },
          left: { _unit: "pointsUnit", _value: 0 },
          bottom: { _unit: "pointsUnit", _value: bhPt },
          right: { _unit: "pointsUnit", _value: bwPt }
        }
      }
    ];
  } else {
    var anc = (node && Array.isArray(node.anchor)) ? node.anchor : [100, 100];
    clickX = (Number(anc[0]) || 0) + ox;
    clickY = (Number(anc[1]) || 0) + oy;
    textShape = [
      {
        _obj: "textShape",
        char: { _enum: "char", _value: "paint" },
        orientation: { _enum: "orientation", _value: "horizontal" }
      }
    ];
  }

  var textClickPoint = existingTextKey && existingTextKey.textClickPoint
    ? existingTextKey.textClickPoint
    : {
        _obj: "paint",
        horizontal: { _unit: "percentUnit", _value: (clickX / fullW) * 100 },
        vertical: { _unit: "percentUnit", _value: (clickY / fullH) * 100 }
      };

  var runs = (node && Array.isArray(node.runs) && node.runs.length > 0) ? node.runs : null;
  var styleRanges = [];
  if (runs && contents.length > 0) {
    for (var i = 0; i < runs.length; i += 1) {
      var r = runs[i];
      var from = Math.max(0, Number(r.start) || 0);
      var to = Math.min(contents.length, Number(r.end) || contents.length);
      if (to > from) {
        styleRanges.push({
          _obj: "textStyleRange",
          from: from,
          to: to,
          textStyle: buildTextStyleDesc(r, res)
        });
      }
    }
  }
  if (styleRanges.length === 0) {
    styleRanges.push({
      _obj: "textStyleRange",
      from: 0,
      to: Math.max(1, contents.length),
      textStyle: buildTextStyleDesc(base, res)
    });
  }

  var paragraphStyleRange = [
    {
      _obj: "paragraphStyleRange",
      from: 0,
      to: Math.max(1, contents.length),
      paragraphStyle: {
        _obj: "paragraphStyle",
        align: { _enum: "alignmentType", _value: reverseJustToPs(base.justification) }
      }
    }
  ];

  var textDesc = {
    _obj: "textLayer",
    textKey: contents,
    textClickPoint: textClickPoint,
    textShape: textShape,
    textStyleRange: styleRanges,
    paragraphStyleRange: paragraphStyleRange
  };

  if (existingTextKey && existingTextKey.transform) {
    textDesc.transform = existingTextKey.transform;
  } else if (node && typeof node.rotation === "number" && Math.abs(node.rotation) > 0.01) {
    var rad = (node.rotation * Math.PI) / 180;
    var cos = Math.cos(rad);
    var sin = Math.sin(rad);
    textDesc.transform = {
      _obj: "transform",
      xx: cos,
      xy: sin,
      yx: -sin,
      yy: cos,
      tx: 0,
      ty: 0
    };
  }

  return textDesc;
}

module.exports = {
  unwrapEnum: unwrapEnum,
  unitToPx: unitToPx,
  psColorToRgb: psColorToRgb,
  mapPsBlendMode: mapPsBlendMode,
  getBoundsPx: getBoundsPx,
  extractPathsFromVectorMask: extractPathsFromVectorMask,
  extractFillsFromLayerDesc: extractFillsFromLayerDesc,
  extractStrokeFromLayerDesc: extractStrokeFromLayerDesc,
  buildShapeNodeFromDescriptors: buildShapeNodeFromDescriptors,
  extractTextFromLayerDesc: extractTextFromLayerDesc,
  buildRasterNode: buildRasterNode,
  foldClippedSiblingNodes: foldClippedSiblingNodes,
  extractGuidesFromDescriptors: extractGuidesFromDescriptors,
  collectSwatchesFromNodes: collectSwatchesFromNodes,
  parsePsLayerIdFromOtId: parsePsLayerIdFromOtId,
  rgbToPsColor: rgbToPsColor,
  mapBlendModeToPs: mapBlendModeToPs,
  buildPathComponentsFromIR: buildPathComponentsFromIR,
  buildFillContentDescriptor: buildFillContentDescriptor,
  buildStrokeStyleDescriptor: buildStrokeStyleDescriptor,
  buildTextLayerDescriptor: buildTextLayerDescriptor
};
