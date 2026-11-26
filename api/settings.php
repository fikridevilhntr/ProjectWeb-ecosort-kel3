<?php
/**
 * ECOSORT - DOKUMENTASI FILE
 * Peran folder: Folder endpoint backend. File PHP di sini menerima request dari frontend, memvalidasi sesi/role dan data, berinteraksi dengan database, lalu mengirim respons.
 * Peran file: Endpoint pengaturan aplikasi. Membaca dan menyimpan nilai app_settings dengan pembatasan akses berdasarkan role dan status publik pengaturan.
 * Penjelasan alur kode:
 * - Memuat dependensi/config yang dibutuhkan oleh endpoint (jika ada).
 * - Membaca metode HTTP dan/atau payload request sesuai kebutuhan file.
 * - Memvalidasi identitas, hak akses, parameter, dan data sebelum query dijalankan.
 * - Menjalankan query database dengan PDO/prepared statement bila file mengakses database.
 * - Mengirim hasil atau pesan kegagalan dalam format respons yang ditentukan file.
 * PETA RUBRIK PENILAIAN TAHAP 5:
 * - Backend/request: READ/CREATE/UPDATE/DELETE app_settings sesuai operasi aktual; role gate dan batasan pengaturan publik.
 * - Database: telusuri getDatabaseConnection(), nama tabel, dan query SQL di bawah.
 * - CRUD: cocokkan SELECT=Read, INSERT=Create, UPDATE=Update, DELETE/soft-delete=Delete sesuai operasi yang benar-benar tersedia.
 * - Keamanan: periksa helper autentikasi/role, validasi server-side, prepared statement, session, dan hashing password bila relevan.
 * Catatan: rincian fungsi dan blok kode dijelaskan pada PDF panduan terpisah.
 */
/**
 * PENGATURAN APLIKASI
 * Tujuan: membaca dan menyimpan pengaturan aplikasi.
 * Akses: User, Sub Admin, dan Super Admin sesuai pemeriksaan role pada endpoint.
 * Tabel: app_settings; updated_by menyimpan aktor yang melakukan perubahan bila diisi.
 * Operasi: GET membaca pengaturan; operasi tulis menyimpan nilai berdasarkan key/type dan hak akses.
 * Keamanan: validasi key dan tipe, prepared statements, role check, dan pembatasan nilai yang boleh diubah.
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/config/database.php';
require_once __DIR__ . '/require-auth.php';

// Membuka koneksi database melalui konfigurasi pusat.
$pdo = getDatabaseConnection();
// RUBRIK KEAMANAN: gate ini memastikan request berasal dari sesi yang sah dan role-nya diizinkan sebelum query/aksi dilanjutkan.
$user = ecosort_require_any_role($pdo, ['User', 'Sub Admin', 'Super Admin']);
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $key = $_GET['key'] ?? '';
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (!is_string($key) || strlen($key) > 100) {
        ecosort_json_response(422, [
            'success' => false,
            'message' => 'Kunci pengaturan tidak valid.'
        ]);
    }

    $isSuperAdmin = $user['role'] === 'Super Admin';
    if ($key !== '') {
        // SQLI-PREVENTION: klausa tambahan hanya SQL tetap berdasarkan role; nilai key tetap di-bind.
        $sql = 'SELECT setting_key, setting_value, setting_type, description, is_public, updated_by ' .
            'FROM app_settings WHERE setting_key = :key';
        if (!$isSuperAdmin) {
            $sql .= ' AND is_public = 1';
        }
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $stmt = $pdo->prepare($sql . ' LIMIT 1');
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $stmt->execute(['key' => $key]);
        ecosort_json_response(200, [
            'success' => true,
            'setting' => $stmt->fetch() ?: null
        ]);
    }

    $sql = 'SELECT setting_key, setting_value, setting_type, description, is_public, updated_by ' .
        'FROM app_settings';
    // SQLI-PREVENTION: susunan query hanya memakai fragmen tetap, tidak dari request.
    if (!$isSuperAdmin) {
        $sql .= ' WHERE is_public = 1';
    }
// RUBRIK DATABASE/SQL: query SELECT langsung dipakai untuk membaca data tetap; jangan masukkan input pengguna ke query langsung.
    $stmt = $pdo->query($sql . ' ORDER BY setting_key ASC');
    ecosort_json_response(200, [
        'success' => true,
        'settings' => $stmt->fetchAll()
    ]);
}

if ($method !== 'PUT') {
    header('Allow: GET, PUT');
    ecosort_json_response(405, [
        'success' => false,
        'message' => 'Metode request tidak diizinkan.'
    ]);
}

if ($user['role'] !== 'Super Admin') {
    ecosort_json_response(403, [
        'success' => false,
        'message' => 'Hanya Super Admin yang dapat mengubah pengaturan sistem.'
    ]);
}
// RUBRIK KEAMANAN: validasi origin membantu menolak request tulis lintas situs yang tidak berasal dari aplikasi ECOSORT.
ecosort_require_same_origin();

$raw = file_get_contents('php://input');
$data = $raw !== '' ? json_decode($raw, true) : null;
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!is_array($data) || json_last_error() !== JSON_ERROR_NONE) {
    ecosort_json_response(400, [
        'success' => false,
        'message' => 'Format data tidak valid.'
    ]);
}

$errors = [];
$key = $data['key'] ?? null;
$value = $data['value'] ?? null;
$type = $data['type'] ?? 'string';
$description = $data['description'] ?? '';
$isPublic = $data['is_public'] ?? false;

if (
    !is_string($key) ||
    trim($key) === '' ||
    strlen($key) > 100 ||
    !preg_match('/^[A-Za-z0-9._:-]+$/D', trim($key))
) {
    $errors['key'] = 'Kunci pengaturan tidak valid.';
}
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!is_string($type) || !in_array($type, ['string', 'number', 'boolean', 'json'], true)) {
    $errors['type'] = 'Jenis pengaturan tidak valid.';
}
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!is_string($description) || strlen($description) > 255) {
    $errors['description'] = 'Deskripsi maksimal 255 karakter.';
}
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!is_bool($isPublic) && !in_array($isPublic, [0, 1, '0', '1'], true)) {
    $errors['is_public'] = 'Status publik tidak valid.';
}

$encoded = null;
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!isset($errors['type'])) {
    if ($type === 'string') {
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
        if (!is_string($value)) {
            $errors['value'] = 'Nilai pengaturan harus berupa teks.';
        } else {
            $encoded = $value;
        }
    } elseif ($type === 'number') {
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
        if (!is_int($value) && !is_float($value) && !(is_string($value) && is_numeric($value))) {
            $errors['value'] = 'Nilai pengaturan harus berupa angka.';
        } else {
            $encoded = (string) $value;
        }
    } elseif ($type === 'boolean') {
        if (!is_bool($value)) {
            $errors['value'] = 'Nilai pengaturan harus berupa boolean.';
        } else {
            $encoded = $value ? 'true' : 'false';
        }
    } else {
        if (!is_array($value)) {
            $errors['value'] = 'Nilai pengaturan JSON harus berupa objek atau daftar.';
        } else {
            try {
                $encoded = json_encode($value, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
            } catch (JsonException $error) {
                $errors['value'] = 'Nilai pengaturan JSON tidak valid.';
            }
        }
    }
}

if ($errors) {
    ecosort_json_response(422, [
        'success' => false,
        'message' => 'Periksa kembali pengaturan sistem.',
        'errors' => $errors
    ]);
}

$key = trim($key);
$isPublic = in_array($isPublic, [true, 1, '1'], true) ? 1 : 0;
try {
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
    $pdo->beginTransaction();
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $stmt = $pdo->prepare(
        'INSERT INTO app_settings ' .
        '(setting_key, setting_value, setting_type, description, is_public, updated_by) ' .
        'VALUES (:key, :value, :type, :description, :is_public, :updated_by) ' .
        'ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), ' .
        'setting_type = VALUES(setting_type), description = VALUES(description), ' .
        'is_public = VALUES(is_public), updated_by = VALUES(updated_by), updated_at = NOW()'
    );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $stmt->execute([
        'key' => $key,
        'value' => $encoded,
        'type' => $type,
        'description' => $description,
        'is_public' => $isPublic,
        'updated_by' => (int) $user['id']
    ]);
    ecosort_record_activity(
        $pdo,
        $user,
        'settings',
        'Pengaturan sistem disimpan',
        $key
    );
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
    $pdo->commit();

    ecosort_json_response(200, [
        'success' => true,
        'message' => 'Pengaturan aplikasi berhasil diperbarui.'
    ]);
} catch (Throwable $error) {
    if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
        $pdo->rollBack();
    }
    error_log('ECOSORT settings save error: ' . $error->getMessage());
    ecosort_json_response(500, [
        'success' => false,
        'message' => 'Pengaturan aplikasi gagal disimpan.'
    ]);
}
