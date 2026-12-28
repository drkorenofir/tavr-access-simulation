/* Curvilinear longitudinal cutaway shared between live playback and video.
   The light-colored insert is the tapered dilator. */
(function (api) {
  'use strict';
  const A = typeof module !== 'undefined' ? require('./render') : window.Anatomy;
  const M = typeof module !== 'undefined' ? require('./sheath-model') : window.Sheath;
  const clamp = (v, x, y) => Math.min(y, Math.max(x, v));
  function device(g, d, feed) {
    const { path, shape } = d,
      { lead, radius, lip } = shape;
    const back = feed - lead;
    const rows = [];
    for (let j = 0; j < path.length && path[j].dist < feed; j += 3) rows.push(path[j].dist);
    for (const v of [feed, back, back + lip, back - 3, back - 10, back - 17, back - 21, feed - 3])
      if (v > 0) rows.push(v);
    rows.sort((a, b) => a - b);
    const sections = rows.map((s) => {
      const p = M.sample(path, s);
      p.dist = s;
      p.r = shape.width(feed - s);
      return p;
    });
    function strip(a, b, lo, hi, color) {
      g.beginPath();
      let n = 0;
      for (let j = a; j <= b; j++) {
        const p = sections[j],
          r = p.r * lo;
        if (n++) g.lineTo(p.x + p.nx * r, p.y + p.ny * r);
        else g.moveTo(p.x + p.nx * r, p.y + p.ny * r);
      }
      for (let j = b; j >= a; j--) {
        const p = sections[j],
          r = p.r * hi;
        g.lineTo(p.x + p.nx * r, p.y + p.ny * r);
      }
      g.closePath();
      g.fillStyle = color;
      g.fill();
    }
    const end = sections.length - 1,
      nose = Math.max(0, rows.indexOf(back)),
      core = Math.max(0, rows.indexOf(back + lip));
    g.save();
    const metal = [
      [1, '#082237'],
      [0.965, '#538da7'],
      [0.91, '#124b69'],
      [0.8, '#146487'],
      [0.7, '#1d7394'],
      [0.575, '#2f8ba9'],
      [0.415, '#48a1bd'],
    ];
    const tip = [
      [1, '#485965'],
      [0.936, '#99afb4'],
      [0.83, '#c8d4d5'],
      [0.67, '#ecf4f1'],
      [0.51, '#fcfff9'],
    ];
    const shaft = Math.max(0, core);
    function cylinder(a, b, palette) {
      for (const [f, col] of palette) strip(a, b, -f, f, col);
    }
    if (core > 0) {
      cylinder(0, shaft, metal);
      strip(0, shaft, -0.965, -0.87, '#79cce0');
      strip(0, shaft, -0.84, -0.614, '#58b1ce');
      strip(0, shaft, -0.767, -0.685, '#a8e1f2');
      strip(0, shaft, -0.735, -0.701, '#e0fcff');
      strip(0, shaft, -0.6, -0.54, '#53b9d1');
      strip(0, shaft, 0.49, 0.71, '#0f587f');
      strip(0, shaft, 0.84, 0.88, '#81c6d0');
      // A shallow crossing weave and paired circumferential markers.
      for (const sign of [-1, 1]) {
        g.beginPath();
        for (let j = 27; j < back - 21; j += 14) {
          for (let k = -5; k <= 5; k++) {
            const u = k / 6,
              st = back - j + sign * u * 19;
            const p = M.sample(path, st),
              r = radius * u;
            if (k === -5) g.moveTo(p.x + p.nx * r, p.y + p.ny * r);
            else g.lineTo(p.x + p.nx * r, p.y + p.ny * r);
          }
        }
        g.strokeStyle = sign === 1 ? '#cbf9ff3d' : '#09314754';
        g.lineWidth = 1.32;
        g.stroke();
      }
      g.lineCap = 'butt';
      for (let k = back - 126; k > 8; k -= 176) {
        const p = M.sample(path, k);
        for (let shift of [0, 6]) {
          const u = M.sample(path, k - shift);
          g.beginPath();
          g.moveTo(u.x - u.nx * radius * 0.9, u.y - u.ny * radius * 0.9);
          g.lineTo(u.x + u.nx * radius * 0.9, u.y + u.ny * radius * 0.9);
          g.strokeStyle = shift ? '#bdeef080' : '#0c334dbf';
          g.lineWidth = shift ? 1.8 : 4;
          g.stroke();
        }
      }
    }
    cylinder(core, end, tip);
    strip(core, end, -0.74, -0.57, '#ffffff');
    strip(core, end, 0.55, 0.67, '#9dacae');
    if (nose > 0) {
      const mark = Math.max(0, rows.indexOf(back - 21)),
        a = Math.max(0, rows.indexOf(back - 17)),
        b = Math.max(0, rows.indexOf(back - 3));
      strip(mark, core, -1, 1, '#09283f');
      cylinder(a, b, [
        [0.97, '#86643d'],
        [0.89, '#ffd681'],
        [0.74, '#c79858'],
        [0.65, '#fce1a7'],
        [0.53, '#fff2c7'],
      ]);
      strip(a, b, -0.8, -0.6, '#fffcdc');
      strip(nose, core, -0.965, 0.965, '#c0e7ed');
      strip(nose, core, -0.84, 0.84, '#508498');
    }
    // Transparent axial window keeps the wire continuous within the tube.
    g.lineCap = 'round';
    g.lineJoin = 'round';
    if (feed > 0) {
      A.line(g, path, 0, feed, 0, 15, '#0d263da6');
      A.line(g, path, 0, feed, 0, 10.8, '#476175');
      A.line(g, path, 0, feed, -0.6, 8.6, '#96b6c5');
      A.line(g, path, 0, feed, -1.2, 5.5, '#edfaff');
      A.line(g, path, 0, feed, -2.2, 1.85, '#fff');
    }
    g.restore();
  }
  function hardware(canvas, scene, state, underlay) {
    const { m, device: d } = scene,
      g = canvas.getContext('2d'),
      factor = Math.sqrt(m.W / 1000);
    g.setTransform(canvas.width / m.W, 0, 0, canvas.height / m.H, 0, 0);
    g.clearRect(0, 0, m.W, m.H);
    g.save();
    if (underlay) underlay(g);
    const tip = A.wire(g, state.path, state.wireAt, true);
    if (state.show) device(g, d, state.feed);
    if (!state.arrived) A.dot(g, tip.x, tip.y, 14 * factor, '#ffe44814', '#ffde91dd', 1.8 * factor);
    if (state.done && d.state !== 'pass') {
      const p = scene.cross ? d.contact : tip;
      A.dot(g, p.x, p.y, 31 * factor, '#f3b14512', '#ffcd859e', 1.7 * factor);
      A.dot(g, p.x, p.y, 21 * factor, '#f9b43b1a', '#ffce70', 3.3 * factor);
      A.dot(g, p.x, p.y, 5.7 * factor, '#ffe8a6', '#7f360f', 1.5 * factor);
    } else if (state.show) {
      A.dot(g, state.tip.x, state.tip.y, 14 * factor, '#76efe812', '#92fff2', 1.8 * factor);
    }
    g.restore();
  }
  function camera(scene, state, zoom) {
    const { m, device: d } = scene;
    if (!zoom) return { x: 0, y: 0, w: m.W, h: m.H };
    const mag = m.W > 1800 ? 2.05 : 1.77,
      w = m.W / mag,
      h = m.H / mag;
    let p = state.tip;
    if (d.contact && state.q > 0.78) {
      const u = (state.q - 0.78) / 0.22,
        t = u * u * (3 - 2 * u);
      p = { x: p.x + (d.contact.x - p.x) * t, y: p.y + (d.contact.y - p.y) * t };
    }
    // Return to the entry during the handoff from the wire to the sheath.
    if (scene.cross && state.arrived && !state.show) {
      const u = clamp((state.progress - scene.wireEnd) / (scene.sheathStart - scene.wireEnd), 0, 1),
        t = u * u * (3 - 2 * u);
      const start = M.sample(d.path, d.entry);
      p = { x: p.x + (start.x - p.x) * t, y: p.y + (start.y - p.y) * t };
    }
    return { x: clamp(p.x - w * 0.53, 0, m.W - w), y: clamp(p.y - h * 0.51, 0, m.H - h), w, h };
  }
  function compose(out, base, rod, box, m) {
    const g = out.getContext('2d');
    g.clearRect(0, 0, out.width, out.height);
    for (const layer of [base, rod]) {
      const xs = layer.width / m.W,
        ys = layer.height / m.H;
      g.drawImage(layer, box.x * xs, box.y * ys, box.w * xs, box.h * ys, 0, 0, out.width, out.height);
    }
  }
  Object.assign(api, { hardware, device, camera, compose });
})(typeof module !== 'undefined' ? module.exports : (window.SheathArt = {}));
