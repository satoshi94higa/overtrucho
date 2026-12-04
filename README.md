# Overtrucho

Puente vectorial, tipográfico y rasterizado en tiempo real para **Adobe Creative Cloud** (**Illustrator**, **After Effects** y **Photoshop 2027**) en Windows.

## Arquitectura

```text
[Illustrator (CEP)] ──┐
[After Effects (CEP)] ─┼──► WebSocket / HTTP (127.0.0.1:49210) ◄──► [Overtrucho Hub (Node.js)]
[Photoshop (UXP)]    ──┘                 JSON IR v1
```

- `packages/protocol`: Esquema del formato intermedio **IR v1**, validación de payloads, conversión de coordenadas/color y detección de formas paramétricas.
- `packages/bridge-server`: **Overtrucho Hub** (HTTP + WebSocket) con dashboard en vivo en `http://127.0.0.1:49210` y generador de degradados nativos `.aepx`.
- `packages/cep-extension`: Extensión CEP unificada para **Illustrator** (`ILST`) y **After Effects** (`AEFT`), con auto-arranque silencioso del Hub.
- `packages/uxp-ps`: Plugin UXP v5 para **Photoshop 2027** (`PHXS`).
- `scripts/`: Instaladores/desinstaladores, generador de `.ccx` y `.zip`, y verificadores headless en After Effects 2027.

---

## Instalación rápida (Windows)

### Requisitos
- **Node.js 18+** (recomendado 20+)
- **Adobe After Effects**, **Illustrator** y/o **Photoshop 2027**

### Opción A: En un clic
1. Descomprimí el archivo `Overtrucho-Installer-v*.zip` en una carpeta fija (por ejemplo `C:\Tools\Overtrucho` o `D:\Clone Overlord`).
2. Hacé doble clic en **`Instalar Overtrucho.bat`**.
   - Instala `node_modules` si falta.
   - Habilita `PlayerDebugMode=1` en el Registro para paneles CEP.
   - Instala la extensión CEP en `%APPDATA%\Adobe\CEP\extensions\com.overtrucho.cep`.
   - Empaqueta e instala el plugin UXP en Photoshop 2027 mediante `UnifiedPluginInstallerAgent.exe`.

### Opción B: Por terminal
```powershell
npm.cmd install
npm.cmd run install:all
```

Para desinstalar todo: ejecutá **`Desinstalar Overtrucho.bat`** o `npm.cmd run uninstall:all`.

### Cómo abrir los paneles
- **Illustrator / After Effects**: `Ventana → Extensiones → Overtrucho` (el panel CEP arranca automáticamente el Hub en segundo plano).
- **Photoshop 2027**: `Plugins → Overtrucho` (si no abriste antes AE o AI, ejecutá `npm.cmd run start:hub` para levantar el Hub).

---

## Flujos soportados

### `Illustrator → After Effects` (`Push → AE`)
- **Vectores**: `PathItem`, `CompoundPathItem` (Merge Paths) y `GroupItem` (Split Shapes o agrupado), con rellenos sólidos, trazos, `caps`/`joins`/`miterLimit`/`dashes` y alineación `inside`/`outside` vía *Offset Paths*.
- **Formas paramétricas**: rectángulos, rectángulos redondeados y elipses detectados como formas nativas de AE (`Param`).
- **Degradados nativos**: lineales y radiales multi-stop mediante `.aepx` con posición y escala exactas.
- **Clipping Masks y Modos de Fusión**: Track Matte `Alpha` con la capa matte emparentada a la capa de contenido (`matteLayer.parent = contentLayer`).
- **Texto vivo**: `Point Text`, `Area (Box) Text` y `Text on Path` con estilos por rango (`characterRange`).
- **Rasters PNG (`1x/2x/3x`)**: `PlacedItem`, `RasterItem`, `MeshItem` o rasterización forzada exportados en PNG transparente y guardados en `<carpeta del .aep>/imágenes/` (y carpeta `imágenes` en el Panel de Proyecto), limpiando archivos temporales.
- **Extras**: `Comp` (Artboard → Comp), `Guides` (guías horizontales/verticales) y `Swatches` (colores usados en la selección/documento como Shape + `Color Controls`).

### `Photoshop → After Effects / Illustrator` (`Push → AE` / `Push → AI`)
- **Capas vectoriales** (`contentLayer` / `vectorMask`): soporte de documentos a 72 o 300 PPI, curvas Bézier (`forward`/`backward`), formas paramétricas, trazos `inside`/`outside`/`center`, rellenos sólidos y degradados.
- **Texto editable**: Point Text y Box Text con alineación visual exacta (`boundsNoEffects` + `sourceRectAtTime`).
- **Clipping Masks de Photoshop**: capas hermanas clipeadas encima de la capa base agrupadas como Track Matte `Alpha` en AE.
- **Capas Pixel / Smart Objects / Rasterize**: exportadas a PNG transparente en `<carpeta del .aep>/imágenes/`.
- **Extras**: `Comp` / `Artboard`, `Guides` y `Swatches`.

### Flujo bidireccional desde After Effects (`Pull → AI` / `Pull → PS`)
- Seleccioná capas de forma o texto en After Effects, elegí **Destino** (`Illustrator` o `Photoshop`) y presioná **`Pull → AI`** / **`Pull → PS`** o **`Artboard`** / **`Doc PS`**.
- **Nota**: si están los 3 programas abiertos a la vez, podés elegir el destino en el desplegable superior de cualquier panel (`Guides` y `Swatches` siempre van a After Effects).

### `Update Existing` (sin duplicar capas ni perder animaciones)
- Activá **`Update Existing`** en AI, PS o AE para actualizar capas existentes en lugar de crear nuevas:
  - **En After Effects**: busca por etiqueta `[otId:...]` en el comentario de la capa, por capa(s) seleccionada(s) (1:1 o por orden) o por nombre exacto. Conserva keyframes de transformación de capa, `Trim Paths`, `Fill/Stroke`, escala de grupo vectorial y emparentamiento de Track Mattes.
  - **En Photoshop**: busca por `layerID` (`ps_<docId>_<layerID>`), capa seleccionada o nombre exacto, actualizando el `vectorMask`/estilo o `textKey` sin perder estilos de capa ni máscaras.

### Modos responsivos del panel
Podés acoplar el panel en cualquier tamaño (mínimo `58×54 px`):
- **Normal**: panel compacto con íconos SVG + texto y chips de opciones.
- **Columna angosta** (`< 175 px` de ancho): tira vertical de íconos SVG con tooltips.
- **Tira horizontal** (`< 130 px` de alto): barra horizontal estilo herramientas.

---

## Verificación y desarrollo

```powershell
# Tests unitarios (protocolo, hub y conversor IR de Photoshop)
npm.cmd test

# Verificaciones headless en After Effects 2027
npm.cmd run verify:ae
npm.cmd run verify:ae:phase2
npm.cmd run verify:ae:phase3
npm.cmd run verify:ae:phase4
npm.cmd run verify:ae:phase5

# Generar paquete ZIP instalable en dist/
npm.cmd run build:release
```

## Solución de problemas
- **El panel muestra "Desconectado" en Photoshop**: abrí Overtrucho en AE/AI (auto-inicia el Hub) o ejecutá `npm.cmd run start:hub`.
- **Actualizaste el repo y no ves cambios en AE/AI**: cerrá y volvé a abrir la pestaña del panel Overtrucho.
- **Actualizaste el repo y no ves cambios en Photoshop**: ejecutá `npm.cmd run install:uxp:ps` y reiniciá Photoshop 2027.
