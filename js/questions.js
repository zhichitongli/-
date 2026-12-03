import { CORE_QUESTIONS } from './question-bank/single-core.js';
import { ADVANCED_QUESTIONS } from './question-bank/single-advanced.js';
import { CHAIN_CONTENT } from './question-bank/chains.js';
import { LIMIT_CONCEPTS } from './question-bank/concepts-limits.js';
import { DIFFERENTIATION_CONCEPTS } from './question-bank/concepts-differentiation.js';
import { INTEGRATION_CONCEPTS } from './question-bank/concepts-integration.js';
import { METHOD_CHAINS } from './question-bank/method-chains.js';

export const CHAPTERS = Object.freeze([
  { number: 1, title: '函数、极限、连续', pdfPages: [4, 53] },
  { number: 2, title: '一元函数微分学及其应用', pdfPages: [54, 122] },
  { number: 3, title: '一元函数积分学及其应用', pdfPages: [123, 187] },
  { number: 4, title: '常微分方程', pdfPages: [188, 224] },
  { number: 5, title: '多元函数微分学及其应用', pdfPages: [225, 293] },
  { number: 6, title: '多元函数积分学及其应用', pdfPages: [294, 402] },
  { number: 7, title: '无穷级数', pdfPages: [403, 474] }
].map(chapter => Object.freeze(chapter)));

// Change this single policy when later coursework is ready to be enabled.
export const CURRENT_CURRICULUM = Object.freeze({ minChapter: 1, maxChapter: 3, label: '至一元积分' });

export function isQuestionInScope(question, curriculum = CURRENT_CURRICULUM) {
  return Number.isInteger(question.chapter) && question.chapter >= curriculum.minChapter && question.chapter <= curriculum.maxChapter;
}

function hash(text) {
  let value = 2166136261;
  for (const character of text) value = Math.imul(value ^ character.codePointAt(0), 16777619);
  return value >>> 0;
}

function makeQuestion(chapter, row, extra = {}) {
  const [key, topic, prompt, answer, distractors, explanation] = row;
  const id = `ch${chapter}-${key}`;
  const options = [answer, ...distractors];
  if (options.length !== 4 || new Set(options).size !== 4) throw new Error(`题目选项必须有四个不同答案：${id}`);
  const offset = hash(id) % 4;
  const choices = options.map((_, i) => options[(i + offset) % 4]);
  return Object.freeze({
    id, chapter, chapterTitle: CHAPTERS[chapter - 1].title, topic, prompt,
    choices: Object.freeze(choices), correctIndex: choices.indexOf(answer), explanation,
    ...extra
  });
}

const content = {
  ...CORE_QUESTIONS, ...ADVANCED_QUESTIONS,
  1: [...CORE_QUESTIONS[1], ...LIMIT_CONCEPTS],
  2: [...CORE_QUESTIONS[2], ...DIFFERENTIATION_CONCEPTS],
  3: [...CORE_QUESTIONS[3], ...INTEGRATION_CONCEPTS]
};
export const QUESTION_BANK = Object.freeze(Object.entries(content).flatMap(([chapter, rows]) => rows.map(row => makeQuestion(Number(chapter), row, { kind: 'independent' }))));

export const HEAVY_CHAINS = Object.freeze([...CHAIN_CONTENT, ...METHOD_CHAINS].map(chain => Object.freeze({
  id: `chain-${chain.id}`, chapter: chain.chapter, topic: chain.topic, title: chain.title,
  questions: Object.freeze(chain.steps.map((step, index) => makeQuestion(chain.chapter,
    [`${chain.id}-step${index + 1}`, chain.topic, ...step],
    { kind: 'chain', chainId: `chain-${chain.id}`, chainTitle: chain.title, step: index + 1 }
  )))
})));

export const ALL_QUESTIONS = Object.freeze([...QUESTION_BANK, ...HEAVY_CHAINS.flatMap(chain => chain.questions)]);
if (new Set(ALL_QUESTIONS.map(question => question.id)).size !== ALL_QUESTIONS.length) throw new Error('题库中存在重复题目编号。');

export const BANK_SUMMARY = Object.freeze({
  sourceTitle: '工科数学分析基础 课后题汇编', sourcePages: 474,
  sources: Object.freeze([
    Object.freeze({ title: '工科数学分析基础 课后题汇编', pages: 474 }),
    Object.freeze({ title: '工科数学分析基础 上册（第四版）', pages: 349 })
  ]),
  independentCount: QUESTION_BANK.length, chainCount: HEAVY_CHAINS.length,
  chainQuestionCount: HEAVY_CHAINS.length * 3, totalCount: ALL_QUESTIONS.length,
  chapters: CHAPTERS.map(chapter => ({
    ...chapter,
    independentCount: QUESTION_BANK.filter(q => q.chapter === chapter.number).length,
    chainCount: HEAVY_CHAINS.filter(chain => chain.chapter === chapter.number).length
  }))
});

export function getQuestionPools(curriculum = CURRENT_CURRICULUM) {
  return Object.freeze({
    questions: Object.freeze(QUESTION_BANK.filter(question => isQuestionInScope(question, curriculum))),
    heavyChains: Object.freeze(HEAVY_CHAINS.filter(chain => isQuestionInScope(chain, curriculum) && chain.questions.every(question => isQuestionInScope(question, curriculum))))
  });
}

const activePools = getQuestionPools();
export const ACTIVE_QUESTION_BANK = activePools.questions;
export const ACTIVE_HEAVY_CHAINS = activePools.heavyChains;
export const ACTIVE_ALL_QUESTIONS = Object.freeze([...ACTIVE_QUESTION_BANK, ...ACTIVE_HEAVY_CHAINS.flatMap(chain => chain.questions)]);
export const ACTIVE_BANK_SUMMARY = Object.freeze({
  ...CURRENT_CURRICULUM,
  independentCount: ACTIVE_QUESTION_BANK.length, chainCount: ACTIVE_HEAVY_CHAINS.length,
  chainQuestionCount: ACTIVE_HEAVY_CHAINS.length * 3, totalCount: ACTIVE_ALL_QUESTIONS.length,
  reservedCount: ALL_QUESTIONS.length - ACTIVE_ALL_QUESTIONS.length
});

// Return a fresh presentation copy: shuffling never changes the canonical bank.
export function shuffleQuestion(question, random = Math.random) {
  const answer = question.choices[question.correctIndex];
  const choices = [...question.choices];
  for (let i = choices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.max(0, Math.min(0.999999, random())) * (i + 1));
    [choices[i], choices[j]] = [choices[j], choices[i]];
  }
  return { ...question, choices, correctIndex: choices.indexOf(answer) };
}
