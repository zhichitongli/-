import test from 'node:test';
import assert from 'node:assert/strict';
import { QUESTION_BANK, HEAVY_CHAINS, ALL_QUESTIONS, BANK_SUMMARY, CHAPTERS, CURRENT_CURRICULUM, ACTIVE_QUESTION_BANK, ACTIVE_HEAVY_CHAINS, ACTIVE_ALL_QUESTIONS, ACTIVE_BANK_SUMMARY, shuffleQuestion } from '../js/questions.js';
import { createBattle, beginAction, currentQuestion, submitAnswer, continueAction, finishPlayerAction, endPlayerTurn, beginDefense, finishEnemyAction } from '../js/battle.js';

let seed = 581903;
const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const fresh = options => {
  const b = createBattle({ name: '微光' }, { random, ...options });
  b.hero.x = b.enemies[0].x - 80;
  return b;
};
const answerCorrectly = b => {
  const q = currentQuestion(b);
  submitAnswer(b, q.correctIndex);
  return continueAction(b);
};

test('the expanded concept and method library preserves all seven chapters and both textbook sources', () => {
  assert.equal(QUESTION_BANK.length,366); assert.equal(HEAVY_CHAINS.length,66); assert.equal(ALL_QUESTIONS.length,564);
  assert.equal(BANK_SUMMARY.totalCount,564); assert.equal(BANK_SUMMARY.sourcePages,474);
  assert.deepEqual(BANK_SUMMARY.sources.map(source=>source.pages),[474,349]);
  for (const chapter of CHAPTERS) {
    assert.ok(QUESTION_BANK.filter(q=>q.chapter===chapter.number).length>=12);
    assert.ok(HEAVY_CHAINS.some(chain=>chain.chapter===chapter.number));
  }
});

test('every question has a unique ID, four different options, exactly one marked answer and a concise explanation', () => {
  assert.equal(new Set(ALL_QUESTIONS.map(q=>q.id)).size,ALL_QUESTIONS.length);
  for (const q of ALL_QUESTIONS) {
    assert.equal(q.choices.length,4,q.id); assert.equal(new Set(q.choices).size,4,q.id);
    assert.ok(Number.isInteger(q.correctIndex)&&q.correctIndex>=0&&q.correctIndex<4,q.id);
    assert.ok(q.prompt.trim().length>0,q.id); assert.ok(q.explanation.length>=8&&q.explanation.length<=130,q.id);
    assert.ok(q.choices.every(value=>typeof value==='string'&&value.trim()),q.id);
  }
});

test('shuffling choices preserves the correct text and leaves the canonical bank unchanged', () => {
  const counts=[0,0,0,0];
  for (const q of ALL_QUESTIONS) {
    const before=[...q.choices], expected=q.choices[q.correctIndex];
    for(let i=0;i<12;i++){
      const copy=shuffleQuestion(q,random);
      assert.equal(copy.choices[copy.correctIndex],expected,q.id);
      assert.notEqual(copy.choices,q.choices);assert.equal(copy.explanation,q.explanation);
      counts[copy.correctIndex]++;
    }
    assert.deepEqual(q.choices,before,q.id);
  }
  assert.ok(counts.every(count=>count>400));
});

test('each heavy chain has three distinct sequential steps with one shared context', () => {
  for(const chain of HEAVY_CHAINS){
    assert.equal(chain.questions.length,3);assert.equal(new Set(chain.questions.map(q=>q.id)).size,3);
    chain.questions.forEach((q,i)=>{assert.equal(q.step,i+1);assert.equal(q.chainId,chain.id);assert.equal(q.chapter,chain.chapter);assert.equal(q.chainTitle,chain.title);});
  }
});

test('heavy attacks present one enabled chain in order, and use the active chain deck before repeating', () => {
  const b=fresh();b.enemies[0].hp=100000;b.hero.hp=100000;b.hero.maxHp=100000;
  const seen=new Set();
  for(let i=0;i<ACTIVE_HEAVY_CHAINS.length;i++){
    assert.equal(beginAction(b,'heavy'),true);
    assert.ok(b.activeChain);assert.equal(seen.has(b.activeChain.id),false);seen.add(b.activeChain.id);
    const expected=ACTIVE_HEAVY_CHAINS.find(chain=>chain.id===b.activeChain.id);
    for(let step=0;step<3;step++){
      assert.equal(currentQuestion(b).id,expected.questions[step].id);
      assert.equal(currentQuestion(b).step,step+1);
      const result=answerCorrectly(b);
      if(step<2)assert.equal(result.kind,'next-question');else assert.equal(result.baseDamage,300);
    }
    finishPlayerAction(b);endPlayerTurn(b);assert.equal(beginDefense(b),'question');answerCorrectly(b);finishEnemyAction(b);
  }
  assert.equal(seen.size,ACTIVE_HEAVY_CHAINS.length);
  const last=b.activeChain?.id||b.lastChainId;beginAction(b,'heavy');assert.notEqual(b.activeChain.id,last);
});

test('normal attacks and defense use independent questions and return a brief explanation after a wrong choice', () => {
  const b=fresh();beginAction(b,'attack');const q=currentQuestion(b);
  assert.equal(q.kind,'independent');assert.equal(b.activeChain,null);
  const wrong=(q.correctIndex+1)%4;const feedback=submitAnswer(b,wrong);
  assert.equal(feedback.correct,false);assert.equal(feedback.explanation,q.explanation);assert.equal(feedback.correctIndex,q.correctIndex);
  assert.equal(continueAction(b).damage,0);finishPlayerAction(b);endPlayerTurn(b);beginDefense(b);
  assert.equal(currentQuestion(b).kind,'independent');assert.equal(b.activeChain,null);
});

test('custom question banks can still fall back to three distinct standalone questions', () => {
  const b=fresh({questions:QUESTION_BANK.slice(0,3)});beginAction(b,'heavy');
  assert.equal(b.activeChain,null);assert.equal(b.questions.length,3);assert.equal(new Set(b.questions.map(q=>q.id)).size,3);
});

test('requested sign and Taylor examples retain their precise mathematical answers', () => {
  const sine=ALL_QUESTIONS.find(q=>q.id==='ch2-taylor-sine-third');
  assert.equal(sine.choices[sine.correctIndex],'x−x³/6+o(x³)');
  const parts=HEAVY_CHAINS.find(chain=>chain.id==='chain-parts-x-sine');
  assert.equal(parts.questions[1].choices[parts.questions[1].correctIndex],'sin x dx=−d(cos x)');
  assert.equal(parts.questions[2].choices[parts.questions[2].correctIndex],'−x cos x+∫cos x dx');
  const infinity=ALL_QUESTIONS.find(q=>q.id==='ch1-exponential-shift');
  assert.equal(infinity.choices[infinity.correctIndex],'不等价，比值恒为 e');
});

test('the enabled curriculum ends at chapter three and retains all 104 later-chapter questions in the library', () => {
  assert.equal(CURRENT_CURRICULUM.maxChapter,3);
  assert.equal(ACTIVE_QUESTION_BANK.length,298);assert.equal(ACTIVE_HEAVY_CHAINS.length,54);assert.equal(ACTIVE_ALL_QUESTIONS.length,460);
  assert.equal(ACTIVE_BANK_SUMMARY.reservedCount,104);
  assert.ok(ACTIVE_ALL_QUESTIONS.every(q=>q.chapter>=1&&q.chapter<=3));
  const later=ALL_QUESTIONS.filter(q=>q.chapter>3);
  assert.equal(later.length,104);assert.deepEqual([...new Set(later.map(q=>q.chapter))],[4,5,6,7]);
});

test('passing the complete library into a battle still cannot enable later chapters', () => {
  const b=fresh({questions:QUESTION_BANK,heavyChains:HEAVY_CHAINS});
  assert.equal(b.bank.length,298);assert.equal(b.heavyChains.length,54);
  assert.ok(b.bank.every(q=>q.chapter<=3));assert.ok(b.heavyChains.every(chain=>chain.questions.every(q=>q.chapter<=3)));
  assert.throws(()=>fresh({questions:QUESTION_BANK.filter(q=>q.chapter>3)}),/当前课程范围/);
});

test('ordinary attacks and defense stay within scope when drawing across multiple deck cycles and late encounters', () => {
  const b=fresh();b.encounter=1000;b.enemies[0].hp=1000000;b.hero.hp=1000000;b.hero.maxHp=1000000;
  const seen=new Set();
  for(let i=0;i<ACTIVE_QUESTION_BANK.length;i++){
    assert.equal(beginAction(b,'attack'),true);assert.ok(currentQuestion(b).chapter<=3);seen.add(currentQuestion(b).id);answerCorrectly(b);finishPlayerAction(b);
    endPlayerTurn(b);assert.equal(beginDefense(b),'question');assert.ok(currentQuestion(b).chapter<=3);seen.add(currentQuestion(b).id);answerCorrectly(b);finishEnemyAction(b);
  }
  assert.equal(seen.size,ACTIVE_QUESTION_BANK.length);
});

test('elementary definitions stay removed and Taylor chains emphasize structure rather than coefficient arithmetic', () => {
  for(const id of ['ch1-function-equality','ch1-composition-order','ch1-limit-unique','ch2-sine-derivative','ch2-cosine-derivative','ch2-logarithm-derivative','ch2-exponential-derivative','ch3-primitive-definition','ch3-constant-of-integration','ch3-integral-reverse-bounds']){
    assert.equal(ALL_QUESTIONS.some(q=>q.id===id),false,id);
  }
  const chain=ACTIVE_HEAVY_CHAINS.find(item=>item.id==='chain-sine-maclaurin');
  assert.equal(chain.questions[0].choices[chain.questions[0].correctIndex],'x−x³/6');
  assert.equal(chain.questions[1].choices[chain.questions[1].correctIndex],'常数项与所有偶数次项');
  assert.equal(chain.questions[2].choices[chain.questions[2].correctIndex],'将x及其每个幂整体换成u(x)，并对应处理余项');
});

test('dummy-variable, inequality, asymptotic and low-order formulas retain the important distinctions', () => {
  const answer=id=>{const q=ALL_QUESTIONS.find(q=>q.id===id);assert.ok(q,id);return q.choices[q.correctIndex];};
  assert.equal(answer('ch3-dummy-name-collision'),'∫₀¹(u+x)du');
  assert.equal(answer('ch3-fixed-integral-derivative'),'0');
  assert.equal(answer('ch3-cauchy-schwarz-integral'),'(∫ₐᵇfg)²≤(∫ₐᵇf²)(∫ₐᵇg²)');
  assert.equal(answer('ch3-cauchy-schwarz-equality'),'存在常数c使f(x)=c g(x)处处成立');
  assert.equal(answer('ch1-infinity-negative-root'),'−x');
  assert.equal(answer('ch2-mac-log-minus'),'−x−x²/2−x³/3+o(x³)');
  assert.equal(answer('ch2-mac-inverse-square-root'),'1−x/2+3x²/8+o(x²)');
  assert.equal(answer('ch2-mac-arctangent-third'),'x−x³/3+o(x³)');
  assert.equal(answer('ch3-gamma-integer'),'Γ(n+1)=n!');
});

test('method chains reach the transformed integral with consistent signs, factors and variables', () => {
  const answers=id=>{const chain=HEAVY_CHAINS.find(c=>c.id===`chain-${id}`);assert.ok(chain,id);return chain.questions.map(q=>q.choices[q.correctIndex]);};
  assert.deepEqual(answers('substitute-reciprocal-exponential'),['u=1/x','du=−dx/x²','−∫eᵘdu']);
  assert.deepEqual(answers('substitute-log-over-x'),['u=ln x','du=dx/x','∫u du']);
  assert.deepEqual(answers('trig-root-method'),['x=a sin t，−π/2<t<π/2','a cos t dt','a²∫cos²t dt']);
  assert.equal(answers('parts-x-cosine')[2],'x sin x−∫sin x dx');
  assert.equal(answers('parts-square-sine-method')[2],'−x²cos x+2∫x cos x dx');
});
