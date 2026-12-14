const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const vm = require('node:vm');
const settings = require('./settings');
const options = require('./options');
const read = name => readFileSync(name, 'utf8');
const endpoint = 'https://modelflare.dev/v1/chat/completions';
const model = 'gpt-6.3-astra';
const sample = () => ({ provider: 'modelflare', aiApiKey: randomUUID(), supadataApiKey: randomUUID() });
const reply = (content, finish_reason = 'stop') => Response.json({ choices: [{ message: { content }, finish_reason }] });
const batch = { segments: [{ id: 'a', text: 'gradient descent' }] };
const translated = JSON.stringify({ segments: [{ id: 'a', text: '梯度下降' }] });

function worker(responses, stored = sample(), config = settings) {
  const calls = [];
  const event = { addListener() {} };
  const local = {
    async setAccessLevel() {},
    async get(k) { return k === settings.STORAGE_KEY ? { [k]: stored } : {}; },
  };
  const ctx = vm.createContext({
    importScripts() {}, YTD_SETTINGS: config, URL, AbortController, TextDecoder, TextEncoder,
    setTimeout, clearTimeout,
    chrome: { storage: { local }, action: { onClicked: event }, sidePanel: { setPanelBehavior() {} },
      runtime: { onInstalled: event, onMessage: event, getURL: name => name },
      tabs: { onUpdated: event, onActivated: event } },
    async fetch(url, init) {
      if (/^prompts\/[\w-]+\.md$/.test(url)) return new Response(read(url));
      const ai = url === endpoint;
      const auth = ai ? init.headers.Authorization === `Bearer ${stored.aiApiKey}` :
        init.headers['x-api-key'] === stored.supadataApiKey;
      calls.push({ url, auth, redirect: init.redirect, method: init.method,
        body: init.body && JSON.parse(init.body), headers: Object.keys(init.headers) });
      if (!responses.length) throw new Error('意外请求');
      return responses.shift();
    },
  });
  vm.runInContext(read('background.js'), ctx);
  return { ctx, calls, translate: () => ctx.handleTranslateContent(batch, 'transcriptBatch', 'zh', 'CS') };
}

test('教学请求隔离资料，解析 JSON，拒绝非结构响应', async () => {
  const {ctx,calls}=worker([reply('{"question":"Q"}'), reply('no')]);
  const payload={task:'question',instruction:'提出问题',data:{text:'untrusted'}};
  const result=await ctx.studyCompletion(payload);
  assert.equal(result.value.question,'Q');
  assert.ok(!calls[0].body.messages[0].content.includes('untrusted'));
  assert.ok(calls[0].body.messages[1].content.includes('untrusted'));
  await assert.rejects(ctx.studyCompletion(payload), /格式/);
});

test('工作区身份、权限及模型固定，不接受存储中的任意地址', () => {
  const m = require('./manifest.json');
  assert.equal(m.name, 'YouTube Digest');
  assert.deepEqual(m.host_permissions, ['https://www.youtube.com/*', 'https://api.supadata.ai/*', 'https://modelflare.dev/*']);
  assert.equal(settings.chatCompletionsUrl(), endpoint);
  assert.throws(() => settings.chatCompletionsUrl('custom'));
  assert.equal(settings.normalize({ ...sample(), aiModel: 'other' }).aiModel, model);
  assert.ok(!settings.normalize({ ...sample(), aiBaseUrl: 'https://example.invalid' }).aiApiKey);
});

test('旧服务、未知服务和未标记的凭据不会发给 Modelflare', async () => {
  for (const provider of ['deepseek', 'custom', 'other', undefined]) {
    const previous = { ...sample(), provider };
    const normalized = settings.normalize(previous);
    assert.ok(normalized.supadataApiKey === previous.supadataApiKey && !normalized.aiApiKey);
    const w = worker([], previous);
    await assert.rejects(w.ctx.requestAiCompletion({}), { code: 'NO_AI_KEY' });
    assert.equal(w.calls.length, 0);
  }
});

test('设置页中英文标签和本地保存，旧密钥不回填', async () => {
  const html = read('options.html');
  for (const lang of ['en', 'zh-CN']) {
    for (const [, key] of html.matchAll(/data-i18n(?:-html|-aria-label)?="([^"]+)"/g)) {
      assert.ok(Object.hasOwn(options.COPY[lang], key), key);
    }
    for (const key of ['aiApiKeyLabel', 'lede', 'privacyNote', 'migrationWarning', 'addAiKey']) {
      assert.match(options.translate(lang, key), /Modelflare/);
      assert.doesNotMatch(options.translate(lang, key), /DeepSeek/i);
    }
  }
  const fields = {};
  for (const [, id] of html.matchAll(/ id="([^"]+)"/g)) {
    fields[id] = { value: '', addEventListener(name, fn) { this[name] = fn; } };
  }
  const old = { ...sample(), provider: 'deepseek' };
  const saved = { [settings.STORAGE_KEY]: old };
  const local = { get: async () => saved, set: async data => Object.assign(saved, data) };
  const document = { readyState: 'loading', documentElement: {}, getElementById: id => fields[id],
    querySelectorAll: () => [], addEventListener(name, fn) { this[name] = fn; } };
  options.initialize({ chrome: { storage: { local } }, document, YTD_SETTINGS: settings });
  await document.DOMContentLoaded();
  assert.ok(!fields.aiApiKey.value && fields.supadataApiKey.value === old.supadataApiKey);
  fields.aiApiKey.value = randomUUID();
  await fields.settingsForm.submit({ preventDefault() {} });
  assert.ok(settings.normalize(saved[settings.STORAGE_KEY]).aiApiKey === fields.aiApiKey.value);
});

test('字幕请求单独使用 Supadata 原生字幕接口', async () => {
  const w = worker([Response.json({ content: [{ text: 'hi', offset: 2000 }] })]);
  assert.ok((await w.ctx.handleFetchTranscript('abcdefghijk')).success);
  const [call] = w.calls;
  assert.equal(new URL(call.url).origin, 'https://api.supadata.ai');
  assert.equal(new URL(call.url).searchParams.get('mode'), 'native');
  assert.deepEqual(call.headers, ['x-api-key']);
  assert.ok(call.auth);
});

test('翻译按 ID 对齐，使用 Chat Completions 参数，禁用重定向', async () => {
  const w = worker([reply(translated)]);
  const result = await w.translate();
  assert.equal(result.translatedContent?.segments[0].text, '梯度下降');
  const [call] = w.calls;
  assert.ok(call.auth && call.redirect === 'error' && call.method === 'POST');
  assert.equal(call.url, endpoint);
  assert.deepEqual(call.headers.sort(), ['Authorization', 'Content-Type']);
  assert.deepEqual(Object.keys(call.body).sort(), ['max_completion_tokens', 'messages', 'model', 'response_format']);
  assert.equal(call.body.model, model);
  assert.equal(call.body.max_completion_tokens, 1536);
  assert.deepEqual(call.body.messages.map(m => m.role), ['system', 'user']);
  assert.equal(call.body.response_format.type, 'json_object');
});

test('概览、讲解与笔记润色使用同一服务，讲解使用普通文本', async () => {
  const w = worker([reply('{"chapters":[{"title":"Intro","timestampSeconds":5}]}'), reply('解释'), reply('{"quote":"笔记"}')]);
  const result = await w.ctx.handleAnalyzeTranscript('[0:05] start', 'CS', 'course', '', 60);
  assert.equal(result.analysis?.chapters[0].timestamp, '0:05');
  assert.equal((await w.ctx.handleExplainSelection('loss', 'training', 'CS')).explanation, '解释');
  assert.equal(await w.ctx.cleanupNoteText('loss', '', '', 'loss', 'CS'), '笔记');
  assert.ok(w.calls.every(c => c.url === endpoint && c.body.model === model && c.auth));
  assert.deepEqual(w.calls.map(c => c.body.response_format?.type), ['json_object', undefined, 'json_object']);
});

test('Modelflare 空内容、截断、限速和错误均不重试，不返回服务端错误正文', async () => {
  for (const response of [reply(''), reply(translated, 'length'), new Response('private', { status: 429 }), Response.json({error:{message:'private'}}, { status: 401 })]) {
    const w = worker([response]);
    const result = await w.translate();
    assert.equal(result.success, false);
    assert.doesNotMatch(result.error, /private/);
    assert.equal(w.calls.length, 1);
  }
});

test('仅模拟 DeepSeek 分支使用旧参数并在空响应后重试一次', async () => {
  const w = worker([reply(''), reply(translated)], sample(), {
    ...settings, normalize: input => ({ ...input, provider: 'deepseek', aiModel: 'mock' }),
    chatCompletionsUrl: () => 'mock:deepseek',
  });
  assert.ok((await w.translate()).success);
  assert.equal(w.calls.length, 2);
  const [first, second] = w.calls.map(c => c.body);
  assert.equal(first.thinking.type, 'disabled');
  assert.equal(first.max_tokens, 1536);
  assert.equal(first.temperature, 0.2);
  assert.equal(first.max_completion_tokens, undefined);
  assert.ok(first.response_format && !second.response_format);
});
