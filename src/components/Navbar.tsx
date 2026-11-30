'use client';

import React from 'react';

export default function Navbar() {
  return (
    <header className="sticky top-0 z-50 w-full bg-[#07080c]/85 backdrop-blur-2xl border-b border-white/[0.07] px-4 sm:px-8 py-3">
      <div className="max-w-6xl mx-auto flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-black border border-white/15 shadow-lg shadow-black/60 overflow-hidden shrink-0 flex items-center justify-center">
            <img
              src="/logo.jpg"
              alt="Maxistrong Logo"
              className="w-full h-full object-contain"
            />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold tracking-tight text-white">
                Maxistrong
              </span>
            </div>
            <p className="text-xs text-neutral-400 hidden sm:block">
              YouTube, YouTube Music &amp; SoundCloud to Roblox
            </p>
          </div>
        </div>
      </div>
    </header>
  );
}
