import test from 'node:test';
import assert from 'node:assert/strict';
import { IntroPacer } from '../js/intro-pacing.js';
import { requestLandscape } from '../js/display-mode.js';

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

test('mobile landscape requests fullscreen before orientation lock', async () => {
  const calls = [], target = { async requestFullscreen() { assert.equal(this, target); calls.push('fullscreen'); } };
  const result = await requestLandscape({ target, doc: {}, orientation: { async lock(value) { calls.push(value); } }, isLandscape: () => false });
  assert.equal(result, true); assert.deepEqual(calls, ['fullscreen', 'landscape']);
});

test('an already-fullscreen game only requests orientation lock', async () => {
  let fullscreenRequests = 0, locks = 0;
  const result = await requestLandscape({ target: { requestFullscreen() { fullscreenRequests++; } },
    doc: { fullscreenElement: {} }, orientation: { async lock() { locks++; } }, isLandscape: () => true });
  assert.equal(result, true); assert.equal(fullscreenRequests, 0); assert.equal(locks, 1);
});

test('denied browser APIs preserve manual rotation and do not reject the game flow', async () => {
  let landscape = false;
  const options = { target: { async requestFullscreen() { throw Error('not allowed'); } }, doc: {},
    orientation: { async lock() { throw Error('not supported'); } }, isLandscape: () => landscape };
  assert.equal(await requestLandscape(options), false);
  landscape = true; assert.equal(await requestLandscape(options), true);
  assert.equal(await requestLandscape({ target: {}, doc: {}, isLandscape: () => true }), true);
});

test('the legacy fullscreen fallback retains the correct element binding', async () => {
  let entered = false;
  const target = { webkitRequestFullscreen() { assert.equal(this, target); entered = true; } };
  assert.equal(await requestLandscape({ target, doc: {}, isLandscape: () => true }), true);
  assert.equal(entered, true);
});
