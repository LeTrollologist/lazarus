import test from 'node:test';
import assert from 'node:assert/strict';

import {compactHtml} from '../src/utilities/html';

test('removes source newlines and indentation', () => {
  const input = '<div>\n  <p>\n    Hello\n  </p>\n</div>';
  const output = compactHtml(input);

  assert.equal(output.includes('\n'), false);
  assert.match(output, /^<div> <p> Hello <\/p> <\/div>$/);
});

test('keeps explicit line breaks', () => {
  const output = compactHtml('<p>one<br>two</p>');

  assert.equal(output, '<p>one<br>two</p>');
});

test('joins wrapped text with a single space', () => {
  assert.equal(compactHtml('<p>Hello\nworld</p>'), '<p>Hello world</p>');
});

test('collapses the newline inside a link label', () => {
  const input = '<a href="#" style="padding:10px">\n  ENTER THE NORMANDY\n</a>';
  const output = compactHtml(input);

  assert.equal(output, '<a href="#" style="padding:10px"> ENTER THE NORMANDY </a>');
});

test('collapses runs of spaces and tabs', () => {
  assert.equal(compactHtml('<p>a\t\t  b</p>'), '<p>a b</p>');
});

test('trims the ends', () => {
  assert.equal(compactHtml('\n  <p>hi</p>  \n'), '<p>hi</p>');
});
