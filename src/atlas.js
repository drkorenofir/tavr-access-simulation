/* Coordinated point inspector. All numerics and exports share the same
   sampled trace. There is no extrapolated device path beyond a stop. */
(function (api) {
  'use strict';
  const T = window.Trajectory,
    $ = (id) => document.getElementById(id);
  const set = (id, val) => {
    if ($(id).textContent !== val) $(id).textContent = val;
  };
  const deg = (x) => (x == null ? '—' : (Math.abs(x) < 0.05 ? 0 : x).toFixed(1) + '°');
  const sign = (x) => (x >= 0.05 ? '+' : '') + deg(x);
  const margin = (x) =>
    x > 0 && x < 0.0005 ? '<0.05%' : (Math.abs(x) < 0.00005 ? 0 : x * 100).toFixed(2) + '%';
  const fmt = (x) => x.toFixed(2) + ' D',
    clamp = (x, l, h) => Math.max(l, Math.min(h, x));
  const dot = (x, y, r, fill, stroke, w = 1) =>
    '<circle cx="' +
    x +
    '" cy="' +
    y +
    '" r="' +
    r +
    '" fill="' +
    fill +
    '" stroke="' +
    stroke +
    '" stroke-width="' +
    w +
    '"/>';
  const line = (x, y, a, b, color, width, extra = '') =>
    '<path d="M' +
    x +
    ' ' +
    y +
    'L' +
    a +
    ' ' +
    b +
    '" stroke="' +
    color +
    '" stroke-width="' +
    width +
    '" fill="none" ' +
    extra +
    '/>';
  const label = (x, y, msg, color, size = 12, anchor = 'middle') =>
    '<text x="' +
    x +
    '" y="' +
    y +
    '" font-size="' +
    size +
    '" fill="' +
    color +
    '" text-anchor="' +
    anchor +
    '" font-weight="650">' +
    msg +
    '</text>';
  const gold = '#ffd58a',
    cyan = '#6de7ff',
    mint = '#7cf0cd',
    ink = '#092a39';
  let a,
    s,
    seek,
    current,
    phase,
    graph,
    project = true,
    drag = false;
  function init(scene, fn) {
    s = scene;
    seek = fn;
    a = T.analyze(s);
    current = null;
    $('traceSheath').disabled = !a.sheath.length;
    $('download').disabled = false;

    plot();
    table();
    return a;
  }
  function plot() {
    const svg = $('profile'),
      W = Math.max(215, $('lines').clientWidth),
      H = 147;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    const w = W - 2,
      x = (r) => 1 + r.location * w,
      X = (v) => 1 + ((v - a.start) / (a.end - a.start)) * w;
    const peak = Math.max(...a.wire.concat(a.sheath).map((o) => Math.abs(o.shift)));
    const max = Math.max(10, Math.ceil(peak / 10) * 10);
    const y = (r, k) => (k ? 122 - r.gap * 85 : 47 - (r.shift * 27) / max);
    graph = { y, max };
    let art = '';
    const mini = W < 470;
    for (const p of s.m.deposits) {
      const dx = X(p.center),
        l = X(p.center - p.width),
        r = X(p.center + p.width);
      art +=
        '<rect x="' +
        l +
        '" y="17" width="' +
        (r - l) +
        '" height="105" fill="#ffc75a" opacity=".072"/>';
    }
    const packed = [];
    for (const p of [...s.m.deposits].sort((p, q) => p.center - q.center)) {
      const cx = X(p.center);
      if (packed.length && cx - packed.at(-1).x < (mini ? 20 : 30)) packed.at(-1).names += '/' + p.id;
      else packed.push({ x: cx, names: 'P' + p.id });
    }
    for (const p of packed) art += label(p.x, 12, p.names, gold, mini ? 9 : 11);
    for (const v of [0, 0.25, 0.5, 0.75, 1]) {
      const col = 1 + v * w;
      art += line(col, 17, col, 123, '#c5ece436', 1, 'stroke-dasharray="2 4"');
      art += label(
        col,
        141,
        Math.round(v * 100) + '%',
        '#b4d1d9',
        mini ? 9 : 11,
        v === 0 ? 'start' : v === 1 ? 'end' : 'middle'
      );
    }
    for (const y1 of [20, 47, 74, 80, 122])
      art += line(0, y1, W, y1, y1 === 47 || y1 === 122 ? '#d6eff161' : '#d6eff11c', 1);
    for (const [rows, col] of [
      [a.wire, '#bee4ff'],
      [a.sheath, mint],
    ]) {
      if (!rows.length) continue;
      for (let k = 0; k < 2; k++) {
        let path = '';
        for (let j = 0; j < rows.length; j++) {
          const row = rows[j];
          path += (j ? 'L' : 'M') + x(row).toFixed(2) + ' ' + y(row, k).toFixed(2);
        }
        art +=
          '<path d="' +
          path +
          '" stroke="' +
          col +
          '" fill="none" stroke-width="' +
          (rows === a.wire ? 1.6 : 2.2) +
          '" stroke-linejoin="round" ' +
          (rows === a.wire ? 'stroke-dasharray="4 2"' : '') +
          '/>';
      }
    }
    const stop = s.cross ? s.device.contact && a.sheath.at(-1) : a.wire.at(-1);
    if (stop) {
      art += line(x(stop), 16, x(stop), 124, gold, 1.5, 'stroke-dasharray="3 4"');
      art += dot(x(stop), y(stop, 1), 4, gold, ink, 1);
    }
    $('axisScale').textContent = '±' + max + '°';
    svg.innerHTML = art;
    if (current) marker();
  }
  function marker() {
    const r = $('ruler');
    r.style.left = clamp(current.location * 100, 0, 100) + '%';
    r.firstElementChild.style.top = graph.y(current, 0) + 'px';
    r.lastElementChild.style.top = graph.y(current, 1) + 'px';
    r.style.setProperty('--cursor', phase === 'wire' ? '#d4eaff' : mint);
    $('lines').setAttribute('aria-valuenow', (current.location * 100).toFixed(2));
    $('lines').setAttribute(
      'aria-valuetext',
      (phase === 'wire' ? 'Guidewire' : a.name) +
        ', ' +
        fmt(current.along) +
        ', shift ' +
        sign(current.shift) +
        ', margin ' +
        margin(current.gap) +
        ' of D'
    );
  }
  function table() {
    const data = a.observations;
    document.querySelector('.inventory').hidden = !data.length;
    set(
      'plaqueHead',
      data.length +
        (data.length > 1 ? ' plaques' : ' plaque') +
        ' across ' +
        s.m.bends.length +
        (s.m.bends.length === 1 ? ' bend' : ' bends')
    );
    $('lesions').innerHTML = data
      .map((o, k) => {
        const cell = (r, key) =>
          r
            ? '<button data-index="' +
              k +
              '" data-key="' +
              key +
              '" aria-label="Inspect P' +
              o.p.id +
              ' ' +
              key +
              '">' +
              (key === 'min' ? margin(r.gap) : sign(r.shift)) +
              '</button>'
            : '—';
        return (
          '<tr><th><b>P' +
          o.p.id +
          '</b> Bend ' +
          s.m.bends[o.p.i].number +
          '</th><td>' +
          (o.p.side === 1 ? 'Inner' : 'Outer') +
          '</td><td>' +
          o.p.height +
          '%</td><td>' +
          cell(o.wire, 'wire') +
          '</td><td>' +
          cell(o.sheath, 'sheath') +
          '</td><td>' +
          cell(o.min, 'min') +
          '</td><td>' +
          (o.touched
            ? '<strong>Contact</strong>'
            : !o.sheath
              ? 'Unreached'
              : a.sheath.at(-1).s < o.p.center + o.p.width
                ? 'Partial'
                : 'Passed') +
          '</td><td class="loadCell" data-metric="pressure">—</td><td class="loadCell" data-metric="bend">—</td></tr>'
        );
      })
      .join('');
  }
  function dial(r) {
    const ox = 129,
      oy = 84;
    let d = '';
    for (const radius of [30, 58, 76]) d += dot(ox, oy, radius, 'none', '#c8dbdc', 1);
    for (let j = 0; j < 360; j += 10) {
      const t = (Math.PI * j) / 180,
        a = 76,
        b = j % 30 ? 71 : 65;
      d += line(
        ox + a * Math.cos(t),
        oy + a * Math.sin(t),
        ox + b * Math.cos(t),
        oy + b * Math.sin(t),
        '#97b7bc',
        1
      );
    }
    d +=
      line(6, oy, 253, oy, '#b6ccce', 1, 'stroke-dasharray="3 3"') + line(ox, 4, ox, 160, '#b6ccce', 1);
    const pt = (t, k) => [ox + Math.cos(t) * k, oy + Math.sin(t) * k];
    const arrow = (t, k, color, w, attr = '') => line(ox, oy, ...pt(t, k), color, w, attr);
    d +=
      arrow(r.axis, -90, '#79959d', 1.6, 'stroke-dasharray="3 3"') +
      arrow(r.axis, 89, '#79959d', 2.5, 'stroke-dasharray="3 3"');
    d +=
      '<path d="M' +
      ox +
      ' ' +
      oy +
      'L' +
      pt(r.ref, 60).join(' ') +
      ' A60 60 0 0 ' +
      (r.shift >= 0 ? 1 : 0) +
      ' ' +
      pt(r.t, 60).join(' ') +
      'Z" fill="#f5c15e69"/>';
    d += arrow(r.ref, 82, '#326dba', 3, 'stroke-dasharray="5 3"') + arrow(r.t, 91, '#037567', 3.5);
    const tip = pt(r.t, 97);
    d +=
      '<path d="M' +
      tip.join(' ') +
      'L' +
      pt(r.t + 0.077, 81).join(' ') +
      'L' +
      pt(r.t - 0.077, 81).join(' ') +
      'Z" fill="#037567"/>';
    d +=
      dot(ox, oy, 5, ink, 'white', 2) +
      label(238, 78, '0°', '#4d6a75') +
      label(21, 78, '180°', '#4d6a75', 11);
    $('dial').innerHTML = d;
  }
  function overlay(r, box) {
    const svg = $('vector'),
      W = 1000,
      H = (s.m.H * 1000) / s.m.W;
    svg.setAttribute('viewBox', '0 0 1000 ' + H);
    svg.style.display = project ? 'block' : 'none';
    if (!project) return;
    const scale = 1000 / box.w,
      x = (r.x - box.x) * scale,
      y = (r.y - box.y) * scale;
    const q = r.proj,
      x1 = (q.x - box.x) * scale,
      y1 = (q.y - box.y) * scale;
    const lens = clamp(1050 / $('stage').clientWidth, 1, 1.65);
    const w = clamp(r.proj.dist * scale * a.D, 50, 146);
    const u = x + w * Math.cos(r.ref),
      v = y + w * Math.sin(r.ref);
    const ref = 'stroke-dasharray="5 5" stroke-linecap="round"',
      dir = 'stroke-dasharray="8 5" stroke-linecap="round"';
    let art = '';
    art += line(x, y, u, v, '#092637ad', 5 * lens, ref) + line(x, y, u, v, '#93aaff', 2.6 * lens, ref);
    art += line(x, y, x1, y1, '#061c2dc4', 6 * lens, dir) + line(x, y, x1, y1, cyan, 3 * lens, dir);
    if (q.hit) {
      const k = 6 * lens;
      art +=
        '<path d="M' +
        x1 +
        ' ' +
        (y1 - k) +
        'l' +
        k +
        ' ' +
        k +
        ' -' +
        k +
        ' ' +
        k +
        ' -' +
        k +
        ' -' +
        k +
        'Z" stroke="#082b41" stroke-width="2" fill="#80f5ff"/>';
    }
    art += dot(x, y, 4.6 * lens, cyan, ink, 1.6 * lens);
    svg.innerHTML = art;
  }
  function update(f, box) {
    const q = T.cursor(a, s, f),
      r = q.r,
      e = r.proj;
    overlay(r, box);
    if (current === r && phase === q.phase) return;
    current = r;
    phase = q.phase;
    const isWire = phase === 'wire',
      device = isWire ? 'Wire' : a.name;
    $('traceWire').setAttribute('aria-pressed', String(isWire));
    $('traceSheath').setAttribute('aria-pressed', String(!isWire));
    marker();
    dial(r);
    set('pointNow', device + '  ·  Bend ' + r.number + '  ·  ' + fmt(r.along));
    set('gapNow', margin(r.gap));
    set('shiftOut', sign(r.shift));
    set('angleNow', sign(r.offset));
    set('hitOut', fmt(e.dist));
    set('hitWhere', e.hit ? e.target : e.target === 'Exit' ? 'To exit' : 'No hit within 2 D');
    set('nearest', 'of D to ' + r.near.target.toLowerCase().replace(/^p/, 'P'));
    set('station', device + '  /  ' + fmt(r.along) + '  /  Bend ' + r.number);
    set(
      'targetNote',
      e.hit
        ? 'Projection to ' + (e.target.startsWith('P') ? e.target : e.target.toLowerCase())
        : e.target === 'Exit'
          ? 'Projection exits the view'
          : 'No intersection within 2 D'
    );
    set('headingNow', sign(r.heading));
    set('tangentNow', sign((r.axis * 180) / Math.PI));
    set('refNow', sign((r.ref * 180) / Math.PI));
    set('incidence', deg(e.angle));
    set(
      'explainRay',
      e.hit
        ? 'The straight ray intersects ' +
            (e.target.startsWith('P') ? 'plaque ' + e.target : 'the ' + e.target.toLowerCase()) +
            ' after ' +
            fmt(e.dist) +
            '. ' +
            (r.contact
              ? 'The device has already stopped at the gold ring.'
              : 'The device can turn before reaching this point.')
        : 'The straight ray reaches ' +
            (e.target === 'Exit' ? 'the image edge' : 'two lumen diameters') +
            ' without intersecting a visible boundary.'
    );
    set('widthNow', fmt(r.width));
    set('odNow', r.ratio.toFixed(2) + '×');
    set('surfaceNow', r.near.target);
    const near = r.near.target.startsWith('P')
      ? 'plaque ' + r.near.target
      : 'the ' + r.near.target.toLowerCase();
    const stop = r.contact || (isWire && f.done && !s.cross);
    set(
      'wallState',
      (stop
        ? 'The ' + device.toLowerCase() + ' stops against ' + near + '. '
        : 'The ' +
          device.toLowerCase() +
          ' has ' +
          margin(r.gap) +
          ' of D clearance to ' +
          near +
          '. ') +
        (r.ratio > 1
          ? 'The nominal sheath is wider than the opening here.'
          : 'The nominal sheath diameter is ' + (r.ratio * 100).toFixed(1) + '% of the local opening.')
    );
  }
  function pick(which, r) {
    if (!r) return;
    seek(T.phaseAt(a, s, which, r));
  }
  function toStation(v, which = phase) {
    let rows = a[which];
    if (!rows.length) return;
    if (v > rows.at(-1).s && which === 'sheath') {
      which = 'wire';
      rows = a.wire;
    }
    pick(which, rows[T.nearest(rows, v)]);
  }
  function point(e) {
    const box = $('lines').getBoundingClientRect();
    toStation(
      a.start + clamp((e.clientX - box.left) / box.width, 0, 1) * (a.end - a.start),
      drag || phase
    );
  }
  $('lines').onpointerdown = (e) => {
    if (!a) return;
    $('lines').setPointerCapture(e.pointerId);
    drag = phase;
    point(e);
  };
  $('lines').onpointermove = (e) => {
    if (drag) point(e);
  };
  $('lines').onlostpointercapture = () => {
    drag = false;
  };
  $('lines').onkeydown = (e) => {
    if (!current) return;
    const rows = a[phase],
      i = T.nearest(rows, current.s);
    const map = {
      ArrowRight: i + 1,
      ArrowLeft: i - 1,
      PageUp: i + 20,
      PageDown: i - 20,
      Home: 0,
      End: rows.length - 1,
    };
    if (!Object.hasOwn(map, e.key)) return;
    e.preventDefault();
    pick(phase, rows[clamp(map[e.key], 0, rows.length - 1)]);
  };
  $('traceWire').onclick = () => {
    if (current) toStation(current.s, 'wire');
  };
  $('traceSheath').onclick = () => {
    if (current && a.sheath.length) toStation(Math.min(current.s, a.sheath.at(-1).s), 'sheath');
  };
  $('vectors').onclick = () => {
    project = !project;
    $('vectors').setAttribute('aria-pressed', String(project));
    $('vector').style.display = project ? 'block' : 'none';
    $('keyRef').hidden = !project;
    if (project && current) pick(phase, current);
  };
  $('lesions').onclick = (e) => {
    const el = e.target.closest('button[data-index]');
    if (!el || !a) return;
    const key = el.dataset.key;
    pick(key === 'wire' ? 'wire' : 'sheath', a.observations[+el.dataset.index][key]);
    $('viewer').scrollIntoView({ block: 'start' });
  };
  $('download').onclick = () => {
    const url = URL.createObjectURL(new Blob([T.csv(a, s)], { type: 'text/csv;charset=utf-8' }));
    const el = document.createElement('a');
    el.download = 'TAVR_' + s.cfg.id + '_trajectory.csv';
    el.href = url;
    el.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
  new ResizeObserver(() => {
    if (a) plot();
  }).observe($('lines'));
  Object.assign(api, { init, update });
})((window.Atlas = {}));
