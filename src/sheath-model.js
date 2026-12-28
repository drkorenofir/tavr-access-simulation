/* Longitudinal, illustrative tracking model. Drawing units only. The stylised
   tip response and the sizes are not device properties or clinical cutoffs. */
(function (out) {
  'use strict';
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const mix = (a, b, t) => a + (b - a) * t;
  function sample(path, length) {
    let a = 0,
      b = path.length - 1;
    while (b - a > 1) {
      const i = (a + b) >> 1;
      if (path[i].dist < length) a = i;
      else b = i;
    }
    const p = path[a],
      q = path[b],
      t = clamp((length - p.dist) / (q.dist - p.dist), 0, 1);
    return {
      x: mix(p.x, q.x, t),
      y: mix(p.y, q.y, t),
      s: mix(p.s, q.s, t),
      d: mix(p.d, q.d, t),
      nx: mix(p.nx, q.nx, t),
      ny: mix(p.ny, q.ny, t),
      idx: a,
    };
  }
  function station(path, s) {
    let a = 0,
      b = path.length - 1;
    while (b - a > 1) {
      const i = (a + b) >> 1;
      if (path[i].s < s) a = i;
      else b = i;
    }
    const p = path[a],
      q = path[b];
    return mix(p.dist, q.dist, clamp((s - p.s) / (q.s - p.s), 0, 1));
  }
  function measure(path) {
    let dist = 0;
    for (let i = 0; i < path.length; i++) {
      const p = path[i],
        a = path[i - 1] || p,
        b = path[i + 1] || p;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      p.nx = -(b.y - a.y) / length;
      p.ny = (b.x - a.x) / length;
      if (i) dist += Math.hypot(p.x - a.x, p.y - a.y);
      p.dist = dist;
    }
    return path;
  }
  // A finite response length smooths the guide and lets an oblique approach
  // persist through a change of curvature. No reset at a bend or a deposit.
  function route(m, span, damping) {
    const guide = m.wire.path,
      ds = m.ds;
    const target = guide.map((p) => {
      const bounds = m.bounds(p.s),
        mid = (bounds.lo + bounds.hi) * 0.5;
      return mid * 0.86 + p.d * 0.14;
    });
    // The tapered tip begins centering in the open part of each narrowing
    // before it reaches the crest. Smooth the local shift over both shoulders.
    const win = Math.round((52 + 0.14 * span) / ds);
    const weights = Array.from(
      { length: 2 * win + 1 },
      (_, k) => 0.5 + 0.5 * Math.cos((Math.PI * (k - win)) / win)
    );
    const centered = target.map((_, i) => {
      let v = 0;
      for (let j = -win; j <= win; j++)
        v += weights[j + win] * target[clamp(i + j, 0, guide.length - 1)];
      return v / win;
    });
    let d = 0,
      slope = 0;
    const path = guide.map((p, i) => {
      const f = m.section(p.s);
      if (i) {
        const bend = f.k * (1 - f.k * d);
        const gap = m.bounds(p.s),
          mid = (gap.lo + gap.hi) / 2;
        const response = (0.38 * p.d + 0.62 * mid - d) / (span * span) - (2 * damping * slope) / span;
        slope += ds * (response - 0.32 * bend);
        d += ds * slope;
      }
      let follow = 0;
      for (const lens of f.bend.deposits) {
        const near = Math.abs(lens.center - p.s) / lens.width;
        follow = Math.max(
          follow,
          Math.min(1, lens.size / 75) * 0.97 * Math.exp(-Math.pow(near / 0.99, 4))
        );
      }
      const offset = mix(d, centered[i], follow);
      return { s: p.s, d: offset, x: f.x - f.sn * offset, y: f.y + f.cs * offset, bend: f.bend.i };
    });
    // Suppress abrupt changes in curvature between adjacent plaques. Only
    // the proposed route is smoothed. Collision detection uses the original lumen.
    if (m.bends.some((b) => b.deposits.length > 1)) {
      const span = Math.round(62 / m.ds),
        raw = path.map((p) => p.d);
      for (let i = 0; i < path.length; i++) {
        let sum = 0;
        for (let j = -span; j <= span; j++)
          sum += raw[clamp(i + j, 0, raw.length - 1)] * (span - Math.abs(j));
        const p = path[i];
        p.d = sum / (span * span);
        Object.assign(p, m.point(p.s, p.d));
      }
    }
    return measure(path);
  }
  // The leading dilator grows from an opening around the wire to the
  // narrower core. A bevel at its base transitions to the sheath barrel.
  function profile(radius) {
    const lead = 1.55 * radius + 20,
      lip = 7,
      tip = 8,
      neck = radius * 0.81;
    return {
      radius,
      lead,
      tip,
      neck,
      lip,
      width(back) {
        return back <= lead - lip
          ? mix(tip, neck, clamp(back / (lead - lip), 0, 1))
          : mix(neck, radius, clamp((back - lead + lip) / lip, 0, 1));
      },
      onset(r) {
        if (r >= radius) return Infinity;
        return r < neck
          ? clamp((r - tip) / (neck - tip), 0, 1) * (lead - lip)
          : lead - lip + ((r - neck) / (radius - neck)) * lip;
      },
    };
  }
  // Test the same cross sections used by the renderer. For each point, invert
  // the local taper to find the first feed at which its edge touches a surface.
  function boundary(m, p, side, radius) {
    const n = {};
    function gap(t) {
      m.project(p.x + p.nx * side * t, p.y + p.ny * side * t, n);
      const b = m.bounds(n.s);
      return side > 0 ? b.hi - n.d : n.d - b.lo;
    }
    if (gap(radius) >= 0) return null;
    let a = 0,
      b = radius;
    for (let k = 0; k < 17; k++) {
      const v = (a + b) * 0.5;
      if (gap(v) < 0) b = v;
      else a = v;
    }
    const r = a;
    gap(r);
    const lens = m.surface(n.s, side, n.bend),
      isPlaque = !!lens && m.deposit(n.s, lens) > 0.35;
    return {
      x: p.x + p.nx * side * r,
      y: p.y + p.ny * side * r,
      side,
      s: n.s,
      r,
      bend: n.bend.i,
      isPlaque,
      plaqueId: isPlaque ? lens.id : null,
    };
  }
  function solve(m, cfg) {
    if (m.wire.blocked) return { state: 'wire', contact: null, blocked: false };
    const shape = profile((m.R * cfg.diameter) / 100);
    const span = [60, 115, 185][cfg.stiff],
      damping = 0.38;
    const path = route(m, span, damping),
      last = m.bends.at(-1);
    const target = Math.max(last.station + 272, ...last.deposits.map((p) => p.center + p.width + 13));
    const exit = station(path, target) + shape.lead;
    const entry = path.find((p) => p.x > 8).dist;
    let contact = null,
      end = exit;
    for (let i = 0; i < path.length; i++) {
      const p = path[i];
      if (p.dist > end) break;
      for (const side of [-1, 1]) {
        let edge = boundary(m, p, side, shape.radius);
        if (!edge) continue;
        let at = p.dist + shape.onset(edge.r);
        if (at <= end && edge.r < shape.tip && i > 0) {
          // Refine contact of the leading dilator between sampled sections.
          let lo = path[i - 1].dist,
            hi = p.dist;
          for (let j = 0; j < 13; j++) {
            const d = (lo + hi) * 0.5,
              lim = boundary(m, sample(path, d), side, shape.tip);
            if (lim) {
              hi = d;
              edge = lim;
            } else lo = d;
          }
          at = lo;
        }
        if (at < end) {
          contact = { ...edge, idx: i, at, back: Math.max(0, at - p.dist) };
          end = at;
        }
      }
    }
    return {
      state: !contact ? 'pass' : contact.isPlaque ? 'plaque' : 'bend',
      path,
      shape,
      contact,
      blocked: !!contact,
      entry,
      end,
      exit,
      target,
    };
  }
  function lesion(side = 0, height = 40, position = 0) {
    return { side, height, position };
  }
  const trio = (...rows) => {
    const [b, ...extra] = rows.map(([side, height, position, width = 89]) => ({
      side,
      height,
      position,
      width,
    }));
    return { ...b, extra };
  };
  const presetList = ['adjacent', 'opposed', 'open', 'plaque', 'curves', 'combined', 'downstream'];
  function preset(id) {
    const base = { id, angle: 76, flex: 0, diameter: 46, stiff: 1, focus: 1 };
    switch (id) {
      case 'adjacent':
        return {
          ...base,
          diameter: 34,
          focus: 1,
          slot: 1,
          bends: [
            trio([1, 44, -51], [-1, 40, 47]),
            trio([-1, 44, -52], [1, 51, 43]),
            trio([1, 38, -50], [-1, 44, 49]),
          ],
        };
      case 'opposed':
        return {
          ...base,
          diameter: 44,
          bends: [trio([1, 28, 0]), trio([-1, 34, 0], [1, 30, 0]), trio([1, 28, 0])],
        };
      case 'open':
        return { ...base, bends: [lesion(), lesion(), lesion()] };
      case 'plaque':
        return { ...base, focus: 0, diameter: 50, bends: [lesion(1, 56)] };
      case 'curves':
        return { ...base, stiff: 2, bends: [lesion(), lesion(), lesion()] };
      case 'downstream':
        return { ...base, diameter: 39, stiff: 2, bends: [lesion(), lesion(1, 42, 70), lesion()] };
      default:
        return {
          ...base,
          id: 'combined',
          bends: [lesion(1, 23, -23), lesion(-1, 54), lesion(1, 30, 25)],
        };
    }
  }
  function create(m, cfg) {
    const device = solve(m, cfg),
      guide = m.wire.path;
    const start = guide.find((p) => p.x >= 18).dist;
    const finish = m.wire.blocked ? m.wire.length : guide.find((p) => p.x >= m.W - 11).dist;
    const cross = !m.wire.blocked;
    return { m, device, cross, cfg, start, finish, wireEnd: cross ? 0.41 : 1, sheathStart: 0.49 };
  }
  // A moving tube encloses the wire. The exposed distal segment blends
  // continuously back to its original position with the distal tip retained.
  function loaded(m, device, front) {
    const head = sample(device.path, front),
      len = 120;
    let path = [];
    for (let i = 0; i < m.wire.path.length; i++) {
      const p = m.wire.path[i],
        q = device.path[i],
        t = clamp((p.s - head.s) / len, 0, 1);
      const d = clamp(mix(q.d, p.d, t * t * (3 - 2 * t)), p.lo, p.hi);
      if (d === p.d) path.push({ x: p.x, y: p.y, d, s: p.s });
      else if (d === q.d) path.push({ x: q.x, y: q.y, d, s: q.s });
      else path.push({ ...m.point(p.s, d), d, s: p.s });
    }
    return measure(path);
  }
  function frame(scene, progress) {
    const { m, device, cross, start, finish, wireEnd, sheathStart } = scene;
    const arrived = progress >= wireEnd,
      show = cross && progress > sheathStart,
      done = progress >= 1;
    const q = clamp((progress - sheathStart) / (1 - sheathStart), 0, 1);
    const feed = show ? mix(device.entry, device.end, q) : 0;
    const path = show ? loaded(m, device, feed) : m.wire.path;
    const wireAt = show
      ? path.find((p) => p.x >= m.W - 11).dist
      : mix(start, finish, Math.min(1, progress / wireEnd));
    const tip = show ? sample(device.path, feed) : sample(path, wireAt);
    return { arrived, show, done, q, feed, path, wireAt, tip, progress };
  }
  Object.assign(out, {
    solve,
    sample,
    station,
    measure,
    profile,
    preset,
    presetList,
    create,
    frame,
    lesion,
  });
})(typeof module !== 'undefined' ? module.exports : (window.Sheath = {}));
