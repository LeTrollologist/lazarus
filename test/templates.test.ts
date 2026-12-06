import test from 'node:test';
import assert from 'node:assert/strict';

import {MessageTemplate} from '../src/interfaces/types';
import {createDefaultTemplates, normalizeTemplates} from '../src/config/defaults';
import {
  chooseTemplateIndex,
  readinessText,
  templateIssues,
  templatesReady,
} from '../src/utilities/templates';

function template(overrides: Partial<MessageTemplate> = {}): MessageTemplate {
  return {
    id: 'rm1',
    name: 'Recruitment 1',
    subject: 'Hello',
    html: '<p>Hi</p>',
    weight: 1,
    ...overrides,
  };
}

test('even rotation cycles through slots in order', () => {
  const slots = [template(), template({id: 'rm2'}), template({id: 'rm3'})];

  assert.equal(chooseTemplateIndex(slots, 'even', 0), 0);
  assert.equal(chooseTemplateIndex(slots, 'even', 1), 1);
  assert.equal(chooseTemplateIndex(slots, 'even', 2), 2);
  assert.equal(chooseTemplateIndex(slots, 'even', 3), 0);
});

test('weighted rotation respects weights', () => {
  const slots = [
    template({weight: 5}),
    template({id: 'rm2', weight: 3}),
    template({id: 'rm3', weight: 2}),
  ];

  assert.equal(chooseTemplateIndex(slots, 'weighted', 0, () => 0), 0);
  assert.equal(chooseTemplateIndex(slots, 'weighted', 0, () => 0.5), 1);
  assert.equal(chooseTemplateIndex(slots, 'weighted', 0, () => 0.99), 2);
});

test('detects locks, placeholders, and empty fields', () => {
  const locked = template({
    html: '<lock data-lock="1">Read me</lock><p>Hi</p>',
  });
  const placeholder = template({html: '<p>REPLACE_WITH_INVITE</p>'});
  const empty = template({subject: '  '});

  assert.equal(templateIssues(locked).some((issue) => issue.includes('lock')), true);
  assert.equal(templateIssues(placeholder).includes('invite placeholder'), true);
  assert.equal(templateIssues(empty).includes('empty subject'), true);
  assert.equal(templatesReady([template(), template({id: 'rm2'})]), true);
  assert.equal(templatesReady([locked]), false);
  assert.match(readinessText([locked]), /Recruitment 1: 1 lock/);
});

test('normalizes three slots and upgrades missing fields', () => {
  const slots = normalizeTemplates([
    {name: 'A', subject: 'S1', html: '<p>1</p>', weight: 500},
  ], 'fallback subject', '<p>fallback</p>');

  assert.equal(slots.length, 3);
  assert.equal(slots[0].id, 'rm1');
  assert.equal(slots[0].name, 'A');
  assert.equal(slots[0].weight, 100);
  assert.equal(slots[1].name, 'Recruitment 2');
  assert.equal(slots[1].subject, 'fallback subject');
  assert.equal(slots[1].html, '<p>fallback</p>');
  assert.equal(slots[2].weight, 1);
});

test('default templates start locked', () => {
  const templates = createDefaultTemplates();

  assert.equal(templates.length, 3);
  assert.equal(templates.every((entry) => !templatesReady([entry])), true);
});
