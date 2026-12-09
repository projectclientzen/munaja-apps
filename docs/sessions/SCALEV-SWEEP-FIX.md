# SCALEV-SWEEP-FIX (2026-12-09)

Brief: `docs/briefs/SCALEV-SWEEP-FIX.md` (temuan Hermes dari VPS, read-only). Dikerjakan di branch sesi `claude/dreamy-mendel-a1cvcl` (aturan sesi hanya mengizinkan push ke branch itu), bukan `claude/scalev-sweep-fix`.

## Yang diubah
| File | Perubahan |
|---|---|
| `src/server/scalev/client.ts` | Halaman berikutnya diminta dengan `next_cursor` (bukan `cursor`). Timeout default 10 dtk menjadi 30 dtk (`DEFAULT_SCALEV_TIMEOUT_MS`) |
| `src/server/scalev/config.ts` | `SCALEV_HTTP_TIMEOUT_MS` (bilangan bulat 1000-120000 ms; selain itu pakai default) |
| `src/server/jobs/services.ts` | Nilai itu dioper ke `ScalevClient` |
| `src/server/scalev/sweep.ts` | Tambahan di luar brief: batas waktu total 200 dtk per sweep (`SWEEP_BUDGET_MS`). PAGE_SIZE 25 dan MAX_PAGES 8 tidak diubah |
| `tests/unit/server/scalev-fake.ts` | Fake membaca `next_cursor` saja, seperti Scalev. Param `cursor` diabaikan dan memberi halaman 1 lagi |
| `deploy/env.example` | `SCALEV_HTTP_TIMEOUT_MS=` dengan penjelasan |

Alasan batas waktu: 2 status x 8 halaman x 30 dtk = 480 dtk, lebih dari lease job 300 dtk. Job yang melewati lease bisa diambil worker lain. Sweep yang kehabisan waktu menyimpan apa yang sudah ia catat, menulis log `scalev_sweep_budget_spent`, dan sweep berikutnya (10 menit) melanjutkan. Panggilan pertama selalu jalan.

Tidak disentuh: jalur webhook (`intake.ts`), logika pemberian akses, skema DB. Tidak ada migration. Job `dead` lama tidak di-requeue dari kode.

## Bukti test regresi

Sebelum fix (fake sudah meniru Scalev, client masih mengirim `cursor`):
```
   × listing orders (NEEDS_VERIFICATION) > asks for the store, the payment status and 25 per page, and passes the cursor on 6ms
     → expected null to be 'abc' // Object.is equality
   × SCALEV-11 the sweeper finds paid orders whose webhook never came > follows the cursor to the next page, and stops at the page limit 31ms
     → expected { heal: { given_up: +0, …(1) }, …(5) } to match object { listed: 3, enqueued: 3 }
   × SCALEV-11 the sweeper finds paid orders whose webhook never came > regression 9 Dec 2026: pages are asked with next_cursor, so page 3 is not page 1 again 23ms
     → expected [ { method: 'GET', …(3) }, …(7) ] to have a length of 3 but got 8
   × SCALEV-11 the sweeper finds paid orders whose webhook never came > stops paging when the time budget is spent, keeps what it filed, and says so 27ms
     → expected { heal: { given_up: +0, …(1) }, …(5) } to match object { listed: 1, enqueued: 1, …(1) }
   × SCALEV-11 the sweeper finds paid orders whose webhook never came > stops at a page that lies entirely outside the window; a partly old page is read on (T9 F9) 24ms
     → expected [ { method: 'GET', …(3) }, …(7) ] to have a length of 2 but got 8
      Tests  5 failed | 33 passed (38)
```

Sesudah fix:
```
 Test Files  3 passed (3)
      Tests  45 passed (45)
```

Test baru:
- `scalev-sweep.test.ts`: "regression 9 Dec 2026: pages are asked with next_cursor, so page 3 is not page 1 again" (3 halaman, ID berbeda, URL tanpa `cursor=`, order lama di halaman 3 ikut tercatat sebagai event sintetis).
- `scalev-sweep.test.ts`: batas waktu habis, sweep berhenti, `stoppedEarly: true`.
- `scalev-config.test.ts`: `SCALEV_HTTP_TIMEOUT_MS` valid dan tidak valid.
- `scalev-client.test.ts`: param `next_cursor` terkirim, `cursor` tidak.

## Gerbang
- `pnpm typecheck`: 0 error
- `pnpm lint`: 0 error
- `pnpm test`: 89 file, 1648 lulus, 3 skip
- `pnpm test:db`: 18 file, 374 lulus
- E2E tidak dijalankan.

## Verifikasi di production (operator)
```sql
select job_type, status, count(*) from public.jobs where job_type = 'scalev_sweep' group by 1, 2;
```
Catat angka `dead` sebelum deploy. Setelah deploy, angka itu tidak boleh bertambah, dan baris `done` harus bertambah tiap 10 menit.
Log worker: `journalctl -u munaja-worker | grep -E "scalev_sweep|Timeout"`. `scalev_sweep_budget_spent` sesekali wajar; bila sering, laporkan.

## Catatan
- Lonjakan latensi Scalev (7-7,6 dtk terukur) masih bisa terjadi. Timeout default sekarang 30000 ms. `SCALEV_HTTP_TIMEOUT_MS` tidak perlu diisi kecuali lonjakan lebih dari 30 dtk terlihat.
- Timeout yang sama dipakai GET order (webhook) dan pencarian saat aktivasi. Aktivasi tetap menunggu maks 8 dtk (`PULL_WAIT_MS`); kerja di belakang boleh selesai sampai 30 dtk.
- Sesudah deploy, sweep untuk pertama kalinya membaca order lebih lama dari 25 terbaru (jendela 72 jam / 14 hari untuk deep). Order lunas yang webhook-nya hilang akan tercatat dan lewat GET seperti biasa. Bila ada order produk lain di toko yang sama, order itu disaring varian.
- 41 job `dead` lama tidak hidup sendiri dan tidak perlu di-requeue: sweep baru yang berjalan tiap 10 menit sudah menutup jendela yang sama.
