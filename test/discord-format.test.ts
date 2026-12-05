import test from 'node:test';
import assert from 'node:assert/strict';

import {Message} from '../src/interfaces/types';
import {
  failuresText,
  isNotifiable,
  namesText,
  summarize,
  toNotice,
} from '../src/discord/format';

function message(overrides: Partial<Message> = {}): Message {
  return {
    nation: {nation_id: 813610, nation: 'Drakonia', leader: 'Vex'},
    sentTimeMilliseconds: 1_700_000_000_000,
    successful: true,
    ...overrides,
  };
}

test('maps a Message to a notice', () => {
  const notice = toNotice(message({test: true}));

  assert.deepEqual(notice, {
    ok: true,
    test: true,
    nation: 'Drakonia',
    leader: 'Vex',
    nationId: 813610,
    error: undefined,
    time: 1_700_000_000_000,
  });
});

test('notifies on P&W rejections but ignores internal guards', () => {
  const rejection = toNotice(message({successful: false, error: 'The recipient does not exist.'}));
  const cooldown = toNotice(message({successful: false, error: 'Nation was already messaged inside the 60-hour cooldown.'}));
  const locked = toNotice(message({successful: false, error: 'Message template is locked (4 locks); remove the <lock> blocks before sending.'}));

  assert.equal(isNotifiable(rejection), true);
  assert.equal(isNotifiable(cooldown), false);
  assert.equal(isNotifiable(locked), false);
});

test('summarizes successes, failures, tests, and unique names', () => {
  const notices = [
    toNotice(message()),
    toNotice(message({nation: {nation_id: 2, nation: 'Drakonia', leader: 'X'}})),
    toNotice(message({successful: false, error: 'Rejected.', test: true})),
  ];

  assert.deepEqual(summarize(notices), {
    total: 3,
    ok: 2,
    failed: 1,
    tests: 1,
    names: ['Drakonia'],
    failures: [{nation: 'Drakonia', error: 'Rejected.'}],
  });
});

test('truncates long name and failure lists', () => {
  const names = Array.from({length: 10}, (_, index) => `Nation ${index + 1}`);
  const failures = Array.from({length: 7}, (_, index) => ({
    nation: `Nation ${index + 1}`,
    error: 'Rejected.',
  }));

  assert.equal(namesText(names), 'Nation 1, Nation 2, Nation 3, Nation 4, Nation 5, Nation 6, Nation 7, Nation 8 +2 more');
  assert.match(failuresText(failures), /\+2 more$/);
  assert.equal(namesText([]), '—');
  assert.equal(failuresText([]), '—');
});
