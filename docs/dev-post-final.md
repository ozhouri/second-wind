---
title: Second Wind — a break timer that checks whether the break worked
published: false
tags: presagechallenge, javascript, health, opensource
---

Every focus timer is a clock. It tells you to stop every 25 minutes whether you need it or not, and it never finds out whether stopping helped. I wanted the opposite: something that watches how you are actually breathing while you work, says nothing while you are fine, and only interrupts when the numbers say you have drifted. Then, after the break, it measures again and tells you the truth: it helped, it did not, or there was no clear change.

Second Wind is a small desktop app that does that with a normal webcam and the Presage SmartSpectra SDK.

## What I Built

1. **Calibrates for one minute.** A median and a median absolute deviation of your breathing rate, pulse and HRV. If the signal is too scattered to be meaningful it says so and keeps collecting, instead of inventing a baseline.
2. **Watches quietly.** Each signal becomes "how far outside your normal", so the same load score means the same thing for someone breathing at 12 a minute and someone at 20. A median of the last five samples ignores a cough or a head-turn before the smoothed score moves.
3. **Proposes a break only when it is earned.** Load has to stay high for 30 seconds, and never twice inside a 10-minute cooldown.
4. **Paces the break with your own breath.** The circle starts at the rate you are breathing at, eases to about six breaths a minute, and is driven by your measured chest trace. It follows you; you are not following a canned animation.
5. **Checks the result.** Thirty seconds of data after the break are compared with the thirty seconds before it. The verdict is one line, with the numbers that produced it.
6. **Pauses itself** when no face is in frame. No signal, no conclusions.

## Demo

<!-- DEMO VIDEO EMBED HERE -->

The recording is a screen capture of the app running on a real webcam. The app never draws the camera image, so the video shows numbers and nothing else: no face, no room, no footage of anyone.

## Code and Setup

Repository: https://github.com/ozhouri/second-wind

```bash
git clone https://github.com/ozhouri/second-wind
cd second-wind
npm install
export SMARTSPECTRA_API_KEY="your key from https://physiology.presagetech.com"
npm start
```

A free SmartSpectra key from the Presage developer portal is enough; the trial needs no card. The same core runs headless on a recording, with no camera and no key:

```bash
node tools/harness.mjs --file face.mp4 --json
```

Thirty-five tests cover the signal logic and the state machine, and they need neither a camera nor a key:

```bash
npm test
```

On Windows there is also a portable single-file build, so nothing has to be installed.

## How It Uses the SmartSpectra Signal

```
camera or video file → SmartSpectra SDK → one frame shape → baseline
      → load score (median-of-5 → smoothed) → session state machine → interface
```

`idle → calibrating → monitoring → break → verify → monitoring → … → summary`

The signals I use, and why each one is there:

- **Breathing rate** — the main drift signal.
- **Chest breathing trace** — what moves the pacing circle during a break.
- **Pulse rate** — a second, slower drift signal.
- **HRV (RMSSD)** — the third signal, and the "did this help" check.
- **Face landmarks** — presence only, so the app can pause honestly.

The camera path and the video-file path are the same code: the only difference is `useCamera(...)` versus `useFile(path)`. That is also how the test harness runs a whole session on a recording with no camera attached.

## Prize Categories

**Best Accessibility or Wellbeing Use.** Second Wind is a wellbeing tool that tries to interrupt less, not more: it earns each break with a measured signal and then proves whether the break worked. The consent design is part of the entry, not an afterthought: no camera preview, no stored frames, no network code, telemetry off.

## Consent and Data Handling

- **The camera is off until you press Start**, and the window shows a live indicator while it is on.
- **The app never displays the camera image.** There is no preview, so a screen recording of it shows numbers and nothing else: no face, no room, no video of anyone. That is why the demo is a screen recording.
- **Everything runs on the machine.** No frame is stored, uploaded or sent anywhere. There is no network code in the project at all.
- **SDK telemetry is off**, explicitly (`enableTelemetry: false`), and there is no code path that turns it on.
- **The only thing kept** is one small JSON file of session summaries: minutes, break count, before/after numbers, verdicts. No frames, no images, no face data, nothing identifying. It stays on the machine and can be deleted at any time.
- **You can stop at any time** with one button, and a break can be ended early.
- **The app pauses itself** when you leave the frame, so it never draws conclusions from an empty room.
- **No AI service is called** and nothing is shared with any third party.

## What it is not

Second Wind measures pulse rate, breathing rate, chest breathing motion and heart-rate variability from a webcam and reports how far those numbers drift from your own baseline during a work session. It is a general-wellness tool: it does not diagnose, treat, predict or rule out any condition, it gives no medical advice, and it is not a medical device. SmartSpectra's metrics are general-wellness signals, not medical ones, and the app says so on every screen.

## What I learned

The hard part was not reading the signals, it was deciding when *not* to act. A single bad frame must never trigger a break, a rising number is not the same as a rising trend, and a break that did not help should say so rather than being quietly dropped from the summary. Most of the work went into the thresholds and the honesty of the verdict.
