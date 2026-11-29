# Judges’ guide

I use the same Firebase AI Logic adapter in the extension and playground. The Firebase project is configured. The web App Check key and demo video URL are optional build setup. Local tests and builds run without them. Real cloud inference needs the public config and App Check described in [README](README.md).

## Five-minute path

1. Run `pnpm verify` with the installed dependencies. Load `dist/extension` unpacked or extract the ZIP in `site-dist`.
2. On an existing HTML article tab, click the extension action or **Alt+I**. I inject the content script if the tab predates installation. Summarize, collapse with **Esc**, and watch live activity turn into a short completion capsule. Reopen the same morphing shell to inspect the engine and reason.
3. Try the playground's **Long article** preset on a configured build. Lock it and repeat for local sections. **Stop** cancels further work; Copy is available on text results and each reply draft.
4. Select a sentence on an unlocked page and choose **Check facts**. I show a short verdict, grounding sources and the supplied Google Search attribution in a sandbox without scripts. Lock the site and repeat for the exact cloud refusal.
5. Compare successful results in **Options → Privacy Ledger** and export JSON. Failed/refused/invalid results do not enter the ledger.

## Why some work stays on the device and some goes to the cloud

| Action | Default engine | Why |
|---|---|---|
| Short summarize, explain, rewrite, replies, ask, image | Nano preferred | private, instant and works offline after download; only images require image capability |
| Long unlocked input (>5,000 estimated tokens) | Cloud preferred | long page; locked summaries split locally |
| Check facts (selection only) | Cloud only | fresh facts need Google Search; locked sites refuse |
| Allowed locked action | Nano only | no cloud inference path |

“Instant” is the route's intent, not a timing promise. I map these rules to [policy tests](tests/policy.test.ts) and [adapter tests](tests/hybrid.test.ts). Selection scoping and safe attribution have [DOM tests](tests/ui.test.ts).

## Evidence and limits

I need a project with Search grounding quota (Blaze); without it Check facts falls back to an ungrounded cloud answer and says so.

| Check | Evidence |
|---|---|
| Locked runs stay local or refuse; subframe and Remote Config policy is applied before dispatch | [Adapter regressions](tests/hybrid.test.ts) |
| Configured build is network-silent before actions and during locked text inference | [Real browser SDK with text-only Prompt API fixture](tests/browser-sdk.test.ts) |
| Empty/malformed/cancelled answers never become successful ledger entries | [Validation and cancellation tests](tests/hybrid.test.ts) |
| Existing tabs, restricted documents and single-use registration | [Worker tests](tests/background.test.ts) |
| One morphing shell, private resize, Esc, live capsule | [Shell test](tests/ui.test.ts) |
| Image activation recovery, navigation reset and Copy | [Island tests](tests/island.test.ts) |
| Release placeholders are removed, Firebase is pinned, Windows ZIP paths are normalized | [Verification](scripts/verify.mjs), [build](scripts/build.mjs) |

The landing page shows a scripted replay with illustrative receipt counts. The playground runs the same routing policy as the extension. I use deterministic model/Chrome fixtures in automated tests; the browser SDK integration bundles the actual installed Firebase SDK. I still need a real Chrome hardware smoke test and configured cloud smoke test before recording. COEP and Permissions-Policy can block an embedded island or Nano; I show the reason and offer top-level Nano setup, without weakening locked-site routing. The ledger counts successful result inputs under documented conventions, not all network bytes or failed cloud attempts.

## Machine-readable setup

```yaml
project: Hybrid Island
runtime:
  node: "24.x"
  chrome_desktop_minimum: 139
offline_checks_with_installed_dependencies:
  - "pnpm typecheck"
  - "pnpm test"
  - "pnpm build"
  - "pnpm verify"
outputs:
  extension_directory: "dist/extension"
  extension_zip: "site-dist/hybrid-island-extension.zip"
  hosting_directory: "site-dist"
configuration:
  public_web_config_file: "src/config/firebase.config.ts"
  extension_app_check_token: "Options, local storage only"
  web_app_check_key: "recaptchaSiteKey in the same config file"
  release_link_environment: [HI_VIDEO_URL]
  optional_remote_config: [cloud_model, sensitive_domains]
  hosting_project_file: ".firebaserc"
success:
  verify_exit_code: 0
  verify_final_line_pattern: '^Verify: ([0-9]+)/\1 checks passed$'
  locked_nano_available: "actualSource=on_device; charsSentToCloud=0"
  locked_nano_unavailable: "refusal; no inference call"
  factcheck_locked: "refusal; no model or Firebase initialization"
  factcheck_unlocked_configured: "ONLY_IN_CLOUD; Google Search; selection character count"
```
