<?php
/**
 * ECOSORT - DOKUMENTASI FILE
 * Peran folder: Subfolder konfigurasi backend. File PHP di sini menyiapkan koneksi dan konfigurasi akses database yang dipakai endpoint lain.
 * Peran file: Pusat koneksi database. Menyediakan konfigurasi koneksi PDO dan fungsi getDatabaseConnection() agar seluruh endpoint memakai koneksi yang konsisten.
 * Penjelasan alur kode:
 * - Memuat dependensi/config yang dibutuhkan oleh endpoint (jika ada).
 * - Membaca metode HTTP dan/atau payload request sesuai kebutuhan file.
 * - Memvalidasi identitas, hak akses, parameter, dan data sebelum query dijalankan.
 * - Menjalankan query database dengan PDO/prepared statement bila file mengakses database.
 * - Mengirim hasil atau pesan kegagalan dalam format respons yang ditentukan file.
 * PETA RUBRIK PENILAIAN TAHAP 5:
 * - Backend/request: Titik koneksi database: DSN, host, nama database, charset, kredensial, PDO options, dan penanganan error koneksi.
 * - Database: telusuri getDatabaseConnection(), nama tabel, dan query SQL di bawah.
 * - CRUD: cocokkan SELECT=Read, INSERT=Create, UPDATE=Update, DELETE/soft-delete=Delete sesuai operasi yang benar-benar tersedia.
 * - Keamanan: periksa helper autentikasi/role, validasi server-side, prepared statement, session, dan hashing password bila relevan.
 * Catatan: rincian fungsi dan blok kode dijelaskan pada PDF panduan terpisah.
 */

/**
 * KONFIGURASI KONEKSI DATABASE
 * Tujuan: menjadi satu pintu pembuatan koneksi PDO untuk endpoint API.
 * Database pada konfigurasi: ecosort_db; koneksi MySQL/MariaDB dengan charset utf8mb4.
 * Fungsi utama: getDatabaseConnection(): PDO.
 * Pengaturan penting: ERRMODE_EXCEPTION, FETCH_ASSOC, EMULATE_PREPARES=false.
 * Keamanan/catatan asistensi: kredensial database saat ini ditulis di file konfigurasi (periksa sebelum deployment; pindahkan ke environment variable/konfigurasi di luar web root untuk produksi). Jangan menampilkan password database saat demo.
 */
// Membuat/mengembalikan koneksi PDO; opsi mengaktifkan exception dan prepared statement.
function getDatabaseConnection(): PDO
{
    $host = '127.0.0.1';
    $dbname = 'ecosort_db';
    $username = 'root';
    $password = '';

    // DSN menentukan server, nama database, dan charset koneksi PDO.
$dsn = "mysql:host={$host};dbname={$dbname};charset=utf8mb4";

    // SQLI-PREVENTION: native PDO prepares memisahkan nilai parameter dari struktur SQL.
    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ];

    return new PDO(
        $dsn,
        $username,
        $password,
        $options
    );
}
