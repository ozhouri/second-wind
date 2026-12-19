# Second Wind — draft DEV submission post

Status: draft. Publish only after the app runs on a real camera or a real
recording, with the demo video linked, and with the submission template's
headings in place.

Tag: `#presagechallenge`
Prize categories to note in the template: **Best Accessibility or Wellbeing Use**
(plus the overall spot).

---

## I built a break timer that checks whether the break worked

Every focus timer is a clock. It tells you to stop every 25 minutes whether you
need it or not, and it never finds out whether stopping helped. I wanted the
opposite: something that watches how I am actually breathing while I work, says
nothing while I am fine, and only interrupts when the numbers say I have drifted.
Then, after the break, it measures again and tells me the truth — it helped, it
did not, or there was no clear change.

Second Wind is a small desktop app that does exactly that, using the Presage
SmartSpectra SDK and a normal webcam.

## What it does

1. **Calibrates for one minute.** A median and a median absolute deviation of
   your breathing rate, pulse and HRV. If the signal is too scattered to be
   meaningful, it says so and keeps collecting instead of inventing a baseline.
2. **Watches quietly.** Each signal is converted into "how far outside your
   normal", so the same load score means the same thing for someone breathing at
   12 a minute and someone at 20. A median of the last five samples ignores a
   cough or a head-turn before the smoothed score moves.
3. **Proposes a break only when it is earned.** Load has to stay high for 30
   seconds, and never twice inside a 10-minute cooldown.
4. **Paces the break with your own breath.** The circle starts at the rate you
   are breathing at, eases to about six breaths a minute, and is driven by your
   measured chest trace. It follows you; you are not following a canned animation.
5. **Checks the result.** Thirty seconds of data after the break are compared
   with the thirty seconds before it. The verdict appears as one line, with the
   numbers that produced it.
6. **Pauses itself** when no face is in frame. No signal, no conclusions.

## The signals, and why each one is there

- **Breathing rate** — the main drift signal.
- **Chest breathing trace** — what moves the circle during a break.
- **Pulse rate** — a second, slower drift signal.
- **HRV (RMSSD)** — the third signal, and the "did this help" check.
- **Face landmarks** — presence only, so the app can pause honestly.

## Consent and data handling

This is the part I care most about, so it is in the app and not only in this post.

- **The camera is off until you press Start**, and the window shows a live
  indicator while it is on.
- **The app never displays the camera image.** There is no preview, so a screen
  recording of it shows numbers and nothing else: no face, no room, no video of
  anyone. The demo below is a screen recording for that reason.
- **Everything runs on the machine.** No frame is stored, uploaded or sent
  anywhere. There is no network code in the project at all.
- **SDK telemetry is off**, explicitly (`enableTelemetry: false`), and there is
  no code path that turns it on.
- **The only thing kept** is one small JSON file of session summaries: minutes,
  break count, before/after numbers, verdicts. No frames, no images, no face
  data, nothing identifying.
- **You can stop at any time** with one button, and a break can be ended early.
- **The app pauses itself** when you leave the frame, so it never draws
  conclusions from an empty room.

## What it does not do

It does not diagnose, treat or predict anything. SmartSpectra's SDK metrics are
general-wellness signals, not medical ones, and the interface says so on every
screen. It measures drift from your own baseline; that is all.

## How it works under the hood

```
camera or video file → SmartSpectra SDK → one frame shape → baseline
      → load score (median-of-5 → smoothed) → session state machine → interface
```

`idle → calibrating → monitoring → break → verify → monitoring → … → summary`

The camera path and the video-file path are the same code: the only difference is
`useCamera(...)` versus `useFile(path)`. That is also how the test harness runs a
whole session on a recording with no camera attached.

## Try it

```bash
npm install
export SMARTSPECTRA_API_KEY="..."
npm start
```

Or headless, with the same core:

```bash
node tools/harness.mjs --file face.mp4 --json
```

Thirty tests cover the signal logic and the state machine, and they need neither
a camera nor an API key.

## What I learned

The hard part was not reading the signals, it was deciding when *not* to act. A
single bad frame must never trigger a break, a rising number is not the same as a
rising trend, and a break that did not help should say so rather than being
quietly dropped from the summary. Most of the work went into the thresholds and
the honesty of the verdict.

---

Links: repository, demo video, setup instructions.
