'use client';

import React from 'react';

export default function Footer() {
  return (
    <footer className="w-full border-t border-white/[0.07] bg-[#07080c]/90 mt-16 py-8 px-4 sm:px-8 text-neutral-400">
      <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-2.5 text-neutral-300">
          <div className="w-8 h-8 rounded-lg bg-black border border-white/15 overflow-hidden shrink-0 flex items-center justify-center">
            <img
              src="/logo.jpg"
              alt="Maxistrong Logo"
              className="w-full h-full object-contain"
            />
          </div>
          <span className="font-bold text-white">Maxistrong Music Studio</span>
        </div>

        <div className="flex items-center gap-4 text-xs text-neutral-400">
          <span>Default 320 kbps</span>
          <span>&bull;</span>
          <span>Tag ID3v2</span>
          <span>&bull;</span>
          <span>Roblox Open Cloud</span>
        </div>
      </div>

      <p className="max-w-3xl mx-auto text-center text-xs text-neutral-500 mt-4 leading-relaxed">
        Gunakan aplikasi ini hanya untuk konten musik yang Anda miliki lisensinya atau berada dalam domain publik. Maxistrong menghormati hak cipta kreator dan ketentuan platform.
      </p>
    </footer>
  );
}
