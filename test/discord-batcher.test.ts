import test from 'node:test';
import assert from 'node:assert/strict';

import {TransmissionBatcher} from '../src/discord/batcher';
import {TransmissionNotice} from '../src/discord/format';

const notice = (nation: string): TransmissionNotice => ({
  ok: true,
  test: false,
  nation,
  leader: 'X',
  nationId: 1,
  time: Date.now(),
});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test('groups a burst into one flush', async () => {
  const batches: TransmissionNotice[][] = [];
  const batcher = new TransmissionBatcher(40, (items) => batches.push(items));

  batcher.add(notice('One'));
  batcher.add(notice('Two'));
  await wait(80);

  assert.equal(batches.length, 1);
  assert.equal(batches[0].length, 2);
});

test('resets the quiet window on each add', async () => {
  const batches: TransmissionNotice[][] = [];
  const batcher = new TransmissionBatcher(60, (items) => batches.push(items));

  batcher.add(notice('One'));
  await wait(40);
  batcher.add(notice('Two'));
  await wait(40);

  assert.equal(batches.length, 0);

  await wait(50);
  assert.equal(batches.length, 1);
});

test('a single send flushes as one item', async () => {
  const batches: TransmissionNotice[][] = [];
  const batcher = new TransmissionBatcher(30, (items) => batches.push(items));

  batcher.add(notice('One'));
  await wait(60);

  assert.equal(batches.length, 1);
  assert.equal(batches[0].length, 1);
});

test('stop discards the pending buffer', async () => {
  const batches: TransmissionNotice[][] = [];
  const batcher = new TransmissionBatcher(50, (items) => batches.push(items));

  batcher.add(notice('One'));
  batcher.stop();
  await wait(80);

  assert.equal(batches.length, 0);
});
