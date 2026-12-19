# Second Wind

A work-session companion that reads your breathing and pulse from a webcam and
decides when you actually need a break, then checks whether the break worked.

Most break timers are clocks: they tell you to stop every 25 minutes whether you
need it or not, and they never find out whether stopping helped. Second Wind
calibrates a personal baseline in the first minute, watches for drift away from
it, and only then offers a short guided breathing break. When the break ends it
compares the numbers before and after and tells you the truth: it helped, it did
not, or there was no clear change. Then it adapts.

![Ready to start](docs/screenshot-idle.png)

![The session running](docs/screenshot-monitoring.png)

![A break, with the circle following the measured chest trace](docs/screenshot-break.png)

![The session summary](docs/screenshot-summary.png)

## What it measures, and what it does not

It uses the [Presage SmartSpectra SDK](https://presagetech.com/smartspectra-sdk)
to read, from a normal camera:

| Signal | What it is used for |
| --- | --- |
| Breathing rate | the main drift signal, and the sparkline |
| Chest / abdomen breathing trace | moving the break circle with your own breath |
| Pulse rate | a second drift signal |
| HRV (RMSSD) | a third drift signal, and the "did the break help" check |
| Face landmarks | knowing whether anyone is in front of the camera |

**These are general-wellness signals. This is not a medical device.** It does not
diagnose, treat or predict anything, and the interface says so on every screen.
It measures drift from your own baseline and nothing more. If the baseline is too
noisy to be meaningful, it says that instead of inventing a reference.

## How it works

```
camera or video file
        │
        ▼
SmartSpectra SDK  ──►  normalise (one frame shape)  ──►  baseline (median + MAD)
                                                             │
                                                     load score (median-of-5 → EMA)
                                                             │
                                              session state machine ──► interface
```

States: `idle → calibrating → monitoring → break → verify → monitoring → … → summary`

- **Baseline.** The first 60 seconds are summarised with a median and a median
  absolute deviation, so one cough or head-turn does not move it. Too few
  samples, or too much spread, and the baseline stays "not ready".
- **Load.** Each signal is expressed in units of "how far outside normal", not in
  absolute numbers, so the same score means the same thing for a person who
  breathes at 12 a minute and one who breathes at 20. A median of the last five
  samples ignores single bad frames before the smoothed score is updated.
- **Break.** A break is proposed only when load has stayed high for 30 seconds,
  and never twice inside a 10-minute cooldown. The circle starts at the rate you
  are breathing at, eases to about 6 breaths a minute, and is driven by your
  measured chest trace, so it follows you rather than the other way round.
- **Verify.** After the break, 30 seconds of new data are compared with the 30
  seconds before it. Falling breathing rate or rising HRV counts as recovered;
  the app says "no clear change" when there is no clear change.
- **Presence.** If no face is in frame for 15 seconds the session pauses itself
  and clears any pending break. No signal, no conclusions.

## Privacy

- **No image or video leaves the machine.** The SDK processes frames on the
  device and does not send them to Presage; the app never displays, stores or
  transmits them either.
- **The SDK does talk to Presage, and this is what it sends.** To authenticate the
  app and the device and to receive its models, it sends app credentials, an
  attestation token, a hashed device identifier, the SDK version and the request's
  IP address. While a session runs it also sends the numbers it derives on the
  device (pulse rate, heart-rate variability, breathing rate) with a session
  identifier, so Presage's analytics service can produce a written check-in. That
  cannot currently be switched off in the SDK. No images, video, audio or facial
  data are part of those requests. Source: Presage's SDK privacy policy,
  https://presagetech.com/legal/privacy-policy
- SDK telemetry is **off** (`enableTelemetry: false`), and there is no code path
  that turns it on. Telemetry is the separate session-summary and device-diagnostic
  stream, which is on by default in the SDK.
- **The app itself makes no network requests.** There is no `fetch(` anywhere in
  `src/`. The only file it writes is one small JSON summary of sessions: minutes,
  break count, before/after numbers, verdicts. No frames, no images, no face data.
- The app needs a working internet connection, because the SDK's authentication
  and model delivery are server requests.

## Requirements

- Node.js 20 or newer (Node 24 LTS recommended)
- A webcam, or a recorded video file
- A SmartSpectra API key from the [developer portal](https://physiology.presagetech.com/)
  (the free trial needs no credit card)

The SDK ships native runtimes for macOS (Apple Silicon), Linux x64/arm64
(glibc 2.35+) and Windows x64. `npm install` pulls the runtime for every
platform, which is a few hundred MB; only the one matching your machine loads.

## Run it

```bash
npm install
export SMARTSPECTRA_API_KEY="your-key"     # or put {"apiKey": "..."} in config.json in the app data folder
npm start
```

Then press **Start session** and sit still, face and chest in view, for the
one-minute calibration.

**Use a recorded video instead of a camera.** Press *Use a video file* and pick a
clip. This is the same code path: the only difference is `useFile(path)` instead
of `useCamera(...)`, so a recorded session behaves exactly like a live one.

## Headless harness

The same core, without the window. Useful for tests, for checking a camera, and
for running a session over a video file on a machine with no display:

```bash
node tools/harness.mjs --mock                     # scripted session, no camera, no key
node tools/harness.mjs --file face.mp4            # real SDK, real video
node tools/harness.mjs --camera                   # real SDK, default camera
node tools/harness.mjs --file face.mp4 --json     # machine-readable summary
```

## Tests

```bash
npm test
```

35 tests cover the frame normaliser, the baseline, the load score (including
"one bad frame must not move it"), the pacer, the session state machine
(hold period, cooldown, presence pause, early break, maximum session) and local
storage. They use synthetic frames, so they need no camera and no API key.

## Look at the interface without a camera

```bash
google-chrome --headless=new --window-size=1280,800 \
  --screenshot=shot.png "file://$PWD/src/renderer/index.html?t=130&still=1"
```

`?t=` freezes the replay at that second of a generated demo session, and the
interface labels it **Demo data**. The snapshots are produced by
`node tools/make-snapshots.mjs`, which runs the real session code over
`src/core/mock.js`.

## When something looks wrong

- **"No SmartSpectra API key yet"** — the key is read from `SMARTSPECTRA_API_KEY`
  or from `config.json` in the app's user-data folder. Restart after setting it.
- **"Baseline too noisy"** — hold still, put a light in front of you, and let it
  keep collecting; it will not invent a baseline from a scattered signal.
- **"Paused: no face in frame"** — the app stops drawing conclusions when nobody
  is there. Sit back in frame and it resumes.
- **The frame rate is too low** — the SDK stops a measurement it cannot trust and
  the app shows the error. Close other camera apps and try again.
- **The break never comes** — that is the app working: load has to stay above the
  threshold for 30 seconds, and the cooldown blocks a second break for 10 minutes.

## Layout

```
src/core/        frame normaliser, baseline, load, pacer, session, store, mock session
src/adapters/    the only file that talks to the SmartSpectra SDK
src/main/        Electron main process and the preload bridge
src/renderer/    the interface (no framework, no imports, no network)
tools/           headless harness and the demo snapshot generator
test/            node:test suites
```

## Built for

Presage SmartSpectra SDK Challenge: Round Two (DEV, December 2026), entered for
the overall prize and the *Best Accessibility or Wellbeing Use* category.

## Licence

MIT. See [LICENSE](LICENSE).
