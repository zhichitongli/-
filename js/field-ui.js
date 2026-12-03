import { gamePoint, gameRect, gameViewport } from './game-viewport.js?v=20261203-preload-rotate';
import { BattleUI } from './battle-ui.js?v=20261203-quiz-tools';
import { CURRENT_CURRICULUM } from './questions.js';
import {
  FIELD, canMove, moveHero, inAttackRange, earnedScore, canUseSkill,
  endPlayerTurn, beginDefense, finishEnemyAction, beginSettlement,
  advanceSettlement, scoreBreakdown
} from './battle.js?v=20261203-quiz-tools';

const LEFT = new Set(['a', 'arrowleft']);
const RIGHT = new Set(['d', 'arrowright']);

export class FieldBattleUI extends BattleUI {
  constructor(root, options) {
    super(root, options);
    this.moveKeys = new Set();
    this.padDirections = new Map();
    this.walkTarget = null;
    this.displayScore = 0;
    this.settleElapsed = 0;
    this.exitAfterSettlement = false;
    this.scoreSparkStep = -1;
    const body = root.querySelector('.battle-dialogue-body');
    body.insertBefore(this.$('battleChoices'), this.$('battleAnswerPanel'));
    this.$('battleAdvance').hidden = true;
    this.$('battleCashOut').hidden = true;
    root.querySelector('.battle-score-chip').firstChild.textContent = '出击得分 ';
    root.querySelector('.battle-enemy-attack').id = 'fieldEnemyAttack';
    const mechanic = document.createElement('span'); mechanic.id = 'fieldEnemyMechanic'; mechanic.className = 'field-enemy-mechanic';
    root.querySelector('.battle-enemy-panel').appendChild(mechanic);
    root.insertAdjacentHTML('beforeend', `
      <section class="field-movement" aria-label="左右移动摇杆"><span id="fieldMovementLabel">左右移动 · A / D</span><div id="fieldJoystick" class="field-joystick"><span class="field-stick-track" aria-hidden="true"></span><button id="fieldMoveLeft" type="button" class="field-move" aria-label="向左移动"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg></button><span id="fieldStickThumb" class="field-stick-thumb" aria-hidden="true"></span><button id="fieldMoveRight" type="button" class="field-move" aria-label="向右移动"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button></div></section>
      <div id="fieldNotice" class="field-notice" role="status" hidden></div>
      <div id="fieldSettlement" class="field-settlement" role="status" hidden><span id="fieldSettlementLabel">生命信号正在转为分数</span><div class="field-settlement-track"><span id="fieldSettlementProgress"></span></div></div>`);
    for (const [id, direction] of [['fieldMoveLeft', -1], ['fieldMoveRight', 1]]) {
      const button = this.$(id);
      button.addEventListener('pointerdown', event => {
        if (!this.battle || !this.ready || !canMove(this.battle) || event.button > 0) return;
        event.preventDefault(); event.stopPropagation();
        this.walkTarget = null;
        button.setPointerCapture(event.pointerId);
        this.padDirections.set(event.pointerId, direction);
        button.classList.add('pressed');
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, event => {
        this.padDirections.delete(event.pointerId); button.classList.remove('pressed');
      });
      button.addEventListener('keydown', event => {
        if (![' ', 'Enter'].includes(event.key) || !this.battle || !canMove(this.battle)) return;
        event.preventDefault(); event.stopPropagation(); this.padDirections.set(id, direction);
      });
      button.addEventListener('keyup', event => { if ([' ', 'Enter'].includes(event.key)) { event.preventDefault(); event.stopPropagation(); this.padDirections.delete(id); } });
      button.addEventListener('blur', () => this.padDirections.delete(id));
    }
    const pad = this.$('fieldJoystick');
    const drag = event => {
      const rect = gameRect(pad);
      const value = Math.max(-1, Math.min(1, (gamePoint(event).x - rect.left - rect.width / 2) / 42));
      this.padDirections.set('stick', Math.abs(value) < 0.12 ? 0 : value);
      this.$('fieldStickThumb').style.setProperty('--stick-offset', `${value * 24}px`);
    };
    pad.addEventListener('pointerdown', event => {
      if (event.target.closest('button') || !this.battle || !this.ready || !canMove(this.battle) || this.stickPointer != null || event.button > 0) return;
      event.preventDefault(); this.walkTarget = null; this.stickPointer = event.pointerId; pad.setPointerCapture(event.pointerId); drag(event);
    });
    pad.addEventListener('pointermove', event => { if (this.stickPointer === event.pointerId) { event.preventDefault(); drag(event); } });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(type, event => {
      if (event.pointerId !== this.stickPointer) return;
      this.stickPointer = null; this.padDirections.delete('stick'); this.$('fieldStickThumb').style.setProperty('--stick-offset', '0px');
    });
    document.addEventListener('keydown', event => {
      if (!this.battle || !this.ready || !canMove(this.battle) || event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (LEFT.has(key) || RIGHT.has(key)) { event.preventDefault(); this.moveKeys.add(key); this.walkTarget = null; }
    });
    document.addEventListener('keyup', event => this.moveKeys.delete(event.key.toLowerCase()));
    window.addEventListener('blur', () => this.stopMoving());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.stopMoving(); });
  }

  stopMoving() {
    this.moveKeys?.clear(); this.padDirections?.clear(); this.walkTarget = null; this.stickPointer = null;
    this.root.querySelectorAll('.field-move').forEach(button => button.classList.remove('pressed'));
    this.$('fieldStickThumb')?.style.setProperty('--stick-offset', '0px');
    if (this.battle) this.battle.hero.moving = false;
  }

  start(profile, options) {
    this.displayScore = 0; this.settleElapsed = 0; this.exitAfterSettlement = false; this.scoreSparkStep = -1;
    return super.start(profile, options);
  }

  stop() { this.stopMoving(); super.stop(); if (this.$('fieldSettlement')) this.$('fieldSettlement').hidden = true; }

  walkTo(screenX) {
    if (this.battle && this.ready && canMove(this.battle)) this.walkTarget = screenX + this.battle.cameraX;
  }

  tick(dt) {
    const b = this.battle;
    if (!b) return;
    const oldRange = inAttackRange(b), oldPhase = b.phase, oldEncounter = b.encounter;
    if (this.ready && canMove(b)) {
      let direction = Number([...this.moveKeys].some(key => RIGHT.has(key))) - Number([...this.moveKeys].some(key => LEFT.has(key)));
      direction += [...this.padDirections.values()].reduce((sum, value) => sum + value, 0);
      if (!direction && this.walkTarget != null) {
        const distance = this.walkTarget - b.hero.x;
        if (Math.abs(distance) < 3) this.walkTarget = null;
        else direction = Math.sign(distance) * Math.min(1, Math.abs(distance) / (FIELD.speed * Math.max(dt, 0.001)));
      }
      moveHero(b, direction, dt);
    } else b.hero.moving = false;
    if (b.phase === 'settling') {
      this.settleElapsed += dt;
      const progress = this.reducedMotion() ? 1 : Math.min(1, this.settleElapsed / 2.4);
      advanceSettlement(b, progress);
      this.displayEnergy = b.hero.energy;
      this.displayScore = earnedScore(b);
      const spark = Math.floor(progress * 14);
      if (spark !== this.scoreSparkStep && progress < 1) {
        this.scoreSparkStep = spark;
        if (progress < 0.56 ? b.settlement.initialHp > 0 : b.settlement.initialEnergy > 0) this.scoreSpark(progress < 0.56 ? 'health' : 'energy');
      }
      this.$('fieldSettlementLabel').textContent = progress < 0.56 ? '生命正在转为分数 · 每点生命 +10' : '剩余能量正在转为分数 · 每点能量 +10';
      this.$('fieldSettlementProgress').style.width = `${progress * 100}%`;
      if (b.phase === 'finished') {
        this.busy = false; this.render(); this.focusResult();
        if (this.exitAfterSettlement) this.later(() => this.returnToLobby(), 1500);
      } else this.render();
    } else {
      const target = earnedScore(b);
      this.displayScore += (target - this.displayScore) * Math.min(1, dt * 12);
      if (Math.abs(target - this.displayScore) < 1) this.displayScore = target;
      this.$('battleLiveScore').textContent = Math.round(this.displayScore);
      if (oldRange !== inAttackRange(b) || oldPhase !== b.phase || oldEncounter !== b.encounter) this.render();
    }
    this.positionEnemyPanel();
  }

  act(action) {
    if (this.battle && this.ready && !this.busy && this.battle.phase === 'player' && !inAttackRange(this.battle)) {
      this.battle.log.push('距离太远。向右移动，敌人高亮后即可攻击。'); this.render(); return;
    }
    this.stopMoving(); super.act(action);
  }

  skill() { this.stopMoving(); super.skill(); }

  playPlayerAction(result) {
    this.stopMoving(); super.playPlayerAction(result);
    if (result.appliedDamage > 0) {
      const element = this.$('battleLiveScore');
      const animation = element.animate([{ transform: 'scale(1)', color: '#f7e3ac' }, { transform: 'scale(1.28)', color: '#fff6d4', offset: 0.35 }, { transform: 'scale(1)', color: '#f7e3ac' }], { duration: 500 });
      this.animations.add(animation); animation.onfinish = () => this.animations.delete(animation);
    }
  }

  chargeOrbs(amount) {
    if (!amount || this.reducedMotion()) return;
    const b = this.battle;
    const box = gameRect(document.getElementById('worldCanvas'));
    const source = { x: box.left + box.width * (b.hero.x - b.cameraX) / 640, y: box.top + box.height * (b.hero.y - 42) / 360 };
    const target = gameRect(this.$('battleSkill'));
    for (let i = 0; i < Math.max(2, Math.min(4, Math.ceil(amount / 10))); i++) this.flySpark(source, { x: target.left + target.width / 2, y: target.top + target.height / 2 }, 'energy-orb', i * 65);
  }

  flySpark(source, target, className, delay = 0) {
    if (this.reducedMotion()) return;
    const orb = document.createElement('span'); orb.className = className;
    Object.assign(orb.style, { left: `${source.x}px`, top: `${source.y}px` }); this.$('battleFX').appendChild(orb);
    const dx = target.x - source.x, dy = target.y - source.y;
    const animation = orb.animate([{ transform: 'scale(.4)', opacity: 0 }, { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 45}px) scale(1.2)`, opacity: 1, offset: 0.5 }, { transform: `translate(${dx}px, ${dy}px) scale(.2)`, opacity: 0.3 }], { duration: 650, delay, easing: 'cubic-bezier(.2,.45,.5,1)', fill: 'both' });
    this.animations.add(animation); animation.onfinish = () => { orb.remove(); this.animations.delete(animation); };
  }

  scoreSpark(type) {
    const rect = gameRect(this.$(type === 'health' ? 'battleHeroBar' : 'battleSkill'));
    const score = gameRect(this.$('battleLiveScore'));
    this.flySpark({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }, { x: score.left + score.width / 2, y: score.top + score.height / 2 }, `score-spark ${type}`);
  }

  endTurn() {
    const b = this.battle;
    if (!b || !this.ready || this.busy || !endPlayerTurn(b)) return;
    this.stopMoving(); this.busy = true;
    this.effect = { kind: 'windup', ...b.pendingAttack, startTime: performance.now() / 1000, duration: b.pendingAttack.windup };
    this.render();
    this.later(() => {
      const result = beginDefense(b);
      this.stopMoving(); this.effect = null; this.busy = false;
      if (result === 'dodged') this.playEnemyAction(b.lastAction);
      else { this.render(); this.focusChoices(); }
    }, b.pendingAttack.windup * 1000);
  }

  playEnemyAction(result) {
    this.stopMoving(); this.busy = true;
    this.effect = { ...result, startTime: performance.now() / 1000, duration: 0.7 };
    this.render();
    this.later(() => {
      this.effect = null; this.busy = false; finishEnemyAction(this.battle);
      if (this.battle.phase === 'defeat') this.settle('defeat', false);
      else { this.render(); this.focusAction(); }
    }, 740);
  }

  settle(reason, exit) {
    if (!this.battle || !this.ready || !beginSettlement(this.battle, reason)) return;
    this.stopMoving(); this.session += 1;
    for (const timer of this.timers) clearTimeout(timer);
    for (const animation of this.animations) animation.cancel();
    this.timers.clear(); this.animations.clear(); this.$('battleFX').replaceChildren();
    this.effect = null; this.busy = true; this.settleElapsed = 0; this.exitAfterSettlement = exit; this.scoreSparkStep = -1;
    this.render();
  }

  leave() {
    if (!this.battle || !this.ready) return;
    if (this.battle.phase === 'finished') this.returnToLobby();
    else this.settle('return', true);
  }

  returnToLobby() {
    if (!this.battle) return;
    const result = { score: scoreBreakdown(this.battle).total, defeatedCount: this.battle.defeatedCount };
    this.stop(); this.onLeave(result);
  }

  expectedDamage(base) {
    base = Math.round(base);
    const b = this.battle, enemy = b.enemies[0];
    return base > 0 ? Math.max(0, base - Math.round(b.hero.attack * enemy.resistance) + (enemy.exposed ? Math.round(b.hero.attack * 0.2) : 0)) : 0;
  }

  renderQuestion() {
    super.renderQuestion();
    const b = this.battle, enemy = b.enemies[0];
    if (b.action === 'heavy' && b.activeChain) {
      this.$('battleQuizTitle').textContent = `重击 · ${b.activeChain.title} · 第${b.questionIndex + 1}/3问`;
    }
    if (b.action === 'defend') {
      const damage = b.pendingAttack.damage;
      this.$('battleQuizTarget').textContent = `来袭伤害 ${damage}。答对抵消90%，只受到 ${Math.round(damage * 0.1)} 点伤害。`;
    } else {
      const heavy = b.action === 'heavy', reduction = Math.round(b.hero.attack * enemy.resistance);
      const wrongBase = heavy ? [0, 0.1, 0.4][b.questionIndex] * b.hero.attack * 3 : 0;
      const full = this.expectedDamage(b.hero.attack * (heavy ? 3 : 1));
      this.$('battleQuizTarget').textContent = `${enemy.name}${reduction ? `：抗性固定减伤 ${reduction}（角色攻击力×${Math.round(enemy.resistance * 100)}%）` : ''}。${heavy ? `本题答错造成 ${this.expectedDamage(wrongBase)} 伤害；三题全对造成 ${full}。` : `答对造成 ${full} 伤害，答错落空。`}`;
    }
  }

  focusAction() {
    requestAnimationFrame(() => {
      const b = this.battle;
      if (!b || !this.ready || this.busy || !canMove(b)) return;
      this.$(b.phase === 'explore' || !inAttackRange(b) ? 'fieldMoveRight' : b.basicUsed ? (canUseSkill(b) ? 'battleSkill' : 'battleEndTurn') : 'battleAttack')?.focus({ preventScroll: true });
    });
  }

  focusResult() { requestAnimationFrame(() => { if (this.battle?.phase === 'finished') this.$(this.exitAfterSettlement ? 'battleResultLeave' : 'battleRetry').focus({ preventScroll: true }); }); }

  positionEnemyPanel() {
    const b = this.battle;
    if (!b) return;
    const box = gameRect(document.getElementById('worldCanvas')), enemy = b.enemies[0];
    const x = enemy.x - b.cameraX, height = ({ guard: 120, slime: 70, drone: 92, brute: 126 })[enemy.kind];
    const viewport = gameViewport();
    const short = viewport.height <= 520 && viewport.width > viewport.height;
    this.root.style.setProperty('--enemy-x', `${Math.max(105, Math.min(viewport.width - 105, box.left + box.width * x / 640))}px`);
    this.root.style.setProperty('--enemy-y', `${Math.max(short ? 78 : 104, box.top + box.height * (enemy.y - height) / 360 - (short ? 68 : 164))}px`);
    this.root.querySelector('.battle-enemy-panel').style.visibility = x < -20 || x > 660 || b.phase === 'explore' ? 'hidden' : 'visible';
  }

  render() {
    if (!this.battle) return;
    super.render();
    const b = this.battle, enemy = b.enemies[0], range = inAttackRange(b);
    this.$('battleRoute').textContent = `第 ${b.encounter} 区段 · ${CURRENT_CURRICULUM.label}`;
    const player = this.ready && !this.busy && b.phase === 'player';
    this.$('battleEnemyName').textContent = enemy.name;
    this.$('fieldEnemyAttack').textContent = `攻击力 ${enemy.attack}`;
    this.$('fieldEnemyMechanic').textContent = enemy.armorBroken ? '护甲已破除 · 抗性归零' : enemy.exposed ? '核心暴露 · 下次命中附加20伤害' : enemy.mechanic;
    this.root.querySelector('.battle-enemy-type').textContent = range ? '可攻击' : '接近目标';
    this.root.querySelector('.battle-enemy-panel').classList.toggle('in-range', range);
    this.$('battleAttack').disabled = !player || b.basicUsed || !range;
    this.$('battleHeavy').disabled = !player || b.basicUsed || !range;
    this.$('battleLiveScore').textContent = Math.round(this.displayScore);
    this.$('battleTurnHint').textContent = b.phase === 'explore' ? '继续向右前进' : player && !range ? '接近高亮敌人后攻击' : this.$('battleTurnHint').textContent;
    this.$('battleAdvance').hidden = true; this.$('battleCashOut').hidden = true;
    const moving = this.ready && canMove(b);
    for (const id of ['fieldMoveLeft', 'fieldMoveRight']) this.$(id).disabled = !moving;
    this.root.querySelector('.field-movement').classList.toggle('is-locked', !moving);
    this.$('fieldMovementLabel').textContent = b.phase === 'enemy' ? '移动离开预警区' : '左右移动 · A / D';
    this.$('fieldNotice').hidden = !['enemy', 'explore'].includes(b.phase);
    this.$('fieldNotice').textContent = b.phase === 'enemy' ? `${enemy.name}蓄力中，移动躲开地面标记！` : '区域已清空 · 向右移动，继续前进';
    this.$('fieldSettlement').hidden = b.phase !== 'settling';
    this.root.classList.toggle('is-settling', b.phase === 'settling');
    this.$('battleLeave').disabled = !this.ready || b.phase === 'settling';
    if (b.phase === 'explore') this.$('battleRound').textContent = '区域已清空 · 继续前进';
    if (b.phase === 'finished') {
      const s = b.settlement;
      this.$('battleResultTitle').textContent = s.reason === 'defeat' ? '本次出击结束' : '分数已结算';
      this.$('battleResultText').textContent = this.exitAfterSettlement ? '生命与能量已转为分数，即将返回大厅。' : '生命耗尽。带着本次演算的经验，重新出发。';
      this.$('battleScoreHealth').textContent = `${s.initialHp} × 10 = ${s.breakdown.health}`;
      this.$('battleScoreEnergy').textContent = `${s.initialEnergy} × 10 = ${s.breakdown.energy}`;
      this.$('battleResultStats').textContent = `击败 ${b.defeatedCount} 个敌人 · 闪避 ${b.dodgedCount} 次 · 防御 ${b.defendedCount} 次 · 答对 ${b.correctCount}/${b.answeredCount} 题`;
    }
  }
}
