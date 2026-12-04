import EventEmitter from 'events';
import path from 'path';
import fs from 'fs/promises';
import type { Response } from 'express';
import { TempStorageManager } from '../storage/tempManager.js';
import { processAudioTrack, parsePitchSetting } from '../utils/ffmpegHelper.js';
import { ZipExportService } from '../services/zipService.js';
import { uploadAudioAsset, validateRobloxCredentials, RobloxForbiddenError } from '../services/robloxService.js';
import { isUnavailableYouTubeTrack } from '../providers/youtubeProvider.js';
import type { Job, JobData, TrackItem } from '../types/index.js';

export interface JobQueueDeps {
  uploadAudioAsset?: typeof uploadAudioAsset;
  validateRobloxCredentials?: typeof validateRobloxCredentials;
  processAudioTrack?: typeof processAudioTrack;
  autoResumeIntervalMs?: number;
}

interface PauseController {
  promise: Promise<void>;
  resolve: () => void;
  timer: NodeJS.Timeout | null;
}

export class JobQueue extends EventEmitter {
  private concurrency: number;
  private activeCount: number;
  private waitingQueue: string[];
  private jobs: Map<string, Job>;
  private pauseControllers: Map<string, PauseController>;
  private deps: Required<JobQueueDeps>;

  constructor(concurrency = 3, deps: JobQueueDeps = {}) {
    super();
    this.concurrency = concurrency;
    this.activeCount = 0;
    this.waitingQueue = [];
    this.jobs = new Map<string, Job>();
    this.pauseControllers = new Map<string, PauseController>();
    this.deps = {
      uploadAudioAsset: deps.uploadAudioAsset || uploadAudioAsset,
      validateRobloxCredentials: deps.validateRobloxCredentials || validateRobloxCredentials,
      processAudioTrack: deps.processAudioTrack || processAudioTrack,
      autoResumeIntervalMs: deps.autoResumeIntervalMs ?? 10000
    };
  }

  createJob(jobData: JobData): Job {
    const { 
      id, 
      type, 
      url, 
      metadata, 
      settings, 
      selectedTrackIds, 
      customMetadata,
      targetAction = 'roblox',
      robloxConfig = null
    } = jobData;

    const rawEntries = metadata.entries || [];
    let entriesToProcess = selectedTrackIds && selectedTrackIds.length > 0
      ? rawEntries.filter(e => selectedTrackIds.includes(e.id))
      : rawEntries;

    if (targetAction === 'roblox') {
      entriesToProcess = entriesToProcess.filter(
        e => !e.isPrivate && !e.isUnavailable && !isUnavailableYouTubeTrack({ title: e.title, url: e.url }) && (!e.durationSec || e.durationSec <= 420)
      );
    }

    const tracks: TrackItem[] = entriesToProcess.map((entry, index) => {
      const rawTitle = (entry.title || 'Untitled').trim();
      const defaultArtist = entry.artist || entry.channel || null;
      const override = (customMetadata && customMetadata[entry.id]) || {};

      const finalTitle = (override.title && String(override.title).trim()) 
        ? String(override.title).trim() 
        : rawTitle;

      const finalArtist = 'byps#@$%';
      const finalComposer = 'byps#@$%';
      const finalAlbum = 'byps#@$%';
      const finalYear = String(new Date().getFullYear());
      const finalGenre = null;

      const finalTrackNumber = (override.trackNumber && String(override.trackNumber).trim()) 
        ? String(override.trackNumber).trim() 
        : (entriesToProcess.length > 1 ? String(index + 1) : null);

      const finalPitch = (override.pitch !== undefined && override.pitch !== '')
        ? override.pitch
        : (settings.pitch !== undefined ? settings.pitch : 0);

      const parsedPitch = parsePitchSetting(finalPitch);
      const isCustomPitch = (override.pitch !== undefined && override.pitch !== '' && String(override.pitch) !== String(settings.pitch || 0));

      const isCustom = !!(
        (override.title && String(override.title).trim() !== rawTitle) ||
        (override.trackNumber && String(override.trackNumber).trim()) ||
        isCustomPitch
      );

      const safeTitle = finalTitle.replace(/[/\\?%*:|"<>]/g, '').trim() || 'Untitled';
      const ext = settings.format === 'original' ? '' : `.${settings.format || 'mp3'}`;
      const indexPrefix = entriesToProcess.length > 1 ? `${String(index + 1).padStart(3, '0')} - ` : '';
      const filename = `${indexPrefix}${safeTitle}${ext}`;

      return {
        id: entry.id,
        originalTitle: entry.title,
        cleanedTitle: finalTitle,
        filename,
        artist: finalArtist,
        composer: finalComposer,
        album: finalAlbum,
        year: finalYear,
        genre: finalGenre,
        trackNumber: finalTrackNumber,
        pitch: finalPitch,
        robloxInfo: parsedPitch.hasModification ? {
          type: parsedPitch.robloxType,
          value: parsedPitch.robloxValue,
          code: parsedPitch.robloxCode,
          label: parsedPitch.label
        } : null,
        robloxAssetId: null,
        robloxAssetUrl: null,
        robloxModeration: null,
        isCustomMetadata: isCustom,
        version: null,
        durationSec: entry.durationSec,
        thumbnail: entry.thumbnail,
        url: entry.url,
        status: 'pending',
        progressPct: 0,
        filepath: null,
        error: null
      };
    });

    const job: Job = {
      id,
      type,
      url,
      title: metadata.title,
      cleanerMode: settings.cleanerMode || 'Advanced',
      format: settings.format || 'mp3',
      quality: settings.quality || '320',
      pitch: (settings.pitch !== undefined && settings.pitch !== null) ? settings.pitch : 0,
      targetAction,
      robloxConfig,
      status: 'queued',
      totalTracks: tracks.length,
      completedTracks: 0,
      failedTracks: 0,
      overallProgressPct: 0,
      tracks,
      zipFilepath: null,
      zipFilename: null,
      createdAt: new Date().toISOString(),
      pauseReason: null,
      pausedAt: null,
      pauseRetryCount: 0,
      sseClients: new Set<Response>()
    };

    this.jobs.set(id, job);
    this.waitingQueue.push(id);
    this._next();

    return job;
  }

  getJob(id: string): Job | undefined {
    return this.jobs.get(id);
  }

  cancelJob(id: string): boolean {
    const job = this.jobs.get(id);
    if (!job) return false;

    if (['queued', 'active', 'paused'].includes(job.status)) {
      job.status = 'cancelled';
      job.pauseReason = null;
      job.pausedAt = null;
      this._releasePauseController(id);
      this.broadcastJobEvent(job, { event: 'cancelled', message: 'Job was cancelled by user' });
      return true;
    }
    return false;
  }

  resumeJob(id: string, isAuto = false): boolean {
    const job = this.jobs.get(id);
    if (!job || job.status !== 'paused') return false;

    job.status = 'active';
    job.pauseReason = null;
    job.pausedAt = null;
    this._releasePauseController(id);
    this.broadcastJobEvent(job, {
      event: 'resumed',
      message: isAuto
        ? 'Akun Roblox kembali aktif! Melanjutkan proses upload...'
        : 'Melanjutkan proses upload...'
    });
    return true;
  }

  private _releasePauseController(jobId: string): void {
    const controller = this.pauseControllers.get(jobId);
    if (!controller) return;
    if (controller.timer) {
      clearInterval(controller.timer);
      controller.timer = null;
    }
    this.pauseControllers.delete(jobId);
    controller.resolve();
  }

  private _pauseJobForForbidden(job: Job, reason?: string): void {
    if (job.status === 'cancelled' || job.status === 'paused') return;

    job.status = 'paused';
    job.pauseReason =
      reason ||
      'Upload dijeda otomatis: Roblox mengembalikan 403 Forbidden (akun kemungkinan terkena moderasi/suspend sementara). Menunggu proses banding selesai...';
    job.pausedAt = new Date().toISOString();
    job.pauseRetryCount = (job.pauseRetryCount || 0) + 1;

    let resolveFn!: () => void;
    const promise = new Promise<void>(resolve => {
      resolveFn = resolve;
    });

    const controller: PauseController = {
      promise,
      resolve: resolveFn,
      timer: null
    };

    let checking = false;
    controller.timer = setInterval(async () => {
      if (job.status !== 'paused' || checking) return;
      if (!job.robloxConfig) {
        this.resumeJob(job.id, true);
        return;
      }

      checking = true;
      try {
        const result = await this.deps.validateRobloxCredentials(job.robloxConfig);
        if (result.isValid && job.status === 'paused') {
          this.resumeJob(job.id, true);
        }
      } catch {
      } finally {
        checking = false;
      }
    }, this.deps.autoResumeIntervalMs);

    if (typeof controller.timer.unref === 'function') {
      controller.timer.unref();
    }

    this.pauseControllers.set(job.id, controller);
    this.broadcastJobEvent(job, { event: 'paused', message: job.pauseReason });
  }

  private _isCancelled(job: Job): boolean {
    return job.status === 'cancelled';
  }

  private async _waitIfPaused(job: Job): Promise<void> {
    while (job.status === 'paused') {
      const controller = this.pauseControllers.get(job.id);
      if (!controller) break;
      await controller.promise;
    }
  }

  addSseClient(jobId: string, res: Response): boolean {
    const job = this.jobs.get(jobId);
    if (!job) return false;

    job.sseClients.add(res);
    res.write(`data: ${JSON.stringify({ type: 'init', job: this.sanitizeJobForSse(job) })}\n\n`);
    return true;
  }

  removeSseClient(jobId: string, res: Response): void {
    const job = this.jobs.get(jobId);
    if (job) {
      job.sseClients.delete(res);
    }
  }

  broadcastJobEvent(job: Job, payload: Record<string, any>): void {
    const data = JSON.stringify({ ...payload, job: this.sanitizeJobForSse(job) });
    for (const client of job.sseClients) {
      try {
        client.write(`data: ${data}\n\n`);
      } catch {
        job.sseClients.delete(client);
      }
    }
  }

  sanitizeJobForSse(job: Job): Record<string, any> {
    return {
      id: job.id,
      type: job.type,
      url: job.url,
      title: job.title,
      cleanerMode: job.cleanerMode,
      format: job.format,
      quality: job.quality,
      status: job.status,
      totalTracks: job.totalTracks,
      completedTracks: job.completedTracks,
      failedTracks: job.failedTracks,
      overallProgressPct: job.overallProgressPct,
      hasZip: !!job.zipFilepath,
      targetAction: job.targetAction || 'download',
      pauseReason: job.pauseReason || null,
      pausedAt: job.pausedAt || null,
      pauseRetryCount: job.pauseRetryCount || 0,
      tracks: job.tracks.map(t => ({
        id: t.id,
        originalTitle: t.originalTitle,
        cleanedTitle: t.cleanedTitle,
        filename: t.filename,
        artist: t.artist,
        composer: t.composer,
        album: t.album,
        year: t.year,
        genre: t.genre,
        trackNumber: t.trackNumber,
        pitch: t.pitch,
        robloxInfo: t.robloxInfo,
        robloxAssetId: t.robloxAssetId,
        robloxAssetUrl: t.robloxAssetUrl,
        robloxModeration: t.robloxModeration,
        robloxPermissions: t.robloxPermissions,
        robloxArchived: t.robloxArchived,
        robloxArchiveError: t.robloxArchiveError,
        isCustomMetadata: t.isCustomMetadata,
        version: t.version,
        durationSec: t.durationSec,
        thumbnail: t.thumbnail,
        status: t.status,
        progressPct: t.progressPct,
        error: t.error
      }))
    };
  }

  private async _next(): Promise<void> {
    if (this.activeCount >= this.concurrency || this.waitingQueue.length === 0) {
      return;
    }

    const jobId = this.waitingQueue.shift();
    if (!jobId) return;
    const job = this.jobs.get(jobId);
    if (!job || job.status === 'cancelled') {
      this._next();
      return;
    }

    this.activeCount++;
    job.status = 'active';
    this.broadcastJobEvent(job, { event: 'start', message: 'Job processing started' });

    try {
      await this._processJob(job);
    } catch (err: any) {
      job.status = 'failed';
      job.error = err.message;
      this.broadcastJobEvent(job, { event: 'error', message: err.message });
    } finally {
      this.activeCount--;
      this._next();
    }
  }

  private async _processJob(job: Job): Promise<void> {
    const jobDir = await TempStorageManager.createJobDir(job.id);
    const trackConcurrency = Math.min(3, Math.max(1, job.tracks.length));
    const pendingTracks: TrackItem[] = [...job.tracks];

    const processOneTrack = async (track: TrackItem): Promise<void> => {
      if (job.status === 'cancelled') return;

      if (job.targetAction === 'roblox' && track.durationSec && track.durationSec > 420) {
        track.status = 'failed';
        track.error = 'Dilewati: Durasi lagu melebihi batas 7 menit untuk Roblox';
        track.progressPct = 100;
        job.failedTracks++;
        job.overallProgressPct = Math.round(((job.completedTracks + job.failedTracks) / job.tracks.length) * 100);
        this.broadcastJobEvent(job, { event: 'track_error', trackId: track.id, error: track.error });
        return;
      }
      track.status = 'processing';
      track.progressPct = track.filepath ? 60 : 25;
      this.broadcastJobEvent(job, { event: 'track_progress', trackId: track.id });

      try {
        const targetFilename = track.filename;
        const outputPath = track.filepath || path.join(jobDir, targetFilename);

        if (!track.filepath) {
          await this.deps.processAudioTrack({
            url: track.url,
            inputPath: null,
            outputPath,
            format: job.format,
            quality: job.quality,
            pitch: track.pitch !== undefined ? track.pitch : (job.pitch || 0),
            metadata: {
              title: track.cleanedTitle,
              artist: track.artist,
              composer: track.composer,
              album: track.album || job.title,
              year: track.year,
              genre: track.genre,
              trackNumber: track.trackNumber,
              thumbnailUrl: track.thumbnail
            }
          });

          track.filepath = outputPath;
        }

        if (job.targetAction === 'roblox') {
          await this._waitIfPaused(job);
          if (this._isCancelled(job)) return;

          track.progressPct = 75;
          this.broadcastJobEvent(job, { event: 'track_progress', trackId: track.id, message: 'Mengunggah ke Roblox Open Cloud...' });

          const uploadResult = await this.deps.uploadAudioAsset({
            filePath: outputPath,
            displayName: track.cleanedTitle,
            description: '',
            apiKey: job.robloxConfig?.apiKey,
            accessToken: job.robloxConfig?.accessToken,
            creatorId: job.robloxConfig?.creatorId || '',
            creatorType: job.robloxConfig?.creatorType || 'user',
            durationSec: track.durationSec || undefined
          });

          track.robloxAssetId = uploadResult.assetId;
          track.robloxAssetUrl = uploadResult.assetUrl;
          track.robloxModeration = uploadResult.moderationState;

          try {
            await fs.unlink(outputPath);
          } catch {}
          track.filepath = null;
        }

        track.status = 'completed';
        track.progressPct = 100;
        job.completedTracks++;
      } catch (err: any) {
        const isForbidden =
          err instanceof RobloxForbiddenError ||
          Boolean(err?.isForbidden) ||
          err?.statusCode === 403 ||
          String(err?.message || '').toLowerCase().includes('forbidden (akun/api key');

        if (isForbidden && job.targetAction === 'roblox') {
          track.status = 'pending';
          track.progressPct = 50;
          track.error = null;
          pendingTracks.unshift(track);
          this._pauseJobForForbidden(job);
          this.broadcastJobEvent(job, { event: 'track_progress', trackId: track.id });
          return;
        }

        track.status = 'failed';
        track.error = err.message;
        job.failedTracks++;
      }

      job.overallProgressPct = Math.round(((job.completedTracks + job.failedTracks) / job.tracks.length) * 100);
      this.broadcastJobEvent(job, { event: 'track_complete', trackId: track.id });
    };

    const workers = Array.from({ length: trackConcurrency }, async () => {
      while (!this._isCancelled(job)) {
        await this._waitIfPaused(job);
        if (this._isCancelled(job)) break;
        const track = pendingTracks.shift();
        if (!track) break;
        await processOneTrack(track);
      }
    });

    await Promise.all(workers);
    this._releasePauseController(job.id);

    if (job.status === 'cancelled') return;

    if (job.targetAction === 'download') {
      const completedTracks = job.tracks.filter(t => t.status === 'completed');
      if (completedTracks.length > 0) {
        const safeTitle = (job.title || 'Playlist').replace(/[^a-zA-Z0-9_-]/g, '_');
        const zipName = `Maxistrong_${safeTitle}.zip`;
        const zipPath = path.join(jobDir, zipName);

        await ZipExportService.createJobZip(zipPath, job.tracks, job.title);
        job.zipFilepath = zipPath;
        job.zipFilename = zipName;
      }
    }

    job.status = job.completedTracks > 0 ? 'completed' : 'failed';
    this.broadcastJobEvent(job, { event: 'job_complete', message: 'Job finished successfully' });
  }
}
