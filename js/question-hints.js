// Hints use the reasoning for this question; the full explanation stays in feedback.
export function questionHint(question) {
  if (question.hint) return question.hint;
  const explanation = String(question.explanation || '').trim();
  const first = explanation.split(/[。！？]/u).find(Boolean);
  if (!first) return `先回忆“${question.topic || '本题'}”的定义、适用条件，再比较选项。`;
  const clue = first.length > 110 ? first.split('；')[0] : first;
  return `思路提示：${clue}。再结合题目条件判断。`;
}
