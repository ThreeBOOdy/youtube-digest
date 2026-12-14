import test from 'node:test';
import assert from 'node:assert/strict';
import { tutorAction, renderTutor } from '../study/tutor.mjs';

const wrong = { correct: false, errorType: 'reasoning', feedback: '缺少前提', followUp: '需要什么条件？' };
const right = { correct: true, feedback: '条件充分' };

test('render is synchronous, saves drafts and gates model actions on clicks', async () => {
  const nodes = [];
  const root = { append() {}, ownerDocument: {
    createElement(tag) {
      const node = { tag, append() {}, remove() { nodes.length = 0; }, addEventListener(event, fn) { this[event] = fn; } };
      nodes.push(node);
      return node;
    }
  } };
  const c = setup();
  c.run = fn => fn();
  c.draft = text => { c.session.draft = text; };
  const render = () => renderTutor(root, c);
  const find = tag => nodes.find(n => n.tag === tag);
  const button = text => nodes.find(n => n.tag === 'button' && n.textContent === text);
  render();
  assert.equal(c.calls.length, 0);
  c.reply = { question: '<b>Q</b>', solution: '泄露' };
  await button('生成回忆题').click();
  render();
  assert.ok(nodes.some(n => n.textContent === '<b>Q</b>'));
  assert.ok(!button('查看完整答案') && !button('请求反馈'));
  find('textarea').value = '首答内容';
  find('textarea').input();
  render();
  assert.equal(find('textarea').value, '首答内容');
  find('select').value = '中';
  await button('提交回答').click();
  render();
  assert.equal(c.calls.length, 1);
  assert.ok(nodes.some(n => n.textContent === '首答内容'));
  c.reply = wrong;
  await button('请求反馈').click();
  render();
  assert.ok(button('查看完整答案') && button('提交修订') && button('费曼复述'));
});

test('completed transfer schedules review even when the answer needs correction', async () => {
  const c = setup();
  await c.act('question', { question: 'Q' });
  await c.answer();
  await c.act('feedback', wrong);
  await c.act('transfer', { question: '变式' });
  await c.answer();
  await c.act('feedback', wrong);
  assert.equal(c.session.reviews[0].sourceRoundId, c.last().id);
  assert.equal(c.session.reviews[0].completedAt, null);
});

test('offline redo keeps original feedback retryable and separate', async () => {
  const c = setup();
  await c.act('question', { question: 'Q' });
  await c.answer();
  const original = c.last().id;
  await c.act('redo');
  await c.answer('重练');
  await c.act('feedback', right, { roundId: original });
  assert.equal(c.session.rounds[0].feedback, right.feedback);
  assert.equal(c.last().attempts[0].feedback, null);
  assert.equal(c.calls.at(-1)[1].answer, '原文 ');
});
function setup(goal = 'explain') {
  const session = { videoId: 'private', selectedId: 'u', goal, units: [{ id: 'u', title: '注意力' }],
    rounds: [], reviews: [], segments: [{ text: 'private' }], draft: '', stage: 'ready' };
  const calls = [];
  const ctx = { session, time: 1000, now: () => ctx.time, calls,
    save: async patch => Object.assign(session, structuredClone(patch)),
    ask: async (...args) => { calls.push(args); return ctx.reply; },
    act(type, reply, fields) { ctx.reply = reply; return tutorAction(ctx, type, fields); },
    answer(text = '原文 ') { return ctx.act('submit', null, { text, confidence: '高' }); },
    last: () => session.rounds.at(-1) };
  return ctx;
}

for (const [goal, label] of Object.entries({ explain: '解释', apply: '应用', verify: '验证' })) {
  test(`${goal} saves first answer locally and retries only feedback`, async () => {
    const c = setup(goal);
    await c.act('question', { question: '为什么？', solution: '泄露' });
    assert.ok(c.calls[0][2].includes(label));
    assert.deepEqual(c.calls[0][1], {});
    assert.equal(c.last().goal, goal);
    assert.ok(!JSON.stringify(c.last()).includes('泄露'));
    for (const action of ['hint', 'solution', 'feedback']) await assert.rejects(c.act(action));
    await c.answer();
    await assert.rejects(c.answer());
    assert.equal(c.calls.length, 1);
    c.session.draft = 'private';
    for (const bad of [null, {}, { correct: 'true', feedback: 'ok' }]) await assert.rejects(c.act('feedback', bad));
    assert.equal(c.session.draft, 'private');
    await c.act('feedback', right);
    assert.deepEqual(c.calls.at(-1)[1], { question: '为什么？', answer: '原文 ' });
    const [first] = c.last().attempts;
    assert.equal(c.last().attempts.length, 1);
    assert.equal(first.confidence, '高');
    assert.equal(first.at, 1000);
    assert.equal(first.independent, true);
    assert.equal(first.feedback.correct, true);
    await assert.rejects(c.act('feedback', wrong));
  });
}

test('hint ladder, repeated errors and solution preserve prior evidence', async () => {
  const c = setup();
  await c.act('question', { question: 'Q' });
  await c.answer();
  await c.act('feedback', wrong);
  await c.act('hint', { hint: '条件', level: 3 });
  await c.answer('修订');
  await c.act('feedback', wrong);
  await c.act('hint', { hint: '举例' });
  assert.match(c.calls.at(-1)[2], /简单例子/);
  await c.act('hint', { hint: '第一步' });
  await assert.rejects(c.act('hint'));
  await c.act('solution', { solution: '完整答案' });
  await c.answer('再修订');
  await c.act('feedback', right);
  assert.deepEqual(c.last().attempts.map(a => [a.hintLevel, a.independent, a.sawSolution]),
    [[0,true,false],[1,false,false],[3,false,true]]);
  assert.equal(c.last().attempts[0].feedback.errorType, 'reasoning');
  assert.equal(c.last().hints[2].at, 1000);
});

for (const kind of ['teach', 'transfer']) test(`${kind} schedules once and delayed score survives revisions`, async () => {
  const c = setup();
  await c.act('question', { question: 'Q' });
  await c.answer();
  await c.act('feedback', right);
  assert.equal(c.session.reviews.length,0);
  await c.act(kind, { question: '新题' });
  await c.answer();
  await c.act('feedback', right);
  const due = 1000 + 7 * 86400000;
  assert.equal(c.session.reviews[0].dueAt, due);
  c.time = due - 1;
  await assert.rejects(c.act('retest', { question: '提前' }));
  const n = c.calls.length;
  await c.act('redo');
  await c.answer();
  assert.equal(c.calls.length, n);
  await c.act('feedback', right);
  c.time = due;
  await assert.rejects(c.act('retest', { question: 'Q' }));
  await c.act('retest', { question: '陌生' });
  await c.act('skip');
  assert.equal(c.session.reviews[0].completedAt, null);
  await c.act('retest', { question: '陌生二' });
  await c.answer();
  await assert.rejects(c.act('hint', { hint: '过早' }));
  c.time++;
  await c.act('feedback', wrong);
  await c.act('hint', { hint: '试试' });
  await c.answer('修订');
  await c.act('feedback', right);
  const [review] = c.session.reviews;
  assert.equal(c.session.reviews.length, 1);
  assert.equal(review.completedAt, due + 1);
  assert.equal(review.roundId, c.last().id);
  assert.equal(review.correct, false);
  assert.equal(review.independent, true);
  assert.equal(c.session.rounds[1].attempts[0].feedback.correct, true);
  await assert.rejects(c.act('retest'));
});
