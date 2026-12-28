/* Longitudinal cutaway. Pixel positions invert the same centerline map used
   for the contact model. Keep static anatomy separate from moving hardware. */
(function (api) {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function pixels(image, makeCanvas) {
    const cv = makeCanvas(image.width, image.height);
    const c = cv.getContext('2d', { willReadFrequently: true });
    c.drawImage(image, 0, 0);
    return c.getImageData(0, 0, cv.width, cv.height).data;
  }
  function tissue(canvas, m, tex, scale) {
    const width = (canvas.width = Math.round(1000 * scale)),
      height = (canvas.height = Math.round((width * m.H) / m.W));
    const g = canvas.getContext('2d'),
      image = g.createImageData(width, height),
      data = image.data,
      a = tex.artery,
      b = tex.mineral,
      dx = m.W / width,
      dy = m.H / height;
    const casts = m.deposits.map((p) =>
      Float32Array.from({ length: 681 }, (_, k) =>
        m.deposit(p.center + ((k * 0.5 - 170) * p.width) / m.width, p)
      )
    );
    const uv = {};
    for (let j = 0, k = 0; j < height; j++) {
      const y = (j + 0.5) * dy;
      for (let i = 0; i < width; i++, k += 4) {
        const x = (i + 0.5) * dx;
        const { s, d, bend } = m.project(x, y, uv);
        if (d > 115.49 || d < -115.49) continue;
        // Mirror the tissue along s without introducing a seam at a junction.
        const sample = Math.abs(((Math.floor((s + 800) * 2 + 0.5) + 3200) % 6400) - 3200);
        const p = 4 * (Math.floor((d + 116) * 2 + 0.5) * 3200 + Math.min(3199, sample));
        const shadeX = x / m.W - 0.5;
        let shade =
          (1.05 - clamp(((s - bend.station) * bend.turn) / m.radial, -0.7, 0.7) * 0.064) *
          (1 - 0.183 * shadeX * shadeX * 4);
        let alpha = 0,
          f = 0;
        for (const dep of bend.deposits) {
          const u = ((s - dep.center) * m.width) / dep.width,
            side = dep.face;
          if (u <= -163 || u >= 165) continue;
          const cast = casts[dep.idx],
            v = m.R - side * d,
            along = Math.round((u + 170) * 2),
            top = cast[along];
          const fall = cast[Math.max(0, along - 21)] - v;
          if (v >= 0) shade *= 1 - 0.45 * clamp((fall + 27) / 31, 0, 1) * clamp((top + 3) / 38, 0, 1);
          if (Math.abs(u) < 150) {
            const row = Math.round((25 + (v * 110) / dep.size) * 2);
            if (row >= 0 && row < 338) {
              const f1 = 4 * (row * 620 + Math.round((u + 155) * 2));
              if (b[f1 + 3] / 255 > alpha) {
                f = f1;
                alpha = b[f + 3] / 255;
              }
            }
          }
        }
        shade *= 1 - alpha;
        data[k] = a[p] * shade + b[f] * alpha;
        data[k + 1] = a[p + 1] * shade + b[f + 1] * alpha;
        data[k + 2] = a[p + 2] * shade + b[f + 2] * alpha;
        data[k + 3] = a[p + 3];
      }
    }
    g.putImageData(image, 0, 0);
  }
  function span(m) {
    const path = m.wire.path;
    const first = path.find((p) => p.x >= 23).dist;
    const last = m.wire.blocked ? m.wire.length : path.find((p) => p.x >= m.W - 24).dist;
    return { first, last };
  }
  function pointAt(path, l) {
    let a = 0,
      b = path.length - 1;
    while (b - a > 1) {
      const k = (a + b) >> 1;
      if (path[k].dist < l) a = k;
      else b = k;
    }
    const u = path[a],
      v = path[b],
      q = clamp((l - u.dist) / (v.dist - u.dist), 0, 1);
    const t = Math.atan2(v.y - u.y, v.x - u.x);
    return { x: u.x + (v.x - u.x) * q, y: u.y + (v.y - u.y) * q, t, i: a };
  }
  function dot(g, x, y, r, fill, stroke, width) {
    g.beginPath();
    g.arc(x, y, r, 0, 2 * Math.PI);
    if (fill) {
      g.fillStyle = fill;
      g.fill();
    }
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = width;
      g.stroke();
    }
  }
  function line(g, path, start, end, offset, width, color) {
    let next = pointAt(path, end),
      startP = pointAt(path, start);
    const off = (p) => [p.x - Math.sin(p.t) * offset, p.y + Math.cos(p.t) * offset];
    g.beginPath();
    g.moveTo(...off(startP));
    for (let i = startP.i + 1; i <= next.i; i += 2) {
      const r = path[i],
        before = path[i - 1],
        after = path[i + 1];
      if (offset === 0) g.lineTo(r.x, r.y);
      else {
        const x = after.x - before.x,
          y = after.y - before.y,
          n = offset / Math.sqrt(x * x + y * y);
        g.lineTo(r.x - y * n, r.y + x * n);
      }
    }
    g.lineTo(...off(next));
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke();
  }
  function wire(g, path, len, moving) {
    const tip = pointAt(path, len),
      cap = Math.max(0, len - 83);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.save();
    if (moving) {
      line(g, path, 0, len, 7, 13, '#22040e57');
      line(g, path, 0, len, 6, 10, '#29041659');
    } else {
      g.shadowBlur = 7;
      g.shadowOffsetX = 2;
      g.shadowOffsetY = 8;
      g.shadowColor = 'rgba(25,1,9,.85)';
    }
    line(g, path, 0, len, 0, 11, '#28303a');
    g.restore();
    for (const [shift, width, col] of [
      [-0.45, 9.8, '#80919e'],
      [-0.9, 8.2, '#b8cad2'],
      [-1.2, 5.8, '#eaf5fa'],
      [-2.3, 2.1, 'white'],
      [1.9, 2.9, '#859aaa'],
      [3.8, 0.85, '#cbdee1'],
    ])
      line(g, path, 0, len, shift, width, col);
    for (const [shift, width, col] of [
      [0, 10.7, '#6b371b'],
      [-0.7, 9.8, '#e09a49'],
      [-1, 8, '#ffdb85'],
      [-1.9, 4.2, '#fff3bc'],
      [-2.3, 1.5, 'white'],
      [2, 3, '#b2662d'],
      [3.6, 0.85, '#ffe8af'],
    ])
      line(g, path, cap, len, shift, width, col);
    g.lineCap = 'butt';
    for (let j = 0; j < 28; j++) {
      const l = cap + j * 2.78;
      if (l > len - 7) break;
      const pt = pointAt(path, l);
      g.save();
      g.translate(pt.x, pt.y);
      g.rotate(pt.t - 0.12);
      for (const [x, w, col] of [
        [0, 1.2, '#4c211999'],
        [0.87, 0.8, '#fffacea1'],
      ]) {
        g.beginPath();
        g.moveTo(x, -5.4);
        g.lineTo(x, 5.2);
        g.lineWidth = w;
        g.strokeStyle = col;
        g.stroke();
      }
      g.restore();
    }
    line(g, path, cap - 9, cap, 0, 11.1, '#152637');
    line(g, path, cap - 5, cap - 2, 0, 11, '#fed185');
    const end = g.createRadialGradient(tip.x - 1, tip.y - 2, 1, tip.x, tip.y, 5.65);
    end.addColorStop(0, '#fff');
    end.addColorStop(0.48, '#ffdd87');
    end.addColorStop(0.9, '#c47b30');
    end.addColorStop(1, '#794721');
    dot(g, tip.x, tip.y, 5.55, end);
    return tip;
  }
  function active(canvas, m, reach, compare, moving = false) {
    const g = canvas.getContext('2d');
    g.setTransform(canvas.width / m.W, 0, 0, canvas.height / m.H, 0, 0);
    g.clearRect(0, 0, m.W, m.H);
    g.save();
    const factor = Math.sqrt(m.W / 1000);
    if (compare && m.hasPlaque) {
      g.lineCap = 'round';
      g.setLineDash([10 * factor, 9 * factor]);
      line(g, m.clear.path, 0, m.clear.length, 0, 5.9 * factor, '#05243399');
      line(g, m.clear.path, 0, m.clear.length, 0, 3.2 * factor, '#75ffeb');
      g.setLineDash([]);
    }
    const tip = wire(g, m.wire.path, reach, moving);
    let marked = false;
    for (const e of m.wire.events) {
      if (reach + 0.1 < e.dist) break;
      if (e.type === 'plaque') {
        dot(g, e.x, e.y, 10 * factor, '#ffffff16', '#fff5d2ed', 1.7 * factor);
      } else {
        const stopped = e.type === 'stop',
          accent = stopped ? '#ffd28a' : '#79f9e0';
        dot(g, e.x, e.y, 24 * factor, stopped ? '#ffbb4416' : '#5afed716', accent + '8a', 1.4 * factor);
        dot(g, e.x, e.y, 15 * factor, null, accent, 2.5 * factor);
      }
      if (reach < e.dist + 25 * factor) marked = true;
    }
    if (!marked) dot(g, tip.x, tip.y, 12 * factor, null, '#ffeaabcb', 1.7 * factor);
    g.restore();
    return tip;
  }
  Object.assign(api, { pixels, tissue, active, wire, line, dot, pointAt, span });
})(typeof module !== 'undefined' ? module.exports : (window.Anatomy = {}));
