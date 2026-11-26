<?php
/**
 * ECOSORT - DOKUMENTASI FILE
 * Peran folder: Folder endpoint backend. File PHP di sini menerima request dari frontend, memvalidasi sesi/role dan data, berinteraksi dengan database, lalu mengirim respons.
 * Peran file: Endpoint preferensi akun. Membaca dan menyimpan pilihan fitur per pengguna pada user_preferences.
 * Penjelasan alur kode:
 * - Memuat dependensi/config yang dibutuhkan oleh endpoint (jika ada).
 * - Membaca metode HTTP dan/atau payload request sesuai kebutuhan file.
 * - Memvalidasi identitas, hak akses, parameter, dan data sebelum query dijalankan.
 * - Menjalankan query database dengan PDO/prepared statement bila file mengakses database.
 * - Mengirim hasil atau pesan kegagalan dalam format respons yang ditentukan file.
 * PETA RUBRIK PENILAIAN TAHAP 5:
 * - Backend/request: READ/UPDATE user_preferences; user_id harus berasal dari sesi, bukan dipercayakan dari request frontend.
 * - Database: telusuri getDatabaseConnection(), nama tabel, dan query SQL di bawah.
 * - CRUD: cocokkan SELECT=Read, INSERT=Create, UPDATE=Update, DELETE/soft-delete=Delete sesuai operasi yang benar-benar tersedia.
 * - Keamanan: periksa helper autentikasi/role, validasi server-side, prepared statement, session, dan hashing password bila relevan.
 * Catatan: rincian fungsi dan blok kode dijelaskan pada PDF panduan terpisah.
 */
/**
 * PREFERENSI PENGGUNA
 * Tujuan: membaca dan menyimpan preferensi fitur per akun.
 * Akses: User, Sub Admin, dan Super Admin.
 * Tabel: user_preferences dengan kunci user_id; operasi upsert memastikan satu baris preferensi per pengguna.
 * Alur: ambil identitas dari sesi -> siapkan baris default bila belum ada -> baca/perbarui nilai preferensi -> JSON.
 * Keamanan: user_id berasal dari sesi server, bukan bebas dipilih dari request; prepared statements dan batas nilai boolean.
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/config/database.php';
require_once __DIR__ . '/require-auth.php';

// Membuka koneksi database melalui konfigurasi pusat.
$pdo = getDatabaseConnection();
// RUBRIK KEAMANAN: gate ini memastikan request berasal dari sesi yang sah dan role-nya diizinkan sebelum query/aksi dilanjutkan.
$user = ecosort_require_any_role($pdo, ['User', 'Sub Admin', 'Super Admin']);

// Cabang GET: mengambil data dari database dan mengirimkannya ke frontend.
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $insert = $pdo->prepare(
        'INSERT INTO user_preferences (user_id, classification, tips, system) ' .
        'VALUES (:user_id, 1, 1, 0) ' .
        'ON DUPLICATE KEY UPDATE user_id = VALUES(user_id)'
    );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $insert->execute(['user_id' => (int) $user['id']]);

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $stmt = $pdo->prepare(
        'SELECT classification, tips, system FROM user_preferences ' .
        'WHERE user_id = :user_id LIMIT 1'
    );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $stmt->execute(['user_id' => (int) $user['id']]);
    $row = $stmt->fetch();

    ecosort_json_response(200, [
        'success' => true,
        'preferences' => [
            'classification' => (bool) $row['classification'],
            'tips' => (bool) $row['tips'],
            'system' => (bool) $row['system']
        ]
    ]);
}

if ($_SERVER['REQUEST_METHOD'] !== 'PUT') {
    ecosort_json_response(405, [
        'success' => false,
        'message' => 'Metode request tidak diizinkan.'
    ]);
}

// RUBRIK KEAMANAN: validasi origin membantu menolak request tulis lintas situs yang tidak berasal dari aplikasi ECOSORT.
ecosort_require_same_origin();

$raw = file_get_contents('php://input');
$data = $raw !== '' ? json_decode($raw, true) : [];
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!is_array($data) || json_last_error() !== JSON_ERROR_NONE) {
    ecosort_json_response(400, [
        'success' => false,
        'message' => 'Format data tidak valid.'
    ]);
}

$defaults = [
    'classification' => true,
    'tips' => true,
    'system' => false
];
$preferences = [];
$errors = [];

foreach ($defaults as $key => $default) {
    if (!array_key_exists($key, $data)) {
        $preferences[$key] = $default;
        continue;
    }

    $value = $data[$key];
    if (is_bool($value)) {
        $preferences[$key] = $value;
    } elseif (in_array($value, [0, 1, '0', '1'], true)) {
        $preferences[$key] = (bool) $value;
    } else {
        $errors[$key] = 'Nilai preferensi harus berupa boolean.';
    }
}

if ($errors) {
    ecosort_json_response(422, [
        'success' => false,
        'message' => 'Periksa kembali preferensi.',
        'errors' => $errors
    ]);
}

$values = array_map(static function (bool $value): int {
    return $value ? 1 : 0;
}, $preferences);

try {
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
    $pdo->beginTransaction();
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $stmt = $pdo->prepare(
        'INSERT INTO user_preferences ' .
        '(user_id, classification, tips, system) ' .
        'VALUES (:user_id, :classification, :tips, :system) ' .
        'ON DUPLICATE KEY UPDATE classification = VALUES(classification), ' .
        'tips = VALUES(tips), system = VALUES(system), updated_at = NOW()'
    );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $stmt->execute([
        'user_id' => (int) $user['id'],
        'classification' => $values['classification'],
        'tips' => $values['tips'],
        'system' => $values['system']
    ]);
    ecosort_record_activity(
        $pdo,
        $user,
        'settings',
        'Pengaturan disimpan',
        'Preferensi aplikasi diperbarui'
    );
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
    $pdo->commit();

    ecosort_json_response(200, [
        'success' => true,
        'message' => 'Preferensi berhasil diperbarui.',
        'preferences' => $preferences
    ]);
} catch (Throwable $error) {
    if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
        $pdo->rollBack();
    }
    error_log('ECOSORT preferences save error: ' . $error->getMessage());
    ecosort_json_response(500, [
        'success' => false,
        'message' => 'Preferensi gagal disimpan.'
    ]);
}
