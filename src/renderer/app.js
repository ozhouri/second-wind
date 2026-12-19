/* Second Wind - the interface.
 *
 * It renders one thing: a snapshot of the session, produced by the core in the
 * main process. In a browser without Electron it replays a generated demo
 * session instead, and says so on screen.
 */

(function () {
  const $ = (id) => document.getElementById(id);

  const els = {
    statePill: $('state-pill'),
    timer: $('timer'),
    railBreaks: $('rail-breaks'),
    railBreaksLabel: $('rail-breaks-label'),
    railVerdict: $('rail-verdict'),
    headline: $('headline'),
    subline: $('subline'),
    cameraDot: $('camera-dot'),
    orb: $('orb'),
    orbValue: $('orb-value'),
    orbCue: $('orb-cue'),
    verdict: $('verdict'),
    mBr: $('m-br'),
    mPulse: $('m-pulse'),
    mHrv: $('m-hrv'),
    dBr: $('d-br'),
    dPulse: $('d-pulse'),
    dHrv: $('d-hrv'),
    dLoad: $('d-load'),
    loadFill: $('load-fill'),
    loadMark: $('load-mark'),
    spark: $('spark-line'),
    btnPrimary: $('btn-primary'),
    btnFile: $('btn-file'),
    btnSkip: $('btn-skip'),
    orbTime: $('orb-time'),
    traceLine: $('trace-line'),
    demoFlag: $('demo-flag'),
    keyWarning: $('key-warning'),
    summaryCard: $('summary-card'),
    loadCard: $('load-card'),
    summaryLength: $('summary-length'),
    summaryBreaks: $('summary-breaks'),
    summaryRecovered: $('summary-recovered'),
    summaryFlat: $('summary-flat'),
    summaryList: $('summary-list'),
    toast: $('toast'),
  };

  const state = {
    snapshot: null,
    lastRendered: 0,
    rateForAnimation: 14,
    phase: 0,
    mode: 'camera',
    running: false,
  };

  const fmtClock = (ms) => {
    const total = Math.max(0, Math.floor(ms / 1000));
    const minutes = String(Math.floor(total / 60)).padStart(2, '0');
    const seconds = String(total % 60).padStart(2, '0');
    return `${minutes}:${seconds}`;
  };

  const fmtOne = (value) => (value === null || value === undefined ? '--' : value.toFixed(1));
  const fmtZero = (value) => (value === null || value === undefined ? '--' : Math.round(value));

  const deltaText = (value, baseline, unit, lowerIsBetter, decimals = 1) => {
    if (value === null || value === undefined) return 'no reading yet';
    if (baseline === null || baseline === undefined) return 'baseline pending';
    const diff = value - baseline;
    const sign = diff > 0 ? '+' : '';
    const cls = Math.abs(diff) < 0.5 ? '' : (diff > 0) === Boolean(lowerIsBetter) ? 'up' : 'down';
    return {
      text: `${sign}${diff.toFixed(decimals)} vs baseline ${baseline.toFixed(decimals)} ${unit}`,
      cls,
    };
  };

  const COPY = {
    idle: ['Ready', 'Ready when you are', 'Start a session. It calibrates for one minute first.'],
    calibrating: ['Calibrating', 'Calibrating your baseline', 'Sit still, face and chest in view.'],
    monitoring: ['Monitoring', 'Working', 'Watching your breathing while you work.'],
    break: ['Break', 'Take the break', 'Follow the circle with your breath.'],
    verify: ['Checking', 'Checking whether that helped', 'Thirty seconds, then the numbers decide.'],
    summary: ['Done', 'Session complete', 'Here is what the session measured.'],
  };

  function setText(el, value, cls) {
    el.textContent = value;
    if (cls !== undefined) el.className = cls;
  }

  function render(snapshot) {
    state.snapshot = snapshot;
    const s = snapshot;
    const copy = COPY[s.state] || COPY.idle;

    setText(els.statePill, copy[0], `state-pill${s.state === 'break' ? ' break' : s.paused ? ' paused' : ''}`);
    setText(els.headline, copy[1]);
    setText(els.subline, s.note && s.state !== 'idle' ? s.note : copy[2]);
    setText(els.timer, fmtClock(s.elapsedMs));

    const history = s.history || [];
    const latest = history.length ? history[history.length - 1] : {};
    const breathing = latest.breathingRate ?? s.baseline?.breathingRate ?? null;
    const pulse = latest.pulseRate ?? s.baseline?.pulseRate ?? null;
    const hrv = latest.hrvRmssd ?? s.baseline?.hrvRmssd ?? null;

    if (breathing !== null) state.rateForAnimation = breathing;

    setText(els.orbValue, fmtOne(breathing));
    setText(els.mBr, fmtOne(breathing));
    setText(els.mPulse, fmtZero(pulse));
    setText(els.mHrv, fmtZero(hrv));

    const brDelta = deltaText(breathing, s.baseline?.breathingRate, 'br/min', true);
    const pulseDelta = deltaText(pulse, s.baseline?.pulseRate, 'bpm', true, 0);
    const hrvDelta = deltaText(hrv, s.baseline?.hrvRmssd, 'ms', false, 0);
    for (const [el, value] of [
      [els.dBr, brDelta],
      [els.dPulse, pulseDelta],
      [els.dHrv, hrvDelta],
    ]) {
      if (typeof value === 'string') setText(el, value, 'delta');
      else setText(el, value.text, `delta ${value.cls}`);
    }

    // Load bar: 0 to 2.0 of load across the bar, threshold marked at 0.9.
    const LOAD_MAX = 2;
    const pct = Math.min(100, Math.max(0, (s.score / LOAD_MAX) * 100));
    els.loadFill.style.width = `${pct}%`;
    els.loadMark.style.left = `${(0.9 / LOAD_MAX) * 100}%`;
    const loadLabel =
      s.state === 'idle'
        ? 'waiting for a session'
        : s.state === 'break' || s.state === 'verify'
          ? 'held while the break is measured'
        : s.score >= 0.9
          ? `high for ${Math.round((s.highForMs || 0) / 1000)}s`
          : s.score >= 0.45
            ? 'rising'
            : 'within your baseline';
    setText(els.dLoad, loadLabel, `delta${s.score >= 0.9 ? ' up' : ''}`);

    // Sparkline of breathing rate.
    const points = history
      .map((point, index) => ({ x: (index / Math.max(1, history.length - 1)) * 100, y: point.breathingRate }))
      .filter((point) => point.y !== null && point.y !== undefined);
    if (points.length > 1) {
      const values = points.map((p) => p.y);
      const min = Math.min(...values) - 1;
      const max = Math.max(...values) + 1;
      const span = Math.max(0.1, max - min);
      els.spark.setAttribute(
        'points',
        points.map((p) => `${p.x.toFixed(1)},${(28 - ((p.y - min) / span) * 28).toFixed(1)}`).join(' '),
      );
    } else {
      els.spark.setAttribute('points', '');
    }

    // Wide trace under the orb.
    const tracePoints = history
      .map((point, index) => ({ x: (index / Math.max(1, history.length - 1)) * 600, y: point.breathingRate }))
      .filter((point) => point.y !== null && point.y !== undefined);
    if (tracePoints.length > 1) {
      const values = tracePoints.map((p) => p.y);
      const min = Math.min(...values) - 1;
      const max = Math.max(...values) + 1;
      const span = Math.max(0.1, max - min);
      els.traceLine.setAttribute(
        'points',
        tracePoints.map((p) => `${p.x.toFixed(1)},${(58 - ((p.y - min) / span) * 56).toFixed(1)}`).join(' '),
      );
    } else {
      els.traceLine.setAttribute('points', '');
    }

    // Rail summary.
    setText(els.railBreaks, String(s.breakCount || 0));
    setText(els.railBreaksLabel, s.breakCount === 1 ? 'break' : 'breaks');
    const lastBreak = (s.breaks || [])[s.breaks.length - 1] || null;
    const lastVerdict = s.lastVerdict || (lastBreak ? { verdict: lastBreak.verdict } : null);
    const verdictLabel = lastVerdict
      ? lastVerdict.verdict === 'recovered'
        ? 'last break helped'
        : lastVerdict.verdict === 'worse'
          ? 'last break did not help'
          : 'no clear change'
      : 'no break yet';
    setText(els.railVerdict, verdictLabel);

    // Verdict chip under the orb.
    if (s.lastVerdict && (s.state === 'monitoring' || s.state === 'summary')) {
      const v = s.lastVerdict;
      const deltaBr = v.deltaBreathing;
      const deltaHrv = v.deltaHrvPct;
      const parts = [];
      if (deltaBr !== null && deltaBr !== undefined) parts.push(`${deltaBr > 0 ? '+' : ''}${deltaBr.toFixed(1)} br/min`);
      if (deltaHrv !== null && deltaHrv !== undefined) parts.push(`${deltaHrv > 0 ? '+' : ''}${deltaHrv}% HRV`);
      els.verdict.hidden = false;
      els.verdict.textContent = `${v.verdict === 'recovered' ? 'Break helped' : v.verdict === 'worse' ? 'Still elevated' : 'No clear change'} · ${parts.join(' · ')}`;
      els.verdict.className = `verdict ${v.verdict === 'recovered' ? 'good' : v.verdict === 'worse' ? 'warn' : ''}`;
    } else {
      els.verdict.hidden = true;
    }

    // Summary: the load card gives way to what the session actually found.
    const isSummary = s.state === 'summary';
    els.summaryCard.hidden = !isSummary;
    els.loadCard.hidden = isSummary;
    if (isSummary) {
      const minutes = Math.max(1, Math.round((s.elapsedMs || 0) / 60000));
      els.summaryLength.textContent = `${minutes} minute${minutes === 1 ? '' : 's'} of work`;
      els.summaryBreaks.textContent = String(s.breakCount || 0);
      const recovered = (s.breaks || []).filter((entry) => entry.verdict === 'recovered').length;
      const flat = (s.breaks || []).filter((entry) => entry.verdict === 'flat').length;
      els.summaryRecovered.textContent = String(recovered);
      els.summaryFlat.textContent = String(flat);
      els.summaryList.innerHTML = (s.breaks || [])
        .map((entry) => {
          const before = entry.before === null ? '--' : entry.before.toFixed(1);
          const after = entry.after === null ? '--' : entry.after.toFixed(1);
          const label =
            entry.verdict === 'recovered' ? 'helped' : entry.verdict === 'worse' ? 'did not help' : 'no clear change';
          return `<li>${Math.round(entry.startedAt / 60000)} min · ${before} → ${after} br/min · <span>${label}</span></li>`;
        })
        .join('');
    }

    // Break: the orb becomes the pacer, everything else steps back.
    const inBreak = s.state === 'break';
    document.body.classList.toggle('state-break', inBreak);
    els.btnSkip.hidden = !inBreak;
    els.orbTime.hidden = !inBreak;
    if (inBreak && s.pacer) {
      els.orbTime.textContent = fmtClock(s.pacer.remainingMs);
      els.orbCue.textContent =
        s.pacer.instruction === 'in' ? 'breathe in' : s.pacer.instruction === 'out' ? 'breathe out' : 'hold';
      setText(els.subline, s.pacer.mode === 'trace'
        ? 'The circle is following your own breathing.'
        : 'Follow the circle: in through the nose, out through the mouth.');
    }

    // Primary control label.
    els.btnPrimary.textContent =
      s.state === 'idle' || s.state === 'summary' ? 'Start session' : 'End session';
    els.btnFile.hidden = !(s.state === 'idle' || s.state === 'summary');

    els.cameraDot.className = `camera-dot${s.state === 'idle' || s.paused ? ' off' : ''}`;
    document.body.classList.toggle('is-paused', Boolean(s.paused));
  }

  // The circle: driven by the pacer during a break, by a slow breath otherwise.
  function animate() {
    const s = state.snapshot;
    let scale = 0.94;
    let cue = 'measuring';

    if (s && s.state === 'break' && s.pacer) {
      scale = 0.76 + 0.34 * s.pacer.radius;
      cue = s.pacer.instruction === 'in' ? 'breathe in' : s.pacer.instruction === 'out' ? 'breathe out' : 'hold';
    } else if (s && s.state === 'monitoring') {
      state.phase += (1 / 60) * (state.rateForAnimation / 60) * Math.PI * 2;
      scale = 0.9 + 0.06 * Math.sin(state.phase);
      cue = s.paused ? 'paused' : 'steady';
    } else if (s && s.state === 'calibrating') {
      state.phase += (1 / 60) * (14 / 60) * Math.PI * 2;
      scale = 0.9 + 0.04 * Math.sin(state.phase);
      cue = 'measuring';
    } else if (s && s.state === 'verify') {
      cue = 'checking';
    } else if (s && s.state === 'summary') {
      cue = 'done';
    } else {
      cue = 'ready';
    }

    els.orb.style.transform = `scale(${scale.toFixed(3)})`;
    const inBreak = s && s.state === 'break';
    if (!inBreak && els.orbCue.textContent !== cue) els.orbCue.textContent = cue;
    requestAnimationFrame(animate);
  }

  function toast(message) {
    els.toast.textContent = message;
    els.toast.hidden = false;
    setTimeout(() => {
      els.toast.hidden = true;
    }, 4200);
  }

  /* ---------- bridge: Electron, or a demo replay in a plain browser ---------- */

  const bridge = window.secondWind || null;
  let mockIndex = 0;
  let mockTimer = null;

  function startMock() {
    const snapshots = window.MOCK_SNAPSHOTS || [];
    if (snapshots.length === 0) return;
    els.demoFlag.hidden = false;
    const params = new URLSearchParams(location.search);
    const frozen = params.get('t');
    if (frozen !== null) {
      mockIndex = Math.min(snapshots.length - 1, Math.max(0, Number(frozen)));
      render(snapshots[mockIndex]);
      return;
    }
    mockIndex = 0;
    const speed = Number(params.get('speed') || 6);
    clearInterval(mockTimer);
    mockTimer = setInterval(() => {
      render(snapshots[mockIndex]);
      mockIndex = (mockIndex + 1) % snapshots.length;
    }, 1000 / speed);
  }

  const idleSnapshot = {
    state: 'idle',
    elapsedMs: 0,
    history: [],
    score: 0,
    breaks: [],
    breakCount: 0,
    note: '',
    baseline: null,
    paused: false,
  };

  if (bridge) {
    render(idleSnapshot);
    bridge.onUpdate(render);
    bridge.getInfo().then((info) => {
      if (!info.apiKeyPresent) els.keyWarning.hidden = false;
      if (info.lastSnapshot) render(info.lastSnapshot);
    });
  } else {
    // No bridge means this file is being opened outside the desktop app. The
    // replay is for looking at the layout, so it only runs when it is asked for
    // explicitly (?demo=1, or a frozen frame with ?t=). A packaged build never
    // takes this path: its window always has the preload bridge.
    const params = new URLSearchParams(location.search);
    if (params.get('demo') === '1' || params.has('t')) {
      startMock();
    } else {
      els.keyWarning.textContent =
        'This build needs the desktop app. Open Second Wind from its application window.';
      els.keyWarning.hidden = false;
      els.btnPrimary.disabled = true;
    }
  }

  els.btnPrimary.addEventListener('click', () => {
    const s = state.snapshot;
    const running = s && s.state !== 'idle' && s.state !== 'summary';
    if (running) {
      if (bridge) bridge.stop();
      else {
        clearInterval(mockTimer);
        toast('Demo replay stopped. This build has no camera.');
      }
      return;
    }
    if (bridge) bridge.start({ mode: state.mode });
    else startMock();
  });

  els.btnFile.addEventListener('click', async () => {
    if (!bridge) {
      toast('Opening a video file needs the desktop app.');
      return;
    }
    const file = await bridge.chooseFile();
    if (!file) return;
    state.mode = 'file';
    bridge.start({ mode: 'file', videoPath: file });
  });

  els.btnSkip.addEventListener('click', () => {
    if (bridge) bridge.skipBreak();
    else toast('Demo replay: breaks end on their own.');
  });

  if (new URLSearchParams(location.search).get('still') !== null) {
    document.body.classList.add('no-anim');
  }

  requestAnimationFrame(animate);
})();
