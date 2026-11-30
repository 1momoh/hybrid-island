# BuildHybridAI rules notes

I tracked the following requirements from the hackathon brief.

| Rule | Project evidence |
|---|---|
| Import and call Firebase AI Logic hybrid inference | I call `getAI`, `GoogleAIBackend`, and `getGenerativeModel` with hybrid parameters in [hybrid.ts](../src/ai/hybrid.ts). |
| Use App Check | I initialize it lazily for eligible cloud actions. The extension uses a registered debug token with a fail-closed custom-provider stub. The hosted page uses the reCAPTCHA Enterprise (Fraud Defense) provider. |
| Public repository with Apache-2.0 visible in About | I included the full [LICENSE](../LICENSE) at the root and the Apache-2.0 SPDX identifier in [package.json](../package.json). GitHub shows Apache-2.0 in the repository's About section. |
| English YouTube demo under three minutes | The public demo is at https://youtu.be/ZenwkfUlIss, recorded from the [shot list](DEMO-SCRIPT.md). |
| Hosted link encouraged | The live playground and extension ZIP are on Firebase Hosting at https://hybrid-island-2026.web.app. |
| Deadline | Monday, November 30, 2026, 2:00 PM PST / 11:00 PM WAT. |
| Selected prizes | $10,000 grand prize and $3,000 best web prize. |

## Judging criteria

- **Technical implementation.** I show multiple SDK routes with streamed final engine metadata, local map-reduce, structured replies, multimodal input, App Check, and Remote Config.
- **Design and UX.** I use a compact pill with keyboard access, clear engine states, copy controls, onboarding, and a separate Privacy Ledger.
- **Real-world impact.** I target pages where sending raw content to a chatbot would be unacceptable to the user.
- **Idea quality and originality.** I apply the same visible routing decision to every action.
