const test = require("node:test");
const assert = require("node:assert/strict");

const settings = require("../settings.js");

test("Modelflare fixes the model and endpoint and trims matching keys", () => {
  assert.deepEqual(settings.DEFAULTS, {
    provider: "modelflare",
    aiBaseUrl: "https://modelflare.dev/v1",
    aiModel: "gpt-6.3-astra",
    aiApiKey: "",
    supadataApiKey: "",
  });
  const normalized = settings.normalize({
    provider: "modelflare",
    aiApiKey: "  example-key  ",
    aiModel: "example-model",
    supadataApiKey: "  example-supadata  ",
  });

  assert.equal(normalized.aiModel, settings.DEFAULTS.aiModel);
  assert.deepEqual(settings.normalize(normalized), normalized);
  assert.equal(normalized.aiApiKey, "example-key");
  assert.equal(normalized.supadataApiKey, "example-supadata");
  assert.equal(
    settings.chatCompletionsUrl(),
    "https://modelflare.dev/v1/chat/completions",
  );
  for (const provider of ["deepseek", "custom", "unexpected"]) {
    assert.throws(() => settings.chatCompletionsUrl(provider), /Unsupported AI provider/);
  }
});

test("normalization isolates legacy and mismatched AI keys and preserves Supadata", () => {
  for (const source of [
    {},
    { provider: "deepseek" },
    { provider: "unexpected" },
    { provider: "custom", aiBaseUrl: settings.DEFAULTS.aiBaseUrl },
    { provider: "modelflare", aiBaseUrl: "https://api.example.com/v1" },
    { provider: "modelflare", aiBaseUrl: "https://modelflare.dev/v2" },
  ]) {
    const first = settings.normalize({
      ...source,
      aiModel: "example-model",
      aiApiKey: "old-key",
      supadataApiKey: " example-supadata ",
    });
    assert.deepEqual(first, { ...settings.DEFAULTS, supadataApiKey: "example-supadata" });
    assert.deepEqual(settings.normalize(first), first);
    const replaced = settings.normalize({ ...first, aiApiKey: " new-key " });
    assert.deepEqual(replaced, { ...first, aiApiKey: "new-key" });
  }
});

test("Supadata receives a canonical YouTube URL", () => {
  assert.equal(
    settings.canonicalYouTubeUrl("ydTeb_I0b94"),
    "https://www.youtube.com/watch?v=ydTeb_I0b94",
  );
  assert.throws(
    () => settings.canonicalYouTubeUrl('"><script>'),
    /Invalid YouTube video ID/,
  );
});
