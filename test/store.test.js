import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore } from '../src/core/store.js';

const tempDir = () => mkdtempSync(join(tmpdir(), 'second-wind-'));

test('a session survives a write and a read', () => {
  const dir = tempDir();
  try {
    const store = createStore(dir);
    store.saveSession({ startedAt: 1, breaks: 2, verdict: 'recovered' });
    const sessions = createStore(dir).listSessions();
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].breaks, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('settings merge instead of replacing', () => {
  const dir = tempDir();
  try {
    const store = createStore(dir);
    store.saveSettings({ breaksEnabled: false });
    store.saveSettings({ theme: 'dark' });
    const settings = createStore(dir).load().settings;
    assert.equal(settings.breaksEnabled, false);
    assert.equal(settings.theme, 'dark');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a corrupt file falls back to empty instead of crashing', () => {
  const dir = tempDir();
  try {
    writeFileSync(join(dir, 'second-wind.json'), '{not json');
    const store = createStore(dir);
    assert.deepEqual(store.load().sessions, []);
    assert.equal(store.load().settings.breaksEnabled, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('sessions come back newest first', () => {
  const dir = tempDir();
  try {
    const store = createStore(dir);
    store.saveSession({ startedAt: 1 });
    store.saveSession({ startedAt: 2 });
    const sessions = store.listSessions();
    assert.equal(sessions[0].startedAt, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
