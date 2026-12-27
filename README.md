# SIMPEL BDK Bandung

Sistem Informasi Manajemen Persediaan dan Logistik **Balai Diklat Keagamaan Bandung**.

Antarmuka web statis (Portal Pegawai & Panel Admin) disajikan lewat GitHub Pages agar terbuka cepat di seluruh perangkat tanpa iframe Google, sedangkan seluruh autentikasi sesi, hak akses berbasis peran (Admin / Super Admin), serta baca/tulis data persediaan dan bon permintaan dijalankan di Google Apps Script & Google Sheets milik akun resmi **`persediaanbdkbandung@gmail.com`**.

- **Alamat Live:** `https://bdkbandung.github.io/simpel/`
- **Keamanan:** Tidak ada password, token sesi, atau kode backend sensitif di dalam repository publik ini.

## Struktur Folder

```text
simpel/
  docs/                 Website statis untuk GitHub Pages (branch main, folder /docs)
    index.html          Kerangka Portal Pegawai & Panel Admin (Version 17)
    .nojekyll           Nonaktifkan pemrosesan Jekyll di GitHub Pages
    assets/
      style.css         Gaya visual SIMPEL V2 + tata letak responsif & cetak bon
      common.js         Utilitas bersama & klien JSON RPC (fetch ke Apps Script Persediaan)
      portal.js         Logika Portal Pegawai (permintaan barang & lacak status)
      admin.js          Logika Panel Admin (dashboard, stok masuk/keluar, opname, peran)
  tests/
    cek.js              Uji keamanan (0 password/NIP/rahasia), sintaks JS, & integritas HTML
```

## Pengujian Lokal

```bash
node --check docs/assets/common.js
node --check docs/assets/portal.js
node --check docs/assets/admin.js
node tests/cek.js
```
