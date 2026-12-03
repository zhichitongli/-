import test from 'node:test';
import assert from 'node:assert/strict';
import { IntroPacer } from '../js/intro-pacing.js';
import { displayLayout, toggleFullscreen } from '../js/display-mode.js';
import { clientToGame, rectToGame } from '../js/game-viewport.js';

test('a fully visible page blocks rapid advances until the exact three-second boundary', () => {
  let time = 0;
  const pace = new IntroPacer(() => time);
  assert.equal(pace.canAdvance, true); // The initial black start screen has no delay.
  pace.showPage();
  for (const instant of [0, 1, 250, 999, 1000, 2999]) {
    time = instant; assert.equal(pace.canAdvance, false);
  }
  assert.equal(pace.secondsRemaining, 1);
  time = 3000; assert.equal(pace.canAdvance, true); assert.equal(pace.secondsRemaining, 0);
});

test('each new page gets its own interval, and skipping or replaying can reset the gate', () => {
  let time = 10000;
  const pace = new IntroPacer(() => time); pace.showPage();
  time = 13000; assert.equal(pace.canAdvance, true); pace.showPage();
  time = 15999; assert.equal(pace.canAdvance, false);
  pace.reset(); assert.equal(pace.canAdvance, true); assert.equal(pace.secondsRemaining, 0);
  pace.showPage(); assert.equal(pace.canAdvance, false);
  time = 18999; assert.equal(pace.canAdvance, true);
});

test('the countdown never goes negative, including after background timer delays', () => {
  let time = 50;
  const pace = new IntroPacer(() => time); pace.showPage();
  time = 1050; assert.equal(pace.secondsRemaining, 2);
  time = 2050; assert.equal(pace.secondsRemaining, 1);
  time = 60000; assert.equal(pace.secondsRemaining, 0); assert.equal(pace.canAdvance, true);
});

test('portrait phones get a landscape game without any fullscreen or orientation API', () => {
  assert.deepEqual(displayLayout(390, 844, true), { width: 844, height: 390, rotated: true });
  assert.deepEqual(displayLayout(390, 844, false), { width: 390, height: 844, rotated: false });
  assert.deepEqual(displayLayout(844, 390, true), { width: 844, height: 390, rotated: false });
});

test('fullscreen enters the document and exits independently of the game layout', async () => {
  const calls = [];
  const target = { async requestFullscreen() { assert.equal(this, target); calls.push('enter'); } };
  const doc = { documentElement: target, async exitFullscreen() { assert.equal(this, doc); calls.push('exit'); } };
  assert.equal(await toggleFullscreen(doc), true);
  doc.fullscreenElement = target;
  assert.equal(await toggleFullscreen(doc), true);
  assert.deepEqual(calls, ['enter', 'exit']);
});

test('unsupported or denied fullscreen does not change the landscape preference', async () => {
  assert.equal(await toggleFullscreen({ documentElement: {} }), false);
  await assert.rejects(toggleFullscreen({ documentElement: { async requestFullscreen() { throw Error('denied'); } } }));
  assert.equal(displayLayout(375, 667, true).rotated, true);
});

test('legacy fullscreen methods preserve element and document bindings', async () => {
  const target = { webkitRequestFullscreen() { assert.equal(this, target); } };
  const doc = { documentElement: target, webkitExitFullscreen() { assert.equal(this, doc); } };
  assert.equal(await toggleFullscreen(doc), true);
  doc.webkitFullscreenElement = target;
  assert.equal(await toggleFullscreen(doc), true);
});

test('rotated pointer positions and joystick directions map back to game coordinates', () => {
  const rect = { left: 0, top: 0, right: 390, width: 390, height: 844 };
  for (const [x, y] of [[0, 0], [844, 390], [422, 195], [128, 320]]) {
    assert.deepEqual(clientToGame({ clientX: 390 - y, clientY: x }, rect, 844, 390, true), { x, y });
  }
  const stick = rectToGame({ left: 26, top: 16, right: 118, width: 92, height: 92 }, rect, 844, 390, true);
  assert.deepEqual(stick, { left: 16, top: 272, width: 92, height: 92, right: 108, bottom: 364 });
  const right = clientToGame({ clientX: 72, clientY: 86 }, rect, 844, 390, true);
  assert.equal(right.x - (stick.left + stick.width / 2), 24);
  assert.equal(right.y - (stick.top + stick.height / 2), 0);
});

test('normal pointer coordinates account for viewport offsets and scaling', () => {
  const rect = { left: 12, top: 20, right: 812, width: 800, height: 400 };
  assert.deepEqual(clientToGame({ clientX: 412, clientY: 220 }, rect, 1600, 800), { x: 800, y: 400 });
});
