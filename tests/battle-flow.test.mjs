import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { BattleUI } from '../js/battle-ui.js';
import { createBattle, beginAction, currentQuestion, submitAnswer, continueAction, endPlayerTurn, beginDefense, canUseSkill, castSkill, previousQuestionAnswers } from '../js/battle.js';

const originalRaf = globalThis.requestAnimationFrame;
globalThis.requestAnimationFrame = callback => callback();
after(() => { globalThis.requestAnimationFrame = originalRaf; });

function fresh() {
  const b = createBattle({ name: '微光' }, { random: () => .4 });
  b.hero.x = b.enemies[0].x - 80;
  return b;
}
function controller(battle) {
  const tasks = [], resolved = [];
  const ui = Object.create(BattleUI.prototype);
  Object.assign(ui, {
    battle, ready: true, busy: false, tasks, resolved, endCount: 0,
    render() {}, focusChoices() {}, focusAction() {}, focusResult() {}, chargeOrbs() {},
    $: () => ({ focus() {} }),
    later(callback, delay) { tasks.push({ callback, delay }); },
    playPlayerAction(result) { resolved.push(result); },
    playEnemyAction(result) { resolved.push(result); },
    endTurn() { if (endPlayerTurn(this.battle)) this.endCount++; }
  });
  return ui;
}
function prepareHit(b, type) {
  beginAction(b, type);
  let result;
  while (b.phase === 'question') {
    submitAnswer(b, currentQuestion(b).correctIndex);
    result = continueAction(b);
  }
  return result;
}
function finishAnimation(ui, result) {
  BattleUI.prototype.playPlayerAction.call(ui, result);
  ui.tasks.find(task => task.delay === (result.action === 'skill' ? 1540 : 1160)).callback();
}

test('a correct normal answer automatically resolves exactly one attack', () => {
  const b = fresh(), ui = controller(b); beginAction(b, 'attack');
  ui.answer(currentQuestion(b).correctIndex);
  assert.equal(b.phase, 'feedback'); assert.equal(b.totalDamage, 0);
  const advance = ui.tasks.find(task => task.delay === 340).callback;
  advance(); assert.equal(b.phase, 'resolve-player'); assert.equal(b.totalDamage, 100);
  advance(); assert.equal(ui.resolved.length, 1); assert.equal(b.totalDamage, 100);
});

test('heavy answers advance automatically while history contains only previous answered questions', () => {
  const b = fresh(), ui = controller(b); beginAction(b, 'heavy');
  assert.deepEqual(previousQuestionAnswers(b), []);
  const expected = [];
  for (let i = 0; i < 3; i++) {
    const q = currentQuestion(b);
    expected.push({ step: i + 1, prompt: q.prompt, choice: q.choices[q.correctIndex], correct: true });
    ui.answer(q.correctIndex); ui.tasks.at(-1).callback();
    if (i < 2) {
      assert.equal(b.questionIndex, i + 1);
      assert.deepEqual(previousQuestionAnswers(b), expected);
      assert.equal(b.totalDamage, 0);
    }
  }
  assert.equal(b.totalDamage, 300); assert.equal(ui.resolved.length, 1);
});

test('a stale automatic callback cannot skip a later question after keyboard continuation', () => {
  const b = fresh(), ui = controller(b); beginAction(b, 'heavy');
  ui.answer(currentQuestion(b).correctIndex); const oldCallback = ui.tasks.at(-1).callback;
  ui.continue(); ui.answer(currentQuestion(b).correctIndex);
  const newCallback = ui.tasks.at(-1).callback;
  oldCallback(); assert.equal(b.questionIndex, 1); assert.equal(b.phase, 'feedback');
  newCallback(); assert.equal(b.questionIndex, 2); assert.equal(b.phase, 'question');
});

test('a wrong answer waits for explanation review, and pending success cannot resume an exited battle', () => {
  const b = fresh(), ui = controller(b); beginAction(b, 'attack');
  ui.answer((currentQuestion(b).correctIndex + 1) % 4);
  assert.equal(b.phase, 'feedback'); assert.equal(ui.tasks.length, 0);
  ui.continue(); assert.equal(ui.resolved[0].damage, 0);
  const other = fresh(), exited = controller(other); beginAction(other, 'attack');
  exited.answer(currentQuestion(other).correctIndex); exited.battle = null;
  exited.tasks.at(-1).callback(); assert.equal(exited.resolved.length, 0); assert.equal(other.totalDamage, 0);
});

test('correct defense still waits for its existing confirmation', () => {
  const b = fresh(), ui = controller(b); b.basicUsed = true; endPlayerTurn(b); beginDefense(b);
  ui.answer(currentQuestion(b).correctIndex);
  assert.equal(b.phase, 'feedback'); assert.equal(ui.tasks.length, 0);
  assert.deepEqual(previousQuestionAnswers(b), []);
});

test('attack animations end the turn automatically only when no extra skill is available', () => {
  for (const [type, startingEnergy, automatic] of [['attack', 0, true], ['attack', 60, false], ['heavy', 0, true], ['heavy', 30, false]]) {
    const b = fresh(), ui = controller(b); b.hero.energy = startingEnergy;
    const result = prepareHit(b, type); finishAnimation(ui, result);
    assert.equal(ui.endCount, Number(automatic));
    assert.equal(b.phase, automatic ? 'enemy' : 'player');
    if (automatic) assert.equal(b.pendingAttack.targetX, b.hero.x);
    else assert.equal(canUseSkill(b), true);
  }
});

test('skill-first preserves the basic attack, skill-after ends the turn, and kills continue exploration', () => {
  const first = fresh(), firstUI = controller(first); first.hero.energy = 70;
  finishAnimation(firstUI, castSkill(first));
  assert.equal(first.phase, 'player'); assert.equal(first.basicUsed, false); assert.equal(firstUI.endCount, 0);
  const after = fresh(), afterUI = controller(after); after.hero.energy = 60;
  finishAnimation(afterUI, prepareHit(after, 'attack'));
  finishAnimation(afterUI, castSkill(after));
  assert.equal(after.phase, 'enemy'); assert.equal(afterUI.endCount, 1);
  const kill = fresh(), killUI = controller(kill); kill.enemies[0].hp = 100;
  finishAnimation(killUI, prepareHit(kill, 'attack'));
  assert.equal(kill.phase, 'explore'); assert.equal(killUI.endCount, 0);
});
