import { gameRect, gameViewport } from './game-viewport.js?v=20261203-preload-rotate';
import { renderMathText } from './math-text.js?v=20261203-quiz-tools';
import {
  ACTIONS, createBattle, selectTarget, beginAction, currentQuestion, submitAnswer,
  continueAction, finishPlayerAction, canUseSkill, castSkill, endPlayerTurn,
  shouldAutoEndTurn, previousQuestionAnswers,
  useQuestionHint, expireDefense, defenseTimeRemaining, DEFENSE_TIME_MS,
  beginDefense, finishEnemyAction, beginAdvance, arriveAtNextEnemy, finishRun, scoreBreakdown
} from './battle.js?v=20261203-quiz-tools';

const ICONS = {
  attack: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="m31 5 10 2-2 10-18 18-8-8Z" fill="currentColor"/><path d="m10 25 14 14M15 34l-9 9M5 37l6 6" fill="none" stroke="currentColor" stroke-width="4"/><path d="m30 13 4 1-14 14-3-3Z" fill="#18303c"/></svg>',
  heavy: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M10 8h10l17 22-9 8L10 16Z" fill="currentColor"/><path d="m25 33 13 13M32 29l-9 9M27 5l12 10M35 5l8 8" fill="none" stroke="currentColor" stroke-width="3"/></svg>',
  skill: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="m24 3 20 21-20 21L4 24Z" fill="none" stroke="currentColor" stroke-width="3"/><path d="m24 12 11 12-11 12-11-12Z" fill="currentColor"/><path d="M24 0v9m24 15h-9M24 48v-9M0 24h9" fill="none" stroke="currentColor" stroke-width="3"/><path d="m24 18 5 6-5 6-5-6Z" fill="#173844"/></svg>'
};

export class BattleUI {
  constructor(root, { onLeave, onState, reducedMotion }) {
    Object.assign(this, { root, onLeave, onState, reducedMotion });
    this.battle = null;
    this.effect = null;
    this.busy = false;
    this.ready = false;
    this.displayEnergy = 0;
    this.session = 0;
    this.timers = new Set();
    this.animations = new Set();
    root.innerHTML = `
      <div class="battle-topline"><div><span id="battleRoute" class="battle-route"></span><span id="battleRound" class="battle-round" role="status"></span></div><button type="button" id="battleLeave" class="hud-button">返回大厅</button></div>
      <div class="battle-enemy-panel"><span class="battle-enemy-type">游荡者</span><strong id="battleEnemyName">丘丘人</strong><div id="battleEnemyBar" class="battle-health enemy-health" role="progressbar" aria-label="敌人生命值"><span></span></div><span id="battleEnemyHp"></span><span class="battle-enemy-attack">攻击力 50</span></div>
      <div class="battle-score-chip">当前得分 <strong id="battleLiveScore">0</strong></div>
      <p id="battleLog" class="battle-log" aria-live="polite"></p>
      <section class="battle-vitals" aria-label="角色状态"><div class="battle-hero-row"><strong id="battleHeroName"></strong><span>攻击力 100</span><span id="battleHeroHp"></span></div><div id="battleHeroBar" class="battle-health hero-health" role="progressbar" aria-label="角色生命值"><span></span></div></section>
      <section class="battle-controls" aria-label="战斗指令">
        <div class="battle-turn-controls"><p id="battleTurnHint"></p><button type="button" id="battleEndTurn" class="secondary-button" hidden>结束回合</button></div>
        <div class="battle-actions">
          <div class="battle-action-wrap attack-wrap"><button type="button" id="battleAttack" class="battle-action action-attack" title="普通攻击：答对造成100伤害，充能10" aria-label="普通攻击：回答一题，伤害100，充能10"><span class="action-icon">${ICONS.attack}</span><span class="action-key" aria-hidden="true">1</span></button><span class="battle-action-name">普通攻击</span><span class="battle-action-hint">1 题 · +10</span></div>
          <div class="battle-action-wrap heavy-wrap"><button type="button" id="battleHeavy" class="battle-action action-heavy" title="重击：三题全对造成300伤害，充能40" aria-label="重击：连续回答三题，最高伤害300，充能40"><span class="action-icon">${ICONS.heavy}</span><span class="action-key" aria-hidden="true">2</span></button><span class="battle-action-name">重击</span><span class="battle-action-hint">3 题 · +40</span></div>
          <div class="battle-action-wrap skill-wrap"><button type="button" id="battleSkill" class="battle-action action-skill" title="战技：消耗70能量，造成500伤害并回复20生命" aria-label="战技：需要70能量，伤害500并回复20生命"><span class="skill-liquid-clip" aria-hidden="true"><span id="battleSkillWater" class="skill-water"></span></span><span class="action-icon">${ICONS.skill}</span><span class="action-key" aria-hidden="true">3</span><span id="battleEnergy" class="battle-energy">0 / 70</span></button><span class="battle-action-name">战技</span><span id="battleSkillHint" class="battle-action-hint">积蓄能量</span></div>
        </div>
      </section>
      <div id="battleQuiz" class="battle-quiz-overlay" hidden>
        <section class="battle-quiz" role="dialog" aria-modal="true" aria-labelledby="battleQuizTitle" aria-describedby="battleQuestion">
          <div id="battleChoices" class="battle-choices" aria-label="选择答案"></div>
          <div class="battle-dialogue frame-panel"><header class="battle-quiz-heading"><div><span id="battleQuizTopic" class="dialog-speaker"></span><h2 id="battleQuizTitle"></h2></div><button type="button" id="battleQuizLeave" class="close-button">退出战斗</button></header><aside id="battleQuestionHistory" class="battle-question-history" aria-label="前题回顾" hidden><p class="question-history-label">前题回顾</p><ol id="battleQuestionHistoryList"></ol></aside><div class="battle-dialogue-body"><div class="battle-question-copy"><p id="battleQuestion" class="battle-question"></p><p id="battleQuizTarget" class="battle-quiz-target"></p></div><div id="battleAnswerPanel" class="battle-answer-panel" hidden><p id="battleFeedback" class="battle-feedback" role="status"></p><button type="button" id="battleQuizContinue" class="primary-button"></button></div></div></div>
        </section>
      </div>
      <div id="battleResult" class="battle-result-overlay" hidden>
        <section class="battle-result frame-panel" role="dialog" aria-modal="true" aria-labelledby="battleResultTitle"><p id="battleResultEyebrow" class="eyebrow">出击记录</p><h2 id="battleResultTitle"></h2><p id="battleResultText"></p><strong id="battleResultScore" class="battle-result-score"></strong><span class="battle-score-caption">累计伤害 + 剩余生命 × 10 + 剩余能量 × 10</span><dl class="battle-score-details"><div><dt>累计伤害</dt><dd id="battleScoreDamage"></dd></div><div><dt>剩余生命</dt><dd id="battleScoreHealth"></dd></div><div><dt>剩余能量</dt><dd id="battleScoreEnergy"></dd></div></dl><p id="battleResultStats" class="battle-result-stats"></p><div class="battle-result-actions"><button type="button" id="battleAdvance" class="primary-button">继续前进</button><button type="button" id="battleCashOut" class="secondary-button">结算本次出击</button><button type="button" id="battleRetry" class="primary-button">重新出发</button><button type="button" id="battleResultLeave" class="secondary-button">返回大厅</button></div></section>
      </div>
      <div id="battleFX" class="battle-fx" aria-hidden="true"></div>`;
    this.$ = id => root.querySelector(`#${id}`);
    root.querySelector('.battle-quiz-heading').insertAdjacentHTML('afterend', `<div class="battle-quiz-support"><button id="battleHint" type="button" class="quiz-hint-button" title="本次出击共可查看3次提示">提示（3/3）</button><div id="battleDefenseTimer" class="defense-timer" hidden><span id="battleDefenseTime" role="timer" aria-live="off">防御剩余20秒</span><div id="battleDefenseTrack" class="defense-timer-track" role="progressbar" aria-label="防御答题剩余时间" aria-valuemin="0" aria-valuemax="20" aria-valuenow="20"><i id="battleDefenseFill"></i></div></div></div><p id="battleHintPanel" class="battle-hint-panel" role="status" hidden></p>`);
    this.$('battleHint').addEventListener('click', () => this.hint());
    this.$('battleAttack').addEventListener('click', () => this.act('attack'));
    this.$('battleHeavy').addEventListener('click', () => this.act('heavy'));
    this.$('battleSkill').addEventListener('click', () => this.skill());
    this.$('battleEndTurn').addEventListener('click', () => this.endTurn());
    this.$('battleQuizContinue').addEventListener('click', () => this.continue());
    this.$('battleAdvance').addEventListener('click', () => this.advance());
    this.$('battleCashOut').addEventListener('click', () => { if (this.battle && finishRun(this.battle)) { this.render(); this.focusResult(); } });
    for (const id of ['battleLeave', 'battleQuizLeave', 'battleResultLeave']) this.$(id).addEventListener('click', () => this.leave());
    this.$('battleRetry').addEventListener('click', () => this.start(this.profile));
    for (const id of ['battleQuiz', 'battleResult']) this.$(id).addEventListener('keydown', event => {
      if (event.key !== 'Tab') return;
      const nodes = [...this.$(id).querySelectorAll('button:not([disabled])')].filter(button => !button.hidden && button.getClientRects().length);
      const first = nodes[0], last = nodes.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    });
    document.addEventListener('keydown', event => {
      if (!this.battle || !this.ready || this.busy || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (this.battle.phase === 'question' && '1234abcd'.includes(key) && key.length === 1) {
        event.preventDefault(); this.answer('abcd'.includes(key) ? 'abcd'.indexOf(key) : Number(key) - 1);
      } else if (this.battle.phase === 'feedback' && key === 'enter') { event.preventDefault(); this.continue(); }
      else if (this.battle.phase === 'player') {
        if (key === '1') { event.preventDefault(); this.act('attack'); }
        else if (key === '2') { event.preventDefault(); this.act('heavy'); }
        else if (key === '3') { event.preventDefault(); this.skill(); }
        else if (key === ' ' && this.battle.basicUsed) { event.preventDefault(); this.endTurn(); }
      }
    });
    window.addEventListener('resize', () => requestAnimationFrame(() => this.positionEnemyPanel()));
  }

  later(callback, milliseconds) {
    const session = this.session;
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      if (this.battle && this.session === session) callback();
    }, this.reducedMotion() ? 0 : milliseconds);
    this.timers.add(timer);
  }

  start(profile, { ready = true } = {}) {
    this.stop();
    this.profile = { ...profile };
    this.battle = createBattle(profile);
    this.ready = ready;
    this.displayEnergy = 0;
    this.root.hidden = false;
    document.body.classList.add('battling');
    this.render();
    if (ready) this.focusAction();
    return this.battle;
  }

  unlock() { if (this.battle) { this.ready = true; this.render(); this.focusAction(); } }

  stop() {
    this.clearDefenseTimer();
    this.session += 1;
    for (const timer of this.timers) clearTimeout(timer);
    for (const animation of this.animations) animation.cancel();
    this.timers.clear(); this.animations.clear();
    this.$('battleFX').replaceChildren();
    this.battle = null; this.effect = null; this.busy = false; this.ready = false;
    this.root.hidden = true;
    this.$('battleQuiz').hidden = true;
    this.$('battleResult').hidden = true;
    this.root.classList.remove('is-question', 'is-travelling');
    document.body.classList.remove('battling');
    this.onState(null);
  }

  leave() { if (!this.ready) return; this.stop(); this.onLeave(); }
  select(enemyId) { if (this.battle && this.ready && !this.busy && selectTarget(this.battle, enemyId)) this.render(); }

  act(action) {
    if (!this.battle || !this.ready || this.busy || !beginAction(this.battle, action)) return;
    this.render(); this.focusChoices();
  }

  skill() {
    if (!this.battle || !this.ready || this.busy) return;
    const result = castSkill(this.battle);
    if (result) this.playPlayerAction(result);
  }

  answer(index) {
    if (!this.battle || !this.ready || this.busy) return;
    const expired = expireDefense(this.battle);
    if (expired) { this.clearDefenseTimer(); this.playEnemyAction(expired); return; }
    const battle = this.battle, feedback = submitAnswer(battle, index);
    if (!feedback) return;
    this.render();
    if (feedback.correct && ['attack', 'heavy'].includes(battle.action)) {
      this.later(() => {
        if (this.battle === battle && battle.phase === 'feedback' && battle.lastAnswer === feedback) this.continue();
      }, 340);
    } else {
      requestAnimationFrame(() => { if (this.battle === battle && battle.phase === 'feedback') this.$('battleQuizContinue').focus({ preventScroll: true }); });
    }
  }

  continue() {
    if (!this.battle || !this.ready || this.busy) return;
    const result = continueAction(this.battle);
    if (!result) return;
    if (result.kind === 'next-question') { this.render(); this.focusChoices(); }
    else if (result.kind === 'enemy') this.playEnemyAction(result);
    else this.playPlayerAction(result);
  }

  clearDefenseTimer() { clearTimeout(this.defenseTimer); this.defenseTimer = null; }

  hint() {
    if (!this.battle || !this.ready || this.busy) return;
    const expired = expireDefense(this.battle);
    if (expired) { this.clearDefenseTimer(); this.playEnemyAction(expired); return; }
    if (!useQuestionHint(this.battle)) return;
    this.render(); this.focusChoices();
  }

  syncDefenseTimer() {
    this.clearDefenseTimer();
    const b = this.battle, session = this.session;
    const active = b?.phase === 'question' && b.action === 'defend';
    this.$('battleDefenseTimer').hidden = !active;
    if (!active) return;
    const tick = () => {
      if (this.battle !== b || this.session !== session || b.phase !== 'question' || b.action !== 'defend') return;
      const outcome = expireDefense(b);
      if (outcome) { this.clearDefenseTimer(); this.playEnemyAction(outcome); return; }
      const remaining = defenseTimeRemaining(b), seconds = Math.ceil(remaining / 1000);
      this.$('battleDefenseTime').textContent = `防御剩余 ${seconds} 秒`;
      this.$('battleDefenseFill').style.transform = `scaleX(${remaining / DEFENSE_TIME_MS})`;
      this.$('battleDefenseTrack').setAttribute('aria-valuenow', String(seconds));
      this.$('battleDefenseTimer').classList.toggle('is-urgent', remaining <= 5000);
      // This is real elapsed time, independent of animation/reduced-motion settings.
      this.defenseTimer = setTimeout(tick, 100);
    };
    tick();
  }

  chargeOrbs(amount) {
    if (!amount || this.reducedMotion()) return;
    const canvas = document.getElementById('worldCanvas');
    const box = gameRect(canvas);
    const target = gameRect(this.$('battleSkill'));
    const fromX = box.left + box.width * 164 / 640, fromY = box.top + box.height * 202 / 360;
    const toX = target.left + target.width / 2, toY = target.top + target.height / 2;
    const count = Math.max(2, Math.min(4, Math.ceil(amount / 10)));
    for (let i = 0; i < count; i++) {
      const orb = document.createElement('span'); orb.className = 'energy-orb';
      orb.style.left = `${fromX}px`; orb.style.top = `${fromY}px`;
      this.$('battleFX').appendChild(orb);
      const dx = toX - fromX, dy = toY - fromY;
      const animation = orb.animate([
        { transform: 'translate(-50%, -50%) scale(.3)', opacity: 0 },
        { transform: `translate(${i * 8 - 15}px, ${-24 - i * 6}px) scale(1.2)`, opacity: 1, offset: 0.18 },
        { transform: `translate(${dx * 0.5}px, ${dy * 0.4 - 75}px) scale(1)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${dx}px, ${dy}px) scale(.25)`, opacity: 0.3 }
      ], { duration: 520, delay: i * 65, easing: 'cubic-bezier(.2,.4,.55,1)', fill: 'both' });
      this.animations.add(animation);
      animation.onfinish = () => { orb.remove(); this.animations.delete(animation); };
    }
  }

  playPlayerAction(result) {
    this.busy = true;
    const skill = result.action === 'skill';
    this.displayEnergy = skill ? result.energyAfter : result.energyBefore;
    this.effect = { ...result, startTime: performance.now() / 1000, duration: skill ? 1.5 : 1.12 };
    this.render();
    if (result.energyGained) this.later(() => this.chargeOrbs(result.energyGained), 180);
    this.later(() => { this.displayEnergy = result.energyAfter; this.render(); }, 920);
    this.later(() => {
      this.effect = null;
      finishPlayerAction(this.battle);
      this.busy = false;
      if (shouldAutoEndTurn(this.battle)) { this.endTurn(); return; }
      this.render();
      if (this.battle.phase === 'victory') this.focusResult(); else this.focusAction();
    }, skill ? 1540 : 1160);
  }

  endTurn() {
    if (!this.battle || !this.ready || this.busy || !endPlayerTurn(this.battle)) return;
    this.busy = true;
    this.effect = { kind: 'windup', enemyId: 'guard', startTime: performance.now() / 1000, duration: 0.65 };
    this.render();
    this.later(() => {
      this.effect = null; this.busy = false;
      beginDefense(this.battle);
      this.render(); this.focusChoices();
    }, 680);
  }

  playEnemyAction(result) {
    this.busy = true;
    this.effect = { ...result, startTime: performance.now() / 1000, duration: 0.85 };
    this.render();
    this.later(() => {
      this.effect = null; this.busy = false;
      finishEnemyAction(this.battle);
      this.render();
      if (this.battle.phase === 'defeat') this.focusResult(); else this.focusAction();
    }, 900);
  }

  advance() {
    if (!this.battle || !this.ready || this.busy || !beginAdvance(this.battle)) return;
    this.busy = true;
    this.effect = { kind: 'travel', startTime: performance.now() / 1000, duration: 1.3 };
    this.render();
    this.later(() => { arriveAtNextEnemy(this.battle); this.render(); }, 700);
    this.later(() => { this.effect = null; this.busy = false; this.render(); this.focusAction(); }, 1340);
  }

  focusChoices() { requestAnimationFrame(() => { if (this.battle?.phase === 'question') this.$('battleChoices').querySelector('button')?.focus({ preventScroll: true }); }); }
  focusAction() {
    requestAnimationFrame(() => {
      if (this.battle?.phase !== 'player' || !this.ready || this.busy) return;
      this.$(this.battle.basicUsed ? (canUseSkill(this.battle) ? 'battleSkill' : 'battleEndTurn') : 'battleAttack').focus({ preventScroll: true });
    });
  }
  focusResult() { requestAnimationFrame(() => { if (this.battle && ['victory', 'defeat', 'finished'].includes(this.battle.phase)) this.$(this.battle.phase === 'victory' ? 'battleAdvance' : 'battleRetry').focus({ preventScroll: true }); }); }

  renderQuestion() {
    const b = this.battle, question = currentQuestion(b), feedback = b.phase === 'feedback';
    const defense = b.action === 'defend';
    const automatic = feedback && b.lastAnswer.correct && !defense;
    this.$('battleQuizTopic').textContent = `${defense ? '防御协议' : '智能体'} · ${question.topic}`;
    this.$('battleQuizTitle').textContent = defense ? '防御演算' : `${ACTIONS[b.action].name} · 第 ${b.questionIndex + 1} 题 / ${b.questions.length}`;
    renderMathText(this.$('battleQuestion'), question.prompt);
    this.$('battleHint').textContent = b.currentHint ? `提示已查看（剩${b.hintsRemaining}次）` : `提示（${b.hintsRemaining}/3）`;
    this.$('battleHint').disabled = feedback || !!b.currentHint || b.hintsRemaining <= 0;
    this.$('battleHintPanel').hidden = !b.currentHint;
    if (b.currentHint) renderMathText(this.$('battleHintPanel'), b.currentHint);
    this.renderQuestionHistory();
    this.$('battleQuizTarget').textContent = defense ? '来袭伤害 50。答对抵消 90%，仅受到 5 点伤害。' : b.action === 'heavy' ? `本题答对${b.questionIndex === 2 ? '造成 300 伤害' : '继续蓄力'}；答错则重击结束，造成 ${[0, 30, 120][b.questionIndex]} 伤害。` : '答对造成 100 伤害，答错则攻击落空。';
    this.$('battleChoices').replaceChildren();
    question.choices.forEach((choice, index) => {
      const button = document.createElement('button'); button.type = 'button';
      const letter = document.createElement('span'); letter.className = 'answer-letter'; letter.textContent = 'ABCD'[index];
      const content = document.createElement('span'); renderMathText(content, choice);
      button.append(letter, content); button.disabled = feedback;
      if (feedback && index === question.correctIndex) button.classList.add('is-correct');
      if (feedback && !b.lastAnswer.correct && index === b.lastAnswer.choiceIndex) button.classList.add('is-wrong');
      button.addEventListener('click', () => this.answer(index));
      this.$('battleChoices').appendChild(button);
    });
    this.$('battleAnswerPanel').hidden = !feedback;
    this.$('battleQuizContinue').hidden = automatic;
    if (feedback) {
      this.$('battleFeedback').classList.toggle('is-wrong', !b.lastAnswer.correct);
      renderMathText(this.$('battleFeedback'), `${b.lastAnswer.correct ? '演算正确。' : `正确答案：${question.choices[question.correctIndex]}。`} ${b.lastAnswer.explanation}`);
      this.$('battleQuizContinue').textContent = defense ? (b.lastAnswer.correct ? '展开防御' : '承受攻击') : '继续';
    }
    this.syncDefenseTimer();
  }

  renderQuestionHistory() {
    const history = previousQuestionAnswers(this.battle), list = this.$('battleQuestionHistoryList');
    list.replaceChildren();
    this.$('battleQuestionHistory').hidden = !history.length;
    for (const answer of history) {
      const item = document.createElement('li');
      const step = document.createElement('span'); step.className = 'question-history-step';
      step.textContent = `第${answer.step}问 · ${answer.correct ? '已答对' : '已作答'}`;
      const prompt = document.createElement('p'); renderMathText(prompt, answer.prompt);
      const choice = document.createElement('p'); choice.className = 'question-history-choice'; renderMathText(choice, `你的答案：${answer.choice}`);
      item.append(step, prompt, choice); list.appendChild(item);
    }
  }

  setHealth(id, value, max) {
    const bar = this.$(id);
    bar.setAttribute('aria-valuenow', value); bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', max);
    bar.firstElementChild.style.width = `${value / max * 100}%`;
  }

  positionEnemyPanel() {
    if (!this.battle) return;
    const box = gameRect(document.getElementById('worldCanvas'));
    const viewport = gameViewport();
    const short = viewport.height <= 520 && viewport.width > viewport.height;
    this.root.style.setProperty('--enemy-x', `${box.left + box.width * 464 / 640}px`);
    this.root.style.setProperty('--enemy-y', `${Math.max(short ? 78 : 142, box.top + box.height * 116 / 360 - (short ? 60 : 90))}px`);
  }

  render() {
    const b = this.battle;
    if (!b) return;
    this.onState(b);
    this.positionEnemyPanel();
    const canAct = this.ready && !this.busy && b.phase === 'player';
    const quiz = ['question', 'feedback'].includes(b.phase);
    const defense = b.action === 'defend' && quiz;
    const owner = defense ? '敌方回合 · 防御' : ({ player: '你的回合', question: '演算中', feedback: '演算中', enemy: '敌方回合', 'resolve-player': '攻击发动', 'resolve-enemy': '防御结算', victory: '敌人已被击败', defeat: '出击结束', finished: '出击结算', travel: '正在前进' }[b.phase] || '行动中');
    this.$('battleRoute').textContent = `第 ${b.encounter} 区段`;
    this.$('battleRound').textContent = `第 ${b.round} 回合 · ${owner}`;
    this.$('battleHeroName').textContent = b.hero.name;
    this.$('battleHeroHp').textContent = `${b.hero.hp} / ${b.hero.maxHp}`;
    this.setHealth('battleHeroBar', b.hero.hp, b.hero.maxHp);
    const enemy = b.enemies[0];
    this.$('battleEnemyHp').textContent = `${enemy.hp} / ${enemy.maxHp}`;
    this.setHealth('battleEnemyBar', enemy.hp, enemy.maxHp);
    this.root.querySelector('.battle-enemy-panel').classList.toggle('is-defeated', enemy.hp <= 0);
    this.$('battleLog').textContent = b.log.at(-1);
    this.$('battleAttack').disabled = !canAct || b.basicUsed;
    this.$('battleHeavy').disabled = !canAct || b.basicUsed;
    this.$('battleSkill').disabled = !canAct || !canUseSkill(b);
    this.$('battleLeave').disabled = !this.ready;
    this.$('battleEndTurn').hidden = !(b.basicUsed && b.phase === 'player');
    this.$('battleEndTurn').disabled = !canAct;
    if (!this.busy) this.displayEnergy = b.hero.energy;
    const energy = Math.max(0, Math.min(b.hero.maxEnergy, this.displayEnergy));
    this.$('battleSkillWater').style.height = `${energy / b.hero.maxEnergy * 100}%`;
    this.$('battleEnergy').textContent = `${energy} / ${b.hero.maxEnergy}`;
    this.$('battleSkill').classList.toggle('is-charged', energy >= b.hero.maxEnergy);
    this.$('battleSkill').setAttribute('aria-label', `战技，能量 ${energy} / 70。${energy >= 70 ? '已充满，造成500伤害并回复20生命。' : '尚未充满。'}`);
    this.$('battleSkillHint').textContent = energy >= 70 ? '可释放' : '积蓄能量';
    this.$('battleTurnHint').textContent = canAct ? b.basicUsed ? (canUseSkill(b) ? '可追加战技，或结束回合' : '本回合攻击已完成') : '选择普攻或重击' : '';
    this.$('battleLiveScore').textContent = scoreBreakdown(b).total;
    this.$('battleQuiz').hidden = !quiz;
    this.root.classList.toggle('is-question', quiz);
    this.root.classList.toggle('is-travelling', this.effect?.kind === 'travel');
    if (quiz) this.renderQuestion(); else this.clearDefenseTimer();
    const result = !this.busy && ['victory', 'defeat', 'finished'].includes(b.phase);
    this.$('battleResult').hidden = !result;
    if (result) {
      const victory = b.phase === 'victory', score = scoreBreakdown(b);
      this.$('battleResultEyebrow').textContent = victory ? `第 ${b.encounter} 区段 · 清空` : '出击记录';
      this.$('battleResultTitle').textContent = victory ? '通道已开启' : b.phase === 'defeat' ? '生命信号中断' : '本次出击已结算';
      this.$('battleResultText').textContent = victory ? `保留 ${b.hero.hp} 点生命与 ${b.hero.energy} 点能量，继续前往下一个敌人。` : b.phase === 'defeat' ? '生命耗尽，本次游戏结束。' : '带着演算所得，回到地下设施。';
      this.$('battleResultScore').textContent = score.total;
      this.$('battleScoreDamage').textContent = score.damage;
      this.$('battleScoreHealth').textContent = `${b.hero.hp} × 10 = ${score.health}`;
      this.$('battleScoreEnergy').textContent = `${b.hero.energy} × 10 = ${score.energy}`;
      this.$('battleResultStats').textContent = `击败 ${b.defeatedCount} 个敌人 · 答对 ${b.correctCount} / ${b.answeredCount} 题 · 成功防御 ${b.defendedCount} 次`;
      this.$('battleAdvance').hidden = !victory;
      this.$('battleCashOut').hidden = !victory;
      this.$('battleRetry').hidden = victory;
    }
  }
}
