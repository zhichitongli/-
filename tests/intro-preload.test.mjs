import test from 'node:test';
import assert from 'node:assert/strict';
import { IntroPreloader, loadIntroImage } from '../js/intro-preload.js';

const slides = Array.from({ length: 12 }, (_, index) => ({ src: `frame-${index}` }));
const flush = () => new Promise(resolve => setImmediate(resolve));

test('all 12 decoded images are required, concurrency is bounded and replay reuses the exact elements', async () => {
  const pending = [], progress = [], images = slides.map(slide => ({ src: slide.src }));
  let calls = 0, active = 0, maxActive = 0;
  const loader = new IntroPreloader(slides, { concurrency: 3, load: src => {
    calls++; active++; maxActive = Math.max(maxActive, active);
    return new Promise(resolve => pending.push(() => { active--; resolve(images[Number(src.split('-')[1])]); }));
  } });
  const preparing = loader.prepare(loaded => progress.push(loaded));
  assert.equal(loader.ready, false); assert.equal(calls, 3);
  for (let i = 0; i < 11; i++) {
    pending.shift()(); await flush(); assert.equal(loader.ready, false);
  }
  pending.shift()();
  const result = await preparing;
  assert.equal(loader.ready, true); assert.equal(maxActive, 3);
  assert.deepEqual(result, images); assert.equal(progress.at(-1), 12);
  const replay = await loader.prepare();
  assert.equal(replay, result); assert.equal(calls, 12);
  assert.equal(replay[8], images[8]);
});

test('failed assets block readiness and retry only downloads missing pictures', async () => {
  const calls = new Map(); let failed = true;
  const loader = new IntroPreloader(slides, { load: async src => {
    calls.set(src, (calls.get(src) || 0) + 1);
    if (failed && src === 'frame-4') throw Error('offline');
    return { src };
  } });
  await assert.rejects(loader.prepare(), AggregateError);
  assert.equal(loader.loaded, 11); assert.equal(loader.ready, false);
  failed = false;
  await loader.prepare();
  assert.equal(loader.ready, true);
  assert.equal(calls.get('frame-4'), 2); assert.equal(calls.get('frame-0'), 1);
});

test('loading twice shares the active preparation and preserves the slide order', async () => {
  let release; let calls = 0;
  const loader = new IntroPreloader([{ src: 'only' }], { load: () => { calls++; return new Promise(resolve => { release = resolve; }); } });
  const first = loader.prepare(), second = loader.prepare();
  assert.equal(first, second); assert.equal(calls, 1);
  release({ src: 'only' }); await first;
  assert.equal(loader.ready, true);
});

test('download completion alone does not finish an image before decode completes', async () => {
  const previous = globalThis.Image;
  let image, finishDecode, done = false;
  globalThis.Image = class {
    constructor() { image = this; this.complete = false; this.naturalWidth = 1672; }
    decode() { return new Promise(resolve => { finishDecode = resolve; }); }
  };
  try {
    const pending = loadIntroImage('frame.webp').then(result => { done = true; return result; });
    image.onload(); await flush();
    assert.equal(done, false); assert.equal(image.src, 'frame.webp');
    finishDecode(); assert.equal(await pending, image); assert.equal(done, true);
  } finally { globalThis.Image = previous; }
});
