import test from 'node:test';
import assert from 'node:assert/strict';

import {COMMAND_DEFINITIONS} from '../src/discord/bot';

interface Option {
  name: string;
  required?: boolean;
}

test('Discord never sees a required option after an optional one', () => {
  for (const command of COMMAND_DEFINITIONS) {
    const options = (command.options ?? []) as Option[];
    const firstOptional = options.findIndex((option) => option.required !== true);

    if (firstOptional === -1) continue;

    const requiredAfterOptional = options
        .slice(firstOptional)
        .filter((option) => option.required === true);

    assert.equal(
        requiredAfterOptional.length,
        0,
        `${command.name}: required option(s) after optional: ` +
        requiredAfterOptional.map((option) => option.name).join(', '),
    );
  }
});

test('all expected commands are registered', () => {
  assert.deepEqual(
      COMMAND_DEFINITIONS.map((command) => command.name).sort(),
      ['analytics', 'clearqueue', 'editor', 'help', 'pings', 'queue', 'relay', 'settings', 'status', 'sweep', 'templates', 'test'],
  );
});
