<?php
/**
 * ECOSORT - DOKUMENTASI FILE
 * Peran folder: Folder endpoint backend. File PHP di sini menerima request dari frontend, memvalidasi sesi/role dan data, berinteraksi dengan database, lalu mengirim respons.
 * Peran file: Endpoint CRUD panduan penanganan sampah. Mengelola panduan dan menghubungkannya dengan waste_types melalui waste_type_id.
 * Penjelasan alur kode:
 * - Memuat dependensi/config yang dibutuhkan oleh endpoint (jika ada).
 * - Membaca metode HTTP dan/atau payload request sesuai kebutuhan file.
 * - Memvalidasi identitas, hak akses, parameter, dan data sebelum query dijalankan.
 * - Menjalankan query database dengan PDO/prepared statement bila file mengakses database.
 * - Mengirim hasil atau pesan kegagalan dalam format respons yang ditentukan file.
 * PETA RUBRIK PENILAIAN TAHAP 5:
 * - Backend/request: CRUD handling_guides; jelaskan relasi waste_type_id ke waste_types dan validasi referensi jenis sampah.
 * - Database: telusuri getDatabaseConnection(), nama tabel, dan query SQL di bawah.
 * - CRUD: cocokkan SELECT=Read, INSERT=Create, UPDATE=Update, DELETE/soft-delete=Delete sesuai operasi yang benar-benar tersedia.
 * - Keamanan: periksa helper autentikasi/role, validasi server-side, prepared statement, session, dan hashing password bila relevan.
 * Catatan: rincian fungsi dan blok kode dijelaskan pada PDF panduan terpisah.
 */
/**
 * CRUD PANDUAN PENANGANAN
 * Tujuan: mengelola panduan penanganan/pengolahan sampah.
 * Akses: Sub Admin dan Super Admin.
 * Tabel: handling_guides; LEFT JOIN waste_types untuk menampilkan nama/relasi jenis sampah.
 * Operasi: GET membaca panduan; metode tulis yang tersedia di file digunakan untuk membuat/memperbarui/menonaktifkan data.
 * Alur: autentikasi role -> validasi payload -> query relasional -> simpan perubahan -> catat aktivitas bila tersedia -> JSON.
 * Keamanan: pembatasan role; prepared statements; validasi ID, kategori, status dan panjang input; relasi waste_type_id harus sesuai data rujukan.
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
    $stmt = $pdo->query(
        'SELECT g.id, g.waste_type_id, w.name AS waste_name, g.name, g.type, ' .
        'g.category, g.status, g.description, g.created_at, g.updated_at ' .
        'FROM handling_guides g LEFT JOIN waste_types w ON w.id = g.waste_type_id ' .
        'ORDER BY g.name ASC, g.id ASC'
    );
    ecosort_json_response(200, [
        'success' => true,
        'items' => $stmt->fetchAll()
    ]);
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
    $id = ecosort_request_string($data, 'id', 'ID panduan', $idErrors);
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
            'message' => 'ID panduan tidak valid.',
            'errors' => $idErrors ?: ['id' => 'ID panduan tidak valid.']
        ]);
    }

    try {
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
        $pdo->beginTransaction();
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $find = $pdo->prepare(
            'SELECT id, name, status FROM handling_guides WHERE id = :id LIMIT 1 FOR UPDATE'
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $find->execute(['id' => $id]);
        $existing = $find->fetch();

        if (!$existing) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
            ecosort_json_response(404, [
                'success' => false,
                'message' => 'Panduan tidak ditemukan.'
            ]);
        }

        if ($existing['status'] === 'Nonaktif') {
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
            $pdo->commit();
            ecosort_json_response(200, [
                'success' => true,
                'message' => 'Panduan sudah nonaktif.'
            ]);
        }

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $update = $pdo->prepare(
            "UPDATE handling_guides SET status = 'Nonaktif', updated_at = NOW() WHERE id = :id"
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $update->execute(['id' => $id]);
        ecosort_record_activity(
            $pdo,
            $user,
            'content-delete',
            'Panduan dinonaktifkan',
            $existing['name']
        );
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
        $pdo->commit();

        ecosort_json_response(200, [
            'success' => true,
            'message' => 'Panduan berhasil dinonaktifkan.'
        ]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
        }
        error_log('ECOSORT handling guide archive error: ' . $error->getMessage());
        ecosort_json_response(500, [
            'success' => false,
            'message' => 'Panduan gagal dinonaktifkan.'
        ]);
    }
}

$errors = $idErrors;
$name = ecosort_request_string($data, 'name', 'Judul', $errors);
$type = ecosort_request_string($data, 'type', 'Jenis', $errors);
$category = ecosort_request_string($data, 'category', 'Kategori', $errors);
$status = ecosort_request_string($data, 'status', 'Status', $errors, 'Aktif');
$description = ecosort_request_string($data, 'description', 'Deskripsi', $errors);
if (array_key_exists('waste_type_id', $data) && $data['waste_type_id'] === null) {
    $data['waste_type_id'] = '';
}
$wasteTypeId = ecosort_request_string($data, 'waste_type_id', 'Jenis sampah terkait', $errors);
$categories = ['Organik', 'Anorganik', 'B3', 'Residu'];
$statuses = ['Aktif', 'Nonaktif'];
$length = static function (string $value): int {
    return function_exists('mb_strlen')
        ? mb_strlen($value, 'UTF-8')
        : strlen($value);
};

// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!isset($errors['name']) && ($length($name) < 3 || $length($name) > 150)) {
    $errors['name'] = 'Judul harus terdiri dari 3-150 karakter.';
}
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!isset($errors['type']) && ($length($type) < 2 || $length($type) > 100)) {
    $errors['type'] = 'Jenis harus terdiri dari 2-100 karakter.';
}
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!isset($errors['category']) && !in_array($category, $categories, true)) {
    $errors['category'] = 'Kategori panduan tidak valid.';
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
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!isset($errors['waste_type_id']) && strlen($wasteTypeId) > 64) {
    $errors['waste_type_id'] = 'Jenis sampah terkait tidak valid.';
}
if (
    !isset($errors['waste_type_id']) &&
    $wasteTypeId !== '' &&
    !preg_match('/^[A-Za-z0-9][A-Za-z0-9._:-]*$/D', $wasteTypeId)
) {
    $errors['waste_type_id'] = 'Jenis sampah terkait tidak valid.';
}
if (
    $method === 'PUT' &&
    (
        $id === '' ||
        strlen($id) > 64 ||
        !preg_match('/^[A-Za-z0-9][A-Za-z0-9._:-]*$/D', $id)
    )
) {
    $errors['id'] = 'ID panduan tidak valid.';
}
if ($errors) {
    ecosort_json_response(422, [
        'success' => false,
        'message' => 'Periksa kembali data panduan.',
        'errors' => $errors
    ]);
}

try {
    if ($wasteTypeId !== '') {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $waste = $pdo->prepare(
            'SELECT id, category FROM waste_types WHERE id = :id LIMIT 1'
        );
        $waste->execute(['id' => $wasteTypeId]);
        $relatedWaste = $waste->fetch();

        if (!$relatedWaste) {
            ecosort_json_response(422, [
                'success' => false,
                'message' => 'Jenis sampah terkait tidak ditemukan.',
                'errors' => ['waste_type_id' => 'Pilih jenis sampah yang tersedia.']
            ]);
        }

        if ($relatedWaste['category'] !== $category) {
            ecosort_json_response(422, [
                'success' => false,
                'message' => 'Kategori panduan harus sama dengan kategori jenis sampah terkait.',
                'errors' => ['waste_type_id' => 'Kategori panduan dan jenis sampah tidak cocok.']
            ]);
        }
    }

// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
    $pdo->beginTransaction();

    if ($method === 'PUT') {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $find = $pdo->prepare(
            'SELECT id FROM handling_guides WHERE id = :id LIMIT 1 FOR UPDATE'
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $find->execute(['id' => $id]);
        if (!$find->fetch()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
            ecosort_json_response(404, [
                'success' => false,
                'message' => 'Panduan tidak ditemukan.'
            ]);
        }
    }

    if ($wasteTypeId === '') {
        $duplicateSql =
            'SELECT id FROM handling_guides WHERE name = :name AND type = :type ' .
            'AND category = :category AND waste_type_id IS NULL';
        $duplicateParams = [
            'name' => $name,
            'type' => $type,
            'category' => $category
        ];
    } else {
        $duplicateSql =
            'SELECT id FROM handling_guides WHERE name = :name AND type = :type ' .
            'AND category = :category AND waste_type_id = :waste_type_id';
        $duplicateParams = [
            'name' => $name,
            'type' => $type,
            'category' => $category,
            'waste_type_id' => $wasteTypeId
        ];
    }

    if ($method === 'PUT') {
        $duplicateSql .= ' AND id <> :id';
        $duplicateParams['id'] = $id;
    }
    $duplicateSql .= ' LIMIT 1';
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $duplicate = $pdo->prepare($duplicateSql);
    $duplicate->execute($duplicateParams);

    if ($duplicate->fetch()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
        $pdo->rollBack();
        ecosort_json_response(409, [
            'success' => false,
            'message' => 'Panduan dengan judul, jenis, kategori, dan relasi tersebut sudah ada.',
            'errors' => ['name' => 'Data duplikat.']
        ]);
    }

    if ($method === 'POST') {
        $id = 'HG-' . bin2hex(random_bytes(16));
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $stmt = $pdo->prepare(
            'INSERT INTO handling_guides ' .
            '(id, waste_type_id, name, type, category, status, description) ' .
            'VALUES (:id, :waste_type_id, :name, :type, :category, :status, :description)'
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $stmt->execute([
            'id' => $id,
            'waste_type_id' => $wasteTypeId !== '' ? $wasteTypeId : null,
            'name' => $name,
            'type' => $type,
            'category' => $category,
            'status' => $status,
            'description' => $description
        ]);
        ecosort_record_activity($pdo, $user, 'content-add', 'Panduan ditambahkan', $name);
    } else {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $stmt = $pdo->prepare(
            'UPDATE handling_guides SET waste_type_id = :waste_type_id, name = :name, ' .
            'type = :type, category = :category, status = :status, description = :description, ' .
            'updated_at = NOW() WHERE id = :id'
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $stmt->execute([
            'id' => $id,
            'waste_type_id' => $wasteTypeId !== '' ? $wasteTypeId : null,
            'name' => $name,
            'type' => $type,
            'category' => $category,
            'status' => $status,
            'description' => $description
        ]);
        ecosort_record_activity($pdo, $user, 'content-edit', 'Panduan diperbarui', $name);
    }

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $select = $pdo->prepare(
        'SELECT g.id, g.waste_type_id, w.name AS waste_name, g.name, g.type, ' .
        'g.category, g.status, g.description, g.created_at, g.updated_at ' .
        'FROM handling_guides g LEFT JOIN waste_types w ON w.id = g.waste_type_id ' .
        'WHERE g.id = :id LIMIT 1'
    );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $select->execute(['id' => $id]);
    $item = $select->fetch();
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
    $pdo->commit();

    ecosort_json_response($method === 'POST' ? 201 : 200, [
        'success' => true,
        'message' => $method === 'POST'
            ? 'Panduan berhasil ditambahkan.'
            : 'Panduan berhasil diperbarui.',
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
            'message' => 'Relasi atau ID panduan tidak valid.'
        ]);
    }
    error_log('ECOSORT handling guide save error: ' . $error->getMessage());
    ecosort_json_response(500, [
        'success' => false,
        'message' => 'Panduan gagal disimpan.'
    ]);
} catch (Throwable $error) {
    if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
        $pdo->rollBack();
    }
    error_log('ECOSORT handling guide save error: ' . $error->getMessage());
    ecosort_json_response(500, [
        'success' => false,
        'message' => 'Panduan gagal disimpan.'
    ]);
}
