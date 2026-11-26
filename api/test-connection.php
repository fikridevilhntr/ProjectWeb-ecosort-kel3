<?php
/**
 * ECOSORT - DOKUMENTASI FILE
 * Peran folder: Folder endpoint backend. File PHP di sini menerima request dari frontend, memvalidasi sesi/role dan data, berinteraksi dengan database, lalu mengirim respons.
 * Peran file: Endpoint diagnostik pengembangan. Menguji apakah PHP berjalan dan apakah koneksi PDO ke database berhasil; sebaiknya tidak dibuka pada server produksi.
 * Penjelasan alur kode:
 * - Memuat dependensi/config yang dibutuhkan oleh endpoint (jika ada).
 * - Membaca metode HTTP dan/atau payload request sesuai kebutuhan file.
 * - Memvalidasi identitas, hak akses, parameter, dan data sebelum query dijalankan.
 * - Menjalankan query database dengan PDO/prepared statement bila file mengakses database.
 * - Mengirim hasil atau pesan kegagalan dalam format respons yang ditentukan file.
 * PETA RUBRIK PENILAIAN TAHAP 5:
 * - Backend/request: Diagnostik koneksi PDO; hanya untuk pengujian, jangan dibiarkan terbuka di produksi.
 * - Database: telusuri getDatabaseConnection(), nama tabel, dan query SQL di bawah.
 * - CRUD: cocokkan SELECT=Read, INSERT=Create, UPDATE=Update, DELETE/soft-delete=Delete sesuai operasi yang benar-benar tersedia.
 * - Keamanan: periksa helper autentikasi/role, validasi server-side, prepared statement, session, dan hashing password bila relevan.
 * Catatan: rincian fungsi dan blok kode dijelaskan pada PDF panduan terpisah.
 */

/**
 * ENDPOINT DIAGNOSTIK KONEKSI
 * Tujuan: menguji apakah PHP berjalan dan koneksi database dapat dibuat.
 * Fungsi: menampilkan tahapan diagnostik dan menangkap exception koneksi.
 * Catatan keamanan: endpoint diagnostik sebaiknya hanya dipakai lokal saat pengembangan, tidak dipublikasikan pada server produksi karena detail error dapat membantu pihak lain memetakan konfigurasi.
 */
ini_set('display_errors', '1');
ini_set('display_startup_errors', '1');
error_reporting(E_ALL);

header('Content-Type: text/plain; charset=utf-8');

echo "1. PHP BERJALAN\n";

try {

    require_once __DIR__ . '/config/database.php';

    echo "2. FILE DATABASE BERHASIL DIMUAT\n";

    // Membuka koneksi database melalui konfigurasi pusat.
$pdo = getDatabaseConnection();

    echo "3. KONEKSI PDO BERHASIL\n";

// RUBRIK DATABASE/SQL: query SELECT langsung dipakai untuk membaca data tetap; jangan masukkan input pengguna ke query langsung.
    $database = $pdo->query(
        "SELECT DATABASE()"
    )->fetchColumn();

    echo "4. DATABASE AKTIF: " . $database . "\n";

} catch (Throwable $e) {

    http_response_code(500);

    echo "ERROR: " . $e->getMessage() . "\n";
}
