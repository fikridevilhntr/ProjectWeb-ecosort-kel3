<?php
/**
 * ECOSORT - DOKUMENTASI FILE
 * Peran folder: Folder endpoint backend. File PHP di sini menerima request dari frontend, memvalidasi sesi/role dan data, berinteraksi dengan database, lalu mengirim respons.
 * Peran file: Endpoint CRUD jenis sampah. Mengelola data referensi jenis sampah yang digunakan oleh panduan dan fitur klasifikasi.
 * Penjelasan alur kode:
 * - Memuat dependensi/config yang dibutuhkan oleh endpoint (jika ada).
 * - Membaca metode HTTP dan/atau payload request sesuai kebutuhan file.
 * - Memvalidasi identitas, hak akses, parameter, dan data sebelum query dijalankan.
 * - Menjalankan query database dengan PDO/prepared statement bila file mengakses database.
 * - Mengirim hasil atau pesan kegagalan dalam format respons yang ditentukan file.
 * PETA RUBRIK PENILAIAN TAHAP 5:
 * - Backend/request: CRUD master waste_types; jelaskan master data yang menjadi acuan handling_guides.
 * - Database: telusuri getDatabaseConnection(), nama tabel, dan query SQL di bawah.
 * - CRUD: cocokkan SELECT=Read, INSERT=Create, UPDATE=Update, DELETE/soft-delete=Delete sesuai operasi yang benar-benar tersedia.
 * - Keamanan: periksa helper autentikasi/role, validasi server-side, prepared statement, session, dan hashing password bila relevan.
 * Catatan: rincian fungsi dan blok kode dijelaskan pada PDF panduan terpisah.
 */
/**
 * CRUD JENIS DATA SAMPAH
 * Tujuan: mengelola daftar jenis sampah yang menjadi data rujukan aplikasi.
 * Akses: Sub Admin dan Super Admin.
 * Tabel: waste_types.
 * Operasi: GET membaca daftar; operasi tulis mengelola data sesuai metode/aksi yang diperiksa di file.
 * Alur: autentikasi role -> validasi field -> prepared query -> perubahan data -> JSON.
 * Keamanan: role-based access; validasi panjang nama/tipe/kategori/status; prepared statements; pencatatan aktivitas bila tersedia.
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/config/database.php';
require_once __DIR__ . '/require-auth.php';

// Membuka koneksi database melalui konfigurasi pusat.
$pdo = getDatabaseConnection();
// RUBRIK KEAMANAN: gate ini memastikan request berasal dari sesi yang sah dan role-nya diizinkan sebelum query/aksi dilanjutkan.
$user = ecosort_require_any_role($pdo, ['Sub Admin', 'Super Admin']);
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
// RUBRIK DATABASE/SQL: query SELECT langsung dipakai untuk membaca data tetap; jangan masukkan input pengguna ke query langsung.
    $rows = $pdo->query(
        'SELECT id, name, type, category, status, description, created_at, updated_at ' .
        'FROM waste_types ORDER BY name ASC, id ASC'
    )->fetchAll();

// RUBRIK BACKEND: hasil proses dikirim kembali sebagai JSON beserta status HTTP agar frontend mengetahui sukses/gagal.
    ecosort_json_response(200, ['success' => true, 'items' => $rows]);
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
$data = json_decode($raw, true);
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!is_array($data) || json_last_error() !== JSON_ERROR_NONE) {
    ecosort_json_response(400, [
        'success' => false,
        'message' => 'Format data tidak valid.'
    ]);
}

$idErrors = [];
$id = '';
if ($method === 'PUT' || $method === 'DELETE') {
    $id = ecosort_request_string($data, 'id', 'ID data sampah', $idErrors);
}
if ($method === 'DELETE') {
    if (
        $idErrors ||
        $id === '' ||
        strlen($id) > 64 ||
        !preg_match('/^[A-Za-z0-9][A-Za-z0-9._:-]*$/D', $id)
    ) {
        ecosort_json_response(422, [
            'success' => false,
            'message' => 'ID data sampah tidak valid.',
            'errors' => $idErrors ?: ['id' => 'ID data sampah tidak valid.']
        ]);
    }

    try {
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
        $pdo->beginTransaction();
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $find = $pdo->prepare(
            'SELECT id, name, status FROM waste_types WHERE id = :id LIMIT 1 FOR UPDATE'
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $find->execute(['id' => $id]);
        $existing = $find->fetch();

        if (!$existing) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
            ecosort_json_response(404, [
                'success' => false,
                'message' => 'Data sampah tidak ditemukan.'
            ]);
        }

        if ($existing['status'] === 'Nonaktif') {
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
            $pdo->commit();
            ecosort_json_response(200, [
                'success' => true,
                'message' => 'Data sampah sudah nonaktif.'
            ]);
        }

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $update = $pdo->prepare(
            "UPDATE waste_types SET status = 'Nonaktif', updated_at = NOW() WHERE id = :id"
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $update->execute(['id' => $id]);
        ecosort_record_activity(
            $pdo,
            $user,
            'content-delete',
            'Data sampah dinonaktifkan',
            $existing['name']
        );
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
        $pdo->commit();

        ecosort_json_response(200, [
            'success' => true,
            'message' => 'Data sampah berhasil dinonaktifkan.'
        ]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
        }
        error_log('ECOSORT waste type archive error: ' . $error->getMessage());
        ecosort_json_response(500, [
            'success' => false,
            'message' => 'Data sampah gagal dinonaktifkan.'
        ]);
    }
}

$errors = $idErrors;
$name = ecosort_request_string($data, 'name', 'Nama', $errors);
$type = ecosort_request_string($data, 'type', 'Jenis', $errors);
$category = ecosort_request_string($data, 'category', 'Kategori', $errors);
$status = ecosort_request_string($data, 'status', 'Status', $errors, 'Aktif');
$description = ecosort_request_string($data, 'description', 'Deskripsi', $errors);
$categories = ['Organik', 'Anorganik', 'B3', 'Residu'];
$statuses = ['Aktif', 'Nonaktif'];
$length = static function (string $value): int {
    return function_exists('mb_strlen')
        ? mb_strlen($value, 'UTF-8')
        : strlen($value);
};

// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!isset($errors['name']) && ($length($name) < 3 || $length($name) > 150)) {
    $errors['name'] = 'Nama harus terdiri dari 3-150 karakter.';
}
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!isset($errors['type']) && ($length($type) < 2 || $length($type) > 100)) {
    $errors['type'] = 'Jenis harus terdiri dari 2-100 karakter.';
}
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!isset($errors['category']) && !in_array($category, $categories, true)) {
    $errors['category'] = 'Kategori sampah tidak valid.';
}
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!isset($errors['status']) && !in_array($status, $statuses, true)) {
    $errors['status'] = 'Status data tidak valid.';
}
if (
    !isset($errors['description']) &&
    ($description === '' || $length($description) > 10000)
) {
    $errors['description'] = 'Deskripsi wajib diisi dan maksimal 10000 karakter.';
}
if (
    $method === 'PUT' &&
    (
        $id === '' ||
        strlen($id) > 64 ||
        !preg_match('/^[A-Za-z0-9][A-Za-z0-9._:-]*$/D', $id)
    )
) {
    $errors['id'] = 'ID data sampah tidak valid.';
}
if ($errors) {
    ecosort_json_response(422, [
        'success' => false,
        'message' => 'Periksa kembali data sampah.',
        'errors' => $errors
    ]);
}

try {
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
    $pdo->beginTransaction();

    if ($method === 'PUT') {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $find = $pdo->prepare(
            'SELECT id FROM waste_types WHERE id = :id LIMIT 1 FOR UPDATE'
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $find->execute(['id' => $id]);
        if (!$find->fetch()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
            ecosort_json_response(404, [
                'success' => false,
                'message' => 'Data sampah tidak ditemukan.'
            ]);
        }

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $duplicate = $pdo->prepare(
            'SELECT id FROM waste_types ' .
            'WHERE name = :name AND type = :type AND category = :category AND id <> :id LIMIT 1'
        );
        $duplicate->execute([
            'name' => $name,
            'type' => $type,
            'category' => $category,
            'id' => $id
        ]);
    } else {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $duplicate = $pdo->prepare(
            'SELECT id FROM waste_types ' .
            'WHERE name = :name AND type = :type AND category = :category LIMIT 1'
        );
        $duplicate->execute([
            'name' => $name,
            'type' => $type,
            'category' => $category
        ]);
    }

    if ($duplicate->fetch()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
        $pdo->rollBack();
        ecosort_json_response(409, [
            'success' => false,
            'message' => 'Data sampah dengan nama, jenis, dan kategori tersebut sudah ada.',
            'errors' => ['name' => 'Data duplikat.']
        ]);
    }

    if ($method === 'POST') {
        $id = 'WT-' . bin2hex(random_bytes(16));
// RUBRIK DATABASE/SQL: query SELECT langsung dipakai untuk membaca data tetap; jangan masukkan input pengguna ke query langsung.
        $createdByColumn = $pdo->query(
            "SHOW COLUMNS FROM waste_types LIKE 'created_by'"
        )->fetch();
        if ($createdByColumn) {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
            $stmt = $pdo->prepare(
                'INSERT INTO waste_types ' .
                '(id, name, type, category, status, description, created_by) ' .
                'VALUES (:id, :name, :type, :category, :status, :description, :created_by)'
            );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
            $stmt->execute([
                'id' => $id,
                'name' => $name,
                'type' => $type,
                'category' => $category,
                'status' => $status,
                'description' => $description,
                'created_by' => (int) $user['id']
            ]);
        } else {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
            $stmt = $pdo->prepare(
                'INSERT INTO waste_types (id, name, type, category, status, description) ' .
                'VALUES (:id, :name, :type, :category, :status, :description)'
            );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
            $stmt->execute([
                'id' => $id,
                'name' => $name,
                'type' => $type,
                'category' => $category,
                'status' => $status,
                'description' => $description
            ]);
        }
        ecosort_record_activity($pdo, $user, 'content-add', 'Data sampah ditambahkan', $name);
    } else {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $stmt = $pdo->prepare(
            'UPDATE waste_types SET name = :name, type = :type, category = :category, ' .
            'status = :status, description = :description, updated_at = NOW() WHERE id = :id'
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $stmt->execute([
            'id' => $id,
            'name' => $name,
            'type' => $type,
            'category' => $category,
            'status' => $status,
            'description' => $description
        ]);
        ecosort_record_activity($pdo, $user, 'content-edit', 'Data sampah diperbarui', $name);
    }

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $select = $pdo->prepare(
        'SELECT id, name, type, category, status, description, created_at, updated_at ' .
        'FROM waste_types WHERE id = :id LIMIT 1'
    );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $select->execute(['id' => $id]);
    $item = $select->fetch();
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
    $pdo->commit();

    ecosort_json_response($method === 'POST' ? 201 : 200, [
        'success' => true,
        'message' => $method === 'POST'
            ? 'Data sampah berhasil ditambahkan.'
            : 'Data sampah berhasil diperbarui.',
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
            'message' => 'Data sampah duplikat atau ID bertabrakan.'
        ]);
    }
    error_log('ECOSORT waste type save error: ' . $error->getMessage());
    ecosort_json_response(500, [
        'success' => false,
        'message' => 'Data sampah gagal disimpan.'
    ]);
} catch (Throwable $error) {
    if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
        $pdo->rollBack();
    }
    error_log('ECOSORT waste type save error: ' . $error->getMessage());
    ecosort_json_response(500, [
        'success' => false,
        'message' => 'Data sampah gagal disimpan.'
    ]);
}
