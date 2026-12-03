import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBattle, beginAction, currentQuestion, submitAnswer, continueAction,
  finishPlayerAction, endPlayerTurn, beginDefense, finishEnemyAction,
  useQuestionHint, defenseTimeRemaining, expireDefense, arriveAtNextEnemy
} from '../js/battle.js';

function fresh() {
  let time=1000;
  const b=createBattle({name:'微光'},{now:()=>time,random:()=>.4});
  b.hero.x=b.enemies[0].x-80;
  return {b,setTime:value=>{time=value;}};
}
function defense(b) { b.basicUsed=true; endPlayerTurn(b); assert.equal(beginDefense(b),'question'); }

test('three hints are shared by heavy steps, defense, and later enemies; a new run resets them',()=>{
  const {b}=fresh(); beginAction(b,'heavy');
  for(let i=0;i<3;i++) {
    const hint=useQuestionHint(b); assert.ok(hint.length>5);
    assert.equal(b.hintsRemaining,2-i);
    assert.equal(useQuestionHint(b),hint); assert.equal(b.hintsRemaining,2-i);
    submitAnswer(b,currentQuestion(b).correctIndex); continueAction(b);
  }
  finishPlayerAction(b); defense(b);
  assert.equal(useQuestionHint(b),null); assert.equal(b.hintsUsed,3);
  submitAnswer(b,currentQuestion(b).correctIndex); continueAction(b); finishEnemyAction(b);
  b.phase='explore'; b.nextGateX=b.hero.x;
  assert.equal(arriveAtNextEnemy(b),true); assert.equal(b.hintsRemaining,0);
  assert.equal(fresh().b.hintsRemaining,3);
});

test('hints are question-specific and cannot be consumed outside an unanswered question',()=>{
  const {b}=fresh(); assert.equal(useQuestionHint(b),null);
  beginAction(b,'heavy'); const first=useQuestionHint(b);
  submitAnswer(b,currentQuestion(b).correctIndex);
  assert.equal(useQuestionHint(b),null); assert.equal(b.hintsRemaining,2);
  continueAction(b); assert.equal(b.currentHint,null);
  const second=useQuestionHint(b); assert.notEqual(second,first);
});

test('a defense answer just before 20 seconds succeeds and cannot expire after being accepted',()=>{
  const {b,setTime}=fresh(); defense(b); assert.equal(defenseTimeRemaining(b),20000);
  setTime(20999); assert.equal(defenseTimeRemaining(b),1);
  assert.equal(submitAnswer(b,currentQuestion(b).correctIndex).correct,true);
  setTime(90000); assert.equal(expireDefense(b),null);
  const result=continueAction(b); assert.equal(result.damage,5); assert.equal(b.hero.hp,195);
});

test('the exact deadline rejects a late answer and automatically fails defense exactly once',()=>{
  const {b,setTime}=fresh(); defense(b); setTime(21000);
  assert.equal(submitAnswer(b,currentQuestion(b).correctIndex),null);
  const result=expireDefense(b);
  assert.equal(result.timedOut,true); assert.equal(result.defended,false);
  assert.equal(result.damage,50); assert.equal(b.hero.hp,150);
  assert.equal(expireDefense(b),null); assert.equal(continueAction(b),null);
  assert.equal(b.hero.hp,150); assert.equal(b.answeredCount,1); assert.equal(b.correctCount,0);
  finishEnemyAction(b); assert.equal(b.phase,'player'); assert.equal(b.round,2);
});

test('viewing hints does not extend time, including after a background-tab delay',()=>{
  const {b,setTime}=fresh(); defense(b); const deadline=b.defenseDeadline;
  setTime(6000); assert.ok(useQuestionHint(b)); assert.equal(b.defenseDeadline,deadline);
  assert.equal(defenseTimeRemaining(b),15000);
  setTime(95000); assert.equal(useQuestionHint(b),null);
  assert.equal(expireDefense(b).damage,50); assert.equal(b.hintsRemaining,2);
});

test('timeouts can defeat the player and new defense questions get a fresh full interval',()=>{
  const first=fresh(); defense(first.b); first.b.hero.hp=30; first.setTime(21000);
  expireDefense(first.b); finishEnemyAction(first.b); assert.equal(first.b.phase,'defeat');
  const next=fresh(); defense(next.b); next.setTime(21000); expireDefense(next.b); finishEnemyAction(next.b);
  next.setTime(22000); defense(next.b); assert.equal(defenseTimeRemaining(next.b),20000);
});
