import test from 'node:test';
import assert from 'node:assert/strict';

import {pingMention} from '../src/discord/pings';

test('returns a role mention when configured and enabled', () => {
  assert.equal(pingMention('1541111346261659742', true), '<@&1541111346261659742>');
});

test('never mentions when pings are globally off or the role is unset', () => {
  assert.equal(pingMention('123', false), null);
  assert.equal(pingMention('', true), null);
  assert.equal(pingMention(undefined, true), null);
});

test('never mentions for test-only batches', () => {
  assert.equal(pingMention('123', true, true), null);
});
