import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs/promises';
import { JobQueue } from '../src/server/queue/inMemoryQueue.js';
import { RobloxForbiddenError } from '../src/server/services/robloxService.js';

test('JobQueue pauses on 403 Forbidden and auto-resumes once credentials are valid again', async () => {
  let uploadCalls = 0;
  let processCalls = 0;
  let credentialChecks = 0;

  const queue = new JobQueue(1, {
    autoResumeIntervalMs: 30,
    processAudioTrack: async ({ outputPath }) => {
      processCalls++;
      await fs.writeFile(outputPath, 'dummy-audio');
      return { outputPath };
    },
    uploadAudioAsset: async () => {
      uploadCalls++;
      if (uploadCalls === 1) {
        throw new RobloxForbiddenError(
          'Roblox Upload Gagal: Forbidden (Akun/API Key tidak memiliki izin menulis aset untuk Creator ID ini)'
        );
      }
      return {
        assetId: '999888777',
        assetUrl: 'https://create.roblox.com/dashboard/creations/marketplace/999888777/configure',
        moderationState: 'MODERATION_STATE_APPROVED'
      };
    },
    validateRobloxCredentials: async () => {
      credentialChecks++;
      if (credentialChecks < 2) {
        return { isValid: false, reason: 'Still suspended' };
      }
      return { isValid: true, reason: 'Active again' };
    }
  });

  const events: string[] = [];

  const job = queue.createJob({
    id: 'test-pause-resume-1',
    type: 'track',
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    metadata: {
      isDemo: false,
      type: 'track',
      title: 'Test Track',
      totalEntries: 1,
      entries: [
        {
          id: 'track-1',
          title: 'Test Song',
          durationSec: 120
        }
      ]
    },
    settings: { format: 'mp3', quality: '320', cleanerMode: 'Advanced', pitch: 0 },
    targetAction: 'roblox',
    robloxConfig: { apiKey: 'dummy-key', creatorId: '12345', creatorType: 'user' }
  });


  const originalBroadcast = queue.broadcastJobEvent.bind(queue);
  queue.broadcastJobEvent = (j, payload) => {
    if (payload.event) events.push(payload.event);
    originalBroadcast(j, payload);
  };


  await new Promise<void>((resolve, reject) => {
    const deadline = setTimeout(() => reject(new Error(`Timed out, status=${job.status}`)), 5000);
    const interval = setInterval(() => {
      if (['completed', 'failed', 'cancelled'].includes(job.status)) {
        clearInterval(interval);
        clearTimeout(deadline);
        resolve();
      }
    }, 20);
  });

  assert.equal(job.status, 'completed');
  assert.equal(job.completedTracks, 1);
  assert.equal(job.failedTracks, 0);
  assert.equal(job.tracks[0].robloxAssetId, '999888777');
  assert.equal(processCalls, 1, 'Should not re-download/re-convert audio after pause');
  assert.equal(uploadCalls, 2, 'Should retry upload after auto-resume');
  assert.ok(credentialChecks >= 2, 'Should poll credentials before resuming');
  assert.ok(events.includes('paused'), 'Should broadcast paused event');
  assert.ok(events.includes('resumed'), 'Should broadcast resumed event');
});

test('JobQueue can cancel a paused job cleanly', async () => {
  const queue = new JobQueue(1, {
    autoResumeIntervalMs: 5000,
    processAudioTrack: async ({ outputPath }) => {
      await fs.writeFile(outputPath, 'dummy-audio');
      return { outputPath };
    },
    uploadAudioAsset: async () => {
      throw new RobloxForbiddenError('Roblox Upload Gagal: Forbidden');
    },
    validateRobloxCredentials: async () => ({ isValid: false, reason: 'Suspended' })
  });

  const job = queue.createJob({
    id: 'test-pause-cancel-1',
    type: 'track',
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    metadata: {
      isDemo: false,
      type: 'track',
      title: 'Test Cancel Track',
      totalEntries: 1,
      entries: [{ id: 'track-1', title: 'Test Song', durationSec: 120 }]
    },
    settings: { format: 'mp3', quality: '320', cleanerMode: 'Advanced', pitch: 0 },
    targetAction: 'roblox',
    robloxConfig: { apiKey: 'dummy-key', creatorId: '12345', creatorType: 'user' }
  });

  await new Promise<void>((resolve, reject) => {
    const deadline = setTimeout(() => reject(new Error('Timed out waiting for pause')), 3000);
    const interval = setInterval(() => {
      if (job.status === 'paused') {
        clearInterval(interval);
        clearTimeout(deadline);
        resolve();
      }
    }, 15);
  });

  assert.equal(queue.cancelJob(job.id), true);
  assert.equal(job.status, 'cancelled');
});
