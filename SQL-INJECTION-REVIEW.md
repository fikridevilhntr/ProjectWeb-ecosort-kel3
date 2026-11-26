# Laporan Penanganan SQL Injection EcoSort

## Ringkasan

Pemeriksaan terhadap query PHP di folder `api/` menemukan bahwa nilai dinamis yang dipakai dalam query umumnya dikirim melalui PDO `prepare()` dan `execute()`/`bindValue()`. Pada konfigurasi PDO, `PDO::ATTR_EMULATE_PREPARES` juga dinonaktifkan.

Dalam cakupan pemeriksaan ini, tidak ditemukan query yang menggabungkan input request mentah ke dalam SQL. Karena itu, daftar di bawah adalah **lokasi pencegahan SQL Injection**, bukan daftar file yang terbukti memiliki celah SQL Injection. Ini bukan jaminan bahwa seluruh aplikasi atau konfigurasi produksinya bebas dari semua jenis kerentanan.

## Cara menemukan penanda di kode

- Cari `SQLI-PREVENTION` untuk melihat penjelasan mekanisme dan kasus SQL dinamis yang aman.
- Cari `RUBRIK DATABASE/SQL` untuk melihat query yang memakai prepared statement atau query tetap.
- Cari `RUBRIK SQL` untuk melihat pemanggilan `execute()`/`bindValue()` yang memasukkan parameter.

Nama file dan fungsi/aksi di bawah menjadi petunjuk lokasi yang lebih stabil daripada nomor baris, karena nomor baris dapat berubah setelah pengeditan.

## Lokasi utama untuk presentasi

| File | Bagian yang ditunjukkan | Penanganan |
|---|---|---|
| `api/config/database.php` | `getDatabaseConnection()` dan opsi PDO | Satu konfigurasi koneksi; prepared statement native diaktifkan dengan `PDO::ATTR_EMULATE_PREPARES => false`. |
| `api/require-auth.php` | `ecosort_require_any_role()` dan `ecosort_record_activity()` | ID pengguna dan data log aktivitas dikirim sebagai parameter query. |
| `api/auth/login.php` | Pencarian akun berdasarkan email | Email menggunakan placeholder `:email`; bukan disisipkan ke teks SQL. |
| `api/auth/register.php` | Pengecekan email, penyimpanan akun, preferensi, dan log | Data registrasi dikirim melalui placeholder PDO dan `execute()`. |
| `api/auth/google-login.php` | Pencarian `google_id`/email, update, dan pembuatan akun | Ada komentar `SQLI-PREVENTION`; token Google dan data akun diperlakukan sebagai parameter. |
| `api/auth/check-session.php` | Pencarian akun dari sesi | ID sesi divalidasi dan menjadi parameter `:id`. |
| `api/auth/logout.php` | Penyimpanan log saat logout | Nilai log dikirim melalui parameter PDO. |
| `api/history.php` | GET/POST/PUT/DELETE riwayat klasifikasi | ID dan `user_id` memakai parameter; kondisi `user_id` juga membatasi akses ke data milik pengguna terkait. |
| `api/profile.php` | Baca profil, foto, update profil, dan password | Nilai profil/foto/ID akun dikirim menggunakan prepared statement dan parameter bind. |
| `api/preferences.php` | Baca dan simpan preferensi | `user_id` dari sesi dan nilai preferensi dikirim sebagai parameter. |
| `api/activity.php` | Daftar aktivitas admin dan pengguna | Query pengguna memakai parameter; query admin adalah query tetap tanpa input request. |
| `api/dataset-items.php` | Daftar dan CRUD dataset | ID, nama, deskripsi, dan data lainnya memakai prepared statement; query duplikat juga di-prepare. |
| `api/waste-types.php` | Daftar dan CRUD jenis sampah | Nilai pencarian/perubahan dikirim sebagai parameter PDO. |
| `api/handling-guides.php` | Daftar dan CRUD panduan | Nilai ID, kategori, dan isi panduan memakai parameter PDO. |
| `api/map-points.php` | Baca, cek duplikat, dan CRUD titik peta | Nilai lokasi dan ID memakai parameter PDO. |
| `api/superadmin-users.php` | Daftar, tambah, ubah, dan nonaktifkan pengguna | Nilai akun dan ID target memakai parameter PDO. |
| `api/settings.php` | GET/PUT pengaturan | `key` diikat sebagai parameter. Komentar `SQLI-PREVENTION` menjelaskan bahwa tambahan klausa SQL hanya fragmen tetap, bukan input request. |
| `api/model-evaluations.php` | Baca dan simpan evaluasi model | Query yang menerima nilai memakai prepared statement. Komentar `SQLI-PREVENTION` menandai pilihan query/kolom tetap yang bergantung pada skema. |
| `api/subadmin-dashboard.php` | Statistik aktivitas Sub Admin | Parameter query dikirim melalui `execute()`; komentar `SQLI-PREVENTION` menjelaskan placeholder dibuat dari daftar jenis aktivitas tetap. |
| `api/superadmin-dashboard.php` | Filter periode statistik | Komentar `SQLI-PREVENTION` menjelaskan kondisi tanggal dipilih dari fragmen tetap berdasarkan pilihan periode yang divalidasi. |
| `api/test-connection.php` | Tes koneksi dan nama database | Query diagnostik tetap, tidak menerima input request sebagai bagian SQL. |

## Catatan untuk menjelaskan ke dosen

Prepared statement memisahkan struktur/perintah SQL dari nilai data. Contohnya, `WHERE email = :email` menetapkan struktur query, sedangkan alamat email dikirim melalui `execute(['email' => $email])`. Isi email lalu diperlakukan sebagai data, bukan sebagai perintah SQL.

Query yang dibangun dari beberapa fragmen di `settings.php`, `model-evaluations.php`, `subadmin-dashboard.php`, dan `superadmin-dashboard.php` hanya memakai pilihan atau fragmen tetap yang dikendalikan kode. Nilai yang berasal dari pengguna tetap diikat sebagai parameter. Nama tabel/kolom atau bagian sintaks SQL tidak dapat diganti dengan placeholder PDO, sehingga bagian semacam itu harus dipilih dari daftar tetap, bukan dari input bebas.

Validasi input dan autentikasi/otorisasi adalah lapisan keamanan tambahan; keduanya tidak menggantikan prepared statement.

## Catatan konfigurasi produksi

`api/config/database.php` saat ini menyimpan kredensial langsung di file dan memakai akun `root` tanpa password. Untuk produksi, pindahkan rahasia ke environment variable atau konfigurasi di luar web root, dan gunakan akun database dengan hak minimum. Hal ini bukan bukti SQL Injection, tetapi penting untuk membatasi dampak jika terjadi masalah keamanan lain.
