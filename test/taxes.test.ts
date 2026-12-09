import test from 'node:test';
import assert from 'node:assert/strict';

import {
  aggregateTaxRecords,
  classifyTaxKind,
  RESOURCES,
  TaxRecord,
} from '../src/services/taxes';

function resources(overrides: Partial<Record<(typeof RESOURCES)[number], number>> = {}) {
  return Object.fromEntries(RESOURCES.map((resource) => [resource, overrides[resource] ?? 0])) as
    TaxRecord['resources'];
}

function record(overrides: Partial<TaxRecord> = {}): TaxRecord {
  const timestamp = overrides.timestamp ?? Date.UTC(2026, 11, 1, 12);

  return {
    id: '1',
    date: new Date(timestamp).toISOString(),
    timestamp,
    senderId: '100',
    senderName: 'Marrow',
    leaderName: 'Vex',
    note: '#deposit',
    taxId: '0',
    kind: 'deposit',
    resources: resources({money: 100}),
    ...overrides,
  };
}

test('classifies tax ids, tax notes, deposits, and other bank records', () => {
  assert.equal(classifyTaxKind('12', ''), 'tax');
  assert.equal(classifyTaxKind('0', '#tax'), 'tax');
  assert.equal(classifyTaxKind('0', '#Deposit'), 'deposit');
  assert.equal(classifyTaxKind('0', '#ignore'), 'other');
});

test('aggregates cash, resources, members, and days', () => {
  const records = [
    record({id: '1', resources: resources({money: 100, food: 50})}),
    record({
      id: '2',
      timestamp: Date.UTC(2026, 11, 2, 12),
      resources: resources({money: 200, coal: 10}),
      kind: 'tax',
      taxId: '3',
      note: '',
    }),
    record({
      id: '3',
      senderId: '200',
      senderName: 'Seido',
      resources: resources({money: 50}),
      kind: 'other',
      note: '#ignore',
    }),
  ];

  const result = aggregateTaxRecords(records);

  assert.equal(result.summary.count, 3);
  assert.equal(result.summary.members, 2);
  assert.equal(result.summary.cash, 350);
  assert.equal(result.summary.taxes, 1);
  assert.equal(result.summary.deposits, 1);
  assert.equal(result.summary.other, 1);
  assert.equal(result.summary.resources.food, 50);
  assert.equal(result.byMember[0].name, 'Marrow');
  assert.equal(result.byMember[0].count, 2);
  assert.equal(result.byMember[0].cash, 300);
  assert.equal(result.byDay.length, 2);
  assert.equal(result.byDay[0].cash, 150);
  assert.equal(result.byDay[1].cash, 200);
});
