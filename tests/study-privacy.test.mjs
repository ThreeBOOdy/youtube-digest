import test from 'node:test';
import assert from 'node:assert/strict';
import { ask, renderPrivacy } from '../study/privacy.mjs';

class Element {
  children = [];
  style = {};
  value = '';
  constructor(tag) { this.tag = tag; }
  append(...nodes) {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
    }
  }
  replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
  remove() { this.parent.children = this.parent.children.filter(n => n !== this); }
  setAttribute(key, value) { this[key] = value; }
  set textContent(value) { this.text = value; this.children = []; }
  get textContent() { return (this.text ?? '') + this.children.map(n => n.textContent).join(''); }
  showModal() { this.open = true; }
  close() { this.open = false; this.onclose?.(); }
  all() { return [this, ...this.children.flatMap(n => n.all())]; }
}

const ref = { videoId: 'v', unitId: 'u', index: 1, start: 5, text: '原文' };
const memory = { area: '知识', source: 'AI 推断', text: '旧推断', status: 'active' };

function fixture(result = { question: '题目' }) {
  const body = new Element('body');
  globalThis.document = { body, createElement: tag => new Element(tag) };
  globalThis.localStorage = { getItem(key) { return this[key]; }, setItem(key, v) { this[key] = v; } };
  const root = new Element('section');
  body.append(root);
  const session = {
    videoId: 'v', selectedId: 'u', goal: '理解', material: '私人课件', memories: [memory],
    units: [{ id: 'u', first: 1, last: 2, start: 5, end: 15, title: '主题' }],
    segments: ['范围外', '原文', '末句'].map((text, i) => ({ text, start: i * 5, duration: 5 })),
    answers: ['原始作答'],
  };
  const calls = [], seeks = [], patches = [];
  const ctx = {
    session, run: fn => fn(), seek: t => seeks.push(t),
    request: async payload => { calls.push(payload); return result; },
    save: async patch => { patches.push(patch); Object.assign(session, patch); render(); },
  };
  function render() { root.replaceChildren(); renderPrivacy(root, ctx); }
  const find = name => body.all().find(n => n['aria-label'] === name || (n.tag === 'button' && n.textContent === name));
  const click = name => {
    const button = find(name);
    assert.ok(button && !button.disabled, name);
    return button.onclick();
  };
  const check = (name, state = true) => { const n = find(name); n.checked = state; n.onchange?.(); };
  return { ctx, session, calls, seeks, patches, find, click, check, render, root, body };
}

test('preview precedes recall, filters private data and preserves the parsed response', async () => {
  const result = { question: '题目', rubric: [1] };
  const { ctx, calls, click, body } = fixture(result);
  const pending = ask(ctx, 'recall', { answer: '当前', history: ['历史'], profile: ['泄漏'],
    material: '泄漏', nested: { apiKey: '泄漏', text: 'C:\\private\\a /home/private/a sk-test12345678' } }, '出题');
  assert.match(body.textContent, /Modelflare.*gpt-6.3-astra/s);
  assert.match(body.textContent, /1.*2/s);
  assert.equal(calls.length, 0);
  click('确认发送');
  assert.equal(await pending, result);
  assert.equal(calls[0].data.answer, '当前');
  assert.equal(calls[0].data.goal, '理解');
  assert.deepEqual(calls[0].data.segments.map(s => [s.index, s.text]), [[1, '原文'], [2, '末句']]);
  assert.doesNotMatch(JSON.stringify(calls), /历史|私人课件|泄漏|旧推断|原始作答|范围外|private|test12345678/);
});

test('cancel sends nothing, units keep their preselected range, full text needs consent', async () => {
  const { ctx, session, calls, click, check, find } = fixture();
  session.selectedId = null;
  const segments = session.segments.map((s, index) => ({ ...s, index }));
  const cancelled = ask(ctx, 'units', { segments }, '划分');
  assert.ok(find('确认发送').disabled);
  click('取消');
  await assert.rejects(cancelled, /取消/);
  assert.equal(calls.length, 0);
  const partial = ask(ctx, 'units', { segments: segments.slice(1) }, '划分');
  click('确认发送');
  await partial;
  assert.deepEqual(calls[0].data.segments, segments.slice(1));
  const full = ask(ctx, 'units', { segments }, '划分');
  check('授权发送完整字幕');
  click('确认发送');
  await full;
  assert.deepEqual(calls[1].data.segments, segments);
});

test('one-time grants exclude inactive memories and can be withdrawn', async () => {
  const { ctx, session, calls, click, check } = fixture();
  session.memories.push(...['expired', 'corrected', 'archived', 'unresolved'].map(status => ({ ...memory, status, text: '无效' })));
  const p = ask(ctx, 'question', {}, '出题');
  check('授权发送个人档案');
  check('授权发送用户材料（可能含敏感信息）');
  click('确认发送');
  await p;
  assert.equal(calls[0].data.material, '私人课件');
  assert.deepEqual(calls[0].data.profile.map(m => m.text), ['旧推断']);
  const q = ask(ctx, 'question', {}, '出题');
  check('授权发送个人档案');
  check('授权发送个人档案', false);
  click('确认发送');
  await q;
  assert.doesNotMatch(JSON.stringify(calls[1]), /私人课件|旧推断/);
});

test('temporary explanation checks every citation locally and never saves a turn', async () => {
  const references = [ref, ...Object.entries({ videoId: 'bad', unitId: 'bad', text: '错', start: 9, index: 0 })
    .map(([key, value]) => ({ ...ref, [key]: value }))];
  const { render, root, find, click, check, calls, seeks, patches, session } = fixture({
    conclusion: '结论示例', evidence: '证据', uncertainty: '存疑', limitation: '反例', verification: '核对',
    conflict: true, official: '未经确认', inference: '推断', references,
  });
  render();
  find('选文或问题').value = '为什么';
  check('临时无记忆对话');
  const p = click('深度讲解');
  assert.ok(!find('授权发送个人档案'));
  click('确认发送');
  await p;
  assert.equal(calls[0].data.question, '为什么');
  assert.deepEqual(patches, []);
  assert.match(root.textContent, /冲突.*待验证/s);
  assert.match(root.textContent, /官方资料.*待验证/s);
  assert.equal(root.all().filter(n => n.tag === 'button' && n.textContent.startsWith('回看')).length, 1);
  click('回看 5 秒');
  session.videoId = 'changed';
  click('回看 5 秒');
  assert.deepEqual(seeks, [5]);
});

test('correcting an inference retires it without rewriting the original answer', async () => {
  const { render, find, click, check, ctx, calls, session } = fixture();
  render();
  find('修正内容').value = '已理解';
  await click('修正');
  const p = ask(ctx, 'hint', {}, '提示');
  check('授权发送个人档案');
  click('确认发送');
  await p;
  assert.deepEqual(session.answers, ['原始作答']);
  assert.deepEqual(calls[0].data.profile.map(m => m.text), ['已理解']);
});

test('course and global defaults can be overridden for one request', async () => {
  const { render, check, click, ctx, calls, find } = fixture();
  render();
  check('全局默认发送单元字幕', false);
  await click('保存隐私设置');
  const first = ask(ctx, 'hint', {}, '提示');
  click('确认发送');
  await first;
  assert.equal(calls[0].data.segments, undefined);
  find('本课程字幕范围').value = '当前单元';
  await click('保存隐私设置');
  const second = ask(ctx, 'hint', {}, '提示');
  assert.equal(find('发送当前单元字幕').checked, true);
  check('发送当前单元字幕', false);
  click('确认发送');
  await second;
  assert.equal(calls[1].data.segments, undefined);
});

test('explicit memory and local reporting are independent of the model response', async () => {
  const { render, session, find, click, patches, root } = fixture({ conclusion: '示例', inference: '疑点', memory: memory });
  render();
  find('选文或问题').value = '例子';
  const pending = click('深度讲解');
  click('确认发送');
  await pending;
  assert.equal(patches.length, 0);
  assert.match(root.textContent, /证据不足.*待验证/s);
  await click('记住');
  assert.equal(session.memories.at(-1).text, '疑点');
  find('举报说明').value = '证据不符';
  await click('举报事实错误');
  assert.equal(session.reports[0].kind, '事实');
  assert.equal(session.reports[0].unitId, 'u');
  assert.equal(session.reports[0].text, '证据不符');
});
