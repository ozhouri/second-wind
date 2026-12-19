# Demo rehearsal with the mock session

The demo can be rehearsed end to end with no camera and no API key, because the
interface replays a generated session. Each beat of `demo-script.md` maps to a
second of that replay, and every one of these was checked as a screenshot.

Open the replay at a beat with:

```bash
google-chrome --headless=new --window-size=1280,800 --screenshot=beat.png \
  "file://$PWD/src/renderer/index.html?t=110&still=1"
```

or open the same URL in a normal browser without `still=1` to watch it run.

| Script beat | `?t=` | What must be on screen |
| --- | --- | --- |
| 0:00 idle | 0 | "Ready when you are", empty readings, Start button, no demo flag when real |
| 0:12 calibration | 20 | breathing rate already moving, pulse and HRV "no reading yet", baseline pending |
| 0:30 running, calm | 70 | load bar low, "within your baseline", steady orb |
| 0:45 load rising | 110 | breathing rate above baseline in amber, load bar past halfway, "high for …s" |
| 1:05 break | 125 | orb is the pacer, "breathe in / out", countdown, metrics dimmed, End break |
| 1:30 verifying | 165 | "Checking whether that helped", load held, trace continuing |
| 1:45 verdict | 200 | verdict chip with the numbers, rail says "last break helped" |
| 2:00 privacy | 200 | the three rail badges: On this device, Telemetry off, and Demo data only in the replay |
| 2:15 repo and tests | — | `npm test` output, `node tools/harness.mjs --mock` summary |

## Before the real take

1. Set the API key and confirm the amber "no API key" banner is gone.
2. Run `node tools/harness.mjs --camera` for twenty seconds to confirm the camera
   and the SDK are healthy before recording.
3. Sit so the face and chest are both in frame, with even light on the face and
   no window behind you.
4. Do a full real session first without recording: one minute of calibration,
   then keep working until a break is offered. Note how long it takes on the day;
   the script's 0:45 beat needs load to actually rise, and if it rises slowly the
   honest fix is to cut and jump in the edit, not to fake the numbers.
5. Record at 1280x800 or larger, 30fps, notifications off, cursor hidden.

## What makes a take unusable

- A "Demo data" badge visible in a shot that claims to be a live camera run.
- A break triggered by a spike, or a verdict shown without its numbers.
- Any frame where the numbers are static while the voice says "live".
