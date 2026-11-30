# Judges: start here

I keep the full judging path and evidence in [README.md](README.md#judges-start-here), in judging order. The replay and offline checks need no account; live inference has the setup requirements below.

1. Open https://hybrid-island-2026.web.app → labelled replay: locked bank summary, `0 characters sent`; long article in the cloud; one selected sentence for Search; Privacy Ledger totals.
2. Clone the [repository](https://github.com/1momoh/hybrid-island), run `pnpm install && pnpm verify` → `Verify: 12/12 checks passed`.
3. Download and extract the [extension ZIP](https://hybrid-island-2026.web.app/hybrid-island-extension.zip). In `chrome://extensions`, enable Developer mode and Load unpacked → welcome page shows Nano status. For local answers, enable the Prompt API at `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, restart Chrome, then choose **Download Gemini Nano** on the welcome page. Check model status at `chrome://on-device-internals`.
4. On an HTML article, Alt+I → Summarize → actual engine, latency and characters sent. Local badge: `Gemini Nano, on this laptop`. Cloud badges: `Gemini in the cloud` or `Gemini in the cloud, page too long`. For cloud answers inside the extension, configure the extension for your own Firebase project, register an App Check debug token there, and enter it in Options. You can also rely on the hosted site and `pnpm verify` for judging.
5. On mail.google.com or after Lock site, summarize without Nano → `Locked to this device and Gemini Nano isn't available here — nothing was sent.` You can verify this refusal immediately, before enabling Nano and without an App Check token.
6. Options → Privacy Ledger → last 50 successful results' metadata and JSON export.

I allow under five minutes after dependencies/model setup; downloads can take longer. The public Firebase config and reCAPTCHA Enterprise (Fraud Defense) site key for `hybrid-island-2026` are committed, so the hosted playground can make cloud calls through App Check.

## Evidence in judging order

| Review | Entry point |
|---|---|
| One-command verify and live links | [README](README.md#one-command-verify) |
| Firebase AI Logic features, files and literal test names | [Feature table](README.md#how-firebase-ai-logic-is-used) |
| Claims and reproducible checks | [Claims table](README.md#claims-and-checks) |
| Criteria and tracks | [Criteria map](README.md#criteria-map) |
| Architecture and key ownership | [Trust model](README.md#how-it-works) |
| Hostile nonce, locked refusal, locked fact check, grounding 429 | [Try to break it](README.md#try-to-break-it) |
| Scripted replay, fixture tests, Nano requirements, pinned SDK, accounting limits | [Real vs simulated](README.md#real-vs-simulated), [Honest limits](README.md#honest-limits) |
| Configuration, build and deployment | [Configuration](README.md#configuration-one-file) |
| Solo November 2026 build, libraries, Apache-2.0 | [Disclosures](README.md#disclosures) |

Demo video: [https://youtu.be/ZenwkfUlIss](https://youtu.be/ZenwkfUlIss)
