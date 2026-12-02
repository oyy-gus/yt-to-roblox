import type { Request, Response, NextFunction } from 'express';
import { validateUrl } from '../validators/urlValidator.js';
import { YouTubeProviderAdapter, isUnavailableYouTubeTrack } from '../providers/youtubeProvider.js';

const youtubeProvider = new YouTubeProviderAdapter();

function toSafeFilename(title: string, index: number | null): string {
  const safeTitle = (title || 'Untitled').replace(/[/\\?%*:|"<>]/g, '').trim() || 'Untitled';
  const prefix = index !== null ? `${String(index).padStart(3, '0')} - ` : '';
  return `${prefix}${safeTitle}.mp3`;
}

const MIN_ANALYSIS_DURATION_SEC = 100;
const MAX_ANALYSIS_DURATION_SEC = 420;

export async function analyzeUrlHandler(req: Request, res: Response, next: NextFunction): Promise<any> {
  try {
    const { url } = req.body;

    const urlValidation = validateUrl(url);
    if (!urlValidation.isValid) {
      return res.status(400).json({
        success: false,
        error: urlValidation.reason
      });
    }

    const metadata = await youtubeProvider.analyzeUrl(urlValidation);

    const seenIds = new Set<string>();
    const rawEntries = metadata.entries || [];
    const uniqueEntries = rawEntries.filter((entry) => {
      if (!entry.id || seenIds.has(entry.id)) return false;
      if (entry.isPrivate || entry.isUnavailable) return false;
      if (isUnavailableYouTubeTrack({ title: entry.title, url: entry.url })) return false;
      if (entry.durationSec && (entry.durationSec < MIN_ANALYSIS_DURATION_SEC || entry.durationSec > MAX_ANALYSIS_DURATION_SEC)) {
        return false;
      }
      seenIds.add(entry.id);
      return true;
    });

    if (rawEntries.length > 0 && uniqueEntries.length === 0) {
      const allPrivate = rawEntries.every((entry) => entry.isPrivate);
      const hasPrivate = rawEntries.some((entry) => entry.isPrivate);
      const hasUnavailable = rawEntries.some(
        (entry) => entry.isUnavailable || isUnavailableYouTubeTrack({ title: entry.title, url: entry.url })
      );
      const errorMsg = allPrivate
        ? 'Tidak ada lagu yang ditampilkan karena video bersifat private.'
        : hasPrivate || hasUnavailable
          ? 'Tidak ada lagu yang ditampilkan karena semua lagu tidak tersedia/rusak, bersifat private, atau berdurasi di luar batas (1 menit 40 detik – 7 menit).'
          : 'Tidak ada lagu yang ditampilkan karena semua lagu berdurasi di bawah 1 menit 40 detik atau lebih dari 7 menit (batas maksimum Roblox).';

      return res.status(400).json({
        success: false,
        error: errorMsg
      });
    }

    const tracksWithPreviews = uniqueEntries.map((entry, index) => {
      const rawTitle = (entry.title || 'Untitled').trim();
      return {
        id: entry.id,
        originalTitle: entry.title,
        cleanedTitle: rawTitle,
        proposedFilename: toSafeFilename(rawTitle, uniqueEntries.length > 1 ? index + 1 : null),
        detectedArtist: 'byps#@$%',
        detectedComposer: 'byps#@$%',
        composer: 'byps#@$%',
        detectedVersion: null,
        cleaningMode: 'Default',
        durationSec: entry.durationSec,
        thumbnail: entry.thumbnail,
        channel: entry.channel,
        url: entry.url
      };
    });

    return res.json({
      success: true,
      data: {
        isDemo: metadata.isDemo,
        type: metadata.type,
        title: metadata.title,
        channel: metadata.channel,
        thumbnail: metadata.thumbnail,
        totalEntries: uniqueEntries.length,
        cleanerMode: 'Default',
        tracks: tracksWithPreviews
      }
    });

  } catch (err) {
    next(err);
  }
}
