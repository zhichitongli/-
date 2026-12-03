import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FIELD, ENEMIES, createBattle, createEnemy, inAttackRange, moveHero, beginAction,
  currentQuestion, submitAnswer, continueAction, finishPlayerAction, canUseSkill,
  castSkill, endPlayerTurn, beginDefense, finishEnemyAction, arriveAtNextEnemy,
  beginSettlement, advanceSettlement, scoreBreakdown, earnedScore
} from '../js/battle.js';

const fresh = () => createBattle({ name: '微光' }, { random: () => 0.4 });
function approach(b) { for (let i = 0; !inAttackRange(b) && i < 200; i++) moveHero(b, 1, .1); assert.equal(inAttackRange(b), true); }
function answer(b, correct = true) {
  const q = currentQuestion(b); assert.ok(q);
  assert.ok(submitAnswer(b, correct ? q.correctIndex : (q.correctIndex + 1) % 4));
  return continueAction(b);
}
function attack(b, type = 'attack', failAt = -1) {
  assert.equal(beginAction(b, type), true);
  let result;
  for (let i = 0; b.phase === 'question'; i++) result = answer(b, i !== failAt);
  assert.equal(finishPlayerAction(b), true); return result;
}
function enemyTurn(b, correct = true, dodge = false) {
  assert.equal(endPlayerTurn(b), true);
  if (dodge) for (let i = 0; i < 8; i++) moveHero(b, -1, .1);
  const outcome = beginDefense(b);
  let result = b.lastAction;
  if (outcome === 'question') result = answer(b, correct);
  else assert.equal(outcome, 'dodged');
  assert.equal(finishEnemyAction(b), true); return result;
}
function useSkill(b) { const result = castSkill(b); assert.ok(result); finishPlayerAction(b); return result; }
function setEnemy(b, encounter) { const e = createEnemy(encounter, 0); e.x = b.hero.x + 80; b.enemies = [e]; b.targetId = e.id; }
function walkNext(b) { const old = b.encounter; for (let i=0; b.encounter === old && i<200; i++) moveHero(b, 1, .1); assert.equal(b.encounter, old+1); }

test('starting stats and initiative remain exact; attacks require proximity', () => {
  const b = fresh();
  assert.deepEqual([b.hero.hp,b.hero.attack,b.hero.energy,b.enemies[0].hp,b.enemies[0].attack], [200,100,0,1000,50]);
  assert.equal(earnedScore(b),0); assert.equal(b.phase,'player'); assert.equal(inAttackRange(b),false);
  assert.equal(beginAction(b,'attack'),false); assert.equal(endPlayerTurn(b),false);
  b.hero.energy=70; assert.equal(castSkill(b),null); assert.equal(b.hero.energy,70);
  approach(b); assert.equal(inAttackRange(b),true); assert.equal(beginAction(b,'attack'),true);
});

test('movement is continuous, collision prevents crossing a living enemy, and quiz locks position', () => {
  const b = fresh(), x=b.hero.x; moveHero(b,1,.1); assert.ok(b.hero.x>x);
  approach(b); for(let i=0;i<20;i++)moveHero(b,1,.1);
  assert.equal(b.hero.x,b.enemies[0].x-45);
  beginAction(b,'heavy'); const locked=b.hero.x;
  assert.equal(moveHero(b,-1,.1),false); assert.equal(b.hero.x,locked);
});

for (const [type,failAt,damage,answers,energy] of [['attack',-1,100,1,10],['attack',0,0,1,10],['heavy',0,0,1,40],['heavy',1,30,2,40],['heavy',2,120,3,40],['heavy',-1,300,3,40]]) {
  test(`${type}, failure ${failAt}: damage ${damage}, ${answers} answers, charge ${energy}`, () => {
    const b=fresh(); approach(b); const result=attack(b,type,failAt);
    assert.equal(result.damage,damage); assert.equal(b.answeredCount,answers); assert.equal(b.hero.energy,energy);
    assert.equal(earnedScore(b),damage); assert.equal(b.totalDamage,damage); assert.equal(beginAction(b,'attack'),false);
  });
}

test('invalid or repeated answers cannot apply damage or advance a turn', () => {
  const b=fresh(); approach(b); beginAction(b,'attack');
  assert.equal(submitAnswer(b,99),null); assert.equal(continueAction(b),null);
  submitAnswer(b,currentQuestion(b).correctIndex);
  assert.equal(submitAnswer(b,0),null); assert.equal(b.totalDamage,0);
  continueAction(b); assert.equal(b.totalDamage,100); assert.equal(continueAction(b),null);
});

test('slime resistance subtracts 20% of character ATK, never 20% of attack damage', () => {
  for(const [type,failAt,expected]of[['attack',-1,80],['heavy',-1,280],['heavy',1,10],['heavy',2,100],['heavy',0,0]]){
    const b=fresh();setEnemy(b,2);const result=attack(b,type,failAt);
    assert.equal(result.damage,expected);assert.equal(b.totalDamage,expected);
  }
  const b=fresh();setEnemy(b,2);b.hero.energy=70;
  const skill=useSkill(b);assert.equal(skill.damage,480);assert.equal(skill.resistanceReduction,20);
});

test('resistance follows the current attack stat when ATK changes', () => {
  const b=fresh();setEnemy(b,2);b.hero.attack=200;
  const hit=attack(b,'heavy'); assert.equal(hit.baseDamage,600); assert.equal(hit.resistanceReduction,40);assert.equal(hit.damage,560);
});

test('complete heavy attack breaks armor after the first resisted hit', () => {
  const b=fresh();setEnemy(b,4);
  const first=attack(b,'heavy');assert.equal(first.damage,265);assert.equal(first.armorBroken,true);assert.equal(b.enemies[0].resistance,0);
  enemyTurn(b); const second=attack(b);assert.equal(second.damage,100);
});

test('energy caps at 70 and an additional skill preserves the basic action', () => {
  const b=fresh();approach(b);b.hero.energy=60;b.hero.hp=170;
  const hit=attack(b,'heavy');assert.equal(hit.energyGained,10);assert.equal(b.hero.energy,70);
  const skill=useSkill(b);assert.equal(skill.damage,500);assert.equal(skill.healing,20);assert.equal(b.hero.hp,190);assert.equal(b.hero.energy,0);
  assert.equal(beginAction(b,'attack'),false);
  enemyTurn(b);b.hero.energy=70;useSkill(b);
  assert.equal(b.phase,'explore');assert.equal(b.hero.hp,200);
});

test('a skill before a basic attack does not consume the basic action', () => {
  const b=fresh();approach(b);b.hero.energy=70;
  useSkill(b);assert.equal(b.basicUsed,false);assert.equal(endPlayerTurn(b),false);attack(b);assert.equal(b.totalDamage,600);
});

test('defense blocks 90%; a wrong answer takes the full incoming attack', () => {
  const b=fresh();approach(b);attack(b);assert.equal(b.hero.hp,200);
  const defended=enemyTurn(b);assert.equal(defended.damage,5);assert.equal(b.hero.hp,195);assert.equal(b.round,2);
  attack(b);const failed=enemyTurn(b,false);assert.equal(failed.damage,50);assert.equal(b.hero.hp,145);
});

test('each enemy telegraphs a dodgeable zone; moving outside it avoids all damage', () => {
  for(let n=1;n<=4;n++){
    const b=fresh();setEnemy(b,n);attack(b,'heavy');const result=enemyTurn(b,false,true);
    assert.equal(result.dodged,true);assert.equal(result.damage,0);assert.equal(b.hero.hp,200);assert.equal(b.dodgedCount,1);
    assert.equal(b.phase,'player');
  }
});

test('dodging the drone exposes a core that adds a flat 20 to the next hit', () => {
  const b=fresh();setEnemy(b,3);attack(b);enemyTurn(b,true,true);assert.equal(b.enemies[0].exposed,true);
  approach(b);const result=attack(b);assert.equal(result.damage,120);assert.equal(result.exposureBonus,20);assert.equal(b.enemies[0].exposed,false);
});

test('walking forward after a kill automatically encounters a new type without resetting the run', () => {
  const b=fresh();approach(b);b.enemies[0].hp=80;attack(b);
  assert.equal(b.phase,'explore');assert.equal(b.totalDamage,80);assert.equal(b.defeatedCount,1);
  const x=b.hero.x;moveHero(b,-1,.1);assert.ok(b.hero.x<x);assert.equal(b.encounter,1);
  assert.equal(arriveAtNextEnemy(b),false);walkNext(b);
  assert.equal(b.enemies[0].kind,'slime');assert.equal(b.hero.hp,200);assert.equal(b.hero.energy,10);assert.equal(b.totalDamage,80);
  assert.equal(b.phase,'player');assert.equal(b.basicUsed,false);
});

test('damage score counts actual HP removed, so overkill cannot inflate it', () => {
  const b=fresh();approach(b);b.enemies[0].hp=20;
  const result=attack(b,'heavy');assert.equal(result.damage,300);assert.equal(result.appliedDamage,20);assert.equal(earnedScore(b),20);
});

test('returning converts HP then energy into score exactly once, with a stable snapshot', () => {
  const b=fresh();b.totalDamage=50;b.hero.hp=123;b.hero.energy=60;
  assert.equal(beginSettlement(b,'return'),true);assert.equal(earnedScore(b),50);assert.equal(beginAction(b,'attack'),false);
  advanceSettlement(b,.3);const intermediate=earnedScore(b);assert.ok(intermediate>50);assert.equal(b.hero.energy,60);
  advanceSettlement(b,.2);assert.equal(earnedScore(b),intermediate);
  advanceSettlement(b,.56);assert.equal(b.hero.hp,0);assert.equal(b.hero.energy,60);assert.equal(earnedScore(b),1280);
  advanceSettlement(b,1);assert.deepEqual([b.hero.hp,b.hero.energy,b.phase],[0,0,'finished']);assert.equal(earnedScore(b),1880);
  assert.deepEqual(scoreBreakdown(b),{damage:50,health:1230,energy:600,total:1880});
  assert.equal(beginSettlement(b),false);assert.equal(advanceSettlement(b,1),false);assert.equal(earnedScore(b),1880);
});

test('death ends combat, and its remaining energy is still included in settlement', () => {
  const b=fresh();approach(b);b.hero.hp=4;attack(b);enemyTurn(b);
  assert.equal(b.phase,'defeat');assert.equal(b.hero.hp,0);assert.equal(beginAction(b,'attack'),false);
  beginSettlement(b,'defeat');advanceSettlement(b,1);assert.equal(earnedScore(b),200);assert.equal(scoreBreakdown(b).health,0);
});

test('archetypes repeat while HP and ATK increase gently and stay within their caps', () => {
  for(let n=1;n<=1000;n++){
    const enemy=createEnemy(n,n-1),base=ENEMIES[(n-1)%4];
    assert.equal(enemy.kind,base.kind);assert.ok(enemy.maxHp<=base.maxHp*1.5);assert.ok(enemy.attack<=Math.ceil(base.attack*1.25));
  }
  assert.ok(createEnemy(5).maxHp>createEnemy(1).maxHp);assert.ok(createEnemy(5).attack>createEnemy(1).attack);
});

test('100 consecutive encounters remain survivable with correct answers, defense and skill timing', () => {
  const b=fresh();
  for(let stage=0;stage<100;stage++){
    approach(b);
    for(let turns=0;b.phase==='player'&&turns<20;turns++){
      if(canUseSkill(b))useSkill(b);
      if(b.phase==='explore')break;
      attack(b,'heavy');
      if(b.phase==='explore')break;
      if(canUseSkill(b))useSkill(b);
      if(b.phase==='explore')break;
      enemyTurn(b,true);
      assert.ok(b.hero.hp>0,`run died at encounter ${stage+1}`);
    }
    assert.equal(b.phase,'explore');
    if(stage<99)walkNext(b);
  }
  assert.equal(b.defeatedCount,100);assert.ok(b.hero.hp>0);assert.ok(b.totalDamage>100000);
});
