/* Strict ES3 ExtendScript host for Adobe After Effects (OvertruchoAE)
 * Regla cr\u00edtica: usar exclusivamente matchName en todas las propiedades para
 * compatibilidad total con AE en espa\u00f1ol e ingl\u00e9s.
 */
var OvertruchoAE = (function () {
  function clampOpacity(val) {
    if (typeof val !== "number" || isNaN(val)) return 100;
    if (val < 0) return 0;
    if (val > 100) return 100;
    return val;
  }

  function mapCapValue(cap) {
    if (cap === "round") return 2;
    if (cap === "projecting") return 3;
    return 1; // butt
  }

  function mapJoinValue(join) {
    if (join === "round") return 2;
    if (join === "bevel") return 3;
    return 1; // miter
  }

  function mapBlendingMode(modeStr) {
    try {
      if (modeStr === "multiply") return BlendingMode.MULTIPLY;
      if (modeStr === "screen") return BlendingMode.SCREEN;
      if (modeStr === "overlay") return BlendingMode.OVERLAY;
      if (modeStr === "darken") return BlendingMode.DARKEN;
      if (modeStr === "lighten") return BlendingMode.LIGHTEN;
      if (modeStr === "color_dodge") return BlendingMode.COLOR_DODGE;
      if (modeStr === "color_burn") return BlendingMode.COLOR_BURN;
      if (modeStr === "hard_light") return BlendingMode.HARD_LIGHT;
      if (modeStr === "soft_light") return BlendingMode.SOFT_LIGHT;
      if (modeStr === "difference") return BlendingMode.DIFFERENCE;
      if (modeStr === "exclusion") return BlendingMode.EXCLUSION;
      if (modeStr === "hue") return BlendingMode.HUE;
      if (modeStr === "saturation") return BlendingMode.SATURATION;
      if (modeStr === "color") return BlendingMode.COLOR;
      if (modeStr === "luminosity") return BlendingMode.LUMINOSITY;
    } catch (e) {}
    return BlendingMode.NORMAL;
  }

  function getProjectInfo() {
    try {
      var docName = "Sin composici\u00f3n";
      if (app.project) {
        if (app.project.activeItem && (app.project.activeItem instanceof CompItem)) {
          docName = String(app.project.activeItem.name);
        } else if (app.project.file) {
          docName = String(app.project.file.name);
        }
      }
      return OvertruchoJSON.stringify({
        ok: true,
        documentName: docName
      });
    } catch (e) {
      return OvertruchoJSON.stringify({
        ok: false,
        error: String(e)
      });
    }
  }

  function createCompFromArtboard(ab) {
    var w = Math.max(4, Math.round(Number(ab.width) || 1080));
    var h = Math.max(4, Math.round(Number(ab.height) || 1080));
    var name = (ab && ab.name) ? String(ab.name) : "Overtrucho Comp";
    var comp = app.project.items.addComp(name, w, h, 1.0, 10.0, 30.0);
    try {
      comp.openInViewer();
    } catch (eOpen) {}
    return comp;
  }

  function toShapePt(pt, comp, offsetX, offsetY) {
    return [
      Number(pt[0]) + offsetX - comp.width / 2,
      Number(pt[1]) + offsetY - comp.height / 2
    ];
  }

  function buildShapeObj(pathData, comp, offsetX, offsetY) {
    var s = new Shape();
    var verts = [];
    var inT = [];
    var outT = [];
    var halfW = comp.width / 2;
    var halfH = comp.height / 2;
    var i, v, it, ot;

    for (i = 0; i < pathData.vertices.length; i += 1) {
      v = pathData.vertices[i];
      verts.push([v[0] + offsetX - halfW, v[1] + offsetY - halfH]);
      it = (pathData.inTangents && pathData.inTangents[i]) ? pathData.inTangents[i] : [0, 0];
      ot = (pathData.outTangents && pathData.outTangents[i]) ? pathData.outTangents[i] : [0, 0];
      inT.push([it[0], it[1]]);
      outT.push([ot[0], ot[1]]);
    }

    s.vertices = verts;
    s.inTangents = inT;
    s.outTangents = outT;
    s.closed = !!pathData.closed;
    return s;
  }

  function addGeometryToGroup(vg, node, comp, offsetX, offsetY) {
    var i, pathAtom, mergeAtom, rectAtom, ellAtom, p, pos;
    if (node.type === "compound") {
      if (node.paths && node.paths.length > 0) {
        for (i = 0; i < node.paths.length; i += 1) {
          pathAtom = vg.addProperty("ADBE Vector Shape - Group");
          pathAtom.name = "Trazado " + (i + 1);
          pathAtom.property("ADBE Vector Shape").setValue(
            buildShapeObj(node.paths[i], comp, offsetX, offsetY)
          );
        }
        mergeAtom = vg.addProperty("ADBE Vector Filter - Merge");
        mergeAtom.property("ADBE Vector Merge Type").setValue(1);
      }
      return;
    }

    if (node.type === "shape") {
      if (node.parametric) {
        p = node.parametric;
        pos = toShapePt(p.center, comp, offsetX, offsetY);
        if (p.kind === "rect") {
          rectAtom = vg.addProperty("ADBE Vector Shape - Rect");
          rectAtom.property("ADBE Vector Rect Size").setValue([Number(p.size[0]), Number(p.size[1])]);
          rectAtom.property("ADBE Vector Rect Position").setValue(pos);
          rectAtom.property("ADBE Vector Rect Roundness").setValue(Number(p.roundness) || 0);
          return;
        }
        if (p.kind === "ellipse") {
          ellAtom = vg.addProperty("ADBE Vector Shape - Ellipse");
          ellAtom.property("ADBE Vector Ellipse Size").setValue([Number(p.size[0]), Number(p.size[1])]);
          ellAtom.property("ADBE Vector Ellipse Position").setValue(pos);
          return;
        }
      }
      if (node.path) {
        pathAtom = vg.addProperty("ADBE Vector Shape - Group");
        pathAtom.name = "Trazado";
        pathAtom.property("ADBE Vector Shape").setValue(
          buildShapeObj(node.path, comp, offsetX, offsetY)
        );
      }
    }
  }

  function configureStrokeProps(st, stroke) {
    var c = stroke.color || [0, 0, 0];
    if (stroke.type !== "gradient") {
      st.property("ADBE Vector Stroke Color").setValue([c[0], c[1], c[2], 1]);
    }
    st.property("ADBE Vector Stroke Opacity").setValue(clampOpacity(stroke.opacity));
    st.property("ADBE Vector Stroke Width").setValue(Number(stroke.width) || 1);
    st.property("ADBE Vector Stroke Line Cap").setValue(mapCapValue(stroke.cap));
    st.property("ADBE Vector Stroke Line Join").setValue(mapJoinValue(stroke.join));
    if (typeof stroke.miterLimit === "number" && stroke.miterLimit >= 1) {
      try {
        st.property("ADBE Vector Stroke Miter Limit").setValue(stroke.miterLimit);
      } catch (eMiter) {}
    }

    if (stroke.dashes && stroke.dashes.length > 0) {
      try {
        var dashesGrp = st.property("ADBE Vector Stroke Dashes");
        var d0 = Number(stroke.dashes[0]);
        if (d0 > 0) {
          var dashProp = dashesGrp.addProperty("ADBE Vector Stroke Dash 1");
          dashProp.setValue(d0);
          if (stroke.dashes.length > 1) {
            var g0 = Number(stroke.dashes[1]);
            if (g0 > 0) {
              var gapProp = dashesGrp.addProperty("ADBE Vector Stroke Gap 1");
              gapProp.setValue(g0);
            }
          }
        }
      } catch (eDash) {}
    }
  }

  function addStrokeToGroup(vg, stroke) {
    var st = vg.addProperty("ADBE Vector Graphic - Stroke");
    configureStrokeProps(st, stroke);
  }

  function addFillToGroup(vg, fill) {
    var fl = vg.addProperty("ADBE Vector Graphic - Fill");
    var c = fill.color || [0, 0, 0];
    fl.property("ADBE Vector Fill Color").setValue([c[0], c[1], c[2], 1]);
    fl.property("ADBE Vector Fill Opacity").setValue(clampOpacity(fill.opacity));
  }

  function hasAlignedStroke(strokes) {
    var i;
    if (!strokes) return false;
    for (i = 0; i < strokes.length; i += 1) {
      if (strokes[i] && (strokes[i].align === "inside" || strokes[i].align === "outside")) {
        return true;
      }
    }
    return false;
  }

  function addStylesToGroup(vg, node, comp, offsetX, offsetY) {
    var i, st, subGrp, subVg, offProp, centeredStrokes;
    var strokes = node.strokes || [];
    var fills = node.fills || [];

    if (hasAlignedStroke(strokes)) {
      centeredStrokes = [];
      for (i = 0; i < strokes.length; i += 1) {
        st = strokes[i];
        if (!st || st.type === "gradient") continue;
        if (st.align === "inside" || st.align === "outside") {
          subGrp = vg.addProperty("ADBE Vector Group");
          subGrp.name = "Trazo (" + st.align + ")";
          subVg = subGrp.property("ADBE Vectors Group");
          addGeometryToGroup(subVg, node, comp, offsetX, offsetY);
          offProp = subVg.addProperty("ADBE Vector Filter - Offset");
          offProp.property("ADBE Vector Offset Amount").setValue(
            (st.align === "inside" ? -0.5 : 0.5) * (Number(st.width) || 1)
          );
          addStrokeToGroup(subVg, st);
        } else {
          centeredStrokes.push(st);
        }
      }

      if (centeredStrokes.length > 0 || fills.length > 0) {
        subGrp = vg.addProperty("ADBE Vector Group");
        subGrp.name = "Relleno";
        subVg = subGrp.property("ADBE Vectors Group");
        addGeometryToGroup(subVg, node, comp, offsetX, offsetY);
        for (i = 0; i < centeredStrokes.length; i += 1) {
          addStrokeToGroup(subVg, centeredStrokes[i]);
        }
        for (i = 0; i < fills.length; i += 1) {
          if (fills[i] && fills[i].type !== "gradient") {
            addFillToGroup(subVg, fills[i]);
          }
        }
      }
      return;
    }

    for (i = 0; i < strokes.length; i += 1) {
      if (strokes[i] && strokes[i].type !== "gradient") {
        addStrokeToGroup(vg, strokes[i]);
      }
    }
    for (i = 0; i < fills.length; i += 1) {
      if (fills[i] && fills[i].type !== "gradient") {
        addFillToGroup(vg, fills[i]);
      }
    }
  }

  function addVectorNode(targetVectorsGroup, node, comp, offsetX, offsetY) {
    var grp = targetVectorsGroup.addProperty("ADBE Vector Group");
    grp.name = node.name ? String(node.name) : "Forma";
    var vg = grp.property("ADBE Vectors Group");
    var i, trGrp;

    if (node.type === "group") {
      if (node.children && node.children.length > 0) {
        for (i = 0; i < node.children.length; i += 1) {
          addVectorNode(vg, node.children[i], comp, offsetX, offsetY);
        }
      }
    } else if (node.type === "compound" || node.type === "shape") {
      if (!hasAlignedStroke(node.strokes)) {
        addGeometryToGroup(vg, node, comp, offsetX, offsetY);
      }
      addStylesToGroup(vg, node, comp, offsetX, offsetY);
    }

    // Re-obtener Transform Group despu\u00e9s de todos los addProperty()
    trGrp = grp.property("ADBE Vector Transform Group");
    if (trGrp) {
      try { trGrp.property("ADBE Vector Anchor").setValue([0, 0]); } catch (eA) {}
      try { trGrp.property("ADBE Vector Position").setValue([0, 0]); } catch (eP) {}
      try { trGrp.property("ADBE Vector Scale").setValue([100, 100]); } catch (eS) {}
      try { trGrp.property("ADBE Vector Rotation").setValue(0); } catch (eR) {}
      trGrp.property("ADBE Vector Group Opacity").setValue(clampOpacity(node.opacity));
    }
  }

  function configureGradientProp(gradProp, gradSpec, comp, offsetX, offsetY, isStroke) {
    var gColors;
    try {
      gColors = gradProp.property("ADBE Vector Grad Colors");
      if (gColors && gColors.numKeys > 0) {
        gColors.removeKey(1);
      }
    } catch (eKey) {}

    gradProp.property("ADBE Vector Grad Type").setValue(gradSpec.gradientType === "radial" ? 2 : 1);
    gradProp.property("ADBE Vector Grad Start Pt").setValue(
      toShapePt(gradSpec.startPoint || [0, 0], comp, offsetX, offsetY)
    );
    gradProp.property("ADBE Vector Grad End Pt").setValue(
      toShapePt(gradSpec.endPoint || [100, 0], comp, offsetX, offsetY)
    );

    if (gradSpec.gradientType === "radial") {
      try {
        gradProp.property("ADBE Vector Grad HiLite Length").setValue(Number(gradSpec.hiliteLength) || 0);
        gradProp.property("ADBE Vector Grad HiLite Angle").setValue(-(Number(gradSpec.hiliteAngle) || 0));
      } catch (eHi) {}
    }

    if (isStroke) {
      configureStrokeProps(gradProp, gradSpec);
    } else {
      gradProp.property("ADBE Vector Fill Opacity").setValue(clampOpacity(gradSpec.opacity));
    }
  }

  function findFirstGradient(styles) {
    var i;
    if (!styles) return null;
    for (i = 0; i < styles.length; i += 1) {
      if (styles[i] && styles[i].type === "gradient" && typeof styles[i].gradIndex === "number") {
        return styles[i];
      }
    }
    return null;
  }

  function nodeHasGradient(node) {
    if (!node) return false;
    if (findFirstGradient(node.fills) || findFirstGradient(node.strokes)) {
      return true;
    }
    return false;
  }

  function treeNeedsSeparateLayers(node) {
    var i;
    if (!node) return false;
    if (node.type === "text" || node.type === "raster" || nodeHasGradient(node)) {
      return true;
    }
    if (node.type === "group" && node.children) {
      for (i = 0; i < node.children.length; i += 1) {
        if (treeNeedsSeparateLayers(node.children[i])) return true;
      }
    }
    return false;
  }

  function populateGradGroup(grp, node, gradSpec, isStroke, comp, offsetX, offsetY) {
    var vg = grp.property("ADBE Vectors Group");
    var i, gProp, trGrp;

    if (isStroke) {
      try { vg.property("ADBE Vector Graphic - G-Fill").remove(); } catch (eRmF) {}
    } else {
      try { vg.property("ADBE Vector Graphic - G-Stroke").remove(); } catch (eRmS) {}
    }

    addGeometryToGroup(vg, node, comp, offsetX, offsetY);

    var match = isStroke ? "ADBE Vector Graphic - G-Stroke" : "ADBE Vector Graphic - G-Fill";
    gProp = vg.property(match);
    if (gProp) {
      gProp.moveTo(vg.numProperties);
      // Re-obtener despu\u00e9s de moveTo() para evitar referencias invalidadas
      gProp = vg.property(match);
      configureGradientProp(gProp, gradSpec, comp, offsetX, offsetY, isStroke);
    }

    if (!isStroke && node.strokes && node.strokes.length > 0 && !findFirstGradient(node.strokes)) {
      for (i = 0; i < node.strokes.length; i += 1) {
        if (node.strokes[i] && node.strokes[i].type !== "gradient") {
          addStrokeToGroup(vg, node.strokes[i]);
        }
      }
    }
    if (isStroke && node.fills && node.fills.length > 0 && !findFirstGradient(node.fills)) {
      for (i = 0; i < node.fills.length; i += 1) {
        if (node.fills[i] && node.fills[i].type !== "gradient") {
          addFillToGroup(vg, node.fills[i]);
        }
      }
    }

    trGrp = grp.property("ADBE Vector Transform Group");
    if (trGrp) {
      try { trGrp.property("ADBE Vector Anchor").setValue([0, 0]); } catch (eA) {}
      try { trGrp.property("ADBE Vector Position").setValue([0, 0]); } catch (eP) {}
      try { trGrp.property("ADBE Vector Scale").setValue([100, 100]); } catch (eS) {}
      try { trGrp.property("ADBE Vector Rotation").setValue(0); } catch (eR) {}
      trGrp.property("ADBE Vector Group Opacity").setValue(clampOpacity(node.opacity));
    }
  }

  function createGradientLayer(comp, poolLayer, node, offsetX, offsetY) {
    var gLayer = poolLayer.duplicate();
    gLayer.name = node.name ? String(node.name) : "Degradado";
    gLayer.enabled = node.visible !== false;
    gLayer.blendingMode = mapBlendingMode(node.blendMode);

    var gFill = findFirstGradient(node.fills);
    var gStroke = findFirstGradient(node.strokes);
    var rootV = gLayer.property("ADBE Root Vectors Group");
    var fillName = gFill ? ("Grad_" + gFill.gradIndex) : "";
    var strokeName = gStroke ? ("Grad_" + gStroke.gradIndex) : "";
    var k, propName, fillGrp, strokeGrp;

    for (k = rootV.numProperties; k >= 1; k -= 1) {
      propName = String(rootV.property(k).name);
      if (propName !== fillName && propName !== strokeName) {
        rootV.property(k).remove();
      }
    }

    if (gFill && gStroke) {
      strokeGrp = rootV.property(strokeName);
      if (strokeGrp) {
        strokeGrp.moveTo(1);
        strokeGrp = rootV.property(1);
        strokeGrp.name = (node.name ? String(node.name) : "Degradado") + " [Trazo]";
        populateGradGroup(strokeGrp, node, gStroke, true, comp, offsetX, offsetY);
      }
      fillGrp = rootV.property(fillName);
      if (fillGrp) {
        fillGrp.name = (node.name ? String(node.name) : "Degradado") + " [Relleno]";
        populateGradGroup(fillGrp, node, gFill, false, comp, offsetX, offsetY);
      }
    } else if (gFill) {
      fillGrp = rootV.property(fillName) || rootV.property(1);
      fillGrp.name = node.name ? String(node.name) : "Degradado";
      populateGradGroup(fillGrp, node, gFill, false, comp, offsetX, offsetY);
    } else if (gStroke) {
      strokeGrp = rootV.property(strokeName) || rootV.property(1);
      strokeGrp.name = node.name ? String(node.name) : "Degradado";
      populateGradGroup(strokeGrp, node, gStroke, true, comp, offsetX, offsetY);
    }

    return gLayer;
  }

  function centerLayerAnchor(layer, comp) {
    var r = layer.sourceRectAtTime(comp.time, false);
    if (!r || (r.width === 0 && r.height === 0)) {
      return;
    }
    var ax = r.left + r.width / 2;
    var ay = r.top + r.height / 2;
    var tr = layer.property("ADBE Transform Group");
    var pos = tr.property("ADBE Position").value;
    tr.property("ADBE Anchor Point").setValue([ax, ay]);
    tr.property("ADBE Position").setValue([pos[0] + ax, pos[1] + ay]);
  }

  function cloneWithGroupProps(node, effVisible, effOpacity, effBlend) {
    return {
      type: node.type,
      id: node.id,
      name: node.name,
      visible: effVisible,
      opacity: effOpacity,
      blendMode: effBlend,
      clipped: node.clipped,
      isClippingMask: node.isClippingMask,
      parametric: node.parametric,
      path: node.path,
      paths: node.paths,
      fills: node.fills,
      strokes: node.strokes,
      children: node.children,
      textKind: node.textKind,
      contents: node.contents,
      anchor: node.anchor,
      box: node.box,
      visualBounds: node.visualBounds,
      textPath: node.textPath,
      rotation: node.rotation,
      scale: node.scale,
      baseStyle: node.baseStyle,
      runs: node.runs,
      filePath: node.filePath,
      isTempAsset: node.isTempAsset,
      bounds: node.bounds,
      otId: node.otId
    };
  }

  function tagLayerOtId(layer, otId) {
    if (!layer || !otId) return;
    try {
      var tag = "[otId:" + String(otId) + "]";
      var cleaned = String(layer.comment || "").replace(/\s*\[otId:[^\]]+\]/g, "").replace(/^\s+|\s+$/g, "");
      layer.comment = cleaned.length > 0 ? (cleaned + " " + tag) : tag;
    } catch (eTag) {}
  }

  function findLayerByOtId(comp, otId) {
    var i, tag, c;
    if (!comp || !otId) return null;
    tag = "[otId:" + String(otId) + "]";
    for (i = 1; i <= comp.numLayers; i += 1) {
      try {
        c = String(comp.layer(i).comment || "");
        if (c.indexOf(tag) !== -1) {
          return comp.layer(i);
        }
      } catch (eCmt) {}
    }
    return null;
  }

  function isLayerCompatibleForNode(layer, node) {
    if (!layer || !node) return false;
    if (node.type === "text") {
      return (layer instanceof TextLayer);
    }
    if (node.type === "raster") {
      return (layer instanceof AVLayer) && !(layer instanceof ShapeLayer) && !(layer instanceof TextLayer);
    }
    if (node.type === "group" && node.clipped && node.children && node.children.length >= 2) {
      var contentChildren = [];
      var i;
      for (i = 0; i < node.children.length; i += 1) {
        if (node.children[i] && !node.children[i].isClippingMask) {
          contentChildren.push(node.children[i]);
        }
      }
      if (contentChildren.length === 1) {
        if (contentChildren[0].type === "text") {
          return (layer instanceof TextLayer);
        }
        if (contentChildren[0].type === "raster") {
          return (layer instanceof AVLayer) && !(layer instanceof ShapeLayer) && !(layer instanceof TextLayer);
        }
      }
      return (layer instanceof ShapeLayer);
    }
    if (node.type === "shape" || node.type === "compound" || node.type === "group") {
      return (layer instanceof ShapeLayer);
    }
    return false;
  }

  function isLayerUsed(usedLayers, layer) {
    var i;
    if (!usedLayers || !layer) return false;
    for (i = 0; i < usedLayers.length; i += 1) {
      if (usedLayers[i] === layer) return true;
    }
    return false;
  }

  function findTargetLayerForUpdate(comp, node, totalNodes, usedLayers, origSelectedLayers, nodeOrderIndex, poolLayer) {
    var i, tag, c, lyr, sel;
    if (!comp || !node) return null;
    sel = origSelectedLayers || [];

    // Prioridad 1: Coincidencia exacta por [otId:...] (primero en seleccionadas, luego en toda la comp)
    if (node.otId) {
      tag = "[otId:" + String(node.otId) + "]";
      for (i = 0; i < sel.length; i += 1) {
        try {
          lyr = sel[i];
          if (lyr === poolLayer || isLayerUsed(usedLayers, lyr)) continue;
          c = String(lyr.comment || "");
          if (c.indexOf(tag) !== -1 && isLayerCompatibleForNode(lyr, node)) {
            return lyr;
          }
        } catch (eSelOt) {}
      }
      for (i = 1; i <= comp.numLayers; i += 1) {
        try {
          lyr = comp.layer(i);
          if (lyr === poolLayer || isLayerUsed(usedLayers, lyr)) continue;
          c = String(lyr.comment || "");
          if (c.indexOf(tag) !== -1 && isLayerCompatibleForNode(lyr, node)) {
            return lyr;
          }
        } catch (eOt) {}
      }
    }

    // Prioridad 2: Capas seleccionadas en AE antes del import de poolLayer
    if (sel.length > 0) {
      if (totalNodes === 1 && sel.length === 1) {
        lyr = sel[0];
        if (lyr !== poolLayer && !isLayerUsed(usedLayers, lyr) && isLayerCompatibleForNode(lyr, node)) {
          return lyr;
        }
      } else {
        if (node.name) {
          for (i = 0; i < sel.length; i += 1) {
            lyr = sel[i];
            if (lyr !== poolLayer &&
                !isLayerUsed(usedLayers, lyr) &&
                String(lyr.name) === String(node.name) &&
                isLayerCompatibleForNode(lyr, node)) {
              return lyr;
            }
          }
        }
        if (sel.length === totalNodes && typeof nodeOrderIndex === "number" && nodeOrderIndex >= 0 && nodeOrderIndex < sel.length) {
          lyr = sel[nodeOrderIndex];
          if (lyr && lyr !== poolLayer && !isLayerUsed(usedLayers, lyr) && isLayerCompatibleForNode(lyr, node)) {
            return lyr;
          }
        }
      }
    }

    // Prioridad 3: Coincidencia exacta por nombre de capa en la comp
    if (node.name) {
      for (i = 1; i <= comp.numLayers; i += 1) {
        try {
          lyr = comp.layer(i);
          if (lyr === poolLayer || isLayerUsed(usedLayers, lyr)) continue;
          if (String(lyr.name) === String(node.name) && isLayerCompatibleForNode(lyr, node)) {
            return lyr;
          }
        } catch (eNm) {}
      }
    }

    return null;
  }

  function rebuildShapeLayerVectorsPreservingCenter(layer, nodesArray, comp, offsetX, offsetY, t) {
    var oldRect = null;
    var hasOld = false;
    var oldCx = 0;
    var oldCy = 0;
    try {
      oldRect = layer.sourceRectAtTime(t, false);
      if (oldRect && (oldRect.width > 0 || oldRect.height > 0)) {
        hasOld = true;
        oldCx = oldRect.left + oldRect.width / 2;
        oldCy = oldRect.top + oldRect.height / 2;
      }
    } catch (eOldR) {}

    var rootV = layer.property("ADBE Root Vectors Group");
    var k, j, m, preservedModCount, newRect, newCx, newCy, dx, dy, grp, trGrp, posProp, cur;
    for (k = rootV.numProperties; k >= 1; k -= 1) {
      if (rootV.property(k).matchName === "ADBE Vector Group") {
        rootV.property(k).remove();
      }
    }

    rootV = layer.property("ADBE Root Vectors Group");
    preservedModCount = rootV.numProperties;
    for (j = 0; j < nodesArray.length; j += 1) {
      addVectorNode(rootV, nodesArray[j], comp, offsetX, offsetY);
    }

    rootV = layer.property("ADBE Root Vectors Group");
    for (m = 0; m < preservedModCount; m += 1) {
      rootV.property(1).moveTo(rootV.numProperties);
      rootV = layer.property("ADBE Root Vectors Group");
    }

    if (hasOld) {
      try {
        newRect = layer.sourceRectAtTime(t, false);
        if (newRect && (newRect.width > 0 || newRect.height > 0)) {
          newCx = newRect.left + newRect.width / 2;
          newCy = newRect.top + newRect.height / 2;
          dx = oldCx - newCx;
          dy = oldCy - newCy;
          if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
            rootV = layer.property("ADBE Root Vectors Group");
            for (k = 1; k <= rootV.numProperties; k += 1) {
              grp = rootV.property(k);
              if (grp.matchName === "ADBE Vector Group") {
                trGrp = grp.property("ADBE Vector Transform Group");
                if (trGrp) {
                  posProp = trGrp.property("ADBE Vector Position");
                  if (posProp) {
                    cur = posProp.value;
                    posProp.setValue([cur[0] + dx, cur[1] + dy]);
                  }
                }
              }
            }
          }
        }
      } catch (eNewR) {}
    }
  }

  function findClippedMatteLayer(comp, contentLayer) {
    var i, lyr;
    if (!comp || !contentLayer) return null;
    try {
      if (contentLayer.trackMatteLayer && (contentLayer.trackMatteLayer instanceof ShapeLayer)) {
        return contentLayer.trackMatteLayer;
      }
    } catch (eTM) {}

    for (i = 1; i <= comp.numLayers; i += 1) {
      try {
        lyr = comp.layer(i);
        if ((lyr instanceof ShapeLayer) && lyr.parent === contentLayer &&
            String(lyr.name).indexOf("[Matte]") !== -1) {
          return lyr;
        }
      } catch (eScan) {}
    }

    try {
      if (contentLayer.index > 1) {
        lyr = comp.layer(contentLayer.index - 1);
        if ((lyr instanceof ShapeLayer) && lyr.parent === contentLayer) {
          return lyr;
        }
      }
    } catch (eAbove) {}

    return null;
  }

  function setPropValueSmart(prop, val, t) {
    if (!prop) return;
    if (prop.numKeys && prop.numKeys > 0) {
      prop.setValueAtTime(t, val);
    } else {
      prop.setValue(val);
    }
  }

  function findFirstMatchDeep(group, matchName) {
    var i, p, found;
    if (!group || !group.numProperties) return null;
    for (i = 1; i <= group.numProperties; i += 1) {
      p = group.property(i);
      if (p.matchName === matchName) return p;
      if (p.propertyType === PropertyType.INDEXED_GROUP || p.propertyType === PropertyType.NAMED_GROUP) {
        found = findFirstMatchDeep(p, matchName);
        if (found) return found;
      }
    }
    return null;
  }

  function buildShapePreservingCenter(existingShapeVal, pathData, comp, offsetX, offsetY) {
    var targetShape = buildShapeObj(pathData, comp, offsetX, offsetY);
    if (!existingShapeVal || !existingShapeVal.vertices || existingShapeVal.vertices.length === 0 || targetShape.vertices.length === 0) {
      return targetShape;
    }
    var i, v;
    var oMinX = 1e9, oMinY = 1e9, oMaxX = -1e9, oMaxY = -1e9;
    var nMinX = 1e9, nMinY = 1e9, nMaxX = -1e9, nMaxY = -1e9;
    for (i = 0; i < existingShapeVal.vertices.length; i += 1) {
      v = existingShapeVal.vertices[i];
      if (v[0] < oMinX) oMinX = v[0];
      if (v[1] < oMinY) oMinY = v[1];
      if (v[0] > oMaxX) oMaxX = v[0];
      if (v[1] > oMaxY) oMaxY = v[1];
    }
    for (i = 0; i < targetShape.vertices.length; i += 1) {
      v = targetShape.vertices[i];
      if (v[0] < nMinX) nMinX = v[0];
      if (v[1] < nMinY) nMinY = v[1];
      if (v[0] > nMaxX) nMaxX = v[0];
      if (v[1] > nMaxY) nMaxY = v[1];
    }
    var dx = ((oMinX + oMaxX) / 2) - ((nMinX + nMaxX) / 2);
    var dy = ((oMinY + oMaxY) / 2) - ((nMinY + nMaxY) / 2);
    var shifted = [];
    for (i = 0; i < targetShape.vertices.length; i += 1) {
      v = targetShape.vertices[i];
      shifted.push([v[0] + dx, v[1] + dy]);
    }
    targetShape.vertices = shifted;
    return targetShape;
  }

  function updateVectorFillInPlace(rootV, node, t) {
    var fl = findFirstMatchDeep(rootV, "ADBE Vector Graphic - Fill");
    var hasSolidFill = node.fills && node.fills.length > 0 && node.fills[0] && node.fills[0].type !== "gradient";
    var fc, firstGrp, vg;
    if (hasSolidFill) {
      if (fl) {
        try { fl.enabled = true; } catch (eEn) {}
        fc = node.fills[0].color || [0, 0, 0];
        setPropValueSmart(fl.property("ADBE Vector Fill Color"), [fc[0], fc[1], fc[2], 1], t);
        setPropValueSmart(fl.property("ADBE Vector Fill Opacity"), clampOpacity(node.fills[0].opacity), t);
      } else {
        firstGrp = findFirstMatchDeep(rootV, "ADBE Vector Group");
        if (firstGrp) {
          vg = firstGrp.property("ADBE Vectors Group");
          addFillToGroup(vg, node.fills[0]);
        }
      }
    } else if (fl && (!node.fills || node.fills.length === 0)) {
      try { fl.enabled = false; } catch (eDis) {}
    }
  }

  function updateVectorStrokeInPlace(rootV, node, t) {
    var stProp = findFirstMatchDeep(rootV, "ADBE Vector Graphic - Stroke");
    var hasSolidStroke = node.strokes && node.strokes.length > 0 && node.strokes[0] && node.strokes[0].type !== "gradient";
    var sc, sw, firstGrp, vg;
    if (hasSolidStroke) {
      if (stProp) {
        try { stProp.enabled = true; } catch (eEn) {}
        sc = node.strokes[0].color || [0, 0, 0];
        sw = Number(node.strokes[0].width) || 1;
        setPropValueSmart(stProp.property("ADBE Vector Stroke Color"), [sc[0], sc[1], sc[2], 1], t);
        setPropValueSmart(stProp.property("ADBE Vector Stroke Opacity"), clampOpacity(node.strokes[0].opacity), t);
        setPropValueSmart(stProp.property("ADBE Vector Stroke Width"), sw, t);
        try { setPropValueSmart(stProp.property("ADBE Vector Stroke Line Cap"), mapCapValue(node.strokes[0].cap), t); } catch (eCap) {}
        try { setPropValueSmart(stProp.property("ADBE Vector Stroke Line Join"), mapJoinValue(node.strokes[0].join), t); } catch (eJoin) {}
      } else {
        firstGrp = findFirstMatchDeep(rootV, "ADBE Vector Group");
        if (firstGrp) {
          vg = firstGrp.property("ADBE Vectors Group");
          addStrokeToGroup(vg, node.strokes[0]);
        }
      }
    } else if (stProp && (!node.strokes || node.strokes.length === 0)) {
      try { stProp.enabled = false; } catch (eDis) {}
    }
  }

  function updateGradientStyleInPlace(gradProp, gradSpec, comp, offsetX, offsetY, isStroke, t) {
    if (!gradProp || !gradSpec) return;
    setPropValueSmart(gradProp.property("ADBE Vector Grad Type"), gradSpec.gradientType === "radial" ? 2 : 1, t);
    setPropValueSmart(
      gradProp.property("ADBE Vector Grad Start Pt"),
      toShapePt(gradSpec.startPoint || [0, 0], comp, offsetX, offsetY),
      t
    );
    setPropValueSmart(
      gradProp.property("ADBE Vector Grad End Pt"),
      toShapePt(gradSpec.endPoint || [100, 0], comp, offsetX, offsetY),
      t
    );
    if (gradSpec.gradientType === "radial") {
      try {
        setPropValueSmart(gradProp.property("ADBE Vector Grad HiLite Length"), Number(gradSpec.hiliteLength) || 0, t);
        setPropValueSmart(gradProp.property("ADBE Vector Grad HiLite Angle"), -(Number(gradSpec.hiliteAngle) || 0), t);
      } catch (eHi) {}
    }
    if (isStroke) {
      setPropValueSmart(gradProp.property("ADBE Vector Stroke Opacity"), clampOpacity(gradSpec.opacity), t);
      setPropValueSmart(gradProp.property("ADBE Vector Stroke Width"), Number(gradSpec.width) || 1, t);
    } else {
      setPropValueSmart(gradProp.property("ADBE Vector Fill Opacity"), clampOpacity(gradSpec.opacity), t);
    }
  }

  function updateShapeGeometryKindMatches(rootV, node) {
    if (node.parametric) {
      if (node.parametric.kind === "rect") {
        return !!findFirstMatchDeep(rootV, "ADBE Vector Shape - Rect");
      }
      if (node.parametric.kind === "ellipse") {
        return !!findFirstMatchDeep(rootV, "ADBE Vector Shape - Ellipse");
      }
      return false;
    }
    if (node.type === "shape" && node.path) {
      return !!findFirstMatchDeep(rootV, "ADBE Vector Shape - Group") &&
        !findFirstMatchDeep(rootV, "ADBE Vector Shape - Rect") &&
        !findFirstMatchDeep(rootV, "ADBE Vector Shape - Ellipse");
    }
    return false;
  }

  function updateShapeGeometryPropsInPlace(rootV, node, comp, offsetX, offsetY, t) {
    var rProp, eProp, shProp, pathValProp, newShape;
    if (node.parametric) {
      if (node.parametric.kind === "rect") {
        rProp = findFirstMatchDeep(rootV, "ADBE Vector Shape - Rect");
        if (!rProp) return false;
        setPropValueSmart(
          rProp.property("ADBE Vector Rect Size"),
          [Number(node.parametric.size[0]), Number(node.parametric.size[1])],
          t
        );
        setPropValueSmart(
          rProp.property("ADBE Vector Rect Roundness"),
          Number(node.parametric.roundness) || 0,
          t
        );
        return true;
      }
      if (node.parametric.kind === "ellipse") {
        eProp = findFirstMatchDeep(rootV, "ADBE Vector Shape - Ellipse");
        if (!eProp) return false;
        setPropValueSmart(
          eProp.property("ADBE Vector Ellipse Size"),
          [Number(node.parametric.size[0]), Number(node.parametric.size[1])],
          t
        );
        return true;
      }
      return false;
    }

    if (node.type === "shape" && node.path) {
      shProp = findFirstMatchDeep(rootV, "ADBE Vector Shape - Group");
      if (!shProp) return false;
      pathValProp = shProp.property("ADBE Vector Shape");
      newShape = buildShapePreservingCenter(pathValProp.valueAtTime(t, false), node.path, comp, offsetX, offsetY);
      setPropValueSmart(pathValProp, newShape, t);
      return true;
    }
    return false;
  }

  function updateRasterLayerInPlace(existingLayer, node) {
    var srcFile = new File(String(node.filePath || ""));
    if (!srcFile.exists) {
      return false;
    }
    var destInfo = resolveRasterDestFolder();
    var destDir = destInfo.dir;
    if (!destDir.exists) {
      destDir.create();
    }
    var fileName = String(srcFile.name || ("ot_" + (new Date().getTime()) + ".png"));
    var destFile = new File(destDir.fsName + "/" + fileName);
    if (srcFile.fsName !== destFile.fsName) {
      if (destFile.exists) {
        var dotIdx = fileName.lastIndexOf(".");
        var stem = dotIdx > 0 ? fileName.slice(0, dotIdx) : fileName;
        var ext = dotIdx > 0 ? fileName.slice(dotIdx) : "";
        destFile = new File(destDir.fsName + "/" + stem + "_" + (new Date().getTime()) + ext);
      }
      if (!srcFile.copy(destFile) || !destFile.exists) {
        return false;
      }
      if (node.isTempAsset) {
        try { srcFile.remove(); } catch (eRmSrc) {}
      }
    }

    var replaced = false;
    try {
      if (existingLayer.source && typeof existingLayer.source.replace === "function") {
        existingLayer.source.replace(destFile);
        replaced = true;
      }
    } catch (eRep1) {}

    if (!replaced) {
      var newFootage = app.project.importFile(new ImportOptions(destFile));
      var assetsFolder = findOrCreateProjectFolder(destInfo.projectFolderName);
      try { newFootage.parentFolder = assetsFolder; } catch (eFld) {}
      existingLayer.replaceSource(newFootage, false);
    }
    return true;
  }

  function shiftGeometryProp(prop, dx, dy) {
    if (!prop) return;
    var mn = prop.matchName;
    var posProp, cur, shProp, s, i, verts, newVerts;
    if (mn === "ADBE Vector Shape - Rect") {
      posProp = prop.property("ADBE Vector Rect Position");
      if (posProp) {
        cur = posProp.value;
        posProp.setValue([cur[0] + dx, cur[1] + dy]);
      }
      return;
    }
    if (mn === "ADBE Vector Shape - Ellipse") {
      posProp = prop.property("ADBE Vector Ellipse Position");
      if (posProp) {
        cur = posProp.value;
        posProp.setValue([cur[0] + dx, cur[1] + dy]);
      }
      return;
    }
    if (mn === "ADBE Vector Shape - Group") {
      shProp = prop.property("ADBE Vector Shape");
      if (shProp) {
        s = shProp.value;
        if (s && s.vertices && s.vertices.length > 0) {
          newVerts = [];
          verts = s.vertices;
          for (i = 0; i < verts.length; i += 1) {
            newVerts.push([verts[i][0] + dx, verts[i][1] + dy]);
          }
          s.vertices = newVerts;
          shProp.setValue(s);
        }
      }
    }
  }

  function replaceGeometryPreservingGroupAnimations(layer, node, comp, offsetX, offsetY, t) {
    var rootV = layer.property("ADBE Root Vectors Group");
    var firstGrp = findFirstMatchDeep(rootV, "ADBE Vector Group");
    if (!firstGrp) {
      rebuildShapeLayerVectorsPreservingCenter(layer, [node], comp, offsetX, offsetY, t);
      return;
    }

    var oldRect = null;
    var hasOld = false;
    var oldCx = 0;
    var oldCy = 0;
    try {
      oldRect = layer.sourceRectAtTime(t, false);
      if (oldRect && (oldRect.width > 0 || oldRect.height > 0)) {
        hasOld = true;
        oldCx = oldRect.left + oldRect.width / 2;
        oldCy = oldRect.top + oldRect.height / 2;
      }
    } catch (eOldR) {}

    var vg = firstGrp.property("ADBE Vectors Group");
    var k, mn, beforeCount, afterCount, addedCount, m;
    for (k = vg.numProperties; k >= 1; k -= 1) {
      mn = vg.property(k).matchName;
      if (mn === "ADBE Vector Shape - Rect" ||
          mn === "ADBE Vector Shape - Ellipse" ||
          mn === "ADBE Vector Shape - Star" ||
          mn === "ADBE Vector Shape - Group" ||
          mn === "ADBE Vector Filter - Merge") {
        vg.property(k).remove();
      }
    }

    rootV = layer.property("ADBE Root Vectors Group");
    firstGrp = findFirstMatchDeep(rootV, "ADBE Vector Group");
    vg = firstGrp.property("ADBE Vectors Group");
    beforeCount = vg.numProperties;

    addGeometryToGroup(vg, node, comp, offsetX, offsetY);

    rootV = layer.property("ADBE Root Vectors Group");
    firstGrp = findFirstMatchDeep(rootV, "ADBE Vector Group");
    vg = firstGrp.property("ADBE Vectors Group");
    afterCount = vg.numProperties;
    addedCount = afterCount - beforeCount;

    for (m = 0; m < addedCount; m += 1) {
      vg.property(beforeCount + 1 + m).moveTo(1 + m);
      rootV = layer.property("ADBE Root Vectors Group");
      firstGrp = findFirstMatchDeep(rootV, "ADBE Vector Group");
      vg = firstGrp.property("ADBE Vectors Group");
    }

    rootV = layer.property("ADBE Root Vectors Group");
    if (!findFirstGradient(node.fills)) {
      updateVectorFillInPlace(rootV, node, t);
    }
    if (!findFirstGradient(node.strokes)) {
      updateVectorStrokeInPlace(rootV, node, t);
    }

    if (hasOld && addedCount > 0) {
      try {
        var newRect = layer.sourceRectAtTime(t, false);
        if (newRect && (newRect.width > 0 || newRect.height > 0)) {
          var dx = oldCx - (newRect.left + newRect.width / 2);
          var dy = oldCy - (newRect.top + newRect.height / 2);
          if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
            rootV = layer.property("ADBE Root Vectors Group");
            firstGrp = findFirstMatchDeep(rootV, "ADBE Vector Group");
            vg = firstGrp.property("ADBE Vectors Group");
            for (m = 1; m <= addedCount; m += 1) {
              shiftGeometryProp(vg.property(m), dx, dy);
            }
          }
        }
      } catch (eNewR) {}
    }
  }

  function updateExistingLayer(existingLayer, node, comp, offsetX, offsetY) {
    var t = comp.time;
    var contents, textDocProp, td, base, bw, bh, b, i, run, sIdx, eIdx, cr;
    var rootV, gFill, gStroke, gFillProp, gStrokeProp;
    var children, maskIdx, maskNode, contentChildren, matteLayer, matteNode, contentOk;

    // Grupo con Clipping Mask -> actualiza contentLayer (Shape/Text/Raster) + matteLayer
    if (node.type === "group" && node.clipped && node.children && node.children.length >= 2) {
      children = node.children;
      maskIdx = 0;
      for (i = 0; i < children.length; i += 1) {
        if (children[i] && children[i].isClippingMask) {
          maskIdx = i;
          break;
        }
      }
      maskNode = children[maskIdx];
      contentChildren = [];
      for (i = 0; i < children.length; i += 1) {
        if (i !== maskIdx) {
          contentChildren.push(children[i]);
        }
      }

      contentOk = false;
      if (existingLayer instanceof ShapeLayer) {
        rebuildShapeLayerVectorsPreservingCenter(existingLayer, contentChildren, comp, offsetX, offsetY, t);
        contentOk = true;
      } else if (contentChildren.length === 1 &&
          ((existingLayer instanceof TextLayer && contentChildren[0].type === "text") ||
           (existingLayer instanceof AVLayer && !(existingLayer instanceof ShapeLayer) && !(existingLayer instanceof TextLayer) && contentChildren[0].type === "raster"))) {
        contentOk = updateExistingLayer(existingLayer, contentChildren[0], comp, offsetX, offsetY);
      }
      if (!contentOk) return false;

      matteLayer = findClippedMatteLayer(comp, existingLayer);
      if (matteLayer) {
        matteNode = {
          type: maskNode.type === "compound" ? "compound" : "shape",
          name: (node.name ? String(node.name) : "Clip") + " [Matte]",
          visible: true,
          opacity: 100,
          parametric: maskNode.parametric,
          path: maskNode.path,
          paths: maskNode.paths,
          fills: [{ type: "solid", color: [1, 1, 1], opacity: 100 }],
          strokes: []
        };
        rebuildShapeLayerVectorsPreservingCenter(matteLayer, [matteNode], comp, offsetX, offsetY, t);
        try { matteLayer.parent = existingLayer; } catch (ePar) {}
      }
      return true;
    }

    if ((existingLayer instanceof TextLayer) && node.type === "text") {
      contents = String(node.contents || "");
      textDocProp = existingLayer.property("ADBE Text Properties").property("ADBE Text Document");
      td = textDocProp.value;
      td.text = contents;
      base = node.baseStyle || {};
      applyTextStyleProps(td, base);
      if (base.justification) {
        try { td.justification = mapJustificationToAE(base.justification); } catch (eJust) {}
      }
      if (typeof base.autoLeading === "boolean") {
        try {
          td.autoLeading = base.autoLeading;
          if (!base.autoLeading && typeof base.leading === "number" && base.leading > 0) {
            td.leading = Number(base.leading);
          }
        } catch (eLead) {}
      }
      if (node.textKind === "area") {
        b = node.box || { left: 0, top: 0, width: 300, height: 150 };
        bw = Math.max(4, Number(b.width));
        bh = Math.max(4, Number(b.height));
        try { td.boxTextSize = [bw, bh]; } catch (eBTS) {}
        try { td.boxTextPos = [-bw / 2, -bh / 2]; } catch (eBTP) {}
        try { td.boxVerticalAlignment = BoxVerticalAlignment.TOP; } catch (eBVA) {}
      }
      if (node.runs && node.runs.length > 0 && contents.length > 0) {
        for (i = 0; i < node.runs.length; i += 1) {
          run = node.runs[i];
          sIdx = Math.max(0, Number(run.start) || 0);
          eIdx = Math.min(contents.length, Number(run.end) || 0);
          if (eIdx > sIdx) {
            try {
              cr = td.characterRange(sIdx, eIdx);
              applyTextStyleProps(cr, run);
            } catch (eCR) {}
          }
        }
      }
      setPropValueSmart(textDocProp, td, t);
      return true;
    }

    if ((existingLayer instanceof AVLayer) && !(existingLayer instanceof ShapeLayer) && !(existingLayer instanceof TextLayer) && node.type === "raster") {
      return updateRasterLayerInPlace(existingLayer, node);
    }

    if (!(existingLayer instanceof ShapeLayer)) {
      return false;
    }

    // Grupo regular -> reconstruye vectores en su lugar conservando modificadores ra\u00edz y transform de capa
    if (node.type === "group") {
      rebuildShapeLayerVectorsPreservingCenter(existingLayer, [node], comp, offsetX, offsetY, t);
      return true;
    }

    if (node.type === "compound") {
      if (!hasAlignedStroke(node.strokes) && !nodeHasGradient(node)) {
        replaceGeometryPreservingGroupAnimations(existingLayer, node, comp, offsetX, offsetY, t);
      } else {
        rebuildShapeLayerVectorsPreservingCenter(existingLayer, [node], comp, offsetX, offsetY, t);
      }
      return true;
    }

    if (node.type === "shape") {
      rootV = existingLayer.property("ADBE Root Vectors Group");
      gFill = findFirstGradient(node.fills);
      gStroke = findFirstGradient(node.strokes);

      if ((gFill || gStroke) && updateShapeGeometryKindMatches(rootV, node)) {
        gFillProp = findFirstMatchDeep(rootV, "ADBE Vector Graphic - G-Fill");
        gStrokeProp = findFirstMatchDeep(rootV, "ADBE Vector Graphic - G-Stroke");
        if ((!gFill || gFillProp) && (!gStroke || gStrokeProp)) {
          updateShapeGeometryPropsInPlace(rootV, node, comp, offsetX, offsetY, t);
          if (gFill && gFillProp) {
            updateGradientStyleInPlace(gFillProp, gFill, comp, offsetX, offsetY, false, t);
          }
          if (gStroke && gStrokeProp) {
            updateGradientStyleInPlace(gStrokeProp, gStroke, comp, offsetX, offsetY, true, t);
          }
          if (!gFill) updateVectorFillInPlace(rootV, node, t);
          if (!gStroke) updateVectorStrokeInPlace(rootV, node, t);
          return true;
        }
      }

      if (!gFill && !gStroke && !hasAlignedStroke(node.strokes) && updateShapeGeometryKindMatches(rootV, node)) {
        updateVectorFillInPlace(rootV, node, t);
        updateVectorStrokeInPlace(rootV, node, t);
        updateShapeGeometryPropsInPlace(rootV, node, comp, offsetX, offsetY, t);
        return true;
      }

      if (!hasAlignedStroke(node.strokes)) {
        replaceGeometryPreservingGroupAnimations(existingLayer, node, comp, offsetX, offsetY, t);
        if (gFill || gStroke) {
          rootV = existingLayer.property("ADBE Root Vectors Group");
          gFillProp = findFirstMatchDeep(rootV, "ADBE Vector Graphic - G-Fill");
          gStrokeProp = findFirstMatchDeep(rootV, "ADBE Vector Graphic - G-Stroke");
          if (gFill && gFillProp) updateGradientStyleInPlace(gFillProp, gFill, comp, offsetX, offsetY, false, t);
          if (gStroke && gStrokeProp) updateGradientStyleInPlace(gStrokeProp, gStroke, comp, offsetX, offsetY, true, t);
        }
        return true;
      }

      // Aligned stroke
      rebuildShapeLayerVectorsPreservingCenter(existingLayer, [node], comp, offsetX, offsetY, t);
      return true;
    }

    return false;
  }

  function mapJustificationToAE(jStr) {
    if (jStr === "center") return ParagraphJustification.CENTER_JUSTIFY;
    if (jStr === "right") return ParagraphJustification.RIGHT_JUSTIFY;
    if (jStr === "full") return ParagraphJustification.FULL_JUSTIFY_LASTLINE_FULL;
    return ParagraphJustification.LEFT_JUSTIFY;
  }

  function applyTextStyleProps(target, st) {
    if (!st) return;
    if (st.font) {
      try { target.font = String(st.font); } catch (eFnt) {}
    }
    if (typeof st.fontSize === "number" && st.fontSize > 0) {
      try { target.fontSize = Number(st.fontSize); } catch (eFS) {}
    }
    if (typeof st.applyFill === "boolean") {
      try { target.applyFill = st.applyFill; } catch (eAF) {}
    }
    if (st.applyFill && st.fillColor) {
      try { target.fillColor = [st.fillColor[0], st.fillColor[1], st.fillColor[2]]; } catch (eFC) {}
    }
    if (typeof st.applyStroke === "boolean") {
      try { target.applyStroke = st.applyStroke; } catch (eAS) {}
    }
    if (st.applyStroke && st.strokeColor) {
      try { target.strokeColor = [st.strokeColor[0], st.strokeColor[1], st.strokeColor[2]]; } catch (eSC) {}
    }
    if (st.applyStroke && typeof st.strokeWidth === "number") {
      try { target.strokeWidth = Number(st.strokeWidth); } catch (eSW) {}
    }
    if (typeof st.tracking === "number") {
      try { target.tracking = Number(st.tracking); } catch (eTr) {}
    }
    if (typeof st.baselineShift === "number") {
      try { target.baselineShift = Number(st.baselineShift); } catch (eBS) {}
    }
    if (typeof st.horizontalScale === "number" && st.horizontalScale > 0) {
      try { target.horizontalScale = Number(st.horizontalScale) / 100; } catch (eHS) {}
    }
    if (typeof st.verticalScale === "number" && st.verticalScale > 0) {
      try { target.verticalScale = Number(st.verticalScale) / 100; } catch (eVS) {}
    }
  }

  function createTextLayer(comp, node, offsetX, offsetY, centerAnchor) {
    var contents = String(node.contents || "");
    var layer;
    var b = node.box || { left: 0, top: 0, width: 300, height: 150 };
    var bw = Math.max(4, Number(b.width));
    var bh = Math.max(4, Number(b.height));

    if (node.textKind === "area") {
      layer = comp.layers.addBoxText([bw, bh], contents);
    } else {
      layer = comp.layers.addText(contents);
    }

    layer.name = node.name ? String(node.name) : "Texto";
    layer.enabled = node.visible !== false;
    layer.blendingMode = mapBlendingMode(node.blendMode);

    var textProps = layer.property("ADBE Text Properties");
    var textDocProp = textProps.property("ADBE Text Document");
    var td = textDocProp.value;
    var base = node.baseStyle || {};

    applyTextStyleProps(td, base);
    if (base.justification) {
      try { td.justification = mapJustificationToAE(base.justification); } catch (eJust) {}
    }
    if (typeof base.autoLeading === "boolean") {
      try {
        td.autoLeading = base.autoLeading;
        if (!base.autoLeading && typeof base.leading === "number" && base.leading > 0) {
          td.leading = Number(base.leading);
        }
      } catch (eLead) {}
    }

    if (node.textKind === "area") {
      try { td.boxTextSize = [bw, bh]; } catch (eBTS) {}
      try { td.boxTextPos = [-bw / 2, -bh / 2]; } catch (eBTP) {}
      try { td.boxVerticalAlignment = BoxVerticalAlignment.TOP; } catch (eBVA) {}
    }

    if (node.runs && node.runs.length > 0 && contents.length > 0) {
      var i, run, sIdx, eIdx, cr;
      for (i = 0; i < node.runs.length; i += 1) {
        run = node.runs[i];
        sIdx = Math.max(0, Number(run.start) || 0);
        eIdx = Math.min(contents.length, Number(run.end) || 0);
        if (eIdx > sIdx) {
          try {
            cr = td.characterRange(sIdx, eIdx);
            applyTextStyleProps(cr, run);
          } catch (eCR) {}
        }
      }
    }

    textDocProp.setValue(td);

    var tr = layer.property("ADBE Transform Group");
    tr.property("ADBE Opacity").setValue(clampOpacity(node.opacity));

    if (node.textKind === "area") {
      tr.property("ADBE Anchor Point").setValue([0, 0]);
      tr.property("ADBE Position").setValue([
        Number(b.left) + bw / 2 + offsetX,
        Number(b.top) + bh / 2 + offsetY
      ]);
      if (typeof node.rotation === "number" && Math.abs(node.rotation) > 0.001) {
        tr.property("ADBE Rotate Z").setValue(Number(node.rotation));
      }
    } else if (node.textKind === "path" && node.textPath) {
      tr.property("ADBE Anchor Point").setValue([0, 0]);
      tr.property("ADBE Position").setValue([comp.width / 2, comp.height / 2]);
      var maskParade = layer.property("ADBE Mask Parade");
      var maskAtom = maskParade.addProperty("ADBE Mask Atom");
      maskAtom.maskMode = MaskMode.NONE;
      maskAtom.property("ADBE Mask Shape").setValue(
        buildShapeObj(node.textPath, comp, offsetX, offsetY)
      );
      var pathOpts = layer.property("ADBE Text Properties").property("ADBE Text Path Options");
      pathOpts.property("ADBE Text Path").setValue(1);
    } else {
      var anc = node.anchor || [comp.width / 2, comp.height / 2];
      var rot = Number(node.rotation) || 0;
      var sx = (node.scale && node.scale[0]) ? Number(node.scale[0]) : 100;
      var sy = (node.scale && node.scale[1]) ? Number(node.scale[1]) : 100;
      if (node.visualBounds && node.visualBounds.width > 0 && node.visualBounds.height > 0) {
        tr.property("ADBE Anchor Point").setValue([0, 0]);
        tr.property("ADBE Scale").setValue([sx, sy]);
        tr.property("ADBE Rotate Z").setValue(rot);
        tr.property("ADBE Position").setValue([comp.width / 2, comp.height / 2]);
        var vb = node.visualBounds;
        var targetCx = Number(vb.left) + Number(vb.width) / 2 + offsetX;
        var targetCy = Number(vb.top) + Number(vb.height) / 2 + offsetY;
        var trRect = null;
        try {
          trRect = layer.sourceRectAtTime(comp.time, false);
        } catch (eTR) {}
        if (trRect && (trRect.width > 0 || trRect.height > 0)) {
          var rCx = trRect.left + trRect.width / 2;
          var rCy = trRect.top + trRect.height / 2;
          if (centerAnchor) {
            tr.property("ADBE Anchor Point").setValue([rCx, rCy]);
            tr.property("ADBE Position").setValue([targetCx, targetCy]);
          } else {
            tr.property("ADBE Anchor Point").setValue([0, 0]);
            tr.property("ADBE Position").setValue([targetCx - rCx, targetCy - rCy]);
          }
        } else {
          tr.property("ADBE Position").setValue([Number(anc[0]) + offsetX, Number(anc[1]) + offsetY]);
        }
      } else {
        tr.property("ADBE Position").setValue([Number(anc[0]) + offsetX, Number(anc[1]) + offsetY]);
        tr.property("ADBE Scale").setValue([sx, sy]);
        tr.property("ADBE Rotate Z").setValue(rot);
        if (centerAnchor && Math.abs(rot) < 0.01 && Math.abs(sx - 100) < 0.1 && Math.abs(sy - 100) < 0.1) {
          centerLayerAnchor(layer, comp);
        }
      }
    }

    tagLayerOtId(layer, node.otId);
    return layer;
  }

  function findOrCreateProjectFolder(folderName) {
    var i, item;
    for (i = 1; i <= app.project.numItems; i += 1) {
      item = app.project.item(i);
      if ((item instanceof FolderItem) && String(item.name) === folderName) {
        return item;
      }
    }
    return app.project.items.addFolder(folderName);
  }

  function resolveRasterDestFolder() {
    if (app.project && app.project.file && app.project.file.parent) {
      return {
        dir: new Folder(app.project.file.parent.fsName + "/im\u00e1genes"),
        projectFolderName: "im\u00e1genes"
      };
    }
    return {
      dir: new Folder(Folder.myDocuments.fsName + "/Overtrucho Assets"),
      projectFolderName: "Overtrucho Assets"
    };
  }

  function createRasterLayer(comp, node, offsetX, offsetY) {
    var srcFile = new File(String(node.filePath || ""));
    if (!srcFile.exists) {
      throw new Error("Archivo PNG no encontrado: " + String(node.filePath));
    }

    var destInfo = resolveRasterDestFolder();
    var destDir = destInfo.dir;
    if (!destDir.exists) {
      destDir.create();
    }

    var fileName = String(srcFile.name || ("ot_" + (new Date().getTime()) + ".png"));
    var destFile = new File(destDir.fsName + "/" + fileName);
    if (srcFile.fsName !== destFile.fsName) {
      if (destFile.exists) {
        var dotIdx = fileName.lastIndexOf(".");
        var stem = dotIdx > 0 ? fileName.slice(0, dotIdx) : fileName;
        var ext = dotIdx > 0 ? fileName.slice(dotIdx) : "";
        destFile = new File(destDir.fsName + "/" + stem + "_" + (new Date().getTime()) + ext);
      }
      if (!srcFile.copy(destFile) || !destFile.exists) {
        throw new Error("No se pudo copiar PNG a: " + destFile.fsName);
      }
      if (node.isTempAsset) {
        try { srcFile.remove(); } catch (eRmSrc) {}
      }
    }

    var footage = app.project.importFile(new ImportOptions(destFile));
    var assetsFolder = findOrCreateProjectFolder(destInfo.projectFolderName);
    try {
      footage.parentFolder = assetsFolder;
    } catch (eFld) {}

    var layer = comp.layers.add(footage);
    layer.name = node.name ? String(node.name) : "Imagen";
    layer.enabled = node.visible !== false;
    layer.blendingMode = mapBlendingMode(node.blendMode);

    var b = node.bounds || { left: 0, top: 0, width: footage.width, height: footage.height };
    var sx = footage.width > 0 ? (Number(b.width) / footage.width) * 100 : 100;
    var sy = footage.height > 0 ? (Number(b.height) / footage.height) * 100 : 100;
    var tr = layer.property("ADBE Transform Group");
    tr.property("ADBE Scale").setValue([sx, sy]);
    tr.property("ADBE Position").setValue([
      Number(b.left) + Number(b.width) / 2 + offsetX,
      Number(b.top) + Number(b.height) / 2 + offsetY
    ]);
    tr.property("ADBE Opacity").setValue(clampOpacity(node.opacity));
    tagLayerOtId(layer, node.otId);
    return layer;
  }

  function tryUpdateNodeLayer(comp, node, totalNodes, offsetX, offsetY, usedLayers, counters, origSelectedLayers, nodeOrderIndex, poolLayer) {
    var existingLayer = findTargetLayerForUpdate(comp, node, totalNodes, usedLayers, origSelectedLayers, nodeOrderIndex, poolLayer);
    if (existingLayer && updateExistingLayer(existingLayer, node, comp, offsetX, offsetY)) {
      usedLayers.push(existingLayer);
      tagLayerOtId(existingLayer, node.otId);
      if (counters) counters.updated += 1;
      return true;
    }
    return false;
  }

  function emitTreeWithGradients(comp, node, offsetX, offsetY, centerAnchor, poolLayer, parentOpacity, parentVisible, parentBlendMode, updateMode, usedLayers, counters, origSelectedLayers, nodeOrderIndex) {
    var effVisible = (parentVisible !== false) && (node.visible !== false);
    var effOpacity = (clampOpacity(parentOpacity) * clampOpacity(node.opacity)) / 100;
    var effBlend = (node.blendMode && node.blendMode !== "normal") ? node.blendMode : (parentBlendMode || "normal");
    var i, count, cloned;

    if (node.type === "group" && node.clipped && node.children && node.children.length >= 2) {
      cloned = cloneWithGroupProps(node, effVisible, effOpacity, effBlend);
      if (updateMode && tryUpdateNodeLayer(comp, cloned, 2, offsetX, offsetY, usedLayers, counters, origSelectedLayers, nodeOrderIndex, poolLayer)) {
        return 0;
      }
      return createClippedGroupLayers(
        comp,
        cloned,
        offsetX,
        offsetY,
        centerAnchor,
        poolLayer
      );
    }

    if (node.type === "group" && node.children) {
      count = 0;
      for (i = node.children.length - 1; i >= 0; i -= 1) {
        count += emitTreeWithGradients(
          comp,
          node.children[i],
          offsetX,
          offsetY,
          centerAnchor,
          poolLayer,
          effOpacity,
          effVisible,
          effBlend,
          updateMode,
          usedLayers,
          counters,
          origSelectedLayers,
          i
        );
      }
      return count;
    }

    cloned = cloneWithGroupProps(node, effVisible, effOpacity, effBlend);
    if (updateMode && tryUpdateNodeLayer(comp, cloned, 2, offsetX, offsetY, usedLayers, counters, origSelectedLayers, nodeOrderIndex, poolLayer)) {
      return 0;
    }

    createSingleNodeLayer(
      comp,
      cloned,
      offsetX,
      offsetY,
      centerAnchor,
      poolLayer
    );
    return 1;
  }

  function createSingleNodeLayer(comp, node, offsetX, offsetY, centerAnchor, poolLayer) {
    if (node.type === "text") {
      return createTextLayer(comp, node, offsetX, offsetY, centerAnchor);
    }
    if (node.type === "raster") {
      return createRasterLayer(comp, node, offsetX, offsetY);
    }

    var layer, rootVectors;
    if (poolLayer && nodeHasGradient(node)) {
      layer = createGradientLayer(comp, poolLayer, node, offsetX, offsetY);
    } else {
      layer = comp.layers.addShape();
      layer.name = node.name ? String(node.name) : "Overtrucho";
      layer.enabled = node.visible !== false;
      layer.blendingMode = mapBlendingMode(node.blendMode);
      rootVectors = layer.property("ADBE Root Vectors Group");
      addVectorNode(rootVectors, node, comp, offsetX, offsetY);
    }
    if (centerAnchor) {
      centerLayerAnchor(layer, comp);
    }
    tagLayerOtId(layer, node.otId);
    return layer;
  }

  function createClippedGroupLayers(comp, groupNode, offsetX, offsetY, centerAnchor, poolLayer) {
    var children = groupNode.children || [];
    var maskIdx = 0;
    var i, maskNode, contentChildren, contentLayer, rootVectors, matteLayer, matteRoot, matteNode;

    for (i = 0; i < children.length; i += 1) {
      if (children[i] && children[i].isClippingMask) {
        maskIdx = i;
        break;
      }
    }

    maskNode = children[maskIdx];
    contentChildren = [];
    for (i = 0; i < children.length; i += 1) {
      if (i !== maskIdx) {
        contentChildren.push(children[i]);
      }
    }

    // Capa de contenido (abajo del matte)
    if (
      contentChildren.length === 1 &&
      (contentChildren[0].type === "text" ||
       contentChildren[0].type === "raster" ||
       (poolLayer && nodeHasGradient(contentChildren[0])))
    ) {
      contentLayer = createSingleNodeLayer(comp, contentChildren[0], offsetX, offsetY, false, poolLayer);
      contentLayer.name = groupNode.name ? String(groupNode.name) : contentLayer.name;
      contentLayer.blendingMode = mapBlendingMode(groupNode.blendMode);
      contentLayer.enabled = groupNode.visible !== false;
      if (centerAnchor && contentChildren[0].type !== "raster" && contentChildren[0].type !== "text") {
        centerLayerAnchor(contentLayer, comp);
      }
    } else {
      contentLayer = comp.layers.addShape();
      contentLayer.name = groupNode.name ? String(groupNode.name) : "Grupo Recortado";
      contentLayer.enabled = groupNode.visible !== false;
      contentLayer.blendingMode = mapBlendingMode(groupNode.blendMode);
      rootVectors = contentLayer.property("ADBE Root Vectors Group");
      for (i = 0; i < contentChildren.length; i += 1) {
        addVectorNode(rootVectors, contentChildren[i], comp, offsetX, offsetY);
      }
      if (centerAnchor) {
        centerLayerAnchor(contentLayer, comp);
      }
    }

    // Capa Matte (arriba del contenido)
    matteNode = {
      type: maskNode.type === "compound" ? "compound" : "shape",
      name: (groupNode.name ? String(groupNode.name) : "Clip") + " [Matte]",
      visible: true,
      opacity: 100,
      parametric: maskNode.parametric,
      path: maskNode.path,
      paths: maskNode.paths,
      fills: [{ type: "solid", color: [1, 1, 1], opacity: 100 }],
      strokes: []
    };
    matteLayer = comp.layers.addShape();
    matteLayer.name = matteNode.name;
    matteLayer.enabled = false;
    matteRoot = matteLayer.property("ADBE Root Vectors Group");
    addVectorNode(matteRoot, matteNode, comp, offsetX, offsetY);
    if (centerAnchor) {
      centerLayerAnchor(matteLayer, comp);
    }

    contentLayer.setTrackMatte(matteLayer, TrackMatteType.ALPHA);
    matteLayer.parent = contentLayer;
    tagLayerOtId(contentLayer, groupNode.otId);
    return 2;
  }

  function findGradCompInImport(impItem) {
    var i, item;
    if (!impItem) return null;
    if (impItem instanceof CompItem) return impItem;
    if (impItem instanceof FolderItem) {
      for (i = 1; i <= impItem.numItems; i += 1) {
        item = impItem.item(i);
        if (item instanceof CompItem) {
          return item;
        }
      }
    }
    return null;
  }

  function handlePushGuides(payload) {
    var ab = payload.artboard || { name: "Artboard", width: 1080, height: 1080 };
    var comp = (app.project.activeItem && (app.project.activeItem instanceof CompItem))
      ? app.project.activeItem
      : createCompFromArtboard(ab);
    var guides = payload.guides || [];
    var offsetX = (comp.width - Number(ab.width)) / 2;
    var offsetY = (comp.height - Number(ab.height)) / 2;
    var added = 0;
    var i, g;

    for (i = 0; i < guides.length; i += 1) {
      g = guides[i];
      if (!g) continue;
      if (g.orientation === "horizontal") {
        comp.addGuide(0, Number(g.position) + offsetY);
        added += 1;
      } else if (g.orientation === "vertical") {
        comp.addGuide(1, Number(g.position) + offsetX);
        added += 1;
      }
    }

    return {
      ok: true,
      compName: String(comp.name),
      guidesAdded: added,
      summary: added + (added === 1 ? " gu\u00eda agregada en " : " gu\u00edas agregadas en ") + comp.name
    };
  }

  function handlePushSwatches(payload) {
    var ab = payload.artboard || { name: "Overtrucho Palette", width: 1080, height: 1080 };
    var comp = (app.project.activeItem && (app.project.activeItem instanceof CompItem))
      ? app.project.activeItem
      : createCompFromArtboard(ab);
    var swatches = payload.swatches || [];
    var i, existing, layer, rootV, grp, vg, rect, fl, effParade, eff, c;

    for (i = comp.numLayers; i >= 1; i -= 1) {
      existing = comp.layer(i);
      if (String(existing.name) === "Overtrucho Swatches") {
        existing.remove();
      }
    }

    layer = comp.layers.addShape();
    layer.name = "Overtrucho Swatches";
    layer.guideLayer = true;
    rootV = layer.property("ADBE Root Vectors Group");

    for (i = 0; i < swatches.length; i += 1) {
      c = swatches[i].color || [0, 0, 0];
      grp = rootV.addProperty("ADBE Vector Group");
      grp.name = swatches[i].name ? String(swatches[i].name) : ("Swatch " + (i + 1));
      vg = grp.property("ADBE Vectors Group");
      rect = vg.addProperty("ADBE Vector Shape - Rect");
      rect.property("ADBE Vector Rect Size").setValue([44, 44]);
      rect.property("ADBE Vector Rect Position").setValue([
        -comp.width / 2 + 40 + i * 52,
        -comp.height / 2 + 40
      ]);
      fl = vg.addProperty("ADBE Vector Graphic - Fill");
      fl.property("ADBE Vector Fill Color").setValue([c[0], c[1], c[2], 1]);
      fl.property("ADBE Vector Fill Opacity").setValue(100);
    }

    // Agregar todos los Color Controls primero (regla de invalidaci\u00f3n de PropertyGroup)
    effParade = layer.property("ADBE Effect Parade");
    for (i = 0; i < swatches.length; i += 1) {
      effParade.addProperty("ADBE Color Control");
    }
    effParade = layer.property("ADBE Effect Parade");
    for (i = 0; i < swatches.length; i += 1) {
      eff = effParade.property(i + 1);
      eff.name = swatches[i].name ? String(swatches[i].name) : ("Swatch " + (i + 1));
      c = swatches[i].color || [0, 0, 0];
      eff.property("ADBE Color Control-0001").setValue([c[0], c[1], c[2], 1]);
    }

    return {
      ok: true,
      compName: String(comp.name),
      swatchesAdded: swatches.length,
      summary: swatches.length + " muestras creadas en " + comp.name
    };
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

    if (!app.project) {
      app.newProject();
    }

    var impItem = null;
    var poolLayer = null;

    app.beginUndoGroup("Overtrucho");
    try {
      var ab = payload.artboard || { name: "Artboard", width: 1080, height: 1080 };

      if (payload.action === "create_comp") {
        var newComp = createCompFromArtboard(ab);
        return OvertruchoJSON.stringify({
          ok: true,
          compName: String(newComp.name),
          summary: "Comp creada: " + newComp.name + " (" + newComp.width + "x" + newComp.height + ")"
        });
      }

      if (payload.action === "push_guides") {
        return OvertruchoJSON.stringify(handlePushGuides(payload));
      }

      if (payload.action === "push_swatches") {
        return OvertruchoJSON.stringify(handlePushSwatches(payload));
      }

      if (payload.action === "push_artwork") {
        var comp = (app.project.activeItem && (app.project.activeItem instanceof CompItem))
          ? app.project.activeItem
          : createCompFromArtboard(ab);

        var options = payload.options || {};
        var splitShapes = options.splitShapes !== false;
        var centerAnchor = options.centerAnchor !== false;
        var updateMode = !!options.updateMode;
        var nodes = payload.nodes || [];

        // Capturar selecci\u00f3n ANTES de importar poolLayer (.aepx altera comp.selectedLayers)
        var origSelectedLayers = [];
        var i;
        try {
          var rawSel = comp.selectedLayers;
          if (rawSel && rawSel.length > 0) {
            for (i = 0; i < rawSel.length; i += 1) {
              origSelectedLayers.push(rawSel[i]);
            }
            origSelectedLayers.sort(function (a, b) { return a.index - b.index; });
          }
        } catch (eOrigSel) {}

        if (payload._gradientAepxPath) {
          var gradFile = new File(String(payload._gradientAepxPath));
          if (gradFile.exists) {
            impItem = app.project.importFile(new ImportOptions(gradFile));
            var gradComp = findGradCompInImport(impItem);
            if (gradComp && gradComp.numLayers >= 1) {
              gradComp.layer(1).copyToComp(comp);
              poolLayer = comp.layer(1);
              var poolTr = poolLayer.property("ADBE Transform Group");
              poolTr.property("ADBE Anchor Point").setValue([0, 0]);
              poolTr.property("ADBE Position").setValue([comp.width / 2, comp.height / 2]);
              poolTr.property("ADBE Scale").setValue([100, 100]);
              poolTr.property("ADBE Rotate Z").setValue(0);
              poolLayer.startTime = 0;
              poolLayer.inPoint = 0;
              poolLayer.outPoint = comp.duration;
            }
          }
        }

        var offsetX = (comp.width - Number(ab.width)) / 2;
        var offsetY = (comp.height - Number(ab.height)) / 2;

        var layersCreated = 0;
        var counters = { updated: 0 };
        var usedLayers = [];
        var rootVectors, combinedLayer, summaryParts, allSimple, targetCombined, combinedName;

        if (splitShapes) {
          // Iterar al rev\u00e9s para que nodes[0] (arriba en Ai) quede arriba en AE
          for (i = nodes.length - 1; i >= 0; i -= 1) {
            if (updateMode) {
              if (nodes[i].type === "group" && !nodes[i].clipped && treeNeedsSeparateLayers(nodes[i])) {
                layersCreated += emitTreeWithGradients(
                  comp, nodes[i], offsetX, offsetY, centerAnchor, poolLayer,
                  100, true, "normal", true, usedLayers, counters, origSelectedLayers, i
                );
                continue;
              }
              if (tryUpdateNodeLayer(comp, nodes[i], nodes.length, offsetX, offsetY, usedLayers, counters, origSelectedLayers, i, poolLayer)) {
                continue;
              }
            }
            if (nodes[i].type === "group" && nodes[i].clipped && nodes[i].children && nodes[i].children.length >= 2) {
              layersCreated += createClippedGroupLayers(comp, nodes[i], offsetX, offsetY, centerAnchor, poolLayer);
            } else if (treeNeedsSeparateLayers(nodes[i])) {
              layersCreated += emitTreeWithGradients(comp, nodes[i], offsetX, offsetY, centerAnchor, poolLayer, 100, true, "normal", false, usedLayers, counters, origSelectedLayers, i);
            } else {
              createSingleNodeLayer(comp, nodes[i], offsetX, offsetY, centerAnchor, poolLayer);
              layersCreated += 1;
            }
          }
        } else {
          combinedName = ab.name ? String(ab.name) : "Overtrucho Artwork";
          allSimple = true;
          for (i = 0; i < nodes.length; i += 1) {
            if ((nodes[i].type === "group" && nodes[i].clipped) || treeNeedsSeparateLayers(nodes[i])) {
              allSimple = false;
              break;
            }
          }

          targetCombined = null;
          if (updateMode && allSimple && nodes.length > 0) {
            if (origSelectedLayers.length === 1 && origSelectedLayers[0] !== poolLayer && (origSelectedLayers[0] instanceof ShapeLayer)) {
              targetCombined = origSelectedLayers[0];
            }
            if (!targetCombined && nodes[0].otId) {
              targetCombined = findLayerByOtId(comp, nodes[0].otId);
              if (targetCombined && (targetCombined === poolLayer || !(targetCombined instanceof ShapeLayer))) {
                targetCombined = null;
              }
            }
            if (!targetCombined) {
              for (i = 1; i <= comp.numLayers; i += 1) {
                if (comp.layer(i) !== poolLayer && (comp.layer(i) instanceof ShapeLayer) && String(comp.layer(i).name) === combinedName) {
                  targetCombined = comp.layer(i);
                  break;
                }
              }
            }
          }

          if (targetCombined) {
            rebuildShapeLayerVectorsPreservingCenter(targetCombined, nodes, comp, offsetX, offsetY, comp.time);
            if (nodes[0] && nodes[0].otId) {
              tagLayerOtId(targetCombined, nodes[0].otId);
            }
            counters.updated += 1;
          } else {
            combinedLayer = null;
            for (i = nodes.length - 1; i >= 0; i -= 1) {
              if (updateMode && tryUpdateNodeLayer(comp, nodes[i], nodes.length, offsetX, offsetY, usedLayers, counters, origSelectedLayers, i, poolLayer)) {
                continue;
              }
              if (nodes[i].type === "group" && nodes[i].clipped && nodes[i].children && nodes[i].children.length >= 2) {
                layersCreated += createClippedGroupLayers(comp, nodes[i], offsetX, offsetY, centerAnchor, poolLayer);
              } else if (treeNeedsSeparateLayers(nodes[i])) {
                layersCreated += emitTreeWithGradients(comp, nodes[i], offsetX, offsetY, centerAnchor, poolLayer, 100, true, "normal", updateMode, usedLayers, counters, origSelectedLayers, i);
              } else {
                if (!combinedLayer) {
                  combinedLayer = comp.layers.addShape();
                  combinedLayer.name = combinedName;
                  rootVectors = combinedLayer.property("ADBE Root Vectors Group");
                  layersCreated += 1;
                }
                addVectorNode(rootVectors, nodes[i], comp, offsetX, offsetY);
              }
            }
            if (combinedLayer) {
              if (centerAnchor) {
                centerLayerAnchor(combinedLayer, comp);
              }
              if (nodes[0] && nodes[0].otId) {
                tagLayerOtId(combinedLayer, nodes[0].otId);
              }
            }
          }
        }

        var layersUpdated = counters.updated;

        summaryParts = [];
        if (layersUpdated > 0) {
          summaryParts.push(layersUpdated + (layersUpdated === 1 ? " capa actualizada" : " capas actualizadas"));
        }
        if (layersCreated > 0 || layersUpdated === 0) {
          summaryParts.push(layersCreated + (layersCreated === 1 ? " capa creada" : " capas creadas"));
        }

        return OvertruchoJSON.stringify({
          ok: true,
          compName: String(comp.name),
          layersCreated: layersCreated,
          layersUpdated: layersUpdated,
          summary: summaryParts.join(", ") + " en " + comp.name
        });
      }

      return OvertruchoJSON.stringify({
        ok: false,
        error: "Acci\u00f3n no soportada: " + String(payload.action)
      });
    } catch (eRun) {
      return OvertruchoJSON.stringify({
        ok: false,
        error: "Error en AE: " + String(eRun) + " (l\u00ednea " + (eRun.line || "?") + ")"
      });
    } finally {
      if (poolLayer) {
        try { poolLayer.remove(); } catch (ePool) {}
      }
      if (impItem) {
        try { impItem.remove(); } catch (eImp) {}
      }
      app.endUndoGroup();
    }
  }

  function matIdentity() {
    return [1, 0, 0, 1, 0, 0];
  }

  function matMul(A, B) {
    return [
      A[0] * B[0] + A[2] * B[1],
      A[1] * B[0] + A[3] * B[1],
      A[0] * B[2] + A[2] * B[3],
      A[1] * B[2] + A[3] * B[3],
      A[0] * B[4] + A[2] * B[5] + A[4],
      A[1] * B[4] + A[3] * B[5] + A[5]
    ];
  }

  function matFromTransform(ax, ay, px, py, sxPct, syPct, rotDeg) {
    var rad = (Number(rotDeg) || 0) * Math.PI / 180;
    var cos = Math.cos(rad);
    var sin = Math.sin(rad);
    var sx = (typeof sxPct === "number" ? sxPct : 100) / 100;
    var sy = (typeof syPct === "number" ? syPct : 100) / 100;
    var a = cos * sx;
    var b = sin * sx;
    var c = -sin * sy;
    var d = cos * sy;
    var tx = px - (a * ax + c * ay);
    var ty = py - (b * ax + d * ay);
    return [a, b, c, d, tx, ty];
  }

  function applyMatPt(M, pt) {
    return [
      M[0] * pt[0] + M[2] * pt[1] + M[4],
      M[1] * pt[0] + M[3] * pt[1] + M[5]
    ];
  }

  function applyMatVec(M, v) {
    return [
      M[0] * v[0] + M[2] * v[1],
      M[1] * v[0] + M[3] * v[1]
    ];
  }

  function getLayerPositionValue(tr, t) {
    var posProp = tr.property("ADBE Position");
    if (posProp && posProp.dimensionsSeparated) {
      return [
        tr.property("ADBE Position_0").valueAtTime(t, false),
        tr.property("ADBE Position_1").valueAtTime(t, false)
      ];
    }
    return posProp ? posProp.valueAtTime(t, false) : [0, 0];
  }

  function getLayerTransformMatrix(layer, t) {
    var tr = layer.property("ADBE Transform Group");
    var anch = tr.property("ADBE Anchor Point").valueAtTime(t, false);
    var pos = getLayerPositionValue(tr, t);
    var sc = tr.property("ADBE Scale").valueAtTime(t, false);
    var rot = 0;
    try { rot = tr.property("ADBE Rotate Z").valueAtTime(t, false); } catch (eR) {}
    var localM = matFromTransform(anch[0], anch[1], pos[0], pos[1], sc[0], sc[1], rot);
    if (layer.parent) {
      return matMul(getLayerTransformMatrix(layer.parent, t), localM);
    }
    return localM;
  }

  function getVectorGroupMatrix(trGrp, t) {
    if (!trGrp) return matIdentity();
    var anch = [0, 0];
    var pos = [0, 0];
    var sc = [100, 100];
    var rot = 0;
    try { anch = trGrp.property("ADBE Vector Anchor").valueAtTime(t, false); } catch (e1) {}
    try { pos = trGrp.property("ADBE Vector Position").valueAtTime(t, false); } catch (e2) {}
    try { sc = trGrp.property("ADBE Vector Scale").valueAtTime(t, false); } catch (e3) {}
    try { rot = trGrp.property("ADBE Vector Rotation").valueAtTime(t, false); } catch (e4) {}
    return matFromTransform(anch[0], anch[1], pos[0], pos[1], sc[0], sc[1], rot);
  }

  function transformPathData(verts, inT, outT, closed, M) {
    var tv = [];
    var ti = [];
    var to = [];
    var i;
    for (i = 0; i < verts.length; i += 1) {
      tv.push(applyMatPt(M, verts[i]));
      ti.push(applyMatVec(M, inT[i] || [0, 0]));
      to.push(applyMatVec(M, outT[i] || [0, 0]));
    }
    return {
      vertices: tv,
      inTangents: ti,
      outTangents: to,
      closed: !!closed
    };
  }

  function rectPropToPath(rectProp, M, t) {
    var sz = rectProp.property("ADBE Vector Rect Size").valueAtTime(t, false);
    var pos = rectProp.property("ADBE Vector Rect Position").valueAtTime(t, false);
    var r = 0;
    try { r = Number(rectProp.property("ADBE Vector Rect Roundness").valueAtTime(t, false)) || 0; } catch (eR) {}
    var hw = sz[0] / 2;
    var hh = sz[1] / 2;
    var cx = pos[0];
    var cy = pos[1];
    r = Math.min(Math.max(0, r), Math.min(hw, hh));

    if (r <= 0.01) {
      return transformPathData(
        [[cx - hw, cy - hh], [cx + hw, cy - hh], [cx + hw, cy + hh], [cx - hw, cy + hh]],
        [[0, 0], [0, 0], [0, 0], [0, 0]],
        [[0, 0], [0, 0], [0, 0], [0, 0]],
        true,
        M
      );
    }

    var k = 0.5522847498 * r;
    var x0 = cx - hw, x1 = cx + hw, y0 = cy - hh, y1 = cy + hh;
    return transformPathData(
      [
        [x0 + r, y0], [x1 - r, y0],
        [x1, y0 + r], [x1, y1 - r],
        [x1 - r, y1], [x0 + r, y1],
        [x0, y1 - r], [x0, y0 + r]
      ],
      [
        [-k, 0], [0, 0],
        [0, -k], [0, 0],
        [k, 0], [0, 0],
        [0, k], [0, 0]
      ],
      [
        [0, 0], [k, 0],
        [0, 0], [0, k],
        [0, 0], [-k, 0],
        [0, 0], [0, -k]
      ],
      true,
      M
    );
  }

  function ellipsePropToPath(ellProp, M, t) {
    var sz = ellProp.property("ADBE Vector Ellipse Size").valueAtTime(t, false);
    var pos = ellProp.property("ADBE Vector Ellipse Position").valueAtTime(t, false);
    var rx = sz[0] / 2;
    var ry = sz[1] / 2;
    var cx = pos[0];
    var cy = pos[1];
    var kx = rx * 0.5522847498;
    var ky = ry * 0.5522847498;
    return transformPathData(
      [[cx, cy - ry], [cx + rx, cy], [cx, cy + ry], [cx - rx, cy]],
      [[-kx, 0], [0, -ky], [kx, 0], [0, ky]],
      [[kx, 0], [0, ky], [-kx, 0], [0, -ky]],
      true,
      M
    );
  }

  function starPropToPath(starProp, M, t) {
    var sType = 1;
    var ptsCount = 5;
    var pos = [0, 0];
    var rotDeg = 0;
    var outerR = 100;
    var innerR = 50;
    try { sType = starProp.property("ADBE Vector Star Type").valueAtTime(t, false); } catch (e1) {}
    try { ptsCount = Math.max(3, Math.round(starProp.property("ADBE Vector Star Points").valueAtTime(t, false))); } catch (e2) {}
    try { pos = starProp.property("ADBE Vector Star Position").valueAtTime(t, false); } catch (e3) {}
    try { rotDeg = starProp.property("ADBE Vector Star Rotation").valueAtTime(t, false); } catch (e4) {}
    try { outerR = starProp.property("ADBE Vector Star Outer Radius").valueAtTime(t, false); } catch (e5) {}
    try { innerR = starProp.property("ADBE Vector Star Inner Radius").valueAtTime(t, false); } catch (e6) {}

    var verts = [];
    var zeros = [];
    var baseAngle = (rotDeg - 90) * Math.PI / 180;
    var total = (sType === 1) ? ptsCount * 2 : ptsCount;
    var i, angle, r;
    for (i = 0; i < total; i += 1) {
      angle = baseAngle + (i * 2 * Math.PI) / total;
      r = (sType === 1 && (i % 2 === 1)) ? innerR : outerR;
      verts.push([pos[0] + r * Math.cos(angle), pos[1] + r * Math.sin(angle)]);
      zeros.push([0, 0]);
    }
    return transformPathData(verts, zeros, zeros, true, M);
  }

  function bezierPropToPath(shapeProp, M, t) {
    var s = shapeProp.property("ADBE Vector Shape").valueAtTime(t, false);
    return transformPathData(s.vertices || [], s.inTangents || [], s.outTangents || [], s.closed, M);
  }

  function reverseBlendingMode(bm) {
    try {
      if (bm === BlendingMode.MULTIPLY) return "multiply";
      if (bm === BlendingMode.SCREEN) return "screen";
      if (bm === BlendingMode.OVERLAY) return "overlay";
      if (bm === BlendingMode.DARKEN) return "darken";
      if (bm === BlendingMode.LIGHTEN) return "lighten";
      if (bm === BlendingMode.COLOR_DODGE) return "color_dodge";
      if (bm === BlendingMode.COLOR_BURN) return "color_burn";
      if (bm === BlendingMode.HARD_LIGHT) return "hard_light";
      if (bm === BlendingMode.SOFT_LIGHT) return "soft_light";
      if (bm === BlendingMode.DIFFERENCE) return "difference";
      if (bm === BlendingMode.EXCLUSION) return "exclusion";
      if (bm === BlendingMode.HUE) return "hue";
      if (bm === BlendingMode.SATURATION) return "saturation";
      if (bm === BlendingMode.COLOR) return "color";
      if (bm === BlendingMode.LUMINOSITY) return "luminosity";
    } catch (e) {}
    return "normal";
  }

  function mapAeCapBack(val) {
    if (val === 2) return "round";
    if (val === 3) return "projecting";
    return "butt";
  }

  function mapAeJoinBack(val) {
    if (val === 2) return "round";
    if (val === 3) return "bevel";
    return "miter";
  }

  function mapAeJustBack(j) {
    try {
      if (j === ParagraphJustification.CENTER_JUSTIFY) return "center";
      if (j === ParagraphJustification.RIGHT_JUSTIFY) return "right";
      if (j === ParagraphJustification.FULL_JUSTIFY_LASTLINE_FULL) return "full";
    } catch (e) {}
    return "left";
  }

  function extractStrokeFromProp(stProp, M, t) {
    var c = [0, 0, 0];
    var op = 100;
    var w = 1;
    var cap = "butt";
    var join = "miter";
    var miterLimit = 4;
    var dashes = [];
    var scaleAvg = (Math.sqrt(M[0] * M[0] + M[1] * M[1]) + Math.sqrt(M[2] * M[2] + M[3] * M[3])) / 2;

    try { c = stProp.property("ADBE Vector Stroke Color").valueAtTime(t, false); } catch (e1) {}
    try { op = stProp.property("ADBE Vector Stroke Opacity").valueAtTime(t, false); } catch (e2) {}
    try { w = stProp.property("ADBE Vector Stroke Width").valueAtTime(t, false) * scaleAvg; } catch (e3) {}
    try { cap = mapAeCapBack(stProp.property("ADBE Vector Stroke Line Cap").value); } catch (e4) {}
    try { join = mapAeJoinBack(stProp.property("ADBE Vector Stroke Line Join").value); } catch (e5) {}
    try { miterLimit = stProp.property("ADBE Vector Stroke Miter Limit").valueAtTime(t, false); } catch (e6) {}
    try {
      var dGrp = stProp.property("ADBE Vector Stroke Dashes");
      if (dGrp && dGrp.numProperties > 0) {
        for (var di = 1; di <= dGrp.numProperties; di += 1) {
          var dp = dGrp.property(di);
          if (dp.canSetExpression || dp.propertyValueType === PropertyValueType.OneD) {
            var dv = Number(dp.valueAtTime(t, false));
            if (dv > 0) dashes.push(dv * scaleAvg);
          }
        }
      }
    } catch (e7) {}

    return {
      type: "solid",
      color: [c[0], c[1], c[2]],
      opacity: clampOpacity(op),
      width: w,
      cap: cap,
      join: join,
      miterLimit: miterLimit,
      dashes: dashes,
      align: "center"
    };
  }

  function extractVectorContainer(vg, containerName, M, effOpacity, t, state, isVisible, blendMode) {
    var paths = [];
    var fills = [];
    var strokes = [];
    var subGroups = [];
    var i, p, mn, childGrp, childVg, childTr, childMat, childOp, childNode;

    for (i = 1; i <= vg.numProperties; i += 1) {
      p = vg.property(i);
      if (p.enabled === false) continue;
      mn = p.matchName;

      if (mn === "ADBE Vector Shape - Group") {
        paths.push(bezierPropToPath(p, M, t));
      } else if (mn === "ADBE Vector Shape - Rect") {
        paths.push(rectPropToPath(p, M, t));
      } else if (mn === "ADBE Vector Shape - Ellipse") {
        paths.push(ellipsePropToPath(p, M, t));
      } else if (mn === "ADBE Vector Shape - Star") {
        paths.push(starPropToPath(p, M, t));
      } else if (mn === "ADBE Vector Graphic - Fill") {
        var fc = [0, 0, 0];
        var fop = 100;
        try { fc = p.property("ADBE Vector Fill Color").valueAtTime(t, false); } catch (eF1) {}
        try { fop = p.property("ADBE Vector Fill Opacity").valueAtTime(t, false); } catch (eF2) {}
        fills.push({ type: "solid", color: [fc[0], fc[1], fc[2]], opacity: clampOpacity(fop) });
      } else if (mn === "ADBE Vector Graphic - G-Fill") {
        var gop = 100;
        try { gop = p.property("ADBE Vector Fill Opacity").valueAtTime(t, false); } catch (eGF) {}
        fills.push({ type: "solid", color: [0.5, 0.5, 0.5], opacity: clampOpacity(gop) });
      } else if (mn === "ADBE Vector Graphic - Stroke") {
        strokes.push(extractStrokeFromProp(p, M, t));
      } else if (mn === "ADBE Vector Group") {
        childVg = p.property("ADBE Vectors Group");
        childTr = p.property("ADBE Vector Transform Group");
        childMat = matMul(M, getVectorGroupMatrix(childTr, t));
        childOp = 100;
        try { childOp = childTr.property("ADBE Vector Group Opacity").valueAtTime(t, false); } catch (eCO) {}
        childNode = extractVectorContainer(
          childVg,
          String(p.name || "Grupo"),
          childMat,
          (effOpacity * clampOpacity(childOp)) / 100,
          t,
          state,
          p.enabled !== false,
          blendMode
        );
        if (childNode !== null) {
          subGroups.push(childNode);
        }
      }
    }

    state.counter += 1;
    var nodeId = "ae_" + state.counter;

    if (subGroups.length > 0 && paths.length === 0) {
      if (subGroups.length === 1) {
        return subGroups[0];
      }
      return {
        type: "group",
        id: nodeId,
        name: containerName,
        visible: isVisible,
        opacity: effOpacity,
        blendMode: blendMode,
        clipped: false,
        children: subGroups
      };
    }

    if (paths.length === 0) {
      return null;
    }

    var geomNode;
    if (paths.length === 1) {
      geomNode = {
        type: "shape",
        id: nodeId,
        name: containerName,
        visible: isVisible,
        opacity: effOpacity,
        blendMode: blendMode,
        path: paths[0],
        fills: fills,
        strokes: strokes
      };
    } else {
      geomNode = {
        type: "compound",
        id: nodeId,
        name: containerName,
        visible: isVisible,
        opacity: effOpacity,
        blendMode: blendMode,
        paths: paths,
        fills: fills,
        strokes: strokes
      };
    }

    if (subGroups.length > 0) {
      subGroups.unshift(geomNode);
      return {
        type: "group",
        id: nodeId + "_grp",
        name: containerName,
        visible: isVisible,
        opacity: 100,
        blendMode: blendMode,
        clipped: false,
        children: subGroups
      };
    }

    return geomNode;
  }

  function readLayerOtId(layer) {
    var c, m;
    if (!layer) return null;
    try {
      c = String(layer.comment || "");
      m = c.match(/\[otId:([^\]]+)\]/);
      if (m && m[1]) {
        return String(m[1]);
      }
    } catch (eOt) {}
    return null;
  }

  function extractShapeLayerToIR(layer, t, state) {
    var layerMat = getLayerTransformMatrix(layer, t);
    var layerOp = 100;
    try { layerOp = layer.property("ADBE Transform Group").property("ADBE Opacity").valueAtTime(t, false); } catch (eOp) {}
    var blend = reverseBlendingMode(layer.blendingMode);
    var rootV = layer.property("ADBE Root Vectors Group");
    var node = extractVectorContainer(rootV, String(layer.name || "Forma"), layerMat, clampOpacity(layerOp), t, state, layer.enabled !== false, blend);
    var otId = readLayerOtId(layer);
    if (node && otId) {
      node.otId = otId;
    }
    return node;
  }

  function extractTextLayerToIR(layer, t, state) {
    state.counter += 1;
    var nodeId = "ae_" + state.counter;
    var M = getLayerTransformMatrix(layer, t);
    var rotDeg = Math.atan2(M[1], M[0]) * (180 / Math.PI);
    var sx = Math.sqrt(M[0] * M[0] + M[1] * M[1]) * 100;
    var sy = Math.sqrt(M[2] * M[2] + M[3] * M[3]) * 100;
    var avgScale = (sx + sy) / 200;

    var layerOp = 100;
    try { layerOp = layer.property("ADBE Transform Group").property("ADBE Opacity").valueAtTime(t, false); } catch (eOp) {}
    var textDocProp = layer.property("ADBE Text Properties").property("ADBE Text Document");
    var td = textDocProp.valueAtTime(t, false);

    var contents = String(td.text || "");
    var isBox = false;
    try { isBox = !!td.boxText; } catch (eBox) {}

    var anchor = applyMatPt(M, [0, 0]);
    var box = null;
    if (isBox) {
      var bPos = [0, 0];
      var bSize = [300, 150];
      try { bPos = td.boxTextPos || [0, 0]; } catch (eBP) {}
      try { bSize = td.boxTextSize || [300, 150]; } catch (eBS) {}
      var tl = applyMatPt(M, bPos);
      box = {
        left: tl[0],
        top: tl[1],
        width: Number(bSize[0]) * (sx / 100),
        height: Number(bSize[1]) * (sy / 100)
      };
    }

    var fillColor = [1, 1, 1];
    var applyFill = true;
    var strokeColor = [0, 0, 0];
    var applyStroke = false;
    var strokeWidth = 1;
    try { applyFill = !!td.applyFill; } catch (e1) {}
    try { if (td.fillColor) fillColor = [td.fillColor[0], td.fillColor[1], td.fillColor[2]]; } catch (e2) {}
    try { applyStroke = !!td.applyStroke; } catch (e3) {}
    try { if (td.strokeColor) strokeColor = [td.strokeColor[0], td.strokeColor[1], td.strokeColor[2]]; } catch (e4) {}
    try { strokeWidth = Number(td.strokeWidth) * avgScale; } catch (e5) {}

    var baseStyle = {
      font: String(td.font || "ArialMT"),
      fontSize: (Number(td.fontSize) || 24) * avgScale,
      applyFill: applyFill,
      fillColor: fillColor,
      applyStroke: applyStroke,
      strokeColor: strokeColor,
      strokeWidth: strokeWidth,
      tracking: Number(td.tracking) || 0,
      autoLeading: typeof td.autoLeading === "boolean" ? td.autoLeading : true,
      leading: (Number(td.leading) || 0) * avgScale,
      baselineShift: (Number(td.baselineShift) || 0) * avgScale,
      justification: mapAeJustBack(td.justification)
    };

    var visualBounds = null;
    try {
      var sr = layer.sourceRectAtTime(t, false);
      if (sr && (sr.width > 0 || sr.height > 0)) {
        var c0 = applyMatPt(M, [sr.left, sr.top]);
        var c1 = applyMatPt(M, [sr.left + sr.width, sr.top]);
        var c2 = applyMatPt(M, [sr.left + sr.width, sr.top + sr.height]);
        var c3 = applyMatPt(M, [sr.left, sr.top + sr.height]);
        var minVX = Math.min(c0[0], c1[0], c2[0], c3[0]);
        var minVY = Math.min(c0[1], c1[1], c2[1], c3[1]);
        var maxVX = Math.max(c0[0], c1[0], c2[0], c3[0]);
        var maxVY = Math.max(c0[1], c1[1], c2[1], c3[1]);
        visualBounds = {
          left: minVX,
          top: minVY,
          width: Math.max(1, maxVX - minVX),
          height: Math.max(1, maxVY - minVY)
        };
      }
    } catch (eVB) {}

    var otId = readLayerOtId(layer);
    var textNodeOut = {
      type: "text",
      id: nodeId,
      name: String(layer.name || "Texto"),
      visible: layer.enabled !== false,
      opacity: clampOpacity(layerOp),
      blendMode: reverseBlendingMode(layer.blendingMode),
      textKind: isBox ? "area" : "point",
      contents: contents,
      anchor: anchor,
      box: box,
      visualBounds: visualBounds,
      textPath: null,
      rotation: rotDeg,
      scale: [100, 100],
      baseStyle: baseStyle,
      runs: []
    };
    if (otId) {
      textNodeOut.otId = otId;
    }
    return textNodeOut;
  }

  function extractSelection(optionsJson) {
    try {
      var options = {};
      if (optionsJson && String(optionsJson).length > 0) {
        try { options = OvertruchoJSON.parse(String(optionsJson)) || {}; } catch (eOpt) { options = {}; }
      }
      if (!app.project || !app.project.activeItem || !(app.project.activeItem instanceof CompItem)) {
        return OvertruchoJSON.stringify({
          ok: false,
          error: "Abr\u00ed o seleccion\u00e1 una composici\u00f3n en After Effects primero."
        });
      }
      var comp = app.project.activeItem;
      var sel = comp.selectedLayers;
      if (!sel || sel.length === 0) {
        return OvertruchoJSON.stringify({
          ok: false,
          error: "Seleccion\u00e1 al menos una capa de forma o texto en After Effects."
        });
      }

      var sorted = [];
      var i, layer, node;
      for (i = 0; i < sel.length; i += 1) {
        sorted.push(sel[i]);
      }
      sorted.sort(function (a, b) { return a.index - b.index; });

      var t = comp.time;
      var state = { counter: 0 };
      var nodes = [];
      var skipped = 0;

      for (i = 0; i < sorted.length; i += 1) {
        layer = sorted[i];
        node = null;
        if (layer instanceof ShapeLayer) {
          node = extractShapeLayerToIR(layer, t, state);
        } else if (layer instanceof TextLayer) {
          node = extractTextLayerToIR(layer, t, state);
        } else {
          skipped += 1;
        }
        if (node !== null) {
          nodes.push(node);
        }
      }

      if (nodes.length === 0) {
        return OvertruchoJSON.stringify({
          ok: false,
          error: "No se encontraron capas de forma o texto v\u00e1lidas en la selecci\u00f3n."
        });
      }

      var warnings = [];
      if (skipped > 0) {
        warnings.push("Omitidas " + skipped + " capa(s) no vectoriales/texto.");
      }

      return OvertruchoJSON.stringify({
        ok: true,
        payload: {
          version: 1,
          sourceApp: "AEFT",
          action: "push_artwork",
          artboard: {
            name: String(comp.name),
            width: Number(comp.width),
            height: Number(comp.height)
          },
          options: {
            updateMode: !!options.updateMode
          },
          nodes: nodes,
          warnings: warnings
        },
        warnings: warnings
      });
    } catch (e) {
      return OvertruchoJSON.stringify({
        ok: false,
        error: "Error extrayendo capas de AE: " + String(e) + " (l\u00ednea " + (e.line || "?") + ")"
      });
    }
  }

  function extractCompForArtboard() {
    try {
      if (!app.project || !app.project.activeItem || !(app.project.activeItem instanceof CompItem)) {
        return OvertruchoJSON.stringify({
          ok: false,
          error: "Abr\u00ed o seleccion\u00e1 una composici\u00f3n en After Effects primero."
        });
      }
      var comp = app.project.activeItem;
      return OvertruchoJSON.stringify({
        ok: true,
        payload: {
          version: 1,
          sourceApp: "AEFT",
          action: "create_artboard",
          artboard: {
            name: String(comp.name),
            width: Number(comp.width),
            height: Number(comp.height)
          }
        }
      });
    } catch (e) {
      return OvertruchoJSON.stringify({
        ok: false,
        error: "Error leyendo composici\u00f3n: " + String(e)
      });
    }
  }

  return {
    getProjectInfo: getProjectInfo,
    receiveTransfer: receiveTransfer,
    extractSelection: extractSelection,
    extractCompForArtboard: extractCompForArtboard
  };
})();
