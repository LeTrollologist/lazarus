import test, {after, before} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {Server} from 'node:http';
import type {AddressInfo} from 'node:net';

import {createApp} from '../src/api';
import analytics from '../src/services/analytics';
import database from '../src/services/database';
import state from '../src/services/state';

let server: Server;
let base = '';

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lazarus-api-'));
  state.setWorkingDir(dir);
  await database.init(dir);
  state.initState();

  server = createApp().listen(0);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

async function request(path: string, options: RequestInit = {}) {
  const response = await fetch(`${base}${path}`, {
    ...options,
    headers: options.body ? {'Content-Type': 'application/json'} : undefined,
  });

  const text = await response.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }

  return {response, body};
}

test('reports health', async () => {
  const {response, body} = await request('/healthz');

  assert.equal(response.status, 200);
  assert.equal(body.name, 'Lazarus');
});

test('serves the dashboard shell', async () => {
  const {response, body} = await request('/');

  assert.equal(response.status, 200);
  assert.match(String(body), /Lazarus/);
});

test('returns application data for the dashboard', async () => {
  const {response, body} = await request('/api/appData');

  assert.equal(response.status, 200);
  assert.equal(body.isSetup, false);
  assert.deepEqual(body.queue, []);
  assert.equal(body.locks.count, 4);
  assert.equal(body.placeholders, true);
  assert.ok(Array.isArray(body.warnings));
  assert.ok(body.warnings.some((warning: string) => /API key/i.test(warning)));
});

test('rejects a malformed configuration', async () => {
  const {response} = await request('/api/config', {
    method: 'POST',
    body: JSON.stringify({publicBaseUrl: 'not-a-url'}),
  });

  assert.equal(response.status, 400);
});

test('saves configuration and never returns the raw key', async () => {
  const {response} = await request('/api/config', {
    method: 'POST',
    body: JSON.stringify({
      apiKey: 'test-key-98765',
      allianceName: 'Cerberus',
      allianceId: '15788',
      publicBaseUrl: 'https://relay.test',
      messageSubject: String.raw`Subject for \(nation)`,
      messageHTML: String.raw`<p>Hello \(nation)</p>`,
      analyticsEnabled: true,
      behindProxy: true,
      updatePeriodMilliseconds: 180000,
      queueTime: 300000,
    }),
  });

  assert.equal(response.status, 200);

  const {body} = await request('/api/config');
  assert.equal(body.hasApiKey, true);
  assert.equal(body.apiKey, undefined);
  assert.match(body.apiKeyMasked, /8765$/);
  assert.equal(body.allianceId, '15788');
});

test('keeps the stored key when a later save omits it', async () => {
  const {response} = await request('/api/config', {
    method: 'POST',
    body: JSON.stringify({messageSubject: 'Updated subject'}),
  });

  assert.equal(response.status, 200);

  const {body} = await request('/api/config');
  assert.equal(body.hasApiKey, true);
  assert.equal(body.messageSubject, 'Updated subject');
});

test('toggles the relay switch', async () => {
  const {response} = await request('/api/setApplicationState', {
    method: 'POST',
    body: JSON.stringify({applicationOn: true}),
  });

  assert.equal(response.status, 200);

  const {body} = await request('/api/appData');
  assert.equal(body.applicationOn, true);
  assert.equal(body.tracking.enabled, true);
});

test('requires a numeric nation id for test sends', async () => {
  const {response} = await request('/api/sendMessage', {
    method: 'POST',
    body: JSON.stringify({nationID: 'abc'}),
  });

  assert.equal(response.status, 400);
});

test('answers unknown API routes with JSON', async () => {
  const {response, body} = await request('/api/does-not-exist');

  assert.equal(response.status, 404);
  assert.match(body.error, /Unknown API route/);
});

test('instruments messages and records opens and clicks locally', async () => {
  const created = await request('/api/campaigns', {
    method: 'POST',
    body: JSON.stringify({name: 'tracking-test'}),
  });

  assert.equal(created.response.status, 201);

  const html = await analytics.instrumentMessage(
      '<p><a href="https://politicsandwar.com/alliance/id=15788">Read the file</a></p>',
  );

  const linkId = html.match(/\/t\/l\/([a-f0-9]+)/)?.[1];
  const pixelId = html.match(/\/t\/p\/([a-f0-9]+)\.gif/)?.[1];

  assert.ok(linkId, 'message should contain a tracking link');
  assert.ok(pixelId, 'message should contain a tracking pixel');

  const pixel = await fetch(`${base}/t/p/${pixelId}.gif`);
  assert.equal(pixel.status, 200);
  assert.match(pixel.headers.get('content-type') ?? '', /image\/gif/);

  const click = await fetch(`${base}/t/l/${linkId}`, {redirect: 'manual'});
  assert.equal(click.status, 302);
  assert.equal(click.headers.get('location'), 'https://politicsandwar.com/alliance/id=15788');

  const campaigns = await request('/api/campaigns');
  const campaign = campaigns.body.find((entry: {name: string}) => entry.name === 'tracking-test');

  assert.ok(campaign);
  assert.equal(campaign.messagePixel.readCount, 1);
  assert.equal(campaign.links[0].readCount, 1);
  assert.ok(campaign.reads >= 2);
});

test('returns 404 for unknown tracking ids', async () => {
  const pixel = await fetch(`${base}/t/p/deadbeef.gif`);
  const link = await fetch(`${base}/t/l/deadbeef`, {redirect: 'manual'});

  assert.equal(pixel.status, 404);
  assert.equal(link.status, 404);
});
