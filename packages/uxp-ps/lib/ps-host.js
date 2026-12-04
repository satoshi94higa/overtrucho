"use strict";

var photoshop = require("photoshop");
var app = photoshop.app;
var action = photoshop.action;
var core = photoshop.core;
var constants = photoshop.constants;
var uxp = require("uxp");
var localFS = uxp.storage.localFileSystem;
var psIr = require("./ps-ir.js");

function sanitizeFileName(name) {
  return String(name || "ps_asset").replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 36);
}

async function batchGet(target) {
  var res = await action.batchPlay(
    [{ _obj: "get", _target: target }],
    { synchronousExecution: false }
  );
  return res && res[0] ? res[0] : null;
}

async function getLayerDescriptor(layerId) {
  return batchGet([{ _ref: "layer", _id: layerId }]);
}

async function getVectorMaskDescriptor(layerId) {
  try {
    return await batchGet([
      { _ref: "path", _enum: "path", _value: "vectorMask" },
      { _ref: "layer", _id: layerId }
    ]);
  } catch (_) {
    return null;
  }
}

async function resolveArtboardOrCanvas(doc) {
  var width = Number(doc.width) || 1080;
  var height = Number(doc.height) || 1080;
  var resolution = Number(doc.resolution) || 72;
  var name = String(doc.title || "Photoshop").replace(/\.[^.]+$/, "");
  var origin = { x: 0, y: 0 };

  try {
    var active = doc.activeLayers && doc.activeLayers[0];
    var cursor = active;
    while (cursor) {
      var desc = await getLayerDescriptor(cursor.id);
      if (desc && desc.artboardEnabled && desc.artboard && desc.artboard.artboardRect) {
        var r = desc.artboard.artboardRect;
        var left = Number(r.left) || 0;
        var top = Number(r.top) || 0;
        var right = Number(r.right) || width;
        var bottom = Number(r.bottom) || height;
        var abW = Math.max(4, Math.abs(right - left));
        var abH = Math.max(4, Math.abs(bottom - top));
        return {
          docId: String(doc.id || doc._id || "1"),
          name: String(desc.name || name),
          width: abW,
          height: abH,
          docWidth: width,
          docHeight: height,
          resolution: resolution,
          origin: { x: left, y: top }
        };
      }
      cursor = cursor.parent || null;
    }
  } catch (_) {}

  return {
    docId: String(doc.id || doc._id || "1"),
    name: name,
    width: width,
    height: height,
    docWidth: width,
    docHeight: height,
    resolution: resolution,
    origin: origin
  };
}

function getDocumentInfo() {
  try {
    var docs = app.documents;
    if (!docs || docs.length === 0 || !app.activeDocument) {
      return {
        ok: true,
        documentName: "Sin documento"
      };
    }
    var doc = app.activeDocument;
    return {
      ok: true,
      documentName: String(doc.title || doc.name || "Sin documento")
    };
  } catch (err) {
    return {
      ok: false,
      error: err && err.message ? err.message : String(err)
    };
  }
}

async function ensureStagingFolder() {
  var tempRoot = await localFS.getTemporaryFolder();
  try {
    return await tempRoot.getEntry("overtrucho-staging");
  } catch (_) {
    return await tempRoot.createFolder("overtrucho-staging");
  }
}

async function getLayerBoundsPx(layer, layerDesc, docInfo) {
  var b = psIr.getBoundsPx(
    layerDesc && (layerDesc.boundsNoEffects || layerDesc.bounds),
    docInfo
  );
  if (b && b.width > 0 && b.height > 0) {
    return b;
  }
  try {
    if (layer && layer.boundsNoEffects) {
      var lb = layer.boundsNoEffects;
      var w = Math.max(0, Number(lb.right) - Number(lb.left));
      var h = Math.max(0, Number(lb.bottom) - Number(lb.top));
      if (w > 0 && h > 0) {
        return {
          left: Number(lb.left),
          top: Number(lb.top),
          right: Number(lb.right),
          bottom: Number(lb.bottom),
          width: w,
          height: h
        };
      }
    }
  } catch (_) {}
  return null;
}

async function exportLayerToTempPng(layer, layerDesc, doc, docInfo, scaleFactor, counter) {
  var bounds = await getLayerBoundsPx(layer, layerDesc, docInfo);
  if (!bounds || bounds.width < 1 || bounds.height < 1) {
    return null;
  }

  var scale = Number(scaleFactor) || 1;
  var w = Math.max(2, Math.ceil(bounds.width));
  var h = Math.max(2, Math.ceil(bounds.height));
  var folder = await ensureStagingFolder();
  var fileName = "ot_ps_" + sanitizeFileName(layer.name) + "_" + Date.now() + "_" + counter + ".png";
  var fileEntry = await folder.createFile(fileName, { overwrite: true });

  var tmpDoc = null;
  try {
    tmpDoc = await app.documents.add({
      width: w,
      height: h,
      resolution: docInfo.resolution || 72,
      mode: constants.NewDocumentMode ? constants.NewDocumentMode.RGB : "RGBColorMode",
      fill: constants.DocumentFill ? constants.DocumentFill.TRANSPARENT : "transparent"
    });

    app.activeDocument = doc;
    var dup = await layer.duplicate(tmpDoc);
    app.activeDocument = tmpDoc;

    if (dup && typeof dup.translate === "function") {
      try {
        var dupBounds = dup.bounds;
        if (dupBounds) {
          await dup.translate(-Number(dupBounds.left), -Number(dupBounds.top));
        } else {
          await dup.translate(-bounds.left, -bounds.top);
        }
      } catch (_) {
        try {
          await dup.translate(-bounds.left, -bounds.top);
        } catch (__) {}
      }
    }

    if (Math.abs(scale - 1) > 0.01 && typeof tmpDoc.resizeImage === "function") {
      await tmpDoc.resizeImage(Math.max(2, Math.round(w * scale)), Math.max(2, Math.round(h * scale)));
    }

    await tmpDoc.saveAs.png(fileEntry, { compression: 6 }, true);
  } finally {
    if (tmpDoc) {
      try {
        await tmpDoc.closeWithoutSaving();
      } catch (_) {}
    }
    try {
      app.activeDocument = doc;
    } catch (_) {}
  }

  var nativePath = fileEntry.nativePath || fileEntry.name;
  return psIr.buildRasterNode(layerDesc, nativePath, bounds, scale, docInfo, docInfo.origin, counter);
}

function isGroupLayer(layer, layerDesc) {
  if (layerDesc && layerDesc.layerKind === 7) return true;
  return layer && (layer.kind === "group" || (constants.LayerKind && layer.kind === constants.LayerKind.GROUP));
}

function isVectorShapeLayer(layer, layerDesc) {
  if (!layerDesc || layerDesc.hasVectorMask !== true) return false;
  var lk = layerDesc.layerKind;
  if (lk === 4 || lk === 9 || lk === 10 || lk === 11) return true;
  return layer && (layer.kind === "vector" || (constants.LayerKind && layer.kind === constants.LayerKind.VECTOR));
}

function isTextLayer(layer, layerDesc) {
  if (layerDesc && (layerDesc.layerKind === 3 || layerDesc.textKey)) return true;
  return layer && (layer.kind === "text" || (constants.LayerKind && layer.kind === constants.LayerKind.TEXT));
}

async function extractLayerItem(layer, doc, docInfo, options, state) {
  if (!layer) return null;
  var layerDesc = await getLayerDescriptor(layer.id);
  if (!layerDesc) return null;

  var isClippedToBase = !!layerDesc.group;
  state.counter += 1;
  var countId = state.counter;

  // Rasterización forzada
  if (options.rasterize && !isGroupLayer(layer, layerDesc)) {
    var forcedRaster = await exportLayerToTempPng(layer, layerDesc, doc, docInfo, options.rasterScale || 2, countId);
    if (!forcedRaster) {
      state.warnings.push("Capa vacía omitida: " + layer.name);
      return null;
    }
    return { node: forcedRaster, isClippedToBase: isClippedToBase };
  }

  // Grupo de capas (LayerGroup)
  if (isGroupLayer(layer, layerDesc)) {
    var childLayers = Array.isArray(layer.layers) ? layer.layers : [];
    var rawItems = [];
    for (var i = 0; i < childLayers.length; i += 1) {
      var childItem = await extractLayerItem(childLayers[i], doc, docInfo, options, state);
      if (childItem) rawItems.push(childItem);
    }
    var children = psIr.foldClippedSiblingNodes(rawItems);
    if (children.length === 0) {
      return null;
    }
    return {
      isClippedToBase: isClippedToBase,
      node: {
        type: "group",
        id: "ps_grp_" + countId,
        otId: "ps_" + docInfo.docId + "_" + layerDesc.layerID,
        name: String(layerDesc.name || layer.name || ("Grupo " + countId)),
        visible: layerDesc.visible !== false,
        opacity: layerDesc.opacity !== undefined ? Math.round((layerDesc.opacity / 255) * 1000) / 10 : 100,
        blendMode: psIr.mapPsBlendMode(layerDesc.mode),
        clipped: false,
        children: children
      }
    };
  }

  // Capa de texto editable
  if (isTextLayer(layer, layerDesc)) {
    var textNode = psIr.extractTextFromLayerDesc(layerDesc, docInfo, docInfo.origin, countId);
    if (textNode) {
      return { node: textNode, isClippedToBase: isClippedToBase };
    }
  }

  // Capa de forma vectorial
  if (isVectorShapeLayer(layer, layerDesc)) {
    var vecDesc = await getVectorMaskDescriptor(layer.id);
    if (vecDesc) {
      var shapeNode = psIr.buildShapeNodeFromDescriptors(layerDesc, vecDesc, docInfo, docInfo.origin, countId);
      if (shapeNode) {
        return { node: shapeNode, isClippedToBase: isClippedToBase };
      }
    }
  }

  // Cualquier otra capa (Pixel, Smart Object, Ajuste) -> PNG transparente
  var rScale = options.rasterize ? (Number(options.rasterScale) || 2) : 1;
  var rasterNode = await exportLayerToTempPng(layer, layerDesc, doc, docInfo, rScale, countId);
  if (!rasterNode) {
    state.warnings.push("Capa vacía omitida: " + layer.name);
    return null;
  }
  return { node: rasterNode, isClippedToBase: isClippedToBase };
}

async function getSortedActiveLayers(doc) {
  var sel = Array.isArray(doc.activeLayers) ? doc.activeLayers.slice() : [];
  if (sel.length <= 1) return sel;
  var pairs = [];
  for (var i = 0; i < sel.length; i += 1) {
    var desc = await getLayerDescriptor(sel[i].id);
    var idx = desc && typeof desc.itemIndex === "number" ? desc.itemIndex : i;
    pairs.push({ layer: sel[i], itemIndex: idx });
  }
  // En Photoshop itemIndex mayor está arriba en el panel de capas
  pairs.sort(function (a, b) { return b.itemIndex - a.itemIndex; });
  return pairs.map(function (p) { return p.layer; });
}

async function extractSelection(options) {
  var opts = options || {};
  if (!app.documents || app.documents.length === 0 || !app.activeDocument) {
    return { ok: false, error: "Abrí un documento en Photoshop primero." };
  }
  var doc = app.activeDocument;
  if (!doc.activeLayers || doc.activeLayers.length === 0) {
    return { ok: false, error: "Seleccioná al menos una capa en Photoshop." };
  }

  return core.executeAsModal(async function () {
    var docInfo = await resolveArtboardOrCanvas(doc);
    var layers = await getSortedActiveLayers(doc);
    var state = { counter: 0, warnings: [] };
    var rawItems = [];

    for (var i = 0; i < layers.length; i += 1) {
      var item = await extractLayerItem(layers[i], doc, docInfo, opts, state);
      if (item) {
        rawItems.push(item);
      }
    }

    var nodes = psIr.foldClippedSiblingNodes(rawItems);
    if (nodes.length === 0) {
      return {
        ok: false,
        error: state.warnings.length > 0
          ? state.warnings.join(" ")
          : "No se encontraron capas válidas para transferir."
      };
    }

    return {
      ok: true,
      warnings: state.warnings,
      payload: {
        version: 1,
        sourceApp: "PHXS",
        action: "push_artwork",
        artboard: {
          name: docInfo.name,
          width: docInfo.width,
          height: docInfo.height
        },
        options: {
          splitShapes: opts.splitShapes !== false,
          centerAnchor: opts.centerAnchor !== false,
          detectParametric: opts.detectParametric !== false,
          updateMode: !!opts.updateMode,
          rasterize: !!opts.rasterize,
          rasterScale: Number(opts.rasterScale) || 2
        },
        nodes: nodes,
        warnings: state.warnings
      }
    };
  }, { commandName: "Overtrucho: Exportar capas" });
}

async function extractCanvasForComp() {
  if (!app.documents || app.documents.length === 0 || !app.activeDocument) {
    return { ok: false, error: "Abrí un documento en Photoshop primero." };
  }
  var doc = app.activeDocument;
  var docInfo = await resolveArtboardOrCanvas(doc);
  return {
    ok: true,
    payload: {
      version: 1,
      sourceApp: "PHXS",
      action: "create_comp",
      artboard: {
        name: docInfo.name,
        width: docInfo.width,
        height: docInfo.height
      }
    }
  };
}

async function readGuidesRaw(doc) {
  if (doc.guides && doc.guides.length > 0) {
    var list = [];
    for (var i = 0; i < doc.guides.length; i += 1) {
      var g = doc.guides[i];
      list.push({
        orientation: g.direction,
        position: g.coordinate
      });
    }
    return list;
  }

  var docDesc = await batchGet([{ _ref: "document", _id: doc.id }]);
  var count = docDesc && typeof docDesc.numberOfGuides === "number" ? docDesc.numberOfGuides : 0;
  var out = [];
  for (var idx = 1; idx <= count; idx += 1) {
    try {
      var gDesc = await batchGet([
        { _ref: "guide", _index: idx },
        { _ref: "document", _id: doc.id }
      ]);
      if (gDesc) out.push(gDesc);
    } catch (_) {}
  }
  return out;
}

async function extractGuides() {
  if (!app.documents || app.documents.length === 0 || !app.activeDocument) {
    return { ok: false, error: "Abrí un documento en Photoshop primero." };
  }
  var doc = app.activeDocument;
  var docInfo = await resolveArtboardOrCanvas(doc);
  var rawGuides = await readGuidesRaw(doc);
  var guides = psIr.extractGuidesFromDescriptors(rawGuides, docInfo, docInfo.origin);
  if (guides.length === 0) {
    return { ok: false, error: "El documento de Photoshop no tiene guías." };
  }
  return {
    ok: true,
    payload: {
      version: 1,
      sourceApp: "PHXS",
      action: "push_guides",
      artboard: {
        name: docInfo.name,
        width: docInfo.width,
        height: docInfo.height
      },
      guides: guides
    }
  };
}

function solidColorToPlainRgb(solidColor) {
  if (!solidColor) return null;
  try {
    var rgb = solidColor.rgb;
    if (rgb) {
      return { red: rgb.red, green: rgb.green, blue: rgb.blue };
    }
  } catch (_) {}
  return null;
}

async function extractSwatches() {
  if (!app.documents || app.documents.length === 0 || !app.activeDocument) {
    return { ok: false, error: "Abrí un documento en Photoshop primero." };
  }
  var doc = app.activeDocument;
  var docInfo = await resolveArtboardOrCanvas(doc);
  var nodes = [];

  if (doc.activeLayers && doc.activeLayers.length > 0) {
    var layers = await getSortedActiveLayers(doc);
    for (var i = 0; i < layers.length; i += 1) {
      var desc = await getLayerDescriptor(layers[i].id);
      if (!desc) continue;
      if (desc.textKey) {
        var tn = psIr.extractTextFromLayerDesc(desc, docInfo, docInfo.origin, i + 1);
        if (tn) nodes.push(tn);
      } else if (desc.hasVectorMask) {
        var vm = await getVectorMaskDescriptor(layers[i].id);
        var sn = vm ? psIr.buildShapeNodeFromDescriptors(desc, vm, docInfo, docInfo.origin, i + 1) : null;
        if (sn) nodes.push(sn);
      } else if (Array.isArray(desc.adjustment) && desc.adjustment.length > 0) {
        nodes.push({
          fills: psIr.extractFillsFromLayerDesc(desc, { left: 0, top: 0, width: 100, height: 100 }, docInfo.resolution),
          strokes: psIr.extractStrokeFromLayerDesc(desc, docInfo.resolution)
        });
      }
    }
  }

  var fg = solidColorToPlainRgb(app.foregroundColor);
  var bg = solidColorToPlainRgb(app.backgroundColor);
  var swatches = psIr.collectSwatchesFromNodes(nodes, fg, bg);

  if (swatches.length === 0) {
    return { ok: false, error: "No se detectaron colores para exportar." };
  }

  return {
    ok: true,
    payload: {
      version: 1,
      sourceApp: "PHXS",
      action: "push_swatches",
      artboard: {
        name: docInfo.name + " Palette",
        width: docInfo.width,
        height: docInfo.height
      },
      swatches: swatches
    }
  };
}

function collectAllLayersFlat(layersList, out) {
  out = out || [];
  if (!layersList) return out;
  for (var i = 0; i < layersList.length; i += 1) {
    var lyr = layersList[i];
    out.push(lyr);
    if (lyr.layers && lyr.layers.length > 0) {
      collectAllLayersFlat(lyr.layers, out);
    }
  }
  return out;
}

function isPsLayerCompatible(layer, node) {
  if (!layer || !node) return false;
  var kind = String(layer.kind || "");
  if (node.type === "text") {
    return kind === "text" || (constants.LayerKind && layer.kind === constants.LayerKind.TEXT);
  }
  if (node.type === "shape" || node.type === "compound") {
    return (
      kind === "vector" ||
      kind === "solidColor" ||
      kind === "gradientFill" ||
      (constants.LayerKind &&
        (layer.kind === constants.LayerKind.VECTOR ||
         layer.kind === constants.LayerKind.SOLIDCOLOR))
    );
  }
  return false;
}

function findTargetPsLayerForUpdate(doc, node, totalNodes, usedIds) {
  var allLayers = collectAllLayersFlat(doc.layers);
  var i, lyr;

  // Prioridad 1: ID exacto desde otId ("ps_<docId>_<layerID>")
  var parsed = psIr.parsePsLayerIdFromOtId(node.otId);
  if (parsed) {
    for (i = 0; i < allLayers.length; i += 1) {
      lyr = allLayers[i];
      if (!usedIds[lyr.id] && Number(lyr.id) === parsed.layerId && isPsLayerCompatible(lyr, node)) {
        return lyr;
      }
    }
  }

  // Prioridad 2: Capa(s) seleccionada(s) en Photoshop
  var active = Array.isArray(doc.activeLayers) ? doc.activeLayers : [];
  if (active.length === 1 && totalNodes === 1) {
    lyr = active[0];
    if (!usedIds[lyr.id] && isPsLayerCompatible(lyr, node)) {
      return lyr;
    }
  } else if (active.length > 0 && node.name) {
    for (i = 0; i < active.length; i += 1) {
      lyr = active[i];
      if (!usedIds[lyr.id] && String(lyr.name) === String(node.name) && isPsLayerCompatible(lyr, node)) {
        return lyr;
      }
    }
  }

  // Prioridad 3: Coincidencia exacta por nombre de capa
  if (node.name) {
    for (i = 0; i < allLayers.length; i += 1) {
      lyr = allLayers[i];
      if (!usedIds[lyr.id] && String(lyr.name) === String(node.name) && isPsLayerCompatible(lyr, node)) {
        return lyr;
      }
    }
  }

  return null;
}

async function selectLayerById(layerId) {
  await action.batchPlay(
    [
      {
        _obj: "select",
        _target: [{ _ref: "layer", _id: Number(layerId) }],
        makeVisible: false
      }
    ],
    { synchronousExecution: false }
  );
}

async function applyLayerCommonProps(layer, node) {
  var opacityVal = Math.max(0, Math.min(100, Number(node.opacity !== undefined ? node.opacity : 100)));
  var psMode = psIr.mapBlendModeToPs(node.blendMode);
  await action.batchPlay(
    [
      {
        _obj: "set",
        _target: [{ _ref: "layer", _enum: "ordinal", _value: "targetEnum" }],
        to: {
          _obj: "layer",
          name: node.name ? String(node.name) : "Overtrucho",
          opacity: { _unit: "percentUnit", _value: opacityVal },
          mode: { _enum: "blendMode", _value: psMode }
        }
      }
    ],
    { synchronousExecution: false }
  );
  if (layer && node.visible === false) {
    try { layer.visible = false; } catch (_) {}
  }
}

async function setWorkPath(pathComponents) {
  await action.batchPlay(
    [
      {
        _obj: "set",
        _target: [{ _ref: "path", _property: "workPath" }],
        to: pathComponents
      }
    ],
    { synchronousExecution: false }
  );
}

async function deleteWorkPathSafe() {
  try {
    await action.batchPlay(
      [{ _obj: "delete", _target: [{ _ref: "path", _property: "workPath" }] }],
      { synchronousExecution: false }
    );
  } catch (_) {}
}

async function createShapeLayerInPs(doc, node, offsetX, offsetY) {
  var paths = node.type === "compound" ? (node.paths || []) : (node.path ? [node.path] : []);
  var pathComponents = psIr.buildPathComponentsFromIR(paths, offsetX, offsetY);
  if (pathComponents.length === 0) return false;

  await setWorkPath(pathComponents);
  try {
    await action.batchPlay(
      [
        {
          _obj: "make",
          _target: [{ _ref: "contentLayer" }],
          using: {
            _obj: "contentLayer",
            type: psIr.buildFillContentDescriptor(node),
            strokeStyle: psIr.buildStrokeStyleDescriptor(node)
          }
        }
      ],
      { synchronousExecution: false }
    );
    var created = doc.activeLayers && doc.activeLayers[0];
    await applyLayerCommonProps(created, node);
  } finally {
    await deleteWorkPathSafe();
  }
  return true;
}

async function updateShapeLayerInPs(targetLayer, node, offsetX, offsetY) {
  var paths = node.type === "compound" ? (node.paths || []) : (node.path ? [node.path] : []);
  var pathComponents = psIr.buildPathComponentsFromIR(paths, offsetX, offsetY);
  if (pathComponents.length === 0) return false;

  await selectLayerById(targetLayer.id);
  await setWorkPath(pathComponents);
  try {
    try {
      await action.batchPlay(
        [{ _obj: "delete", _target: [{ _ref: "path", _enum: "path", _value: "vectorMask" }] }],
        { synchronousExecution: false }
      );
    } catch (_) {}

    await action.batchPlay(
      [
        {
          _obj: "make",
          _target: [{ _ref: "path" }],
          at: { _ref: "path", _enum: "path", _value: "vectorMask" },
          using: { _enum: "vectorMaskEnabled", _value: "currentPath" }
        },
        {
          _obj: "set",
          _target: [{ _ref: "contentLayer", _enum: "ordinal", _value: "targetEnum" }],
          to: psIr.buildFillContentDescriptor(node)
        },
        {
          _obj: "set",
          _target: [{ _ref: "contentLayer", _enum: "ordinal", _value: "targetEnum" }],
          to: {
            _obj: "shapeStyle",
            strokeStyle: psIr.buildStrokeStyleDescriptor(node)
          }
        }
      ],
      { synchronousExecution: false }
    );
  } finally {
    await deleteWorkPathSafe();
  }
  return true;
}

async function createTextLayerInPs(doc, docInfo, node, offsetX, offsetY) {
  var textDesc = psIr.buildTextLayerDescriptor(node, docInfo, offsetX, offsetY, null);
  await action.batchPlay(
    [
      {
        _obj: "make",
        _target: [{ _ref: "textLayer" }],
        using: textDesc
      }
    ],
    { synchronousExecution: false }
  );
  var created = doc.activeLayers && doc.activeLayers[0];
  await applyLayerCommonProps(created, node);
  return true;
}

async function updateTextLayerInPs(targetLayer, docInfo, node, offsetX, offsetY) {
  await selectLayerById(targetLayer.id);
  var desc = await getLayerDescriptor(targetLayer.id);
  var existingTextKey = desc && desc.textKey ? desc.textKey : null;
  var textDesc = psIr.buildTextLayerDescriptor(node, docInfo, offsetX, offsetY, existingTextKey);

  await action.batchPlay(
    [
      {
        _obj: "set",
        _target: [{ _ref: "textLayer", _enum: "ordinal", _value: "targetEnum" }],
        to: textDesc
      }
    ],
    { synchronousExecution: false }
  );
  return true;
}

function collectGroupVectorPaths(groupNode) {
  var allPaths = [];
  var firstFills = null;
  var firstStrokes = null;
  var allVectors = true;

  function walk(n) {
    if (!n || !allVectors) return;
    if (n.type === "group" && Array.isArray(n.children)) {
      for (var i = 0; i < n.children.length; i += 1) {
        walk(n.children[i]);
      }
      return;
    }
    if (n.type === "shape" && n.path) {
      allPaths.push(n.path);
    } else if (n.type === "compound" && Array.isArray(n.paths)) {
      for (var j = 0; j < n.paths.length; j += 1) {
        allPaths.push(n.paths[j]);
      }
    } else {
      allVectors = false;
      return;
    }
    if (!firstFills && Array.isArray(n.fills) && n.fills.length > 0) {
      firstFills = n.fills;
    }
    if (!firstStrokes && Array.isArray(n.strokes) && n.strokes.length > 0) {
      firstStrokes = n.strokes;
    }
  }

  walk(groupNode);
  if (!allVectors || allPaths.length === 0) return null;

  var merged = {
    type: allPaths.length === 1 ? "shape" : "compound",
    id: groupNode.id,
    otId: groupNode.otId,
    name: groupNode.name,
    visible: groupNode.visible,
    opacity: groupNode.opacity,
    blendMode: groupNode.blendMode,
    fills: firstFills || [],
    strokes: firstStrokes || []
  };
  if (allPaths.length === 1) {
    merged.path = allPaths[0];
  } else {
    merged.paths = allPaths;
  }
  return merged;
}

async function processIncomingNodeInPs(doc, docInfo, node, offsetX, offsetY, updateMode, totalNodes, usedIds, counters) {
  if (!node) return;
  if (node.type === "group" && Array.isArray(node.children)) {
    if (updateMode) {
      var merged = collectGroupVectorPaths(node);
      if (merged) {
        var grpTarget = findTargetPsLayerForUpdate(doc, merged, totalNodes, usedIds);
        if (grpTarget && await updateShapeLayerInPs(grpTarget, merged, offsetX, offsetY)) {
          usedIds[grpTarget.id] = true;
          counters.updated += 1;
          return;
        }
      }
    }
    for (var i = node.children.length - 1; i >= 0; i -= 1) {
      await processIncomingNodeInPs(
        doc,
        docInfo,
        node.children[i],
        offsetX,
        offsetY,
        updateMode,
        node.children.length,
        usedIds,
        counters
      );
    }
    return;
  }

  if (node.type !== "shape" && node.type !== "compound" && node.type !== "text") {
    counters.skipped += 1;
    return;
  }

  if (updateMode) {
    var target = findTargetPsLayerForUpdate(doc, node, totalNodes, usedIds);
    if (target) {
      var updated = false;
      if (node.type === "text") {
        updated = await updateTextLayerInPs(target, docInfo, node, offsetX, offsetY);
      } else {
        updated = await updateShapeLayerInPs(target, node, offsetX, offsetY);
      }
      if (updated) {
        usedIds[target.id] = true;
        counters.updated += 1;
        return;
      }
    }
  }

  var created = false;
  if (node.type === "text") {
    created = await createTextLayerInPs(doc, docInfo, node, offsetX, offsetY);
  } else {
    created = await createShapeLayerInPs(doc, node, offsetX, offsetY);
  }
  if (created) {
    counters.created += 1;
  }
}

async function receiveTransfer(payload) {
  if (!payload || typeof payload !== "object") {
    return { ok: false, error: "Payload inválido en Photoshop." };
  }

  return core.executeAsModal(async function () {
    var ab = payload.artboard || { name: "Overtrucho", width: 1080, height: 1080 };

    if (payload.action === "create_artboard" || payload.action === "create_comp") {
      var w = Math.max(4, Math.round(Number(ab.width) || 1080));
      var h = Math.max(4, Math.round(Number(ab.height) || 1080));
      var newDoc = await app.documents.add({
        name: String(ab.name || "Overtrucho"),
        width: w,
        height: h,
        resolution: 72,
        mode: constants.NewDocumentMode ? constants.NewDocumentMode.RGB : "RGBColorMode",
        fill: constants.DocumentFill ? constants.DocumentFill.TRANSPARENT : "transparent"
      });
      return {
        ok: true,
        summary: "Documento creado en PS: " + String(newDoc.title || ab.name) + " (" + w + "x" + h + ")"
      };
    }

    if (payload.action !== "push_artwork") {
      return { ok: false, error: "Acción no soportada en Photoshop: " + String(payload.action) };
    }

    var doc = (app.documents && app.documents.length > 0 && app.activeDocument)
      ? app.activeDocument
      : await app.documents.add({
          name: String(ab.name || "Overtrucho"),
          width: Math.max(4, Math.round(Number(ab.width) || 1080)),
          height: Math.max(4, Math.round(Number(ab.height) || 1080)),
          resolution: 72,
          mode: constants.NewDocumentMode ? constants.NewDocumentMode.RGB : "RGBColorMode",
          fill: constants.DocumentFill ? constants.DocumentFill.TRANSPARENT : "transparent"
        });

    var docInfo = await resolveArtboardOrCanvas(doc);
    var offsetX = (docInfo.width - (Number(ab.width) || docInfo.width)) / 2 + docInfo.origin.x;
    var offsetY = (docInfo.height - (Number(ab.height) || docInfo.height)) / 2 + docInfo.origin.y;
    var nodes = Array.isArray(payload.nodes) ? payload.nodes : [];
    var updateMode = !!(payload.options && payload.options.updateMode);
    var usedIds = {};
    var counters = { created: 0, updated: 0, skipped: 0 };

    for (var i = nodes.length - 1; i >= 0; i -= 1) {
      await processIncomingNodeInPs(
        doc,
        docInfo,
        nodes[i],
        offsetX,
        offsetY,
        updateMode,
        nodes.length,
        usedIds,
        counters
      );
    }

    var parts = [];
    if (counters.updated > 0) {
      parts.push(counters.updated + (counters.updated === 1 ? " capa actualizada" : " capas actualizadas"));
    }
    if (counters.created > 0 || counters.updated === 0) {
      parts.push(counters.created + (counters.created === 1 ? " capa creada" : " capas creadas"));
    }
    return {
      ok: true,
      layersCreated: counters.created,
      layersUpdated: counters.updated,
      summary: parts.join(", ") + " en Photoshop"
    };
  }, { commandName: "Overtrucho: Recibir en Photoshop" });
}

module.exports = {
  getDocumentInfo: getDocumentInfo,
  extractSelection: extractSelection,
  extractCanvasForComp: extractCanvasForComp,
  extractGuides: extractGuides,
  extractSwatches: extractSwatches,
  receiveTransfer: receiveTransfer
};
