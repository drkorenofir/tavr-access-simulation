/* Keep all model inputs and derived maps in this browser. */
self.window = self;
importScripts('model.js', 'sheath-model.js', 'loads.js');
self.onmessage = ({ data: { cfg, start } }) => {
  const scene = Sheath.create(Artery.make(cfg), cfg),
    data = WallLoads.compute(scene, start);
  delete data.scene;
  const transfer = [data.peak.bend.buffer, data.peak.pressure.buffer];
  for (const f of data.frames) {
    transfer.push(f.gap.buffer);
    for (const period of ['now', 'past'])
      for (const key of ['pressure', 'bend']) transfer.push(f[period][key].values.buffer);
  }
  self.postMessage(data, transfer);
};
