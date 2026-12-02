import test from 'node:test';
import assert from 'node:assert/strict';

import {customizeMessage, findTokens} from '../src/utilities/templating';

const context = {allianceName: 'Cerberus', allianceId: '15788'};

test('replaces every supported token', () => {
  const template = String.raw`\(nation) is led by \(leader) of \(alliance): \(alliance_url)`;
  const output = customizeMessage(template, {nation_id: 1, nation: 'Marrow', leader: 'Vex'}, context);

  assert.equal(
      output,
      'Marrow is led by Vex of Cerberus: https://politicsandwar.com/alliance/id=15788',
  );
});

test('replaces repeated tokens', () => {
  const template = String.raw`\(nation) / \(nation) / \(nation)`;
  const output = customizeMessage(template, {nation_id: 1, nation: 'Marrow', leader: 'Vex'}, context);

  assert.equal(output, 'Marrow / Marrow / Marrow');
});

test('leaves unknown tokens intact', () => {
  const output = customizeMessage(String.raw`\(nation) \(colour)`, {nation_id: 1, nation: 'Marrow', leader: 'Vex'}, context);

  assert.equal(output, 'Marrow \\(colour)');
});

test('replacement values are treated literally', () => {
  const output = customizeMessage(String.raw`\(nation)`, {nation_id: 1, nation: 'A$&B\\C', leader: 'Vex'}, context);

  assert.equal(output, 'A$&B\\C');
});

test('falls back to the rankings when no alliance id is configured', () => {
  const output = customizeMessage(String.raw`\(alliance_url)`, {nation_id: 1, nation: 'Marrow', leader: 'Vex'}, {
    allianceName: 'Cerberus',
    allianceId: '',
  });

  assert.equal(output, 'https://politicsandwar.com/alliance/rankings/');
});

test('findTokens reports only tokens in use', () => {
  assert.deepEqual(findTokens(String.raw`\(nation) and \(alliance)`), ['nation', 'alliance']);
  assert.deepEqual(findTokens('no tokens here'), []);
});
