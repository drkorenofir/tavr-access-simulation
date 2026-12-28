# Simulation source

The browser loads these scripts in the order defined in [index.html](../index.html). All calculations use synthetic geometry.

- [model.js](model.js) builds the vessel, plaque surfaces and guidewire path.
- [sheath-model.js](sheath-model.js) defines the seven presets and finds the first contact along the proposed sheath path.
- [trajectory.js](trajectory.js) calculates headings, projections and clearance. [atlas.js](atlas.js) connects these results to the profile and plaque table.
- [loads.js](loads.js) estimates relative pressure and bending. [heat-worker.js](heat-worker.js) runs the calculation in a browser worker.
- [render.js](render.js), [sheath-art.js](sheath-art.js) and [heat-art.js](heat-art.js) draw the vessel, devices and heatmap.
- [sheath.js](sheath.js) and [heat.js](heat.js) manage playback, controls and inspection.

Run `node verify.cjs` from the repository root to check all seven presets.
