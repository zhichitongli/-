import { QUESTION_BANK, ACTIVE_QUESTION_BANK, ACTIVE_HEAVY_CHAINS, isQuestionInScope, shuffleQuestion } from './questions.js';
import { questionHint } from './question-hints.js';

export const HINTS_PER_RUN = 3;
export const DEFENSE_TIME_MS = 20000;

export const HERO_STATS = Object.freeze({ maxHp: 200, attack: 100, maxEnergy: 70 });
export const FIELD = Object.freeze({ spawnX: 152, laneY: 236, enemyX: 464, spacing: 560, reach: 112, speed: 142 });
export const ACTIONS = Object.freeze({
  attack: Object.freeze({ id: 'attack', name: '普通攻击', questions: 1, multiplier: 1, energy: 10 }),
  heavy: Object.freeze({ id: 'heavy', name: '重击', questions: 3, multiplier: 3, energy: 40 }),
  skill: Object.freeze({ id: 'skill', name: '战技', questions: 0, multiplier: 5, cost: 70, healing: 0.2 })
});
export const ENEMIES = Object.freeze([
  Object.freeze({ kind: 'guard', name: '丘丘人', maxHp: 1000, attack: 50, resistance: 0, pattern: 'melee', windup: 1.1, radius: 50, color: '#e9ae62', mechanic: '挥棍突进；移动离开金色预警区可闪避。' }),
  Object.freeze({ kind: 'slime', name: '琥珀史莱姆', maxHp: 800, attack: 42, resistance: 0.2, pattern: 'jump', windup: 1.35, radius: 56, color: '#efb54a', mechanic: '跃起压击；每次减伤等于角色攻击力的20%。' }),
  Object.freeze({ kind: 'drone', name: '棱镜哨机', maxHp: 700, attack: 46, resistance: 0, pattern: 'beam', windup: 1.2, radius: 36, color: '#dc94f3', mechanic: '锁定射线；闪避后暴露核心，下一次命中附加20伤害。' }),
  Object.freeze({ kind: 'brute', name: '锈甲守卫', maxHp: 1100, attack: 58, resistance: 0.35, pattern: 'ram', windup: 1.6, radius: 68, color: '#9bcea4', mechanic: '蓄力冲撞；完整重击或战技可破除35%攻击力减伤护甲。' })
]);

function log(battle, message) {
  battle.log.push(message);
  if (battle.log.length > 6) battle.log.shift();
}

function drawQuestions(battle, count) {
  const picked = [];
  while (picked.length < count) {
    if (!battle.deck.length) {
      battle.deck = [...battle.bank];
      for (let i = battle.deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.max(0, Math.min(0.999999, battle.random())) * (i + 1));
        [battle.deck[i], battle.deck[j]] = [battle.deck[j], battle.deck[i]];
      }
    }
    const candidate = battle.deck.shift();
    if (!picked.some(question => question.id === candidate.id)) picked.push(candidate);
  }
  return picked.map(question => shuffleQuestion(question, battle.random));
}

function drawChain(battle) {
  if (!battle.chainDeck.length) {
    battle.chainDeck = [...battle.heavyChains];
    for (let i = battle.chainDeck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.max(0, Math.min(0.999999, battle.random())) * (i + 1));
      [battle.chainDeck[i], battle.chainDeck[j]] = [battle.chainDeck[j], battle.chainDeck[i]];
    }
    if (battle.chainDeck.length > 1 && battle.chainDeck[0].id === battle.lastChainId) [battle.chainDeck[0], battle.chainDeck[1]] = [battle.chainDeck[1], battle.chainDeck[0]];
  }
  const chain = battle.chainDeck.shift();
  battle.lastChainId = chain.id;
  battle.activeChain = { id: chain.id, title: chain.title, chapter: chain.chapter, topic: chain.topic };
  return chain.questions.map(question => shuffleQuestion(question, battle.random));
}

export function createEnemy(encounter = 1, defeatedCount = encounter - 1) {
  const template = ENEMIES[(encounter - 1) % ENEMIES.length];
  const maxHp = Math.round(template.maxHp * (1 + Math.min(0.5, defeatedCount * 0.02)));
  const attack = Math.round(template.attack * (1 + Math.min(0.25, defeatedCount * 0.01)));
  return { ...template, id: `${template.kind}-${encounter}`, maxHp, hp: maxHp, attack,
    x: FIELD.enemyX + (encounter - 1) * FIELD.spacing, y: FIELD.laneY, exposed: false, armorBroken: false };
}

export function createBattle(profile, { random = Math.random, now = () => Date.now(), questions = ACTIVE_QUESTION_BANK, heavyChains = questions === ACTIVE_QUESTION_BANK || questions === QUESTION_BANK ? ACTIVE_HEAVY_CHAINS : [] } = {}) {
  // Enforce the policy at the battle boundary as well as in the default pools.
  // Untagged custom fixtures are allowed; tagged later-chapter questions are not.
  const enabledQuestions = questions.filter(question => question.chapter == null || isQuestionInScope(question));
  const enabledChains = heavyChains.filter(chain => isQuestionInScope(chain) && chain.questions.every(question => isQuestionInScope(question)));
  if (enabledQuestions.length < 3 || new Set(enabledQuestions.map(q => q.id)).size < 3) throw new Error('当前课程范围内至少需要三道不同的题。');
  return {
    hero: { name: profile.name, ...HERO_STATS, hp: HERO_STATS.maxHp, energy: 0, x: FIELD.spawnX, y: FIELD.laneY, direction: 'right', moving: false },
    enemies: [createEnemy()], targetId: 'guard-1', cameraX: 0, nextGateX: null,
    phase: 'player', round: 1, encounter: 1, defeatedCount: 0,
    basicUsed: false, skillUsed: false,
    action: null, questions: [], questionIndex: 0, answers: [], lastAnswer: null, lastAction: null,
    answeredCount: 0, correctCount: 0, defendedCount: 0, dodgedCount: 0, totalDamage: 0,
    pendingAttack: null, settlement: null, convertedScore: 0,
    now, defenseDeadline: null, hintsRemaining: HINTS_PER_RUN, hintsUsed: 0, currentHint: null,
    bank: enabledQuestions, deck: [], random, heavyChains: enabledChains, chainDeck: [], activeChain: null, lastChainId: null,
    log: ['向右移动，接近高亮的敌人后即可攻击。']
  };
}

export function scoreBreakdown(battle) {
  if (battle.settlement) return { ...battle.settlement.breakdown };
  const damage = battle.totalDamage;
  const health = Math.max(0, battle.hero.hp) * 10;
  const energy = battle.hero.energy * 10;
  return { damage, health, energy, total: damage + health + energy };
}

export const earnedScore = battle => battle.totalDamage + battle.convertedScore;
export const canMove = battle => ['player', 'explore', 'enemy'].includes(battle.phase);
export const inAttackRange = battle => battle.enemies[0].hp > 0 && Math.abs(battle.hero.x - battle.enemies[0].x) <= FIELD.reach;

export function moveHero(battle, direction, seconds) {
  battle.hero.moving = false;
  if (!canMove(battle) || !Number.isFinite(direction) || !Number.isFinite(seconds)) return false;
  const dx = Math.max(-1, Math.min(1, direction)) * FIELD.speed * Math.max(0, Math.min(0.1, seconds));
  const enemy = battle.enemies[0];
  const right = enemy.hp > 0 ? enemy.x - 45 : enemy.x + FIELD.spacing;
  const x = Math.max(65, Math.min(right, battle.hero.x + dx));
  battle.hero.moving = Math.abs(x - battle.hero.x) > 0.001;
  if (battle.hero.moving) battle.hero.direction = dx < 0 ? 'left' : 'right';
  battle.hero.x = x;
  battle.cameraX = Math.max(0, x - 220);
  if (battle.phase === 'explore' && x >= battle.nextGateX) arriveAtNextEnemy(battle);
  return battle.hero.moving;
}

export function selectTarget(battle, targetId) {
  if (battle.phase !== 'player' || !battle.enemies.some(enemy => enemy.id === targetId && enemy.hp > 0)) return false;
  battle.targetId = targetId;
  return true;
}

export function canUseSkill(battle) {
  return battle.phase === 'player' && inAttackRange(battle) && !battle.skillUsed && battle.hero.energy >= ACTIONS.skill.cost;
}

export const shouldAutoEndTurn = battle => battle.phase === 'player' && battle.basicUsed && !canUseSkill(battle);

// Only expose earlier, actually answered steps; never leak a later answer.
export function previousQuestionAnswers(battle) {
  if (battle.action !== 'heavy') return [];
  return battle.questions.slice(0, battle.questionIndex).flatMap((question, index) => {
    const answer = battle.answers[index];
    return answer?.questionId === question.id ? [{
      step: index + 1, prompt: question.prompt,
      choice: question.choices[answer.choiceIndex], correct: answer.correct
    }] : [];
  });
}

function prepareQuestions(battle, action, count) {
  battle.action = action;
  battle.activeChain = null;
  battle.questions = action === 'heavy' && battle.heavyChains.length ? drawChain(battle) : drawQuestions(battle, count);
  battle.questionIndex = 0;
  battle.answers = [];
  battle.lastAnswer = null;
  battle.currentHint = null;
  battle.defenseDeadline = action === 'defend' ? battle.now() + DEFENSE_TIME_MS : null;
  battle.phase = 'question';
  battle.hero.moving = false;
}

export function beginAction(battle, actionId) {
  if (battle.phase !== 'player' || !inAttackRange(battle) || battle.basicUsed || !['attack', 'heavy'].includes(actionId)) return false;
  if (!battle.enemies.some(enemy => enemy.hp > 0)) return false;
  prepareQuestions(battle, actionId, ACTIONS[actionId].questions);
  return true;
}

export function currentQuestion(battle) { return battle.questions[battle.questionIndex] || null; }

export function defenseTimeRemaining(battle, now = battle.now()) {
  return battle.phase === 'question' && battle.action === 'defend' && battle.defenseDeadline != null
    ? Math.max(0, battle.defenseDeadline - now) : 0;
}

export function useQuestionHint(battle) {
  if (battle.phase !== 'question' || !currentQuestion(battle)) return null;
  if (battle.action === 'defend' && !defenseTimeRemaining(battle)) return null;
  if (battle.currentHint) return battle.currentHint;
  if (battle.hintsRemaining <= 0) return null;
  battle.currentHint = questionHint(currentQuestion(battle));
  battle.hintsRemaining -= 1;
  battle.hintsUsed += 1;
  return battle.currentHint;
}

export function expireDefense(battle, now = battle.now()) {
  if (battle.phase !== 'question' || battle.action !== 'defend' || battle.defenseDeadline == null || now < battle.defenseDeadline) return null;
  const question = currentQuestion(battle);
  battle.lastAnswer = { correct: false, choiceIndex: -1, correctIndex: question.correctIndex, explanation: question.explanation, timedOut: true };
  battle.answers.push({ questionId: question.id, ...battle.lastAnswer });
  battle.answeredCount += 1;
  battle.defenseDeadline = null;
  battle.phase = 'feedback';
  const result = continueAction(battle);
  result.timedOut = true;
  return result;
}

export function submitAnswer(battle, choiceIndex) {
  if (battle.phase !== 'question') return null;
  if (battle.action === 'defend' && !defenseTimeRemaining(battle)) return null;
  const question = currentQuestion(battle);
  if (!question || !Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= question.choices.length) return null;
  const correct = choiceIndex === question.correctIndex;
  battle.lastAnswer = { correct, choiceIndex, correctIndex: question.correctIndex, explanation: question.explanation };
  battle.answers.push({ questionId: question.id, ...battle.lastAnswer });
  battle.answeredCount += 1;
  if (correct) battle.correctCount += 1;
  battle.phase = 'feedback';
  battle.defenseDeadline = null;
  return battle.lastAnswer;
}

function hitEnemy(battle, baseDamage, action) {
  const enemy = battle.enemies.find(item => item.id === battle.targetId);
  const reduction = baseDamage > 0 ? Math.round(battle.hero.attack * enemy.resistance) : 0;
  const exposureBonus = baseDamage > 0 && enemy.exposed ? Math.round(battle.hero.attack * 0.2) : 0;
  const damage = Math.max(0, baseDamage - reduction + exposureBonus);
  const appliedDamage = Math.min(enemy.hp, Math.max(0, damage));
  enemy.hp -= appliedDamage;
  if (damage > 0) enemy.exposed = false;
  const armorBroken = enemy.kind === 'brute' && !enemy.armorBroken && damage > 0 && (action === 'skill' || action === 'heavy' && baseDamage >= battle.hero.attack * 3);
  if (armorBroken) { enemy.armorBroken = true; enemy.resistance = 0; }
  // Count health actually removed so overkill cannot inflate the run score.
  battle.totalDamage += appliedDamage;
  return { targetId: enemy.id, damage, baseDamage, resistanceReduction: reduction, appliedDamage, exposureBonus, armorBroken };
}

export function continueAction(battle) {
  if (battle.phase !== 'feedback') return null;
  if (battle.action === 'defend') {
    const enemy = battle.enemies[0];
    const defended = battle.lastAnswer.correct;
    const incoming = battle.pendingAttack?.damage || enemy.attack;
    const damage = defended ? Math.round(incoming * 0.1) : incoming;
    const appliedDamage = Math.min(battle.hero.hp, damage);
    battle.hero.hp -= appliedDamage;
    if (defended) battle.defendedCount += 1;
    battle.lastAction = { kind: 'enemy', enemyId: enemy.id, damage, appliedDamage, defended, pattern: enemy.pattern, targetX: battle.pendingAttack?.targetX ?? battle.hero.x };
    battle.phase = 'resolve-enemy';
    log(battle, defended ? `防御成功，抵消 90% 伤害。你受到 ${damage} 点伤害。` : `${battle.lastAnswer.timedOut ? '20秒内未作答，防御超时' : '防御失败'}，你受到 ${damage} 点伤害。`);
    return battle.lastAction;
  }
  const action = ACTIONS[battle.action];
  if (battle.lastAnswer.correct && battle.questionIndex + 1 < battle.questions.length) {
    battle.questionIndex += 1;
    battle.lastAnswer = null;
    battle.currentHint = null;
    battle.phase = 'question';
    return { kind: 'next-question' };
  }
  let fraction = battle.lastAnswer.correct ? 1 : 0;
  if (action.id === 'heavy' && !battle.lastAnswer.correct) fraction = [0, 0.1, 0.4][battle.questionIndex];
  const damage = Math.round(battle.hero.attack * action.multiplier * fraction);
  const energyBefore = battle.hero.energy;
  battle.hero.energy = Math.min(battle.hero.maxEnergy, energyBefore + action.energy);
  battle.basicUsed = true;
  battle.lastAction = {
    kind: 'player', action: action.id, name: action.name, ...hitEnemy(battle, damage, action.id),
    correct: battle.answers.filter(answer => answer.correct).length, total: action.questions,
    energyBefore, energyAfter: battle.hero.energy, energyGained: battle.hero.energy - energyBefore
  };
  battle.phase = 'resolve-player';
  battle.hero.direction = 'right';
  log(battle, `${action.name}${battle.lastAction.damage ? `造成 ${battle.lastAction.damage} 点伤害` : '未命中'}，获得 ${battle.lastAction.energyGained} 点能量。${battle.lastAction.armorBroken ? '敌人护甲已破除！' : ''}`);
  return battle.lastAction;
}

export function castSkill(battle) {
  if (!canUseSkill(battle) || !battle.enemies.some(enemy => enemy.hp > 0)) return null;
  const energyBefore = battle.hero.energy;
  battle.hero.energy -= ACTIONS.skill.cost;
  battle.skillUsed = true;
  const healing = Math.min(battle.hero.maxHp - battle.hero.hp, Math.round(battle.hero.attack * ACTIONS.skill.healing));
  battle.hero.hp += healing;
  battle.action = 'skill';
  battle.lastAction = {
    kind: 'player', action: 'skill', name: '战技',
    ...hitEnemy(battle, battle.hero.attack * ACTIONS.skill.multiplier, 'skill'),
    healing, energyBefore, energyAfter: battle.hero.energy, energyGained: 0
  };
  battle.phase = 'resolve-player';
  battle.hero.direction = 'right';
  log(battle, `战技释放，造成 ${battle.lastAction.damage} 点伤害，回复 ${healing} 点生命。`);
  return battle.lastAction;
}

export function finishPlayerAction(battle) {
  if (battle.phase !== 'resolve-player') return false;
  if (battle.enemies.every(enemy => enemy.hp <= 0)) {
    battle.phase = 'explore';
    battle.defeatedCount += 1;
    battle.nextGateX = battle.enemies[0].x + 180;
    log(battle, '敌人已被击败。向右继续行走，前往下一区段。');
  } else {
    battle.phase = 'player';
    log(battle, battle.basicUsed ? (canUseSkill(battle) ? '能量已满，可以追加战技，或结束回合。' : '本回合攻击已完成，敌人即将行动。') : '战技已释放，还可以选择一次普通攻击或重击。');
  }
  return true;
}

export function endPlayerTurn(battle) {
  if (battle.phase !== 'player' || !battle.basicUsed) return false;
  battle.phase = 'enemy';
  battle.action = null;
  const enemy = battle.enemies[0];
  battle.pendingAttack = { pattern: enemy.pattern, targetX: battle.hero.x, originX: enemy.x, radius: enemy.radius, damage: enemy.attack, windup: enemy.windup };
  battle.defenseDeadline = null;
  log(battle, `${enemy.name}正在蓄力。左右移动离开预警区域，或准备答题防御。`);
  return true;
}

export function beginDefense(battle) {
  if (battle.phase !== 'enemy' || battle.enemies[0].hp <= 0) return false;
  if (Math.abs(battle.hero.x - battle.pendingAttack.targetX) > battle.pendingAttack.radius) {
    const enemy = battle.enemies[0];
    battle.dodgedCount += 1;
    if (enemy.kind === 'drone') enemy.exposed = true;
    battle.lastAction = { kind: 'enemy', enemyId: enemy.id, damage: 0, appliedDamage: 0, dodged: true, pattern: enemy.pattern, targetX: battle.pendingAttack.targetX };
    battle.phase = 'resolve-enemy';
    log(battle, `闪避成功，未受到伤害。${enemy.exposed ? '哨机核心暴露，下次命中附加20伤害。' : ''}`);
    return 'dodged';
  }
  prepareQuestions(battle, 'defend', 1);
  return 'question';
}

export function finishEnemyAction(battle) {
  if (battle.phase !== 'resolve-enemy') return false;
  if (battle.hero.hp === 0) {
    battle.phase = 'defeat';
    log(battle, '生命耗尽，本次出击结束。');
  } else {
    battle.phase = 'player';
    battle.round += 1;
    battle.basicUsed = false;
    battle.skillUsed = false;
    battle.action = null;
    battle.pendingAttack = null;
    log(battle, '轮到你行动。选择普通攻击或重击。');
  }
  return true;
}

export function beginAdvance(battle) {
  return battle.phase === 'explore';
}

export function arriveAtNextEnemy(battle) {
  if (battle.phase !== 'explore' || battle.hero.x < battle.nextGateX) return false;
  battle.encounter += 1;
  battle.round = 1;
  battle.enemies = [createEnemy(battle.encounter, battle.defeatedCount)];
  battle.targetId = battle.enemies[0].id;
  battle.basicUsed = false;
  battle.skillUsed = false;
  battle.action = null;
  battle.questions = [];
  battle.lastAnswer = null;
  battle.phase = 'player';
  log(battle, `第 ${battle.encounter} 区段：${battle.enemies[0].name}。${battle.enemies[0].mechanic}`);
  return true;
}

export function finishRun(battle) {
  return beginSettlement(battle, 'return');
}

export function beginSettlement(battle, reason = 'return') {
  if (['settling', 'finished'].includes(battle.phase)) return false;
  const breakdown = scoreBreakdown(battle);
  battle.settlement = { reason, initialHp: battle.hero.hp, initialEnergy: battle.hero.energy, breakdown, progress: 0 };
  battle.convertedScore = 0;
  battle.hero.moving = false;
  battle.phase = 'settling';
  battle.defenseDeadline = null;
  return true;
}

export function advanceSettlement(battle, progress) {
  if (battle.phase !== 'settling') return false;
  const s = battle.settlement;
  s.progress = Math.max(s.progress, Math.min(1, Math.max(0, progress)));
  const healthProgress = Math.min(1, s.progress / 0.56);
  const energyProgress = Math.min(1, Math.max(0, (s.progress - 0.56) / 0.44));
  battle.hero.hp = Math.max(0, s.initialHp - Math.floor(s.initialHp * healthProgress));
  battle.hero.energy = Math.max(0, s.initialEnergy - Math.floor(s.initialEnergy * energyProgress));
  battle.convertedScore = (s.initialHp - battle.hero.hp) * 10 + (s.initialEnergy - battle.hero.energy) * 10;
  if (s.progress >= 1) {
    battle.hero.hp = 0;
    battle.hero.energy = 0;
    battle.convertedScore = s.breakdown.health + s.breakdown.energy;
    battle.phase = 'finished';
  }
  return true;
}
