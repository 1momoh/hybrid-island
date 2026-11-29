# Hybrid Island

I route each AI action through a visible privacy policy. Sensitive sites and sites you lock run only on Gemini Nano. Other sites may use Gemini in the cloud, and every reported result shows where it ran.

People who want help with an email, bank statement, medical portal, or internal document can end up pasting sensitive text into a chatbot. I built a small browser control that can work with the page directly and refuse to send a locked prompt to cloud inference. Chrome runs its built-in model on the device. [Chrome built-in AI](https://developer.chrome.com/docs/ai/built-in)

<!-- CI badge placeholder -->
[![Verify](https://github.com/1momoh/hybrid-island/actions/workflows/ci.yml/badge.svg)](https://github.com/1momoh/hybrid-island/actions/workflows/ci.yml)

## Judges: start here

Allow five minutes once Chrome and the extension are ready.

1. Open the hosted page and try the sample in the **Live playground**. Click **Summarize**, then read the engine badge, route, latency, and ledger line. If the hosted URL is still a placeholder, serve the built `site-dist` over localhost or HTTPS.
2. For the extension path, extract the release ZIP or build locally. In `chrome://extensions`, turn on Developer mode and choose **Load unpacked**. Select the extracted directory or `dist/extension`.
3. Open a normal article. Click the pill or press **Alt+I**, then run **Summarize page**. Read the **On-device** or **Cloud** badge and the reason beneath the answer. Use a configured build to see cloud inference.
4. Open `mail.google.com` or click **Lock site** on a regular article. Run the same action. If Nano is ready, look for **On-device** and **0 characters sent**. If Nano is unavailable, look for the refusal. Use a long locked article to see the section-by-section progress.
5. Open **Options → Privacy Ledger**. Compare the planned mode, actual engine, elapsed time, and characters sent. Export the rows as JSON.

## One-command verify

With Node 24 and pnpm:

```sh
pnpm install && pnpm verify
```

A successful run ends with `Verify: N/N checks passed`, with both counts equal. With dependencies already installed, I use `pnpm verify` offline.

## Live links

- [Hosted playground](https://hybrid-island-REPLACE.web.app) (project URL placeholder)
- [Demo video](VIDEO_URL_PLACEHOLDER) (video placeholder)
- [Source repository](https://github.com/1momoh/hybrid-island)
- The built extension archive is `site-dist/hybrid-island-extension.zip`.

## How Firebase AI Logic is used

| Feature | File | Verification |
|---|---|---|
| `getAI` with `new GoogleAIBackend()` and per-action `getGenerativeModel` | [hybrid.ts](src/ai/hybrid.ts) | [Adapter tests](tests/hybrid.test.ts) |
| `ONLY_ON_DEVICE`, `PREFER_ON_DEVICE`, `PREFER_IN_CLOUD` | [policy.ts](src/core/policy.ts), [hybrid.ts](src/ai/hybrid.ts) | [Policy matrix](tests/policy.test.ts) |
| Actual `inferenceSource` and latency in the badge | [hybrid.ts](src/ai/hybrid.ts), [island.ts](src/extension/island.ts) | [Reported-engine and ledger test](tests/hybrid.test.ts) |
| Three drafts via Firebase schema for cloud and JSON Schema constraint for Nano | [hybrid.ts](src/ai/hybrid.ts) | [Dual schema test](tests/hybrid.test.ts) |
| Multimodal text and JPEG/PNG inline data | [background.ts](src/extension/background.ts), [image.ts](src/extension/image.ts), [hybrid.ts](src/ai/hybrid.ts) | [Inline data test](tests/hybrid.test.ts) |
| Text streaming for summarize, explain, rewrite, and ask | [hybrid.ts](src/ai/hybrid.ts) | [Stream and final response test](tests/hybrid.test.ts) |
| App Check with an MV3 custom provider and registered debug token, or hosted reCAPTCHA v3 | [hybrid.ts](src/ai/hybrid.ts), [options.ts](src/extension/options.ts) | `pnpm verify` and configured cloud smoke test |
| Remote Config keys `cloud_model` and `sensitive_domains`, fetched asynchronously | [hybrid.ts](src/ai/hybrid.ts) | [Merged policy test](tests/policy.test.ts), configured project smoke test |

## Claims

| Claim | How to check | Code | Test |
|---|---|---|---|
| A locked prompt has no cloud inference path | Lock a site and compare Nano ready versus unavailable | [policy](src/core/policy.ts), [adapter guard](src/ai/hybrid.ts) | [Refusal and fail-closed tests](tests/hybrid.test.ts) |
| Locked long summaries use local map-reduce | Lock a long article and watch section progress | [chunker](src/core/tokens.ts), [adapter](src/ai/hybrid.ts) | [Map-reduce test](tests/hybrid.test.ts) |
| Large unlocked prompts prefer cloud | On a configured build, summarize a page over the estimated local budget | [policy](src/core/policy.ts) | [5,000-token boundary test](tests/policy.test.ts) |
| The badge and ledger follow the reported source | Run an action and compare the pill, answer, and ledger row | [adapter](src/ai/hybrid.ts), [ledger](src/core/ledger.ts) | [Source and counting tests](tests/hybrid.test.ts) |
| The page cannot supply trusted iframe messages | Send a forged connect message with a guessed nonce | [channel](src/core/channel.ts), [background](src/extension/background.ts) | [Hostile `postMessage` rejection test](tests/core.test.ts) |

## Criteria map

| Criterion | Evidence |
|---|---|
| Technical implementation | Three SDK modes, streamed final source, locked map-reduce, image parts, dual reply schemas, App Check, and Remote Config |
| Design | Compact keyboard-accessible pill, clear lock control, progress states, per-response badges, and a downloadable ledger |
| Impact | Local assistance for email, statements, portals, and internal pages whose content users want to keep on the device |
| Idea quality | A single privacy rule applies across actions, and the actual engine is visible and auditable afterward |

## How it works

```text
Web page → content script → closed-shadow pill
                              │ authenticated MessagePort
                              ▼
                         extension iframe
                              │ site policy + budget
                              ▼
                       Firebase AI Logic
                         │             │
                         ▼             ▼
                  Chrome Gemini Nano   Gemini cloud
                         └──────┬──────┘
                         actual engine
                         → badge + ledger
```

The content script captures a bounded excerpt of main page text and selection. The background worker registers an origin-bound nonce for that frame. The iframe checks the browser-provided parent, origin, and nonce before accepting a transferred port. The page sees a readiness signal. The token and page context travel through the targeted connection or private port. The worker serializes ledger writes across tabs.

## Trust model

| Item | Where it goes / who holds it |
|---|---|
| Locked text and normalized image inference inputs | The extension iframe and the Chrome on-device model. The local-only path uses the SDK’s Chrome adapter and stops if the adapter is missing. |
| Unlocked prompt | Nano first for short inputs. If the SDK selects cloud, the chosen action sends the scoped prompt and image bytes when applicable to Firebase AI Logic. Long unlocked prompts prefer cloud. |
| Image acquisition | The worker first attempts an unauthenticated fetch, then the content script can retry with the page’s same-origin credentials. This reads the source image and may re-request its existing URL. I request no extra image host permissions. CORS, auth, or unsupported formats can prevent retrieval. |
| Lock preferences and ledger | Chrome sync stores lock and unlock patterns and preferences. Extension local storage holds ledger metadata for the last 50 reported results. The ledger stores no prompts, selections, or answers. |
| Firebase web config | Public by design, in the source config and bundles. |
| Gemini API key | Held server-side by Firebase AI Logic. |
| App Check debug token | Entered locally in Options, stored in extension local storage, and exchanged with Firebase App Check. It is never committed or included in a release. The SDK logs the supplied debug token in App Check debug mode, so I keep debug console captures private. |
| Hosted App Check | Uses the public reCAPTCHA site key. Firebase App Check loads its provider script in the hosted page. The extension uses the custom provider and ships with the default MV3 extension CSP. |

## Try to break it

- Disable Nano and run a locked request. Expect “Locked to this device and Gemini Nano isn't available here — nothing was sent.” Test: `refuses locked sites when Nano is unavailable without cloud fallback`.
- From a page, post a fake connect event with a guessed nonce or a forged hostname. The channel stays closed and the policy identity is checked separately. Test: `rejects hostile page postMessage without the registered nonce`.

## Real vs simulated and honest limits

I use real Firebase AI Logic for the extension and playground. The landing hero is an illustration. Automated tests use deterministic model responses, including an integration test against the real browser Firebase SDK with a stubbed Chrome Prompt API.

- Desktop Chrome 139+ and compatible hardware are required for on-device inference. The Prompt API can require an initial download, a browser setting, and a local click. When a context-menu action needs a download, the panel asks for that click.
- I estimate roughly four characters per token, use a 5,000-token input budget to leave headroom against Nano's approximate 6,000-token limit, and split long summaries into roughly 3,500-token sections. Actual tokenization varies by language and content. Other oversized locked actions ask for a shorter selection. I cap capture at 240,000 page characters.
- I use the hybrid preview SDK for single-turn actions and never call chat, tools, or device-side token counting. Some Chromium versions, embedded page policies, restricted URLs, or managed settings can prevent injection or disable the Prompt API in the frame. The pill runs on HTTP(S) sites where Chrome allows extensions.
- An unconfigured build can run Nano. Firebase AI 3.1.0 (bundled in Firebase 13.4.0) checks that the app config's `apiKey` and `projectId` are nonempty when constructing a model. Placeholders pass those construction checks, and the browser implementation's `ONLY_ON_DEVICE` branch never calls cloud inference. I verify that the Chrome adapter exists before inference, and use device-only routing when cloud setup is incomplete.
- The ledger counts prompt characters, including instructions, plus base64 characters for image input. For map-reduce it counts the cleaned source once. It records reported answers over the last 50 runs. Failed attempts and failed cloud-first attempts that ultimately report an on-device answer are outside the outbound count. The hard-locked route avoids those cloud attempts entirely.
- Domain patterns are conservative heuristics. I can lock any sensitive site missed by the defaults. If Remote Config is unavailable at startup, the bundled rules and user lock settings apply while I load cached or fresh configuration.
- For the extension I use an App Check debug token. For deployed cloud use I enforce App Check on Firebase AI Logic in the Firebase console. When no cloud setup is present, the UI reports the missing setup and keeps local actions available.

## Chrome setup for Gemini Nano

1. Use Chrome 139+ on a supported desktop OS. Have about 22 GB of free space and check the applicable GPU or CPU requirements (4 GB+ VRAM or 16 GB+ system RAM, depending on the path).
2. Paste `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` into the address bar, select **Enabled** if the flag is present, and relaunch.
3. Open the extension welcome page and click **Download Gemini Nano now** if offered. Check `chrome://on-device-internals` and use **Recheck** once Chrome is done. [Chrome Prompt API setup](https://developer.chrome.com/docs/ai/prompt-api)

## Build from source

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
```

The build produces `dist/extension/`, `site-dist/`, and the install ZIP. Chrome loads the extracted directory through **Load unpacked**. Serve `site-dist` over a local web server to use ES modules and the live playground.

## Deploy your own

1. Create a Firebase web app, enable AI Logic with the Gemini Developer API backend, and copy the public web config into [firebase.config.ts](src/config/firebase.config.ts).
2. Register the hosted web app with reCAPTCHA v3 in App Check and fill in `recaptchaSiteKey`. Register the debug token separately for extension testing. Paste it into the installed extension's **Options** and reload website tabs. Enable Firebase AI Logic enforcement in App Check.
3. Set optional Remote Config string keys `cloud_model` (default `gemini-2.5-flash-lite`) and `sensitive_domains` (JSON array, default `[]`). Sensitive patterns append to the bundled defaults.
4. Replace the project placeholder in `.firebaserc`. Build with `pnpm build` and run `firebase deploy --only hosting` with the authenticated Firebase CLI. Fill in the hosted and demo links for submission.

## Disclosures

I built Hybrid Island solo during the November 2026 hackathon window. I use Firebase (AI Logic, App Check, and Remote Config), esbuild, TypeScript, Vitest, happy-dom, and Chrome API typings.

## License

Apache-2.0. See [LICENSE](LICENSE).
