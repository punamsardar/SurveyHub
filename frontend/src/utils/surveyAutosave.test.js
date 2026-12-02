import test from 'node:test';
import assert from 'node:assert/strict';
import { createSurveyAutosaver } from './surveyAutosave.js';

test('autosaver debounces rapid edits and persists only the newest snapshot', async () => {
  const saved = [];
  const autosaver = createSurveyAutosaver({
    delay: 10,
    save: async (payload) => {
      saved.push(payload.title);
      return { revision: saved.length };
    }
  });

  autosaver.schedule({ title: 'First' });
  autosaver.schedule({ title: 'Latest' });
  await new Promise((resolve) => setTimeout(resolve, 30));

  assert.deepEqual(saved, ['Latest']);
  autosaver.dispose();
});

test('autosaver serializes writes so an older request cannot finish last', async () => {
  const saved = [];
  let releaseFirst;
  const firstSave = new Promise((resolve) => { releaseFirst = resolve; });
  const autosaver = createSurveyAutosaver({
    delay: 1000,
    save: async (payload) => {
      saved.push(payload.title);
      if (payload.title === 'First') await firstSave;
      return { revision: saved.length };
    }
  });

  autosaver.schedule({ title: 'First' });
  const firstFlush = autosaver.flush();
  await new Promise((resolve) => setImmediate(resolve));
  autosaver.schedule({ title: 'Latest' });
  releaseFirst();
  await firstFlush;

  assert.deepEqual(saved, ['First', 'Latest']);
  autosaver.dispose();
});

test('autosaver reports failures without discarding its latest snapshot', async () => {
  let attempts = 0;
  const statuses = [];
  const autosaver = createSurveyAutosaver({
    delay: 1000,
    onStatus: (status) => statuses.push(status),
    save: async (payload) => {
      attempts += 1;
      if (attempts === 1) throw new Error('offline');
      return { title: payload.title };
    }
  });

  autosaver.schedule({ title: 'Offline draft' });
  const failed = await autosaver.flush();
  const retried = await autosaver.flush();

  assert.equal(attempts, 2);
  assert.equal(failed.saved, false);
  assert.equal(retried.saved, true);
  assert.ok(statuses.includes('saving'));
  assert.ok(statuses.includes('saved'));
  autosaver.dispose();
});
