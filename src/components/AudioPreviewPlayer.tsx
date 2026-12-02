'use client';

import React, { useState, useEffect, useRef, useId } from 'react';
import { 
  Play, 
  Pause, 
  Volume2, 
  VolumeX, 
  X, 
  Disc, 
  ExternalLink, 
  Loader2, 
  Gauge 
} from 'lucide-react';
import type { TrackItem } from '../types/index.js';

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
    SC?: any;
  }
}

interface AudioPreviewPlayerProps {
  track: TrackItem | null;
  initialPitch?: string | number;
  onClose: () => void;
}

export default function AudioPreviewPlayer({ track, initialPitch = '0', onClose }: AudioPreviewPlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(80);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const [isLoading, setIsLoading] = useState(true);
  const [embedError, setEmbedError] = useState(false);

  const [prevTrackId, setPrevTrackId] = useState<string | null>(null);
  const [prevPitch, setPrevPitch] = useState<string | number>(initialPitch);

  if (track && track.id !== prevTrackId) {
    setPrevTrackId(track.id);
    setIsLoading(true);
    setEmbedError(false);
    setCurrentTime(0);
  }

  if (initialPitch !== prevPitch) {
    setPrevPitch(initialPitch);
    if (typeof initialPitch === 'string' && initialPitch.startsWith('speed:')) {
      const f = parseFloat(initialPitch.replace('speed:', '')) || 1.0;
      setPlaybackRate(f);
    }
  }

  const rawId = useId();
  const domId = `yt-preview-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const playerRef = useRef<any>(null);
  const scWidgetRef = useRef<any>(null);
  const scIframeRef = useRef<HTMLIFrameElement | null>(null);
  const isSoundCloud = Boolean(track?.url?.includes('soundcloud.com'));
  const volumeRef = useRef(volume);
  const playbackRateRef = useRef(playbackRate);
  const trackRef = useRef(track);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  useEffect(() => {
    playbackRateRef.current = playbackRate;
  }, [playbackRate]);

  useEffect(() => {
    trackRef.current = track;
  }, [track]);

  useEffect(() => {
    if (playerRef.current && playerRef.current.setPlaybackRate) {
      try {
        playerRef.current.setPlaybackRate(playbackRate);
      } catch {}
    }
  }, [playbackRate]);

  useEffect(() => {
    const currentTrack = trackRef.current;
    if (!currentTrack || !currentTrack.id) return;

    setEmbedError(false);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(currentTrack.durationSec || 0);

    if (currentTrack.url && currentTrack.url.includes('tiktok.com')) {
      setIsLoading(false);
      setEmbedError(true);
      return;
    }

    setIsLoading(true);

    if (currentTrack.url && currentTrack.url.includes('soundcloud.com')) {
      scWidgetRef.current = null;
      const initSoundCloud = () => {
        if (!window.SC?.Widget || !scIframeRef.current) return;
        const widget = window.SC.Widget(scIframeRef.current);
        scWidgetRef.current = widget;

        widget.bind(window.SC.Widget.Events.READY, () => {
          setIsLoading(false);
          widget.setVolume(isMuted ? 0 : volumeRef.current);
          widget.getDuration((durMs: number) => {
            if (durMs > 0) setDuration(durMs / 1000);
          });
          widget.play();
        });
        widget.bind(window.SC.Widget.Events.PLAY, () => {
          setIsPlaying(true);
          setIsLoading(false);
        });
        widget.bind(window.SC.Widget.Events.PAUSE, () => {
          setIsPlaying(false);
        });
        widget.bind(window.SC.Widget.Events.FINISH, () => {
          setIsPlaying(false);
          setCurrentTime(0);
        });
        widget.bind(window.SC.Widget.Events.PLAY_PROGRESS, (ev: any) => {
          if (typeof ev?.currentPosition === 'number') {
            setCurrentTime(ev.currentPosition / 1000);
          }
        });
        widget.bind(window.SC.Widget.Events.ERROR, () => {
          setIsLoading(false);
          setEmbedError(true);
        });
      };

      if (window.SC?.Widget) {
        setTimeout(initSoundCloud, 50);
      } else {
        let script = document.getElementById('sc-widget-api') as HTMLScriptElement | null;
        if (!script) {
          script = document.createElement('script');
          script.id = 'sc-widget-api';
          script.src = 'https://w.soundcloud.com/player/api.js';
          document.body.appendChild(script);
        }
        script.addEventListener('load', initSoundCloud, { once: true });
      }

      return () => {
        try {
          if (scWidgetRef.current && window.SC?.Widget?.Events) {
            scWidgetRef.current.pause();
          }
        } catch {}
        scWidgetRef.current = null;
      };
    }

    const initPlayer = () => {
      if (!window.YT || !window.YT.Player) return;

      if (playerRef.current && playerRef.current.destroy) {
        try { playerRef.current.destroy(); } catch {}
      }

      playerRef.current = new window.YT.Player(domId, {
        height: '0',
        width: '0',
        videoId: currentTrack.id,
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          rel: 0,
          modestbranding: 1
        },
        events: {
          onReady: (event: any) => {
            setIsLoading(false);
            event.target.setVolume(volumeRef.current);
            if (playbackRateRef.current !== 1.0 && event.target.setPlaybackRate) {
              event.target.setPlaybackRate(playbackRateRef.current);
            }
            event.target.playVideo();
            setIsPlaying(true);
            setDuration(event.target.getDuration() || trackRef.current?.durationSec || 0);
          },
          onStateChange: (event: any) => {
            if (event.data === 1) {
              setIsPlaying(true);
              setIsLoading(false);
              setDuration(event.target.getDuration() || trackRef.current?.durationSec || 0);
            } else if (event.data === 2) {
              setIsPlaying(false);
            } else if (event.data === 0) {
              setIsPlaying(false);
              setCurrentTime(0);
            } else if (event.data === 3) {
              setIsLoading(true);
            }
          },
          onError: () => {
            setIsLoading(false);
            setEmbedError(true);
          }
        }
      });
    };

    if (window.YT && window.YT.Player) {
      initPlayer();
    } else {
      if (!document.getElementById('yt-iframe-api')) {
        const tag = document.createElement('script');
        tag.id = 'yt-iframe-api';
        tag.src = 'https://www.youtube.com/iframe_api';
        document.body.appendChild(tag);
      }
      const previousOnReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (previousOnReady) previousOnReady();
        initPlayer();
      };
    }

    return () => {
      if (playerRef.current && playerRef.current.destroy) {
        try { playerRef.current.destroy(); } catch {}
      }
    };
  }, [track?.id, domId]);

  useEffect(() => {
    if (!isPlaying) return;
    const interval = setInterval(() => {
      if (playerRef.current && playerRef.current.getCurrentTime) {
        try {
          const t = playerRef.current.getCurrentTime();
          if (typeof t === 'number') {
            setCurrentTime(t);
          }
        } catch {}
      }
    }, 500);

    return () => clearInterval(interval);
  }, [isPlaying]);

  const togglePlay = () => {
    if (isSoundCloud && scWidgetRef.current) {
      try {
        scWidgetRef.current.toggle();
      } catch {}
      return;
    }
    if (!playerRef.current) return;
    try {
      if (isPlaying) {
        playerRef.current.pauseVideo();
      } else {
        playerRef.current.playVideo();
      }
    } catch {}
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newTime = parseFloat(e.target.value);
    setCurrentTime(newTime);
    if (isSoundCloud && scWidgetRef.current) {
      try {
        scWidgetRef.current.seekTo(newTime * 1000);
      } catch {}
      return;
    }
    if (playerRef.current && playerRef.current.seekTo) {
      try {
        playerRef.current.seekTo(newTime, true);
      } catch {}
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newVol = parseInt(e.target.value, 10);
    setVolume(newVol);
    if (isSoundCloud && scWidgetRef.current) {
      try {
        scWidgetRef.current.setVolume(newVol);
        if (newVol > 0 && isMuted) setIsMuted(false);
      } catch {}
      return;
    }
    if (playerRef.current && playerRef.current.setVolume) {
      try {
        playerRef.current.setVolume(newVol);
        if (newVol > 0 && isMuted) {
          playerRef.current.unMute();
          setIsMuted(false);
        }
      } catch {}
    }
  };

  const toggleMute = () => {
    if (isSoundCloud && scWidgetRef.current) {
      try {
        if (isMuted) {
          scWidgetRef.current.setVolume(volume);
          setIsMuted(false);
        } else {
          scWidgetRef.current.setVolume(0);
          setIsMuted(true);
        }
      } catch {}
      return;
    }
    if (!playerRef.current) return;
    try {
      if (isMuted) {
        playerRef.current.unMute();
        setIsMuted(false);
      } else {
        playerRef.current.mute();
        setIsMuted(true);
      }
    } catch {}
  };

  const handleRateChange = (newRate: number) => {
    setPlaybackRate(newRate);
    if (playerRef.current && playerRef.current.setPlaybackRate) {
      try {
        playerRef.current.setPlaybackRate(newRate);
      } catch {}
    }
  };

  const formatTime = (sec: number) => {
    if (!sec || isNaN(sec)) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  if (!track) return null;

  return (
    <div className="fixed bottom-3 left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-full sm:max-w-xl z-50 animate-in fade-in slide-in-from-bottom-4 duration-200 pb-safe">
      <div id={domId} className="hidden" />
      {isSoundCloud && track.url && (
        <iframe
          ref={scIframeRef}
          key={track.id}
          title="SoundCloud Preview"
          className="hidden"
          allow="autoplay"
          src={`https://w.soundcloud.com/player/?url=${encodeURIComponent(track.url)}&auto_play=true&hide_related=true&show_comments=false&show_user=false&show_reposts=false&show_teaser=false&visual=false`}
        />
      )}

      <div className="relative overflow-hidden rounded-2xl bg-[#12141e]/92 backdrop-blur-xl border border-white/12 px-3 py-2 shadow-2xl shadow-black/70 text-white">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#1e2030] shrink-0 overflow-hidden border border-white/10">
            {track.thumbnail ? (
              <img src={track.thumbnail} alt={track.cleanedTitle} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-neutral-500">
                <Disc className="w-4 h-4" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="font-semibold text-xs text-white truncate leading-tight">
              {track.cleanedTitle}
            </p>
            <div className="flex items-center gap-1.5 text-[10px] text-neutral-400 truncate mt-0.5">
              <span className="truncate">{track.detectedArtist || track.artist || track.channel || 'Artis Musik'}</span>
              <span className="text-neutral-600">•</span>
              <span className="tabular-nums shrink-0 text-neutral-300">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="hidden xs:flex sm:flex items-center gap-1 bg-white/[0.06] border border-white/10 rounded-lg px-1.5 py-1 text-[11px] text-neutral-200">
              <Gauge className="w-3 h-3 text-[#1ed760]" />
              <select
                value={playbackRate}
                onChange={(e) => handleRateChange(parseFloat(e.target.value))}
                aria-label="Kecepatan putar audio"
                className="bg-transparent text-[11px] text-white focus:outline-none cursor-pointer"
              >
                <option value={0.75} className="bg-[#181926]">0.75x</option>
                <option value={0.80} className="bg-[#181926]">0.80x</option>
                <option value={0.85} className="bg-[#181926]">0.85x</option>
                <option value={0.90} className="bg-[#181926]">0.90x</option>
                <option value={1.00} className="bg-[#181926]">1.0x</option>
                <option value={1.05} className="bg-[#181926]">1.05x</option>
                <option value={1.10} className="bg-[#181926]">1.10x</option>
                <option value={1.15} className="bg-[#181926]">1.15x</option>
                <option value={1.20} className="bg-[#181926]">1.20x</option>
                <option value={1.25} className="bg-[#181926]">1.25x</option>
              </select>
            </div>

            <button
              onClick={toggleMute}
              className="p-1.5 text-neutral-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
              title={isMuted ? 'Batal Bisukan' : 'Bisukan'}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-3.5 h-3.5 text-rose-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              onClick={togglePlay}
              disabled={isLoading || embedError}
              className="w-8 h-8 rounded-full bg-[#1ed760] text-black flex items-center justify-center hover:scale-105 active:scale-95 transition-all shadow-md shadow-[#1ed760]/20 disabled:opacity-40 disabled:hover:scale-100 cursor-pointer"
              title={isPlaying ? 'Jeda' : 'Putar'}
            >
              {isLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-black" />
              ) : isPlaying ? (
                <Pause className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
              )}
            </button>

            {track.url && (
              <a
                href={track.url}
                target="_blank"
                rel="noopener noreferrer"
                className="p-1.5 text-neutral-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
                title="Buka Sumber Audio"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}

            <button
              onClick={onClose}
              className="p-1.5 text-neutral-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
              title="Tutup Player"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="mt-1.5 flex items-center">
          <input
            type="range"
            min={0}
            max={duration || 100}
            step={0.5}
            value={currentTime}
            onChange={handleSeek}
            disabled={isLoading || embedError}
            aria-label="Posisi audio"
            className="w-full h-1 bg-white/10 rounded-full appearance-none cursor-pointer accent-[#1ed760]"
          />
        </div>
      </div>

      {embedError && (
        <div className="mt-2 text-center">
          <span className="text-[11px] bg-red-950/80 text-red-300 border border-red-500/30 px-3 py-1 rounded-full">
            {track.url?.includes('tiktok.com')
                ? 'Preview langsung tidak tersedia untuk TikTok. Anda tetap dapat mengunduh & upload audio TikTok ini secara penuh.'
                : track.url?.includes('soundcloud.com')
                  ? 'Preview langsung hanya tersedia untuk YouTube. Anda tetap dapat mengunduh & upload track SoundCloud ini secara penuh.'
                  : 'Video YouTube ini tidak mengizinkan pemutaran via embed langsung. Anda tetap dapat mengunduhnya secara penuh.'}
          </span>
        </div>
      )}
    </div>
  );
}
