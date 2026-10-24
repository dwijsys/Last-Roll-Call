# Implementation guide

`shared/types.ts` defines the wire state, authoritative input and action shapes, world objects, player state, and checkpoint schema. `shared/campaign.ts` contains the story records and logical puzzle definitions. `shared/world.ts` builds seeded room modules, validates reachability, tests visibility/collisions, and performs breadth-first navigation on the tile grid.

`server/src/simulation/game.ts` owns the 20 Hz simulation. Clients never submit positions, chapter changes, captures, or rewards. Actions validate phase, connection, distance, visibility, chapter, clue discovery, dependencies, and solutions. Movement is clamped and normalized; input expires after 300 ms without updates. Critical deductions are idempotent. Actions have a cooldown and sockets have a packet-rate limit.

`server/src/app.ts` serves static production files and Socket.IO on one HTTP server. A six-character room code grants lobby entry; separate random bearer tokens recover individual player identities. A new connection replaces the previous socket for that identity. Snapshots update all clients at 20 Hz; clients interpolate visual positions. Room creation requires valid names, room size is fixed at four, and only the host can start or retry. Practice is an explicitly separate single-player mode.

Room state is process-local. `server/src/persistence/store.ts` writes only validated campaign checkpoints. PostgreSQL uses parameterized queries and an upsert. Development writes are serialized before atomic replacement. Database failures are logged, communicated to clients, and retried without pretending a failed save succeeded. Never horizontally scale this build without adding shared room ownership and routing.

`client/src/game.ts` renders tilemaps, independent furniture/interaction objects, animated character sheets, depth sorting, interpolated players, and a half-rate canvas darkness overlay. Flashlight rays stop at walls and closed doors. Camera zoom changes with viewport size; world sprite scale stays consistent. Tilemap rendering is culled to the camera.

`client/src/main.ts` owns onboarding, lobby, HUD, controls mode, journal, map, bag, terminal UI, outcomes, and reconnect behavior. Mutation acknowledgements include an updated authoritative snapshot to prevent the journal/map opening against stale state. Input stops while a modal or hidden tab is active. Touch UI and keyboard prompts are mutually exclusive.

`client/src/audio.ts` synthesizes ambient noise, machinery hum, footsteps, interaction tones, alarms, and chase pulses with Web Audio. Audio is unlocked by a user gesture, volume is persistent, and essential events also have visible text. There are no external audio/image URLs at runtime.

The public campaign definitions include the puzzle answers, because this is a cooperative game with no competitive economy. Server-side validation prevents invalid state mutation; it does not attempt to keep solutions secret from a player inspecting the JavaScript bundle.

Testing deliberately uses automated clients and direct simulation setup. These tools are not shipped as game bots, teleport controls, or a solo bypass for the four-player campaign.
