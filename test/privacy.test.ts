import test from 'node:test';
import assert from 'node:assert/strict';

import state from '../src/services/state';

test('telemetry requires enabled + behindProxy + a public base URL', () => {
  const saved = state.config;

  state.config = {
    ...saved,
    analyticsEnabled: true,
    behindProxy: true,
    publicBaseUrl: 'https://relay.example.com',
  };
  assert.equal(state.telemetryActive(), true);

  state.config = {...state.config, behindProxy: false};
  assert.equal(state.telemetryActive(), false);

  state.config = {
    ...state.config,
    behindProxy: true,
    publicBaseUrl: 'http://localhost:8055',
  };
  assert.equal(state.telemetryActive(), false);

  state.config = {
    ...state.config,
    publicBaseUrl: 'https://relay.example.com',
    analyticsEnabled: false,
  };
  assert.equal(state.telemetryActive(), false);

  state.config = saved;
});

test('warnings explain a missing proxy declaration', () => {
  const saved = state.config;

  state.config = {
    ...saved,
    analyticsEnabled: true,
    behindProxy: false,
    publicBaseUrl: 'https://relay.example.com',
  };

  try {
    assert.ok(state.warnings().some((warning) => /behind a proxy/i.test(warning)));
  } finally {
    state.config = saved;
  }
});
