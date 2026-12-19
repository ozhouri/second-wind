/**
 * Local storage. A single JSON file under the app's user-data directory.
 *
 * Nothing leaves the machine: no sync, no telemetry, no analytics. The file
 * holds session summaries only - counts, averages and verdicts - never video,
 * never frames, and never anything that identifies a face.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const emptyData = () => ({ version: 1, settings: { breaksEnabled: true }, sessions: [] });

export function createStore(baseDir) {
  const file = join(baseDir, 'second-wind.json');

  const read = () => {
    try {
      if (!existsSync(file)) return emptyData();
      const parsed = JSON.parse(readFileSync(file, 'utf8'));
      return {
        version: 1,
        settings: { breaksEnabled: true, ...(parsed.settings ?? {}) },
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      };
    } catch {
      return emptyData();
    }
  };

  const write = (data) => {
    mkdirSync(baseDir, { recursive: true });
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    renameSync(tmp, file); // atomic-ish: a crash never leaves half a file
  };

  return {
    get path() {
      return file;
    },

    load: read,

    saveSettings(patch) {
      const data = read();
      data.settings = { ...data.settings, ...patch };
      write(data);
      return data.settings;
    },

    saveSession(record) {
      const data = read();
      data.sessions.push(record);
      data.sessions = data.sessions.slice(-100);
      write(data);
      return record;
    },

    listSessions(limit = 10) {
      return read().sessions.slice(-limit).reverse();
    },
  };
}
