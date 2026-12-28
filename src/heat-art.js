/* Two separate luminal surfaces. The inner line follows the exposed
   plaque, never the undeformed outline behind the plaque. The cool line
   denotes a sampled surface. We leave future and unmodelled tissue bare. */
(function (api) {
  'use strict';
  const stops = [
    [56, 123, 247],
    [24, 221, 232],
    [63, 239, 162],
    [255, 231, 81],
    [255, 132, 39],
    [255, 37, 67],
  ];
  const lut = Array.from({ length: 301 }, (_, i) => {
    const t = i / 60,
      j = Math.min(4, Math.floor(t)),
      a = stops[j],
      b = stops[j + 1];
    return (
      '#' +
      a
        .map((v, k) =>
          Math.round(v + (b[k] - v) * (t - j))
            .toString(16)
            .padStart(2, '0')
        )
        .join('')
    );
  });
  const color = (v) => lut[Math.min(300, Math.max(0, Math.round(v * 300)))];
  function trace(g, snap, mark = true) {
    if (!snap) return;
    const { row, data, values, max, high } = snap;
    const nodes = data.nodes,
      scale = Math.min(1, Math.sqrt(data.scene.m.W / 1700));
    g.save();
    g.lineJoin = 'round';
    g.lineCap = 'round';
    for (let side = 0; side < 2; side++) {
      const valid = (i) => Number.isFinite(row.gap[2 * i + side]);
      const val = (i) => (max ? values[2 * i + side] / max : 0);
      const at = (i) => nodes[i].walls[side];
      let down = false;
      g.beginPath();
      for (let i = 0; i < row.n; i++) {
        if (!valid(i)) {
          down = false;
          continue;
        }
        const p = at(i);
        if (!down) {
          g.moveTo(p.x, p.y);
          down = true;
        } else g.lineTo(p.x, p.y);
      }
      for (const [w, c] of [
        [18, '#041930d6'],
        [13, '#86b9ff'],
        [10, color(0)],
      ]) {
        g.lineWidth = w * scale;
        g.strokeStyle = c;
        g.stroke();
      }
      if (!max) continue;
      const accents = [];
      let j = 0;
      while (j < row.n) {
        if (!valid(j) || val(j) < 0.028) {
          j++;
          continue;
        }
        let best = j;
        while (j < row.n && valid(j) && val(j) >= 0.028) {
          if (val(j) > val(best)) best = j;
          j++;
        }
        if (val(best) >= 0.09) accents.push(best);
      }
      // Visual halos make a small contact patch visible at reduced scale.
      // Only the solid ribbon encodes a spatial extent.
      for (const i of accents) {
        const p = at(i),
          t = val(i),
          r = (32 + 43 * t) * scale;
        const aura = g.createRadialGradient(p.x, p.y, 1, p.x, p.y, r),
          col = color(t);
        aura.addColorStop(0, col + 'f9');
        aura.addColorStop(0.39, col + 'c5');
        aura.addColorStop(1, col + '00');
        g.fillStyle = aura;
        g.fillRect(p.x - r, p.y - r, r * 2, r * 2);
      }
      for (let i = 1; i < row.n; i++) {
        const t = Math.max(val(i - 1), val(i));
        if (!valid(i) || !valid(i - 1) || t < 0.002) continue;
        const a = at(i - 1),
          b = at(i);
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.lineWidth = (12 + 7 * Math.sqrt(t)) * scale;
        g.strokeStyle = color(t);
        g.stroke();
      }
      for (const i of accents) {
        const p = at(i),
          t = val(i),
          r = (7 + 9 * t) * scale;
        g.beginPath();
        g.arc(p.x, p.y, r, 0, 2 * Math.PI);
        g.fillStyle = color(t);
        g.fill();
        g.strokeStyle = '#0c1e33c4';
        g.lineWidth = 2.2 * scale;
        g.stroke();
      }
    }
    g.restore();
    if (mark) marker(g, snap);
  }
  function marker(g, snap) {
    if (!snap?.high) return;
    const { high: p, data } = snap;
    const scale = Math.min(1.08, Math.sqrt(data.scene.m.W / 1600));
    g.save();
    g.translate(p.x, p.y);
    g.scale(scale, scale);
    // A white reticle marks the global maximum on the displayed surfaces.
    g.beginPath();
    g.arc(0, 0, 21, 0, 2 * Math.PI);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      g.moveTo(23 * dx, 23 * dy);
      g.lineTo(32 * dx, 32 * dy);
    }
    g.lineCap = 'round';
    g.strokeStyle = '#0a1c2c';
    g.lineWidth = 7;
    g.stroke();
    g.strokeStyle = '#fff';
    g.lineWidth = 3.8;
    g.stroke();
    g.beginPath();
    g.arc(0, 0, 11, 0, 2 * Math.PI);
    g.fillStyle = color(p.ratio);
    g.fill();
    g.restore();
  }
  Object.assign(api, { trace, marker, color });
})(typeof module !== 'undefined' ? module.exports : (window.HeatArt = {}));
