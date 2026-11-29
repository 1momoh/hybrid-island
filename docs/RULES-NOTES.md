# BuildHybridAI rules notes

I tracked the following requirements from the hackathon brief. I still need to publish the configured app and demo links for submission.

| Rule | Project evidence |
|---|---|
| Import and call Firebase AI Logic hybrid inference | I call `getAI`, `GoogleAIBackend`, and `getGenerativeModel` with hybrid parameters in [hybrid.ts](../src/ai/hybrid.ts). |
| Use App Check | I initialize it lazily for eligible cloud actions. The extension uses a registered debug token with a fail-closed custom-provider stub. The hosted page uses the reCAPTCHA Enterprise (Fraud Defense) provider. |
| Public repository with Apache-2.0 visible in About | I included the full [LICENSE](../LICENSE) at the root and the Apache-2.0 SPDX identifier in [package.json](../package.json). I will confirm GitHub displays the license after publishing. |
| English YouTube demo under three minutes | I prepared a [2:30 shot list](DEMO-SCRIPT.md). The recording and public URL are submission steps. |
| Hosted link encouraged | I included the live playground and Firebase Hosting config. The hosted URL is a placeholder until deployment. |
| Deadline | Monday, November 30, 2026, 2:00 PM PST / 11:00 PM WAT. |
| Selected prizes | $10,000 grand prize and $3,000 best web prize. |

## Judging criteria

- **Technical implementation.** I show multiple SDK routes with streamed final engine metadata, local map-reduce, structured replies, multimodal input, App Check, and Remote Config.
- **Design and UX.** I use a compact pill with keyboard access, clear engine states, copy controls, onboarding, and a separate Privacy Ledger.
- **Real-world impact.** I target pages where sending raw content to a chatbot would be unacceptable to the user.
- **Idea quality and originality.** I apply the same visible routing decision to every action.
