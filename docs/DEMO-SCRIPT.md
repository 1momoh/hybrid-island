# Demo script

I aim for 2:30, using fictional private text and a public article. Before recording I configure Firebase/App Check, download text Nano, and check the chosen HTML pages. I use a configured cloud build to show grounding, rather than implying placeholders can call cloud.

| Time | On screen | Narration |
|---|---|---|
| 0:00–0:15 | Landing and route table | “I built Hybrid Island to make the device/cloud split visible. I keep sensitive work local and use cloud when the task needs it.” |
| 0:15–0:38 | Existing article tab, Alt+I, short summary; Esc during inference; completion capsule | “The pill itself grows into the panel. I can collapse it and still see Nano working, then see the engine, time and characters sent.” |
| 0:38–0:58 | Playground Long article preset, unlocked | “This input is over the local budget, so I prefer cloud. The reason says long page, and the badge follows the engine Firebase reports.” |
| 0:58–1:18 | Lock same long sample, show section progress, Stop | “With the lock, I split and combine locally. I can stop a long run. A partial answer never becomes a successful ledger entry.” |
| 1:18–1:43 | Select a public sentence, Check facts; show verdict, links and Google Search suggestions | “Fresh facts need Google Search. I send only this selected sentence with the task instructions, never the page. I show the grounding sources and search attribution.” |
| 1:43–1:58 | Lock same page, repeat Check facts | “On a locked site I refuse: fresh-facts lookup needs the cloud, so I didn't send anything.” |
| 1:58–2:13 | Prepared Nano-unavailable profile, locked summary refusal | “If Nano cannot run here, I refuse local work too. The lock never becomes a cloud fallback.” |
| 2:13–2:30 | Ledger and terminal verification | “I record only validated answers, with the reported engine and input counts. These are successful-result counts, not a network byte meter. I can export the metadata and run the offline verification command.” |

## Why some work stays on the device and some goes to the cloud

| Action | Default engine | Why |
|---|---|---|
| Short text actions and image description | Nano preferred | private · instant · works offline once ready; images need image input support |
| Long unlocked input | Cloud preferred | long page; locked summaries use local sections |
| Check facts, selected sentence only | Cloud only | fresh facts need Google Search; refuse on locked sites |

I use “instant” as the routing intent, with no fixed latency claim. Evidence: [policy](../tests/policy.test.ts), [scope and grounding](../tests/hybrid.test.ts), [morphing shell](../tests/ui.test.ts), [configured locked network test](../tests/browser-sdk.test.ts), and [activation recovery](../tests/island.test.ts). The landing hero is an illustration. Automated tests use model/Chrome fixtures; live Nano performance and real grounding require the prepared browser and project.
