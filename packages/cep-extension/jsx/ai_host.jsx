/* Strict ES3 ExtendScript host for Adobe Illustrator (OvertruchoAI) */
var OvertruchoAI = (function () {
  function clamp01(v) {
    if (v < 0) return 0;
    if (v > 1) return 1;
    return v;
  }

  function colorToRgb(colorObj) {
    var r, g, b, c, m, y, k, gray, base, tint, f;
    if (!colorObj) {
      return [0, 0, 0];
    }
    var tn = "";
    try {
      tn = colorObj.typename;
    } catch (e) {
      return [0, 0, 0];
    }

    if (tn === "RGBColor") {
      return [
        clamp01(colorObj.red / 255),
        clamp01(colorObj.green / 255),
        clamp01(colorObj.blue / 255)
      ];
    }

    if (tn === "CMYKColor") {
      c = clamp01(colorObj.cyan / 100);
      m = clamp01(colorObj.magenta / 100);
      y = clamp01(colorObj.yellow / 100);
      k = clamp01(colorObj.black / 100);
      return [
        (1 - c) * (1 - k),
        (1 - m) * (1 - k),
        (1 - y) * (1 - k)
      ];
    }

    if (tn === "GrayColor") {
      gray = clamp01(1 - (colorObj.gray / 100));
      return [gray, gray, gray];
    }

    if (tn === "SpotColor") {
      try {
        base = colorToRgb(colorObj.spot.color);
        tint = typeof colorObj.tint === "number" ? clamp01(colorObj.tint / 100) : 1;
        f = 1 - tint;
        return [
          base[0] * tint + f,
          base[1] * tint + f,
          base[2] * tint + f
        ];
      } catch (eSpot) {
        return [0, 0, 0];
      }
    }

    return [0, 0, 0];
  }

  function mapCap(cap) {
    try {
      if (cap === StrokeCap.ROUNDENDCAP) return "round";
      if (cap === StrokeCap.PROJECTINGENDCAP) return "projecting";
    } catch (e) {}
    return "butt";
  }

  function mapJoin(join) {
    try {
      if (join === StrokeJoin.ROUNDENDJOIN) return "round";
      if (join === StrokeJoin.BEVELENDJOIN) return "bevel";
    } catch (e) {}
    return "miter";
  }

  function mapBlendMode(bm) {
    try {
      if (bm === BlendModes.MULTIPLY) return "multiply";
      if (bm === BlendModes.SCREEN) return "screen";
      if (bm === BlendModes.OVERLAY) return "overlay";
      if (bm === BlendModes.DARKEN) return "darken";
      if (bm === BlendModes.LIGHTEN) return "lighten";
      if (bm === BlendModes.COLORDODGE) return "color_dodge";
      if (bm === BlendModes.COLORBURN) return "color_burn";
      if (bm === BlendModes.HARDLIGHT) return "hard_light";
      if (bm === BlendModes.SOFTLIGHT) return "soft_light";
      if (bm === BlendModes.DIFFERENCE) return "difference";
      if (bm === BlendModes.EXCLUSION) return "exclusion";
      if (bm === BlendModes.HUE) return "hue";
      if (bm === BlendModes.SATURATION) return "saturation";
      if (bm === BlendModes.COLOR) return "color";
      if (bm === BlendModes.LUMINOSITY) return "luminosity";
    } catch (e) {}
    return "normal";
  }

  function getBlendModeSafe(item) {
    try {
      return mapBlendMode(item.blendingMode);
    } catch (e) {
      return "normal";
    }
  }

  function toArtboardPt(pt, abRect) {
    return [pt[0] - abRect[0], abRect[1] - pt[1]];
  }

  function toRelTangent(anchorPt, handlePt) {
    return [handlePt[0] - anchorPt[0], -(handlePt[1] - anchorPt[1])];
  }

  function extractPathGeometry(pathItem, abRect) {
    var pts = pathItem.pathPoints;
    var vertices = [];
    var inTangents = [];
    var outTangents = [];
    var i, pp, anchor;

    for (i = 0; i < pts.length; i += 1) {
      pp = pts[i];
      anchor = pp.anchor;
      vertices.push(toArtboardPt(anchor, abRect));
      inTangents.push(toRelTangent(anchor, pp.leftDirection));
      outTangents.push(toRelTangent(anchor, pp.rightDirection));
    }

    return {
      vertices: vertices,
      inTangents: inTangents,
      outTangents: outTangents,
      closed: !!pathItem.closed
    };
  }

  function extractGradient(gradColor, pathItem, abRect) {
    var grad = gradColor.gradient;
    var isRadial = false;
    try {
      isRadial = (grad.type === GradientType.RADIAL);
    } catch (eType) {}

    var origin = gradColor.origin || [0, 0];
    var len = typeof gradColor.length === "number" ? gradColor.length : 0;
    var angleDeg = typeof gradColor.angle === "number" ? gradColor.angle : 0;
    var angleRad = angleDeg * Math.PI / 180;
    var dx = len * Math.cos(angleRad);
    var dy = len * Math.sin(angleRad);
    var m, det, tx, ty, gb, midX, midY, endAi;

    if (len <= 0.001 && pathItem) {
      try {
        gb = pathItem.geometricBounds; // [left, top, right, bottom]
        if (gb && gb.length === 4) {
          midX = (gb[0] + gb[2]) / 2;
          midY = (gb[1] + gb[3]) / 2;
          if (isRadial) {
            origin = [midX, midY];
            dx = (gb[2] - gb[0]) / 2;
            dy = 0;
          } else {
            origin = [gb[0], midY];
            dx = gb[2] - gb[0];
            dy = 0;
          }
        }
      } catch (eGb) {}
    } else {
      try {
        m = gradColor.matrix;
        if (m) {
          det = m.mValueA * m.mValueD - m.mValueB * m.mValueC;
          if (Math.abs(det) > 1e-6) {
            tx = m.mValueA * dx + m.mValueC * dy;
            ty = m.mValueB * dx + m.mValueD * dy;
            dx = tx;
            dy = ty;
          }
        }
      } catch (eMat) {}
    }

    endAi = [origin[0] + dx, origin[1] + dy];
    var stops = [];
    var i, st;

    for (i = 0; i < grad.gradientStops.length; i += 1) {
      st = grad.gradientStops[i];
      stops.push({
        rampPoint: (typeof st.rampPoint === "number" ? st.rampPoint : 0) / 100,
        midPoint: (typeof st.midPoint === "number" ? st.midPoint : 50) / 100,
        color: colorToRgb(st.color),
        opacity: (typeof st.opacity === "number" ? st.opacity : 100) / 100
      });
    }

    return {
      type: "gradient",
      gradientType: isRadial ? "radial" : "linear",
      startPoint: toArtboardPt(origin, abRect),
      endPoint: toArtboardPt(endAi, abRect),
      hiliteLength: typeof gradColor.hiliteLength === "number" ? gradColor.hiliteLength : 0,
      hiliteAngle: typeof gradColor.hiliteAngle === "number" ? gradColor.hiliteAngle : 0,
      stops: stops,
      opacity: 100
    };
  }

  function detectStrokeAlign(pathItem) {
    try {
      if (typeof pathItem.strokeAlignment !== "undefined") {
        var sa = String(pathItem.strokeAlignment);
        if (sa.indexOf("INSIDE") !== -1) return "inside";
        if (sa.indexOf("OUTSIDE") !== -1) return "outside";
      }
    } catch (e) {}
    return "center";
  }

  function extractStyle(pathItem, abRect) {
    var fills = [];
    var strokes = [];
    var dashes = [];
    var rawDashes, i, gradStroke, alignVal;

    try {
      if (pathItem.filled && pathItem.fillColor && pathItem.fillColor.typename !== "NoColor") {
        if (pathItem.fillColor.typename === "GradientColor") {
          fills.push(extractGradient(pathItem.fillColor, pathItem, abRect));
        } else {
          fills.push({
            type: "solid",
            color: colorToRgb(pathItem.fillColor),
            opacity: 100
          });
        }
      }
    } catch (eFill) {}

    try {
      if (pathItem.stroked && pathItem.strokeColor && pathItem.strokeColor.typename !== "NoColor") {
        try {
          rawDashes = pathItem.strokeDashes;
          if (rawDashes && rawDashes.length > 0) {
            for (i = 0; i < rawDashes.length; i += 1) {
              dashes.push(Number(rawDashes[i]));
            }
          }
        } catch (eDash) {}

        alignVal = detectStrokeAlign(pathItem);

        if (pathItem.strokeColor.typename === "GradientColor") {
          gradStroke = extractGradient(pathItem.strokeColor, pathItem, abRect);
          gradStroke.width = Number(pathItem.strokeWidth) || 1;
          gradStroke.cap = mapCap(pathItem.strokeCap);
          gradStroke.join = mapJoin(pathItem.strokeJoin);
          gradStroke.miterLimit = Number(pathItem.strokeMiterLimit) || 4;
          gradStroke.dashes = dashes;
          gradStroke.align = alignVal;
          strokes.push(gradStroke);
        } else {
          strokes.push({
            type: "solid",
            color: colorToRgb(pathItem.strokeColor),
            opacity: 100,
            width: Number(pathItem.strokeWidth) || 1,
            cap: mapCap(pathItem.strokeCap),
            join: mapJoin(pathItem.strokeJoin),
            miterLimit: Number(pathItem.strokeMiterLimit) || 4,
            dashes: dashes,
            align: alignVal
          });
        }
      }
    } catch (eStroke) {}

    return {
      fills: fills,
      strokes: strokes
    };
  }

  function safeName(item, fallback) {
    try {
      if (item.name && item.name.length > 0) {
        return String(item.name);
      }
    } catch (e) {}
    return fallback;
  }

  function mapJustification(j) {
    try {
      if (j === Justification.CENTER) return "center";
      if (j === Justification.RIGHT) return "right";
      if (
        j === Justification.FULLJUSTIFY ||
        j === Justification.FULLJUSTIFYLASTLINELEFT ||
        j === Justification.FULLJUSTIFYLASTLINECENTER ||
        j === Justification.FULLJUSTIFYLASTLINERIGHT
      ) {
        return "full";
      }
    } catch (e) {}
    return "left";
  }

  function extractCharAttrs(ca) {
    var fontName = "ArialMT";
    var fontSize = 24;
    var applyFill = false;
    var fillColor = [1, 1, 1];
    var applyStroke = false;
    var strokeColor = [0, 0, 0];
    var strokeWidth = 1;
    var tracking = 0;
    var autoLeading = true;
    var leading = 0;
    var baselineShift = 0;
    var horizontalScale = 100;
    var verticalScale = 100;

    try { if (ca.textFont && ca.textFont.name) fontName = String(ca.textFont.name); } catch (e1) {}
    try { if (typeof ca.size === "number") fontSize = Number(ca.size); } catch (e2) {}
    try {
      if (ca.fillColor && ca.fillColor.typename !== "NoColor") {
        applyFill = true;
        fillColor = colorToRgb(ca.fillColor);
      }
    } catch (e3) {}
    try {
      if (ca.strokeColor && ca.strokeColor.typename !== "NoColor") {
        applyStroke = true;
        strokeColor = colorToRgb(ca.strokeColor);
      }
    } catch (e4) {}
    try { if (typeof ca.strokeWeight === "number") strokeWidth = Number(ca.strokeWeight); } catch (e5) {}
    try { if (typeof ca.tracking === "number") tracking = Number(ca.tracking); } catch (e6) {}
    try { if (typeof ca.autoLeading === "boolean") autoLeading = ca.autoLeading; } catch (e7) {}
    try { if (typeof ca.leading === "number") leading = Number(ca.leading); } catch (e8) {}
    try { if (typeof ca.baselineShift === "number") baselineShift = Number(ca.baselineShift); } catch (e9) {}
    try { if (typeof ca.horizontalScale === "number") horizontalScale = Number(ca.horizontalScale); } catch (e10) {}
    try { if (typeof ca.verticalScale === "number") verticalScale = Number(ca.verticalScale); } catch (e11) {}

    return {
      font: fontName,
      fontSize: fontSize,
      applyFill: applyFill,
      fillColor: fillColor,
      applyStroke: applyStroke,
      strokeColor: strokeColor,
      strokeWidth: strokeWidth,
      tracking: tracking,
      autoLeading: autoLeading,
      leading: leading,
      baselineShift: baselineShift,
      horizontalScale: horizontalScale,
      verticalScale: verticalScale
    };
  }

  function charStyleKey(st) {
    return [
      st.font,
      Math.round(st.fontSize * 100),
      st.applyFill ? 1 : 0,
      Math.round(st.fillColor[0] * 255),
      Math.round(st.fillColor[1] * 255),
      Math.round(st.fillColor[2] * 255),
      st.applyStroke ? 1 : 0,
      Math.round(st.strokeColor[0] * 255),
      Math.round(st.strokeColor[1] * 255),
      Math.round(st.strokeColor[2] * 255),
      Math.round(st.strokeWidth * 100),
      Math.round(st.tracking * 10),
      Math.round(st.baselineShift * 10),
      Math.round(st.horizontalScale * 10),
      Math.round(st.verticalScale * 10)
    ].join("|");
  }

  function extractAreaTextBox(item, abRect, rotDeg, matrixObj) {
    var i, pts, pt, minX, maxX, minY, maxY, abPts, cx, cy, ux, uy, vx, vy, lenU, u, v, minU, maxU, minV, maxV, w, h, tl, gb;
    try {
      pts = item.textPath ? item.textPath.pathPoints : null;
      if (pts && pts.length >= 2) {
        abPts = [];
        minX = 1e9;
        minY = 1e9;
        maxX = -1e9;
        maxY = -1e9;
        for (i = 0; i < pts.length; i += 1) {
          pt = toArtboardPt(pts[i].anchor, abRect);
          abPts.push(pt);
          if (pt[0] < minX) minX = pt[0];
          if (pt[1] < minY) minY = pt[1];
          if (pt[0] > maxX) maxX = pt[0];
          if (pt[1] > maxY) maxY = pt[1];
        }

        if (pts.length === 4 && Math.abs(rotDeg) > 0.1 && matrixObj) {
          ux = matrixObj.mValueA;
          uy = -matrixObj.mValueB;
          lenU = Math.sqrt(ux * ux + uy * uy) || 1;
          ux = ux / lenU;
          uy = uy / lenU;
          vx = -uy;
          vy = ux;
          cx = (abPts[0][0] + abPts[1][0] + abPts[2][0] + abPts[3][0]) / 4;
          cy = (abPts[0][1] + abPts[1][1] + abPts[2][1] + abPts[3][1]) / 4;
          minU = 1e9; maxU = -1e9; minV = 1e9; maxV = -1e9;
          for (i = 0; i < abPts.length; i += 1) {
            u = (abPts[i][0] - cx) * ux + (abPts[i][1] - cy) * uy;
            v = (abPts[i][0] - cx) * vx + (abPts[i][1] - cy) * vy;
            if (u < minU) minU = u;
            if (u > maxU) maxU = u;
            if (v < minV) minV = v;
            if (v > maxV) maxV = v;
          }
          w = maxU - minU;
          h = maxV - minV;
          if (w > 0.1 && h > 0.1) {
            return { left: cx - w / 2, top: cy - h / 2, width: w, height: h };
          }
        }

        return {
          left: minX,
          top: minY,
          width: Math.max(4, maxX - minX),
          height: Math.max(4, maxY - minY)
        };
      }
    } catch (ePts) {}

    try {
      if (item.textPath && typeof item.textPath.width === "number" && typeof item.textPath.height === "number") {
        tl = toArtboardPt([item.textPath.left, item.textPath.top], abRect);
        return {
          left: tl[0],
          top: tl[1],
          width: Math.max(4, Number(item.textPath.width)),
          height: Math.max(4, Number(item.textPath.height))
        };
      }
    } catch (eTpPos) {}

    try {
      gb = item.geometricBounds;
      if (gb && gb.length === 4) {
        tl = toArtboardPt([gb[0], gb[1]], abRect);
        return {
          left: tl[0],
          top: tl[1],
          width: Math.max(4, Math.abs(gb[2] - gb[0])),
          height: Math.max(4, Math.abs(gb[1] - gb[3]))
        };
      }
    } catch (eGb) {}

    return { left: 0, top: 0, width: 300, height: 150 };
  }

  function getOrAssignOtId(item, state) {
    var noteStr = "";
    var match, newId;
    try {
      noteStr = String(item.note || "");
      match = noteStr.match(/\[otId:([^\]]+)\]/);
      if (match && match[1]) {
        return String(match[1]);
      }
    } catch (eRead) {}

    newId = "ot_" + (new Date().getTime().toString(36)) + "_" + state.counter;
    try {
      item.note = noteStr.length > 0 ? (noteStr + " [otId:" + newId + "]") : ("[otId:" + newId + "]");
    } catch (eWrite) {}
    return newId;
  }

  function extractTextNode(item, abRect, state) {
    state.counter += 1;
    var nodeId = "ai_" + state.counter;
    var contents = String(item.contents || "")
      .replace(/\r\n/g, "\r")
      .replace(/\n/g, "\r")
      .replace(/\u0003/g, "\r");

    var textKind = "point";
    try {
      if (item.kind === TextType.AREATEXT) textKind = "area";
      else if (item.kind === TextType.PATHTEXT) textKind = "path";
    } catch (eKind) {}

    var sx = 100;
    var sy = 100;
    var rotDeg = 0;
    var m = null;
    try {
      m = item.matrix;
      if (m) {
        rotDeg = -Math.atan2(m.mValueB, m.mValueA) * (180 / Math.PI);
      }
    } catch (eMat) {}

    var anchor = [0, 0];
    var box = null;
    var textPath = null;
    if (textKind === "area") {
      box = extractAreaTextBox(item, abRect, rotDeg, m);
    } else if (textKind === "path") {
      try {
        textPath = extractPathGeometry(item.textPath, abRect);
      } catch (eTP) {}
    } else {
      try {
        anchor = toArtboardPt(item.anchor, abRect);
      } catch (eAnc) {
        try {
          anchor = toArtboardPt(item.position, abRect);
        } catch (ePos) {}
      }
    }

    var justification = "left";
    try {
      justification = mapJustification(item.textRange.paragraphAttributes.justification);
    } catch (eJust) {}

    var baseStyle = null;
    try {
      baseStyle = extractCharAttrs(item.textRange.characterAttributes);
    } catch (eBase) {
      try {
        if (item.textRange.characters.length > 0) {
          baseStyle = extractCharAttrs(item.textRange.characters[0].characterAttributes);
        }
      } catch (eBase2) {}
    }
    if (!baseStyle) {
      baseStyle = extractCharAttrs({});
    }
    baseStyle.justification = justification;

    var runs = [];
    var chars, i, st, key, currentRun;
    try {
      chars = item.textRange.characters;
      if (chars && chars.length > 0 && chars.length <= 600) {
        currentRun = null;
        for (i = 0; i < chars.length; i += 1) {
          st = extractCharAttrs(chars[i].characterAttributes);
          key = charStyleKey(st);
          if (currentRun && currentRun._key === key) {
            currentRun.end = i + 1;
          } else {
            if (currentRun) {
              delete currentRun._key;
              runs.push(currentRun);
            }
            currentRun = {
              _key: key,
              start: i,
              end: i + 1,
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
            };
          }
        }
        if (currentRun) {
          delete currentRun._key;
          runs.push(currentRun);
        }
      }
    } catch (eRuns) {}

    var defaultName = contents.split("\r")[0];
    if (defaultName.length > 32) defaultName = defaultName.slice(0, 32);
    if (!defaultName) defaultName = "Texto " + state.counter;

    return {
      type: "text",
      id: nodeId,
      otId: getOrAssignOtId(item, state),
      name: safeName(item, defaultName),
      visible: !item.hidden,
      opacity: typeof item.opacity === "number" ? item.opacity : 100,
      blendMode: getBlendModeSafe(item),
      textKind: textKind,
      contents: contents,
      anchor: anchor,
      box: box,
      textPath: textPath,
      rotation: rotDeg,
      scale: [sx, sy],
      baseStyle: baseStyle,
      runs: runs
    };
  }

  function sanitizeFileName(name) {
    return String(name || "asset").replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 36);
  }

  function exportItemToPng(item, abRect, scaleFactor, state) {
    state.counter += 1;
    var nodeId = "ai_" + state.counter;
    var scale = Number(scaleFactor) || 2;
    var vb = item.visibleBounds; // [left, top, right, bottom]
    var w = Math.max(2, Math.ceil(Math.abs(vb[2] - vb[0])));
    var h = Math.max(2, Math.ceil(Math.abs(vb[1] - vb[3])));
    var bounds = {
      left: vb[0] - abRect[0],
      top: abRect[1] - vb[1],
      width: w,
      height: h
    };

    var assetsDir = new Folder(Folder.temp.fsName + "/overtrucho-staging");
    if (!assetsDir.exists) {
      assetsDir.create();
    }
    var itemName = safeName(item, "Raster " + state.counter);
    var fileName = "ot_" + sanitizeFileName(itemName) + "_" + (new Date().getTime()) + "_" + state.counter + ".png";
    var outFile = new File(assetsDir.fsName + "/" + fileName);

    var origDoc = app.activeDocument;
    var tmpDoc = null;
    try {
      tmpDoc = app.documents.add(DocumentColorSpace.RGB, w, h);
      var dup = item.duplicate(tmpDoc, ElementPlacement.PLACEATEND);
      var dupVb = dup.visibleBounds;
      var tmpAb = tmpDoc.artboards[0].artboardRect; // [left, top, right, bottom]
      dup.translate(tmpAb[0] - dupVb[0], tmpAb[1] - dupVb[1]);

      var pngOpts = new ExportOptionsPNG24();
      pngOpts.artBoardClipping = true;
      pngOpts.transparency = true;
      pngOpts.antiAliasing = true;
      pngOpts.matte = false;
      pngOpts.horizontalScale = scale * 100;
      pngOpts.verticalScale = scale * 100;

      tmpDoc.exportFile(outFile, ExportType.PNG24, pngOpts);
    } finally {
      if (tmpDoc) {
        try { tmpDoc.close(SaveOptions.DONOTSAVECHANGES); } catch (eClose) {}
      }
      try { app.activeDocument = origDoc; } catch (eOrig) {}
    }

    return {
      type: "raster",
      id: nodeId,
      otId: getOrAssignOtId(item, state),
      name: itemName,
      visible: !item.hidden,
      opacity: typeof item.opacity === "number" ? item.opacity : 100,
      blendMode: getBlendModeSafe(item),
      filePath: outFile.fsName,
      isTempAsset: true,
      bounds: bounds,
      scaleFactor: scale
    };
  }

  function extractNode(item, abRect, state) {
    var tn = item.typename;
    var i, child, node, children, paths, style, styleSource, pItem;

    if (tn === "TextFrame") {
      return extractTextNode(item, abRect, state);
    }

    if (tn === "PlacedItem" || tn === "RasterItem" || tn === "MeshItem" || tn === "PluginItem") {
      return exportItemToPng(item, abRect, state.rasterScale, state);
    }

    state.counter += 1;
    var nodeId = "ai_" + state.counter;

    if (tn === "GroupItem") {
      children = [];
      for (i = 0; i < item.pageItems.length; i += 1) {
        child = extractNode(item.pageItems[i], abRect, state);
        if (child !== null) {
          children.push(child);
        }
      }
      if (children.length === 0) {
        return null;
      }
      return {
        type: "group",
        id: nodeId,
        otId: getOrAssignOtId(item, state),
        name: safeName(item, "Grupo " + state.counter),
        visible: !item.hidden,
        opacity: typeof item.opacity === "number" ? item.opacity : 100,
        blendMode: getBlendModeSafe(item),
        clipped: !!item.clipped,
        children: children
      };
    }

    if (tn === "CompoundPathItem") {
      paths = [];
      styleSource = null;
      var isCmpClip = false;
      for (i = 0; i < item.pathItems.length; i += 1) {
        pItem = item.pathItems[i];
        if (pItem.pathPoints && pItem.pathPoints.length > 0) {
          paths.push(extractPathGeometry(pItem, abRect));
        }
        if (!styleSource && (pItem.filled || pItem.stroked)) {
          styleSource = pItem;
        }
        try {
          if (pItem.clipping) isCmpClip = true;
        } catch (eClipCmp) {}
      }
      if (paths.length === 0) {
        return null;
      }
      if (!styleSource && item.pathItems.length > 0) {
        styleSource = item.pathItems[0];
      }
      style = styleSource ? extractStyle(styleSource, abRect) : { fills: [], strokes: [] };
      return {
        type: "compound",
        id: nodeId,
        otId: getOrAssignOtId(item, state),
        name: safeName(item, "Trazado compuesto " + state.counter),
        visible: !item.hidden,
        opacity: typeof item.opacity === "number" ? item.opacity : 100,
        blendMode: getBlendModeSafe(item),
        isClippingMask: isCmpClip,
        paths: paths,
        fills: style.fills,
        strokes: style.strokes
      };
    }

    if (tn === "PathItem") {
      if (!item.pathPoints || item.pathPoints.length === 0) {
        return null;
      }
      style = extractStyle(item, abRect);
      var isClip = false;
      try {
        isClip = !!item.clipping;
      } catch (eClip) {}
      return {
        type: "shape",
        id: nodeId,
        otId: getOrAssignOtId(item, state),
        name: safeName(item, "Forma " + state.counter),
        visible: !item.hidden,
        opacity: typeof item.opacity === "number" ? item.opacity : 100,
        blendMode: getBlendModeSafe(item),
        isClippingMask: isClip,
        path: extractPathGeometry(item, abRect),
        fills: style.fills,
        strokes: style.strokes
      };
    }

    state.skippedTypes[tn] = (state.skippedTypes[tn] || 0) + 1;
    return null;
  }

  function getActiveArtboard(doc) {
    var idx = doc.artboards.getActiveArtboardIndex();
    var ab = doc.artboards[idx];
    var rect = ab.artboardRect; // [left, top, right, bottom]
    var width = Math.abs(rect[2] - rect[0]);
    var height = Math.abs(rect[1] - rect[3]);
    return {
      name: String(ab.name || "Artboard"),
      width: width,
      height: height,
      rect: [rect[0], rect[1], rect[2], rect[3]]
    };
  }

  function getDocumentInfo() {
    try {
      if (!app.documents || app.documents.length === 0) {
        return OvertruchoJSON.stringify({
          ok: true,
          documentName: "Sin documento",
          artboard: null
        });
      }
      var doc = app.activeDocument;
      var ab = getActiveArtboard(doc);
      return OvertruchoJSON.stringify({
        ok: true,
        documentName: String(doc.name),
        artboard: ab
      });
    } catch (e) {
      return OvertruchoJSON.stringify({
        ok: false,
        error: String(e)
      });
    }
  }

  function extractSelection(optionsJson) {
    try {
      if (!app.documents || app.documents.length === 0) {
        return OvertruchoJSON.stringify({
          ok: false,
          error: "Abr\u00ed un documento en Illustrator primero."
        });
      }

      var doc = app.activeDocument;
      var sel = doc.selection;
      if (!sel || sel.length === 0) {
        return OvertruchoJSON.stringify({
          ok: false,
          error: "Seleccion\u00e1 al menos un trazado o grupo en Illustrator."
        });
      }

      var options = {};
      if (optionsJson && optionsJson.length > 0) {
        options = OvertruchoJSON.parse(optionsJson);
      }

      var ab = getActiveArtboard(doc);
      var state = {
        counter: 0,
        skippedTypes: {},
        rasterize: !!options.rasterize,
        rasterScale: Number(options.rasterScale) || 2
      };
      var nodes = [];
      var i, node, k;

      for (i = 0; i < sel.length; i += 1) {
        if (state.rasterize) {
          node = exportItemToPng(sel[i], ab.rect, state.rasterScale, state);
        } else {
          node = extractNode(sel[i], ab.rect, state);
        }
        if (node !== null) {
          nodes.push(node);
        }
      }

      var warnings = [];
      for (k in state.skippedTypes) {
        if (Object.prototype.hasOwnProperty.call(state.skippedTypes, k)) {
          warnings.push("Omitido (" + state.skippedTypes[k] + "x " + k + "): soporte en pr\u00f3xima fase.");
        }
      }

      if (nodes.length === 0) {
        return OvertruchoJSON.stringify({
          ok: false,
          error: warnings.length > 0 ? warnings.join(" ") : "No se encontraron vectores v\u00e1lidos en la selecci\u00f3n."
        });
      }

      var payload = {
        version: 1,
        sourceApp: "ILST",
        action: "push_artwork",
        artboard: {
          name: ab.name,
          width: ab.width,
          height: ab.height
        },
        options: {
          splitShapes: options.splitShapes !== false,
          centerAnchor: options.centerAnchor !== false,
          detectParametric: options.detectParametric !== false,
          updateMode: !!options.updateMode,
          rasterize: !!options.rasterize,
          rasterScale: Number(options.rasterScale) || 2
        },
        nodes: nodes,
        warnings: warnings
      };

      return OvertruchoJSON.stringify({
        ok: true,
        payload: payload,
        warnings: warnings
      });
    } catch (e) {
      return OvertruchoJSON.stringify({
        ok: false,
        error: "Error leyendo selecci\u00f3n: " + String(e)
      });
    }
  }

  function extractArtboardForComp() {
    try {
      if (!app.documents || app.documents.length === 0) {
        return OvertruchoJSON.stringify({
          ok: false,
          error: "Abr\u00ed un documento en Illustrator primero."
        });
      }
      var doc = app.activeDocument;
      var ab = getActiveArtboard(doc);
      var payload = {
        version: 1,
        sourceApp: "ILST",
        action: "create_comp",
        artboard: {
          name: ab.name,
          width: ab.width,
          height: ab.height
        }
      };
      return OvertruchoJSON.stringify({
        ok: true,
        payload: payload
      });
    } catch (e) {
      return OvertruchoJSON.stringify({
        ok: false,
        error: "Error leyendo artboard: " + String(e)
      });
    }
  }

  function extractGuides() {
    try {
      if (!app.documents || app.documents.length === 0) {
        return OvertruchoJSON.stringify({
          ok: false,
          error: "Abr\u00ed un documento en Illustrator primero."
        });
      }
      var doc = app.activeDocument;
      var ab = getActiveArtboard(doc);
      var guides = [];
      var seen = {};
      var i, pItem, p0, p1, key, pos;

      for (i = 0; i < doc.pathItems.length; i += 1) {
        pItem = doc.pathItems[i];
        if (!pItem.guides || !pItem.pathPoints || pItem.pathPoints.length < 2) {
          continue;
        }
        p0 = toArtboardPt(pItem.pathPoints[0].anchor, ab.rect);
        p1 = toArtboardPt(pItem.pathPoints[1].anchor, ab.rect);

        if (Math.abs(p0[0] - p1[0]) < 0.5) {
          pos = Math.round(p0[0] * 100) / 100;
          key = "v_" + Math.round(pos * 10);
          if (!seen[key]) {
            seen[key] = true;
            guides.push({ orientation: "vertical", position: pos });
          }
        } else if (Math.abs(p0[1] - p1[1]) < 0.5) {
          pos = Math.round(p0[1] * 100) / 100;
          key = "h_" + Math.round(pos * 10);
          if (!seen[key]) {
            seen[key] = true;
            guides.push({ orientation: "horizontal", position: pos });
          }
        }
      }

      if (guides.length === 0) {
        return OvertruchoJSON.stringify({
          ok: false,
          error: "No se encontraron gu\u00edas rectas en el documento activo."
        });
      }

      return OvertruchoJSON.stringify({
        ok: true,
        payload: {
          version: 1,
          sourceApp: "ILST",
          action: "push_guides",
          artboard: {
            name: ab.name,
            width: ab.width,
            height: ab.height
          },
          guides: guides
        }
      });
    } catch (e) {
      return OvertruchoJSON.stringify({
        ok: false,
        error: "Error leyendo gu\u00edas: " + String(e)
      });
    }
  }

  function toHexByte(n) {
    var v = Math.round(clamp01(n) * 255);
    var hex = v.toString(16).toUpperCase();
    return hex.length === 1 ? ("0" + hex) : hex;
  }

  function rgbToHex(rgb) {
    return "#" + toHexByte(rgb[0]) + toHexByte(rgb[1]) + toHexByte(rgb[2]);
  }

  function colorKey(rgb) {
    return Math.round(clamp01(rgb[0]) * 255) + "_" +
      Math.round(clamp01(rgb[1]) * 255) + "_" +
      Math.round(clamp01(rgb[2]) * 255);
  }

  function pushUniqueColor(rgb, name, outList, seenMap) {
    var key = colorKey(rgb);
    if (seenMap[key]) {
      return;
    }
    seenMap[key] = true;
    outList.push({
      name: name || rgbToHex(rgb),
      color: [rgb[0], rgb[1], rgb[2]]
    });
  }

  function collectFromColorObj(colorObj, outList, seenMap) {
    var tn = "";
    var i, rgb, spotName, tintVal, stops;
    if (!colorObj) return;
    try {
      tn = colorObj.typename;
    } catch (e) {
      return;
    }
    if (tn === "NoColor" || tn === "PatternColor") {
      return;
    }
    if (tn === "GradientColor") {
      try {
        stops = colorObj.gradient.gradientStops;
        for (i = 0; i < stops.length; i += 1) {
          collectFromColorObj(stops[i].color, outList, seenMap);
        }
      } catch (eGrad) {}
      return;
    }
    if (tn === "SpotColor") {
      rgb = colorToRgb(colorObj);
      spotName = rgbToHex(rgb);
      try {
        if (colorObj.spot && colorObj.spot.name) {
          spotName = String(colorObj.spot.name);
          tintVal = typeof colorObj.tint === "number" ? Math.round(colorObj.tint) : 100;
          if (tintVal < 100) {
            spotName += " (" + tintVal + "%)";
          }
        }
      } catch (eSpot) {}
      pushUniqueColor(rgb, spotName, outList, seenMap);
      return;
    }
    if (tn === "RGBColor" || tn === "CMYKColor" || tn === "GrayColor") {
      rgb = colorToRgb(colorObj);
      pushUniqueColor(rgb, rgbToHex(rgb), outList, seenMap);
    }
  }

  function collectColorsFromItem(item, outList, seenMap) {
    var tn = "";
    var i, ca;
    if (!item) return;
    try {
      if (item.hidden) return;
      tn = item.typename;
    } catch (e) {
      return;
    }

    if (tn === "GroupItem") {
      for (i = 0; i < item.pageItems.length; i += 1) {
        collectColorsFromItem(item.pageItems[i], outList, seenMap);
      }
      return;
    }

    if (tn === "CompoundPathItem") {
      for (i = 0; i < item.pathItems.length; i += 1) {
        collectColorsFromItem(item.pathItems[i], outList, seenMap);
      }
      return;
    }

    if (tn === "PathItem") {
      try {
        if (item.guides || item.clipping) return;
      } catch (eSkip) {}
      try {
        if (item.filled && item.fillColor) {
          collectFromColorObj(item.fillColor, outList, seenMap);
        }
      } catch (eF) {}
      try {
        if (item.stroked && item.strokeColor) {
          collectFromColorObj(item.strokeColor, outList, seenMap);
        }
      } catch (eS) {}
      return;
    }

    if (tn === "TextFrame") {
      try {
        ca = item.textRange.characterAttributes;
        if (ca) {
          if (ca.fillColor) collectFromColorObj(ca.fillColor, outList, seenMap);
          if (ca.strokeColor) collectFromColorObj(ca.strokeColor, outList, seenMap);
        }
      } catch (eTxt) {}
    }
  }

  function collectColorsFromLayer(layer, outList, seenMap) {
    var i;
    if (!layer) return;
    try {
      if (!layer.visible) return;
    } catch (eVis) {}
    for (i = 0; i < layer.pageItems.length; i += 1) {
      collectColorsFromItem(layer.pageItems[i], outList, seenMap);
    }
    if (layer.layers) {
      for (i = 0; i < layer.layers.length; i += 1) {
        collectColorsFromLayer(layer.layers[i], outList, seenMap);
      }
    }
  }

  function extractSwatches() {
    try {
      if (!app.documents || app.documents.length === 0) {
        return OvertruchoJSON.stringify({
          ok: false,
          error: "Abr\u00ed un documento en Illustrator primero."
        });
      }
      var doc = app.activeDocument;
      var swatches = [];
      var seen = {};
      var i, sel, selSwatches, sw, nameStr, tn, rgb;

      // 1. Si hay objetos seleccionados, extraer los colores \u00fanicos de la selecci\u00f3n
      sel = doc.selection;
      if (sel && sel.length > 0) {
        for (i = 0; i < sel.length; i += 1) {
          collectColorsFromItem(sel[i], swatches, seen);
        }
      }

      // 2. Si no hubo colores en selecci\u00f3n, revisar muestras seleccionadas en el panel Muestras
      if (swatches.length === 0) {
        try {
          if (typeof doc.swatches.getSelected === "function") {
            selSwatches = doc.swatches.getSelected();
            if (selSwatches && selSwatches.length > 0) {
              for (i = 0; i < selSwatches.length; i += 1) {
                sw = selSwatches[i];
                nameStr = String(sw.name || "");
                if (
                  nameStr === "[Ninguno]" ||
                  nameStr === "[None]" ||
                  nameStr === "[Registro]" ||
                  nameStr === "[Registration]"
                ) {
                  continue;
                }
                tn = sw.color ? sw.color.typename : "";
                if (tn === "RGBColor" || tn === "CMYKColor" || tn === "GrayColor" || tn === "SpotColor") {
                  rgb = colorToRgb(sw.color);
                  pushUniqueColor(rgb, nameStr, swatches, seen);
                } else if (tn === "GradientColor") {
                  collectFromColorObj(sw.color, swatches, seen);
                }
              }
            }
          }
        } catch (eSelSw) {}
      }

      // 3. Si tampoco hay muestras seleccionadas, escanear colores usados en capas visibles del documento
      if (swatches.length === 0) {
        for (i = 0; i < doc.layers.length; i += 1) {
          collectColorsFromLayer(doc.layers[i], swatches, seen);
        }
      }

      if (swatches.length === 0) {
        return OvertruchoJSON.stringify({
          ok: false,
          error: "No se encontraron colores usados en el documento ni muestras seleccionadas."
        });
      }

      return OvertruchoJSON.stringify({
        ok: true,
        payload: {
          version: 1,
          sourceApp: "ILST",
          action: "push_swatches",
          swatches: swatches
        }
      });
    } catch (e) {
      return OvertruchoJSON.stringify({
        ok: false,
        error: "Error leyendo muestras: " + String(e)
      });
    }
  }

  function compPtToAi(pt, abRect, offsetX, offsetY) {
    return [
      abRect[0] + offsetX + Number(pt[0]),
      abRect[1] - (offsetY + Number(pt[1]))
    ];
  }

  function makeAiRgb(rgb) {
    var c = new RGBColor();
    c.red = Math.min(255, Math.max(0, Math.round((rgb[0] || 0) * 255)));
    c.green = Math.min(255, Math.max(0, Math.round((rgb[1] || 0) * 255)));
    c.blue = Math.min(255, Math.max(0, Math.round((rgb[2] || 0) * 255)));
    return c;
  }

  function mapCapToAi(cap) {
    if (cap === "round") return StrokeCap.ROUNDENDCAP;
    if (cap === "projecting") return StrokeCap.PROJECTINGENDCAP;
    return StrokeCap.BUTTENDCAP;
  }

  function mapJoinToAi(join) {
    if (join === "round") return StrokeJoin.ROUNDENDJOIN;
    if (join === "bevel") return StrokeJoin.BEVELENDJOIN;
    return StrokeJoin.MITERENDJOIN;
  }

  function mapBlendModeToAi(bm) {
    try {
      if (bm === "multiply") return BlendModes.MULTIPLY;
      if (bm === "screen") return BlendModes.SCREEN;
      if (bm === "overlay") return BlendModes.OVERLAY;
      if (bm === "darken") return BlendModes.DARKEN;
      if (bm === "lighten") return BlendModes.LIGHTEN;
      if (bm === "color_dodge") return BlendModes.COLORDODGE;
      if (bm === "color_burn") return BlendModes.COLORBURN;
      if (bm === "hard_light") return BlendModes.HARDLIGHT;
      if (bm === "soft_light") return BlendModes.SOFTLIGHT;
      if (bm === "difference") return BlendModes.DIFFERENCE;
      if (bm === "exclusion") return BlendModes.EXCLUSION;
      if (bm === "hue") return BlendModes.HUE;
      if (bm === "saturation") return BlendModes.SATURATION;
      if (bm === "color") return BlendModes.COLOR;
      if (bm === "luminosity") return BlendModes.LUMINOSITY;
    } catch (e) {}
    return BlendModes.NORMAL;
  }

  function mapJustToAi(j) {
    if (j === "center") return Justification.CENTER;
    if (j === "right") return Justification.RIGHT;
    if (j === "full") return Justification.FULLJUSTIFYLASTLINELEFT;
    return Justification.LEFT;
  }

  function applyAiPathStyle(pItem, fills, strokes, node) {
    if (fills && fills.length > 0 && fills[0] && fills[0].color) {
      pItem.filled = true;
      pItem.fillColor = makeAiRgb(fills[0].color);
    } else {
      pItem.filled = false;
    }

    if (strokes && strokes.length > 0 && strokes[0] && strokes[0].color) {
      var st = strokes[0];
      pItem.stroked = true;
      pItem.strokeColor = makeAiRgb(st.color);
      pItem.strokeWidth = Number(st.width) || 1;
      try { pItem.strokeCap = mapCapToAi(st.cap); } catch (eC) {}
      try { pItem.strokeJoin = mapJoinToAi(st.join); } catch (eJ) {}
      if (typeof st.miterLimit === "number" && st.miterLimit >= 1) {
        try { pItem.strokeMiterLimit = st.miterLimit; } catch (eM) {}
      }
      if (st.dashes && st.dashes.length > 0) {
        try { pItem.strokeDashes = st.dashes; } catch (eD) {}
      }
    } else {
      pItem.stroked = false;
    }

    if (node) {
      if (node.name) {
        try { pItem.name = String(node.name); } catch (eN) {}
      }
      if (typeof node.opacity === "number") {
        try { pItem.opacity = Math.min(100, Math.max(0, node.opacity)); } catch (eO) {}
      }
      if (node.blendMode) {
        try { pItem.blendingMode = mapBlendModeToAi(node.blendMode); } catch (eB) {}
      }
      if (node.visible === false) {
        try { pItem.hidden = true; } catch (eH) {}
      }
    }
  }

  function createAiPath(container, pathData, fills, strokes, node, abRect, offsetX, offsetY) {
    var pItem = container.pathItems.add();
    var verts = pathData.vertices || [];
    var inT = pathData.inTangents || [];
    var outT = pathData.outTangents || [];
    var i, pp, ancAi, ir, or;

    for (i = 0; i < verts.length; i += 1) {
      pp = pItem.pathPoints.add();
      ancAi = compPtToAi(verts[i], abRect, offsetX, offsetY);
      ir = inT[i] || [0, 0];
      or = outT[i] || [0, 0];
      pp.anchor = ancAi;
      pp.leftDirection = [ancAi[0] + Number(ir[0]), ancAi[1] - Number(ir[1])];
      pp.rightDirection = [ancAi[0] + Number(or[0]), ancAi[1] - Number(or[1])];
      if (
        Math.abs(ir[0]) < 0.01 && Math.abs(ir[1]) < 0.01 &&
        Math.abs(or[0]) < 0.01 && Math.abs(or[1]) < 0.01
      ) {
        pp.pointType = PointType.CORNER;
      } else {
        pp.pointType = PointType.SMOOTH;
      }
    }
    pItem.closed = !!pathData.closed;
    applyAiPathStyle(pItem, fills, strokes, node);
    return pItem;
  }

  function createAiText(container, node, abRect, offsetX, offsetY) {
    var tf, tlAi, rectPath, ancAi, curAnc;
    var contents = String(node.contents || "");
    var base = node.baseStyle || {};

    if (node.textKind === "area" && node.box) {
      tlAi = compPtToAi([node.box.left, node.box.top], abRect, offsetX, offsetY);
      rectPath = container.pathItems.rectangle(
        tlAi[1],
        tlAi[0],
        Math.max(4, Number(node.box.width) || 300),
        Math.max(4, Number(node.box.height) || 150)
      );
      tf = container.textFrames.areaText(rectPath);
      tf.contents = contents;
    } else {
      tf = container.textFrames.add();
      tf.contents = contents;
    }

    var ca = tf.textRange.characterAttributes;
    if (base.font) {
      try { ca.textFont = app.textFonts.getByName(String(base.font)); } catch (eFnt) {}
    }
    if (typeof base.fontSize === "number" && base.fontSize > 0) {
      try { ca.size = Number(base.fontSize); } catch (eSz) {}
    }
    if (base.applyFill && base.fillColor) {
      try { ca.fillColor = makeAiRgb(base.fillColor); } catch (eFC) {}
    }
    if (base.applyStroke && base.strokeColor) {
      try {
        ca.strokeColor = makeAiRgb(base.strokeColor);
        ca.strokeWeight = Number(base.strokeWidth) || 1;
      } catch (eSC) {}
    }
    if (typeof base.tracking === "number") {
      try { ca.tracking = Number(base.tracking); } catch (eTr) {}
    }
    if (typeof base.baselineShift === "number") {
      try { ca.baselineShift = Number(base.baselineShift); } catch (eBS) {}
    }
    if (base.justification) {
      try { tf.textRange.paragraphAttributes.justification = mapJustToAi(base.justification); } catch (eJ) {}
    }

    if (node.textKind !== "area") {
      ancAi = compPtToAi(node.anchor || [0, 0], abRect, offsetX, offsetY);
      if (typeof node.rotation === "number" && Math.abs(node.rotation) > 0.01) {
        try { tf.rotate(-Number(node.rotation)); } catch (eRot) {}
      }
      try {
        curAnc = tf.anchor;
        tf.translate(ancAi[0] - curAnc[0], ancAi[1] - curAnc[1]);
      } catch (ePos) {
        tf.position = ancAi;
      }
    } else if (typeof node.rotation === "number" && Math.abs(node.rotation) > 0.01) {
      try { tf.rotate(-Number(node.rotation)); } catch (eRotA) {}
    }

    if (node.name) {
      try { tf.name = String(node.name); } catch (eN) {}
    }
    if (typeof node.opacity === "number") {
      try { tf.opacity = Math.min(100, Math.max(0, node.opacity)); } catch (eO) {}
    }
    if (node.blendMode) {
      try { tf.blendingMode = mapBlendModeToAi(node.blendMode); } catch (eB) {}
    }
    if (node.visible === false) {
      try { tf.hidden = true; } catch (eH) {}
    }
    return tf;
  }

  function buildAiNode(container, node, abRect, offsetX, offsetY) {
    var i, grp, cmp, pItem;
    if (!node) return null;

    if (node.type === "group") {
      grp = container.groupItems.add();
      if (node.name) { try { grp.name = String(node.name); } catch (eN) {} }
      if (typeof node.opacity === "number") { try { grp.opacity = Math.min(100, Math.max(0, node.opacity)); } catch (eO) {} }
      if (node.blendMode) { try { grp.blendingMode = mapBlendModeToAi(node.blendMode); } catch (eB) {} }
      if (node.visible === false) { try { grp.hidden = true; } catch (eH) {} }
      if (node.children && node.children.length > 0) {
        for (i = node.children.length - 1; i >= 0; i -= 1) {
          buildAiNode(grp, node.children[i], abRect, offsetX, offsetY);
        }
      }
      return grp;
    }

    if (node.type === "compound") {
      cmp = container.compoundPathItems.add();
      if (node.name) { try { cmp.name = String(node.name); } catch (eN) {} }
      if (typeof node.opacity === "number") { try { cmp.opacity = Math.min(100, Math.max(0, node.opacity)); } catch (eO) {} }
      if (node.blendMode) { try { cmp.blendingMode = mapBlendModeToAi(node.blendMode); } catch (eB) {} }
      if (node.visible === false) { try { cmp.hidden = true; } catch (eH) {} }
      if (node.paths && node.paths.length > 0) {
        for (i = 0; i < node.paths.length; i += 1) {
          pItem = createAiPath(cmp, node.paths[i], node.fills, node.strokes, null, abRect, offsetX, offsetY);
        }
      }
      return cmp;
    }

    if (node.type === "shape" && node.path) {
      return createAiPath(container, node.path, node.fills, node.strokes, node, abRect, offsetX, offsetY);
    }

    if (node.type === "text") {
      return createAiText(container, node, abRect, offsetX, offsetY);
    }

    return null;
  }

  function receiveTransfer(payloadJson) {
    var payload;
    try {
      payload = OvertruchoJSON.parse(payloadJson);
    } catch (eParse) {
      return OvertruchoJSON.stringify({
        ok: false,
        error: "JSON inv\u00e1lido: " + String(eParse)
      });
    }

    try {
      var ab = payload.artboard || { name: "Comp", width: 1080, height: 1080 };
      var w = Math.max(4, Number(ab.width) || 1080);
      var h = Math.max(4, Number(ab.height) || 1080);

      if (payload.action === "create_artboard") {
        var docAb, newAb;
        if (!app.documents || app.documents.length === 0) {
          docAb = app.documents.add(DocumentColorSpace.RGB, w, h);
          docAb.artboards[0].name = ab.name ? String(ab.name) : "Comp";
          return OvertruchoJSON.stringify({
            ok: true,
            summary: "Documento y artboard creados: " + docAb.artboards[0].name + " (" + w + "x" + h + ")"
          });
        }
        docAb = app.activeDocument;
        var maxRight = -1e9;
        var topRef = 0;
        var j, rect;
        for (j = 0; j < docAb.artboards.length; j += 1) {
          rect = docAb.artboards[j].artboardRect;
          if (rect[2] > maxRight) {
            maxRight = rect[2];
            topRef = rect[1];
          }
        }
        newAb = docAb.artboards.add([maxRight + 100, topRef, maxRight + 100 + w, topRef - h]);
        newAb.name = ab.name ? String(ab.name) : "Comp";
        docAb.artboards.setActiveArtboardIndex(docAb.artboards.length - 1);
        return OvertruchoJSON.stringify({
          ok: true,
          summary: "Artboard creado: " + newAb.name + " (" + w + "x" + h + ")"
        });
      }

      if (payload.action === "push_artwork") {
        var doc = (app.documents && app.documents.length > 0)
          ? app.activeDocument
          : app.documents.add(DocumentColorSpace.RGB, w, h);
        var activeAb = getActiveArtboard(doc);
        var offsetX = (activeAb.width - w) / 2;
        var offsetY = (activeAb.height - h) / 2;
        var targetLayer = doc.activeLayer;
        if (targetLayer.locked || !targetLayer.visible) {
          targetLayer = doc.layers.add();
          targetLayer.name = "Overtrucho Pull";
        }

        var nodes = payload.nodes || [];
        var createdItems = [];
        var i, built;
        for (i = nodes.length - 1; i >= 0; i -= 1) {
          built = buildAiNode(targetLayer, nodes[i], activeAb.rect, offsetX, offsetY);
          if (built !== null) {
            createdItems.push(built);
          }
        }

        try {
          if (createdItems.length > 0) {
            doc.selection = createdItems;
          }
        } catch (eSel) {}

        return OvertruchoJSON.stringify({
          ok: true,
          itemsCreated: createdItems.length,
          summary: createdItems.length + (createdItems.length === 1 ? " elemento tra\u00eddo a Illustrator" : " elementos tra\u00eddos a Illustrator")
        });
      }

      return OvertruchoJSON.stringify({
        ok: false,
        error: "Acci\u00f3n no soportada en Illustrator: " + String(payload.action)
      });
    } catch (eRun) {
      return OvertruchoJSON.stringify({
        ok: false,
        error: "Error en Illustrator: " + String(eRun) + " (l\u00ednea " + (eRun.line || "?") + ")"
      });
    }
  }

  return {
    getDocumentInfo: getDocumentInfo,
    extractSelection: extractSelection,
    extractArtboardForComp: extractArtboardForComp,
    extractGuides: extractGuides,
    extractSwatches: extractSwatches,
    receiveTransfer: receiveTransfer
  };
})();
