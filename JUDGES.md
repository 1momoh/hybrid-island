# Judges’ guide

## Five-minute path

1. Open the hosted landing page and run **Summarize** in the playground. I show the actual engine, latency, and character count next to the answer.
2. Alternatively, extract the ZIP or use `dist/extension`. Open `chrome://extensions`, enable Developer mode, and choose **Load unpacked**.
3. Open an article, press **Alt+I**, and run **Summarize page**. Confirm that the badge appears in the answer and pill.
4. Open `mail.google.com` or lock the article site. Run the action again. With Nano ready, see **0 characters sent**. With Nano unavailable, see the locked refusal.
5. Open **Options → Privacy Ledger**, compare the entries, and export JSON.

## Verify

```sh
pnpm install --frozen-lockfile
pnpm verify
```

Expect one PASS line per check and a final line in the form `Verify: N/N checks passed`. The two counts must match and the process must exit zero.

## Claims

| Claim | How I check it | Evidence |
|---|---|---|
| Locked requests stay on-device or refuse | Lock a site and repeat with Nano enabled and disabled | [Policy tests](tests/policy.test.ts), [fail-closed adapter tests](tests/hybrid.test.ts) |
| Long locked summaries split into local sections | Run a long locked summary and watch the section progress | [Map-reduce adapter test](tests/hybrid.test.ts) |
| The recorded engine comes from Firebase | Compare the final badge with the ledger export | [Final streamed source test](tests/hybrid.test.ts) |
| Quick replies use both engine schemas | Select a message, run **Quick replies**, and count the draft cards | [Schema test](tests/hybrid.test.ts) |
| Page message spoofing is rejected | Send a connection with a guessed nonce | [Channel tests](tests/core.test.ts) |

## Machine-readable setup

```yaml
project: Hybrid Island
runtime:
  node: "24.x"
  pnpm: "12.16.1"
  chrome_desktop_minimum: 139
dependencies:
  install: "pnpm install --frozen-lockfile"
  network_required: true
offline_after_install:
  - "pnpm typecheck"
  - "pnpm test"
  - "pnpm build"
  - "pnpm verify"
outputs:
  extension_directory: "dist/extension"
  extension_zip: "site-dist/hybrid-island-extension.zip"
  hosting_directory: "site-dist"
configuration:
  required_environment_variables: []
  public_web_config_file: "src/config/firebase.config.ts"
  extension_app_check_token: "extension Options, local storage only"
  web_app_check_key: "recaptchaSiteKey in src/config/firebase.config.ts"
  optional_remote_config:
    cloud_model: "gemini-2.5-flash-lite"
    sensitive_domains: "[]"
  hosting_project_file: ".firebaserc"
  deploy: "firebase deploy --only hosting"
success:
  verify_exit_code: 0
  verify_final_line_pattern: '^Verify: ([0-9]+)/\1 checks passed$'
  locked_nano_available: "actualSource=on_device; charsSentToCloud=0"
  locked_nano_unavailable: "refusal; no model call"
  cloud_sample: "actualSource=in_cloud when an eligible configured request falls back"
```

I can run verification with the placeholders. A browser smoke test of cloud inference requires a configured Firebase project and valid App Check setup. A browser smoke test of Nano requires Chrome’s available model.
