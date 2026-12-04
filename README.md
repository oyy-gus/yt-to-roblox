# Maxistrong — YouTube, YouTube Music & SoundCloud to Roblox Audio Uploader

Aplikasi untuk mengonversi lagu tunggal, playlist, maupun Mix dari **YouTube**, **YouTube Music**, **SoundCloud**, dan **TikTok**, lalu mengunggahnya langsung ke **Roblox Open Cloud** beserta manajemen permission, scan & archive asset moderated, auto-pause/resume saat moderasi akun, ekspor daftar audio, serta extension browser pendamping untuk banding massal otomatis.

---

## Fitur Utama

### 1. Multi-Platform & Filter Otomatis
- **YouTube, YouTube Music, SoundCloud & TikTok**: Mendukung link lagu tunggal, playlist (`/sets/` di SoundCloud), YouTube Mix, maupun short link (`on.soundcloud.com`, `vt.tiktok.com`).
- **Filter Lagu Rusak & Durasi**: Otomatis menyaring lagu private, terhapus, tidak tersedia (`Untitled Track`, `[Deleted video]`, `[Unavailable video]`), serta lagu berdurasi lebih dari **7 menit (`> 420` detik)** sesuai batas resmi Roblox Open Cloud.
- **Bitrate Maksimal (Default `320 kbps`)**: Default output MP3 `320 kbps` (opsional `256`, `192`, `128` kbps atau format asli).
- **Autentikasi Lengkap**: Mendukung **Roblox OAuth 2.0** maupun **Open Cloud API Key** untuk akun **User** dan **Group**.

### 2. Auto-Pause & Auto-Resume Saat 403 Forbidden
- Jika upload ke Roblox gagal dengan status **`403 Forbidden`** (umumnya karena akun terkena moderasi/suspend sementara dan perlu banding), antrean upload otomatis **dijeda (`paused`)**.
- Lagu tidak ditandai gagal dan berkas audio hasil konversi tetap disimpan agar tidak perlu mengunduh/mengonversi ulang.
- Sistem otomatis memeriksa ulang status kredensial Roblox setiap **10 detik** dan langsung melanjutkan proses upload begitu banding selesai dan akun/API Key kembali aktif (tersedia juga tombol **Coba Lanjutkan** untuk melanjutkan secara manual).

### 3. Bypass PlaybackSpeed Roblox
Tersedia opsi kecepatan audio untuk menyinkronkan pemutaran di Roblox Studio:
- **Normal (`1.00x`)**: `PlaybackSpeed = 1`
- **Bypass 25% (`1.25x`)**: Set `PlaybackSpeed = 0.8` di Roblox Studio
- **Bypass 50% (`1.50x`)**: Set `PlaybackSpeed = 0.667` di Roblox Studio

### 4. Kelola Asset Roblox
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
- **Moderasi & Archive**: **Scan Asset Moderated** untuk melihat daftar asset yang terkena moderasi sebelum diarsipkan, **Auto-Archive Langsung**, **Archive Sesuai Tanggal/Bulan/Durasi**, serta auto-archive otomatis saat upload baru terkena moderasi.
- **Permission & Asset**: **Auto-Permission** otomatis setelah upload dan pemberian izin massal untuk **Universe ID**, **User ID**, dan **Group ID**.

### 5. Pemutar Preview Audio & Real-Time Progress
- Pemutar preview langsung di browser untuk **YouTube** dan **SoundCloud** sebelum proses upload.
- Pembaruan progres antrean secara *real-time* melalui Server-Sent Events (SSE).

### 6. Extension Browser Auto-Appeal (`roblox-appeal-extension`)
Tersedia extension Manifest V3 untuk **Microsoft Edge** dan **Google Chrome** di folder `roblox-appeal-extension/` untuk membantu mengajukan banding massal di halaman `https://www.roblox.com/report-appeals#/`:
- Membaca **Reason** di setiap item pelanggaran dan memilih teks bantahan bahasa Inggris yang sesuai (**15 variasi pesan per tipe reason**, diacak & dirotasi agar tidak mengirim teks yang sama berulang kali).
- Otomatis memuat halaman lama (*Load older violations*), membuka item yang masih berstatus `See details`, mengisi form, mengirim banding, dan lanjut ke item berikutnya dengan jeda yang dapat diatur (`0.8` / `1.2` / `2.0` detik).
- Otomatis berhenti jika muncul **CAPTCHA** agar dapat diselesaikan secara manual.

---

## Instalasi & Menjalankan Aplikasi Web

### Cara Cepat (Windows — 1 Klik)
Cukup klik 2x file **`start.bat`** di folder root proyek. Script akan otomatis:
- Mengecek Node.js & menginstal `yt-dlp` jika belum ada
- Membuat berkas `.env` otomatis jika belum ada
- Menjalankan `npm install` dan `npm run build` jika belum tersedia
- Menyalakan server dan membuka `http://localhost:5000` di browser

### Cara Manual
### 1. Prasyarat
- **Node.js 20+**
- **Python 3** + **`yt-dlp`**:
  ```bash
  python -m pip install -U yt-dlp
  ```

### 2. Instalasi & Build
```bash
git clone https://github.com/oyy-gus/yt-to-roblox.git
cd yt-to-roblox
npm install
npm run build
```

### 3. Konfigurasi `.env`
Buat berkas `.env` di folder root proyek (dapat menyalin dari `.env.example`):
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
Buka **`http://localhost:5000`** di browser.

---

## Cara Penggunaan Web
1. Hubungkan akun melalui **Koneksi Roblox Open Cloud** (OAuth atau API Key + User/Group ID).
2. Di tab **Upload & Download**, tempel link YouTube / YouTube Music / SoundCloud / TikTok, pilih bitrate & `PlaybackSpeed`, klik **Analisis Link**, pilih lagu, lalu klik **Upload ke Roblox**.
3. Jika saat upload muncul status **Dijeda (Menunggu Banding)** akibat `403 Forbidden`, selesaikan banding di Roblox — antrean akan otomatis melanjutkan setelah akun kembali aktif (atau klik **Coba Lanjutkan**).
4. Di tab **Kelola Asset Roblox**, gunakan **Scan Audio**, **Moderasi & Archive**, atau **Permission & Asset** sesuai kebutuhan.

---

## Instalasi & Penggunaan Extension Auto-Appeal

### 1. Pasang di Microsoft Edge / Google Chrome
1. Buka `edge://extensions` (Microsoft Edge) atau `chrome://extensions` (Google Chrome).
2. Aktifkan **Developer mode**.
3. Klik **Load unpacked** (Muat yang belum dikemas) dan pilih folder `roblox-appeal-extension`.

### 2. Gunakan di Halaman Violations & Appeals
1. Buka `https://www.roblox.com/report-appeals#/` dalam keadaan sudah login ke akun Roblox Anda.
2. Klik ikon extension **Roblox Audio Auto-Appeal** di toolbar browser.
3. Atur opsi (*Muat item lama* & *Jeda antar banding*), lalu klik **Mulai Auto-Appeal**.
4. Anda dapat menghentikan proses kapan saja melalui tombol **Stop** di badge halaman atau **Hentikan** di popup extension.
