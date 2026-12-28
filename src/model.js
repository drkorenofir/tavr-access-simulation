/* Koren Lab, illustrative 2-D contact model. Coordinates are drawing units.
   s is arc length from the first apex. The local normal changes continuously. The cross-sectional width scale is deliberately enlarged. */
(function (api) {
  'use strict';
  const RADIUS = 82,
    EXT = 246,
    TIP = 5.5,
    STEP = 732;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
    rad = Math.PI / 180;
  // A bend is a circular arc with two tangent extensions. Adjacent bends meet
  // along the common tangent. The sign of curvature reverses at each new apex.
  // s runs along the entire centerline, d is positive to screen-right when
  // looking downstream in the image (downward if the tangent is horizontal).
  function model(settings) {
    const { angle, flex } = settings,
      config = settings.bends || [settings],
      n = config.length;
    const half = 0.5 * angle * rad,
      radial = EXT / half,
      sn = Math.sin(half),
      cs = Math.cos(half);
    const h = radial * (1 - cs),
      w = radial * sn,
      rise = h + ((500 - w) * sn) / cs;
    const gap = STEP / 2 - EXT,
      halfPitch = w + gap * cs,
      amplitude = h + gap * sn;
    const W = n === 1 ? 1000 : Math.round(n * 2 * halfPitch + 192),
      H = [0, 550, 752, 804][n];
    const reverse = n === 1 && settings.originalBend === 2;
    const y0 =
      n === 1
        ? reverse
          ? H - (181 - (rise - 255) * 0.3)
          : 181 - (rise - 255) * 0.3
        : H / 2 - amplitude;
    const startX = W / 2 - halfPitch * (n - 1),
      stationEnd = EXT + (startX + 100 - w) / cs;
    const width = 137,
      limit = STEP / 2;
    const bends = config.map(({ side, position, height }, i) => {
      const turn = reverse || i % 2 ? -1 : 1,
        station = i * STEP;
      return {
        i,
        number: n === 1 ? settings.originalBend || 1 : i + 1,
        turn,
        station,
        x: startX + 2 * i * halfPitch,
        y: y0 + (turn < 0 && n > 1 ? 2 * amplitude : 0),
        center: station + position * 2.12,
        side,
        face: side * turn,
        height,
        position,
        size: side ? (2 * RADIUS * height) / 100 : 0,
      };
    });
    const deposits = [];
    for (const b of bends) {
      const entries = [config[b.i], ...(config[b.i].extra || [])];
      b.deposits = [];
      entries.forEach((q, slot) => {
        if (!q.side) return;
        const p = {
          id: q.label || deposits.length + 1,
          idx: deposits.length,
          slot,
          i: b.i,
          face: q.side * b.turn,
          side: q.side,
          position: q.position,
          center: b.station + q.position * 2.12,
          size: (2 * RADIUS * q.height) / 100,
          height: q.height,
          width: q.width || width,
        };
        deposits.push(p);
        b.deposits.push(p);
      });
    }
    const { center, size } = bends[0],
      hasPlaque = deposits.length > 0;
    function at(s) {
      return bends[clamp(Math.floor((s + limit) / STEP), 0, n - 1)];
    }
    function section(s) {
      const bend = at(s),
        local = s - bend.station,
        a = clamp(local / radial, -half, half),
        t = a * bend.turn,
        sn = Math.sin(t),
        cs = Math.cos(t),
        q = local - radial * a;
      return {
        x: bend.x + radial * sn * bend.turn + cs * q,
        y: bend.y + bend.turn * radial * (1 - cs) + sn * q,
        sn,
        cs,
        t,
        k: Math.abs(local) < EXT ? bend.turn / radial : 0,
        bend,
      };
    }
    function point(s, d = 0) {
      const p = section(s);
      return { x: p.x - d * p.sn, y: p.y + d * p.cs };
    }
    function project(x, y, target = {}) {
      let idx = 0;
      for (; idx < n - 1; idx++) {
        const aft = (x - bends[idx].x - halfPitch) * cs + (y - H / 2) * sn * bends[idx].turn;
        if (aft < 0) break;
      }
      const b = bends[idx],
        dx = x - b.x,
        yy = (y - b.y) * b.turn,
        dy = yy - radial;
      target.bend = b;
      if (Math.abs(dx) * cs <= -dy * sn) {
        target.s = b.station + Math.atan2(dx, -dy) * radial;
        target.d = b.turn * (radial - Math.sqrt(dx * dx + dy * dy));
      } else {
        const sign = dx > 0 ? 1 : -1,
          ax = dx - sign * w,
          ay = yy - h;
        target.s = b.station + sign * EXT + ax * cs + ay * sn * sign;
        target.d = b.turn * (ay * cs - ax * sn * sign);
      }
      return target;
    }
    function deposit(s, b = at(s)) {
      const u = (s - b.center) / (b.width || width);
      if (Math.abs(u) >= 1 || !b.face) return 0;
      const a = 0.5 + 0.5 * Math.cos(Math.PI * u);
      return (
        b.size * a * (1 + u * 0.105 - 0.041 * Math.sin(6.1 * u) ** 2 - 0.014 * Math.sin(14 * u) ** 2)
      );
    }
    // At a shared longitudinal position, take the innermost deposit on
    // each wall independently. Opposing plaques both reduce the lumen.
    function surface(s, sign, b = at(s)) {
      let dep = null,
        height = 0;
      for (const p of b.deposits) {
        if (p.face !== sign || Math.abs(s - p.center) >= p.width) continue;
        const h = deposit(s, p);
        if (h > height) {
          height = h;
          dep = p;
        }
      }
      return dep;
    }
    function bounds(s, plaque = true) {
      const b = at(s);
      let lo = -RADIUS,
        hi = RADIUS;
      if (plaque)
        for (const p of b.deposits) {
          if (Math.abs(s - p.center) >= p.width) continue;
          const depth = deposit(s, p);
          if (p.face < 0) lo = Math.max(lo, -RADIUS + depth);
          else hi = Math.min(hi, RADIUS - depth);
        }
      return { lo, hi };
    }
    const begin = -Math.ceil(stationEnd / 1.5) * 1.5,
      end = (n - 1) * STEP - begin,
      ds = 1.5;
    const offset = TIP + 0.8;
    function channel(plaque) {
      const rows = [];
      for (let s = begin; s < end + 0.1; s += ds) {
        const f = section(s),
          b = bounds(s, plaque),
          depth = 2 * RADIUS - b.hi + b.lo;
        let lo = b.lo + offset,
          hi = b.hi - offset;
        if (plaque && f.bend.deposits.some((p) => Math.abs(s - p.center) < p.width + 12)) {
          for (let j = -9; j <= 9; j += 0.6) {
            const v = bounds(s + j, plaque);
            const low = offset ** 2 - (j * (1 - f.k * v.lo)) ** 2,
              high = offset ** 2 - (j * (1 - f.k * v.hi)) ** 2;
            if (low > 0) lo = Math.max(lo, v.lo + Math.sqrt(low));
            if (high > 0) hi = Math.min(hi, v.hi - Math.sqrt(high));
          }
        }
        if (lo > hi) throw new RangeError('Overlapping plaques leave no open wire channel');
        rows.push({ ...f, s, lo, hi, depth });
      }
      return rows;
    }
    function advance(plaque) {
      const rows = channel(plaque),
        samples = [],
        events = [];
      let d = 0,
        beta = 0,
        hit = 0,
        source = null,
        blocked = false,
        oppositeAt = null;
      const relax = [70, 145, 213][flex],
        incidence = [34, 22, 16][flex] * rad;
      let previous = rows[0];
      // There is one propagated state. Neither offset nor angle is reset at a
      // junction. Each deposit can initiate a new opposite-wall encounter.
      for (let i = 0; i < rows.length; i++) {
        let row = rows[i],
          contact = null;
        if (i) {
          const factor = 1 - d * row.k;
          beta = beta * Math.exp(-ds / relax) - 0.26 * (row.t - previous.t) - ds * d * 0.000016;
          beta = clamp(beta, -1.1, 1.1);
          const free = d + ds * factor * Math.tan(beta);
          d = clamp(free, row.lo, row.hi);
          if (free < row.lo || free > row.hi) {
            const wall = free < row.lo ? -1 : 1,
              b = row.bend;
            const scale = 1 - row.k * d;
            const slope = wall < 0 ? (row.lo - previous.lo) / ds : (row.hi - previous.hi) / ds;
            const tangent = Math.atan2(slope, scale);
            const approach = Math.abs(tangent - beta);
            const lens = plaque && surface(row.s, wall, b);
            if (lens && deposit(row.s, lens) > 0.1) {
              contact = 'plaque';
              if (
                source !== lens &&
                !events.some((e) => e.type === 'plaque' && e.plaqueId === lens.id)
              ) {
                source = lens;
                if (!hit) hit = i;
                events.push({
                  idx: i,
                  type: 'plaque',
                  face: wall,
                  bend: b.i,
                  source: b.i,
                  plaqueId: lens.id,
                });
              }
            } else {
              contact = 'wall';
              if (source && wall === -source.face) {
                oppositeAt = i;
                blocked = approach > incidence;
                events.push({
                  idx: i,
                  type: blocked ? 'stop' : 'glide',
                  angle: approach / rad,
                  face: wall,
                  bend: b.i,
                  source: source.i,
                  plaqueId: source.id,
                });
                source = null;
              }
            }
            beta = tangent;
          }
        }
        samples.push({ s: row.s, d, original: d, contact, lo: row.lo, hi: row.hi, bend: row.bend.i });
        previous = row;
        if (blocked) break;
      }
      // Projected bending relaxation removes abrupt kinks while preserving contact,
      // the fixed entry and the tip. Repeated symmetric diffusion with a weak
      // tether to the forward solution keeps this illustrative path in the lumen.
      const N = samples.length;
      let vals = Float64Array.from(samples, (p) => p.d),
        scratch = vals.slice(0);
      for (let n = 0; n < 230; n++) {
        for (let i = 1; i < N - 1; i++) {
          const p = samples[i];
          const v =
            vals[i] + 0.44 * (vals[i - 1] + vals[i + 1] - 2 * vals[i]) + 0.0011 * (p.original - vals[i]);
          scratch[i] = clamp(v, p.lo, p.hi);
        }
        const sv = vals;
        vals = scratch;
        scratch = sv;
      }
      // Constrain the relaxed rod at the closest point of each contact patch.
      // This keeps its visible radius tangent to the same surface as the tip.
      const pins = new Map();
      for (const [j, ev] of events.entries()) {
        if (ev.type === 'plaque') {
          const bend = deposits.find((q) => q.id === ev.plaqueId),
            limit = Math.min(ev.idx + 30, N, events[j + 1]?.idx ?? N);
          let best = Infinity,
            anchor = ev.idx;
          for (let k = ev.idx; k < limit; k++) {
            const v = samples[k],
              gap = ev.face === 1 ? v.hi - vals[k] : vals[k] - v.lo;
            if (gap < best && v.s <= bend.center) {
              best = gap;
              anchor = k;
            }
          }
          ev.idx = anchor;
          if (!j) hit = anchor;
        }
        const anchor = samples[ev.idx];
        pins.set(ev.idx, ev.face === 1 ? anchor.hi : anchor.lo);
      }
      if (events.length)
        for (let k = 0; k < 150; k++) {
          for (let i = 1; i < N - 1; i++) {
            let p = samples[i];
            scratch[i] = clamp(vals[i] + 0.43 * (vals[i - 1] + vals[i + 1] - 2 * vals[i]), p.lo, p.hi);
          }
          pins.forEach((v, i) => (scratch[i] = v));
          const sv = vals;
          vals = scratch;
          scratch = sv;
        }
      let distance = 0;
      for (let i = 0; i < N; i++) {
        const p = samples[i],
          r = rows[i];
        p.d = vals[i];
        p.x = r.x - r.sn * p.d;
        p.y = r.y + r.cs * p.d;
        if (i) distance += Math.hypot(p.x - samples[i - 1].x, p.y - samples[i - 1].y);
        p.dist = distance;
      }
      for (const ev of events) {
        const p = samples[ev.idx];
        ev.s = p.s;
        ev.x = p.x;
        ev.y = p.y;
        ev.dist = p.dist;
      }
      return { path: samples, events, length: distance, hit, oppositeAt, blocked };
    }
    let wire = advance(hasPlaque),
      clear = hasPlaque ? advance(false) : wire;
    return {
      settings,
      bends,
      deposits,
      surface,
      at,
      hasPlaque,
      section,
      point,
      project,
      deposit,
      bounds,
      wire,
      clear,
      center,
      width,
      size,
      half,
      radial,
      y0,
      sn,
      cs,
      h,
      w,
      begin,
      end,
      ds,
      R: RADIUS,
      tip: TIP,
      W,
      H,
    };
  }
  api.make = model;
})(typeof module !== 'undefined' ? module.exports : (window.Artery = {}));
