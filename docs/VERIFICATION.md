# Verification record — 24 October 2026

## Performance optimization verification

The production build was served locally on an isolated port and exercised with the four-client desktop browser test plus a touch/mobile emulation. `/health` returned `ok: true`. These short Chrome headless samples are useful for regression checks, not sustained hardware benchmarks.

## Executed successfully

- Dependency installation: 169 packages installed, npm audit reported zero vulnerabilities at installation time.
- TypeScript: client/shared and server/shared checks passed.
- Production builds: Vite frontend and TypeScript Node backend compiled successfully.
- Automated tests: 12 tests passed. They cover connected maps for 30 seeds; deterministic variation; collision and normalized movement; valid clue/dependency definitions; five-chapter progression to victory; wrong, remote, and duplicate submissions; capture, rescue, defeat and retry; hiding and inventory; enemy vision and search transitions; visibility/pathfinding; persistence across local store restarts; and real Socket.IO room/ready/reconnect/host-transfer/recovery workflows. Multiplayer integration also confirms 2–5 state snapshots over 350 ms (approximately 10 Hz) while the server continues to simulate at 20 Hz.
- Browser QA: installed Chrome with four isolated contexts. Actual title, lobby, ready gating, campaign start, keyboard movement, map discovery, evidence reading, first terminal deduction, and session recovery after reload passed.
- Desktop browser runtime: no JavaScript errors in the completed browser suite.
- Mobile emulation: 844 × 390 landscape touch viewport loaded practice with dedicated touch controls and no `kbd` prompts; High, Medium, and Low profiles were selected and persisted while the scene was live. A 390 × 844 viewport displayed the rotate prompt.
- Production HTTP: `/health` returned `ok: true`; `/` returned HTTP 200. Static assets and SPA fallback are integration-tested.
- Socket.IO local loopback acknowledgements: 17 samples; median 1.97 ms and p95 16.28 ms. This measures local client/server acknowledgement round trips, not internet latency.

Browser screenshots and machine-readable results live in `test-results/` after `npm run test:browser`. They are generated outputs and ignored by Git.

| Sample | Frames | Average | Approx. FPS | p95 | Maximum | >33 ms frames | JS heap sample |
|---|---:|---:|---:|---:|---:|---:|---:|
| Before changes, desktop four-client flow | 120 | 17.31 ms | 57.8 | Not captured | Not captured | Not captured | Not captured |
| After changes, desktop four-client flow | 180 | 17.05 ms | 58.7 | 17.00 ms | 33.50 ms | 5 | 30.9 MB |
| After changes, 844 × 390 mobile emulation | 180 | 16.68 ms | 60.0 | 16.80 ms | 33.30 ms | 1 | 25.1 MB |

The desktop average was about 1.5% lower than the short baseline sample; that difference is modest and subject to run-to-run noise. Browser frame timing is capped/quantized by Chrome and the emulated mobile result is not evidence of physical-device performance. No >50 ms browser long tasks were observed during the final 180-frame sample windows. The heap numbers are single samples, not a memory-growth or garbage-collection profile. Server CPU utilization, GPU utilization, and internet RTT were not directly profiled; report them as unmeasured rather than inferred from frame timings.

## Scope of the campaign test

The automated five-chapter test discovers the required records, submits all 18 valid deductions, operates separate remote switches, positions four students at the final plates, and verifies victory plus a valid completed checkpoint. It uses direct simulation positioning to isolate campaign correctness. The browser test separately exercises physical keyboard movement and a complete evidence-to-terminal interaction in Chapter 1.

This is **not** a full four-human end-to-end playthrough. Actual pacing, readability, long-session enemy balance, and the 60–90 minute duration remain unverified. No artificial waiting timer was added to claim that duration.

## Unverified / incomplete release requirements

- A real four-device session across different networks, latency/loss testing, and sustained load testing.
- Physical Android/iOS devices, mobile Safari, and mobile audio/gesture behavior. Desktop emulation cannot establish these.
- Long-duration memory/GC soak tests and CPU/GPU profiling on representative desktop and mobile hardware.
- PostgreSQL integration against a running database. No local PostgreSQL or Docker executable was available; the development persistence backend was exercised. The production adapter and Blueprint are implemented but need deployment testing.
- Actual Render provisioning, database durability across Render restarts, HTTPS/WSS through the deployed proxy, and successful public hosting. This repository is prepared for deployment; it has not been deployed.
- Full audiovisual production quality. Source atlases are generated cutouts packed into functional sheets. Walking/running and status animations use procedural transforms rather than individually painted frames. Audio is synthesized; there are no professionally recorded announcements or cinematic sound effects.
- Environmental density and art direction are coherent but remain simpler than the supplied concept image. The generated title illustration is used only in menus, never as a gameplay background.
- A full campaign human usability/accessibility pass, independent security audit, and production soak test.

To reproduce: build, run `npm test`, start the production server, then run `npm run test:browser`. The browser suite requires installed Chrome; override `CHROME_PATH` when necessary.
