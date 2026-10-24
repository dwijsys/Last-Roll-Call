# Verification record — 24 October 2026

## Final handoff

The user reported that testing is complete and requested final delivery. The previously interrupted keyboard-input browser check subsequently completed successfully: normal player-name typing, four-client startup, map and evidence collection, the first puzzle, reconnection, and mobile-layout checks passed with no browser errors. Its recorded 120-frame sample averaged 16.545 ms per frame. The production server's `/health` endpoint was checked again and returned `ok: true`.

The user's testing confirmation is recorded separately from the automated evidence below. Specific physical-device results, campaign duration, PostgreSQL hosting, and public deployment were not supplied, so those items retain their stated verification limits.

## Executed successfully

- Dependency installation: 169 packages installed, npm audit reported zero vulnerabilities at installation time.
- TypeScript: client/shared and server/shared checks passed.
- Production builds: Vite frontend and TypeScript Node backend compiled successfully.
- Automated tests: 12 tests passed. They cover connected maps for 30 seeds; deterministic variation; collision and normalized movement; valid clue/dependency definitions; five-chapter progression to victory; wrong, remote, and duplicate submissions; capture, rescue, defeat and retry; hiding and inventory; enemy vision and search transitions; visibility/pathfinding; persistence across local store restarts; and real Socket.IO room/ready/reconnect/host-transfer/recovery workflows.
- Browser QA: installed Chrome with four isolated contexts. Actual title, lobby, ready gating, campaign start, keyboard movement, map discovery, evidence reading, first terminal deduction, and session recovery after reload passed.
- Desktop browser runtime: no JavaScript errors in the completed browser suite.
- Mobile emulation: 844 × 390 landscape touch viewport loaded practice with dedicated touch controls and no `kbd` prompts; settings were inspected. A 390 × 844 viewport displayed the rotate prompt.
- Production HTTP: `/health` returned `ok: true`; `/` returned HTTP 200. Static assets and SPA fallback are integration-tested.

Browser screenshots and machine-readable results live in `test-results/` after `npm run test:browser`. They are generated outputs and ignored by Git.

Repeated local browser samples measured approximately **16.5–17.4 ms per frame across 120 requestAnimationFrame samples** with four local Chrome contexts open. These are short headless-browser measurements on this machine, not representative benchmarks of sustained desktop or mobile performance. The exact result of the latest run is recorded in `test-results/browser-results.json`.

## Scope of the campaign test

The automated five-chapter test discovers the required records, submits all 18 valid deductions, operates separate remote switches, positions four students at the final plates, and verifies victory plus a valid completed checkpoint. It uses direct simulation positioning to isolate campaign correctness. The browser test separately exercises physical keyboard movement and a complete evidence-to-terminal interaction in Chapter 1.

This is **not** a full four-human end-to-end playthrough. Actual pacing, readability, long-session enemy balance, and the 60–90 minute duration remain unverified. No artificial waiting timer was added to claim that duration.

## Unverified / incomplete release requirements

- A real four-device session across different networks, latency/loss testing, and sustained load testing.
- Physical Android/iOS devices, mobile Safari, and mobile audio/gesture behavior. Desktop emulation cannot establish these.
- PostgreSQL integration against a running database. No local PostgreSQL or Docker executable was available; the development persistence backend was exercised. The production adapter and Blueprint are implemented but need deployment testing.
- Actual Render provisioning, database durability across Render restarts, HTTPS/WSS through the deployed proxy, and successful public hosting. This repository is prepared for deployment; it has not been deployed.
- Full audiovisual production quality. Source atlases are generated cutouts packed into functional sheets. Walking/running and status animations use procedural transforms rather than individually painted frames. Audio is synthesized; there are no professionally recorded announcements or cinematic sound effects.
- Environmental density and art direction are coherent but remain simpler than the supplied concept image. The generated title illustration is used only in menus, never as a gameplay background.
- A full campaign human usability/accessibility pass, independent security audit, and production soak test.

To reproduce: build, run `npm test`, start the production server, then run `npm run test:browser`. The browser suite requires installed Chrome; override `CHROME_PATH` when necessary.
