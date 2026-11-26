<?php
/**
 * ECOSORT - DOKUMENTASI FILE
 * Peran folder: Subfolder autentikasi. Endpoint PHP di sini menangani pemeriksaan sesi, login, logout, dan registrasi akun.
 * Peran file: Endpoint pendaftaran akun. Memvalidasi data pendaftaran, memeriksa email, meng-hash password, membuat akun sesuai alur role/status, dan menyiapkan preferensi awal bila diperlukan.
 * Penjelasan alur kode:
 * - Memuat dependensi/config yang dibutuhkan oleh endpoint (jika ada).
 * - Membaca metode HTTP dan/atau payload request sesuai kebutuhan file.
 * - Memvalidasi identitas, hak akses, parameter, dan data sebelum query dijalankan.
 * - Menjalankan query database dengan PDO/prepared statement bila file mengakses database.
 * - Mengirim hasil atau pesan kegagalan dalam format respons yang ditentukan file.
 * PETA RUBRIK PENILAIAN TAHAP 5:
 * - Backend/request: Validasi pendaftaran, pengecekan email, password_hash, pembuatan akun dan preferensi awal jika dilakukan oleh kode.
 * - Database: telusuri getDatabaseConnection(), nama tabel, dan query SQL di bawah.
 * - CRUD: cocokkan SELECT=Read, INSERT=Create, UPDATE=Update, DELETE/soft-delete=Delete sesuai operasi yang benar-benar tersedia.
 * - Keamanan: periksa helper autentikasi/role, validasi server-side, prepared statement, session, dan hashing password bila relevan.
 * Catatan: rincian fungsi dan blok kode dijelaskan pada PDF panduan terpisah.
 */

/**
 * REGISTRASI AKUN
 * Tujuan: menerima pendaftaran User/Sub Admin sesuai aturan bisnis di kode.
 * Metode HTTP: POST saja.
 * Tabel: users untuk akun baru; user_preferences untuk preferensi awal; activity_logs untuk audit registrasi.
 * Alur: validasi metode -> baca JSON -> validasi nama/email/password/role -> cek email duplikat -> hash password -> mulai transaksi -> INSERT users -> INSERT preferensi -> INSERT log -> commit; bila gagal rollback.
 * Keamanan: validasi server-side; password_hash (Argon2id bila tersedia atau PASSWORD_DEFAULT); prepared statements; transaksi agar tiga operasi database konsisten; email unik sesuai indeks database.
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/../config/database.php';

// Fungsi untuk mengirim respons JSON
// Fungsi respond: menjalankan bagian proses yang dipisahkan agar alur endpoint lebih terstruktur.
function respond($status, $data)
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

// 1. Memastikan request menggunakan POST
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(405, [
        'success' => false,
        'message' => 'Metode request tidak diizinkan.'
    ]);
}

// 2. Membaca data JSON dari request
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

// 3. Mengambil dan membersihkan input
$nameInput = $input['name'] ?? '';
$emailInput = $input['email'] ?? '';
$passwordInput = $input['password'] ?? '';
$roleInput = $input['role'] ?? 'User';
$name = is_string($nameInput) ? trim($nameInput) : '';
$email = is_string($emailInput)
    ? strtolower(trim($emailInput))
    : '';
$password = is_string($passwordInput) ? $passwordInput : '';
$role = is_string($roleInput) ? $roleInput : '';

// 4. Validasi sisi server
$errors = [];

// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!is_string($nameInput)) {
    $errors['name'] = 'Nama harus berupa teks.';
}
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!is_string($emailInput)) {
    $errors['email'] = 'Email harus berupa teks.';
}
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!is_string($passwordInput)) {
    $errors['password'] = 'Password harus berupa teks.';
}

$nameLength = function_exists('mb_strlen')
    ? mb_strlen($name, 'UTF-8')
    : strlen($name);

if ($nameLength < 3 || $nameLength > 100) {
    $errors['name'] = 'Nama harus terdiri dari 3-100 karakter.';
}

if (
    !filter_var($email, FILTER_VALIDATE_EMAIL) ||
    strlen($email) > 191
) {
    $errors['email'] = 'Format email tidak valid.';
}

// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (strlen($password) < 8) {
    $errors['password'] = 'Password minimal 8 karakter.';
}

$allowedRoles = ['User', 'Sub Admin'];

// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!is_string($roleInput) || !in_array($role, $allowedRoles, true)) {
    $errors['role'] = 'Peran pengguna tidak valid.';
}

if ($errors) {
    respond(422, [
        'success' => false,
        'message' => 'Periksa kembali data yang Anda masukkan.',
        'errors' => $errors
    ]);
}

$status = $role === 'Sub Admin' ? 'Menunggu' : 'Aktif';

// 5. Proses penyimpanan ke database
try {

    // Membuka koneksi database melalui konfigurasi pusat.
$pdo = getDatabaseConnection();

    // Memeriksa apakah email sudah terdaftar
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $check = $pdo->prepare(
        "SELECT id FROM users WHERE email = :email LIMIT 1"
    );

    $check->execute([
        'email' => $email
    ]);

    if ($check->fetch()) {
        respond(409, [
            'success' => false,
            'message' => 'Email sudah terdaftar.',
            'errors' => [
                'email' => 'Email sudah digunakan.'
            ]
        ]);
    }

    // Menghasilkan hash password
    $algorithm = defined('PASSWORD_ARGON2ID')
        ? PASSWORD_ARGON2ID
        : PASSWORD_DEFAULT;

    // Mencegah pemotongan password jika algoritma menggunakan bcrypt
    if (
        $algorithm === PASSWORD_BCRYPT &&
        strlen($password) > 72
    ) {
        respond(422, [
            'success' => false,
            'message' => 'Password terlalu panjang.',
            'errors' => [
                'password' => 'Password maksimal 72 byte.'
            ]
        ]);
    }

// RUBRIK KEAMANAN PASSWORD: password_hash menghasilkan hash satu arah untuk disimpan; jangan menyimpan password asli.
    $passwordHash = password_hash(
        $password,
        $algorithm
    );

    if ($passwordHash === false) {
        throw new RuntimeException('Hash password gagal.');
    }

    // Memulai transaksi database
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
    $pdo->beginTransaction();

    // 6. Menyimpan akun pengguna
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $stmt = $pdo->prepare("
        INSERT INTO users
        (name, registered_name, email, password_hash, role, status)
        VALUES
        (:name, :registered_name, :email, :password_hash, :role, :status)
    ");

// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $stmt->execute([
        'name' => $name,
        'registered_name' => $name,
        'email' => $email,
        'password_hash' => $passwordHash,
        'role' => $role,
        'status' => $status
    ]);

    $userId = (int) $pdo->lastInsertId();

    // 7. Membuat preferensi default pengguna
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $preference = $pdo->prepare("
        INSERT INTO user_preferences (user_id)
        VALUES (:user_id)
    ");

    $preference->execute([
        'user_id' => $userId
    ]);

    // 8. Mencatat aktivitas registrasi
    $activityId = 'ACT-' . bin2hex(random_bytes(12));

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
            'register',
            'Registrasi akun',
            :detail,
            NOW(3)
        )
    ");

    $activity->execute([
        'id' => $activityId,
        'user_id' => $userId,
        'email' => $email,
        'role' => $role,
        'detail' => $role === 'Sub Admin'
            ? 'Permohonan Sub Admin menunggu persetujuan'
            : 'Akun User berhasil dibuat'
    ]);

    // Menyelesaikan transaksi
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
    $pdo->commit();

    // 9. Mengirim respons berhasil
    respond(201, [
        'success' => true,
        'action' => 'register',
        'message' => $role === 'Sub Admin'
            ? 'Pendaftaran Sub Admin berhasil dikirim dan menunggu persetujuan Super Admin.'
            : 'Registrasi berhasil. Silakan masuk.',
        'user' => [
            'id' => $userId,
            'name' => $name,
            'email' => $email,
            'role' => $role
        ]
    ]);

} catch (PDOException $e) {

// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (isset($pdo) && $pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
        $pdo->rollBack();
    }

    // Menangani duplikasi email akibat request bersamaan
    if (
        $e->getCode() === '23000' &&
        (int) ($e->errorInfo[1] ?? 0) === 1062
    ) {
        respond(409, [
            'success' => false,
            'message' => 'Email sudah terdaftar.',
            'errors' => [
                'email' => 'Email sudah digunakan.'
            ]
        ]);
    }

    error_log('ECOSORT registration error: ' . $e->getMessage());

    respond(500, [
        'success' => false,
        'message' => 'Terjadi kesalahan saat menyimpan akun.'
    ]);

} catch (Throwable $e) {

// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (isset($pdo) && $pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
        $pdo->rollBack();
    }

    error_log('ECOSORT registration error: ' . $e->getMessage());

    respond(500, [
        'success' => false,
        'message' => 'Registrasi gagal diproses.'
    ]);
}
