import test from 'node:test';
import assert from 'node:assert/strict';

import {isEligibleNation, MAX_SCORE, parseGameDate} from '../src/services/nationSearch';
import nationSearch from '../src/services/nationSearch';
import state from '../src/services/state';

const NOW = Date.parse('2026-12-02T12:00:00Z');
const HOUR = 60 * 60 * 1000;

function nation(overrides: Record<string, unknown> = {}) {
  return {
    id: '245118',
    nation_name: 'Marrow',
    leader_name: 'Vex',
    alliance_id: null as string | null,
    alliance_position: null as string | null,
    score: 12.4,
    vmode: 0,
    date: '2026-12-02 09:30:00',
    ...overrides,
  };
}

test('parseGameDate treats bare game timestamps as UTC', () => {
  assert.equal(parseGameDate('2026-12-02 09:30:00'), Date.parse('2026-12-02T09:30:00Z'));
  assert.equal(parseGameDate('2026-12-02T09:30:00Z'), Date.parse('2026-12-02T09:30:00Z'));
  assert.equal(
      parseGameDate('2026-12-02T09:30:00.123456Z'),
      Date.parse('2026-12-02T09:30:00.123Z'),
  );
  assert.equal(parseGameDate(''), null);
  assert.equal(parseGameDate('not a date'), null);
});

test('accepts a fresh, unaligned, non-vacation nation', () => {
  assert.equal(isEligibleNation(nation(), NOW), true);
});

test('accepts alliance_id 0 and "0" as unaligned', () => {
  assert.equal(isEligibleNation(nation({alliance_id: '0'}), NOW), true);
  assert.equal(isEligibleNation(nation({alliance_id: 0}), NOW), true);
});

test('rejects a nation in an alliance', () => {
  assert.equal(isEligibleNation(nation({alliance_id: '4648'}), NOW), false);
});

test('rejects vacation mode, including the string form', () => {
  assert.equal(isEligibleNation(nation({vmode: 1}), NOW), false);
  assert.equal(isEligibleNation(nation({vmode: '1'}), NOW), false);
});

test('rejects nations above the score ceiling', () => {
  assert.equal(isEligibleNation(nation({score: MAX_SCORE + 1}), NOW), false);
});

test('rejects nations founded outside the 24 hour window', () => {
  const old = new Date(NOW - 25 * HOUR).toISOString();
  assert.equal(isEligibleNation(nation({date: old}), NOW), false);
});

test('tolerates small clock skew but not a distant future date', () => {
  const slightlyFuture = new Date(NOW + 60 * 1000).toISOString();
  const farFuture = new Date(NOW + 2 * HOUR).toISOString();

  assert.equal(isEligibleNation(nation({date: slightlyFuture}), NOW), true);
  assert.equal(isEligibleNation(nation({date: farFuture}), NOW), false);
});

test('refuses to sweep while the template is locked', async () => {
  const saved = state.config;
  state.config = {
    ...saved,
    apiKey: 'test-key',
    messageHTML: '<lock data-lock="hold">stop</lock>',
  };

  try {
    const result = await nationSearch.findNewNations({force: true});

    assert.equal(result.ok, false);
    assert.match(result.error ?? '', /locked/i);
  } finally {
    state.config = saved;
  }
});
