/**
 * Shared, non-secret configuration helpers.
 *
 * API keys are stored in chrome.storage.local by options.js. This file contains
 * defaults and validation only, so it is safe to publish.
 */
var YTD_SETTINGS = (() => {
  const STORAGE_KEY = "ytd_settings";
  const DEFAULTS = Object.freeze({
    provider: "modelflare",
    aiApiKey: "",
    aiBaseUrl: "https://modelflare.dev/v1",
    aiModel: "gpt-6.3-astra",
    supadataApiKey: "",
  });

  function normalize(input) {
    // 只有明确属于当前服务的密钥才可以复用，旧版未标注来源的密钥也要隔离。
    const matches = input?.provider === DEFAULTS.provider &&
      (input.aiBaseUrl === undefined || input.aiBaseUrl === DEFAULTS.aiBaseUrl);
    return {
      ...DEFAULTS,
      aiApiKey: matches && typeof input.aiApiKey === "string" ? input.aiApiKey.trim() : "",
      supadataApiKey: typeof input?.supadataApiKey === "string" ? input.supadataApiKey.trim() : "",
    };
  }

  function chatCompletionsUrl(provider = DEFAULTS.provider) {
    if (provider !== DEFAULTS.provider) throw new Error("Unsupported AI provider");
    return `${DEFAULTS.aiBaseUrl}/chat/completions`;
  }

  function canonicalYouTubeUrl(videoId) {
    const normalized = String(videoId || "").trim();
    if (!/^[A-Za-z0-9_-]{6,20}$/.test(normalized)) {
      throw new Error("Invalid YouTube video ID.");
    }
    return `https://www.youtube.com/watch?v=${normalized}`;
  }

  return {
    STORAGE_KEY,
    DEFAULTS,
    normalize,
    chatCompletionsUrl,
    canonicalYouTubeUrl,
  };
})();

if (typeof module !== "undefined" && module.exports) {
  module.exports = YTD_SETTINGS;
}
