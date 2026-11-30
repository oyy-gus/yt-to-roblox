# Maxistrong — YouTube, YouTube Music & SoundCloud to Roblox Audio Uploader

Aplikasi untuk mengonversi lagu tunggal, playlist, maupun Mix dari **YouTube**, **YouTube Music**, dan **SoundCloud**, lalu mengunggahnya langsung ke **Roblox Open Cloud** beserta manajemen permission, scan & archive asset moderated, serta ekspor daftar audio.

---

## Fitur Utama

### 1. Multi-Platform & Filter Otomatis
- **YouTube, YouTube Music & SoundCloud**: Mendukung link lagu tunggal, playlist (`/sets/` di SoundCloud), YouTube Mix, maupun short link `on.soundcloud.com`.
- **Filter Lagu Rusak & Durasi**: Otomatis menyaring lagu private, terhapus, tidak tersedia (`Untitled Track`, `[Deleted video]`, `[Unavailable video]`), serta lagu berdurasi lebih dari **7 menit (`> 420` detik)** sesuai batas resmi Roblox Open Cloud.
- **Bitrate Maksimal (Default `320 kbps`)**: Default output MP3 `320 kbps` (opsional `256`, `192`, `128` kbps atau format asli).
- **Autentikasi Lengkap**: Mendukung **Roblox OAuth 2.0** maupun **Open Cloud API Key** untuk akun **User** dan **Group**.

### 2. Bypass PlaybackSpeed Roblox
Tersedia opsi kecepatan audio untuk menyinkronkan pemutaran di Roblox Studio:
- **Normal (`1.00x`)**: `PlaybackSpeed = 1`
- **Bypass 25% (`1.25x`)**: Set `PlaybackSpeed = 0.8` di Roblox Studio
- **Bypass 50% (`1.50x`)**: Set `PlaybackSpeed = 0.667` di Roblox Studio

### 3. Kelola Asset Roblox
- **Scan Audio**: Memindai audio aktif di akun/grup Roblox (mengecualikan audio moderated & archived) dengan filter tanggal/bulan dan opsi `speed`, lalu mengekspor dalam format:
  ```text
  [
    {
      title = "Judul Lagu",
      sound_id = "123456789012345",
      speed = 0.667
    }
  ]
  ```
- **Moderasi & Archive**: **Scan Asset Moderated** untuk melihat daftar asset yang terkena moderasi sebelum diarsipkan, **Auto-Archive Langsung**, **Archive Sesuai Tanggal/Bulan**, serta auto-archive otomatis saat upload baru terkena moderasi.
- **Permission & Asset**: **Auto-Permission** otomatis setelah upload dan pemberian izin massal untuk **Universe ID**, **User ID**, dan **Group ID**.

### 4. Pemutar Preview Audio & Real-Time Progress
- Pemutar preview langsung di browser untuk **YouTube** dan **SoundCloud** sebelum proses upload.
- Pembaruan progres antrean secara *real-time*.

---

## Cara Penggunaan

### 1. Prasyarat
- Node.js 20+
- Python 3 + `yt-dlp` (`python -m pip install -U yt-dlp`)

### 2. Instalasi & Build
```bash
git clone https://github.com/oyy-gus/yt-to-roblox.git
cd yt-to-roblox
npm install
npm run build
```

### 3. Konfigurasi `.env`
Buat berkas `.env` di folder root proyek:
```env
PORT=5000
NODE_ENV=development
FRONTEND_URL=http://localhost:5000
TEMP_DIR=./tmp
MAX_CONCURRENT_JOBS=3
MAX_PLAYLIST_ENTRIES=50
MAX_PROCESSING_DURATION_SEC=600
TEMP_FILE_EXPIRATION_HOURS=2
LOG_LEVEL=info
DEV_MOCK_MODE=false
ROBLOX_CLIENT_ID=
ROBLOX_CLIENT_SECRET=
ROBLOX_REDIRECT_URI=http://localhost:5000/api/roblox/oauth/callback
```

*(Opsional)* Letakkan berkas `cookies.txt` YouTube di folder root proyek jika diperlukan untuk autentikasi stream YouTube.

### 4. Jalankan Aplikasi
```bash
npm start
```
Buka **`http://localhost:5000`** di browser, lalu:
1. Hubungkan akun melalui **Koneksi Roblox Open Cloud** (OAuth atau API Key + User/Group ID).
2. Di tab **Upload & Download Lagu**, tempel link YouTube / YouTube Music / SoundCloud, pilih bitrate & PlaybackSpeed, klik **Analisis Link**, pilih lagu, lalu klik **Upload ke Roblox**.
3. Di tab **Kelola Asset Roblox**, gunakan **Scan Audio**, **Moderasi & Archive**, atau **Permission & Asset** sesuai kebutuhan.
