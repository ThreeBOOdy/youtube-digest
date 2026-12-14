import test from 'node:test';
import assert from 'node:assert/strict';
import { renderUnits } from '../study/units.mjs';

class Element {
  children = [];
  listeners = {};
  ownerDocument = { createElement: tag => new Element(tag) };
  constructor(tag) { this.tag = tag; }
  append(...nodes) { this.children.push(...nodes); }
  addEventListener(type, fn) { this.listeners[type] = fn; }
  all(tag) {
    return this.children.flatMap(node => [node, ...node.all()]).filter(node => !tag || tag === node.tag);
  }
}

const proposal = { title: '重点', first: 1, last: 2, importance: '高', pending: true };
const old = { ...proposal, id: 'old', title: '我的修改', start: 4, end: 15 };

function app(initial = {}) {
  const session = { videoId: 'v', title: '课程', goal: '私密目标', position: 4, units: [], selectedId: null,
    segments: [0, 4, 9, 15].map((start, i) => ({ start, duration: [4, 5, 6, 4][i], text: `字幕${i}` })), ...initial };
  const root = new Element('main');
  const calls = [], saves = [], seeks = [];
  const ctx = {
    session, run: async fn => fn(), seek: time => seeks.push(time),
    async ask(...args) { calls.push(args); return { units: [proposal] }; },
    async save(patch) { saves.push(patch); Object.assign(session, patch); render(); },
  };
  function render() {
    root.children = [];
    assert.equal(renderUnits(root, ctx), undefined);
  }
  function click(name, i = 0) {
    const button = root.all('button').filter(b => b.textContent === name)[i];
    assert.ok(button && !button.disabled, name);
    assert.equal(button.type, 'button');
    return button.listeners.click();
  }
  function field(name, i = 0) {
    return root.all('label').filter(l => l.textContent === name)[i].children[0];
  }
  render();
  return { root, session, ctx, calls, saves, seeks, click, field, render,
    text: () => root.all().map(n => n.textContent).join(' ') };
}

test('generation sends only numbered excerpts, derives times and restores selection', async () => {
  const h = app();
  assert.equal(h.calls.length, 0);
  h.field('起始编号').value = '1';
  h.field('结束编号').value = '2';
  await h.click('生成知识单元');
  const [kind, data, instruction] = h.calls[0];
  assert.equal(kind, 'units');
  assert.deepEqual(data, { segments: [{ index: 1, text: '字幕1' }, { index: 2, text: '字幕2' }] });
  assert.match(instruction, /title.*first.*last.*importance.*pending/);
  const [unit] = h.session.units;
  assert.ok(typeof unit.id === 'string' && unit.id);
  assert.deepEqual(unit, { ...proposal, id: unit.id, start: 4, end: 15 });
  assert.match(h.text(), /待确认/);
  assert.match(h.text(), /字幕1.*字幕2/);
  await h.click('确认单元');
  await h.click('选择');
  const reopened = app(structuredClone(h.session));
  assert.match(reopened.text(), /已选择/);
  assert.equal(reopened.session.units[0].pending, false);
  await reopened.click('回看');
  assert.deepEqual(reopened.seeks, [4]);
  assert.equal(reopened.calls.length, 0);
});

test('replacement needs permission; parent cancellation and stale results never save', async () => {
  const h = app({ units: [old] });
  await assert.rejects(h.click('生成知识单元'), /替换/);
  assert.equal(h.calls.length, 0);
  h.field('允许替换现有单元').checked = true;
  h.ctx.ask = async () => null;
  await h.click('生成知识单元');
  h.ctx.ask = async () => ({ units: [proposal] });
  const request = h.click('生成知识单元');
  h.session.videoId = 'next';
  await request;
  assert.deepEqual(h.saves, []);
});

test('rejects malformed batches, forged times and out-of-scope indices atomically', async () => {
  const h = app({ units: [old] });
  h.field('允许替换现有单元').checked = true;
  h.field('起始编号').value = '1';
  for (const units of [[], Array(4).fill(proposal), ...[
    { first: 0 }, { last: 4 }, { last: 0 }, { first: 1.5 }, { title: ' ' },
    { pending: 'false' }, { importance: null }, { start: 123, end: 987 },
  ].map(change => [proposal, { ...proposal, ...change }])]) {
    h.ctx.ask = async () => ({ units });
    await assert.rejects(h.click('生成知识单元'), /字幕|单元/);
  }
  assert.deepEqual(h.saves, []);
  assert.deepEqual(h.session.units, [old]);
});

test('missing or inverted subtitles prevent sending', async () => {
  assert.match(app({ segments: [] }).text(), /字幕/);
  const h = app();
  h.session.segments[2].start = 1;
  await assert.rejects(h.click('生成知识单元'), /时间/);
  assert.equal(h.calls.length, 0);
});

test('manual edits retain source boundaries and selection across reorder, split, merge and deletion', async () => {
  const h = app();
  h.field('我的问题').value = '为什么？';
  await h.click('添加问题');
  const id = h.session.selectedId;
  assert.deepEqual(h.session.units, [{ id, title: '为什么？', first: 0, last: 3, start: 0, end: 19, importance: '自选', pending: false }]);
  h.field('标题').value = '新标题';
  h.field('起始编号', 1).value = '1';
  await h.click('保存修改');
  assert.equal(h.session.units[0].title, '新标题');
  assert.equal(h.session.units[0].start, 4);
  h.field('拆分点（右段首编号）').value = '1';
  await assert.rejects(h.click('拆分'), /拆分/);
  h.field('拆分点（右段首编号）').value = '2';
  await h.click('拆分');
  assert.deepEqual(h.session.units.map(u => [u.first, u.last, u.start, u.end]), [[1, 1, 4, 9], [2, 3, 9, 19]]);
  const right = h.session.units[1].id;
  assert.notEqual(right, id);
  await h.click('上移');
  assert.equal(h.session.selectedId, id);
  assert.equal(h.session.units[0].id, right);
  await h.click('与下一单元合并');
  assert.equal(h.session.selectedId, right);
  assert.deepEqual(h.session.units.map(u => [u.first, u.last, u.start, u.end]), [[1, 3, 4, 19]]);
  await h.click('删除');
  assert.deepEqual(h.session.units, []);
  assert.equal(h.session.selectedId, null);
  assert.equal(h.calls.length, 0);
});
