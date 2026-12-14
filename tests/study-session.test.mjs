import test from 'node:test';
import assert from 'node:assert/strict';
import { repository, markdown, backup, restore, needsRecall } from '../study/session.mjs';

function local() {
  const data = {};
  return {
    async get(key) { return structuredClone(key ? {[key]: data[key]} : data); },
    async set(patch) { Object.assign(data, structuredClone(patch)); },
    async remove(key) { delete data[key]; },
  };
}
const locks = { request: (_, run) => run() };
const video = {videoId:'abc12345678', title:'Attention', position:37, segments:[{start:35,duration:3,text:'What is a query?'}]};
test('sessions survive restart, isolate videos and reject stale workspace saves', async () => {
  const storage = local();
  const db = repository(storage,locks);
  const first = await db.open(video);
  await db.save(first,{draft:'未完成', status:'paused'});
  const other = await db.open({...video,videoId:'xyz12345678'});
  assert.equal(other.draft,'');
  const resumed = await repository(storage,locks).open(video);
  assert.equal(resumed.draft,'未完成');
  assert.equal(resumed.position,37);
  await assert.rejects(db.save(first,{draft:'旧页面'}));
  await db.remove(resumed);
  await assert.rejects(db.save(resumed,{draft:'已删除'}));
  assert.equal((await db.list()).length,1);
});

test('backup restores original attempts and review without granting permissions', async () => {
  const db = repository(local(),locks);
  const s = await db.save(await db.open(video),{material:'课件',draft:'test',
    rounds:[{id:'a',question:'Q',attempts:[{text:'初答'},{text:'重答'}],hints:[]}],
    reviews:[{unitId:'u',dueAt:12345}],authorization:true});
  const copy = restore(backup(s));
  assert.equal(copy.material,'课件');
  assert.equal(copy.authorization,undefined);
  assert.equal(copy.reviews[0].dueAt,12345);
  assert.match(markdown(copy),/重答/);
  assert.ok(needsRecall(copy,copy.updatedAt+86400001));
  assert.throws(()=>restore(backup({...s,rounds:[null]})));
  assert.throws(()=>restore(backup({...s,videoId:'../bad'})));
  assert.throws(()=>restore('not json'));
});
