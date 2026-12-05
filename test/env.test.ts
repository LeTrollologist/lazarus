import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {loadEnvFile} from '../src/env';

function envDir(content: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'lazarus-env-'));
  writeFileSync(join(dir, '.env'), content);
  return dir;
}

test('parses keys, comments, exports, and quotes', () => {
  const dir = envDir([
    '# comment',
    '',
    'PLAIN=value',
    'export EXPORTED=yes',
    'DOUBLE="two words"',
    "SINGLE='three words'",
    'EMPTY=',
    'SPACED = padded ',
  ].join('\n'));

  const env: NodeJS.ProcessEnv = {};
  assert.equal(loadEnvFile(dir, env), true);
  assert.equal(env.PLAIN, 'value');
  assert.equal(env.EXPORTED, 'yes');
  assert.equal(env.DOUBLE, 'two words');
  assert.equal(env.SINGLE, 'three words');
  assert.equal(env.EMPTY, '');
  assert.equal(env.SPACED, 'padded');
});

test('does not override real environment variables', () => {
  const dir = envDir('DISCORD_TOKEN=from-file\n');
  const env: NodeJS.ProcessEnv = {DISCORD_TOKEN: 'from-shell'};

  loadEnvFile(dir, env);

  assert.equal(env.DISCORD_TOKEN, 'from-shell');
});

test('ignores malformed lines', () => {
  const dir = envDir('not a pair\n9BAD=nope\nGOOD=yes\n');
  const env: NodeJS.ProcessEnv = {};

  loadEnvFile(dir, env);

  assert.equal(env.GOOD, 'yes');
  assert.equal(env['9BAD'], undefined);
  assert.equal(env['not a pair'], undefined);
});

test('returns false when there is no .env', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lazarus-env-'));
  assert.equal(loadEnvFile(dir, {}), false);
});
