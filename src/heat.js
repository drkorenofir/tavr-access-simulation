(function (api) {
  'use strict';
  const L = window.WallLoads,
    H = window.HeatArt,
    $ = (id) => document.getElementById(id);
  const all = (s) => Array.from(document.querySelectorAll(s));
  const set = (e, t) => {
    if (e.textContent !== t) e.textContent = t;
  };
  const names = { pressure: 'Pressure', bend: 'Bending' };
  const query = new URLSearchParams(location.search);
  let metric = ['bend', 'off'].includes(query.get('map')) ? query.get('map') : 'pressure';
  let history = query.get('time') !== 'current';
  let scene,
    trace,
    seek,
    redraw,
    data,
    snap,
    bounds,
    worker,
    timer,
    error = false;
  let lesions = {},
    cache = '',
    hover = null,
    focus = false,
    selection = null;
  function focusPeak(want) {
    focus = want;
    $('zoomPeak').setAttribute('aria-pressed', String(want));
    cache = '';
  }
  $('zoomPeak').onclick = () => {
    const want = !focus;
    if (want && $('magnify').getAttribute('aria-pressed') === 'true') $('magnify').click();
    focusPeak(want);
    redraw?.();
  };
  $('magnify').addEventListener('click', () => focusPeak(false));
  function camera(box, snap) {
    if (!focus || !snap?.high) return box;
    const { W, H } = scene.m,
      mag = W > 1800 ? 2.7 : 2.0,
      w = W / mag,
      h = H / mag;
    return {
      x: Math.max(0, Math.min(W - w, snap.high.x - w / 2)),
      y: Math.max(0, Math.min(H - h, snap.high.y - h / 2)),
      w,
      h,
    };
  }
  function switches() {
    selection = null;
    cache = '';
    if (metric === 'off') focusPeak(false);
    for (const b of all('[data-map]')) b.setAttribute('aria-pressed', b.dataset.map === metric);
    for (const b of all('[data-hist]')) b.setAttribute('aria-pressed', +b.dataset.hist === +history);
    $('history').hidden = $('heatScale').hidden = $('heatFoot').hidden = metric === 'off';
    $('heatTip').hidden = true;
  }
  for (const b of all('[data-map]'))
    b.onclick = () => {
      metric = b.dataset.map;
      switches();
      redraw?.();
    };
  for (const b of all('[data-hist]'))
    b.onclick = () => {
      history = !!+b.dataset.hist;
      switches();
      redraw?.();
    };
  function peakAt(key, t, j = -1) {
    if (!data || t < 0) return;
    metric = key;
    history = false;
    focusPeak(false);
    switches();
    if (j >= 0) selection = { t, j };
    seek(scene.sheathStart + (1 - scene.sheathStart) * (t / data.count));
  }
  for (const b of all('[data-jump]'))
    b.onclick = () => {
      const key = b.dataset.jump,
        p = L.peakSite(data, key);
      if (p) peakAt(key, p.t);
    };
  $('lesions').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-peak]');
    if (b) peakAt(b.dataset.peak, +b.dataset.t, +b.dataset.j);
  });
  $('loadCsv').onclick = () => {
    if (!data) return;
    const url = URL.createObjectURL(new Blob([L.csv(data)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.download = 'TAVR_' + scene.cfg.id + '_wall_peaks.csv';
    a.href = url;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };
  function number(v) {
    return v === 0 ? '0' : v < 0.005 ? '<0.01' : v < 1 && v >= 0.995 ? '>0.99' : v.toFixed(2);
  }
  function perPlaque(frame) {
    const out = {};
    if (!frame) return out;
    const { row, values, high, max } = frame;
    for (let j = 0; j < values.length; j++) {
      const p = data.nodes[j >> 1].walls[j & 1];
      if (!p.plaque || (!Number.isFinite(row.gap[j]) && !values[j])) continue;
      const v = max ? values[j] / max : 0,
        best = out[p.plaque];
      if (best && best.v >= v) continue;
      out[p.plaque] = { v, j };
    }
    for (const p of Object.values(out)) {
      p.peak = p.j === high?.j;
      p.label = number(p.v);
      p.color = H.color(p.v);
    }
    return out;
  }
  function fullRun() {
    $('loadCsv').disabled = !data;
    const noData = !scene.cross
      ? 'Wire stopped before sheath entry'
      : error
        ? 'Calculation unavailable'
        : 'Calculating…';
    set($('resolution'), data ? data.count + 1 + ' insertion positions · Both walls' : noData);
    const rows = all('#lesions tr');
    for (const key of ['pressure', 'bend']) {
      const p = L.peakSite(data, key),
        b = document.querySelector('[data-jump="' + key + '"]');
      b.disabled = !p;
      const location = $(key === 'pressure' ? 'locPressure' : 'locBend');
      location.replaceChildren();
      if (!p) location.textContent = data ? 'No response in the sampled region' : noData;
      else {
        const strong = document.createElement('strong');
        strong.textContent = L.place(p);
        location.append(
          strong,
          document.createElement('br'),
          p.station.toFixed(2) + ' D · ' + (100 * p.q).toFixed(1) + '% of advance'
        );
      }
      const values = perPlaque(L.sample(data, { show: true, q: 1 }, key, true));
      rows.forEach((r, i) => {
        const id = trace.observations[i].p.id,
          m = values[id],
          cell = r.querySelector('[data-metric="' + key + '"]');
        if (!m) {
          cell.textContent = '—';
          return;
        }
        const t = data.peak[key][m.j];
        const el = document.createElement(t < 0 ? 'span' : 'button');
        el.className = 'heatValue';
        el.style.setProperty('--heat', m.color);
        el.textContent = m.label;
        if (t >= 0) {
          el.dataset.t = t;
          el.dataset.j = m.j;
          el.dataset.peak = key;
          el.setAttribute(
            'aria-label',
            'View P' + id + ' peak ' + names[key].toLowerCase() + ' ' + m.label
          );
          el.title = 'Jump to ' + ((100 * t) / data.count).toFixed(1) + '% of sheath advance';
        }
        cell.replaceChildren(el);
      });
    }
  }
  function init(s, a, paint, go, fast) {
    clearTimeout(timer);
    worker?.terminate();
    worker = null;
    scene = s;
    trace = a;
    seek = go;
    redraw = paint;
    cache = '';
    hover = null;
    focusPeak(false);
    data = snap = null;
    error = false;
    lesions = {};
    switches();
    fullRun();
    if (!scene.cross) return;
    function ready(result) {
      if (scene !== s) return;
      data = result;
      if (data) data.scene = s;
      cache = '';
      fullRun();
      redraw();
    }
    function fallback() {
      if (scene !== s) return;
      worker?.terminate();
      worker = null;
      try {
        ready(L.compute(s, a.start));
      } catch (e) {
        error = true;
        console.error(e);
        ready(null);
      }
    }
    timer = setTimeout(
      () => {
        try {
          worker = new Worker('src/heat-worker.js');
          worker.onerror = (e) => {
            e.preventDefault();
            fallback();
          };
          worker.onmessage = (e) => {
            if (scene !== s) return;
            worker.terminate();
            worker = null;
            ready(e.data);
          };
          worker.postMessage({ cfg: s.cfg, start: a.start });
        } catch (e) {
          fallback();
        }
      },
      fast ? 180 : 0
    );
  }
  for (const id of [
    'play',
    'end',
    'sheathOnly',
    'scrub',
    'lines',
    'traceWire',
    'traceSheath',
    'vectors',
  ]) {
    const clear = () => {
      selection = null;
      cache = '';
    };
    $(id).addEventListener('pointerdown', clear);
    $(id).addEventListener('keydown', clear);
  }
  function update(frame, box) {
    snap = L.sample(data, frame, metric, history);
    if (selection && snap?.t !== selection.t) selection = null;
    if (selection && snap) {
      const j = selection.j;
      snap.high = { ...L.point(data, j), ratio: snap.values[j] / snap.max };
    }
    bounds = camera(box, snap);
    const key = metric + '-' + history + '-' + snap?.t + '-' + frame.show + '-' + selection?.j;
    if (cache !== key) {
      cache = key;
      lesions = perPlaque(snap);
      const p = snap?.high;
      $('zoomPeak').hidden = !p;
      $('zoomPeak').title = selection
        ? 'Center the selected plaque'
        : 'Center the highest displayed response';
      set(
        $('zoomPeak'),
        focus ? 'Full view' : selection ? 'Focus ' + (p?.plaque ? 'P' + p.plaque : 'site') : 'Focus peak'
      );
      const msg = !scene.cross
        ? 'Sheath did not enter'
        : !frame.show
          ? 'Heatmap starts with sheath entry'
          : error
            ? 'Wall calculation unavailable'
            : !snap
              ? 'Calculating wall contact…'
              : p
                ? (selection ? 'Selected · ' : '') +
                  names[metric] +
                  ' ' +
                  number(p.ratio) +
                  '   ·   ' +
                  L.place(p) +
                  '   ·   ' +
                  p.station.toFixed(2) +
                  ' D'
                : !data.scale[metric]
                  ? frame.done && scene.device.contact
                    ? 'Fixed-wall stop · No elastic compression'
                    : 'No modeled ' +
                      (metric === 'bend' ? 'wall bending' : 'contact pressure') +
                      ' in this run'
                  : 'No ' + (metric === 'bend' ? 'wall bending' : 'contact pressure') + ' at this step';
      set($('heatLive'), msg);
      $('heatPin').style.background = p ? H.color(p.ratio) : '#397dff';
    }
    if (hover) tip();
    return snap;
  }
  function tip() {
    const node = $('heatTip');
    if (!snap || !hover || !bounds) {
      node.hidden = true;
      return;
    }
    const rect = $('stage').getBoundingClientRect(),
      { x, y } = hover;
    const px = bounds.x + (bounds.w * x) / rect.width,
      py = bounds.y + (bounds.h * y) / rect.height;
    let dist = Infinity,
      best = -1;
    for (let j = 0; j < snap.row.n * 2; j++) {
      if (!Number.isFinite(snap.row.gap[j])) continue;
      const p = data.nodes[j >> 1].walls[j & 1],
        d = (p.x - px) ** 2 + (p.y - py) ** 2;
      if (d < dist) {
        dist = d;
        best = j;
      }
    }
    if (best < 0 || dist > Math.max(42, (17 * bounds.w) / rect.width) ** 2) {
      node.hidden = true;
      return;
    }
    // The marker is wider than a sample. Snap to its displayed maximum.
    const active = data.nodes[best >> 1].walls[best & 1];
    let target = best;
    for (let j = Math.max(best % 2, best - 32); j < Math.min(best + 34, snap.values.length); j += 2) {
      const p = data.nodes[j >> 1].walls[j & 1];
      if (
        (active.x - p.x) ** 2 + (active.y - p.y) ** 2 < 15 ** 2 &&
        snap.values[j] > snap.values[target]
      )
        target = j;
    }
    if (snap.values[target] >= 0.09 * snap.max) best = target;
    const p = L.point(data, best),
      row = snap.row[history ? 'past' : 'now'];
    const value = (k) => number(data.scale[k] ? row[k].values[best] / data.scale[k] : 0);
    node.hidden = false;
    const label =
      L.place(p) +
      '  ·  ' +
      p.station.toFixed(2) +
      ' D\nPressure ' +
      value('pressure') +
      '   /   Bending ' +
      value('bend');
    set(node, label);
    node.style.left =
      Math.max(4, Math.min(rect.width - node.offsetWidth - 4, x - node.offsetWidth / 2)) + 'px';
    node.style.top =
      (y > node.offsetHeight + 19
        ? y - node.offsetHeight - 15
        : Math.min(rect.height - node.offsetHeight, y + 15)) + 'px';
  }
  const stage = $('stage');
  function inspect(e) {
    const r = stage.getBoundingClientRect();
    hover = { x: e.clientX - r.left, y: e.clientY - r.top };
    tip();
  }
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch') inspect(e);
  });
  stage.addEventListener('pointerdown', inspect);
  stage.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'touch') {
      hover = null;
      tip();
    }
  });
  document.addEventListener('pointerdown', (e) => {
    if (!stage.contains(e.target)) {
      hover = null;
      tip();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      hover = null;
      tip();
    }
  });
  switches();
  Object.assign(api, { init, update, camera, plaque: (id) => lesions[id] });
})((window.WallUI = {}));
