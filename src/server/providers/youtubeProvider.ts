import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { BaseProviderAdapter } from './adapter.js';
import { MockProviderAdapter } from './mockProvider.js';
import type { UrlInfo, ProviderMetadata } from '../types/index.js';

export function isPrivateYouTubeVideo(info: {
  title?: string | null;
  availability?: string | null;
  privacyStatus?: string | null;
}): boolean {
  const availability = String(info.availability || '').trim().toLowerCase();
  const privacyStatus = String(info.privacyStatus || '').trim().toLowerCase();
  const title = String(info.title || '').trim();

  if (availability === 'private' || privacyStatus === 'private') {
    return true;
  }

  return /^\[?\s*private video\s*\]?$/i.test(title);
}

export function isUnavailableYouTubeTrack(info: {
  title?: string | null;
  availability?: string | null;
  privacyStatus?: string | null;
  url?: string | null;
}): boolean {
  if (isPrivateYouTubeVideo(info)) {
    return true;
  }

  const availability = String(info.availability || '').trim().toLowerCase();
  if (['private', 'unavailable', 'deleted'].includes(availability)) {
    return true;
  }

  const title = String(info.title || '').trim();
  if (!title || /^untitled(\s+track)?$/i.test(title)) {
    return true;
  }

  if (/^\[?\s*(deleted|unavailable|removed|private)\s+video\s*\]?$/i.test(title)) {
    return true;
  }

  if (info.url !== undefined && (!info.url || !String(info.url).trim())) {
    return true;
  }

  return false;
}

export class YouTubeProviderAdapter extends BaseProviderAdapter {
  private mockAdapter: MockProviderAdapter;
  private forceMock: boolean;
  private executable: string;
  private scClientId: { value: string; expiresAt: number } | null = null;

  constructor() {
    super('YouTubeProvider');
    this.mockAdapter = new MockProviderAdapter();
    this.forceMock = process.env.DEV_MOCK_MODE === 'true';
    this.executable = this._resolveYtDlpExecutable();
  }

  private _resolveYtDlpExecutable(): string {
    const localExe = path.join(process.cwd(), 'yt-dlp.exe');
    if (fs.existsSync(localExe)) return localExe;

    const backendExe = path.join(process.cwd(), 'backend', 'yt-dlp.exe');
    if (fs.existsSync(backendExe)) return backendExe;

    const localBin = path.join(process.cwd(), 'yt-dlp');
    if (fs.existsSync(localBin)) return localBin;

    const backendBin = path.join(process.cwd(), 'backend', 'yt-dlp');
    if (fs.existsSync(backendBin)) return backendBin;

    return 'yt-dlp';
  }

  async analyzeUrl(urlInfo: UrlInfo): Promise<ProviderMetadata> {
    if (this.forceMock) {
      return this.mockAdapter.analyzeUrl(urlInfo);
    }

    const isSoundCloud = Boolean(urlInfo.domain?.includes('soundcloud.com'));
    const isYouTubeDomain = Boolean(urlInfo.domain?.includes('youtube.com') || urlInfo.domain === 'youtu.be');
    const apiKey = (process.env.YOUTUBE_API_KEY || '').trim();
    if (apiKey && isYouTubeDomain) {
      try {
        const apiMetadata = await this._fetchWithYouTubeDataApi(urlInfo, apiKey);
        if (apiMetadata) {
          return apiMetadata;
        }
      } catch (apiErr: any) {
        console.warn(`[YouTubeProvider] YouTube Data API failed: ${apiErr?.message || apiErr}. Falling back to yt-dlp.`);
      }
    }

    try {
      const metadata = await this._executeYtDlpJson(urlInfo.normalizedUrl || '');
      if (!metadata) {
        throw new Error('Tidak ada metadata yang dikembalikan.');
      }
      if (
        metadata._type === 'playlist' &&
        Array.isArray(metadata.entries) &&
        (isSoundCloud || String(metadata.extractor || metadata.extractor_key || '').toLowerCase().includes('soundcloud'))
      ) {
        await this._hydrateSoundCloudPlaylistEntries(metadata.entries);
      }
      return this._formatYtDlpMetadata(metadata, urlInfo);
    } catch (err: any) {
      const isMissingBinary = err.code === 'ENOENT' || (err.message && err.message.includes('ENOENT'));
      if (isMissingBinary) {
        throw new Error('yt-dlp tidak ditemukan di sistem. Pastikan yt-dlp sudah terinstal dan tersedia di PATH.');
      }
      throw new Error(`Gagal membaca informasi URL YouTube: ${err.message}`);
    }
  }

  private async _fetchWithYouTubeDataApi(urlInfo: UrlInfo, apiKey: string): Promise<ProviderMetadata | null> {
    const listId = urlInfo.playlistId;
    const videoId = urlInfo.videoId;

    if (listId) {
      const plRes = await fetch(`https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&id=${listId}&key=${apiKey}`);
      const plData = await plRes.json() as any;
      if (!plRes.ok || !plData.items || plData.items.length === 0) {
        throw new Error(plData.error?.message || 'Playlist not found via YouTube Data API');
      }

      const playlistSnippet = plData.items[0].snippet;

      const itemsRes = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails,status&playlistId=${listId}&maxResults=50&key=${apiKey}`);
      const itemsData = await itemsRes.json() as any;
      if (!itemsRes.ok || !itemsData.items) {
        throw new Error(itemsData.error?.message || 'Failed to fetch playlist items via YouTube Data API');
      }

      const entries = itemsData.items.map((item: any, idx: number) => {
        const vId = item.snippet?.resourceId?.videoId || item.contentDetails?.videoId;
        const thumbnails = item.snippet?.thumbnails;
        const bestThumb = thumbnails?.high?.url || thumbnails?.medium?.url || thumbnails?.default?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;//i.ytimg.com/vi/${vId}/hqdefault.jpg`;
        const title = item.snippet?.title || 'Untitled Track';

        return {
          id: vId || `track-${idx}`,
          title,
          artist: item.snippet?.videoOwnerChannelTitle || item.snippet?.channelTitle || null,
          channel: item.snippet?.videoOwnerChannelTitle || item.snippet?.channelTitle || null,
          durationSec: 0,
          thumbnail: bestThumb,
          url: vId ? `https://www.youtube.com/watch?v=${vId}` : undefined,
          isPrivate: isPrivateYouTubeVideo({
            title,
            privacyStatus: item.status?.privacyStatus
          }),
          isUnavailable: isUnavailableYouTubeTrack({
            title,
            privacyStatus: item.status?.privacyStatus,
            url: vId ? `https://www.youtube.com/watch?v=${vId}` : undefined
          })
        };
      });

      return {
        isDemo: false,
        type: 'playlist',
        title: playlistSnippet.title || 'YouTube Playlist',
        channel: playlistSnippet.channelTitle || 'YouTube Channel',
        thumbnail: playlistSnippet.thumbnails?.high?.url || entries[0]?.thumbnail || null,
        totalEntries: entries.length,
        entries
      };
    }

    if (videoId) {
      const vRes = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,status&id=${videoId}&key=${apiKey}`);
      const vData = await vRes.json() as any;
      if (!vRes.ok || !vData.items || vData.items.length === 0) {
        throw new Error(vData.error?.message || 'Video not found via YouTube Data API');
      }

      const snippet = vData.items[0].snippet;
      const status = vData.items[0].status;
      const thumbnails = snippet.thumbnails;
      const bestThumb = thumbnails?.high?.url || thumbnails?.medium?.url || thumbnails?.default?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
      const isPrivate = isPrivateYouTubeVideo({
        title: snippet.title,
        privacyStatus: status?.privacyStatus
      });

      return {
        isDemo: false,
        type: 'track',
        title: snippet.title || 'YouTube Track',
        artist: snippet.channelTitle || null,
        channel: snippet.channelTitle || null,
        durationSec: 0,
        thumbnail: bestThumb,
        totalEntries: 1,
        entries: [
          {
            id: videoId,
            title: snippet.title || 'YouTube Track',
            artist: snippet.channelTitle || null,
            channel: snippet.channelTitle || null,
            durationSec: 0,
            thumbnail: bestThumb,
            url: urlInfo.normalizedUrl,
            isPrivate
          }
        ]
      };
    }

    return null;
  }

  private async _executeYtDlpJson(url: string): Promise<any> {
    const browserCookie = (process.env.COOKIES_FROM_BROWSER || '').trim().toLowerCase();
    const rootCookies = path.join(process.cwd(), 'cookies.txt');
    const backendCookies = path.join(process.cwd(), 'backend', 'cookies.txt');

    const cookieArgs: string[] = [];
    if (browserCookie && browserCookie.length > 0) {
      cookieArgs.push('--cookies-from-browser', browserCookie);
    } else if (fs.existsSync(rootCookies)) {
      cookieArgs.push('--cookies', rootCookies);
    } else if (fs.existsSync(backendCookies)) {
      cookieArgs.push('--cookies', backendCookies);
    }

    const attempts: string[][] = [
      [
        '--dump-single-json',
        '--flat-playlist',
        '--no-warnings',
        '--js-runtimes', 'node',
        '--remote-components', 'ejs:github',
        ...cookieArgs,
        url
      ],
      [
        '--dump-single-json',
        '--flat-playlist',
        '--no-warnings',
        '--js-runtimes', 'node',
        '--remote-components', 'ejs:github',
        '--extractor-args', 'youtube:player_client=android,mweb',
        ...cookieArgs,
        url
      ],
      [
        '--dump-single-json',
        '--flat-playlist',
        '--no-warnings',
        '--js-runtimes', 'node',
        '--remote-components', 'ejs:github',
        '--extractor-args', 'youtube:player_client=ios,web',
        ...cookieArgs,
        url
      ]
    ];

    let lastError: any = null;
    for (const args of attempts) {
      try {
        const result = await this._spawnYtDlpJson(args);
        if (result) return result;
      } catch (err: any) {
        lastError = err;
      }
    }

    throw lastError || new Error('Gagal mengeksekusi yt-dlp.');
  }

  private _spawnYtDlpJson(args: string[]): Promise<any> {
    return new Promise((resolve, reject) => {
      const proc = spawn(this.executable, args);
      let stdout = '';
      let stderr = '';

      proc.stdout.on('data', chunk => stdout += chunk);
      proc.stderr.on('data', chunk => stderr += chunk);

      proc.on('close', code => {
        if (code === 0 && stdout.trim()) {
          try {
            resolve(JSON.parse(stdout));
          } catch {
            reject(new Error('Failed to parse yt-dlp JSON response'));
          }
        } else {
          reject(new Error(stderr || `yt-dlp exited with code ${code}`));
        }
      });

      proc.on('error', err => reject(err));
    });
  }

  private async _getSoundCloudClientId(): Promise<string | null> {
    if (this.scClientId && Date.now() < this.scClientId.expiresAt) {
      return this.scClientId.value;
    }
    try {
      const html = await fetch('https://soundcloud.com').then(r => r.text());
      const scripts = [...html.matchAll(/https:\/\/a-v2\.sndcdn\.com\/assets\/[^"']+\.js/g)].map(m => m[0]);
      for (const scriptUrl of scripts.slice(-5)) {
        const js = await fetch(scriptUrl).then(r => r.text());
        const m = js.match(/client_id\s*:\s*["']([a-zA-Z0-9]{20,})["']/);
        if (m) {
          this.scClientId = { value: m[1], expiresAt: Date.now() + 60 * 60 * 1000 };
          return m[1];
        }
      }
    } catch {
    }
    return null;
  }

  private async _hydrateSoundCloudPlaylistEntries(entries: any[]): Promise<void> {
    const missing = entries.filter(e => e && e.id && !e.title && /^\d+$/.test(String(e.id)));
    if (missing.length === 0) return;

    const clientId = await this._getSoundCloudClientId();
    if (!clientId) return;

    const byId = new Map<string, any>();
    for (let i = 0; i < missing.length; i += 50) {
      const ids = missing.slice(i, i + 50).map(e => String(e.id)).join(',');
      try {
        const res = await fetch(`https://api-v2.soundcloud.com/tracks?ids=${ids}&client_id=${clientId}`);
        if (!res.ok) continue;
        const tracks = await res.json() as any[];
        if (Array.isArray(tracks)) {
          for (const t of tracks) {
            if (t && t.id) byId.set(String(t.id), t);
          }
        }
      } catch {
      }
    }

    for (const entry of entries) {
      if (!entry || !entry.id) continue;
      const resolved = byId.get(String(entry.id));
      if (!resolved) continue;
      if (!entry.title && resolved.title) entry.title = resolved.title;
      if (!entry.duration && resolved.duration) entry.duration = Math.round(resolved.duration / 1000);
      if (!entry.uploader && resolved.user?.username) entry.uploader = resolved.user.username;
      if (!entry.webpage_url && resolved.permalink_url) entry.webpage_url = resolved.permalink_url;
      if (!entry.thumbnail && resolved.artwork_url) {
        entry.thumbnail = String(resolved.artwork_url).replace('-large.', '-t500x500.');
      }
    }
  }

  private _formatYtDlpMetadata(data: any, urlInfo: UrlInfo): ProviderMetadata {
    const isSoundCloud = Boolean(
      urlInfo.domain?.includes('soundcloud.com') ||
      String(data.extractor || data.extractor_key || '').toLowerCase().includes('soundcloud')
    );

    if (data._type === 'playlist') {
      const entries = (data.entries || [])
        .filter((item: any) => Boolean(item))
        .map((item: any, idx: number) => {
          const itemUrl = item.webpage_url || item.url || null;
          const isHttpUrl = typeof itemUrl === 'string' && /^https?:\/\//i.test(itemUrl);
          const videoId = isSoundCloud ? null : (item.id || item.url?.match(/[?&]v=([^&]+)/)?.[1]);
          const videoUrl = isSoundCloud
            ? (isHttpUrl ? itemUrl : urlInfo.normalizedUrl)
            : (videoId ? `https://www.youtube.com/watch?v=${videoId}` : itemUrl);

          const thumbnail = item.thumbnails?.[item.thumbnails.length - 1]?.url
            || item.thumbnail
            || (!isSoundCloud && videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null);

          const slugFallback = isSoundCloud && typeof itemUrl === 'string' && itemUrl.includes('soundcloud.com/') && !itemUrl.includes('api-v2.soundcloud.com')
            ? decodeURIComponent(itemUrl.split('/').filter(Boolean).pop() || '').replace(/[-_]+/g, ' ').trim()
            : '';
          const rawTitle = item.title || (isSoundCloud ? (slugFallback || `SoundCloud Track #${item.id || idx + 1}`) : 'Untitled Track');
          return {
            id: item.id || `track-${idx}`,
            title: rawTitle,
            artist: item.artist || item.uploader || item.channel || null,
            composer: item.composer || item.creator || null,
            channel: item.uploader || item.channel || null,
            durationSec: item.duration || 0,
            thumbnail,
            url: videoUrl,
            isPrivate: isPrivateYouTubeVideo({
              title: rawTitle,
              availability: item.availability
            }),
            isUnavailable: isUnavailableYouTubeTrack({
              title: rawTitle,
              availability: item.availability,
              url: videoUrl
            })
          };
        });

      const playlistThumb = data.thumbnails?.[data.thumbnails.length - 1]?.url
        || entries[0]?.thumbnail
        || null;

      return {
        isDemo: false,
        type: (urlInfo.type === 'track' || urlInfo.type === 'mix' || urlInfo.type === 'playlist') ? urlInfo.type : 'playlist',
        title: data.title || 'YouTube Playlist',
        channel: data.uploader || data.channel || 'YouTube Channel',
        thumbnail: playlistThumb,
        totalEntries: entries.length,
        entries
      };
    }

    const videoId = data.id || urlInfo.videoId;
    const thumbnail = data.thumbnails?.[data.thumbnails.length - 1]?.url
      || data.thumbnail
      || (!isSoundCloud && videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null);
    const trackUrl = data.webpage_url || urlInfo.normalizedUrl || '';

    return {
      isDemo: false,
      type: 'track',
      title: data.title || (isSoundCloud ? 'SoundCloud Track' : 'YouTube Track'),
      artist: data.artist || data.uploader || null,
      composer: data.composer || data.creator || null,
      channel: data.uploader || data.channel || null,
      durationSec: data.duration || 0,
      thumbnail,
      totalEntries: 1,
      entries: [
        {
          id: videoId || 'track-0',
          title: data.title || (isSoundCloud ? 'SoundCloud Track' : 'YouTube Track'),
          artist: data.artist || data.uploader || null,
          composer: data.composer || data.creator || null,
          channel: data.uploader || null,
          durationSec: data.duration || 0,
          thumbnail,
          url: trackUrl,
          isPrivate: isPrivateYouTubeVideo({
            title: data.title,
            availability: data.availability
          }),
          isUnavailable: isUnavailableYouTubeTrack({
            title: data.title,
            availability: data.availability,
            url: trackUrl
          })
        }
      ]
    };
  }
}
