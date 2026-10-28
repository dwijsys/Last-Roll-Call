# UI redesign — 28 October 2026

This pass changes the existing game's presentation. Phaser world rendering, movement, campaign content, Socket.IO protocol, simulation, checkpoints, PostgreSQL schema, and Render configuration are unchanged.

## Inspection and reference mapping

Inspected `main.ts`, the Phaser renderer and input integration, `briefing.ts`, `chat.ts`, all existing style layers, campaign/investigation data, architecture notes, and browser harnesses. Ran the existing production bundle in Chrome before editing; baseline screenshots are in `test-results/before-*.png`.

The supplied image guides color, framing, spacing, and hierarchy. Its sample names, locations, objectives, controls, and room code were not substituted for game data. Existing campus and character art is reused; no screenshot crops, generated replacement art, external fonts, or extra gameplay services were added.

| Reference | Existing implementation and treatment |
| --- | --- |
| Landing | Existing campus artwork; ivory/crimson title; red Play button; direct access to existing Controls and Settings. First-time controls now open after Play, not at startup. Saved onboarding and reconnect behavior remain. |
| Controls | Existing eight steps, device-specific instructions, illustrated keycaps/touch pad, progress dots, Back/Next/Skip, amber document frame. Reviewing controls closes Settings first and restores it afterward. |
| Lobby | Four fixed slots, stable slot-based character previews, host frame, ready badges, live chapter preview, room code, and existing ready/start rules. Compact two-column desktop layout and scrollable landscape layout. |
| Full/translucent/minimal HUD | Location and objective grouping; roster portraits at upper right; consistent vitals, inventory, and tool panels. Saved modes and all essential controls remain. Translucent mode removes blur. |
| Evidence and clues | Recovered journal text on an aged document surface; selected record highlight; real investigation observations/options and optional hints remain unchanged. |
| Objectives | Amber personal clue and compact team rows; assembly/revelation information still derives from actual state. |
| Notifications | Existing events use teal, amber, or red surfaces; mobile toast placement clears the objective and touch actions. Capture/rescue alerts retain their existing priority. |
| Text chat | Existing persistent room chat with readable names, timestamps, message spacing, focus and unread states; viewport-height-aware composer retained. |
| Chapters | Existing synchronized narration, chapter text, progress and unanimous skip vote; cinematic campus backdrop and amber heading. No new Continue step. |
| Failure/victory | Separate red and amber treatments; existing result narrative, countdown and same-room replay selection retained. No additional result actions. |
| Panel 14 / mobile / Store | The actual image's panel 14 depicts a Store, although the brief also calls it mobile. **No Store implementation exists in this checkout.** No substitute store, inventory economy, or store navigation was invented. Mobile work applies to the existing game controls and panels. |

The shared theme is `client/src/cinematic.css`, imported after the existing component styles. It defines local font stacks, color tokens, panel frames, primary/secondary buttons, focus states, document surfaces, and responsive geometry. Existing component IDs and handlers are retained. Existing reduced-motion preferences remain supported.

## Verification

Executed results:

- `npm run build`: passed both TypeScript checks, Vite production build, and server compilation.
- `npm test`: **46/46 passed**, including campaign, rescue, room membership, persistence, and network tests.
- `npm run test:browser`: passed with no browser errors; four-client clue deductions, puzzles, synchronized briefings, chapter progression, reconnect, and touch interaction.
- `npm run test:systems`: passed; keyboard/touch movement, text-entry isolation, all HUD modes, saved preference, rescue prompts, escaped chat, and failure → checkpoint retry → victory → new campaign in the same room.
- `npm run test:ui`: passed with **41 screenshots**, no page/HTTP errors, and viewport/control-separation assertions. Desktop and mobile screenshots were visually reviewed against the supplied reference, with corrections described below.
- `git diff --check`: passed. No changes under `server/`, `shared/`, or deployment configuration.
- All eight control steps were additionally navigated on desktop and touch. Final-step illustrations were checked after transitions; the desktop team illustration was spaced away from the control label and rechecked after building.

The campaign browser sample observed approximately 16.62 ms desktop and 16.64 ms emulated-mobile average frame time over 180 frames. This is a short local observation, not a physical-device performance guarantee or evidence of a speed improvement.

Run after building:

```powershell
npm test
npm run test:browser
npm run test:systems
npm run test:ui
```

The UI harness starts an isolated loopback server and file store, loads real production assets, and uses real Socket.IO clients. It captures 2/3/4-player lobbies, long names, all HUD modes, clues, evidence, objectives, chat, alerts, story/object briefings, chapter presentation, and both results. It checks touch-control bounds and separation at 844×390 and 667×375, a reduced-height chat viewport, first-visit landing order, and controls review without stacked dialogs. Screenshots and raw results are written to ignored `test-results/ui/`.

Travel, chapter presentation, and result states are accelerated by the harness. This is not a complete human campaign playthrough. Actual clue deductions and chapter progression are separately exercised by `test:browser`; same-room failure/retry/victory/restart and HUD persistence are covered by `test:systems`.

Visual review caught and corrected a stretched lobby grid row, a CSS specificity conflict hiding roster portraits, mobile notifications crossing the objective panel, and the HUD switch appearing over dialogs. Small landscape dialogs reserve space for persistent chat access. Long documents and small-screen lobbies scroll rather than scaling the desktop interface down.

## Scope and limitations

No server, shared campaign, database, deployment configuration, or art assets were changed. No production service or database was accessed. The existing Render build/start workflow is retained; this pass does not deploy production.

Physical phones, native software keyboards, cross-network multiplayer, and production PostgreSQL were not tested. The reduced-height browser check approximates keyboard space; it does not establish native keyboard behavior. Existing world artwork and character animation limitations documented in `polish-validation.md` remain outside this UI pass. The reference's illustrated environments are not recreated by interface styling.

## Local preview

The final build was started at `http://127.0.0.1:62169` and its health endpoint checked. Preview process: **10500**. It uses `test-results/ui-preview-checkpoints.json`, not the existing development or production save data. Stop this preview with `Stop-Process -Id 10500` if it is still the same process. Runtime details are in `test-results/ui-preview.json`. No commit, push, or deployment was performed.
