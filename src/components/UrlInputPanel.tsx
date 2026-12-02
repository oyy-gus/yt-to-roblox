'use client';

import React, { useState, useRef } from 'react';
import {
  Search,
  Loader2,
  Clipboard,
  X,
  AlertCircle,
  Sliders
} from 'lucide-react';
import type { AudioSettings, AudioFormat, AudioQuality } from '../types/index.js';
import { extractSupportedUrl } from '../utils/urlExtractor';

interface UrlInputPanelProps {
  onAnalyze: (url: string) => void;
  isLoading: boolean;
  settings: AudioSettings;
  setSettings: (settings: AudioSettings) => void;
}

export default function UrlInputPanel({
  onAnalyze,
  isLoading,
  settings,
  setSettings
}: UrlInputPanelProps) {
  const [url, setUrl] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setInputError(null);

    const cleaned = extractSupportedUrl(url);
    if (!cleaned) {
      setInputError('Silakan tempel atau masukkan URL YouTube terlebih dahulu.');
      inputRef.current?.focus();
      return;
    }

    let finalUrl = cleaned;
    if (!/^https?:\/\//i.test(finalUrl)) {
      finalUrl = `https://${finalUrl}`;
    }

    if (cleaned !== url) {
      setUrl(finalUrl);
    }

    onAnalyze(finalUrl);
  };

  const handlePasteClipboard = async () => {
    setInputError(null);
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        const clipText = await navigator.clipboard.readText();
        if (clipText && clipText.trim()) {
          setUrl(extractSupportedUrl(clipText));
          inputRef.current?.focus();
          return;
        }
      }
    } catch {}
    inputRef.current?.focus();
  };

  const handleClearUrl = () => {
    setUrl('');
    setInputError(null);
    inputRef.current?.focus();
  };

  return (
    <div className="w-full music-card rounded-3xl p-5 sm:p-6 space-y-5">
      <form onSubmit={(e) => { e.preventDefault(); handleSubmit(e); }} className="space-y-5">
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-neutral-200">
              1. Tempel Link YouTube / YouTube Music / SoundCloud / TikTok
            </label>

            <button
              type="button"
              onClick={handlePasteClipboard}
              className="btn-glass px-3 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Clipboard className="w-3.5 h-3.5 text-[#1ed760]" />
              <span>Tempel dari Clipboard</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1 flex items-center">
              <input
                ref={inputRef}
                type="text"
                value={url}
                onChange={(e) => {
                  const val = e.target.value;
                  const cleaned = /\s/.test(val) ? extractSupportedUrl(val) : val;
                  setUrl(cleaned);
                  if (inputError) setInputError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSubmit(e);
                  }
                }}
                placeholder="Tempel link lagu, playlist, YouTube Music, SoundCloud, atau TikTok..."
                disabled={isLoading}
                className="w-full music-input rounded-2xl px-4 sm:px-5 py-3.5 pr-10 text-sm placeholder-neutral-500 font-sans shadow-inner"
              />

              {url && !isLoading && (
                <button
                  type="button"
                  onClick={handleClearUrl}
                  aria-label="Hapus link"
                  className="absolute right-2.5 p-2 text-neutral-400 hover:text-white transition rounded-full cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <button
              type="submit"
              id="btn-analyze-url"
              disabled={isLoading}
              className="btn-spotify px-6 py-3.5 text-xs sm:text-sm flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer shrink-0"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Menganalisis...</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  <span>Analisis Link</span>
                </>
              )}
            </button>
          </div>

          {inputError && (
            <div className="flex items-center gap-2 text-xs text-rose-400 pt-1 font-medium">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{inputError}</span>
            </div>
          )}
        </div>

        <div className="space-y-3 pt-4 border-t border-white/[0.07]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-neutral-200 flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-[#1ed760]" />
              <span>Pengaturan Audio &amp; Bypass Speed</span>
            </span>
            <span className="text-[11px] text-amber-300/80">
              Filter durasi lagu: 1 menit 40 detik – 7 menit (maks Roblox)
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="space-y-1">
              <label className="text-xs text-neutral-400 block font-medium">Format Output</label>
              <select
                value={settings.format}
                onChange={(e) => setSettings({ ...settings, format: e.target.value as AudioFormat })}
                className="w-full music-input rounded-xl px-3.5 py-2.5 text-xs text-neutral-200 cursor-pointer"
              >
                <option value="mp3" className="bg-[#181922]">MP3 Audio (.mp3)</option>
                <option value="original" className="bg-[#181922]">Format Asli YouTube</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-neutral-400 block font-medium">Bitrate Audio</label>
              <select
                value={settings.quality}
                onChange={(e) => setSettings({ ...settings, quality: e.target.value as AudioQuality })}
                disabled={settings.format !== 'mp3'}
                className="w-full music-input rounded-xl px-3.5 py-2.5 text-xs text-neutral-200 cursor-pointer disabled:opacity-40"
              >
                <option value="320" className="bg-[#181922]">320 kbps (Kualitas Maksimal)</option>
                <option value="256" className="bg-[#181922]">256 kbps (Standar Studio)</option>
                <option value="192" className="bg-[#181922]">192 kbps (Seimbang)</option>
                <option value="128" className="bg-[#181922]">128 kbps (Hemat Ruang)</option>
                <option value="best" className="bg-[#181922]">Kualitas Asli Terbaik</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-neutral-400 block font-medium">PlaybackSpeed Roblox</label>
              <select
                value={settings.pitch !== undefined ? String(settings.pitch) : '0'}
                onChange={(e) => setSettings({ ...settings, pitch: e.target.value })}
                className="w-full music-input rounded-xl px-3.5 py-2.5 text-xs text-neutral-200 cursor-pointer"
              >
                <option value="0" className="bg-[#181922]">Normal (PlaybackSpeed = 1)</option>
                <option value="speed_1.25" className="bg-[#181922]">Bypass 25% (PlaybackSpeed = 0.8)</option>
                <option value="speed_1.50" className="bg-[#181922]">Bypass 50% (PlaybackSpeed = 0.667)</option>
              </select>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
