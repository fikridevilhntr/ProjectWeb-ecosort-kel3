<?php
/**
 * ECOSORT - DOKUMENTASI FILE
 * Peran folder: Subfolder autentikasi. Endpoint PHP di sini menangani pemeriksaan sesi, login, logout, dan registrasi akun.
 * Peran file: Endpoint pemeriksaan sesi. Memastikan sesi login masih berlaku, memeriksa status akun dari database, lalu mengirim informasi pengguna yang sedang aktif.
 * Penjelasan alur kode:
 * - Memuat dependensi/config yang dibutuhkan oleh endpoint (jika ada).
 * - Membaca metode HTTP dan/atau payload request sesuai kebutuhan file.
 * - Memvalidasi identitas, hak akses, parameter, dan data sebelum query dijalankan.
 * - Menjalankan query database dengan PDO/prepared statement bila file mengakses database.
 * - Mengirim hasil atau pesan kegagalan dalam format respons yang ditentukan file.
 * PETA RUBRIK PENILAIAN TAHAP 5:
 * - Backend/request: READ status sesi dan status akun terbaru; jelaskan mengapa sesi saja belum cukup tanpa pemeriksaan status akun.
 * - Database: telusuri getDatabaseConnection(), nama tabel, dan query SQL di bawah.
 * - CRUD: cocokkan SELECT=Read, INSERT=Create, UPDATE=Update, DELETE/soft-delete=Delete sesuai operasi yang benar-benar tersedia.
 * - Keamanan: periksa helper autentikasi/role, validasi server-side, prepared statement, session, dan hashing password bila relevan.
 * Catatan: rincian fungsi dan blok kode dijelaskan pada PDF panduan terpisah.
 */

/**
 * PEMERIKSAAN SESI LOGIN
 * Tujuan: memeriksa apakah browser masih memiliki sesi login yang sah dan apakah akun masih ada/aktif.
 * Metode HTTP: endpoint pemeriksaan sesi yang dipanggil frontend saat aplikasi memulihkan status login.
 * Tabel: users, dibaca untuk mengambil id, nama, email, role, dan status berdasarkan id yang tersimpan di sesi.
 * Alur: atur atribut cookie sesi -> mulai sesi -> periksa identitas sesi -> SELECT data akun -> validasi status -> kembalikan JSON; sesi dibersihkan bila tidak sah.
 * Keamanan: session cookie HttpOnly, SameSite, Secure saat HTTPS; tidak mengirim password ke browser; jangan menganggap data role dari localStorage sebagai otoritas.
 */
ini_set('session.use_strict_mode', '1');
ini_set('session.use_only_cookies', '1');

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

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

session_start();

// Fungsi respond: menjalankan bagian proses yang dipisahkan agar alur endpoint lebih terstruktur.
function respond($status, $data)
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

// Fungsi clearSession: menjalankan bagian proses yang dipisahkan agar alur endpoint lebih terstruktur.
function clearSession()
{
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', [
            'expires' => time() - 42000,
            'path' => $params['path'],
            'domain' => $params['domain'],
            'secure' => $params['secure'],
            'httponly' => $params['httponly'],
            'samesite' => $params['samesite'] ?? 'Lax'
        ]);
    }
    session_destroy();
}

$sessionUser = $_SESSION['user'] ?? null;
$userId = filter_var(
    is_array($sessionUser) ? ($sessionUser['id'] ?? null) : null,
    FILTER_VALIDATE_INT,
    ['options' => ['min_range' => 1]]
);

if ($userId === false || $userId === null) {
    clearSession();
    http_response_code(401);
    echo json_encode([
        'success' => false,
        'message' => 'Pengguna belum login.'
    ]);
    exit;
}

require_once __DIR__ . '/../config/database.php';
$allowedRoles = ['Super Admin', 'Sub Admin', 'User'];

try {
    // Membuka koneksi database melalui konfigurasi pusat.
$pdo = getDatabaseConnection();
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $stmt = $pdo->prepare(
        'SELECT id, name, email, role, status FROM users WHERE id = :id LIMIT 1'
    );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $stmt->execute(['id' => $userId]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if (
        !$user ||
        $user['status'] !== 'Aktif' ||
        !in_array($user['role'], $allowedRoles, true)
    ) {
        clearSession();
        respond(401, [
            'success' => false,
            'message' => 'Sesi tidak valid atau akun tidak aktif. Silakan masuk kembali.'
        ]);
    }

    $_SESSION['user'] = [
        'id' => (int) $user['id'],
        'name' => $user['name'],
        'email' => $user['email'],
        'role' => $user['role']
    ];

    respond(200, [
        'success' => true,
        'message' => 'Session aktif.',
        'user' => $_SESSION['user']
    ]);
} catch (Throwable $error) {
    error_log('ECOSORT session verification error: ' . $error->getMessage());
    respond(500, [
        'success' => false,
        'message' => 'Pemeriksaan sesi gagal. Silakan coba kembali.'
    ]);
}
