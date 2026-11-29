# Hybrid Island

I built a Dynamic Island for Chrome that explains its engine choice. The black pill morphs into the controls at the same anchor; collapsed requests show live activity, and completed answers briefly show latency and characters sent. I keep sensitive sites on Gemini Nano or refuse the action. **Check facts** makes the cloud useful for something Nano cannot supply: fresh evidence from Google Search.

[![Verify](https://github.com/1momoh/hybrid-island/actions/workflows/ci.yml/badge.svg)](https://github.com/1momoh/hybrid-island/actions/workflows/ci.yml)

## Judges: start here

1. With dependencies available, run `pnpm verify` offline. Load `dist/extension` unpacked in `chrome://extensions`, or extract `site-dist/hybrid-island-extension.zip`.
2. Open an HTML article, including a tab already open at install. Click the extension action, press **Alt+I**, or use a selection/image context menu. Those entry points inject the content script when it is missing.
3. Summarize a short page. Collapse with **Esc** while it runs; watch the pulsing activity and completion capsule. Reopen for the reported engine and route reason. Drag the collapsed pill horizontally if it overlaps a search bar; **Hide on this site** removes it until explicitly reopened.
4. Try the playground's **Long article** preset, then lock it and repeat. Configured unlocked long inputs prefer cloud; locked summaries split and combine on Nano. **Stop** interrupts a running action.
5. Select one sentence on an unlocked page and use **Check facts**. Inspect the verdict, source links and Google Search attribution. Lock the site and repeat: “Locked site: fresh-facts lookup needs the cloud, so I didn't send anything.”
6. Review **Options → Privacy Ledger** and export its metadata. Refused, empty, malformed and cancelled results never become successful ledger rows.

## Why some work stays on the device and some goes to the cloud

| Action | Default engine | Why |
|---|---|---|
| Short summarize, explain, rewrite, replies, ask, image | `PREFER_ON_DEVICE` | private, instant and works offline after download; image capability only for image requests |
| Long input (>5,000 estimated tokens) | `PREFER_IN_CLOUD` on unlocked sites | long page; locked summaries use local map-reduce |
| Check facts, selected sentence only | `ONLY_IN_CLOUD` | fresh facts need Google Search; refused on locked sites |
| Any allowed action on a locked site | `ONLY_ON_DEVICE` | no cloud inference path; refuse if Nano cannot run it |

“Instant” describes the local route's intent, not a latency guarantee. Hardware, input size and initial downloads affect speed. These rules are covered by [policy tests](tests/policy.test.ts), [adapter tests](tests/hybrid.test.ts), and the [real browser SDK test](tests/browser-sdk.test.ts).

## Build and verify

I use Node 24 and pnpm with the installed dependencies:

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm verify
```

Verification ends with `Verify: N/N checks passed` (equal counts and exit zero). Build outputs are `dist/extension`, `site-dist`, and `site-dist/hybrid-island-extension.zip`. I normalize ZIP separators and use Windows command shims in verify. A fresh dependency setup can use `pnpm install --frozen-lockfile`; no installation is needed for the offline checks above.

## Configuration: one source file

I swap public Firebase web values and the hosted reCAPTCHA v3 site key in **[src/config/firebase.config.ts](src/config/firebase.config.ts)**, then rebuild. I deliberately leave the submitted values as placeholders. No Gemini server key or App Check debug token belongs in that file.

1. In my Firebase project I enable AI Logic with the Gemini Developer API backend and fill the public web config in that file.
2. For the extension I register an App Check debug token and enter it in **Options**, stored locally. App Check uses that registered debug token with a fail-closed `CustomProvider` stub to avoid remote scripts under MV3. Hosted App Check uses reCAPTCHA v3. I enforce App Check for AI Logic in the Firebase console.
3. Optional Remote Config string keys are `cloud_model` (default `gemini-3.5-flash-lite`) and `sensitive_domains` (JSON array). Patterns append to bundled defaults. I cache validated policy in extension local storage (web: localStorage). I load the cache before first policy display. An unlocked user action awaits refresh before inference; if no valid policy is available, cloud is disabled. Fetch timeout is 3 seconds and minimum interval is 60 seconds. Known locked sites never refresh Firebase configuration.
4. I replace the hosting deployment project in `.firebaserc` separately before deploying with `firebase deploy --only hosting`.
5. Release links are optional build inputs: `HI_VIDEO_URL=https://… pnpm build`. The build substitutes concrete HTTP(S) links and removes missing, invalid or placeholder anchors from the footer. Source placeholders stay available for later configuration.

[Hosted playground](https://hybrid-island-2026.web.app). Demo video: added at submission. [Source repository](https://github.com/1momoh/hybrid-island).

## Implementation and evidence

| Claim | Code | Test |
|---|---|---|
| Locked requests have no cloud inference path; iframe source hostname also participates | [policy](src/core/policy.ts), [adapter](src/ai/hybrid.ts) | [policy matrix and subframe test](tests/policy.test.ts), [locked and delayed-config regressions](tests/hybrid.test.ts) |
| Creating/opening an engine does not initialize Firebase or fetch config; locked runs skip App Check/Remote Config | [lazy initialization](src/ai/hybrid.ts) | [lazy initialization test](tests/hybrid.test.ts), [configured browser SDK test](tests/browser-sdk.test.ts) |
| Cloud-first calls reach SDK fallback without App Check pre-fetch | [adapter](src/ai/hybrid.ts) | [offline App Check regression](tests/hybrid.test.ts) |
| Text availability does not require image support | [Nano options](src/core/nano.ts) | [text capability test](tests/core.test.ts), [text-only browser SDK](tests/browser-sdk.test.ts) |
| Long locked summaries use bounded local sections; Stop prevents further chunks/results | [adapter](src/ai/hybrid.ts) | [map-reduce and cancellation tests](tests/hybrid.test.ts) |
| Only validated, nonempty answers enter the ledger; actual source controls counts | [adapter](src/ai/hybrid.ts), [ledger](src/core/ledger.ts) | [empty/structured/source tests](tests/hybrid.test.ts), [ledger tests](tests/core.test.ts) |
| Native sessions are released; private adapter guard is version-pinned | [adapter](src/ai/hybrid.ts), [package](package.json) | [session release](tests/hybrid.test.ts), [real SDK](tests/browser-sdk.test.ts), verify pin check |
| Check facts uses `ONLY_IN_CLOUD`, `tools: [{ googleSearch: {} }]`, and only selection text | [prompt scope](src/core/prompts.ts), [adapter](src/ai/hybrid.ts) | [grounding and selection-length ledger test](tests/hybrid.test.ts), [selection scope](tests/ui.test.ts) |
| Grounding sources are links; supplied search HTML/CSS is sandboxed without scripts or external resources | [renderer](src/extension/render.ts) | [attribution sandbox test](tests/ui.test.ts) |
| Pill and panel share one morphing shell, height uses private port, Esc collapses to live activity | [content](src/extension/content.ts) | [shell messaging test](tests/ui.test.ts) |
| Existing tabs get content injection on explicit action; registration nonce is single-use | [worker](src/extension/background.ts) | [worker tests](tests/background.test.ts) |
| Hidden text/controls are excluded; form containers remain readable; answers safely render basic formatting | [capture](src/extension/capture.ts), [renderer](src/extension/render.ts) | [DOM tests](tests/ui.test.ts) |
| Transient activation guard resets image activity; navigation clears stale state; Copy applies to text results | [island](src/extension/island.ts) | [island interaction tests](tests/island.test.ts) |
| Placeholder release anchors never ship | [build](scripts/build.mjs) | [release-link tests](tests/build.test.mjs), verify release-links check |

I use Firebase AI Logic for all inference, including streamed text, typed JPEG/PNG parts, and three reply drafts constrained by Firebase schema in cloud and JSON Schema on Nano. The installed `@firebase/ai` 3.1.0 declarations define `GoogleSearchTool.googleSearch` as the empty `GoogleSearch` interface and expose `GroundingMetadata.searchEntryPoint.renderedContent`. The landing page shows a scripted replay with illustrative receipt counts. The playground runs the same routing policy as the extension. Automated model responses and Chrome APIs are deterministic fixtures; the browser integration uses the real bundled Firebase SDK.

## Privacy and honest limits

I need a project with Search grounding quota (Blaze); without it Check facts falls back to an ungrounded cloud answer and says so.

- The content script captures at most 240,000 readable page characters and 80,000 selection characters. Selection actions send only that scope; image actions omit page text. Check facts accepts one sentence up to 2,000 characters and adds task instructions to the selection but never page text, title or question.
- The channel checks parent window, origin and a registered nonce before transferring context over a private MessagePort. Cached Remote Config is local policy metadata. No Firebase network calls occur before an action. On a known locked site, even running a local action avoids Remote Config and App Check network calls.
- The ledger stores metadata for the last 50 successful validated answers, never source or answer text. Ordinary cloud counts include prompt instructions plus image base64; map-reduce counts cleaned source once. Check facts counts selected source characters only. These are input accounting conventions, **not a network byte meter**. Failed cloud attempts before an on-device fallback are not counted as sent. Stop cancels the HTTP request where supported and destroys retained Nano sessions; it cannot undo cloud processing already started or its billing.
- Images can require re-fetching the existing image URL. The worker uses no credentials; a page retry may use same-origin credentials. CORS/security failures explain how to open the image directly. I add no broad image host permissions.
- Chrome restricts PDF viewers, browser pages and non-HTML documents. The action badge explains unsupported injection. COEP may block the embedded extension frame; after timeout the pill explains the policy block and its next click opens Nano setup at the top-level extension origin. A restrictive host Permissions-Policy may disable Nano inside the iframe even when setup works. I surface that limitation; locked actions still refuse cloud. A normal HTML page is the supported demo path.
- Nano requires supported desktop Chrome and hardware. The text Prompt API suffices for text actions; image descriptions additionally need image input support. Onboarding checks/downloads text Nano and releases its warm-up session. Initial downloads can require a direct panel click with transient user activation.
- Token estimates use four characters per token, a 5,000-token input budget, and roughly 3,500-token summary chunks. Actual model limits vary. Oversized locked actions other than summarize ask for a shorter selection.
- Domain patterns are heuristics. I can add locks or explicitly unlock a site in Options. Cached sensitive subframe identity remains attached to context-menu input. SPA URL changes clear stale answers/images; same-URL content changes are captured again when running an action.
- `firebase` is pinned to 13.4.0 because the fail-closed guard and session cleanup inspect the preview SDK's private Chrome adapter. Any upgrade must pass the real browser SDK tests. Cloud and real Nano hardware smoke tests require my configured project/model; offline checks cannot establish service availability or the current grounding terms. A grounded fact check without usable source links is rejected before recording; a grounding quota error gets one explicitly ungrounded cloud retry. The SDK-provided Google Search attribution is displayed as supplied, with no remote scripts.

## Disclosures and license

I built Hybrid Island solo during the November 2026 hackathon window. I use Firebase (AI Logic, App Check and Remote Config), esbuild, TypeScript, Vitest, happy-dom and Chrome typings. Apache-2.0; see [LICENSE](LICENSE).
