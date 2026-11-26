<?php
/**
 * ECOSORT - DOKUMENTASI FILE
 * Peran folder: Folder endpoint backend. File PHP di sini menerima request dari frontend, memvalidasi sesi/role dan data, berinteraksi dengan database, lalu mengirim respons.
 * Peran file: Endpoint pengelolaan dataset item. Menyediakan operasi baca/tambah/ubah/nonaktif data item dataset yang dipakai sebagai referensi klasifikasi/model.
 * Penjelasan alur kode:
 * - Memuat dependensi/config yang dibutuhkan oleh endpoint (jika ada).
 * - Membaca metode HTTP dan/atau payload request sesuai kebutuhan file.
 * - Memvalidasi identitas, hak akses, parameter, dan data sebelum query dijalankan.
 * - Menjalankan query database dengan PDO/prepared statement bila file mengakses database.
 * - Mengirim hasil atau pesan kegagalan dalam format respons yang ditentukan file.
 * PETA RUBRIK PENILAIAN TAHAP 5:
 * - Backend/request: CRUD dataset_items: identifikasi blok SELECT/INSERT/UPDATE/DELETE dan validasi data dataset.
 * - Database: telusuri getDatabaseConnection(), nama tabel, dan query SQL di bawah.
 * - CRUD: cocokkan SELECT=Read, INSERT=Create, UPDATE=Update, DELETE/soft-delete=Delete sesuai operasi yang benar-benar tersedia.
 * - Keamanan: periksa helper autentikasi/role, validasi server-side, prepared statement, session, dan hashing password bila relevan.
 * Catatan: rincian fungsi dan blok kode dijelaskan pada PDF panduan terpisah.
 */
/**
 * CRUD DATASET / DATA SAMPAH RUJUKAN
 * Tujuan: mengelola item dataset yang digunakan aplikasi/model.
 * Akses: Super Admin melalui ecosort_require_role().
 * Tabel: dataset_items.
 * Operasi: GET membaca daftar; endpoint juga memiliki cabang perubahan data sesuai metode/aksi yang divalidasi di file (tunjukkan SELECT, INSERT, UPDATE, atau perubahan status yang benar-benar ada).
 * Alur: autentikasi dan role -> validasi input -> query PDO -> JSON.
 * Keamanan: role-based access control membatasi pengelolaan dataset ke Super Admin; prepared statements untuk nilai dari request; validasi status/kategori.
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
        'SELECT id, name, type, category, status, description ' .
        'FROM dataset_items ORDER BY name ASC, id ASC'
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
if ($method === 'POST' && array_key_exists('id', $data)) {
    $idValue = $data['id'];
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (!is_string($idValue)) {
        $errors['id'] = 'ID dataset tidak valid.';
    } else {
        $id = trim($idValue);
    }
}
if ($method !== 'POST') {
    $idValue = $data['id'] ?? null;
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (!is_string($idValue)) {
        $errors['id'] = 'ID dataset tidak valid.';
    } else {
        $id = trim($idValue);
    }
}
if (
    $id !== '' &&
    (
        strlen($id) > 64 ||
        !preg_match('/^[A-Za-z0-9][A-Za-z0-9._:-]*$/D', $id)
    )
) {
    $errors['id'] = 'ID dataset tidak valid.';
}

if ($method === 'DELETE') {
    if ($errors) {
        ecosort_json_response(422, [
            'success' => false,
            'message' => 'ID dataset tidak valid.',
            'errors' => $errors
        ]);
    }
    try {
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
        $pdo->beginTransaction();
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $find = $pdo->prepare(
            'SELECT id, name, status FROM dataset_items WHERE id = :id LIMIT 1 FOR UPDATE'
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $find->execute(['id' => $id]);
        $existing = $find->fetch();
        if (!$existing) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
            ecosort_json_response(404, [
                'success' => false,
                'message' => 'Data dataset tidak ditemukan.'
            ]);
        }
        if ($existing['status'] !== 'Nonaktif') {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
            $update = $pdo->prepare(
                "UPDATE dataset_items SET status = 'Nonaktif' WHERE id = :id"
            );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
            $update->execute(['id' => $id]);
            ecosort_record_activity(
                $pdo,
                $admin,
                'content-delete',
                'Data dataset dinonaktifkan',
                $existing['name']
            );
        }
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
        $pdo->commit();
        ecosort_json_response(200, [
            'success' => true,
            'message' => $existing['status'] === 'Nonaktif'
                ? 'Data dataset sudah nonaktif.'
                : 'Data dataset berhasil dinonaktifkan.'
        ]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
        }
        error_log('ECOSORT dataset archive error: ' . $error->getMessage());
        ecosort_json_response(500, [
            'success' => false,
            'message' => 'Data dataset gagal dinonaktifkan.'
        ]);
    }
}

$nameValue = $data['name'] ?? null;
$typeValue = $data['type'] ?? null;
$categoryValue = $data['category'] ?? null;
$statusValue = $data['status'] ?? 'Aktif';
$descriptionValue = $data['description'] ?? null;
$name = is_string($nameValue) ? trim($nameValue) : '';
$type = is_string($typeValue) ? trim($typeValue) : '';
$category = is_string($categoryValue) ? trim($categoryValue) : '';
$status = is_string($statusValue) ? trim($statusValue) : '';
$description = is_string($descriptionValue) ? trim($descriptionValue) : '';
$length = static function (string $value): int {
    return function_exists('mb_strlen')
        ? mb_strlen($value, 'UTF-8')
        : strlen($value);
};

if ($length($name) < 3 || $length($name) > 150) {
    $errors['name'] = 'Nama harus terdiri dari 3-150 karakter.';
}
if ($length($type) < 2 || $length($type) > 100) {
    $errors['type'] = 'Jenis harus terdiri dari 2-100 karakter.';
}
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!in_array($category, ['Organik', 'Anorganik', 'B3', 'Residu'], true)) {
    $errors['category'] = 'Kategori dataset tidak valid.';
}
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!in_array($status, ['Aktif', 'Nonaktif'], true)) {
    $errors['status'] = 'Status dataset tidak valid.';
}
if ($description === '' || $length($description) > 10000) {
    $errors['description'] = 'Deskripsi wajib diisi dan maksimal 10000 karakter.';
}
if ($errors) {
    ecosort_json_response(422, [
        'success' => false,
        'message' => 'Periksa kembali data dataset.',
        'errors' => $errors
    ]);
}

try {
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
    $pdo->beginTransaction();
    if ($method === 'PUT') {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $find = $pdo->prepare(
            'SELECT id FROM dataset_items WHERE id = :id LIMIT 1 FOR UPDATE'
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $find->execute(['id' => $id]);
        if (!$find->fetch()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
            ecosort_json_response(404, [
                'success' => false,
                'message' => 'Data dataset tidak ditemukan.'
            ]);
        }
    } elseif ($id === '') {
        $id = 'DS-' . bin2hex(random_bytes(16));
    }

    $duplicateSql =
        'SELECT id FROM dataset_items WHERE name = :name AND description = :description';
    $duplicateParams = [
        'name' => $name,
        'description' => $description
    ];
    if ($method === 'PUT') {
        $duplicateSql .= ' AND id <> :id';
        $duplicateParams['id'] = $id;
    }
    $duplicateSql .= ' LIMIT 1 FOR UPDATE';
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $duplicate = $pdo->prepare($duplicateSql);
    $duplicate->execute($duplicateParams);
    if ($duplicate->fetch()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
        $pdo->rollBack();
        ecosort_json_response(409, [
            'success' => false,
            'message' => 'Data dataset dengan nama dan deskripsi tersebut sudah ada.',
            'errors' => ['name' => 'Data duplikat.']
        ]);
    }

    if ($method === 'POST') {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $save = $pdo->prepare(
            'INSERT INTO dataset_items (id, name, type, category, status, description) ' .
            'VALUES (:id, :name, :type, :category, :status, :description)'
        );
    } else {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $save = $pdo->prepare(
            'UPDATE dataset_items SET name = :name, type = :type, category = :category, ' .
            'status = :status, description = :description WHERE id = :id'
        );
    }
    $save->execute([
        'id' => $id,
        'name' => $name,
        'type' => $type,
        'category' => $category,
        'status' => $status,
        'description' => $description
    ]);

    ecosort_record_activity(
        $pdo,
        $admin,
        $method === 'POST' ? 'content-add' : 'content-edit',
        $method === 'POST' ? 'Data dataset ditambahkan' : 'Data dataset diperbarui',
        $name
    );

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $select = $pdo->prepare(
        'SELECT id, name, type, category, status, description ' .
        'FROM dataset_items WHERE id = :id LIMIT 1'
    );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $select->execute(['id' => $id]);
    $item = $select->fetch();
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
    $pdo->commit();

    ecosort_json_response($method === 'POST' ? 201 : 200, [
        'success' => true,
        'message' => $method === 'POST'
            ? 'Data dataset berhasil ditambahkan.'
            : 'Data dataset berhasil diperbarui.',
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
            'message' => 'ID dataset sudah digunakan.'
        ]);
    }
    error_log('ECOSORT dataset save error: ' . $error->getMessage());
    ecosort_json_response(500, [
        'success' => false,
        'message' => 'Data dataset gagal disimpan.'
    ]);
} catch (Throwable $error) {
    if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
        $pdo->rollBack();
    }
    error_log('ECOSORT dataset save error: ' . $error->getMessage());
    ecosort_json_response(500, [
        'success' => false,
        'message' => 'Data dataset gagal disimpan.'
    ]);
}
