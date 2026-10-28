# LAST ROLL CALL

**Present Together. Escape Together.**

A playable 2–4 player browser survival mystery, implemented with Phaser 3, TypeScript, Vite, Node, and Socket.IO. Four engineering students enter campus for a late-night placement verification. The system records five arrivals.

## Run on Windows

Use Node.js 22.12+ (verified here with Node 24). From this directory in PowerShell:

```powershell
npm ci
npm run build
npm start
```

Open **http://localhost:3000**. `/health` reports service health. The server binds to `0.0.0.0` and uses `PORT` when supplied. Keep that terminal running.

For development with live reload:

```powershell
npm run dev
```

Open **http://localhost:5173**. Vite proxies Socket.IO to port 3000. A local `.env`, if present, is loaded by the backend. See `.env.example`.

## Play

1. From the main menu, choose **Play**. On your first visit, review or skip the device controls, then create a room and share its six-character code, or enter a friend's code. Controls can be reviewed from the title or Settings. One to three friends can join on the same deployed URL. Local testing can use separate browser profiles or isolated contexts.
2. Review the story, objective, and device controls in the lobby. At least **two and no more than four real players** mark Ready. The host starts once every connected player is ready. There are no substitute bots or practice sessions.
3. Follow the live **Next Step** objective and subtle direction marker. Inspect highlighted evidence and share discoveries automatically through the journal; then use terminals to make your own deductions.
4. Gather supplies, manage stamina and light, hide in cabinets after escaping sight, and revive captured teammates at their last known location. All active players captured triggers a result and return to the existing lobby.

Localhost is reachable only on this computer. A phone on the same LAN can use your computer's LAN IP and port 3000 if Windows Firewall permits it. Friends on different networks need the deployed HTTPS URL; no localhost address is embedded in the production client.

| Desktop action | Control |
|---|---|
| Move / aim | WASD or arrows / mouse |
| Interact / sprint / hide | E / Shift / H |
| Use first item / toggle light | Q / F |
| Journal / map / settings | Tab / M / Esc |
| Select, use, or drop a particular item | Bag button |

Touch mode uses separate movement and aiming pads, interaction/sprint/hide/item buttons, and HUD journal/map/bag/light/settings controls. Switch the active control mode in settings on hybrid devices. Graphics settings include **High**, **Medium**, and **Low** optional-effects presets; the default selects a device-appropriate preset, with touch/high-DPI and constrained devices starting at Medium or Low. Portrait touch view requests rotation; it does not force browser orientation. Opening a panel does **not** pause an online session.

## Implemented campaign

The campus is a 114 × 97 tile world with seven connected regions, smaller interior rooms, a seed-selected concealed archive, alternate routes, scattered resources, and collidable walls/furniture. Seeded generation preserves the core story. The map validation tests check every station across 30 seeds.

| Chapter | Playable deductions |
|---|---|
| 1 — The Fifth Name | Uninvited attendance, reception backup sequence, camera clock correction |
| 2 — Missing Records | Source cohorts, field provenance, archive sequence, midnight security timeline |
| 3 — The Campus Below | Power capacity, pressure sequence, simultaneous remote isolation, conflicting work orders |
| 4 — False Memories | Model pipeline, incompatible memories, consent remedies, Evaluator contract |
| 5 — Final Roll Call | Synthetic identity, evaluation invalidation, team-sized physical attendance |

There are **18 mandatory puzzles, 20 evidence records, three ending variations**, progressive hints, prerequisite checks, chapter progression, and recoverable wrong answers. Later records cannot be collected before their chapter. Two teammates operate remote isolation switches while a third acknowledges in teams of three or four; two-player teams can acknowledge during a longer post-activation window. The final attendance requires a separate plate for every connected player. Optional personal evidence changes the preserved-audit ending.

The simulation implements movement, sprint stamina, independently aimed flashlight/battery, a three-item bag, pickup/drop, batteries, noise lures, first aid, cabinets, service doors, alarms, capture, interruptible timed teammate revival, blackout/flicker/telephone/announcement events, and enemy patrol/investigate/search/chase/capture/return states. Capture keeps the student at their last known position; teammates receive a rescue alert, can locate them on the map, and must stay nearby to complete the synchronized revival. The Evaluator uses tile pathfinding, wall visibility, flashlight exposure, sprint noise, sound events, and last-known positions.

Movement is server-authoritative with normalized diagonal input, acceleration/deceleration, axis-separated collision sliding, and facing based on actual travel while flashlight aim stays independent. Remote characters interpolate across network snapshots, and the existing eight-frame locomotion cycle advances with rendered travel distance to reduce foot sliding.

## Team chat, repeat sessions, and HUD

The **Chat** button opens room-only text chat in the lobby, gameplay, story presentations, and results. Enter sends and Esc closes; typing blocks gameplay keys. Messages include names and local timestamps, unread badges, and the latest 100 messages. The server accepts 1–500 characters and at most five messages per player per ten seconds. Chat history lasts for the live room and is restored when a player reconnects; messages render as plain text.

Results remain visible for seven seconds, then everyone returns to the same room code. After failure, the host selects **Retry from Checkpoint** or **Restart Game**; after victory, the team can begin a new campaign. Everyone marks Ready again. Player identities, room ownership, connections, and chat persist. Temporary host disconnections retain ownership; explicitly leaving transfers it. Each replay forks a recovery key so the previous checkpoint remains available.

The **HUD** button cycles Full → Translucent → Minimal and remembers the selection on this device. Minimal shows location and objective in the upper-left while retaining chat, action controls, interaction prompts, and rescue alerts. External keyboards also work in touch mode.

## Saves and recovery

- Development saves use `.data/checkpoints.json` with serialized atomic replacement. Runtime rooms remain separate in memory.
- Production **requires `DATABASE_URL`** and creates a PostgreSQL `checkpoints` table at startup. It refuses to start in production without durable database configuration.
- Seed, chapter, deductions, evidence, story decision, completion, and save timestamp persist after discoveries and deductions. Unlocks are derived from this progression.
- Your browser stores its room session token and the 24-character campaign recovery key. Settings exposes the recovery key for copying. Teammates can retain it too; possession grants recovery access.
- Reconnection resumes the original slot and replaces an older connection. Host controls transfer to a connected player when the host explicitly leaves. Empty rooms expire after 30 minutes.
- After a server restart, use **Continue Campaign** with the recovery key to create a new 2–4 player lobby. Restoring forks a new save key, preventing concurrent restored rooms from overwriting each other.
- Recovery preserves campaign progress, not exact player positions, temporary inventory, active alarms, or enemy position. Retry returns players to the courtyard with the acquired evidence preserved.

## Deploy to Render

This repository contains a Render Blueprint for **one Node Web Service and one managed PostgreSQL database**. It has not been deployed by this implementation session.

1. Push this repository, including `package-lock.json` and `client/public/assets`, to a GitHub repository.
2. In Render, create a **Blueprint**, connect that repository, and select `render.yaml`.
3. Review the paid `starter` Web Service and `basic-256mb` PostgreSQL plan selections before creating resources. The blueprint wires `DATABASE_URL` from the database automatically.
4. Render builds with `npm ci --include=dev && npm run build` and starts with `npm start`. It supplies `PORT`; the service binds to `0.0.0.0`.
5. Wait for a successful deployment and healthy `/health`. Open the returned HTTPS URL, create a room, and test two to four devices from different networks before release.

For a manually created service, set `NODE_ENV=production`, `NODE_VERSION=22`, and `DATABASE_URL` to your Render database's internal connection URL; use the same build/start commands. `ALLOWED_ORIGIN` is optional for a deliberately separate frontend. The default is same-origin HTTP and Socket.IO, supporting HTTPS/WSS behind Render's proxy.

Keep **one authoritative instance**. In-memory rooms are not shared across replicas. Restarts require recovery into new rooms; durable checkpoints remain in PostgreSQL. Free services that suspend while idle are unsuitable for reliable long sessions. Plan availability and pricing should be reviewed in Render before provisioning.

Official references: [Node deployment](https://render.com/docs/deploy-node-express-app), [Blueprint configuration](https://render.com/docs/blueprint-spec), [WebSockets](https://render.com/docs/websocket), [Free service limitations](https://render.com/docs/free).

## Verify and maintain

```powershell
npm run build
npm test
npm start
```

In a second terminal, with the production server still running:

```powershell
npm run test:browser
npm run test:systems
npm run test:polish
npm run test:ui
npm run profile -- current
```

Browser tests use installed Chrome at `C:/Program Files/Google/Chrome/Application/chrome.exe`. Set `CHROME_PATH` for a different executable. The browser suites start isolated local servers and checkpoint stores. Screenshots and results are written to ignored `test-results/`. Build before running tests: integration checks verify the actual production HTML/assets as well as health and SPA fallback.

See the [current polish results and limitations](docs/polish-validation.md), [verification history](docs/VERIFICATION.md), [art sources and generation](docs/ASSETS.md), and [architecture](docs/ARCHITECTURE.md).

The [UI redesign report](docs/ui-redesign-validation.md) maps the supplied reference to the existing screens and records the responsive verification scope. `test:ui` writes screenshots to `test-results/ui/` using an isolated local server. There is no Store implementation in this checkout.

## Remaining release work

This is a working campaign implementation, **not a certified production release**. A complete four-human playthrough and difficulty tuning are still needed. The requested **60–90 minute duration has not been established**. Gameplay art uses generated cutout atlases with procedural animation; bespoke animation polish and richer environmental dressing remain below the reference's production quality. Real phones, cross-network four-device play, PostgreSQL integration, and an actual Render deployment were not available for verification here. No deployment or release-readiness claim is made.
