# YouTube Digest · Local Modelflare edition

[English](README.md) | [简体中文](README.zh-CN.md)

This local adaptation of v1.2.0 brings searchable captions, bilingual translations, overviews, selected-text explanations and timestamped notes into the Chrome side panel. All AI features use Modelflare's `gpt-6.3-astra`. Downloading an upstream release will not include these changes.

## Load and configure

1. In Chrome 116 or newer, visit `chrome://extensions` and enable Developer mode. Click **Reload** on YouTube Digest if you already loaded this directory. For a new installation, select **Load unpacked** and choose the local folder directly containing `manifest.json`. Extract any ZIP first. Keep the folder in place.
2. Close old settings and side panels. Refresh existing YouTube tabs. Right-click the extension icon and choose **Options**, or open **Settings** in the panel. Check for **Modelflare · gpt-6.3-astra**.
3. Enter your own [Supadata key](https://dash.supadata.ai/) in **Supadata API key** if not already configured.
4. In [Modelflare API Keys](https://modelflare.dev/keys), create a dedicated key in a group that lists `gpt-6.3-astra`. Enter it yourself in **Modelflare API key**, click **Save settings**, and reopen the panel. The endpoint and model are fixed.

Keys for DeepSeek, custom providers or unlabelled configurations are ignored. Saving replaces the old AI credential. Your notes, cache and Supadata settings remain in `chrome.storage.local` for the same extension and profile. Changing extension IDs or uninstalling can cause data loss. Keep keys out of prompts, chat, source files, commits, logs and screenshots.

## Test on YouTube

1. Open a new, uncached public `https://www.youtube.com/watch` video with native English captions. Open the extension, search the transcript and click a timestamp to check playback.
2. Choose **双语**, scroll and check alignment. Select a sentence for an explanation. Open **Overview** and check chapters and quotes against the video.
3. Save a timestamped note, reopen **Notes** and jump back to it. Confirm the model in Modelflare usage records. Cached results can skip requests. If necessary use **Clear cached digests** without resetting all extension data.

## Requests, costs and privacy

- Supadata receives the canonical video URL and retrieves captions with `mode=native`, preferring English. No generated transcription fallback is used. Shorts, streams, restricted videos and videos without captions may fail.
- [Chat Completions](https://docs.modelflare.dev/models/text/chat-completions/) uses `POST https://modelflare.dev/v1/chat/completions` with Bearer authentication. The request includes `model`, `messages`, `max_completion_tokens` and, when JSON is needed, `response_format`. The extension reads `choices[0].message.content`. It omits `thinking`, `temperature` and `max_tokens`. DeepSeek's empty-content retry is disabled for Modelflare. There is no automatic provider fallback.
- Overviews can send the transcript and metadata. Translation, explanations and note polishing send relevant content and context. Modelflare may forward requests upstream. No extension developer server or telemetry is used. HTTPS host access is limited to `www.youtube.com`, `api.supadata.ai` and `modelflare.dev`.
- Check [Supadata pricing](https://supadata.ai/pricing) and [Modelflare group rates](https://modelflare.dev/pricing/gpt-6.3-astra) separately. Scrolling translates visible segments on demand. Long videos and manual retries can increase spending. Set account limits.
- Options lets you clear cached digests, delete notes or reset all extension data. Chrome local storage is not a password vault. See [Privacy](PRIVACY.md) and [Security](SECURITY.md).

## Troubleshooting

- If the panel is missing, check site access, reload the extension and refresh a standard watch page. For missing captions check the native track and Supadata quota.
- For AI errors 401 or 403, verify your Modelflare key, group and model access. For 429, check rate and spending limits. Use Retry manually for empty translations or timeouts. Never share headers or full network logs.

## Workspace checks

From the source directory containing `package.json`, use Node.js 20+, npm and Python 3.9+ available as `python`. No third-party packages are needed.

```sh
npm test
npm run check
npm run package
```

Tests simulate Chrome and provider responses without real credentials. Checks cover JS syntax, host permissions and common credential patterns. Packaging verifies the contents of `youtube-digest-modelflare.zip` against an allowlist. The installation ZIP excludes build tools and tests. Automated tests do not verify account access or live YouTube interactions.

[Upstream project](https://github.com/zarazhangrui/youtube-digest) · [MIT license](LICENSE)
