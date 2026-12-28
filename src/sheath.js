(function () {
  'use strict';
  const A = window.Anatomy,
    Art = window.SheathArt,
    M = window.Sheath,
    make = window.Artery.make;
  const $ = (id) => document.getElementById(id),
    all = (selector) => Array.from(document.querySelectorAll(selector));
  const set = (id, value) => {
    if ($(id).textContent !== value) $(id).textContent = value;
  };
  const limit = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const copy = (c) => JSON.parse(JSON.stringify(c));
  const slots = (b) => [b, ...(b.extra || [])];
  const selectedPlaque = (c) => slots(c.bends[c.focus])[c.slot || 0] || c.bends[c.focus];
  const valid = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
  const query = new URLSearchParams(location.search);
  function fromWire(search) {
    if (!search.has('path')) return null;
    const angle = +search.get('angle'),
      flex = +search.get('wire'),
      focus = +search.get('bend') - 1;
    const parts = search.get('path').split(';');
    if (
      !valid(parts.length, 1, 3) ||
      !valid(angle, 36, 84) ||
      !valid(flex, 0, 2) ||
      !valid(focus, 0, parts.length - 1)
    )
      return null;
    const bends = [];
    for (const row of parts) {
      const values = row.split(',').map(Number),
        [side, height, position] = values;
      if (
        values.length !== 3 ||
        !valid(side, -1, 1) ||
        !valid(height, 20, 78) ||
        !valid(position, -100, 100)
      )
        return null;
      bends.push({ side, height, position });
    }
    return { id: 'wire', angle, flex, focus, bends, stiff: 1, diameter: 46 };
  }
  let original = fromWire(query) || M.preset(query.get('case') || 'adjacent'),
    cfg = copy(original),
    view = 'base',
    scene;
  const base = document.createElement('canvas'),
    rod = document.createElement('canvas'),
    out = $('view'),
    stage = $('stage'),
    tex = {};
  let ready = false,
    playing = false,
    progress = 1,
    speed = 1,
    close = false,
    labels = true,
    expanded = false,
    started = false;
  let accepted = null,
    last = 0,
    anim = 0,
    job = 0,
    polish = 0,
    key = '',
    edited = false,
    leaderKey = '';
  // Use CPU-backed layers to avoid full texture readbacks during each frame.
  for (const layer of [base, rod, out]) layer.getContext('2d', { willReadFrequently: true });
  function numberPlaques(c) {
    const list = c.bends.flatMap(slots).filter((p) => p.side);
    const used = new Set(list.map((b) => b.label).filter(Boolean));
    let n = 1;
    for (const p of list) {
      if (p.label) continue;
      while (used.has(n)) n++;
      p.label = n;
      used.add(n);
    }
  }
  function current() {
    numberPlaques(cfg);
    const c = copy(cfg);
    if (view === 'clear') {
      c.bends.forEach((b) => {
        b.side = 0;
        b.extra = [];
        delete b.label;
      });
      c.slot = 0;
    }
    if (view === 'single') {
      c.originalBend = cfg.originalBend || c.focus + 1;
      c.bends = [c.bends[c.focus]];
      c.focus = 0;
    }
    if (view === 'taller') {
      const b = selectedPlaque(c);
      b.height = Math.min(78, b.height + 20);
    }
    return c;
  }
  function duration() {
    return (scene.cross ? 6400 : 3400) + scene.m.bends.length * (scene.cross ? 700 : 310);
  }
  function value(id, v, title) {
    const e = $(id);
    e.value = v;
    e.style.setProperty('--pct', ((v - e.min) * 100) / (e.max - e.min) + '%');
    e.setAttribute('aria-valuetext', title);
    if ($(id + 'Out')) set(id + 'Out', title);
  }
  function playLabel() {
    set(
      'playText',
      playing
        ? 'Pause'
        : progress < 1 && progress > 0
          ? 'Resume'
          : started && progress >= 1
            ? 'Replay'
            : 'Play sequence'
    );
    $('playIcon').setAttribute('href', playing ? '#i-pause' : '#i-play');
  }
  function sync(c) {
    const b = selectedPlaque(c),
      n = c.bends.length,
      any = cfg.bends.some((x) => x.side),
      full = cfg.bends.length;
    const pos =
      b.position === 0
        ? 'At apex'
        : (Math.abs(b.position) < 35 ? 'Just ' : '') + (b.position < 0 ? 'before' : 'after') + ' apex';
    for (const [k, v] of Object.entries({
      case: original.id,
      view,
      count: n,
      side: b.side,
      focus: c.focus,
      stiff: c.stiff,
    })) {
      all('[data-' + k + ']').forEach((el) => {
        el.setAttribute('aria-pressed', String(el.dataset[k] === String(v)));
        if (k === 'focus') el.hidden = +el.dataset[k] >= n;
      });
    }
    $('bendEdit').hidden = n === 1;
    $('plaque').disabled = !b.side;
    value('span', b.width || 137, b.side ? ((b.width || 137) / 82).toFixed(2) + ' D' : 'Off');
    value('height', b.height, b.side ? b.height + '%' : 'Off');
    value('position', b.position, b.side ? pos[0].toUpperCase() + pos.slice(1) : 'Off');
    value('angle', c.angle, c.angle + '°');
    value('diameter', c.diameter, c.diameter + '%');
    const selected = selectedPlaque(cfg),
      lenses = scene.m.bends[c.focus].deposits;
    const plaqueButtons = lenses
      .map(
        (p) =>
          '<button data-slot="' +
          p.slot +
          '" aria-pressed="' +
          (p.slot === (c.slot || 0)) +
          '">P' +
          p.id +
          '</button>'
      )
      .join('');
    if ($('picks').innerHTML !== plaqueButtons) $('picks').innerHTML = plaqueButtons;
    $('add').disabled = lenses.length === 3;
    $('add').textContent = lenses.length === 3 ? '3 of 3' : '+ Add plaque';
    $('plaqueLabel').textContent =
      'Bend ' + scene.m.bends[c.focus].number + '  ·  ' + lenses.length + ' of 3 plaques';
    const npl = scene.m.deposits.length;
    set(
      'subtitle',
      npl === 6 && n === 3
        ? 'Move a plaque or change the sheath diameter to see where the sheath presses against the wall.'
        : npl
          ? npl +
            ' calcified ' +
            (npl === 1 ? 'plaque' : 'plaques') +
            ' across ' +
            n +
            (n > 1 ? ' bends.' : ' bend.') +
            ' Compare the device heading with a plaque-free path at every point.'
          : 'Follow the wire and sheath through the clear lumen. Select a bend to add a plaque.'
    );

    const taller = document.querySelector('[data-view=taller]');
    taller.disabled = !selected.side || selected.height >= 78;
    const single = document.querySelector('[data-view=single]');
    single.textContent = 'Bend ' + (cfg.focus + 1) + ' alone';
    single.disabled = full === 1;
    document.querySelector('[data-view=clear]').disabled = !any;
    set(
      'compareNote',
      view === 'taller'
        ? 'Selected plaque height at bend ' +
            (cfg.focus + 1) +
            ' increases from ' +
            selected.height +
            '% to ' +
            b.height +
            '% of the original diameter. The position stays fixed.'
        : view === 'single'
          ? 'Only bend ' + (cfg.focus + 1) + ' remains. Select Full path to restore adjacent bends.'
          : view === 'clear'
            ? 'The same curves are shown with all plaques removed.'
            : full > 1
              ? any
                ? 'Compare all bends with bend ' +
                  (cfg.focus + 1) +
                  ' alone, or change the amount of calcium.'
                : 'Isolate bend ' +
                  (cfg.focus + 1) +
                  ' to see how the preceding and following curves affect passage.'
              : any
                ? 'Remove the plaque to compare passage through the same curve.'
                : 'Add a plaque or another bend to compare paths.'
    );

    set('resetText', original.id === 'wire' ? 'Reset path' : 'Reset');
    set('source', original.id === 'wire' ? 'Your wire path' : edited ? 'Adjusted' : '');
    $('source').hidden = !$('source').textContent;
    $('magnify').setAttribute('aria-pressed', String(close));
    $('labels').setAttribute('aria-pressed', String(labels));
  }
  function paint(fast = false) {
    const { m } = scene;
    const px = limit(Math.round(stage.clientWidth * 1.7), 960, 2020);
    const scale = fast
      ? 0.68
      : Math.round(limit((px / 1000) * (close ? 1.42 : 1), 1.42, 2.78) * 10) / 10;
    const cache = JSON.stringify([m.settings.angle, m.settings.originalBend, m.settings.bends, scale]);
    if (key !== cache) {
      A.tissue(base, m, tex, scale);
      key = cache;
    }
    const w = close ? Math.min(3050, Math.round(px * 1.56)) : px;
    for (const [layer, width] of [
      [rod, w],
      [out, px],
    ]) {
      const h = Math.round((width * m.H) / m.W);
      if (layer.width !== width || layer.height !== h) {
        layer.width = width;
        layer.height = h;
      }
    }
  }
  function rebuild(fast = false) {
    if (!ready) return;
    let c = current(),
      m;
    try {
      m = make(c);
    } catch (err) {
      if (!(err instanceof RangeError) || !accepted) throw err;
      cfg = copy(accepted.cfg);
      view = accepted.view;
      edited = accepted.edited;
      c = current();
      m = make(c);
      $('warn').hidden = false;
      set(
        'warn',
        'Only open channels can be drawn. The last change would close the wire channel, so the previous setting was kept.'
      );
    }
    accepted = { cfg: copy(cfg), view, edited };
    scene = M.create(m, c);
    sync(c);
    playLabel();
    const seek = (t) => {
      pause();
      progress = limit(t, 0, 1);
      render();
      playLabel();
    };
    const trace = window.Atlas.init(scene, seek);
    window.WallUI.init(
      scene,
      trace,
      render,
      (t) => {
        close = false;
        $('magnify').setAttribute('aria-pressed', 'false');
        seek(t);
        $('viewer').scrollIntoView({ block: 'start' });
      },
      fast
    );
    stage.style.aspectRatio = m.W + ' / ' + m.H;
    stage.style.setProperty('--ratio', m.W / m.H);
    $('sheathOnly').disabled = !scene.cross;
    $('markers').hidden = !scene.cross;
    $('mineral').hidden = !m.hasPlaque;
    $('contactKey').hidden = scene.device.state === 'pass';
    $('leaders').setAttribute('viewBox', '0 0 1000 ' + (1000 * m.H) / m.W);
    clearTimeout(polish);
    paint(fast);
    render();
    if (fast)
      polish = setTimeout(() => {
        paint();
        render();
      }, 180);
  }
  function requestBuild(fast) {
    cancelAnimationFrame(job);
    job = requestAnimationFrame(() => {
      job = 0;
      rebuild(fast);
    });
  }
  // Labels stay in the margins of the cutaway. The contact point has priority.
  function annotate(frame, box) {
    const svg = $('leaders');
    svg.hidden = !labels;
    if (!labels) return;
    const { m, device: d, cross, cfg: c } = scene,
      H = (1000 * m.H) / m.W;
    const narrow = stage.clientWidth < 540,
      fs = limit(14500 / stage.clientWidth, 16.4, 32);
    const map = (p) => ({ x: (1000 * (p.x - box.x)) / box.w, y: (1000 * (p.y - box.y)) / box.w });
    const lanes = [[], []];
    let markup = '';
    function line(p, text, color, above, shift = 0, contact = false) {
      const { x, y } = map(p),
        w = (text.length * 0.54 + 0.85) * fs;
      if (x < 6 || x > 994 || y < 0 || y > H) return;
      const x1 = limit(x + shift, w / 2 + 10, 990 - w / 2),
        y1 = above ? fs * 1.09 : H - fs * 1.09;
      if (Math.abs(y1 - y) < fs * 1.17) return;
      const lane = lanes[above ? 0 : 1];
      if (lane.some((t) => Math.abs(t.x - x1) < (w + t.w) * 0.5 + 16)) return;
      lane.push({ x: x1, w });
      const sign = above ? 1 : -1;
      const ty = y1 + sign * fs * 0.67,
        mid = ty + (y - ty) * 0.3;
      const off = contact ? Math.min(17, Math.abs(y - ty) * 0.25) : 0;
      markup +=
        '<path d="M' +
        x1 +
        ' ' +
        ty +
        'V' +
        mid +
        'L' +
        x +
        ' ' +
        (y - off * sign) +
        '" stroke="' +
        color +
        '" stroke-width="' +
        (narrow ? 2.3 : 1.45) +
        '" fill="none" opacity=".92"/>';
      if (!contact)
        markup +=
          '<circle cx="' +
          x +
          '" cy="' +
          y +
          '" r="' +
          fs * 0.175 +
          '" fill="' +
          color +
          '" stroke="#0a2537" stroke-width="1.5"/>';
      markup +=
        '<rect x="' +
        (x1 - w / 2) +
        '" y="' +
        (y1 - fs * 0.68) +
        '" width="' +
        w +
        '" height="' +
        fs * 1.36 +
        '" rx="' +
        fs * 0.35 +
        '" fill="#0a2637" fill-opacity=".94"/><text x="' +
        x1 +
        '" y="' +
        (y1 + fs * 0.34) +
        '" font-size="' +
        fs +
        '" font-family="Manrope,Arial,sans-serif" font-weight="750" text-anchor="middle" fill="' +
        color +
        '">' +
        text +
        '</text>';
    }
    const arrest = frame.done && d.contact;
    for (const dep of m.deposits) {
      const picked = dep.i === c.focus && dep.slot === (c.slot || 0);
      const p = m.point(dep.center, dep.face * (m.R - dep.size * 0.48));
      const touch = dep.id === arrest?.plaqueId;
      const h = window.WallUI.plaque(dep.id),
        hot = h?.peak;
      const msg =
        'P' +
        dep.id +
        (!narrow && h?.v > 0 ? ' · ' + h.label.replace('<', '&lt;') : '') +
        (touch && !narrow ? ' · Stop' : '');
      line(
        p,
        msg,
        touch ? '#ffce77' : hot ? '#ffffff' : h?.v > 0 ? h.color : picked ? '#8ffff1' : '#ffedce',
        dep.face < 0,
        dep.face * 14
      );
    }
    if (frame.done && d.state !== 'pass' && !arrest?.isPlaque) {
      const p = d.contact || frame.tip,
        q = map(p);
      line(
        p,
        narrow ? 'Stop' : !cross ? 'Wire stop' : 'Wall contact',
        '#ffda92',
        q.y < H * 0.5,
        q.x > 660 ? -44 : 46,
        true
      );
    }
    if (frame.show && frame.feed > d.shape.lead) {
      const end = frame.feed - d.shape.lead - 24;
      const anchor = d.path.find((p) => p.x > box.x + box.w * 0.175);
      const at = Math.min(end * 0.85, anchor?.dist || end * 0.5);
      if (at > 0) {
        const p = M.sample(d.path, at),
          up = map(p).y <= H * 0.57,
          k = (up ? -1 : 1) * d.shape.radius * 0.64;
        line({ x: p.x + k * p.nx, y: p.y + k * p.ny }, 'Sheath', '#93e8ff', up, -15);
      }
    }
    const tip = M.sample(frame.path, frame.wireAt),
      edge = frame.show ? frame.tip.x : 0;
    const minX = Math.max(edge + 26, box.x + box.w * 0.085),
      maxX = Math.min(box.x + box.w * 0.965, tip.x - 14);
    if (maxX - minX > box.w * 0.065) {
      const wanted = limit(box.x + box.w * 0.836, minX, maxX),
        p = frame.path.find((p) => p.x >= wanted);
      if (p) line(p, narrow ? 'Wire' : 'Guidewire', '#e0f4ff', map(p).y < H * 0.56, 22);
    }
    if (frame.show && close && stage.clientWidth > 380) {
      const p = M.sample(d.path, frame.feed - d.shape.lead * 0.38);
      line(p, 'Dilator', '#f4fffe', d.contact ? map(d.contact).y >= H * 0.5 : map(p).y < H * 0.5, 84);
    }
    if (leaderKey !== markup) {
      svg.innerHTML = markup;
      leaderKey = markup;
    }
  }
  function badge(prefix, text, kind) {
    set(prefix + 'State', text);
    const e = $(prefix + 'Badge');
    if (e.className !== kind) e.className = kind;
  }
  function describe(f) {
    const { device: d, cross, m } = scene,
      p = d.contact;
    let title,
      desc,
      kind = 'advance';
    badge(
      'w',
      !f.arrived ? (progress > 0 ? 'Moving' : 'Ready') : cross ? 'Crossed' : 'Stopped',
      !f.arrived ? '' : cross ? 'ok' : 'halt'
    );
    badge(
      's',
      !cross && f.done
        ? 'Not started'
        : !f.show
          ? 'Waiting'
          : !f.done
            ? 'Moving'
            : p
              ? 'Stopped'
              : 'Crossed',
      !f.show || !f.done ? '' : p ? 'halt' : 'ok'
    );
    if (!f.arrived) {
      title = 'Stage 1 · Guidewire';
      desc =
        'Follow the gold tip along the silver wire. The sheath waits until the wire reaches the far end.';
    } else if (!cross) {
      const ev = m.wire.events.find((e) => e.type === 'stop');
      kind = 'stop';
      title = 'Wire stopped · Sheath not advanced';
      desc =
        'The tip met the wall' +
        (ev ? ' at bend ' + m.bends[ev.bend].number : '') +
        '. The model requires a complete wire crossing before the sheath can advance.';
    } else if (!f.show) {
      title = 'Wire crossed · Sheath ready';
      desc = 'The wire spans the vessel. The tapered dilator will lead the blue sheath over it.';
    } else if (!f.done) {
      title = 'Stage 2 · Sheath advancing';
      desc = 'The wire stays ahead of the sheath. Watch the wider blue rim behind the tapered dilator.';
    } else if (!p) {
      kind = 'pass';
      title = 'Wire and sheath crossed';
      desc =
        'The entire sheath rim cleared ' +
        ['', 'the bend', 'both bends', 'all three bends'][m.bends.length] +
        (m.hasPlaque ? (m.deposits.length > 1 ? ' and all plaques.' : ' and the plaque.') : '.');
    } else {
      kind = 'stop';
      title = 'Wire crossed · Sheath stopped';
      const b = m.bends[p.bend],
        part = p.back >= d.shape.lead - d.shape.lip ? 'sheath rim' : 'tapered dilator';
      const lens = m.deposits.find((q) => q.id === p.plaqueId);
      const past = b.deposits
        .filter((q) => p.s > q.center + q.width)
        .sort((a, b) => b.center - a.center)[0];
      if (p.isPlaque) {
        desc =
          'The ' +
          part +
          ' catches on P' +
          lens.id +
          ' on the ' +
          (lens.side > 0 ? 'inner' : 'outer') +
          ' wall of bend ' +
          b.number +
          '. ' +
          (p.back > d.shape.lead * 0.65
            ? 'The tapered tip has already passed the contact point.'
            : 'The wire fits through the remaining gap.');
      } else if (past && past.face === -p.side) {
        desc =
          'The tip clears the plaque at bend ' +
          b.number +
          ', but the ' +
          part +
          ' meets the opposite wall ' +
          (m.bends.length > p.bend + 1 ? 'on the way to bend ' + (p.bend + 2) : 'just downstream') +
          '.';
      } else {
        desc =
          'The ' +
          part +
          ' reaches the ' +
          (p.side === b.turn ? 'inner' : 'outer') +
          ' wall at bend ' +
          b.number +
          '. ' +
          (m.bends.length > 1
            ? 'The sheath cannot turn tightly enough to follow the wire here.'
            : 'The sheath cannot follow the wire around this curve.');
      }
    }
    $('readout').dataset.state = kind;
    $('stateIcon').setAttribute('href', kind === 'stop' ? '#i-mark' : '#i-pulse');
    set('outcome', title);
    set('insight', desc);
    const label = title + '. ' + desc;
    if (stage.getAttribute('aria-label') !== label) stage.setAttribute('aria-label', label);
  }
  function render() {
    if (!scene) return;
    const f = M.frame(scene, progress),
      viewBox = Art.camera(scene, f, close);
    const heat = window.WallUI.update(f, viewBox),
      box = window.WallUI.camera(viewBox, heat);
    Art.hardware(rod, scene, f, heat ? (g) => window.HeatArt.trace(g, heat, false) : null);
    if (heat) window.HeatArt.marker(rod.getContext('2d'), heat);
    Art.compose(out, base, rod, box, scene.m);
    annotate(f, box);
    describe(f);
    window.Atlas.update(f, box);
    value('scrub', Math.round(1000 * progress), Math.round(progress * 100) + '% of sequence');
  }
  function pause() {
    playing = false;
    cancelAnimationFrame(anim);
    playLabel();
  }
  function tick() {
    if (!playing) return;
    const now = performance.now();
    progress = Math.min(1, progress + ((now - last) * speed) / duration());
    last = now;
    render();
    if (progress >= 1) pause();
    else anim = requestAnimationFrame(tick);
  }
  function play(q) {
    if (!ready || !scene) return;
    pause();
    progress = q;
    playing = true;
    started = true;
    playLabel();
    render();
    last = performance.now();
    anim = requestAnimationFrame(tick);
  }
  function resetState(fast = false) {
    pause();
    progress = 1;
    started = false;
    $('warn').hidden = true;
    requestBuild(fast);
  }
  $('play').onclick = () => (playing ? pause() : play(progress >= 1 ? 0 : progress));
  $('sheathOnly').onclick = () => {
    if (scene?.cross) play(scene.sheathStart);
  };
  $('end').onclick = () => {
    pause();
    progress = 1;
    render();
    playLabel();
  };
  $('scrub').oninput = (e) => {
    pause();
    progress = +e.target.value / 1000;
    render();
    playLabel();
  };
  $('speed').onclick = () => {
    speed = speed === 1 ? 0.5 : speed === 0.5 ? 0.25 : 1;
    set('speed', speed + '×');
    $('speed').setAttribute('aria-label', 'Playback speed ' + speed + ' times');
  };
  $('magnify').onclick = () => {
    close = !close;
    $('magnify').setAttribute('aria-pressed', String(close));
    if (scene) {
      paint();
      render();
    }
  };
  $('labels').onclick = () => {
    labels = !labels;
    $('labels').setAttribute('aria-pressed', String(labels));
    render();
  };
  function expand(on) {
    expanded = on;
    document.body.classList.toggle('zoom', on);
    const msg = on ? 'Exit enlarged view' : 'Enlarge illustration';
    $('expand').setAttribute('aria-label', msg);
    $('expand').title = msg;
    $('expand').setAttribute('aria-expanded', String(on));
    $('sizeIcon').setAttribute('href', on ? '#i-close' : '#i-expand');
    for (const el of all(
      'header,.intro,.cases,.workbench>aside,.contrast,.loadPanel,.detail,.inventory,#method,.related-paper,footer'
    ))
      el.inert = on;
  }
  $('expand').onclick = () => expand(!expanded);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && expanded) {
      expand(false);
      $('expand').focus();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && playing) pause();
  });
  function restore() {
    cfg = copy(original);
    view = 'base';
    edited = false;
    close = false;
    labels = true;
    resetState();
  }
  $('reset').onclick = restore;
  all('[data-case]').forEach(
    (el) =>
      (el.onclick = () => {
        original = M.preset(el.dataset.case);
        history.replaceState(null, '', location.pathname + '?case=' + original.id);
        restore();
      })
  );
  all('[data-view]').forEach(
    (el) =>
      (el.onclick = () => {
        view = el.dataset.view;
        resetState();
      })
  );
  function edit(k, v, fast = false) {
    if (['height', 'position', 'span', 'count', 'side', 'focus', 'add', 'slot'].includes(k)) {
      if (view !== 'base' && k !== 'focus' && !(k === 'count' && v > 1 && view === 'single')) {
        // An edit applies to the vessel on the screen. Reset always restores the original example.
        cfg = current();
      }
      view = 'base';
    }
    if (k === 'count') {
      if (v === 1) {
        cfg.bends = [cfg.bends[cfg.focus]];
        cfg.focus = 0;
        delete cfg.originalBend;
      } else {
        delete cfg.originalBend;
        while (cfg.bends.length < v) cfg.bends.push(M.lesion());
        cfg.bends.length = v;
        cfg.focus = Math.min(cfg.focus, v - 1);
      }
      cfg.slot = Math.min(cfg.slot || 0, slots(cfg.bends[cfg.focus]).length - 1);
    } else if (k === 'focus') {
      cfg.focus = v;
      cfg.slot = 0;
    } else if (k === 'add') {
      const b = cfg.bends[cfg.focus];
      if (!b.side) {
        b.side = 1;
        b.height = 36;
        b.position = 0;
        cfg.slot = 0;
      } else if (slots(b).length < 3) {
        const old = slots(b);
        const gaps = [-85, 85, 0, -46, 46].map((position) => ({
          position,
          gap: Math.min(...old.map((x) => Math.abs(position - x.position))),
        }));
        const next = gaps.sort((a, b) => b.gap - a.gap)[0];
        b.extra = b.extra || [];
        b.extra.push({ position: next.position, side: -old.at(-1).side, height: 32, width: 63 });
        cfg.slot = b.extra.length;
      }
    } else if (k === 'side' && v === 0) {
      const b = cfg.bends[cfg.focus];
      const arr = slots(b).filter((_, i) => i !== (cfg.slot || 0));
      if (!arr.length) {
        b.side = 0;
        delete b.label;
      } else {
        const [first, ...extra] = arr;
        cfg.bends[cfg.focus] = { ...first, extra };
      }
      cfg.slot = 0;
    } else if (['side', 'height', 'position', 'span'].includes(k))
      selectedPlaque(cfg)[k === 'span' ? 'width' : k] = v;
    else cfg[k] = v;
    if (k !== 'focus' && k !== 'slot') edited = true;
    resetState(fast);
  }
  $('picks').onclick = (e) => {
    const b = e.target.closest('[data-slot]');
    if (b) edit('slot', +b.dataset.slot);
  };
  $('add').onclick = () => edit('add');
  for (const k of ['count', 'side', 'focus', 'stiff'])
    all('[data-' + k + ']').forEach((e) => (e.onclick = () => edit(k, +e.dataset[k])));
  for (const k of ['height', 'position', 'angle', 'diameter', 'span'])
    $(k).oninput = (e) => edit(k, +e.target.value, true);
  $('showMethod').onclick = () => {
    $('method').open = true;
  };
  if (location.hash === '#method') $('method').open = true;
  async function init() {
    try {
      await Promise.all(
        ['artery', 'mineral'].map(async (name) => {
          const img = new Image();
          img.src = 'assets/' + name + '.png';
          await img.decode();
          tex[name] = A.pixels(img, (w, h) => {
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            return canvas;
          });
        })
      );
      ready = true;
      rebuild();
      $('loading').hidden = true;
      $('play').disabled = false;
      let oldSize = stage.clientWidth;
      new ResizeObserver(() => {
        if (oldSize !== stage.clientWidth) {
          oldSize = stage.clientWidth;
          paint();
          render();
        }
      }).observe(stage);
    } catch (e) {
      set('loading', 'Could not load the cutaway. Reload to try again.');
      console.error(e);
    }
  }
  init();
})();
