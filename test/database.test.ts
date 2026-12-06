import test, {before} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import database from '../src/services/database';

const HOUR = 60 * 60 * 1000;

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lazarus-db-'));
  await database.init(dir);
});

test('starts a cooldown after a message is recorded', async () => {
  await database.recordMessagedNation(5001);

  assert.equal(await database.wasNationMessagedRecently(5001, 60 * HOUR), true);
  assert.equal(await database.wasNationMessagedRecently(9999, 60 * HOUR), false);
});

test('respects a message older than the cooldown window', async () => {
  await database.recordMessagedNation(5002, Date.now() - 2 * HOUR);

  assert.equal(await database.wasNationMessagedRecently(5002, 1 * HOUR), false);
  assert.equal(await database.wasNationMessagedRecently(5002, 3 * HOUR), true);
});

test('counts and prunes recruitment history', async () => {
  await database.recordMessagedNation(5003, Date.now());
  await database.recordMessagedNation(5004, Date.now() - 100 * HOUR);

  const lastDay = await database.countMessagedSince(Date.now() - 24 * HOUR);
  assert.ok(lastDay >= 1);

  const removed = await database.pruneHistory(48 * HOUR);
  assert.ok(removed >= 1);
  assert.equal(await database.wasNationMessagedRecently(5004, 1000 * HOUR), false);
});

test('clears a reserved cooldown', async () => {
  await database.recordMessagedNation(5005);

  assert.equal(await database.wasNationMessagedRecently(5005, HOUR), true);

  await database.clearMessagedNation(5005);

  assert.equal(await database.wasNationMessagedRecently(5005, HOUR), false);
});

test('persists campaigns and read counts', async () => {
  const created = await database.saveCampaign({
    name: 'unit-test',
    createdTime: Date.now(),
    sentCount: 0,
    messagePixel: {id: 'pixel-abc', readCount: 0, readHistory: []},
    links: [{id: 'link-abc', url: 'https://example.com', readCount: 0, readHistory: []}],
  });

  assert.equal(created, undefined);

  const campaign = await database.getCampaign('unit-test');
  assert.ok(campaign);

  await database.recordPixelRead(campaign!, 'pixel-abc', 1234);
  const updated = await database.getCampaign('unit-test');

  assert.equal(updated?.messagePixel.readCount, 1);
  assert.deepEqual(updated?.messagePixel.readHistory, [1234]);
});
