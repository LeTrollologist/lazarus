import test from 'node:test';
import assert from 'node:assert/strict';

import {SUBJECT_LIMIT} from '../src/config/defaults';
import {
  clampSubject,
  isDefinitiveRejection,
  isUnsentNetworkFailure,
  parseMessageResponse,
  rejectionReason,
} from '../src/services/messages';
import messages from '../src/services/messages';
import state from '../src/services/state';

test('leaves a compliant subject untouched', () => {
  assert.equal(clampSubject('CERBERUS // New file: Marrow'), 'CERBERUS // New file: Marrow');
});

test('collapses whitespace before measuring', () => {
  assert.equal(clampSubject('  A   file \n on   Marrow  '), 'A file on Marrow');
});

test('trims an over-long subject to the P&W limit', () => {
  const long = 'CERBERUS NETWORK // A file has been opened on Drakonia';
  const clamped = clampSubject(long);

  assert.ok(clamped.length <= SUBJECT_LIMIT);
  assert.ok(clamped.endsWith('…'));
  assert.ok(!clamped.includes('Drakonia'));
});

test('trims at a word boundary when one is close enough', () => {
  const clamped = clampSubject('CERBERUS NETWORK // A file has been opened on Drakonia');

  assert.equal(clamped, 'CERBERUS NETWORK // A file has been opened on…');
});

test('reads a string rejection reason', () => {
  assert.equal(rejectionReason({general_message: 'Invalid API key.'}), 'Invalid API key.');
});

test('flattens the array form P&W actually returns', () => {
  assert.equal(
      rejectionReason({general_message: [
        'The recipient does not exist.',
        'The subject line cannot be longer than 50 characters.',
      ]}),
      'The recipient does not exist.; The subject line cannot be longer than 50 characters.',
  );
});

test('falls back to message and error aliases', () => {
  assert.equal(rejectionReason({message: 'Nope.'}), 'Nope.');
  assert.equal(rejectionReason({error: 'Broken.'}), 'Broken.');
});

test('returns null when no reason is present', () => {
  assert.equal(rejectionReason({general_message: []}), null);
  assert.equal(rejectionReason({}), null);
  assert.equal(rejectionReason(null), null);
});

test('parses a success flag', () => {
  const body = parseMessageResponse({success: true, recipient: '245118', subject: 'New file'}, '');

  assert.equal(body.success, true);
});

test('parses a JSON text body when superagent did not', () => {
  const body = parseMessageResponse(undefined, '{"success":false,"general_message":["Invalid API key."]}');

  assert.equal(body.success, false);
  assert.equal(rejectionReason(body), 'Invalid API key.');
});

test('treats a reported rejection as definitive', () => {
  const body = parseMessageResponse({success: false, general_message: ['Invalid API key.']}, '');

  assert.equal(isDefinitiveRejection(body), true);
});

test('treats an unreadable response as ambiguous', () => {
  const body = parseMessageResponse(undefined, '<html>bad gateway</html>');

  assert.equal(body.unreadable, true);
  assert.equal(isDefinitiveRejection(body), false);
});

test('never treats success as a rejection', () => {
  assert.equal(isDefinitiveRejection({success: true}), false);
});

test('refuses to send while the template is locked', async () => {
  const saved = state.config;
  state.config = {
    ...saved,
    apiKey: 'test-key',
    messageHTML: '<lock data-lock="hold">stop</lock><p>hi</p>',
  };

  try {
    const result = await messages.sendMessage({nation_id: 1, nation: 'X', leader: 'Y'});

    assert.equal(result.ok, false);
    assert.match(result.error ?? '', /locked/i);
  } finally {
    state.config = saved;
  }
});

test('refuses to send with an invite placeholder', async () => {
  const saved = state.config;
  state.config = {
    ...saved,
    apiKey: 'test-key',
    messageHTML: '<a href="https://discord.gg/REPLACE_WITH_INVITE">join</a>',
  };

  try {
    const result = await messages.sendMessage({nation_id: 1, nation: 'X', leader: 'Y'});

    assert.equal(result.ok, false);
    assert.match(result.error ?? '', /REPLACE_WITH_INVITE/);
  } finally {
    state.config = saved;
  }
});

test('classifies DNS and connect failures as unsent', () => {
  assert.equal(isUnsentNetworkFailure({code: 'ENOTFOUND'}), true);
  assert.equal(isUnsentNetworkFailure({code: 'EAI_AGAIN'}), true);
  assert.equal(isUnsentNetworkFailure({code: 'ECONNREFUSED'}), true);
  assert.equal(isUnsentNetworkFailure({code: 'EHOSTUNREACH'}), true);
  assert.equal(isUnsentNetworkFailure({code: 'ETIMEDOUT'}), false);
  assert.equal(isUnsentNetworkFailure({code: 'ECONNRESET'}), false);
  assert.equal(isUnsentNetworkFailure(new Error('boom')), false);
  assert.equal(isUnsentNetworkFailure(null), false);
});
