/* Exploratory, unitless wall loads. This intentionally does not feed back
   into the geometric stop or trajectory. No fitted material parameters.
   Independent simulations use separate colour scales. */
(function (api) {
  'use strict';
  const K = 12,
    C = 140,
    Lw = 0.145,
    spans = [0.24, 0.39, 0.53],
    eps = 1e-7;
  // Symmetric positive definite banded system, lower triangle. The free
  // coordinates at each station are the guide offset and the two wall motions.
  function solve(A, b) {
    const n = b.length;
    for (let i = 0; i < n; i++) {
      const end = Math.min(i + 7, n),
        p = A[i * 7];
      if (!(p > 0)) throw Error('Invalid elastic support');
      for (let j = i + 1; j < end; j++) {
        const v = A[7 * j + j - i] / p;
        if (!v) continue;
        b[j] -= v * b[i];
        for (let k = j; k < end; k++) A[k * 7 + k - j] -= v * A[k * 7 + k - i];
      }
    }
    for (let i = n - 1; i >= 0; i--) {
      let sum = b[i];
      for (let j = i + 1; j < Math.min(n, i + 7); j++) sum -= A[7 * j + j - i] * b[j];
      b[i] = sum / A[i * 7];
    }
    return b;
  }
  function edge(m, p, side, r) {
    const o = m.project(p.x + p.nx * side * r, p.y + p.ny * side * r);
    return { s: o.s, y: o.d * side };
  }
  function grid(scene, stride) {
    const { m, device: d } = scene,
      D = 2 * m.R,
      h = (m.ds * stride) / D,
      nodes = [];
    const end = d.path.findIndex((p) => p.dist > d.end);
    for (let i = 0; i < (end < 0 ? d.path.length : end); i += stride) {
      const p = d.path[i],
        { sn, cs, bend } = m.section(p.s),
        b = m.bounds(p.s);
      const walls = [-1, 1].map((side) => {
        const t = side < 0 ? b.lo : b.hi;
        const plaque = m.surface(p.s, side);
        return {
          ...m.point(p.s, t + side * 10),
          surface: t * side,
          side,
          bend: bend.number,
          name: side === bend.turn ? 'inner' : 'outer',
          plaque: plaque ? plaque.id : null,
        };
      });
      nodes.push({ s: p.s, i, dist: p.dist, x: p.x / D, y: p.y / D, a: -sn, b: cs, walls });
    }
    const full = [-1, 1].map((side) =>
      d.path.slice(0, (end < 0 ? d.path.length : end) + 1).map((p) => edge(m, p, side, d.shape.radius))
    );
    return { D, h, nodes, full, scene, stride };
  }
  // Intersect both edges of the full barrel and moving taper with each
  // vessel-normal section. Exclude stations beyond the actual tip on each side.
  function gaps(model, feed, n) {
    const {
        D,
        scene: { m, device: d },
        full,
        nodes,
      } = model,
      g = new Float64Array(2 * n).fill(Infinity);
    let last = nodes[n - 1].i;
    while (last + 1 < d.path.length && d.path[last + 1].dist <= feed) last++;
    let start = last;
    while (start > 0 && d.path[start].dist > feed - d.shape.lead) start--;
    const p = d.path[last],
      q = d.path[last + 1] || p,
      f = (feed - p.dist) / (q.dist - p.dist || 1);
    const tip = {};
    for (const k of ['x', 'y', 'nx', 'ny']) tip[k] = p[k] + (q[k] - p[k]) * f;
    for (let k = 0; k < 2; k++) {
      const side = 2 * k - 1,
        table = full[k],
        extras = [];
      for (let i = start + 1; i <= last; i++)
        extras.push(edge(m, d.path[i], side, d.shape.width(feed - d.path[i].dist)));
      extras.push(edge(m, tip, side, d.shape.tip));
      // Use the outermost device envelope if an edge folds back in s.
      let j = 0,
        a = table[0];
      for (let i = 1; i <= last + 1; i++) {
        const b = i <= start ? table[i] : extras[i - start - 1];
        while (j > 0 && nodes[j - 1].s >= Math.min(a.s, b.s)) j--;
        while (j < n && nodes[j].s < Math.min(a.s, b.s)) j++;
        while (j < n && nodes[j].s <= Math.max(a.s, b.s)) {
          const y = a.y + ((b.y - a.y) * (nodes[j].s - a.s)) / (b.s - a.s || 1);
          g[2 * j + k] = Math.min(g[2 * j + k], (nodes[j].walls[k].surface - y) / D);
          j++;
        }
        a = b;
      }
    }
    return g;
  }
  function equilibrium(model, feed) {
    const {
      nodes,
      h,
      scene: { cfg },
    } = model;
    let n = nodes.length;
    while (n && nodes[n - 1].dist > feed + 1e-8) n--;
    const gap = gaps(model, feed, n);
    // Foundation continues beyond the tip. The shaft is free at its end.
    const N = n + Math.ceil(1.4 / h),
      a = new Float64Array(21 * N),
      b = new Float64Array(3 * N);
    const B = (spans[cfg.stiff] / h) ** 4,
      W = K * (Lw / h) ** 4;
    for (let i = 0; i < N; i++) {
      a[21 * i] += 1;
      a[21 * i + 7] += K;
      a[21 * i + 14] += K;
      if (!i || i === N - 1) continue;
      const shaft = i + 1 < n;
      let dx, dy;
      if (shaft) {
        dx = nodes[i - 1].x - 2 * nodes[i].x + nodes[i + 1].x;
        dy = nodes[i - 1].y - 2 * nodes[i].y + nodes[i + 1].y;
      }
      for (let j = i - 1; j <= i + 1; j++) {
        const t = j === i ? -2 : 1,
          p = nodes[j];
        if (shaft) b[3 * j] -= B * t * (p.a * dx + p.b * dy);
        for (let k = i - 1; k <= j; k++) {
          const coeff = t * (k === i ? -2 : 1),
            off = 21 * j + 3 * (j - k);
          if (shaft) a[off] += B * coeff * (p.a * nodes[k].a + p.b * nodes[k].b);
          a[off + 7] += W * coeff;
          a[off + 14] += W * coeff;
        }
      }
    }
    // Active-set solution for a compression-only interface. A small
    // remaining clearance cannot itself generate a positive contact reaction.
    let x = solve(a.slice(), b.slice()),
      round = 0;
    const active = new Uint8Array(2 * n);
    for (; round < 24; round++) {
      let changed = false;
      for (let j = 0; j < 2 * n; j++) {
        const u = 3 * (j >> 1),
          k = j & 1,
          v = u + 1 + k;
        const diff = (2 * k - 1) * x[u] - x[v] - gap[j];
        const on = diff > 1e-11 ? 1 : 0;
        if (on !== active[j]) {
          active[j] = on;
          changed = true;
        }
      }
      if (!changed) break;
      const A = a.slice(),
        rhs = b.slice();
      for (let j = 0; j < 2 * n; j++) {
        if (!active[j]) continue;
        const u = 3 * (j >> 1),
          k = j & 1,
          v = u + 1 + k,
          side = 2 * k - 1;
        A[u * 7] += C;
        A[v * 7] += C;
        A[v * 7 + v - u] -= C * side;
        rhs[u] += C * side * gap[j];
        rhs[v] -= C * gap[j];
      }
      x = solve(A, rhs);
    }
    if (round === 24) throw Error('Contact solve did not converge');
    const pressure = new Float64Array(2 * n),
      bend = new Float64Array(2 * n);
    for (let j = 0; j < 2 * n; j++) {
      const u = 3 * (j >> 1),
        k = j & 1,
        v = u + 1 + k;
      if (!Number.isFinite(gap[j])) continue;
      const t = C * ((2 * k - 1) * x[u] - x[v] - gap[j]);
      if (t > eps) pressure[j] = t;
      const curvature = v < 3 ? 0 : Math.abs(x[v - 3] - 2 * x[v] + x[v + 3]) / (h * h);
      if (curvature > eps) bend[j] = curvature;
    }
    return { pressure, bend, round, x, gap, n };
  }
  function maximum(A) {
    let j = -1,
      v = 0;
    for (let i = 0; i < A.length; i++)
      if (A[i] > v) {
        v = A[i];
        j = i;
      }
    return j;
  }
  function compute(scene, start, options = {}) {
    if (!scene.cross) return null;
    const model = grid(scene, options.stride || 1),
      { nodes, D } = model,
      d = scene.device;
    const count = options.count || Math.max(36, Math.ceil((d.end - d.entry) / (D * 0.05)));
    const frames = [],
      tower = {},
      peak = {},
      N = 2 * nodes.length;
    for (const key of ['pressure', 'bend']) {
      tower[key] = new Float64Array(N);
      peak[key] = new Int32Array(N).fill(-1);
    }
    let maxIter = 0;
    for (let t = 0; t <= count; t++) {
      const q = t / count,
        feed = d.entry + q * (d.end - d.entry);
      const r = equilibrium(model, feed),
        row = { q, feed, n: r.n, now: {}, past: {}, gap: r.gap };
      maxIter = Math.max(maxIter, r.round);
      for (const key of ['pressure', 'bend']) {
        const values = r[key],
          record = tower[key];
        for (let j = 0; j < values.length; j++) {
          if (values[j] > record[j]) {
            record[j] = values[j];
            peak[key][j] = t;
          }
        }
        const past = record.slice(0, values.length);
        row.now[key] = { values, j: maximum(values) };
        row.past[key] = { values: past, j: maximum(past) };
      }
      frames.push(row);
    }
    const scale = {};
    for (const key of ['pressure', 'bend']) scale[key] = tower[key][maximum(tower[key])] || 0;
    return { nodes, D, count, frames, scale, peak, start, scene, maxIter };
  }
  function point(data, j) {
    const p = data.nodes[j >> 1],
      w = p.walls[j & 1],
      station = (p.s - data.start) / data.D;
    return { ...w, station, s: p.s, j };
  }
  function place(p) {
    return (p.plaque ? 'P' + p.plaque + ' · ' : '') + 'Bend ' + p.bend + ' · ' + p.name + ' wall';
  }
  function sample(data, f, key = 'pressure', history = true) {
    if (!data || !f.show || key === 'off') return null;
    const t = Math.max(0, Math.min(data.count, Math.floor(f.q * data.count + 1e-8))),
      row = data.frames[t];
    const { values, j } = row[history ? 'past' : 'now'][key],
      max = data.scale[key];
    const high = j < 0 ? null : { ...point(data, j), ratio: values[j] / max };
    return { data, row, values, high, max, t, key, history };
  }
  function peakSite(data, key) {
    if (!data) return null;
    const row = data.frames[data.count].past[key];
    if (row.j < 0) return null;
    const t = data.peak[key][row.j];
    return { ...point(data, row.j), t, q: t / data.count };
  }
  function csv(data) {
    const lines = [
      'case,station_D,bend,wall,screen_side,plaque,peak_relative_pressure,pressure_peak_at_fraction_of_advance,peak_relative_bending,bending_peak_at_fraction_of_advance,scale,rupture_risk',
    ];
    const last = data.frames.at(-1);
    for (let j = 0; j < last.n * 2; j++) {
      const p = point(data, j);
      if (p.station < 0 || p.x < 0 || p.x > data.scene.m.W) continue;
      if (!Number.isFinite(last.gap[j]) && data.peak.pressure[j] < 0 && data.peak.bend[j] < 0) continue;
      const row = [
        data.scene.cfg.id,
        p.station.toFixed(5),
        p.bend,
        p.name,
        p.side < 0 ? 'upper' : 'lower',
        p.plaque ? 'P' + p.plaque : '',
      ];
      for (const key of ['pressure', 'bend']) {
        const t = data.peak[key][j];
        row.push(
          t < 0 ? '0' : (last.past[key].values[j] / data.scale[key]).toFixed(7),
          t < 0 ? '' : (t / data.count).toFixed(6)
        );
      }
      lines.push(row.concat('unitless_within_run_only', 'unknown').join(','));
    }
    return lines.join('\r\n') + '\r\n';
  }
  Object.assign(api, { grid, equilibrium, compute, sample, peakSite, point, place, csv });
})(typeof module !== 'undefined' ? module.exports : (window.WallLoads = {}));
