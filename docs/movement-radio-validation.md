# Movement and radio validation — 26 October 2026

This is a historical report. The radio feature and its tests were removed in the 27 October update; see [current session verification](session-validation.md). Locomotion assets and physics remain in use.

## Root causes and changes

The previous locomotion packer rotated rectangular limb crops from a single standing pose. The new student locomotion sheets contain separately painted full-body stepping poses, eight directions, distinct walk/run cycles, and consistent registration. Existing action poses remain in use. See [asset paths, generation prompts and packing instructions](locomotion-art.md).

Prediction previously attached the same sequence number to many rendered frames, then discarded all those frames when one input was acknowledged. Each 1/60-second simulation command now has its own sequence number. Commands travel in bounded batches at 20 Hz; the server limits simulation credit, acknowledges consumed commands, and clears old commands on reconnect. Shared movement uses small integration steps, acceleration/braking, normalized diagonals and subpixel wall contact. Render interpolation smooths local fixed steps. Remote players use a short adaptive snapshot buffer without collision-blind extrapolation. Gait phase advances with travel and drives footstep contacts.

The server's old timer advanced exactly 50 ms even after delayed callbacks. Elapsed-time accounting with bounded catch-up prevents input backlogs under scheduling load. This corrected the early-finisher movement failure exposed by the four-browser campaign test.

Incoming WebRTC audio uses a reusable 300–3400 Hz filter chain, gentle compression/saturation, quiet transmission static and short onset/release squelch. Blackout/flicker events slightly raise interference. Activity detection includes hysteresis and a 280 ms release hold to avoid clicks between syllables. Push-to-talk uses V or the hold button; mute overrides it, and release/cancel/blur/hidden-page events release transmission. Deafen silences receiver output. Local microphone audio is never connected to an audible output.

Real speech testing found silent remote Web Audio sources in Chromium despite incoming RTP packets. A permanently muted, zero-volume media element keeps each remote decoder active; only the processed stream plays audibly. Both elements and all receiver nodes are cleaned up. This follows the behavior described in [Chromium issue 40504498](https://issues.chromium.org/issues/40504498).

## Checks completed

- `npm run build`: TypeScript checks, Vite production assets and server compilation passed.
- `npm test`: 41 tests passed, including prediction acknowledgements, duplicate commands, bounded simulation credit, 30/60/144 Hz movement, diagonals, wall contact, gait direction, footstep cadence, jittered snapshot interpolation, reconnect resets and transmission hysteresis.
- `npm run test:browser`: passed. Four Chromium clients exercised campaign interactions, movement, early finishers, rescue-related regression coverage, chapter progression, reconnect, WebRTC links, mute/deafen and departure cleanup. Mobile emulation exercised touch movement and responsive controls. No browser errors.
- `npm run test:systems`: passed. Four WebRTC clients transmitted prerecorded speech; every processed receiver had measurable audio and simultaneous speaking indicators. Keyboard/touch push-to-talk, mute override, blur/cancel release, deafen, stable processing-node counts and microphone/resource cleanup passed. Actual rendered gameplay was captured in all eight directions, with running and stopping, plus a remote observer screenshot.
- Captured gameplay screenshots were visually inspected, including multiple running poses and the remote observer view. This is visual frame inspection; it is not a claim of a human playtest.
- Final campaign measurement: approximately 59.9 FPS moving on desktop and 60.3 FPS in Chromium mobile emulation; neither measured sample recorded a long task.
- Speech DSP fixture: RMS 0.107, peak 0.561; filter response at 80/1000/8000 Hz was approximately -22.6/+0.84/-15.5 dB. No clipping in this fixture.
- Local production build started at `http://localhost:3000`, health endpoint returned `ok: true`. Preview PID at launch: 8520. Preview saves are isolated in `test-results/local-preview-checkpoints.json`.

## Review artifacts

- [Actual received radio speech](../test-results/radio-received.webm) — prerecorded speech transmitted through WebRTC and recorded after receiver processing.
- [Longer DSP listening sample](../test-results/radio-speech.wav).
- [Original speech fixture](../client/public/assets/narration/intro-0.wav).
- [Recorded gameplay session](../test-results/radio-d6Ovdc/page@bad15e8816b60cd1c35b0a30c80b53e2.webm).
- [Remote running screenshot](../test-results/remote-running.png).
- [Campaign browser results](../test-results/browser-results.json).
- [Focused system results](../test-results/locomotion-radio-results.json).

## Remaining verification

Audio was exercised and measured in real browser/WebRTC paths, but subjective listening for naturalness/intelligibility was not performed by a human here. Physical Android/iOS devices, Safari/Firefox, real acoustic echo conditions, and Internet/TURN conditions were not available for validation. Mobile results above are Chromium emulation, not physical-device compatibility certification. A live call with friends on the target devices remains necessary before treating the perceptual and cross-device requirements as fully verified.

Render configuration, PostgreSQL persistence, mission/story content, and deployment files were not changed. No deployment was performed.
