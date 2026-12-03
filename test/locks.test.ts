import test from 'node:test';
import assert from 'node:assert/strict';

import {countLocks, hasPlaceholders, lockSummary, stripLocks} from '../src/utilities/locks';
import {DEFAULT_MESSAGE_HTML} from '../src/config/defaults';

const TEMPLATE =
  '<p>before</p><lock data-lock="One · Intro">secret</lock><p>middle</p>' +
  '<lock data-lock="Two · Link">more</lock><p>after</p>';

test('counts locks across fragments', () => {
  assert.equal(countLocks(TEMPLATE), 2);
  assert.equal(countLocks(TEMPLATE, '<lock>third</lock>'), 3);
  assert.equal(countLocks('no locks'), 0);
});

test('strips paired lock blocks and leaves the message', () => {
  assert.equal(stripLocks(TEMPLATE), '<p>before</p><p>middle</p><p>after</p>');
});

test('strips a stray lock tag', () => {
  assert.equal(stripLocks('<p>a</p><lock data-lock="x"><p>b</p>'), '<p>a</p><p>b</p>');
  assert.equal(stripLocks('<p>a</p><lock/><p>b</p>'), '<p>a</p><p>b</p>');
});

test('summarises labels and falls back to an index', () => {
  assert.deepEqual(lockSummary(TEMPLATE), {
    count: 2,
    labels: ['One · Intro', 'Two · Link'],
  });

  assert.deepEqual(lockSummary(TEMPLATE, '<lock>third</lock>').labels, [
    'One · Intro',
    'Two · Link',
    'Lock 3',
  ]);
});

test('detects placeholders outside locks only', () => {
  assert.equal(hasPlaceholders('<lock>REPLACE_WITH_INVITE</lock><p>ok</p>'), false);
  assert.equal(hasPlaceholders('<a href="https://discord.gg/REPLACE_WITH_INVITE">join</a>'), true);
  assert.equal(hasPlaceholders('<p>REPLACE_ME</p>'), true);
  assert.equal(hasPlaceholders('<p>ready</p>'), false);
});

test('a plain message has no locks', () => {
  assert.equal(countLocks('<p>hello</p>'), 0);
  assert.deepEqual(lockSummary('<p>hello</p>'), {count: 0, labels: []});
});

test('the default template ships four locks above the message', () => {
  assert.equal(countLocks(DEFAULT_MESSAGE_HTML), 4);
  assert.ok(
      DEFAULT_MESSAGE_HTML.lastIndexOf('<lock') <
      DEFAULT_MESSAGE_HTML.indexOf('background:#080b10'),
      'every lock should appear before the message card',
  );
  assert.match(DEFAULT_MESSAGE_HTML, /REPLACE_WITH_INVITE/);
  assert.match(stripLocks(DEFAULT_MESSAGE_HTML), /unaffiliated with Electronic Arts or BioWare/i);
});
