# Brief SCALEV-SWEEP-FIX: cursor pagination rusak + timeout sweep

Basis: `main` terbaru (`45e699c` atau lebih baru). Branch: `claude/scalev-sweep-fix`. Aturan kerja: `CLAUDE.md`.
Sumber temuan: pengukuran read-only langsung ke Scalev API dari VPS, 9 Des 2026. Tidak ada kode yang diubah saat investigasi.

## Ringkasan

`scalev_sweep` (jaring pengaman kalau webhook Scalev hilang) **tidak pernah membaca order lebih lama dari 25 terbaru**, karena nama parameter cursor salah. Akibatnya 41 job `dead` dengan error `Timeout after 10000 ms`, dan cakupan data sweep praktis nol.

Dua masalah terpisah, keduanya harus diperbaiki:

| # | Masalah | Lokasi | Bukti |
|---|---|---|---|
| A | Param cursor salah: app kirim `cursor`, Scalev hanya menerima `next_cursor` | `src/server/scalev/client.ts:243` | 8 halaman berturut-turut mengembalikan order ID yang **sama** |
| B | Timeout 10s hardcoded, tidak bisa diatur dari env; satu spike lambat mematikan seluruh job | `src/server/scalev/client.ts:210`, `src/server/jobs/services.ts:64` | spike latensi terukur 7,00s dan 7,60s (70-76% dari batas) |

## Bukti pengukuran (9 Des 2026, read-only)

### A. Cursor

Response Scalev mengembalikan key `next_cursor`:

```
key response: ['data','has_next','has_previous','is_paginated','next_cursor','page_size','previous_cursor']
'next_cursor' ada: True | 'cursor' ada: False
panjang next_cursor: 230 char
```

Uji dengan cursor dari halaman 1:

```
page1               -> ids=['01a25aa7','01a25a8d','01a25a7c']
param 'cursor'      -> ids=['01a25aa7','01a25a8d','01a25a7c']  = SAMA  -> cursor DIABAIKAN
param 'next_cursor' -> ids=['01a1b6e4','01a1af3a','01a1947c']  = BEDA  -> berfungsi
```

Simulasi 8 halaman persis seperti app:

```
kirim param 'cursor'      : halaman unik 1 dari 8  (semua page 1)
kirim param 'next_cursor' : halaman unik 8 dari 8  (data lebih tua terjangkau)
```

Efek samping: sweep melakukan 16 request berurutan (2 status x 8 halaman) yang membaca **halaman yang sama berulang**, sehingga peluang kena timeout naik tanpa menambah cakupan data.

### B. Latensi

Satu siklus sweep penuh (paid+settled, page_size=25, 8 halaman):

```
TOTAL 13.19s / 16 request | terlama 1.70s | request >10s: 0
```

Distribusi 20 sampel halaman 1:

```
min=0.42s  p50=0.58s  p90=2.39s  max=4.30s
```

Pengukuran sebelumnya menangkap spike **7.60s** dan **7.00s**. Median normal, tetapi ekor distribusinya menyentuh batas 10s.

### page_size: JANGAN dikecilkan

| page_size | min | median | max |
|---|---|---|---|
| 10 | 0.36s | 0.65s | 1.10s |
| 25 | 0.51s | 0.57s | 0.75s |

page_size 25 sedikit lebih cepat. Pengukuran lain: page_size 10 median 1.95s vs page_size 25 median 0.63s. Mengecilkan page_size tidak menyelesaikan apa pun dan hanya menambah jumlah request.

## Tugas

1. **Perbaiki nama param cursor** di `src/server/scalev/client.ts:243`:
   ```ts
   if (opts.cursor) q.set("cursor", opts.cursor);        // sekarang (salah)
   if (opts.cursor) q.set("next_cursor", opts.cursor);   // seharusnya
   ```
   Pembacaan response tidak perlu diubah: `parseOrderPage` sudah membaca `next_cursor` lebih dulu (`client.ts:195`).

2. **Perbaiki fake supaya tidak menutupi bug.** `tests/unit/server/scalev-fake.ts:102` juga membaca `url.searchParams.get("cursor")`, sehingga test lama tetap hijau meskipun client salah. Ubah fake agar membaca `next_cursor` (meniru Scalev sebenarnya). Tanpa ini, regresi yang sama bisa lolos lagi.

3. **Tambah test regresi** di `tests/unit/server/scalev-sweep.test.ts`:
   - Sweep 3 halaman mengembalikan order ID yang **berbeda** tiap halaman (bukan halaman 1 berulang).
   - Assert URL yang dikirim client memuat `next_cursor=` dan **tidak** memuat `cursor=` (kecuali sebagai bagian `next_cursor`).
   - Assert order lama (di halaman 3) ikut ter-enqueue sebagai synthetic event.

4. **Buat timeout bisa diatur dari env.** Tambah `SCALEV_HTTP_TIMEOUT_MS` di `src/server/scalev/config.ts` (pola sama seperti `SCALEV_MIN_AMOUNT_IDR`: angka valid, kalau kosong/tidak valid pakai default). Naikkan default dari `10_000` menjadi `30_000` di `client.ts:210`, dan oper nilainya dari `services.ts:64` ke constructor `ScalevClient`. Dokumentasikan di `deploy/env.example`.

5. **Jangan ubah** `PAGE_SIZE = 25` dan `MAX_PAGES = 8` di `src/server/scalev/sweep.ts`. Ukuran itu sudah terbukti paling cepat.

6. **Jangan sentuh** jalur webhook (`intake.ts`) dan logika pemberian akses. Perubahan hanya di client, config, services, fake, dan test.

7. Setelah perbaikan ter-deploy, job `dead` yang lama **tidak** akan hidup sendiri. Itu tugas terpisah (requeue manual oleh operator, butuh izin owner). Jangan requeue dari dalam kode atau migrasi.

## Kepemilikan

`src/server/scalev/client.ts`, `src/server/scalev/config.ts`, `src/server/jobs/services.ts`, `deploy/env.example`, `tests/unit/server/scalev-fake.ts`, `tests/unit/server/scalev-sweep.test.ts`, `tests/unit/server/scalev-client.test.ts`, `docs/sessions/SCALEV-SWEEP-FIX.md`, baris STATUS + entri SESSION_LOG milikmu.
Tidak ada migration baru. Tidak ada perubahan skema.

## Selesai

`pnpm typecheck && pnpm lint && pnpm test && pnpm test:db` hijau.
Laporan `docs/sessions/SCALEV-SWEEP-FIX.md` wajib memuat:
- bukti test regresi gagal sebelum fix dan lulus sesudahnya (tempel output),
- cara operator memverifikasi di production: `select job_type, status, count(*) from public.jobs where job_type='scalev_sweep' group by 1,2;` (setelah deploy, `dead` tidak boleh bertambah),
- catatan bahwa spike latensi Scalev masih mungkin terjadi, dan nilai `SCALEV_HTTP_TIMEOUT_MS` yang dipakai.

Push ke `claude/scalev-sweep-fix`, kirim ringkasan ke orchestrator.
