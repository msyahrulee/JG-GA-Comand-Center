# JG-GA Holding Command Center

Aplikasi web operasional **General Affairs (GA)** terpusat untuk **PT Jhonlin Group** (27 Unit Bisnis + 8 Departemen Privat termasuk *Private Garden & Nursery* dan *Private Dining Hall*).

Dibangun dengan **Pure HTML5, CSS3, dan Vanilla JavaScript (ES6+ modular)** tanpa *build step* lokal — ringan, *offline-first* (PWA), siap jalan langsung di laptop kantor dengan hak akses terbatas, serta siap di-host gratis di **GitHub Pages**.

## Fitur Utama

1. **Dashboard Holding** (`js/pages/dashboard.js`)
   - Ringkasan KPI lintas 27 unit bisnis & 8 departemen privat dengan filter unit & periode.
   - Peringatan otomatis jatuh tempo kontrak armada (**H-30 / H-7**) dan tagihan Payment Plan **overdue**.
   - Grafik SVG murni (Distribusi Status Payment Plan & Komitmen Biaya per Unit) serta feed Audit Trail terbaru.
2. **Penomoran Dokumen Otomatis** (`js/pages/documents.js`)
   - Generator nomor surat anti-duplikasi (`001/JG-GA/EXT/XII/2026`), klasifikasi (`INT`, `EXT`, `BA`, `MEMO`, `ST`, `SPK`), pemeriksa duplikat, cetak ringkasan, dan salin cepat **TSV**.
3. **Rental Fleet & Driver** (`js/pages/fleet.js`)
   - Pendataan kendaraan sewa, vendor, penugasan driver, log perawatan/servis per kendaraan, rekap biaya bulanan per unit bisnis, serta peringatan kontrak H-30 / H-7.
4. **Payment Plan Administration** (`js/pages/payment-plan.js`)
   - Siklus penuh (`Draft` → `Submitted` → `Verified` → `Paid`), panel **cross-check total audit ketat**, rekap vendor, jadwal jatuh tempo, pemeriksa anomali pra-ekspor, serta ekspor **TSV** & **CSV**.
5. **Stock Opname Multi-Lokasi** (`js/pages/stock-opname.js`)
   - Pemantauan aset & inventaris lintas lokasi (*Rumah Plajau, Rumah Banjar, Jhonlin Lestari, Hanggar, Lantai 7, Private Garden & Nursery, Private Dining Hall*).
   - Hitung otomatis selisih (`delta`), laporan variansi, dan **konfirmasi manual eksplisit** oleh Admin/Superintendent (tanpa *auto allocate*).
6. **Smart Excel / CSV / TSV Auto-Mapping Data Loader** (`js/importers/data-loader.js`)
   - Tersedia di seluruh modul utama (Unit, Dokumen, Fleet, Payment Plan, Stock Opname).
   - Membaca `.xlsx` / `.xls` (SheetJS CDN dengan fallback offline), `.csv`, `.tsv`, dan tempel langsung (*clipboard paste*) dari Excel/Google Sheets.
   - Auto-deteksi pemisah (`,`, `;`, `\t`), pemilih *sheet* Excel, deteksi baris header asli melewati judul laporan, pemetaan sinonim ID/EN otomatis dengan lencana kepercayaan, pembersihan format `Rp` & tanggal Excel, pratinjau validasi 10 baris, mode **Upsert / Append**, profil mapping tersimpan, serta contoh data & unduh template `.csv`.
7. **Master Data, Supabase Sync & Utilitas Eksekutif** (`js/pages/settings.js`, `js/pages/activity.js`)
   - Role/PIC switching (`Syahrul` Admin, `Agil Megiansah` Superintendent, dan seluruh GA Officer) dengan jejak audit (`created_by`, `updated_by`, `updated_at`).
   - Command Palette global (`Ctrl + K`), Backup/Restore `.json`, pengingat usia backup, ekspor semua modul ke `.xlsx`/`.tsv`, serta sinkronisasi dua arah opsional ke Supabase (`jg_ga_*`).

## Deployment (GitHub Pages)

1. Push seluruh isi repositori ke branch `main`.
2. Buka **Settings → Pages** di GitHub, pilih **Deploy from a branch** (`main` / root `/`).
3. (Opsional) Untuk sinkronisasi cloud Supabase:
   - Jalankan `supabase/jg_ga_schema.sql` di SQL Editor Supabase.
   - Masukkan `url` dan `anonKey` pada `js/config.js` (atau langsung melalui menu **Master Data & Sistem → Supabase & Sync Console**). Nilai kosong di `localStorage` tidak pernah menimpa nilai default di `js/config.js`.
