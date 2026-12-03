import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {ALL_QUESTIONS} from '../js/questions.js';
import {questionHint} from '../js/question-hints.js';
import {legacyMathToLatex,mathSegments} from '../js/math-text.js';
const module={exports:{}};
vm.runInNewContext(readFileSync(new URL('../vendor/katex/katex.min.js',import.meta.url),'utf8'),{module,exports:module.exports,console:{warn(){},error(){},log(){}}});
const katex=module.exports;

test('fractions, derivative notation, bounds and Taylor powers preserve mathematical meaning',()=>{
  assert.equal(legacyMathToLatex('1/f′(a)'),String.raw`\frac{1}{f^{\prime}(a)}`);
  assert.equal(legacyMathToLatex('∫ₐᵇf(x)dx'),String.raw`\int_{a}^{b} f(x) \mathrm{d}x`);
  assert.equal(legacyMathToLatex('lim(x→0)sinx/x'),String.raw`\lim_{x \to 0} \frac{\sin x}{x}`);
  assert.equal(legacyMathToLatex('x−x³/6+o(x³)'),String.raw`x - \frac{x^{3}}{6} + o(x^{3})`);
  assert.equal(legacyMathToLatex('f^(n)(0)'),String.raw`f^{(n)}(0)`);
  assert.equal(legacyMathToLatex('∫_0^1 x dx'),String.raw`\int_{0}^{1} x \mathrm{d}x`);
});

test('explicit LaTeX is preserved verbatim and Chinese wording remains text',()=>{
  const parts=mathSegments(String.raw`求 $\int_0^1 x\,dx$ 的值`);
  assert.equal(parts[0].text,'求 '); assert.equal(parts[1].tex,String.raw`\int_0^1 x\,dx`);
  assert.equal(parts[2].text,' 的值');
  assert.equal(mathSegments('Riemann可积')[0].tex,undefined);
});

test('all bank questions, choices, explanations and generated hints produce valid KaTeX',()=>{
  const errors=[];let rendered=0;
  for(const q of ALL_QUESTIONS)for(const text of [q.prompt,...q.choices,q.explanation,questionHint(q)])for(const part of mathSegments(text)) {
    if(!part.tex)continue;
    try {katex.renderToString(part.tex,{throwOnError:true,strict:'ignore',trust:false});rendered++;}
    catch(e){errors.push({id:q.id,text:part.text,tex:part.tex,error:e.message});}
  }
  assert.ok(rendered>1000);
  assert.deepEqual(errors.slice(0,12),[]);
});
