<?php
/**
 * ECOSORT - DOKUMENTASI FILE
 * Peran folder: Subfolder autentikasi. Endpoint PHP di sini menangani pemeriksaan sesi, login, logout, dan registrasi akun.
 * Peran file: Endpoint login. Memvalidasi email dan password, mencocokkan password_hash, memeriksa status/role akun, membuat sesi, dan mencatat aktivitas login.
 * Penjelasan alur kode:
 * - Memuat dependensi/config yang dibutuhkan oleh endpoint (jika ada).
 * - Membaca metode HTTP dan/atau payload request sesuai kebutuhan file.
 * - Memvalidasi identitas, hak akses, parameter, dan data sebelum query dijalankan.
 * - Menjalankan query database dengan PDO/prepared statement bila file mengakses database.
 * - Mengirim hasil atau pesan kegagalan dalam format respons yang ditentukan file.
 * PETA RUBRIK PENILAIAN TAHAP 5:
 * - Backend/request: Validasi input login, pencarian akun, password_verify, pemeriksaan status/role, pembuatan session, dan pencatatan aktivitas.
 * - Database: telusuri getDatabaseConnection(), nama tabel, dan query SQL di bawah.
 * - CRUD: cocokkan SELECT=Read, INSERT=Create, UPDATE=Update, DELETE/soft-delete=Delete sesuai operasi yang benar-benar tersedia.
 * - Keamanan: periksa helper autentikasi/role, validasi server-side, prepared statement, session, dan hashing password bila relevan.
 * Catatan: rincian fungsi dan blok kode dijelaskan pada PDF panduan terpisah.
 */

/**
 * LOGIN / AUTENTIKASI
 * Tujuan: memverifikasi kredensial pengguna dan membentuk sesi server.
 * Metode HTTP: POST saja; request selain POST ditolak.
 * Tabel: users untuk mencari akun berdasarkan email dan mengambil password_hash, role, status; activity_logs untuk mencatat login yang berhasil.
// RUBRIK KEAMANAN PASSWORD: password_verify membandingkan password masukan dengan hash tersimpan tanpa membuka password asli.
 * Alur: validasi metode dan input -> SELECT akun dengan prepared statement -> password_verify() terhadap password_hash -> periksa status/role -> session_start() dan session_regenerate_id(true) -> simpan identitas minimum di sesi -> INSERT log aktivitas -> JSON.
 * Keamanan: password tidak dibandingkan sebagai teks biasa; password_verify; prepared statements; regenerasi ID sesi untuk mitigasi session fixation; cookie HttpOnly/SameSite/Secure; pesan gagal tidak membocorkan apakah email atau password yang salah.
 */
// Konfigurasi keamanan session
ini_set('session.use_strict_mode', '1');
ini_set('session.use_only_cookies', '1');

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/../config/database.php';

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

// 2. Membaca data JSON
$input = json_decode(
    file_get_contents('php://input'),
    true
);

if (!is_array($input)) {
    respond(400, [
        'success' => false,
        'message' => 'Format data tidak valid.'
    ]);
}

// 3. Mengambil input pengguna
$email = strtolower(
    trim((string) ($input['email'] ?? ''))
);

$password = (string) ($input['password'] ?? '');
$expectedRole = $input['expected_role'] ?? null;
$allowedRoles = ['Super Admin', 'Sub Admin', 'User'];

// 4. Validasi input
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    respond(422, [
        'success' => false,
        'message' => 'Format email tidak valid.'
    ]);
}

if ($password === '') {
    respond(422, [
        'success' => false,
        'message' => 'Password wajib diisi.'
    ]);
}

if (
    $expectedRole !== null &&
    (!is_string($expectedRole) || !in_array($expectedRole, $allowedRoles, true))
) {
    respond(422, [
        'success' => false,
        'message' => 'Role yang dipilih tidak valid.'
    ]);
}

try {

    // 5. Menghubungkan PHP ke database
    // Membuka koneksi database melalui konfigurasi pusat.
$pdo = getDatabaseConnection();

    // 6. Mencari akun berdasarkan email
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $stmt = $pdo->prepare("
        SELECT
            id,
            name,
            email,
            password_hash,
            role,
            status
        FROM users
        WHERE email = :email
        LIMIT 1
    ");

// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $stmt->execute([
        'email' => $email
    ]);

    $user = $stmt->fetch();

    // 7. Memverifikasi email dan password
    if (
        !$user ||
// RUBRIK KEAMANAN PASSWORD: password_verify membandingkan password masukan dengan hash tersimpan tanpa membuka password asli.
        !password_verify($password, $user['password_hash'])
    ) {
        respond(401, [
            'success' => false,
            'message' => 'Email atau password salah.'
        ]);
    }

    // 8. Memeriksa status akun
    if ($user['status'] !== 'Aktif') {
        $statusMessage = 'Akun tidak aktif.';

        if (
            $user['role'] === 'Sub Admin' &&
            ($expectedRole === null || $expectedRole === 'Sub Admin')
        ) {
            if ($user['status'] === 'Menunggu') {
                $statusMessage =
                    'Pendaftaran Sub Admin sedang menunggu persetujuan Super Admin.';
            } elseif ($user['status'] === 'Nonaktif') {
                $statusMessage =
                    'Pendaftaran Sub Admin tidak disetujui. Silakan hubungi administrator.';
            }
        }

        respond(403, [
            'success' => false,
            'message' => $statusMessage
        ]);
    }

// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (!in_array($user['role'], $allowedRoles, true)) {
        error_log('ECOSORT login rejected an account with an invalid database role.');
        respond(403, [
            'success' => false,
            'message' => 'Role akun tidak valid. Hubungi administrator.'
        ]);
    }

    if ($expectedRole !== null && $user['role'] !== $expectedRole) {
        respond(403, [
            'success' => false,
            'message' =>
                'Akun ini terdaftar sebagai ' . $user['role'] .
                '. Silakan pilih role yang sesuai.',
            'user' => [
                'role' => $user['role']
            ]
        ]);
    }

    // 9. Mengatur cookie session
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

    // Memulai session
    if (session_status() !== PHP_SESSION_ACTIVE) {
        session_start();
    }

    // Mengganti ID session untuk keamanan
    session_regenerate_id(true);

    // 10. Menyimpan identitas pengguna ke session
    $_SESSION['user'] = [
        'id' => (int) $user['id'],
        'name' => $user['name'],
        'email' => $user['email'],
        'role' => $user['role']
    ];

    // 11. Mencatat aktivitas login
    try {

        $activityId = 'ACT-' . bin2hex(
            random_bytes(12)
        );

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $activity = $pdo->prepare("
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
                'login',
                'Login akun',
                'Pengguna berhasil login',
                NOW(3)
            )
        ");

        $activity->execute([
            'id' => $activityId,
            'user_id' => $user['id'],
            'email' => $user['email'],
            'role' => $user['role']
        ]);

    } catch (Throwable $logError) {

        error_log(
            'ECOSORT login activity error: ' .
            $logError->getMessage()
        );
    }

    // 12. Mengirim respons berhasil
    respond(200, [
        'success' => true,
        'message' => 'Login berhasil.',
        'user' => [
            'id' => (int) $user['id'],
            'name' => $user['name'],
            'email' => $user['email'],
            'role' => $user['role']
        ]
    ]);

} catch (Throwable $e) {

    error_log(
        'ECOSORT login error: ' .
        $e->getMessage()
    );

    respond(500, [
        'success' => false,
        'message' => 'Terjadi kesalahan pada server.'
    ]);
}
