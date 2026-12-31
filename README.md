# Frontline sketch

A browser sandbox for drawing frontlines, placing military units and drawing their orders on a real-world map. Open `index.html` in a browser, or use the GitHub Pages link.

Map data: © OpenStreetMap contributors, OpenTopoMap (CC-BY-SA; its wetland marks are removed as tiles load), Esri.
Terrain overlay: © ESA WorldCover 2021 (CC BY 4.0), OpenStreetMap wetlands via Overture Maps (ODbL), AWS Terrain Tiles.

## Code layout

No build step: `index.html` loads plain scripts in this order, and they share one global scope.

| File | What's in it |
|---|---|
| `css/style.css` | All styles |
| `js/core.js` | Settings, unit types and brigades, saving and undo, geometry helpers |
| `js/render.js` | Drawing units and lines, splitting and merging units, front sectors, orders panel |
| `js/height.js` | Ground height tiles |
| `js/edit.js` | Measuring, panning, dragging units, bending lines, freehand drawing |
| `js/roads.js` | Road tiles, road overlay, road routing |
| `js/terrain.js` | Terrain overlay (forest, marsh, hills, mountains) and what that ground does to attacks and movement (data made by `tools/terrain/build.py`) |
| `js/ui.js` | Toolbar, options and scenario menus |
| `js/time.js` | Clock and movement |
| `js/combat.js` | Contact boxes, combat, battle panel |
| `js/territory.js` | Who holds the ground, fronts, no-man's land, attacks |
| `js/water.js` | Water, slope tiles, routing round water and steep ground |
| `js/supply.js` | Depots and supply over the roads |
| `js/boot.js` | Restores the last game on load |

Code that runs as a file loads can only call functions from that file or earlier ones. Every script link carries
`?v=<build>` so a browser never mixes old and new files; the build number lives in `js/core.js`.
