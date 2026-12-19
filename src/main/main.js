/**
 * Electron main process.
 *
 * It owns the SDK (so the camera and the video-file path are literally the same
 * code), owns the session state machine, and pushes snapshots to the window.
 * The renderer never sees a video frame and never talks to the network.
 */

import { app, BrowserWindow, Menu, dialog, ipcMain } from 'electron';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createSession } from '../core/session.js';
import { createStore } from '../core/store.js';
import { createSdkSource } from '../adapters/smartspectra.js';
import { BAKED_API_KEY } from './baked-key.js';

let window = null;
let source = null;
let snapshotTimer = null;
let session = createSession();
let store = null;
let lastSnapshot = null;
let lastError = null;

function readApiKey() {
  // 1. the environment (development)
  if (process.env.SMARTSPECTRA_API_KEY) return process.env.SMARTSPECTRA_API_KEY.trim();
  // 2. the key baked in at build time (the double-click build)
  if (BAKED_API_KEY) return BAKED_API_KEY.trim();
  try {
    const configPath = join(app.getPath('userData'), 'config.json');
    if (existsSync(configPath)) {
      const parsed = JSON.parse(readFileSync(configPath, 'utf8'));
      if (typeof parsed.apiKey === 'string' && parsed.apiKey.length > 0) return parsed.apiKey.trim();
    }
  } catch {
    // A broken config file just means "no key", which the UI already explains.
  }
  return null;
}

function pushSnapshot() {
  lastSnapshot = session.snapshot();
  window?.webContents.send('session:update', lastSnapshot);
}

async function stopSource() {
  if (snapshotTimer) {
    clearInterval(snapshotTimer);
    snapshotTimer = null;
  }
  if (source) {
    try {
      await source.stop();
    } catch (error) {
      lastError = error.message;
    }
    source = null;
  }
}

function summariseSession() {
  const snapshot = session.snapshot();
  if (snapshot.state === 'idle' || snapshot.breakCount === 0) return null;
  return {
    endedAt: new Date().toISOString(),
    minutes: Math.round(snapshot.elapsedMs / 60000),
    baselineBreathingRate: snapshot.baseline?.breathingRate ?? null,
    breaks: snapshot.breaks,
    breakCount: snapshot.breakCount,
    recovered: snapshot.breaks.filter((entry) => entry.verdict === 'recovered').length,
  };
}

async function startSession({ mode = 'camera', videoPath = null } = {}) {
  await stopSource();
  lastError = null;

  const apiKey = readApiKey();
  if (!apiKey) {
    lastError = 'No SmartSpectra API key. Set SMARTSPECTRA_API_KEY or add {"apiKey": "..."} to config.json in the app data folder.';
    window?.webContents.send('session:error', lastError);
    return { started: false, error: lastError };
  }

  session = createSession();
  session.start(Date.now());
  pushSnapshot();

  try {
    source = createSdkSource({
      apiKey,
      mode,
      videoPath,
      onFrame: (frame) => {
        // SDK timestamps are capture time; anchor them to the session start.
        const anchored = { ...frame, t: Date.now() };
        session.pushFrame(anchored);
      },
      onValidation: (status) => {
        window?.webContents.send('session:validation', status);
      },
      onError: (error) => {
        lastError = error.message;
        window?.webContents.send('session:error', error.message);
      },
    });

    if (mode === 'camera') {
      const readiness = await source.readiness();
      if (readiness.verdict === 'blocked') {
        lastError = readiness.reason || 'The camera is not ready';
        window?.webContents.send('session:error', lastError);
      }
    }

    await source.start();
  } catch (error) {
    lastError = error.message;
    window?.webContents.send('session:error', error.message);
    await stopSource();
    session.stop(Date.now());
    pushSnapshot();
    return { started: false, error: lastError };
  }

  snapshotTimer = setInterval(() => {
    if (source && !source.running) {
      // The file ended: wrap the session up.
      session.stop(Date.now());
      stopSource().then(() => {
        const record = summariseSession();
        if (record) store?.saveSession(record);
        pushSnapshot();
      });
      return;
    }
    pushSnapshot();
  }, 250);

  return { started: true };
}

async function stopSession() {
  session.stop(Date.now());
  await stopSource();
  const record = summariseSession();
  if (record) store?.saveSession(record);
  pushSnapshot();
  return { stopped: true };
}

function createWindow() {
  window = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#0a1018',
    title: 'Second Wind',
    webPreferences: {
      preload: join(import.meta.dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  window.loadFile(join(import.meta.dirname, '../renderer/index.html'));
  window.on('closed', () => {
    window = null;
  });
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null); // no menu bar: this is a single-purpose window
  store = createStore(app.getPath('userData'));

  ipcMain.handle('app:info', () => ({
    apiKeyPresent: Boolean(readApiKey()),
    lastSnapshot,
    settings: store.load().settings,
    sessions: store.listSessions(5),
    lastError,
  }));

  ipcMain.handle('session:start', (_event, options) => startSession(options ?? {}));
  ipcMain.handle('session:stop', () => stopSession());
  ipcMain.handle('session:skip', () => {
    session.skipBreak(Date.now());
    pushSnapshot();
    return { skipped: true };
  });
  ipcMain.handle('dialog:file', async () => {
    const result = await dialog.showOpenDialog(window, {
      title: 'Choose a recorded session',
      properties: ['openFile'],
      filters: [{ name: 'Video', extensions: ['mp4', 'mov', 'mkv', 'webm', 'avi'] }],
    });
    return result.canceled ? null : result.filePaths[0];
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', async () => {
  await stopSource();
  if (process.platform !== 'darwin') app.quit();
});
