# Team chat, input, repeat sessions, and HUD — 27 October 2026

Implemented in the existing game. Story, puzzles, chapter progression, shared movement physics, locomotion art, Render configuration, and the PostgreSQL store implementation are unchanged.

- Removed the multiplayer microphone/WebRTC/radio implementation, controls, participant fields, and obsolete tests. Ambient effects and story narration remain.
- Added room-scoped Socket.IO chat with a 100-message history, 500-character limit, five messages per ten seconds per player, plain-text rendering, timestamps, unread badges, and reconnect history. The chat panel persists through lobby, gameplay, story presentations, results, and replays.
- Added interchangeable WASD/arrow movement, including external keyboards in touch mode. Typing blocks movement/actions; held arrows cancel page scrolling. Diagonal normalization stays in the existing movement simulation.
- Added a seven-second result screen followed by the same room lobby. Failure offers host-selected checkpoint retry or restart; victory offers a new campaign. Ready states reset. Player IDs, tokens, host, room code, socket membership, and chat persist. Temporary host disconnects preserve ownership; explicit departure transfers it. Replays archive the previous recovery key, wait for storage, and fork a new key. Duplicate starts are rejected and readiness is rechecked after asynchronous storage.
- Added locally remembered full, translucent, and minimal HUD modes. Minimal retains only location/objective information panels plus controls, interactions, and emergency alerts. Chat stays accessible above story/results overlays. Touch controls remain usable.

Validation:

- `npm run build`: client/server TypeScript validation and production build pass.
- `npm test`: gameplay, movement prediction, campaign, persistence, networking, chat, and session regression tests pass. Five chapters and ten investigation rounds complete with 2, 3, and 4 students in simulation tests.
- `npm run test:browser`: four isolated Chromium clients complete eight clue deductions, two regroup revelations, three chapter puzzles, chapter progression, and reconnect. Touch movement, settings, and responsive controls pass. No browser errors.
- `npm run test:systems`: four isolated browsers, including a touch viewport, verify text safety, unread messages, chat during story/failure, both movement layouts, mixed diagonals, typing isolation, HUD cycling/persistence, visible rescue/interaction prompts, touch movement, external keyboard input, automatic failure/victory returns, retry, and a subsequent campaign. Room codes, player IDs, host, session tokens, and chat remain stable. No microphone requests or browser errors.
- Local production preview runs at `http://localhost:3000` with an isolated checkpoint store; `/health` returns OK.

Artifacts are in the ignored `test-results/` directory: `browser-results.json`, `session-browser-results.json`, `hud-full.png`, `hud-translucent.png`, `hud-minimal.png`, `hud-minimal-rescue.png`, `hud-mobile-minimal.png`, `chat-mobile.png`, and `session-lobby.png`.

Browser harnesses use test-assisted positioning to shorten travel; the session harness injects valid terminal states to test result transitions. Full campaign completion is covered separately in simulation tests. Mobile checks use Chromium emulation, not physical Android/iOS keyboards. Live PostgreSQL, Render deployment, and internet latency were not exercised. No deployment was performed.
