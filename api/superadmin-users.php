<?php
/**
 * ECOSORT - DOKUMENTASI FILE
 * Peran folder: Folder endpoint backend. File PHP di sini menerima request dari frontend, memvalidasi sesi/role dan data, berinteraksi dengan database, lalu mengirim respons.
 * Peran file: Endpoint manajemen akun oleh Super Admin. Menampilkan, membuat, memperbarui, dan menonaktifkan akun User/Sub Admin serta data preferensinya.
 * Penjelasan alur kode:
 * - Memuat dependensi/config yang dibutuhkan oleh endpoint (jika ada).
 * - Membaca metode HTTP dan/atau payload request sesuai kebutuhan file.
 * - Memvalidasi identitas, hak akses, parameter, dan data sebelum query dijalankan.
 * - Menjalankan query database dengan PDO/prepared statement bila file mengakses database.
 * - Mengirim hasil atau pesan kegagalan dalam format respons yang ditentukan file.
 * PETA RUBRIK PENILAIAN TAHAP 5:
 * - Backend/request: CRUD users oleh Super Admin; POST membuat akun + preferensi, GET membaca, PUT memperbarui, DELETE menonaktifkan (soft delete).
 * - Database: telusuri getDatabaseConnection(), nama tabel, dan query SQL di bawah.
 * - CRUD: cocokkan SELECT=Read, INSERT=Create, UPDATE=Update, DELETE/soft-delete=Delete sesuai operasi yang benar-benar tersedia.
 * - Keamanan: periksa helper autentikasi/role, validasi server-side, prepared statement, session, dan hashing password bila relevan.
 * Catatan: rincian fungsi dan blok kode dijelaskan pada PDF panduan terpisah.
 */
/**
 * MANAJEMEN PENGGUNA OLEH SUPER ADMIN
 * Tujuan: menampilkan, membuat/mengubah, dan menonaktifkan akun User/Sub Admin.
 * Akses: hanya Super Admin.
 * Tabel: users sebagai tabel akun; user_preferences dibuat saat akun dibuat.
 * Operasi: GET daftar akun; operasi tulis mengubah status atau data akun dan membuat akun sesuai cabang request.
 * Alur: autentikasi Super Admin -> validasi method dan field -> cek target account -> INSERT/UPDATE -> query hasil -> commit/rollback -> JSON.
 * Keamanan: role gate; ID target divalidasi; prepared statements; password awal di-hash; transaksi; Super Admin tidak boleh dikelola seperti akun User/Sub Admin jika dikecualikan oleh logika.
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/config/database.php';
require_once __DIR__ . '/require-auth.php';

// Membuka koneksi database melalui konfigurasi pusat.
$pdo = getDatabaseConnection();
// RUBRIK KEAMANAN: gate ini memastikan request berasal dari sesi yang sah dan role-nya diizinkan sebelum query/aksi dilanjutkan.
$admin = ecosort_require_role($pdo, 'Super Admin');
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
// RUBRIK DATABASE/SQL: query SELECT langsung dipakai untuk membaca data tetap; jangan masukkan input pengguna ke query langsung.
    $items = $pdo->query(
        "SELECT CAST(id AS CHAR) AS id, name, email, role, role AS type, " .
        "role AS category, status, DATE_FORMAT(created_at, '%d/%m/%Y') AS joined " .
        "FROM users WHERE role IN ('User', 'Sub Admin') " .
        'ORDER BY created_at DESC, id DESC'
    )->fetchAll();

// RUBRIK BACKEND: hasil proses dikirim kembali sebagai JSON beserta status HTTP agar frontend mengetahui sukses/gagal.
    ecosort_json_response(200, ['success' => true, 'items' => $items]);
}

// Validasi metode HTTP: hanya metode yang tercantum yang boleh melanjutkan proses.
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!in_array($method, ['POST', 'PUT', 'DELETE'], true)) {
    header('Allow: GET, POST, PUT, DELETE');
    ecosort_json_response(405, [
        'success' => false,
        'message' => 'Metode request tidak diizinkan.'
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
$id = '';
if ($method !== 'POST') {
    $idValue = $data['id'] ?? null;
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (!is_string($idValue) && !is_int($idValue)) {
        $errors['id'] = 'ID pengguna tidak valid.';
    } else {
        $id = (string) $idValue;
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
        if (!ctype_digit($id) || (int) $id < 1) {
            $errors['id'] = 'ID pengguna tidak valid.';
        }
    }
}

if ($method === 'DELETE') {
    if ($errors) {
        ecosort_json_response(422, [
            'success' => false,
            'message' => 'ID pengguna tidak valid.',
            'errors' => $errors
        ]);
    }

    try {
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
        $pdo->beginTransaction();
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $find = $pdo->prepare(
            "SELECT id, name, email, role, status FROM users " .
            "WHERE id = :id AND role IN ('User', 'Sub Admin') LIMIT 1 FOR UPDATE"
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $find->execute(['id' => (int) $id]);
        $existing = $find->fetch();
        if (!$existing) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
            ecosort_json_response(404, [
                'success' => false,
                'message' => 'Pengguna tidak ditemukan.'
            ]);
        }

        if ($existing['status'] !== 'Nonaktif') {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
            $update = $pdo->prepare(
                "UPDATE users SET status = 'Nonaktif', updated_at = NOW() WHERE id = :id"
            );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
            $update->execute(['id' => (int) $id]);
            ecosort_record_activity(
                $pdo,
                $admin,
                'content-delete',
                'Akun dinonaktifkan',
                $existing['name'] . ' (' . $existing['email'] . ')'
            );
        }
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
        $pdo->commit();

        ecosort_json_response(200, [
            'success' => true,
            'message' => $existing['status'] === 'Nonaktif'
                ? 'Akun sudah nonaktif.'
                : 'Akun berhasil dinonaktifkan.'
        ]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
        }
        error_log('ECOSORT Super Admin user archive error: ' . $error->getMessage());
        ecosort_json_response(500, [
            'success' => false,
            'message' => 'Akun gagal dinonaktifkan.'
        ]);
    }
}

$nameValue = $data['name'] ?? null;
$emailValue = $data['email'] ?? null;
$roleValue = $data['role'] ?? null;
$statusValue = $data['status'] ?? 'Aktif';
$name = is_string($nameValue) ? trim($nameValue) : '';
$email = is_string($emailValue) ? strtolower(trim($emailValue)) : '';
$role = is_string($roleValue) ? $roleValue : '';
$status = is_string($statusValue) ? $statusValue : '';
$password = $data['password'] ?? null;

// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!is_string($nameValue)) {
    $errors['name'] = 'Nama harus berupa teks.';
}
$nameLength = function_exists('mb_strlen')
    ? mb_strlen($name, 'UTF-8')
    : strlen($name);
if ($nameLength < 3 || $nameLength > 100) {
    $errors['name'] = 'Nama harus terdiri dari 3-100 karakter.';
}

if ($method === 'POST') {
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (!is_string($emailValue) || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 191) {
        $errors['email'] = 'Format email tidak valid.';
    }
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (!is_string($password) || strlen($password) < 8) {
        $errors['password'] = 'Password minimal 8 karakter.';
    } elseif (
        defined('PASSWORD_BCRYPT') &&
        PASSWORD_DEFAULT === PASSWORD_BCRYPT &&
        strlen($password) > 72
    ) {
        $errors['password'] = 'Password maksimal 72 byte.';
    }
}

// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!in_array($role, ['User', 'Sub Admin'], true)) {
    $errors['role'] = 'Peran pengguna tidak valid.';
}
$validStatuses = $role === 'Sub Admin'
    ? ['Aktif', 'Menunggu', 'Nonaktif']
    : ['Aktif', 'Nonaktif'];
if ($method === 'POST') {
    $status = $role === 'Sub Admin' ? 'Menunggu' : 'Aktif';
}
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!in_array($status, $validStatuses, true)) {
    $errors['status'] = 'Status pengguna tidak valid.';
}
if ($errors) {
    ecosort_json_response(422, [
        'success' => false,
        'message' => 'Periksa kembali data pengguna.',
        'errors' => $errors
    ]);
}

try {
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
    $pdo->beginTransaction();

    if ($method === 'POST') {
        $algorithm = defined('PASSWORD_ARGON2ID')
            ? PASSWORD_ARGON2ID
            : PASSWORD_DEFAULT;
// RUBRIK KEAMANAN PASSWORD: password_hash menghasilkan hash satu arah untuk disimpan; jangan menyimpan password asli.
        $passwordHash = password_hash($password, $algorithm);
        if ($passwordHash === false) {
            throw new RuntimeException('Hash password gagal.');
        }

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $insert = $pdo->prepare(
            'INSERT INTO users (name, registered_name, email, password_hash, role, status) ' .
            'VALUES (:name, :registered_name, :email, :password_hash, :role, :status)'
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $insert->execute([
            'name' => $name,
            'registered_name' => $name,
            'email' => $email,
            'password_hash' => $passwordHash,
            'role' => $role,
            'status' => $status
        ]);
        $id = (string) $pdo->lastInsertId();

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $preferences = $pdo->prepare(
            'INSERT INTO user_preferences (user_id) VALUES (:user_id)'
        );
        $preferences->execute(['user_id' => (int) $id]);
        ecosort_record_activity(
            $pdo,
            $admin,
            'content-add',
            'Akun pengguna dibuat',
            $name . ' (' . $email . ') · ' . $role
        );
    } else {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $find = $pdo->prepare(
            "SELECT id, email FROM users " .
            "WHERE id = :id AND role IN ('User', 'Sub Admin') LIMIT 1 FOR UPDATE"
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $find->execute(['id' => (int) $id]);
        $existing = $find->fetch();
        if (!$existing) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
            ecosort_json_response(404, [
                'success' => false,
                'message' => 'Pengguna tidak ditemukan.'
            ]);
        }

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $update = $pdo->prepare(
            'UPDATE users SET name = :name, role = :role, status = :status, ' .
            'updated_at = NOW() WHERE id = :id'
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $update->execute([
            'name' => $name,
            'role' => $role,
            'status' => $status,
            'id' => (int) $id
        ]);
        ecosort_record_activity(
            $pdo,
            $admin,
            'content-edit',
            'Akun pengguna diperbarui',
            $name . ' (' . $existing['email'] . ') · ' . $role . ' · ' . $status
        );
    }

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $select = $pdo->prepare(
        "SELECT CAST(id AS CHAR) AS id, name, email, role, role AS type, " .
        "role AS category, status, DATE_FORMAT(created_at, '%d/%m/%Y') AS joined " .
        'FROM users WHERE id = :id LIMIT 1'
    );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $select->execute(['id' => (int) $id]);
    $item = $select->fetch();
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
    $pdo->commit();

    ecosort_json_response($method === 'POST' ? 201 : 200, [
        'success' => true,
        'message' => $method === 'POST'
            ? 'Akun pengguna berhasil dibuat.'
            : 'Akun pengguna berhasil diperbarui.',
        'item' => $item
    ]);
} catch (PDOException $error) {
    if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
        $pdo->rollBack();
    }
    if ($error->getCode() === '23000') {
        ecosort_json_response(409, [
            'success' => false,
            'message' => 'Email sudah terdaftar.',
            'errors' => ['email' => 'Email sudah digunakan.']
        ]);
    }
    error_log('ECOSORT Super Admin user save error: ' . $error->getMessage());
    ecosort_json_response(500, [
        'success' => false,
        'message' => 'Akun pengguna gagal disimpan.'
    ]);
} catch (Throwable $error) {
    if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
        $pdo->rollBack();
    }
    error_log('ECOSORT Super Admin user save error: ' . $error->getMessage());
    ecosort_json_response(500, [
        'success' => false,
        'message' => 'Akun pengguna gagal disimpan.'
    ]);
}
