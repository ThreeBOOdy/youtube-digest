const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("manifest uses minimized install-time permissions", () => {
  const manifest = JSON.parse(read("manifest.json"));
  const packageJson = JSON.parse(read("package.json"));

  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.minimum_chrome_version, "116");
  assert.equal(packageJson.version, manifest.version);
  assert.equal(manifest.options_ui.page, "options.html");
  assert.deepEqual(manifest.permissions.sort(), ["scripting", "sidePanel", "storage", "tabs"]);
  assert.deepEqual(manifest.host_permissions.sort(), [
    "https://api.supadata.ai/*",
    "https://modelflare.dev/*",
    "https://www.youtube.com/*",
  ]);
  assert.equal(Object.hasOwn(manifest, "optional_permissions"), false);
  assert.equal(Object.hasOwn(manifest, "optional_host_permissions"), false);
  assert.equal(manifest.version, "2.0.0");
});

test("release copy documents current scope without em dashes", () => {
  const readme = read("README.md");
  const chineseReadme = read("README.zh-CN.md");
  const manifest = JSON.parse(read("manifest.json"));
  const packageJson = JSON.parse(read("package.json"));

  assert.doesNotMatch(readme, /—/);
  assert.doesNotMatch(chineseReadme, /—/);
  assert.doesNotMatch(manifest.description, /—/);
  if (packageJson.description !== undefined) {
    assert.doesNotMatch(packageJson.description, /—/);
  }

  assert.equal(manifest.name, "YouTube Digest");
  assert.equal(packageJson.name, "youtube-digest-modelflare");
  assert.equal(packageJson.private, true);
  assert.match(packageJson.scripts.check, /\bpython release\.py check\b/);
  assert.match(packageJson.scripts.package, /\bpython release\.py package\b/);
  assert.match(read("release.py"), /youtube-digest-modelflare\.zip/);
  assert.match(read("scripts/package-extension.sh"), /python release\.py package/);

  for (const doc of [readme, chineseReadme]) {
    assert.match(doc, /^# YouTube Digest.*Modelflare/m);
    assert.match(doc, /chrome:\/\/extensions/);
    assert.match(doc, /https:\/\/dash\.supadata\.ai\//);
    assert.match(doc, /https:\/\/supadata\.ai\/pricing/);
    assert.match(doc, /`mode=native`/);
    assert.match(doc, /https:\/\/modelflare\.dev\/keys/);
    assert.match(doc, /https:\/\/docs\.modelflare\.dev\/models\/text\/chat-completions/);
    assert.match(doc, /https:\/\/modelflare\.dev\/pricing\/gpt-6\.3-astra/);
    assert.match(doc, /max_completion_tokens.*response_format.*choices\[0\]\.message\.content/);
    assert.match(doc, /chrome\.storage\.local/);
    assert.match(doc, /401.*403.*429/);
    assert.match(doc, /npm test\s+npm run check\s+npm run package/);
    assert.match(doc, /`youtube-digest-modelflare\.zip`/);
  }
  assert.match(readme, /Load unpacked.*`manifest\.json`.*Extract.*Keep the folder in place/i);
  assert.match(chineseReadme, /加载已解压的扩展程序.*`manifest\.json`.*解压.*保留该目录/);
  assert.match(readme, /No generated transcription fallback/i);
  assert.match(chineseReadme, /不会切换到 AI 转录/);
  assert.match(readme, /Keys for DeepSeek, custom providers or unlabelled configurations are ignored/);
  assert.match(chineseReadme, /旧 DeepSeek.*来源不明.*密钥不会被沿用/);
  assert.match(readme, /Keep keys out of prompts, chat, source files, commits, logs and screenshots/);
  assert.match(chineseReadme, /请勿把密钥放进源码、提交、日志、截图、聊天或提示词/);
  assert.match(readme, /If the panel is missing.*reload.*refresh/i);
  assert.match(chineseReadme, /面板未打开.*刷新/);

  const docs = [readme, chineseReadme, read("PRIVACY.md"), read("SECURITY.md")];
  for (const doc of docs) {
    assert.match(doc, /https:\/\/modelflare\.dev\/v1\/chat\/completions`/);
    assert.match(doc, /`gpt-6\.3-astra`/);
    assert.doesNotMatch(doc, /\bYT Digest\b|deepseek\.com|deepseek-v4-flash/i);
    assert.doesNotMatch(doc, /custom OpenAI-compatible|optional custom-origin|chosen AI provider|configure a different OpenAI-compatible/i);
  }
  assert.match(readme, /There is no automatic provider fallback/);
  assert.match(chineseReadme, /不执行 DeepSeek 的空响应重试，也不切换服务/);
});

test("options keep the provider fixed and customization instructions safe", () => {
  const optionsPage = read("options.html");
  const optionsStyles = read("options.css");
  const optionsScript = read("options.js");
  assert.match(optionsPage, /dash\.supadata\.ai\/auth\/sign-up/i);
  assert.match(optionsPage, /modelflare\.dev\/keys/i);
  assert.doesNotMatch(optionsPage, /<select\b/i);
  assert.doesNotMatch(optionsPage, /id="(?:provider|aiBaseUrl|aiModel)"/);
  const detailsTag = optionsPage.match(
    /<details\b[^>]*class="card customization-card"[^>]*>/,
  );
  assert.ok(detailsTag, "Expected a native Local remix details disclosure");
  assert.doesNotMatch(detailsTag[0], /\sopen(?:\s|=|>)/i);
  assert.match(
    optionsPage,
    /<summary class="customization-summary">[\s\S]*Want to use another AI model\?[\s\S]*Edit and copy a safe prompt for your coding agent[\s\S]*<\/summary>/,
  );
  assert.match(
    optionsPage,
    /class="customization-steps"[\s\S]*Open the extracted YouTube Digest project folder in your coding[\s\S]*Replace \[PROVIDER\] and \[MODEL\][\s\S]*Never include API keys[\s\S]*<\/ol>/,
  );
  assert.match(
    optionsPage,
    /class="prompt-reminder"[\s\S]*Before copying, replace \[PROVIDER\] and \[MODEL\]/,
  );
  assert.doesNotMatch(optionsPage, /~\/Documents\/youtube-digest/);
  assert.doesNotMatch(optionsPage, /%USERPROFILE%\\Documents\\youtube-digest/);
  assert.match(optionsPage, /id="copyCustomizationPromptBtn"/);
  assert.match(optionsStyles, /\.customization-summary:hover\s*\{/);
  assert.match(optionsStyles, /\.customization-summary:focus-visible\s*\{/);
  assert.match(optionsStyles, /\.data-card\s*\{[^}]*margin-top:\s*36px;/);
  assert.match(optionsScript, /clipboard\.writeText/);
  assert.match(optionsScript, /Edited prompt copied\./);
  assert.match(optionsPage, /class="provider-name">Modelflare · gpt-6\.3-astra</);
  assert.match(optionsScript, /settingsApi\.normalize\(previous\)[\s\S]*previous\?\.aiApiKey && !settings\.aiApiKey[\s\S]*"migrationWarning"/);
  assert.match(optionsScript, /provider: settingsApi\.DEFAULTS\.provider[\s\S]*storage\.set\(\{ \[settingsApi\.STORAGE_KEY\]: settings \}\)/);

  const customizationPrompt = optionsPage.match(/<textarea id="customizationPrompt"[^>]*>([\s\S]*?)<\/textarea>/)[1];
  assert.match(customizationPrompt, /Work only in the current workspace.*manifest\.json.*manifest name is YouTube Digest.*If verification fails, stop/);
  assert.match(customizationPrompt, /Do not search other folders, edit a guessed copy, assume an installation path/);
  assert.match(customizationPrompt, /minimum Chrome host permissions.*Preserve bring-your-own-key and local Chrome storage/);
  assert.match(customizationPrompt, /Never put API keys in source code, commits, logs, screenshots, this prompt, or chat.*enter the key myself/);
  assert.match(customizationPrompt, /reload the unpacked extension and test it on a real YouTube video/);
  assert.doesNotMatch(customizationPrompt, /Documents|USERPROFILE/);
});

test("product UI contains no emoji or emoji-like pictographs", () => {
  const productUi = [
    read("sidepanel.html"),
    read("sidepanel.js"),
    read("content.js"),
    read("options.html"),
    read("options.js"),
  ].join("\n");

  assert.doesNotMatch(
    productUi,
    /\p{Extended_Pictographic}|[✓✕⧉▶]/u,
  );
  assert.doesNotMatch(productUi, /&#(?:9655|9888);/);
});

test("selection actions use two equal edge-to-edge hover areas", () => {
  const css = read("sidepanel.css");

  assert.match(
    css,
    /\.explain-tooltip\s*\{[^}]*padding:\s*0;[^}]*overflow:\s*hidden;/,
  );
  assert.match(
    css,
    /\.explain-btn,\s*\.selection-note-btn\s*\{[^}]*flex:\s*1 1 50%;[^}]*border-radius:\s*0;/,
  );
  assert.match(
    css,
    /\.explain-tooltip\s*\{[^}]*animation:\s*selectionToolbarIn/,
  );
  assert.match(
    css,
    /@keyframes selectionToolbarIn\s*\{[\s\S]*transform:\s*translate\(-50%, 4px\);[\s\S]*transform:\s*translate\(-50%, 0\);/,
  );
});

test("note delete is an accessible SVG action at the end of the action row", () => {
  const js = read("sidepanel.js");
  const css = read("sidepanel.css");

  assert.match(
    js,
    /<div class="note-actions">[\s\S]*class="[^"]*note-play[^"]*"[\s\S]*class="note-delete"[\s\S]*aria-label="Delete note"[\s\S]*<svg viewBox="0 0 24 24" aria-hidden="true">/,
  );
  assert.doesNotMatch(js, /class="note-delete"[^>]*>Delete<\/button>/);
  assert.match(
    css,
    /\.note-delete\s*\{[^}]*place-items:\s*center;[^}]*margin-left:\s*auto;/,
  );
  assert.match(css, /\.note-delete:focus-visible\s*\{[^}]*outline:/);
});

test("notes filters preserve selected contrast and expose pressed state", () => {
  const html = read("sidepanel.html");
  const css = read("sidepanel.css");
  const js = read("sidepanel.js");

  assert.match(
    html,
    /id="notesFilterThis"[\s\S]*?aria-pressed="true"[\s\S]*?>[\s\S]*?This Video/,
  );
  assert.match(
    html,
    /id="notesFilterAll"[\s\S]*?aria-pressed="false"[\s\S]*?>[\s\S]*?All Notes/,
  );
  assert.match(
    css,
    /\.notes-filter \.enhance-btn\.active:hover:not\(:disabled\)\s*\{[^}]*background:\s*var\(--accent-hover\);[^}]*color:\s*white;/,
  );
  assert.match(
    css,
    /\.notes-filter \.enhance-btn:hover:not\(:disabled\)\s*\{[^}]*background:\s*transparent;[^}]*color:\s*var\(--text-secondary\);/,
  );
  assert.match(css, /\.notes-filter \.enhance-btn:focus-visible\s*\{[^}]*outline:/);
  assert.match(js, /setNotesFilter\(false\)/);
  assert.match(js, /setNotesFilter\(true\)/);
  assert.match(js, /setAttribute\("aria-pressed", String\(!showAll\)\)/);
  assert.match(js, /setAttribute\("aria-pressed", String\(showAll\)\)/);
});

test("runtime has no source-file credential dependency or retired model", () => {
  const runtime = [
    "background.js",
    "content.js",
    "sidepanel.js",
    "options.js",
    "settings.js",
  ]
    .map(read)
    .join("\n");

  assert.doesNotMatch(runtime, /\bCONFIG\./);
  assert.doesNotMatch(runtime, /importScripts\(["']config\.js/);
  assert.doesNotMatch(runtime, /\bdeepseek-(?:chat|v4-flash)\b|api\.deepseek\.com/i);
  assert.match(runtime, /gpt-6\.3-astra/);
});

test("background reconciles side-panel state after navigation commits", () => {
  const background = read("background.js");

  assert.match(
    background,
    /function getNavigationUrl\(changeInfo, tab\)[\s\S]*changeInfo\.status !== "loading"[\s\S]*changeInfo\.status !== "complete"[\s\S]*tab\.pendingUrl \|\| tab\.url/,
  );
  assert.match(
    background,
    /chrome\.tabs\.onUpdated\.addListener\(\(tabId, changeInfo, tab\)[\s\S]*getNavigationUrl\(changeInfo, tab\)[\s\S]*updatePanelForTab\(tabId, url, tab\.windowId\)/,
  );
  assert.match(
    background,
    /function closePanelForTab\(tabId, windowId\)[\s\S]*chrome\.sidePanel\.close\(\{ tabId \}\)[\s\S]*chrome\.sidePanel\.close\(\{ windowId \}\)/,
  );
  assert.match(
    background,
    /await closePanelForTab\(tabId, windowId\);[\s\S]*setOptions\(\{ tabId, enabled: false \}\)/,
  );
});

test("retired Remix and reader files are absent", () => {
  for (const file of [
    "reader.html",
    "reader.js",
    "remix-prompts.js",
    "config.example.js",
  ]) {
    assert.equal(fs.existsSync(path.join(root, file)), false, file);
  }
});

test("published prompt files contain runtime sections", () => {
  const expectedSections = {
    "prompts/analysis.md": ["System prompt", "User prompt"],
    "prompts/explain.md": ["System prompt", "User prompt"],
    "prompts/note-cleanup.md": ["System prompt", "User prompt"],
    "prompts/translation.md": [
      "Shared base rules",
      "Chinese rules",
      "Transcript batch translation",
    ],
  };

  for (const [file, sections] of Object.entries(expectedSections)) {
    const markdown = read(file);
    for (const section of sections) {
      assert.match(markdown, new RegExp(`^## ${section}$`, "m"));
    }
  }
});
