# Gameplay polish verification — 27 October 2026

The subsequent interface redesign is documented separately in [UI redesign verification — 28 October 2026](ui-redesign-validation.md). The results below describe the earlier gameplay polish pass.

Changes were checked against `d002346`. The story, five chapters, randomized investigations, riddles, puzzle prerequisites, regrouping, narrated briefings, text chat, same-room replay, save format, and Render configuration are preserved. No production database or deployed service was accessed.

## Confirmed problems and corrections

- Stationary interaction/pickup/use/rescue poses overrode moving characters, producing visible skating. Moving students now keep their distance-driven gait; stationary actions and captured/hidden/offline poses remain available. Corrections at rest do not advance footsteps.
- Local prediction continued moving while disconnected. Gameplay input and prediction now require a resumed session. Transient resume failures retain the saved token and retry; stale connection responses are ignored.
- Closing chat left focus on a button whose key handler still swallowed movement. Closed chat now releases gameplay keys. Dialog Tab focus stays inside the dialog, Escape closes the current panel, and Space can activate focused buttons.
- Cached Evaluator paths could cross newly closed doors and discard movement at corners. Every movement segment now respects current collision state and carries unused travel into the next segment. Standing Evaluators use idle frames.
- Ambient player light followed 10 Hz authoritative coordinates while sprites interpolated. Both now use rendered coordinates. Nearby nameplates are stacked to remain readable.
- Interaction prompts could select targets behind walls. Nearby targets now use the server's line-of-sight rule, including the target-door exception.
- Unchanged HUD/lobby content was repeatedly rebuilt. Changed-only writes, rounded meters, and cached roster markup reduce DOM work. Incoming chat appends a row rather than rebuilding the entire history.
- Idle lobbies sent full snapshots at 10 Hz. They now broadcast on changes; live gameplay retains its existing update cadence, and results/return-to-lobby remain event-driven.
- Collision queries scanned every world object and allocated corner arrays. An immutable-world door index and direct corner checks preserve the original geometry with less work.
- Small HUD text, overlapping touch panels, redundant notifications, and outdated containment rescue guidance were corrected. All three HUD modes remain available. Guidance identifies the current team stage without exposing riddle solutions.

## Executed checks

- `npm run build`: both TypeScript checks, Vite production bundle, and server compilation passed.
- `npm test`: **46/46 passed**. Includes all five chapters/ten investigation rounds with 2, 3, and 4 students; map and clue reachability; puzzle prerequisites; waiting encounters; rescue; persistence/recovery; real Socket.IO chat, session replacement, and replay. New checks cover moving action poses, 25,000 collision samples against the original geometry, live door changes, and AI corner travel.
- `npm run test:browser`: passed with no console/page errors. Four Chromium clients used production UI and sockets for eight clue deductions, two regroup revelations, three chapter puzzles, chapter transition, and reconnect. Onboarding navigation/skip persistence and touch onboarding also passed. The harness assists travel to stations.
- `npm run test:systems`: passed with no page errors. Four clients exercised WASD/arrows, normalized diagonals, typing isolation, touch controls, external keyboard in touch mode, all HUD modes, rescue prompts, chat escaping, and same-room failure → checkpoint retry → victory → new campaign. Room code, identities, host, chat, and session tokens persisted. Results are accelerated by the harness; this is not a complete human playthrough.
- `npm run test:polish`: passed with no page errors. Actual Phaser frame sampling checked eight directions of walking/running locally and on a remote client, idle return, movement during interaction, offline prediction, reconnect/chat, dialog keyboard focus, and a 667 × 375 touch layout. Sampled local cycles played all eight poses. Screenshots and enlarged contact strips were visually inspected.

## Measurements

Server benchmarks use fixed seed 427, one warm-up, and seven timed samples. Baseline source was copied from `d002346` into an ignored isolated directory; baseline and changed runs were sequential with no browser suite running. Values below are medians on this development machine.

| Workload | Baseline | Changed |
|---|---:|---:|
| 40,000 collision queries | 79.58 ms | 10.81 ms |
| 100 path searches | 170.83 ms | 49.67 ms |
| 600 four-player simulation ticks | 108.29 ms | 40.45 ms |

Collision/path checksum was identical: **353416**. These are synthetic local CPU timings, not measured production CPU utilization or internet latency. AI movement changed intentionally, so tick timing is a workload comparison, not proof of an identical enemy trajectory.

| Browser observation | Baseline | Changed |
|---|---:|---:|
| Idle HUD mutations during 180 frames | 829 | 8 |
| Idle lobby snapshots during 1.1 seconds | 11 | 0 |
| Visual drift during the scripted offline interval | 134.64 world pixels | less than 0.01 world pixels |
| Idle average frame time in polish sample | 16.63 ms | 16.62 ms |

The four-client campaign suite measured desktop idle/movement averages of 16.58/16.59 ms, with p95 17.1/17.2 ms and no frames over 33 ms in each 180-frame sample. Mobile emulation averaged 16.57 ms. **No FPS improvement is claimed**: both versions were near 60 FPS. These short samples do not establish sustained physical-phone performance, GPU utilization, memory leak absence, or WAN reliability.

Raw JSON, screenshots, sampled walk/run strips, and isolated stores are generated under ignored `test-results/`. Repeat with `npm run profile -- current`, `npm run test:polish`, and the suites above after building. Initial profiling under concurrent browser load is superseded by `profile-baseline-clean.json` and `profile-after-clean.json`.

## Visual limitation and release status

Frame playback is verified, but visual inspection found repeated leading-leg poses in parts of the existing artwork. Two built-in image-generation attempts (a complete corrected atlas and a focused eight-pose side-view study) still repeated poses and were rejected. **No generated replacement was integrated; fully natural alternating-leg artwork remains unfinished.** Existing character identities and assets are unchanged. Smooth frame playback alone is not evidence of anatomically convincing walking.

Physical phones, cross-network sessions, a complete four-human campaign/difficulty pass, subjective listening quality, production PostgreSQL integration, and deployment health remain unverified. Bundled narration timing/format and presentation ordering are covered by existing tests.

The production build is prepared for the existing Render workflow. The updated game was started locally using an isolated file store at `http://localhost:3000`; production data was not used. This polish pass has not been committed, pushed, or deployed.

Readability and navigation review used the principles in Microsoft's [XAG 101: Text display](https://learn.microsoft.com/en-us/xbox/accessibility/xbox-accessibility-guidelines/101) and [XAG 114: Context](https://learn.microsoft.com/en-us/xbox/accessibility/xbox-accessibility-guidelines/114). This is not an accessibility conformance claim.
