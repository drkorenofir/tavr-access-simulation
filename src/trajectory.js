/* Pointwise geometry only. No stress, force, failure threshold or outcome model.
   All lengths are in original lumen diameters D. Positive rotation is clockwise
   on the screen. The plate at the first contact can trail the leading tip. */
(function (api) {
  'use strict';
  const M = typeof module !== 'undefined' ? require('./sheath-model') : window.Sheath;
  const make = typeof module !== 'undefined' ? require('./model').make : window.Artery.make;
  const rad = 180 / Math.PI,
    clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const delta = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b)) * rad;
  function nearest(path, s) {
    let a = 0,
      b = path.length - 1;
    while (b - a > 1) {
      const k = (a + b) >> 1;
      if (path[k].s < s) a = k;
      else b = k;
    }
    return Math.abs(path[a].s - s) < Math.abs(path[b].s - s) ? a : b;
  }
  function direction(path, i) {
    const a = path[Math.max(0, i - 1)],
      b = path[Math.min(path.length - 1, i + 1)];
    return Math.atan2(b.y - a.y, b.x - a.x);
  }
  function atLength(path, l) {
    const a = M.sample(path, l),
      p = path[a.idx],
      v = path[a.idx + 1];
    return {
      ...a,
      dist: l,
      heading:
        Math.abs(p.dist - l) < 0.001
          ? direction(path, a.idx)
          : Math.abs(v.dist - l) < 0.001
            ? direction(path, a.idx + 1)
            : Math.atan2(v.y - p.y, v.x - p.x),
    };
  }
  function ray(m, p, heading) {
    const D = m.R * 2,
      ux = Math.cos(heading),
      uy = Math.sin(heading),
      uv = {};
    const cap = Math.min(
      2 * D,
      ux > 0 ? (m.W - p.x) / ux : ux < 0 ? -p.x / ux : Infinity,
      uy > 0 ? (m.H - p.y) / uy : uy < 0 ? -p.y / uy : Infinity
    );
    function signed(t) {
      m.project(p.x + ux * t, p.y + uy * t, uv);
      const b = m.bounds(uv.s);
      return Math.min(uv.d - b.lo, b.hi - uv.d);
    }
    let stop = Math.max(0, cap),
      hit = false;
    // Trace the centre ray in increments of one geometry sample. Refine the
    // first signed crossing by bisection against the continuous lumen surface.
    for (let a = 0; a < cap; a += m.ds) {
      let b = Math.min(cap, a + m.ds);
      if (signed(b) > 0) continue;
      let l = a;
      for (let k = 0; k < 13; k++) {
        const mid = (l + b) / 2;
        if (signed(mid) > 0) l = mid;
        else b = mid;
      }
      stop = (l + b) / 2;
      hit = true;
      break;
    }
    const x = p.x + ux * stop,
      y = p.y + uy * stop;
    if (!hit)
      return {
        x,
        y,
        dist: stop / D,
        hit: false,
        target: cap < 2 * D - 0.001 ? 'Exit' : 'Clear to 2D',
        angle: null,
      };
    signed(stop);
    const b = m.bounds(uv.s),
      side = uv.d - b.lo < b.hi - uv.d ? -1 : 1;
    const boundary = (s) => m.point(s, m.bounds(s)[side === 1 ? 'hi' : 'lo']);
    const l = boundary(uv.s - 0.15),
      r = boundary(uv.s + 0.15);
    const a = Math.abs(delta(heading, Math.atan2(r.y - l.y, r.x - l.x)));
    const dep = m.surface(uv.s, side);
    return {
      x,
      y,
      hit: true,
      dist: stop / D,
      s: uv.s,
      angle: Math.min(a, 180 - a),
      side,
      target: dep ? 'P' + dep.id : side === uv.bend.turn ? 'Inner wall' : 'Outer wall',
    };
  }
  function edges(m, p, heading, radius) {
    const nx = -Math.sin(heading),
      ny = Math.cos(heading),
      uv = {};
    let min = Infinity,
      near;
    for (const side of [-1, 1]) {
      const x = p.x + nx * radius * side,
        y = p.y + ny * radius * side;
      m.project(x, y, uv);
      const b = m.bounds(uv.s),
        a = uv.d - b.lo,
        z = b.hi - uv.d;
      if (Math.min(a, z) < min) {
        min = Math.min(a, z);
        const sign = a < z ? -1 : 1,
          lens = m.surface(uv.s, sign);
        near = {
          x,
          y,
          side: sign,
          target: lens ? 'P' + lens.id : sign === uv.bend.turn ? 'Inner wall' : 'Outer wall',
        };
      }
    }
    return { gap: min / (m.R * 2), near };
  }
  function analyze(scene) {
    const { m, cfg, device } = scene,
      D = m.R * 2;
    const bare = cfg.bends.map((b) => ({ ...b, side: 0, extra: [] }));
    const clean = m.hasPlaque ? make({ ...cfg, bends: bare }) : m;
    const bareSheath = scene.cross ? (m.hasPlaque ? M.solve(clean, cfg) : device) : null;
    // Extend the coordinate range to both edges, including beyond an arrest.
    const axis = (t) => {
      let a = m.begin,
        b = m.end;
      for (let i = 0; i < 28; i++) {
        const s = (a + b) / 2;
        if (m.section(s).x < t) a = s;
        else b = s;
      }
      return (a + b) / 2;
    };
    const start = axis(0),
      end = axis(m.W);
    function row(p, t, ref, radius) {
      const pos = m.section(p.s),
        g = m.bounds(p.s),
        info = edges(m, p, t, radius);
      const refAngle = m.hasPlaque ? direction(ref, nearest(ref, p.s)) : t;
      const e = ray(m, p, t),
        width = (g.hi - g.lo) / D;
      const ids = pos.bend.deposits.filter((b) => Math.abs(p.s - b.center) < b.width).map((b) => b.id);
      return {
        x: p.x,
        y: p.y,
        s: p.s,
        dist: p.dist,
        d: p.d,
        axis: pos.t,
        t,
        ref: refAngle,
        bend: pos.bend.i,
        number: pos.bend.number,
        offset: delta(t, pos.t),
        shift: delta(t, refAngle),
        heading: t * rad,
        proj: e,
        width,
        ratio: (cfg.diameter * 0.01) / width,
        gap: info.gap,
        near: info.near,
        ids,
        radius,
        location: (p.s - start) / (end - start),
        along: (p.s - start) / D,
      };
    }
    function data(path, ref, lo, hi, radius) {
      const pts = [];
      for (let i = 0; i < path.length; i++) {
        const p = path[i];
        if (p.dist < lo - 0.0001 || p.dist >= hi - 0.0001) continue;
        pts.push(row(p, direction(path, i), ref, radius));
      }
      const final = atLength(path, hi);
      pts.push(row(final, final.heading, ref, radius));
      return pts;
    }
    const wire = data(m.wire.path, clean.wire.path, scene.start, scene.finish, m.tip);
    const back = scene.cross ? (device.contact?.back ?? device.shape.lead) : 0;
    let sheath = [];
    if (scene.cross) {
      const hi = device.end - back;
      sheath = data(
        device.path,
        bareSheath.path,
        Math.min(hi, device.entry),
        hi,
        device.shape.width(back)
      );
      if (device.contact) {
        const r = sheath.at(-1);
        r.contact = device.contact;
        if (Math.abs(r.gap) < 0.0001) r.gap = 0;
      }
    }
    const observations = m.deposits.map((p) => {
      const range = (rows) => rows.filter((r) => Math.abs(r.s - p.center) <= p.width);
      const w = range(wire),
        h = range(sheath);
      const peak = (rows) =>
        rows.reduce((a, r) => (!a || Math.abs(r.shift) > Math.abs(a.shift) ? r : a), null);
      const worst = (rows) => rows.reduce((a, r) => (!a || r.gap < a.gap ? r : a), null);
      const at = m.bounds(p.center);
      return {
        p,
        wire: peak(w),
        sheath: peak(h),
        min: worst(h),
        width: (at.hi - at.lo) / D,
        touched: device.contact?.plaqueId === p.id,
      };
    });
    const name = scene.cross && back < device.shape.lead - device.shape.lip ? 'Dilator' : 'Sheath rim';
    return { D, start, end, wire, sheath, name, back, observations };
  }
  function cursor(a, scene, f) {
    const phase = f.show ? 'sheath' : 'wire',
      rows = a[phase];
    if (f.done) return { phase, r: rows.at(-1) };
    const path = f.show ? scene.device.path : scene.m.wire.path;
    const length = f.show ? f.feed - a.back : f.wireAt;
    const s = M.sample(path, Math.max(0, length)).s;
    return { phase, r: rows[nearest(rows, s)] };
  }
  function phaseAt(a, scene, phase, r) {
    if (phase === 'wire')
      return clamp((r.dist - scene.start) / (scene.finish - scene.start), 0, 1) * scene.wireEnd;
    const d = scene.device;
    return (
      scene.sheathStart +
      clamp((r.dist + a.back - d.entry) / (d.end - d.entry), 0, 1) * (1 - scene.sheathStart)
    );
  }
  function csv(a, scene) {
    const n = (x) => (x == null ? '' : Number(x.toFixed(5)));
    const lines = [
      'trace,centerline_station_D,centerline_fraction,bend,plaque_ids,heading_deg,axis_deg,offset_deg,plaque_free_heading_deg,plaque_shift_deg,projection_target,ray_length_D,incidence_deg,clear_width_D,nominal_sheath_OD_over_width,section_diameter_D,edge_margin_D,nearest_boundary,first_obstruction,clinical_rupture_probability',
    ];
    for (const track of ['wire', 'sheath'])
      for (const r of a[track]) {
        const q = r.proj;
        lines.push(
          [
            track === 'wire' ? 'Guidewire' : a.name,
            n(r.along),
            n(r.location),
            r.number,
            r.ids.map((i) => 'P' + i).join('|'),
            n(r.heading),
            n(r.axis * rad),
            n(r.offset),
            n(r.ref * rad),
            n(r.shift),
            q.target,
            n(q.dist),
            n(q.angle),
            n(r.width),
            n(r.ratio),
            n((r.radius * 2) / a.D),
            n(r.gap),
            r.near.target,
            r.contact
              ? r.near.target
              : track === 'wire' && !scene.cross && r === a.wire.at(-1)
                ? 'Wire stop'
                : '',
            'Not estimable',
          ].join(',')
        );
      }
    return lines.join('\r\n') + '\r\n';
  }
  Object.assign(api, { analyze, cursor, phaseAt, nearest, ray, delta, csv });
})(typeof module !== 'undefined' ? module.exports : (window.Trajectory = {}));
