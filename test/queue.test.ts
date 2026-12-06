import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import messages from '../src/services/messages';

test('restores a queued nation with its template and persists clears', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lazarus-queue-'));
  const file = join(dir, 'queue.json');

  writeFileSync(file, JSON.stringify([{
    nation: {nation_id: 42, nation: 'Marrow', leader: 'Vex'},
    timeQueued: 123456,
    attempts: 0,
    nextAttemptAt: 0,
    templateId: 'rm2',
  }]));

  messages.initQueue(dir);

  const queue = messages.queueSnapshot();
  assert.equal(queue.length, 1);
  assert.equal(queue[0].nation, 'Marrow');
  assert.equal(queue[0].templateId, 'rm2');
  assert.equal(queue[0].templateName, 'Recruitment 2');

  assert.equal(messages.clearQueue(), 1);
  assert.equal(messages.queueSize, 0);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), []);
});
