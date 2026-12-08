import test from 'node:test';
import assert from 'node:assert/strict';

import {createDefaultConfig, mergeConfig} from '../src/config/defaults';

test('returns defaults for an empty file', () => {
  const config = mergeConfig({});

  assert.equal(config.allianceName, 'Cerberus');
  assert.equal(config.configVersion, 'v2.6');
  assert.equal(config.discordPingsEnabled, true);
  assert.equal(config.templates.length, 3);
  assert.equal(config.multiTemplateEnabled, false);
  assert.equal(config.queueTime, 210_000);
  assert.ok(config.messageHTML.includes('Cerberus'));
});

test('ignores a corrupt payload', () => {
  assert.deepEqual(mergeConfig(null), createDefaultConfig());
  assert.deepEqual(mergeConfig('nonsense'), createDefaultConfig());
});

test('trims the API key and keeps known fields', () => {
  const config = mergeConfig({apiKey: '  abc123  ', allianceName: '  Cerberus  '});

  assert.equal(config.apiKey, 'abc123');
  assert.equal(config.allianceName, 'Cerberus');
});

test('clamps cadence values into a safe range', () => {
  const tooFast = mergeConfig({updatePeriodMilliseconds: 1, queueTime: 1});
  const tooSlow = mergeConfig({updatePeriodMilliseconds: 99_999_999, queueTime: 99_999_999});

  assert.equal(tooFast.updatePeriodMilliseconds, 60_000);
  assert.equal(tooFast.queueTime, 60_000);
  assert.equal(tooSlow.updatePeriodMilliseconds, 3_600_000);
  assert.equal(tooSlow.queueTime, 3_600_000);
});

test('fills in fields missing from an older config', () => {
  const config = mergeConfig({apiKey: 'abc', messageSubject: 'Old subject'});

  assert.equal(config.messageSubject, 'Old subject');
  assert.equal(config.messageHTML, createDefaultConfig().messageHTML);
  assert.equal(config.publicBaseUrl, '');
  assert.equal(config.analyticsEnabled, false);
});

test('only accepts booleans for analytics', () => {
  assert.equal(mergeConfig({analyticsEnabled: true}).analyticsEnabled, true);
  assert.equal(mergeConfig({analyticsEnabled: 'yes'}).analyticsEnabled, false);
});

test('defaults to not being behind a proxy', () => {
  assert.equal(createDefaultConfig().behindProxy, false);
  assert.equal(mergeConfig({behindProxy: true}).behindProxy, true);
  assert.equal(mergeConfig({behindProxy: 'true'}).behindProxy, false);
});

test('only accepts booleans for Discord pings', () => {
  assert.equal(createDefaultConfig().discordPingsEnabled, true);
  assert.equal(mergeConfig({discordPingsEnabled: false}).discordPingsEnabled, false);
  assert.equal(mergeConfig({discordPingsEnabled: 'no'}).discordPingsEnabled, true);
});
