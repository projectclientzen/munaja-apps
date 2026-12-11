# DECISIONS

Keputusan teknis yang diambil agen. Format: tanggal, keputusan, alasan, alternatif.

## 2026-11-12 (S1 WIP, sesi orchestrator)
| # | Keputusan | Alasan | Alternatif ditolak |
|---|-----------|--------|--------------------|
| D1 | Next.js 15.5.29 (bukan 16.x) | Pola App Router 15 sudah stabil dan dikenal; 15.5.4 bawaan create-next-app rentan CVE RSC Des 2025, jadi dipakai patch 15.5 terbaru | Next 16: breaking changes (middleware → proxy, dll.) tanpa manfaat untuk S1 |
| D2 | React 19.1.10 dipin eksak | Patch keamanan RSC | Range `^19` |
| D3 | `pnpm.overrides` postcss ^8.5.23, sharp ^0.35.5 | `pnpm audit --prod` bersih (sebelumnya 5 high, 2 moderate dari dependency transitif next) | Menunggu next merilis patch |
| D4 | Tailwind v4 CSS-first, token di `:root` + `[data-theme]`, dipetakan via `@theme inline` | Satu sumber token; dark mode via atribut agar bisa "gelap saat malam" | `prefers-color-scheme` saja (tidak bisa override manual) |
| D5 | Komponen ditulis tangan gaya shadcn (cva + Radix Dialog/Slot) | Registry shadcn tidak dibutuhkan; dependency minimal | `shadcn init` (butuh akses registry, tambah file tak terpakai) |
| D6 | Font: Plus Jakarta Sans + Amiri Quran via `next/font/google` | Amiri Quran berlisensi OFL dan mendukung Rasm Utsmani; self-hosted otomatis saat build | KFGQPC (lisensi perlu dicek) |
| D7 | Script tema pre-paint di `<head>` dibangun dari `resolveTheme.toString()` | Logika tema tidak terduplikasi; mencegah flash terang jam 3 pagi | Script ditulis manual (rawan beda dengan logika TS) |
| D8 | "Gelap saat malam" sementara jendela 18.00-05.00 | Engine jadwal salat belum ada; ganti ke Maghrib-Subuh setelah S2/S7 | - |
| D9 | Theme toggle pakai radio native | Keyboard panah + screen reader jalan tanpa kode tambahan | `role=radio` custom |
| D10 | ProgressBar animasi `transform: scaleX`, bukan width | Aturan Hallmark Floor + performa | - |
| D11 | Uji kontras otomatis membaca `globals.css` | Token tidak bisa diam-diam turun di bawah AA | Daftar warna terpisah di TS (bisa drift) |
| D12 | `@playwright/test` 1.63.0 dipin | Cocok dengan Chromium terpasang di `/opt/pw-browsers` | Versi terbaru (browser tidak cocok) |
| D13 | Ikon PWA placeholder: bulan sabit krem di atas Deep Forest (`scripts/generate-icons.mjs`) | Bukan logo NgajiGaes palsu; diganti saat owner kirim logo | - |

## U1b (2026-11-12)
| # | Keputusan | Alasan | Alternatif ditolak |
|---|-----------|--------|--------------------|
| U1b-1 | Repository teks `src/data/quran` memuat dataset lewat `import()` di chunk terpisah | Dataset 86 KB tidak ikut layar lain | Impor statis |
| U1b-2 | `content/quran/basmalah.json` dari baris `1\|1\|` sumber, dijaga test byte-per-byte | Reader butuh 1:1 untuk aturan pemisahan; `uthmani.json` hanya 6 bacaan; guard melarang aksara Arab di `src/` | Konstanta di kode; mengubah `uthmani.json` |
| U1b-3 | Hook `__TT_QURAN_FIXTURE__` dihapus | Teks asli sudah ada | Dipertahankan |
| U1b-4 | Awalan ayat 1 yang tidak identik tidak dilepas | Aturan brief | Menebak potongan |
| U1b-5 | `PrayerTime.verification` dan `attribution` opsional di kontrak | Tambahan, tidak mematahkan T3b | Hardcode di UI |
| U1b-6 | "Terverifikasi" hanya jika `verification === "verified"`; atribusi tidak tampil untuk demo dan manual | Aturan brief dan CLAUDE.md | Atribusi Kemenag di data demo |


## X-part1: email + password, aktivasi (2026-11-13)
Detail dan bukti: `docs/sessions/X-part1.md`. Semua angka berlabel PROVISIONAL sampai owner menyetujui.
| # | Keputusan | Alasan | Alternatif ditolak |
|---|-----------|--------|--------------------|
| X4-1 | Akun hanya lahir di `app_private.activate_account()` (SQL, `security definer`) setelah email DAN HP cocok dengan order `scalev_api` berstatus `paid`/`settled`, entitlement `active` dan `user_id` null, order tidak diblokir CS | Satu pintu, atomik, teruji paralel. Role backend tidak punya tulis langsung ke `auth.users` | Insert dari kode TypeScript (dua langkah, bisa balapan) |
| X4-2 | Satu jawaban gagal `ACTIVATION_FAILED` untuk email asing, HP salah, belum lunas, belum terverifikasi, order tanpa HP, akun sudah ada, order diblokir | Tidak ada oracle "email + HP cocok" (CLAUDE.md: respons generik) | Pesan berbeda per sebab |
| X4-3 | Password di-hash dulu, baru DB ditanya | Waktu gagal sama dengan sukses; login memakai hash tiruan untuk akun yang tidak ada | Cek DB dulu |
| X4-4 | scrypt `N=2^15, r=8, p=3`, `maxmem` 64 MiB, string PHC dengan parameter di dalamnya; `needsRehash` mengganti hash lama setelah login benar | Sumber: OWASP Password Storage Cheat Sheet (setelan setara untuk scrypt), batas memori Node `crypto.scrypt` dicek 13 Nov 2026. PROVISIONAL: ukur di VPS nyata | argon2id (dependency biner) |
| X4-5 | HP disimpan sebagai HMAC(pepper, `phone:` + nomor ternormalisasi `62...`). Fungsi tunggal `hashPhone` di `src/server/auth/crypto.ts` | Worker Scalev memakai fungsi yang sama. Nomor asli tidak masuk DB atau log | Simpan nomor |
| X4-6 | Batas gagal login dihitung per email (10/15 mnt) hanya untuk GAGAL; per IP (30/10 mnt) menghitung semua percobaan | Login sukses tidak mengunci pemilik | Hitung semua |
| X4-7 | Aktivasi dan reset mandiri: gagal 5/15 mnt per email, 5/15 mnt per HP, 20/jam per IP, 3/jam per pasangan (email, HP). 429 satu pesan | Rencana §8.3 | - |
| X4-8 | `callerOf(req, hops)` mengambil entri `hops` dari AKHIR `X-Forwarded-For`; `TRUSTED_PROXY_HOPS` wajib di produksi, 0 = abaikan header | G12 di rencana: entri pertama bisa dipalsukan | Entri pertama |
| X4-9 | Reset mandiri (`/auth/reset-password`) mencabut semua perangkat dan TIDAK membuka sesi | Rencana §8.2 | Auto-login |
| X4-10 | Token reset admin: HMAC(pepper, `pwtoken:` + token), sekali pakai lewat satu `UPDATE ... RETURNING`, kedaluwarsa 60 menit (`app_settings.reset_token_minutes`, PROV), token baru mencabut yang lama, alasan wajib + `admin_audit_logs`. Terikat ke `user_id` (bukan email) | Rencana §8.9 | Terikat email |
| X4-11 | `/auth/set-password` (token admin) membuka sesi. Halaman `/reset` membaca token dari fragmen, menghapusnya dari address bar, dan hanya tombol yang mengirimnya | Pemindai tautan hanya melakukan GET | Auto-konsumsi saat halaman dibuka |
| X4-12 | Tidak ada `/auth/password-link` dan `/auth/password-token/check` | Rencana §8.3 (tanpa SMTP) | - |
| X4-13 | Kebijakan password: min 10, maks 128 karakter, NFKC, tanpa aturan komposisi, daftar kecil password umum di dalam kode, tolak sama dengan email / nomor HP | Rencana §3.7 | Aturan huruf besar/angka |
| X4-14 | `ACTIVATION_PHONE_REQUIRED` hanya boleh `true` atau kosong; nilai lain membuat server gagal start | Mematikan cek HP berarti menghapus bukti kepemilikan | Flag yang bisa dimatikan di non-produksi |
| X4-15 | Mode mock: satu password demo (`demo-password-aman`) di `fixtures/auth.ts`, hash SHA-256 khusus demo, order demo dengan HP demo, dev panel menampilkannya berlabel "Data demo". State mock versi lama (OTP) dibuang saat dibaca | Pengecualian aturan (a) untuk demo saja (Q9, default PROV) | Tanpa mode demo |
| X4-16 | `entitlement_type` boleh `staff_comp` (tanpa order, `granted_by`); fungsi level BELUM bypass untuk staff, agregat BELUM mengecualikan staff | Itu lingkup X8 (rencana §8.6) | Mengerjakan semuanya di sini |
| X4-17 | Fungsi SQL pembuat akun dan token admin `security definer` | Role backend tidak diberi tulis `auth.users` | Grant tulis ke `auth.users` |

## 2026-11-13: perubahan mayor owner (Munaja)
- Nama app "Munaja". Niat di salat sesi tahajud saja. Periode khatam 30 hari sejak mulai. Riwayat level hanya untuk level yang sudah dicapai. Detail: `docs/CHANGE-2026-11-13-MUNAJA.md`.
- Default orchestrator (PROVISIONAL): sisa 4N halaman masuk hari terakhir; bacaan di sesi tidak dihitung ke khatam; kota terdekat dihitung di perangkat, GPS tidak dikirim.
## X2-A: job runner selesai, intake dan worker Scalev (2026-11-13)
Detail dan bukti: `docs/sessions/X2-A.md`. Semua angka berlabel PROVISIONAL sampai owner menyetujui. Bentuk respons Scalev yang dipakai kode dan fixture berlabel NEEDS_VERIFICATION (ditulis dari dokumen dev.scalev.com, belum dari panggilan nyata).
| # | Keputusan | Alasan | Alternatif ditolak |
|---|-----------|--------|--------------------|
| J1 | `housekeeping()` menghapus `auth_tokens` (kedaluwarsa, terpakai, atau dicabut) 7 hari setelah akhir hidupnya, dan `auth_events` setelah `auth_events_retention_days` (setting PROV, 90) | Migration auth tidak menyebut retensi; angka token dari rencana §3.2, angka event = default 90 hari brief. Tabel `login_otps` tidak disentuh lagi | Tebakan lain |
| J2 | Handler `send_email` = no-op: baris outbox jadi `failed` dengan `last_error='EMAIL_NOT_CONFIGURED'`, job selesai (`done`) | Rencana §8.9. Job tidak mati "no handler", baris tidak pernah tampak terkirim. SMTP nanti cukup mengganti handler | Job `failed` (menumpuk di admin_health) |
| J3 | Job berulang Scalev dibuat tick: `scalev_sweep` tiap 10 menit, `scalev_sweep_deep` dan `scalev_purge` tiap 24 jam (mengambang, tidak dipaku 03.00 WIB) | `enqueueRecurring` per jenis job, tidak punya jam tetap. Self-heal (hanya DB) harus jalan walau Scalev belum dikonfigurasi, jadi sweep selalu dibuat; polling di dalamnya mengikuti konfigurasi | Sweep hanya bila API key ada |
| X3-1 | Hanya `payment.received`, `payment.failed`, `order.status_changed`, `order.deleted` memicu job. `order.created` dan lainnya disimpan `ignored` | Keputusan akses selalu dari GET order (§4.3, §8.9 menghapus cadangan email dari snapshot `order.created`). Memproses `order.created` menambah satu GET dan siklus tunggu 3 hari untuk tiap order belum bayar | Snapshot `order.created` |
| X3-2 | `business.test_event` dibalas 200 tanpa menulis apa pun; secret atau `SCALEV_PAYLOAD_KEY` kosong dibalas 503 sebelum membaca body | Tes simpan di dashboard Scalev harus gagal jelas, bukan pura-pura sukses (§1 butir 12) | 200 tanpa konfigurasi |
| X3-3 | Tanda tangan dicek atas byte mentah sebelum JSON di-parse. Salah = 401 tanpa membuka DB. Log hanya alasan, ukuran, dan hash IP berkunci. Body sah tetapi bentuk salah = 400, tanpa tulisan | AUTH-02. Penyerang tanpa secret tidak bisa memicu kerja DB | Parse dulu |
| X3-4 | Kolom polos `payload_minimal` hanya berisi `event`, nomor order tampil, `payment_status`, `status`. Payload asli AES-256-GCM: `0x01 \| nonce 12 \| tag 16 \| cipher`, AAD = `scalev:<unique_id>`, kunci dari `SCALEV_PAYLOAD_KEY` | Payload di baris lain tidak bisa dibuka (AAD). Hapus akun (T3c) mengganti email di `payload_minimal`; di sini memang tidak ada email | Simpan polos |
| X3-5 | Job `scalev_event` `max_attempts` 20, `dedupe_key = scalev:evt:<unique_id>` | Percobaan ulang panjang diatur handler sendiri; batas ini hanya untuk crash | Default 5 |
| X6-1 | `SCALEV_ALLOWED_VARIANT_IDS` berisi id angka (`orderlines[].variant`, hanya digit) dan/atau SKU (`variant_sku`, abaikan huruf besar). Tanpa resolver jaringan, tanpa tabel `scalev_variant_map` | GET order tidak punya `variant_unique_id` (rencana §1 butir 3a). Kedua kunci ada di respons yang sama | Resolver lewat endpoint varian (scope tambahan) |
| X6-2 | Urutan cek: varian, batal/closed, spam, email, HP, nominal. Order varian asing disimpan TANPA email, HP, dan nama | Order produk lain di toko yang sama tidak boleh membawa data pembeli ke DB kita. Label alasan juga tidak bergantung pada data pembeli | Urutan rencana (batal dulu) |
| X6-3 | Email dan HP hanya dari hasil GET: `customer.email` lalu `destination_address.email`; `customer.phone` lalu `destination_address.phone`. HP dinormalisasi `08…`/`62…`/`+62…`/`8…` menjadi `62…` lalu `hashPhone` (satu fungsi, `src/server/auth/crypto.ts`). Nomor yang tidak bisa dinormalisasi dilewati, bila tak ada yang lolos = `missing_phone` | Brief + X-part1. Format HP nyata belum dikonfirmasi Hermes (Q14) | Fungsi hash kedua |
| X6-4 | Tidak ada nominal `net_revenue` saat `SCALEV_MIN_AMOUNT_IDR` diset = dianggap di bawah batas (karantina) | Sisi aman. Tanpa batas, tidak ada cek nominal (harga belum final, Q4) | Lolos bila kosong |
| X6-5 | Order belum lunas: hanya `payment.received` yang menunggu (1, 5, 15, 60 menit, lalu tiap 6 jam, sampai 3 hari). Event lain (`payment.failed`, `order.status_changed`, `order.deleted`) menyegarkan sekali. Belum lunas dan sudah batal = ditutup seketika | Menunggu 3 hari untuk tiap order belum bayar hanya membuat bising. Jadwal dari PRD §20.3 | Semua event menunggu |
| X6-6 | Gangguan sementara Scalev (5xx, timeout, 429, respons tak terbaca) = `JobError` retryable dengan backoff runner; 429 memakai `X-Ratelimit-Reset`/`Retry-After` (detik atau epoch, maks 1 jam). 404: tiga kali lihat (30 dtk, 60 dtk), lalu event `failed`. 401/403: event dan job `failed`, tidak diulang | Brief, rencana §4.3, SCALEV-12 | Retry semua |
| X6-7 | Refund/batal/hilang setelah entitlement ada: `purchase_orders.quarantine_reason='post_payment_change'`, akses TIDAK dicabut, bukti email/HP tidak ditimpa. Lunas lagi menghapus tanda | Q7 PROV | Cabut otomatis |
| X6-8 | Order dengan `verified_via='admin_manual'` tidak ditimpa oleh pembacaan Scalev | Keputusan admin (T7/X8) menang | Timpa |
| X6-9 | `scalev_apply_order` menolak membuat entitlement bila tidak lunas, tanpa email, atau tanpa bukti HP (pembatas kedua di DB). Advisory lock per order, satu transaksi untuk order + item + entitlement + status event | "Lunas lalu settled = satu entitlement" teruji paralel | Cek hanya di TypeScript |
| X6-10 | Sweeper: self-heal (event `received` > 5 menit atau menunggu tanpa job diberi job; > 3 hari = `failed`), lalu polling `paid` dan `settled` terbaru dulu, jendela 72 jam (dalam sehari 14 hari), maksimal 8 halaman per status. Order yang semua baris varian-nya asing dilewati tanpa GET. Event sintetis `poll:<order_id>:<status>` lewat jalur yang sama dengan webhook | Daftar order memuat semua produk toko. Bentuk respons daftar NEEDS_VERIFICATION: respons tak terbaca = hasil `NEEDS_VERIFICATION`, job tetap `done`; `SCALEV_SWEEP_ENABLED=false` mematikan polling | Berhenti di order pertama yang dikenal |
| X6-11 | Purge: `payload_encrypted` dikosongkan setelah `scalev_payload_retention_days` (setting PROV, 90); baris tetap | PRD §24.4 | Hapus baris |

## U2: Munaja, Al-Qur'an lengkap, khatam, riwayat level, niat, lokasi otomatis (2026-11-13)
Detail dan bukti: `docs/sessions/U2.md`. Semua yang berlabel PROVISIONAL menunggu owner.
| # | Keputusan | Alasan | Alternatif ditolak |
|---|-----------|--------|--------------------|
| U2-1 | Kota terdekat dihitung dari `content/regions/crosscheck-coordinates.json` (502 wilayah, turunan Wikidata), bukan langsung `wikidata-coordinates.json` | File mentah Wikidata tidak punya nama EQuran, jadi tidak bisa dipetakan ke id wilayah. File crosscheck sudah dicocokkan ke 517 nama EQuran (15 tanpa koordinat, sama dengan angka di spesifikasi) dan nama 517 wilayah itu unik | Mencocokkan nama sendiri di klien |
| U2-2 | Teks 114 surah = 114 berkas statis `public/quran/surah-NNN.json` (1,7 MB total), dimuat per surah lewat `fetch`. Service worker cache-first hanya untuk `/quran/*.json` di cache `tahajud-quran-v1`; `/api/` tetap tidak disentuh | Ringan untuk PWA, bisa dibaca offline setelah dibuka. Naikkan `QURAN_VERSION` di `public/sw.js` bila berkas berubah | Satu chunk 1,4 MB di bundel |
| U2-3 | Metadata halaman/juz dari `quran-data.js` Tanzil (SHA-256 `9e9930c5...4ac4`), dibaca dengan regex, file tidak pernah dieksekusi. Hanya nama latin surah yang dipakai | File luar tidak dijalankan. Nama Arab tidak dibutuhkan | `eval` / `new Function` |
| U2-4 | Khatam PROVISIONAL: sisa 4N halaman dibagi rata ke lima waktu salat hari ke-30 (waktu awal mengambil sisa pembagian, hari ke-30 = 24N halaman) | Spesifikasi hanya bilang "ke hari terakhir". Membagi rata menghindari satu waktu salat memikul 8N halaman | Semua sisa ke Isya hari ke-30 |
| U2-5 | Halaman yang dikreditkan disimpan per centang (`khatam_reads.pages`). Ganti N di tengah periode: halaman terbaca tetap, total dan rencana ikut N baru. Ganti N hanya selama periode berjalan | Tanpa reset, tanpa menulis ulang riwayat | Hitung ulang semua centang dengan N baru |
| U2-6 | "Terakhir dibaca sampai halaman X" memilih nilai `k*604+X` terdekat dari posisi sekarang (seri ke depan), dengan `k >= 0`. Mengulang tanda yang sama tidak mengubah apa pun | Aman diulang dari antrean offline, bisa mundur untuk koreksi, bisa maju melewati halaman 604 ke khatam berikutnya. Tes DB menemukan bug `k = -1` (halaman 604 dari posisi 0 jadi 0); sudah diperbaiki di TS dan SQL | Posisi absolut tanpa aturan terdekat |
| U2-7 | Server menyimpan keadaan mentah (target, centang, adjustment) dan jam server; tampilan dihitung `src/domain/khatam` di klien. Aturan penjatahan halaman dan posisi juga ditulis di SQL dan dicek sama persis dengan domain (`tests/db/khatam-rules.test.ts`) | Satu implementasi tampilan untuk mock dan live; kebenaran penjatahan tetap di server | Duplikasi tampilan di SQL |
| U2-8 | Centang untuk hari 1 sampai hari ini diterima (antrean offline terlambat tetap masuk), hari depan ditolak. Target baru hanya setelah target lama selesai atau lewat 30 hari. Hari dihitung dari zona yang tersimpan di target | Tidak ada pengunci ulang, tidak ada reset. WIB/WITA/WIT diuji | Menolak centang hari lalu |
| U2-9 | Enam bacaan malam tetap ada, dilipat di bawah daftar Al-Qur'an ("Enam bacaan malam"). Rute `/quran/[surah]` tidak berubah | Sesi malam belum punya tautan ke bacaan itu, jadi tanpa ini ia tidak terjangkau. Bacaan di sesi tidak dihitung ke khatam | Menghapus daftar |
| U2-10 | Profil: ikon di header SETIAP halaman (`PageHeader`) dan tautan di bawah sidebar desktop. Laporan masuk bottom nav, ikon laporan di header dashboard dihapus | M4 | Profil tetap di bottom nav |
| U2-11 | Riwayat level: `/worship/level/N`. Level terkunci tidak menampilkan isi apa pun, juga lewat URL. Rekap dari riwayat sesi level itu. `LevelAmalan` dipakai bersama halaman Bantuan | M5, satu renderer teks Arab | Pratinjau level terkunci |
| U2-12 | Niat: tersedia bila Arab ATAU Latin terisi; terjemahan opsional; badge tinjauan hanya bila ada teks dan `review_status != "published"`. Teks dilewatkan tanpa trim | M6, owner mungkin mengisi bertahap | Wajib Arab dan Latin sekaligus |
| U2-13 | Lokasi otomatis: `MAX_MATCH_KM = 300` (PROVISIONAL) sebagai batas pencocokan; di luar kotak Indonesia ditolak; titik GPS hanya hidup di dalam satu fungsi dan tidak dikembalikan, disimpan, atau dikirim (diuji di e2e: jaringan, localStorage, IndexedDB). `Region.place` opsional di kontrak untuk memetakan nama kota | M3 | Mengirim koordinat ke server |
| U2-14 | Onboarding tidak lagi punya jadwal manual. Jam Subuh manual tetap ada di Pengaturan | M3 | Menghapus di Pengaturan juga |
## X2-B: admin T7 + X8 (2026-11-13)
| # | Keputusan | Alasan | Alternatif ditolak |
|---|-----------|--------|--------------------|
| X8-1 | Nomor HP TIDAK pernah ditampilkan, termasuk ke super_admin dan CS. Admin hanya bisa MENGECEK nomor yang disebut pembeli (cocok atau tidak, dibatasi 5 per 15 menit per order, setiap cek masuk audit tanpa nomornya). PROVISIONAL, Q-X2B-1 | Yang tersimpan hanya HMAC (X4-5); nomor asli tidak ada di DB. Menampilkan HP berarti menyimpan nomor asli terenkripsi, keputusan owner. Brief minta "tampil hanya dua peran + audit"; ini cara terdekat yang bisa dipenuhi tanpa menyimpan nomor | Mendekripsi payload webhook (bentuk payload belum terbukti, NEEDS_VERIFICATION); kolom `last4` (X6 tidak mengisinya) |
| X8-2 | `admin_order_approve`: order tanpa akses aktif (karantina, belum lunas, `pending_verification`) jadi `verified_via='admin_manual'` + entitlement `active`, referensi persetujuan wajib, `quarantine_reason` dikosongkan (nilai lama ada di audit `before`). Tidak membuka entitlement `suspended`/`revoked` (pakai endpoint status). Order tanpa email ditolak | Worker X6 melewati order `admin_manual`, jadi keputusan admin tidak tertimpa | Membuat entitlement tanpa mengubah `verified_via` (worker bisa menimpanya) |
| X8-3 | `activate_account` didefinisikan ulang di migration X8: `admin_manual` dianggap terverifikasi tanpa cek `payment_status`. Cocok email + HP dan `activation_blocked` tetap berlaku | Tanpa ini order yang disetujui manual tidak bisa diaktivasi pembeli (fungsi X4 hanya menerima `scalev_api`) | Biarkan order manual tidak bisa aktivasi |
| X8-4 | Order disetujui tanpa HP di order: akses aktif tapi pembeli tidak bisa aktivasi sendiri. Halaman order memberi peringatan. Jalur CS (buat akun untuk pembeli + tautan reset) belum dibuat. PROVISIONAL, Q-X2B-2 | Membuat akun atas nama pembeli melonggarkan aturan bukti email + HP; keputusan owner | Membuat jalur itu sekarang |
| X8-5 | Staf: level terbuka semua tanpa baris `user_level_state` palsu. `level_for_session` mengembalikan 3 untuk staf aktif; layar level menampilkan semua `unlocked`. Progres tetap tercatat apa adanya. PROVISIONAL, Q-X2B-3 | Aturan "jangan reset/kunci ulang level" aman; satu perubahan di tiga fungsi level | Staf memilih level (butuh UI + kolom baru) |
| X8-6 | Staf dikecualikan dari agregat (`admin_aggregates`) pada status apa pun (staf yang dicabut tetap bukan pembeli) | Aturan CLAUDE.md | Hanya staf aktif |
| X8-7 | Buat staf hanya `super_admin`. Email yang sudah punya akun atau entitlement ditolak (409), agar tidak merebut order yang menunggu pembelinya | Akun staf bypass level; hak sebesar itu tidak untuk CS | CS boleh |
| X8-8 | Tautan reset: `admin_reset_precheck` (peran, alasan, 10 per jam per admin, pembeli tanpa akun ditolak 404, hanya `super_admin` yang boleh mereset akun yang punya peran admin) lalu `issueAdminResetToken` (X4: hash, 60 menit, audit). Tautan hanya ada di respons itu, tampil sekali di UI (state komponen, tanpa storage). Basis tautan: `APP_BASE_URL` bila diisi, kalau tidak origin request | Support tidak boleh mengambil alih admin; token mentah tidak pernah disimpan | Satu fungsi SQL (butuh token hash dari TS, tetap dua langkah) |
| X8-9 | `resend-email` dan `admin_queue_email` dihapus; transfer email tidak mengantrekan email | Tanpa SMTP, `send_email` hanya menandai `failed` (X2-A). Tombol yang pasti gagal menyesatkan | Dibiarkan menumpuk baris `failed` |
| X8-10 | Bootstrap `super_admin` pertama: fungsi SQL `admin_bootstrap_grant` (security definer, karena `service_role` tidak boleh menulis `auth.users`) + `scripts/admin-grant-role.ts`. Akun dibuat tanpa password; tautan `--print-link` hanya ke TTY, tidak ke log; super_admin kedua butuh `--allow-another-super-admin` | Aturan: tanpa password bawaan | Script mengisi password |
| X8-11 | UI `/admin` selalu memakai `/api/v1/admin` dan login HTTP, tidak bergantung `NEXT_PUBLIC_DATA_MODE`; tanpa mock admin. Halaman `force-dynamic`, `noindex` | Admin tidak punya mode demo; data nyata saja | Mock admin |
| X8-12 | MFA = TOTP sendiri (T7-1), tanpa library QR: layar menampilkan kunci base32 dan tautan `otpauth://` | Tanpa dependency baru | Library QR |

## 2026-11-13: jawaban owner Q-X2B-1..5
- Q-X2B-1: CS melihat nomor HP pembeli di dashboard Scalev. Munaja tetap hanya menyimpan hash HP; admin cukup cek cocok/tidak.
- Q-X2B-2: tidak ada pembuatan akun oleh CS untuk order tanpa HP. Checkout Scalev mewajibkan email + HP; order tanpa HP tetap karantina.
- Q-X2B-3: staf membuka semua level (perilaku sekarang).
- Q-X2B-4/5: tidak ada approve manual di admin Munaja. Semua order lewat Scalev. TUGAS saat lanjut: ganti tombol "approve manual" di `/admin` dengan "cek ulang ke Scalev" (enqueue verifikasi worker X6), hapus jalur `verified_via='admin_manual'` untuk aktivasi pembeli, sesuaikan test (`tests/db/auth-password.test.ts`, admin e2e).

## T9 (14 Nov 2026, agen Sonnet): keputusan teknis dari perbaikan audit
| ID | Keputusan | Alasan | Alternatif |
|----|-----------|--------|-----------|
| T9-1 | Gerbang gagal per email dan per HP: satu baris `auth_fail_state` per kunci, dikunci `FOR UPDATE`. Slot dipesan sebelum scrypt, dikembalikan bila benar. Percobaan yang ditolak saat jeda tidak dihitung. Gratis 5, jeda 60/120/300/900 dtk, reset setelah 1 jam diam. PROVISIONAL | Mengatasi F1 (paralel) dan F2 (tanpa kunci keras) sekaligus. Penyerang yang mengirim tebakan hanya bisa menunda pemilik maksimal 15 menit, tidak mengunci | Advisory lock per email + hitung setelah hash (tidak menyelesaikan F2) |
| T9-2 | Aktivasi dan reset: gerbang berlaku seragam SEBELUM tahu cocok atau tidak. Bila hasilnya cocok (email + HP satu order, tidak diblokir), slot dikembalikan | Kalau percobaan cocok dikecualikan dari gerbang, jawaban 429 vs bukan 429 membocorkan HP yang benar dan tebakan jadi tak terbatas | Lewati gerbang bila cocok (oracle) |
| T9-3 | Batas IP: slot dipesan sebelum hash, dikembalikan saat sukses (jadi hanya gagal yang terhitung). IP `unknown` melewati batas IP dengan peringatan log tiap menit | F3 dan CGNAT | Batas per IP menghitung semua percobaan |
| T9-4 | Kata sandi baru yang lemah dijawab sebelum slot apa pun diambil | Tidak membocorkan apa pun tentang akun dan tidak menghabiskan jatah pemilik | Cek kebijakan setelah gerbang |
| T9-5 | Kunci `PHONE_HASH_KEY` dan `MFA_ENC_KEY`: wajib di production, jatuh ke pepper di dev/test. Versi kunci: kolom `purchase_orders.phone_key_version` dan `admin_mfa_factors.key_version` (default 1), nomor versi dari env. Worker belum menulis versi baru | Pisah tugas kunci (F5). Menulis versi dari worker butuh mengubah tanda tangan `scalev_apply_order` | Ubah tanda tangan sekarang |
| T9-6 | Order `admin_manual` lama (tidak ada di production) tidak dikhususkan lagi: aktivasi menolaknya, worker memperlakukannya seperti order biasa. CHECK `verified_via` tidak diubah | Aturan X4 dikembalikan tanpa migrasi data | Ubah paksa ke `scalev_api` |
| T9-7 | Cek ulang: fungsi `admin_order_recheck` membuat event sintetis `recheck:<order>:<epoch>` (tanpa payload) dan job `scalev_event`, audit `order.recheck_requested`, 5 per 15 menit per admin per order | Memakai jalur webhook yang sama sehingga hanya hasil GET ke Scalev yang bisa memberi akses | Job tipe baru |
| T9-8 | `needs_cs_review` tidak punya jalur pelepasan di admin. CS memperbaiki data lewat Scalev lalu memakai Cek ulang, atau owner memutuskan jalurnya | Brief hanya meminta karantina dan tampil di admin | Tombol rilis (melanggar "tanpa approve manual") |
| T9-9 | Sweep: jendela 72 jam/14 hari memakai waktu bayar bila ada, cadangan `createdAt`. Daftar Scalev diurut waktu dibuat, jadi pembacaan berhenti hanya pada halaman yang seluruhnya di luar jendela (batas 8 halaman tetap) | Order lama yang baru dibayar bisa ada di halaman dalam | Berhenti saat sebagian halaman di luar jendela (celah F9) |
| T9-10 | Wilayah: migration data yang dihasilkan skrip (`pnpm db:regions`) dari JSON, bukan skrip yang memanggil database | Idempoten, ikut jalur migration, teruji di PGlite | Skrip memakai DATABASE_URL |

## 2026-11-16: brand
- Logo owner bertuliskan "Munajaa" (dua a); owner: "pake double a gak masalah". Nama tampil di UI tetap "Munaja" sampai owner memastikan apakah nama app juga diganti.
- 16 Nov (lanjutan): owner memutuskan nama tampil "Munajaa" (sesuai logo). Domain app: apps.munajaapp.com. Webhook Scalev disimpan di dashboard dengan path /api/webhooks/scalev: dibuat alias ke /api/v1/webhooks/scalev (handler sama). Varian produk: id 648177, SKU MUNAJA-01 (dari Hermes).
- 17 Nov: owner memutuskan "Tahlil tambahan (opsional, total 300)" DIHAPUS dari Level 1. Dikerjakan Hermes di VPS (commit 8a1a728 konten + seed, 4320dec migration hide 20261118140000) bersama fitur staff level (d5a94ca, migration 20261118120000 dan 130000). Ketiga commit belum ada di GitHub: menunggu patch dari VPS, orchestrator review + gerbang, lalu merge dengan isi file identik (migration sudah applied di DB live).
- 17 Nov: `scripts/scalev-probe.ts` (read-only) untuk memastikan bentuk respons GET order / list order Scalev nyata cocok dengan parser app tanpa membocorkan data pribadi.
- 17 Nov: probe Scalev nyata (Hermes) pada order lunas produk lain: GET /v3/orders/{id} terbaca parser app (payment_status, status, orderlines variant angka + SKU, paidAt ditemukan). createdAt tidak ditemukan di detail (sweep memakai paidAt dulu, aman). Verdict benar: unknown_variant. Daftar order: format ringkasan, sudah diperbaiki (1e4e435). Sisa: uji order Munajaa nyata (Tes 2).
- 17 Nov: pesan pengingat tahajud/Subuh/Al-Kahfi disetujui owner, dua varian (A dan B) dipakai bergantian. Pengingat tidur ditunda sampai owner menyediakan bank pesan (default orchestrator: launching tanpa bedtime). Brief `docs/briefs/N1-PUSH.md`.
- 18 Nov: owner menyetujui 30 pesan pengingat tidur buatan orchestrator ("pake itu aja yang kamu buat"). Sumber `content/notif-bedtime.v1.json`, diisi ke `notification_templates` (published, aktif) oleh migration 20261119030000. Pilihan "Pengingat tidur" kini tampil di semua mode.

## 2026-12-03: jadwal Subuh untuk kota baru saat onboarding
| # | Keputusan | Alasan | Alternatif ditolak |
|---|-----------|--------|--------------------|
| PF-1 | `PUT /me/location` boleh memanggil provider jadwal salat untuk SATU kota bila belum ada jadwal tersimpan (bukan prinsip "API tidak pernah memanggil provider" untuk kasus lain) | Pembeli pertama di kota baru harus bisa selesai onboarding dalam satu langkah. Panggilan dibatasi: hanya kota tanpa cache, hanya user dengan akses aktif (`set_location` mengecek), maks 6 per 10 menit per user, tunggu maks 10 dtk | Hanya job (pembeli menunggu 15-60 dtk tanpa kepastian) |
| PF-2 | `prayer_sync` mengambil kota semua user aktif yang sudah memilih wilayah, tanpa syarat onboarding selesai | Syarat lama membuat deadlock | - |

## 2026-12-09: aktivasi tidak menunggu webhook (cek langsung ke Scalev)
| # | Keputusan | Alasan | Alternatif ditolak |
|---|-----------|--------|--------------------|
| PULL-1 | Bila aktivasi gagal dan TIDAK ada order tersimpan yang cocok email + HP, server mencari order pembeli di Scalev (`GET /v3/orders?search=<email>&search_field=customer_email`), lalu membaca order lengkap (`GET /v3/orders/{id}`) dan memutuskan lewat `evaluateOrder` + `scalev_apply_order` yang sama dengan worker. Bila akses tercipta, aktivasi dicoba sekali lagi dalam request yang sama | Webhook Scalev datang 1 sampai 3,5 menit setelah bayar (diukur 9 Des). Pembeli yang langsung aktivasi mendapat "Data tidak cocok" walau datanya benar | Pesan "tunggu 5 menit" saja (tetap membingungkan); polling worker lebih sering (beban API, tetap ada jeda) |
| PULL-2 | Hasil daftar (ringkasan) hanya dipakai memilih order mana yang dibaca: email harus sama persis setelah normalisasi, hash HP harus sama, status bukan canceled/closed. Akses hanya dari order lengkap, sama seperti jalur webhook. `p_event_id` null | Pencarian Scalev longgar (email lain ikut muncul) dan ringkasan tidak memuat status bayar atau varian | Memberi akses dari ringkasan |
| PULL-3 | Batas: 3 pencarian per email per 10 menit, 30 per menit untuk semua, maks 2 order dibaca per pencarian, tunggu maks 8 dtk (kerja tetap selesai di belakang bila lewat). Pencarian hanya terjadi SETELAH gerbang batas aktivasi (per email/HP/IP) lolos | Menjaga kuota API Scalev dan mencegah aktivasi dipakai untuk membanjiri Scalev | Tanpa batas |
| PULL-4 | Order dibaca penuh hanya bila email DAN HP cocok, jadi lama respons untuk HP salah tidak bergantung pada isi Scalev. Sisa kebocoran kecil: orang yang sudah tahu email + HP sebuah order bisa melihat dari lama respons bahwa order itu ada tapi belum lunas. Diterima: pasangan itu sudah bukti kepemilikan menurut aturan aktivasi | Mencegah oracle "email ini pernah order" | Selalu baca order (lebih banyak panggilan API) |
| PULL-5 | Log hanya `order_id`, hasil, dan alasan karantina. Tanpa email, HP, atau nama. Kunci batas email = HMAC(pepper) | Aturan log di CLAUDE.md | - |

## 2026-12-09: EQuran menambah notice `deprecation`, semua jadwal ditolak
| # | Keputusan | Alasan | Alternatif ditolak |
|---|-----------|--------|--------------------|
| EQ-1 | Request jadwal pindah dari POST (body JSON) ke GET (query `provinsi`, `kabkota`, `bulan`, `tahun`) | Respons POST EQuran kini membawa notice: POST dimatikan 31 Jan 2027. Respons GET identik isinya (dicek 9 Des untuk Kota Jakarta Desember 2026) | Tetap POST sampai Januari |
| EQ-2 | Level atas respons tidak lagi strict: kunci selain `code`, `message`, `data` diabaikan dan dicatat di log (`unexpected_top_level_keys`). Isi `data` dan baris `jadwal` tetap strict | Kunci `deprecation` membuat SEMUA bulan semua kota ditolak (517/517 gagal), jadi kota baru macet di onboarding dan jadwal Januari user lama akan gagal mulai 24 Des. Kunci tambahan di luar `data` tidak membawa angka jadwal | Tetap strict di semua level (rapuh terhadap metadata baru) |
| EQ-3 | Selisih cek silang 7-8 menit di kota dataran tinggi (Bandung, Bogor, Garut, Wonosobo, Kerinci, dst.) tetap `needs_review`, tidak diubah | Tidak memblokir pembeli (hanya tanda di kesehatan admin). Kemungkinan karena ketinggian/ihtiyat Kemenag; perlu keputusan owner apakah toleransi 6 menit dinaikkan. Needs verification | Menaikkan toleransi tanpa sumber |

## 2026-12-09: SCALEV-SWEEP-FIX
| # | Keputusan | Alasan | Alternatif ditolak |
|---|-----------|--------|--------------------|
| SW-1 | Param halaman Scalev `next_cursor`; fake test hanya membaca `next_cursor` | Diukur Hermes di VPS: `cursor` diabaikan, 8 halaman = halaman 1. Fake lama membaca `cursor` sehingga menutupi bug | - |
| SW-2 | Timeout client 30 dtk default, `SCALEV_HTTP_TIMEOUT_MS` (1-120 dtk) | Lonjakan 7-7,6 dtk terukur; 10 dtk membuat 41 job dead | Kecilkan page_size (terukur tidak lebih cepat) |
| SW-3 | Batas waktu total sweep 200 dtk (di luar brief) | 16 panggilan x 30 dtk melewati lease job 300 dtk | Naikkan lease untuk semua job |
| SW-4 | 41 job sweep dead tidak di-requeue | Sweep tiap 10 menit menutup jendela yang sama; requeue hanya mengulang | Requeue manual |

## 2026-12-09: keputusan owner, order dibatalkan/refund setelah akses aktif
- Owner memilih opsi a ("biarin"): akses pembeli tetap aktif bila order dibatalkan atau di-refund di Scalev setelah lunas. Tidak ada pencabutan otomatis dan tidak ada antrean tinjauan admin baru. Perilaku yang ada tetap: bila event perubahan status sampai, order hanya ditandai `post_payment_change` (Q7). Ditinjau ulang bila refund mulai sering.

## 2026-12-11: aktivasi tanpa password (keputusan owner "A + ya")
| # | Keputusan | Alasan | Alternatif ditolak |
|---|-----------|--------|--------------------|
| ACT-NP-1 | `POST /auth/activate` cukup email + HP order. Akun dibuat tanpa baris `auth_credentials`, sesi langsung dibuka | Data 14 order (9-10 Des): pembeli yang sudah aktivasi kembali ke halaman Aktivasi karena sesi hilang saat pindah dari browser WA/IG ke Chrome, lalu lupa password atau tidak tahu harus ke Masuk | Tetap minta password saat aktivasi (gesekan terbesar di awal) |
| ACT-NP-2 | Selama akun belum punya password, email + HP yang sama membuka sesi lagi (`activate_account` mengembalikan `returning: true`, event `signed_in_order_proof`). Syarat: bukan akun ber-role, order terhubung ke akun ini, HP cocok, `verified_via = scalev_api`, lunas, tidak diblokir CS. Tanpa batas waktu (owner) | Pembeli yang belum buat password tidak terkunci | Batas 7 hari (owner memilih tanpa batas) |
| ACT-NP-3 | Setelah password ada, email + HP tidak membuka sesi (jawaban `ACTIVATION_FAILED` generik). Jalurnya Masuk atau Lupa password | Password jadi bukti utama begitu dibuat | - |
| ACT-NP-4 | Password pertama lewat `POST /me/password` tanpa `current_password` (`app_private.password_set_first`, gagal bila password sudah ada). Perangkat lain TIDAK dikeluarkan. Event `password_set` | Belum ada password lama untuk ditanyakan; sesi sudah membuktikan order | Wajib reset lewat halaman lupa password |
| ACT-NP-5 | `get_access` menambah `has_password`. Beranda menampilkan kartu "Buat password" setiap dibuka sampai ada | Pengingat permanen tanpa memblokir | Wajib buat password sebelum masuk beranda |
| ACT-NP-6 | `reset_password_self` juga membuat password untuk akun tanpa password | Pembeli yang memakai halaman Lupa password tetap berhasil | - |
| ACT-NP-7 | Onboarding tetap 1 layar wilayah (GPS otomatis + daftar), tidak dihapus. Langkah "Selamat datang" dihapus. Tombol "Mulai perjalanan" tidak lagi menunggu jadwal Subuh siap | Tanpa zona waktu, sesi tahajud dan level tidak bisa dihitung (`complete_onboarding` butuh zona waktu). Jadwal yang belum siap tidak boleh memblokir pembeli | Langsung ke beranda tanpa wilayah (program_start_date kosong, sesi tidak tercatat) |
| ACT-NP-8 | Jadwal Subuh tetap dari provider. Usulan owner "ganti dengan estimasi waktu bangun" tidak diterapkan: user tetap bisa mengisi jam Subuh sendiri (mode manual di Pengaturan, sudah ada) | Jam Subuh menentukan jendela tahajud dan pengingat. Provider sudah stabil setelah fix 9 Des. Jam yang diisi user boleh, jam karangan app tidak | Estimasi buatan app |
| ACT-NP-9 | Risiko yang diterima owner: siapa pun yang tahu email + HP order bisa masuk ke akun yang belum punya password. Mitigasi tetap: batas per email/HP/pasangan/IP, jawaban generik, batas 3 perangkat, audit `auth_events` | Sama kuatnya dengan reset email + HP yang sudah berlaku sejak 13 Nov | - |
