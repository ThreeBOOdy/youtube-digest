# Privacy

Local Modelflare edition based on v1.2.0

YouTube Digest is a GitHub-only, bring-your-own-key Chrome extension. It has no YouTube Digest account, developer-operated backend, analytics, advertising, or telemetry.

## Data the extension handles

Depending on the feature you use, YouTube Digest handles:

- the canonical URL and video ID of the active YouTube video;
- transcript text and timestamps;
- video metadata such as title, channel, description, and duration;
- text you select in the transcript and nearby transcript context;
- transcript context around a timestamped note;
- content you ask to translate;
- notes you save;
- Supadata and Modelflare configuration, including API keys; and
- cached transcript, digest, and translation results.

## Where data goes

### Supadata

YouTube Digest sends the canonical YouTube video URL to `https://api.supadata.ai` with your Supadata API key. Supadata returns the transcript and timestamps. A Supadata key is required for transcript retrieval.

### Modelflare

This version sends AI requests directly to `https://modelflare.dev/v1/chat/completions` using your Modelflare key. Requests may include

- transcript plus relevant title, channel, description, or duration for an overview;
- selected text plus nearby transcript context for an explanation;
- small semantic transcript batches currently needed for progressive Chinese
  translation, or requested overview or explanation content;
- nearby transcript context and video metadata when polishing a saved note.

The endpoint and `gpt-6.3-astra` model are fixed. Modelflare is an API gateway and may route these requests to upstream providers. Check its current terms and retention settings. The extension ignores AI keys from previous providers or profiles without a provider label. Saving new settings replaces the previous AI credential locally. Existing notes, cached results and Supadata settings are retained.

Requests go directly from the extension to Supadata or Modelflare. They are authenticated with the keys you supply. YouTube Digest's developer does not proxy or receive these requests.

Those services process data under their own terms, privacy policies, retention practices, and account settings. Do not send confidential, personal, or regulated content unless their terms and your obligations permit it.

## Local storage and retention

Deep learning is opt-in. One session per video retains a transcript snapshot, playback position, units, drafts, answers, hints, feedback, optional course text, memory and correction records and review dates. Clearing the digest cache does not delete these sessions. Use the learning center to delete a session or reset extension data. Keep exported Markdown and JSON private and delete downloaded copies separately. Local teaching request counts and token totals are used for budget display. The default subtitle scope preference is kept in extension localStorage.

New tutor calls show a preview before sending to Modelflare. Content can include the goal, video and unit IDs, title, selected subtitles, current task and answer or previous questions for a retest. Whole transcripts, pasted materials and profile entries require explicit authorization. A temporary explanation is not saved as a learning record but is still sent if confirmed. The existing overview, translation, explanation and note tools are separate and retain their original behavior.

YouTube Digest uses Chrome's local extension storage, not a YouTube Digest cloud service.

- Supadata and Modelflare settings and API keys remain on the device in Chrome's extension storage.
- Saved notes remain until you delete them or remove/clear the extension's data. The extension keeps up to 100 notes.
- Recent transcript, digest, and per-segment translation cache entries are stored
  locally. The cache is limited to 20 videos, and entries older than 30 days are
  removed when the side panel opens.

Chrome extension storage is not a password vault. Anyone with sufficient access to your browser profile or device may be able to recover locally stored keys or content. Use scoped keys where providers support them, set spending limits, and rotate or revoke a key if the device or browser profile is compromised.

To remove data:

- delete individual saved notes in YouTube Digest;
- use the Options page to clear cached digests, delete all notes, or reset all extension data;
- remove the extension or clear its stored data from Chrome to delete all local settings, keys, notes, and cache entries; and
- revoke keys in the Supadata or Modelflare dashboard to stop their future use.

Clearing local data does not delete information already processed or retained by Supadata or Modelflare. Use each service's controls for service-side requests.

## Permissions

YouTube Digest uses Chrome permissions for these purposes:

- `sidePanel`: display the YouTube Digest interface beside YouTube.
- `storage`: store settings, keys, notes, and cached results locally.
- `tabs`: identify and interact with the active YouTube tab.
- `scripting`: coordinate the extension's YouTube page controls.
- YouTube host access: read the active video's URL and metadata and provide timestamp controls.
- Supadata host access: retrieve transcripts.
- Modelflare host access: provide AI overviews, explanations, translation, and note polishing through `gpt-6.3-astra`.

YouTube Digest does not use these permissions to monitor general browsing activity.

## No sale or advertising use

YouTube Digest does not sell personal information, build advertising profiles, or share data with data brokers. It does not include analytics SDKs.

## Changes

Privacy-relevant changes will be documented in this file and in the repository history. Review updates before installing a new version.

## Questions

This repository does not provide a public support or issue channel. Review this policy, the source code, and each provider's documentation before using the extension. For a vulnerability or accidental secret exposure, follow the private process in [SECURITY.md](SECURITY.md).
