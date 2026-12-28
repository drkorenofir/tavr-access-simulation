// Run with "node verify.cjs". Synthetic examples only. No network or packages.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Artery = require('./src/model.js');
const Sheath = require('./src/sheath-model.js');
const Trace = require('./src/trajectory.js');
const Wall = require('./src/loads.js');

// Each preset has an intended geometric outcome independent of the elastic maps.
const expected = {
  adjacent:   [6, 'plaque'],
  opposed:    [4, 'plaque'],
  open:       [0, 'pass'],
  plaque:     [1, 'plaque'],
  curves:     [0, 'bend'],
  combined:   [3, 'plaque'],
  downstream: [1, 'bend']
};
const read = (file) => fs.readFileSync(path.join(__dirname, file), 'utf8');
const html = read('index.html');
assert.deepEqual(Sheath.presetList, Object.keys(expected));
assert.deepEqual([...html.matchAll(/data-case="([^"]+)"/g)].map(m => m[1]), Sheath.presetList);
for (const [, file] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
  if (file.startsWith('#') || file.startsWith('https://')) continue;
  assert.match(file, /^(src|assets)\//);
  assert.ok(fs.statSync(path.join(__dirname, file)).isFile(), file);
}
for (const file of ['src/heat-worker.js', 'assets/manrope.woff2', 'assets/artery.png', 'assets/mineral.png']) {
  assert.ok(fs.statSync(path.join(__dirname, file)).size > 0, file);
}

function rows(csv, suffix) {
  const [header, ...records] = csv.trimEnd().split(/\r?\n/);
  assert.ok(records.length > 0);
  assert.ok(records.every(line => line.endsWith(suffix)));
  assert.ok(records.every(line => line.split(',').length === header.split(',').length));
  assert.doesNotMatch(csv, /NaN|Infinity|undefined/);
  return records;
}

for (const id of Sheath.presetList) {
  const cfg = Sheath.preset(id);
  const vessel = Artery.make(cfg);
  const scene = Sheath.create(vessel, cfg);
  const { device } = scene;
  const [plaques, result] = expected[id];
  assert.equal(vessel.deposits.length, plaques);
  assert.equal(scene.cross, true);
  assert.equal(device.state, result);
  assert.equal(device.blocked, result !== 'pass');
  assert.equal(Sheath.frame(scene, 0).show, false);
  const end = Sheath.frame(scene, 1);
  assert.ok(end.done && end.show && end.arrived);
  assert.ok(Math.abs(end.feed - device.end) < 1e-6);
  const traces = Trace.analyze(scene);
  for (const trace of [traces.wire, traces.sheath]) {
    assert.ok(trace.length > 0);
    for (const r of trace) {
      assert.ok([r.shift, r.offset, r.gap, r.heading, r.proj.dist].every(Number.isFinite));
      assert.ok(Math.abs(r.shift) <= 180 && r.proj.dist >= 0 && r.proj.dist <= 2.0001);
    }
  }
  assert.equal(rows(Trace.csv(traces, scene), ',Not estimable').length, traces.wire.length + traces.sheath.length);
  const wall = Wall.compute(scene, traces.start);
  assert.equal(device.state, result);
  for (const metric of ['pressure', 'bend']) {
    const peak = Wall.peakSite(wall, metric);
    assert.equal(Boolean(peak), wall.scale[metric] > 0);
    const data = Wall.sample(wall, end, metric, true);
    if (peak) assert.ok(Math.abs(data.high.ratio - 1) < 1e-6);
    else assert.equal(data.high, null);
    for (const frame of wall.frames) {
      const now = frame.now[metric].values;
      const past = frame.past[metric].values;
      for (let j = 0; j < now.length; j++) {
        assert.ok(now[j] >= 0 && now[j] <= past[j] && past[j] <= wall.scale[metric]);
      }
    }
  }
  rows(Wall.csv(wall), ',unitless_within_run_only,unknown');
  if (id === 'adjacent') {
    assert.equal(device.contact.plaqueId, 4);
    assert.equal(vessel.bends[device.contact.bend].number, 2);
    assert.equal(Wall.peakSite(wall, 'pressure').bend, 1);
  }
  console.log(id, 'OK', device.state, wall.frames.length, 'frames');
}
console.log('All seven synthetic scenarios passed. These checks cover software behavior only.');
