# Hybrid Island

Hybrid Island routes every AI action through a visible privacy policy: sensitive or locked sites run only on Gemini Nano on the laptop (Firebase AI Logic ONLY_ON_DEVICE) and are refused rather than sent to the cloud, other sites prefer Nano and fall back to Gemini in the cloud only for long pages or Google Search fact checks, and every answer shows the engine that actually ran (inferenceSource) and how many characters left the device.

People paste emails, bank statements and medical portal text into chatbots to get help reading or writing. That moves text out of the page before they can see where it will run. I put the policy, engine and character count beside the action.

[![Verify](https://github.com/1momoh/hybrid-island/actions/workflows/ci.yml/badge.svg)](https://github.com/1momoh/hybrid-island/actions/workflows/ci.yml) [![Demo video](https://img.shields.io/badge/demo-YouTube-red)](https://youtu.be/ZenwkfUlIss)

Demo video: https://youtu.be/ZenwkfUlIss

[![Hybrid Island demo video](docs/screenshots/00-thumbnail.webp)](https://youtu.be/ZenwkfUlIss)

## Screenshots

| | |
|---|---|
| ![Landing page hero with the replay running](docs/screenshots/01-landing-hero.webp)<br>The landing page: the island runs a live replay inside a browser mock. | ![Island on a locked bank statement with the Privacy Ledger](docs/screenshots/02-bank-island-ledger.webp)<br>A locked bank page answered by Gemini Nano on the laptop, 0 characters sent, logged in the ledger. |
| ![Playground answer from Gemini in the cloud](docs/screenshots/03-playground-cloud.webp)<br>The playground on the live site: a real Firebase AI Logic answer with engine, latency and characters sent. | ![Fact check sending one sentence to the cloud](docs/screenshots/04-fact-check.webp)<br>Check facts sends only the selected sentence to Gemini with Google Search. |
| ![Extension panel refusing on a locked site](docs/screenshots/05-extension-panel-locked.webp)<br>The extension panel on a locked site with Nano unavailable: it refuses and sends nothing. | ![Extension options with site policy, App Check and Privacy Ledger](docs/screenshots/06-extension-options.webp)<br>Options: site policy lists, the App Check debug token field and the Privacy Ledger. |
| ![Mobile layout of the landing page](docs/screenshots/07-mobile.webp)<br>The landing page on a phone-sized screen. | |

## Judges: start here

I start with the replay and verification; these need no account. The walkthrough takes under five minutes once dependencies and Nano are available; installation and model download can take longer.

0. Watch the demo video, https://youtu.be/ZenwkfUlIss → see the island on a locked bank page, a long article routed to the cloud, and the Privacy Ledger.
1. Open https://hybrid-island-2026.web.app → see the labelled replay: a locked bank page answered on the laptop with `0 characters sent`, a long article routed to the cloud, and a fact check sending only one sentence. The Privacy Ledger receipt totals show characters kept and sent.
2. Clone [the repository](https://github.com/1momoh/hybrid-island), then run `pnpm install && pnpm verify` → the last line is `Verify: 12/12 checks passed`.
3. Download https://hybrid-island-2026.web.app/hybrid-island-extension.zip and extract it. Open `chrome://extensions` → Developer mode → Load unpacked → choose the extracted folder. The welcome page shows Gemini Nano status. For local answers, enable the Prompt API at `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, restart Chrome, then choose **Download Gemini Nano** on the welcome page. Check model status at `chrome://on-device-internals`.
4. On an HTML article press **Alt+I** → **Summarize** → the badge shows `Gemini Nano, on this laptop`, `Gemini in the cloud`, or `Gemini in the cloud, page too long`, with latency in ms (seconds for longer runs) and characters sent. For cloud answers inside the extension, configure the extension for your own Firebase project, register an App Check debug token there, and enter it in Options. You can also rely on the hosted site and `pnpm verify` for judging.
5. Open `mail.google.com` or press **Lock site** on a page, then summarize with Nano unavailable → `Locked to this device and Gemini Nano isn't available here — nothing was sent.` You can verify this refusal immediately, before enabling Nano and without an App Check token.
6. Open **Options → Privacy Ledger** → see the last 50 successful answers' engine, latency and character counts, and export metadata as JSON. Refusals do not create successful entries.

The opening mechanism sentence describes the intended split. The SDK's `PREFER_ON_DEVICE` can also fall back for short unlocked inputs when Nano cannot run; explicit user unlocks override default sensitive-domain matches. The badge reports the final engine. Character counts follow the conventions in Honest limits, rather than measuring network traffic.

## One-command verify

```sh
pnpm verify
```

With dependencies installed, I run this offline. It checks TypeScript, Vitest, the build, MV3/CSP, bundled hybrid modes, App Check setup, the license, committed credential patterns, the judge entry point, hosting/ZIP outputs, release links and the Firebase version pin. Expected last line:

```text
Verify: 12/12 checks passed
```

## Live links

- [Hosted site](https://hybrid-island-2026.web.app)
- [Extension ZIP](https://hybrid-island-2026.web.app/hybrid-island-extension.zip)
- [Repository](https://github.com/1momoh/hybrid-island)
- [Demo video](https://youtu.be/ZenwkfUlIss)

## How Firebase AI Logic is used

Test names below are literal names in the linked files; parameterized names retain their format placeholders.

| Feature | File | Test |
|---|---|---|
| `getAI` + `GoogleAIBackend`; per-action `getGenerativeModel` with router `InferenceMode` | [adapter](src/ai/hybrid.ts), [router](src/core/policy.ts) | [hybrid.test.ts](tests/hybrid.test.ts): `passes the router mode and records actual streamed inferenceSource with zero characters sent` |
| Final `inferenceSource` drives badge and ledger | [adapter](src/ai/hybrid.ts), [panel](src/extension/island.ts), [labels](src/extension/ui.ts) | [hybrid.test.ts](tests/hybrid.test.ts): `records cloud fallback based on the final response` |
| Streaming | [adapter](src/ai/hybrid.ts) | [browser-sdk.test.ts](tests/browser-sdk.test.ts): `streams a placeholder-config device-only request without a network call` |
| Structured replies on both engines | [adapter](src/ai/hybrid.ts) | [hybrid.test.ts](tests/hybrid.test.ts): `configures exactly three reply drafts on both engines`; [browser-sdk.test.ts](tests/browser-sdk.test.ts): `delivers JSON Schema unchanged to the native Nano prompt path` |
| JPEG/PNG inline images | [channel](src/core/channel.ts), [adapter](src/ai/hybrid.ts) | [core.test.ts](tests/core.test.ts): `accepts bounded JPEG/PNG data and rejects other image formats`; [hybrid.test.ts](tests/hybrid.test.ts): `sends an image as typed inline data and tracks its base64 length as input` |
| `googleSearch` tool | [adapter](src/ai/hybrid.ts) | [hybrid.test.ts](tests/hybrid.test.ts): `uses ONLY_IN_CLOUD and Google Search with only the selected sentence and counts its length` |
| App Check | [adapter](src/ai/hybrid.ts) | [hybrid.test.ts](tests/hybrid.test.ts): `does not pre-fetch App Check before cloud-first SDK fallback`; [verify](scripts/verify.mjs): `App Check initialized without remote extension scripts` |
| Remote Config | [adapter](src/ai/hybrid.ts) | [hybrid.test.ts](tests/hybrid.test.ts): `waits for remote policy and applies its lock before constructing a model` |

### Why only Firebase AI Logic hybrid makes this possible

I use one SDK call site to give the same prompt to either engine. `ONLY_ON_DEVICE` enforces the lock, and `inferenceSource` lets the UI prove what ran. Firebase AI Logic supplies that combination without a separate cloud inference client.

## Claims and checks

| Claim | How to check | Code | Test |
|---|---|---|---|
| Sensitive or locked sites stay on the laptop or refuse; no cloud inference path | Disable Nano on a locked bank/mail page; inspect the refusal | [policy](src/core/policy.ts), [adapter](src/ai/hybrid.ts) | [policy.test.ts](tests/policy.test.ts): `hard-locks sensitive hostname %s`, `refuses locked sites when Nano is unavailable without cloud fallback`; [hybrid.test.ts](tests/hybrid.test.ts): `locks a sensitive subframe even on an unlocked parent` |
| Policy is visible; every successful answer reports actual engine, latency and counted characters | Compare badge with Options ledger; inspect scripted receipt totals separately | [panel](src/extension/island.ts), [ledger](src/core/ledger.ts), [replay](site/replay.ts) | [hybrid.test.ts](tests/hybrid.test.ts): `passes the router mode and records actual streamed inferenceSource with zero characters sent`, `records cloud fallback based on the final response`; [core.test.ts](tests/core.test.ts): `starts with zero totals`, `keeps the newest 50 without mutating the input history` |
| Long unlocked pages prefer cloud; short inputs prefer Nano, with SDK fallback | Summarize above/below 5,000 estimated tokens | [router](src/core/policy.ts) | [hybrid.test.ts](tests/hybrid.test.ts): `passes cloud preference for an oversized unlocked page`, `records cloud fallback based on the final response` |
| Fact checks send one selected sentence, with Google Search | Select a sentence; inspect sources and count | [prompts](src/core/prompts.ts), [adapter](src/ai/hybrid.ts) | [hybrid.test.ts](tests/hybrid.test.ts): `uses ONLY_IN_CLOUD and Google Search with only the selected sentence and counts its length`; [ui.test.ts](tests/ui.test.ts): `scopes fresh facts to selection even when a full page and title are available` |
| Engine creation is network-silent; locked runs skip App Check and Remote Config | Run configured SDK fixture | [adapter](src/ai/hybrid.ts) | [browser-sdk.test.ts](tests/browser-sdk.test.ts): `configured builds stay network-silent before actions and on locked device-only runs` |
| Cloud preference reaches fallback without App Check pre-fetch | Run adapter regression | [adapter](src/ai/hybrid.ts) | [hybrid.test.ts](tests/hybrid.test.ts): `does not pre-fetch App Check before cloud-first SDK fallback` |
| Text Nano does not require image support | Run text-only capability fixture | [Nano](src/core/nano.ts) | [core.test.ts](tests/core.test.ts): `checks text availability without requiring image capability` |
| Long locked summaries split locally; Stop prevents more sections/results | Summarize a long locked page, then Stop | [adapter](src/ai/hybrid.ts) | [hybrid.test.ts](tests/hybrid.test.ts): `maps each locked section and streams the reduction through the same device-only model`, `stops between map chunks and records no partial result` |
| Only nonempty validated answers enter the ledger; actual source controls counts | Run malformed-output/source fixtures | [adapter](src/ai/hybrid.ts), [ledger](src/core/ledger.ts) | [hybrid.test.ts](tests/hybrid.test.ts): `validates structured output before writing any ledger entry`, `rejects incomplete and malformed structured replies`; [core.test.ts](tests/core.test.ts): `counts actual cloud responses regardless of planned preference` |
| Native sessions are released; private SDK guard is pinned | Run SDK tests and verify | [adapter](src/ai/hybrid.ts), [package](package.json) | [hybrid.test.ts](tests/hybrid.test.ts): `releases the pinned SDK native session after each run`; [verify](scripts/verify.mjs): `Pinned Firebase privacy guard` |
| Search attribution cannot run scripts or load external resources | Inspect sandbox; run renderer fixture | [renderer](src/extension/render.ts) | [ui.test.ts](tests/ui.test.ts): `shows source links and preserves search attribution in a sandbox that cannot run scripts` |
| One shell morphs; private resize, Esc and collapsed activity work | Collapse during inference and reopen | [content](src/extension/content.ts) | [ui.test.ts](tests/ui.test.ts): `uses one shell, authenticated resize, collapsed activity, completion settling, Esc, and duplicate-injection guard` |
| Explicit actions inject into existing tabs; nonce registration is single-use | Use Alt+I on a pre-install article tab | [worker](src/extension/background.ts) | [background.test.ts](tests/background.test.ts): `consumes a nonce exactly once even with concurrent reads`; `injects into already-open tabs when the %s entry point has no receiver` |
| Hidden text/controls are excluded; formatting does not interpret HTML | Run capture/render fixtures | [capture](src/extension/capture.ts), [renderer](src/extension/render.ts) | [ui.test.ts](tests/ui.test.ts): `ignores hidden text and controls, reads form containers, and falls back from hidden or empty main`, `renders bold and bullets without interpreting source HTML` |
| Image activation recovers; navigation resets; Copy works | Try image, navigate, copy an explanation | [panel](src/extension/island.ts) | [island.test.ts](tests/island.test.ts): `uses transient activation and resets a pending image pill instead of getting stuck`, `copies explanation results, sends only selection, and clears results on navigation` |
| Placeholder release links never ship | Build without video URL | [build](scripts/build.mjs) | [build.test.mjs](tests/build.test.mjs): `removes missing, placeholder, non-HTTP and invalid links` |

## Criteria map

| Criterion | Evidence |
|---|---|
| Technical implementation of hybrid inference | Router modes, final inferenceSource, local map-reduce, structured replies, images, streaming, grounding and real SDK fixtures above |
| Design and UX | One anchored pill/panel, route reason, latency, character count, refusal and Privacy Ledger; hosted replay |
| Impact | I keep email, banking and medical text local by default policy and expose cloud input counts |
| Idea quality | I make engine routing a visible per-action policy with a refusal boundary |

| Track | Evidence |
|---|---|
| Grand prize | Hybrid routing, enforced device-only policy, inference evidence and reproducible verification |
| Best Web app (Chrome extension + hosted web) | MV3 extension plus hosted replay/playground sharing the inference adapter |

## How it works

```text
content script pill → extension iframe page → router → Firebase AI Logic
                                                      ├→ Gemini Nano
                                                      └→ Gemini cloud
```

| Trust boundary | What stays / what leaves / key holder |
|---|---|
| Locked action | Source and answer stay on the laptop; Nano or refusal. Known locked runs skip Firebase configuration and App Check network calls. |
| Unlocked action | Nano preferred; long pages prefer cloud; unavailable Nano may cause SDK fallback. Cloud receives the prompt and any image inline data. |
| Fact check | Cloud receives one selected sentence plus task instructions, never the rest of the page, title or question. Locked sites refuse. |
| Page → iframe | Parent window, origin and registered nonce are checked before private MessagePort context transfer. |
| Ledger | Last 50 successful answers' metadata in local storage; no source/answer text. |
| Firebase web config | Public by design, committed in the config file. Firebase holds the Gemini key. |
| Extension App Check | I enter a registered debug token in Options; it stays in local storage and is never committed. |
| Hosted App Check | Public reCAPTCHA site key in config; reCAPTCHA secret only in the Firebase console. |

## Try to break it

| Attempt | Expected result and literal test name |
|---|---|
| Hostile page postMessage | Rejected: [core.test.ts](tests/core.test.ts), `rejects hostile page postMessage without the registered nonce` |
| Locked site with Nano off | Refusal, no cloud fallback: [policy.test.ts](tests/policy.test.ts), `refuses locked sites when Nano is unavailable without cloud fallback` |
| Locked site + Check facts | `Locked site: fresh-facts lookup needs the cloud, so I didn't send anything.`: [hybrid.test.ts](tests/hybrid.test.ts), `refuses fresh-facts lookup on a locked site without initializing Firebase` |
| Grounding quota 429 | One retry without Search, visible caveat: [hybrid.test.ts](tests/hybrid.test.ts), `retries quota failures once without tools and records an honest caveat (%j)` |

## Real vs simulated

The landing replay is scripted and labelled, with illustrative receipt counts. The playground and extension use the same router and Firebase AI Logic adapter. Automated model and Chrome responses are fixtures; browser SDK tests bundle the installed Firebase SDK with a stubbed Prompt API. Offline verification does not establish live cloud or hardware availability.

## Honest limits

- Nano needs supported desktop Chrome (139+), hardware, the Prompt API flag at `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` and a model download. Check model status at `chrome://on-device-internals`. Text actions need text capability; images also need image input support. Initial download can require a direct panel click.
- The on-device context is roughly 6k tokens, with model-dependent limits. I budget 5,000 estimated input tokens at four characters/token, and ~3,500-token summary chunks. Oversized locked actions other than summarize ask for a shorter selection.
- Firebase's hybrid SDK is preview; `firebase` is pinned to **13.4.0**. The fail-closed guard and session cleanup inspect its private Chrome adapter; upgrades need the real SDK tests.
- Extension App Check uses a locally stored registered debug token. The hosted playground uses App Check with the committed public reCAPTCHA Enterprise (Fraud Defense) site key.
- Search grounding needs Blaze quota. A quota error gets one ungrounded cloud retry with a visible caveat; missing usable sources otherwise reject a grounded result.
- Capture caps: 240,000 readable page characters, 80,000 selection characters, and one fact-check sentence up to 2,000 characters. Images omit page text. Re-fetching an image may require same-origin credentials on the page retry; the worker uses none and requests no broad image host permissions.
- Counts are successful-result input accounting, not a network byte meter. Ordinary cloud counts include instructions and image base64; local map-reduce counts cleaned source once; fact checks count selected source only. Failed cloud attempts before local fallback are not counted. Stop cannot undo cloud processing or billing already started.
- PDFs, browser pages and non-HTML documents do not support injection. COEP can block the frame; Permissions-Policy can block embedded Nano. I show the limitation and offer top-level Nano setup; locks still refuse cloud.
- Domain matches are heuristics; Options supports locks and explicit unlocks. Sensitive subframe identity participates. SPA navigation clears stale state; same-URL content is recaptured on action.

## Configuration (one file)

I keep public Firebase values and `recaptchaSiteKey` in [src/config/firebase.config.ts](src/config/firebase.config.ts). The committed public config targets `hybrid-island-2026`; it is not a placeholder. No Gemini key or App Check debug token belongs there.

Optional Remote Config strings: `cloud_model` (default `gemini-3.5-flash-lite`) and `sensitive_domains` (JSON array appended to defaults). Validated policy is cached locally and loaded before display. Unlocked actions await refresh; absent valid policy, cloud is disabled. Refresh timeout is 3 seconds; minimum interval is 60 seconds. Known locked sites skip refresh.

## Build from source

I use Node 24 and pnpm:

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
pnpm verify
```

Outputs: `dist/extension`, `site-dist`, and `site-dist/hybrid-island-extension.zip`. I load `dist/extension` unpacked in Chrome. ZIP paths and verification command shims support Windows.

## Deploy your own

1. Enable Firebase AI Logic with the Gemini Developer API backend in a Firebase project; replace the public config in the one file above.
2. Register an App Check debug token for the extension and enter it in Options. Set the hosted reCAPTCHA Enterprise (Fraud Defense) site key in config and enforce App Check for AI Logic in the console. Enable Blaze/Search quota for grounding.
3. Change the deployment project in `.firebaserc`. Build with `HI_HOSTED_URL=https://YOUR_PROJECT.web.app pnpm build`, then use an available Firebase CLI: `firebase deploy --only hosting`.
4. Optionally set `HI_VIDEO_URL` during build. Missing, invalid or placeholder footer links are removed.

## Disclosures

I built Hybrid Island solo during the November 2026 window. I use Firebase AI Logic, App Check and Remote Config; TypeScript, esbuild, Vitest, happy-dom and Chrome typings; Newsreader and JetBrains Mono fonts.

## License

Apache-2.0. See [LICENSE](LICENSE).
