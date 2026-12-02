import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDurationInput } from '../src/utils/durationParser.js';

test('parseDurationInput parses seconds, mm:ss, hh:mm:ss, empty, and invalid values', () => {
  assert.equal(parseDurationInput(''), null);
  assert.equal(parseDurationInput('   '), null);
  assert.equal(parseDurationInput('90'), 90);
  assert.equal(parseDurationInput('120.5'), 120.5);
  assert.equal(parseDurationInput('1:30'), 90);
  assert.equal(parseDurationInput('0:45'), 45);
  assert.equal(parseDurationInput('1:02:30'), 3750);

  assert.ok(Number.isNaN(parseDurationInput('-10')));
  assert.ok(Number.isNaN(parseDurationInput('abc')));
  assert.ok(Number.isNaN(parseDurationInput('1:2:3:4')));
});
