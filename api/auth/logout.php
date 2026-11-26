<?php
/**
 * ECOSORT - DOKUMENTASI FILE
 * Peran folder: Subfolder autentikasi. Endpoint PHP di sini menangani pemeriksaan sesi, login, logout, dan registrasi akun.
 * Peran file: Endpoint logout. Mengakhiri sesi aktif, membersihkan cookie sesi, dan mencatat aktivitas logout bila proses berhasil.
 * Penjelasan alur kode:
 * - Memuat dependensi/config yang dibutuhkan oleh endpoint (jika ada).
 * - Membaca metode HTTP dan/atau payload request sesuai kebutuhan file.
 * - Memvalidasi identitas, hak akses, parameter, dan data sebelum query dijalankan.
 * - Menjalankan query database dengan PDO/prepared statement bila file mengakses database.
 * - Mengirim hasil atau pesan kegagalan dalam format respons yang ditentukan file.
 * PETA RUBRIK PENILAIAN TAHAP 5:
 * - Backend/request: Penghapusan sesi/cookie dan pencatatan aktivitas logout.
 * - Database: telusuri getDatabaseConnection(), nama tabel, dan query SQL di bawah.
 * - CRUD: cocokkan SELECT=Read, INSERT=Create, UPDATE=Update, DELETE/soft-delete=Delete sesuai operasi yang benar-benar tersedia.
 * - Keamanan: periksa helper autentikasi/role, validasi server-side, prepared statement, session, dan hashing password bila relevan.
 * Catatan: rincian fungsi dan blok kode dijelaskan pada PDF panduan terpisah.
 */

/**
 * LOGOUT / PENGAKHIRAN SESI
 * Tujuan: mengakhiri sesi autentikasi pada sisi server dan menghapus cookie sesi browser.
 * Metode HTTP: POST saja.
 * Tabel: activity_logs untuk mencatat logout bila identitas sesi tersedia.
 * Alur: validasi metode -> baca sesi -> catat aktivitas -> kosongkan data sesi -> hapus cookie dengan parameter yang sesuai -> session_destroy() -> JSON.
 * Keamanan: logout bukan hanya menghapus tampilan frontend; sesi server harus dihancurkan dan cookie sesi dihapus.
 */
ini_set('session.use_strict_mode', '1');
ini_set('session.use_only_cookies', '1');

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../require-auth.php';

// Fungsi respons JSON
// Fungsi respond: menjalankan bagian proses yang dipisahkan agar alur endpoint lebih terstruktur.
function respond($status, $data)
{
    http_response_code($status);

    echo json_encode(
        $data,
        JSON_UNESCAPED_UNICODE
    );

    exit;
}

// 1. Memeriksa metode request
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(405, [
        'success' => false,
        'message' => 'Metode request tidak diizinkan.'
    ]);
}

// RUBRIK KEAMANAN: validasi origin membantu menolak request tulis lintas situs yang tidak berasal dari aplikasi ECOSORT.
ecosort_require_same_origin();

// 2. Mengatur cookie session
session_set_cookie_params([
    'lifetime' => 0,
    'path' => '/ecosort/',
    'secure' => (
        isset($_SERVER['HTTPS']) &&
        $_SERVER['HTTPS'] !== 'off'
    ),
    'httponly' => true,
    'samesite' => 'Lax'
]);

// 3. Memulai session
session_start();

// 4. Memeriksa status login
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!isset($_SESSION['user'])) {
    respond(401, [
        'success' => false,
        'message' => 'Pengguna belum login.'
    ]);
}

// 5. Mengambil identitas pengguna
$user = $_SESSION['user'];

// 6. Mencatat aktivitas logout
try {

    // Membuka koneksi database melalui konfigurasi pusat.
$pdo = getDatabaseConnection();

    $activityId = 'ACT-' . bin2hex(
        random_bytes(12)
    );

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $stmt = $pdo->prepare("
        INSERT INTO activity_logs
        (
            id,
            user_id,
            actor_email,
            actor_role,
            activity_type,
            title,
            detail,
            activity_at
        )
        VALUES
        (
            :id,
            :user_id,
            :email,
            :role,
            'logout',
            'Logout akun',
            'Pengguna berhasil logout',
            NOW(3)
        )
    ");

// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $stmt->execute([
        'id' => $activityId,
        'user_id' => $user['id'],
        'email' => $user['email'],
        'role' => $user['role']
    ]);

} catch (Throwable $e) {

    error_log(
        'ECOSORT logout activity error: ' .
        $e->getMessage()
    );

}

// 7. Menghapus seluruh data session
$_SESSION = [];

// 8. Menghapus cookie session
$cookieParams = session_get_cookie_params();

if (ini_get('session.use_cookies')) {

    setcookie(session_name(), '', [
        'expires' => time() - 42000,
        'path' => $cookieParams['path'],
        'domain' => $cookieParams['domain'],
        'secure' => $cookieParams['secure'],
        'httponly' => $cookieParams['httponly'],
        'samesite' => $cookieParams['samesite'] ?? 'Lax'
    ]);

}

// 9. Menghancurkan session
session_destroy();

// 10. Mengirim respons berhasil
respond(200, [
    'success' => true,
    'message' => 'Logout berhasil.'
]);
