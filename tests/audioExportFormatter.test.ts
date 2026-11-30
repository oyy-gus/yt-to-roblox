import test from 'node:test';
import assert from 'node:assert/strict';
import { formatAudioExportList } from '../src/utils/audioExportFormatter.js';

test('formatAudioExportList formats entries with unquoted keys and = operator', () => {
  const output = formatAudioExportList([
    {
      title: 'DJ - Terbelah jadi Dua',
      sound_id: '113986082647781',
      speed: 0.667,
    },
  ]);

  assert.equal(
    output,
    `[
  {
    title = "DJ - Terbelah jadi Dua",
    sound_id = "113986082647781",
    speed = 0.667
  }
]`
  );
});

test('formatAudioExportList omits speed when undefined and handles empty arrays', () => {
  assert.equal(formatAudioExportList([]), '[]');

  const output = formatAudioExportList([
    { title: 'Song "A"', sound_id: '12345' },
    { title: 'Song B', sound_id: '67890', speed: 0.8 },
  ]);

  assert.equal(
    output,
    `[
  {
    title = "Song \\"A\\"",
    sound_id = "12345"
  },
  {
    title = "Song B",
    sound_id = "67890",
    speed = 0.8
  }
]`
  );
});
