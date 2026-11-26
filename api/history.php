<?php
/**
 * ECOSORT - DOKUMENTASI FILE
 * Peran folder: Folder endpoint backend. File PHP di sini menerima request dari frontend, memvalidasi sesi/role dan data, berinteraksi dengan database, lalu mengirim respons.
 * Peran file: Endpoint CRUD riwayat klasifikasi milik pengguna. Membaca dan mengelola classification_history dengan pemeriksaan kepemilikan berdasarkan user_id sesi.
 * Penjelasan alur kode:
 * - Memuat dependensi/config yang dibutuhkan oleh endpoint (jika ada).
 * - Membaca metode HTTP dan/atau payload request sesuai kebutuhan file.
 * - Memvalidasi identitas, hak akses, parameter, dan data sebelum query dijalankan.
 * - Menjalankan query database dengan PDO/prepared statement bila file mengakses database.
 * - Mengirim hasil atau pesan kegagalan dalam format respons yang ditentukan file.
 * PETA RUBRIK PENILAIAN TAHAP 5:
 * - Backend/request: CRUD classification_history; tunjukkan pembatasan user_id berdasarkan akun yang login dan prepared statement.
 * - Database: telusuri getDatabaseConnection(), nama tabel, dan query SQL di bawah.
 * - CRUD: cocokkan SELECT=Read, INSERT=Create, UPDATE=Update, DELETE/soft-delete=Delete sesuai operasi yang benar-benar tersedia.
 * - Keamanan: periksa helper autentikasi/role, validasi server-side, prepared statement, session, dan hashing password bila relevan.
 * Catatan: rincian fungsi dan blok kode dijelaskan pada PDF panduan terpisah.
 */
/**
 * CRUD RIWAYAT KLASIFIKASI PENGGUNA
 * Tujuan: User membaca, menambah, mengubah, dan menghapus riwayat klasifikasi miliknya sendiri.
 * Metode HTTP: GET, POST, PUT, DELETE.
 * Akses: hanya role User.
 * Tabel: classification_history.
 * Alur GET: SELECT berdasarkan user_id dari sesi. POST: validasi payload -> transaksi -> INSERT -> SELECT hasil -> commit. PUT: cek kepemilikan record (id + user_id) -> UPDATE -> commit. DELETE: DELETE dengan syarat id + user_id -> commit.
 * Keamanan: ownership check mencegah pengguna mengubah/menghapus riwayat orang lain; prepared statements; validasi JSON/field; transaksi dan rollback saat gagal.
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/config/database.php';
require_once __DIR__ . '/require-auth.php';

// Membuka koneksi database melalui konfigurasi pusat.
$pdo = getDatabaseConnection();
// RUBRIK KEAMANAN: gate ini memastikan request berasal dari sesi yang sah dan role-nya diizinkan sebelum query/aksi dilanjutkan.
$user = ecosort_require_role($pdo, 'User');

// Fungsi ecosort_history_payload: menjalankan bagian proses yang dipisahkan agar alur endpoint lebih terstruktur.
function ecosort_history_payload(array $data): array
{
    $errors = [];
    $name = ecosort_request_string($data, 'name', 'Nama', $errors);
    $description = ecosort_request_string($data, 'description', 'Deskripsi', $errors);
    $category = ecosort_request_string($data, 'category', 'Kategori', $errors);
    $reason = ecosort_request_string(
        $data,
        'reason',
        'Alasan',
        $errors,
        'Tidak ada alasan tambahan.'
    );
    $recommendation = ecosort_request_string(
        $data,
        'recommendation',
        'Rekomendasi',
        $errors,
        'Lakukan penanganan sesuai kategori.'
    );
    $tip = ecosort_request_string($data, 'tip', 'Tips', $errors);
    $tone = ecosort_request_string($data, 'tone', 'Warna', $errors, 'green');
    $icon = ecosort_request_string($data, 'icon', 'Ikon', $errors, 'logo');
    $handling = $data['handling'] ?? [];

    $length = static function (string $value): int {
        return function_exists('mb_strlen')
            ? mb_strlen($value, 'UTF-8')
            : strlen($value);
    };

    if ($name === '' || $length($name) > 150) {
        $errors['name'] = 'Nama wajib diisi dan maksimal 150 karakter.';
    }
    if ($description === '') {
        $errors['description'] = 'Deskripsi wajib diisi.';
    }
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (!in_array($category, ['Organik', 'Anorganik', 'B3', 'Residu'], true)) {
        $errors['category'] = 'Kategori klasifikasi tidak valid.';
    }
    if ($length($tone) > 20 || $length($icon) > 50) {
        $errors['presentation'] = 'Informasi tampilan riwayat tidak valid.';
    }
    if (!is_array($handling) || count($handling) > 100) {
        $errors['handling'] = 'Daftar penanganan tidak valid.';
        $handling = [];
    } else {
        foreach ($handling as $index => $step) {
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
            if (!is_string($step) || $length($step) > 1000) {
                $errors['handling'] = 'Daftar penanganan tidak valid.';
                break;
            }
            $handling[$index] = trim($step);
        }
    }

    return [
        'payload' => [
            'name' => $name,
            'description' => $description,
            'category' => $category,
            'reason' => $reason,
            'recommendation' => $recommendation,
            'tip' => $tip,
            'tone' => $tone,
            'icon' => $icon,
            'handling' => $handling
        ],
        'errors' => $errors
    ];
}

// Cabang GET: mengambil data dari database dan mengirimkannya ke frontend.
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $stmt = $pdo->prepare('SELECT id, user_id, name, description, category, tone, icon, reason, recommendation, handling, tip, created_at, updated_at FROM classification_history WHERE user_id = :user_id ORDER BY created_at DESC, id DESC');
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $stmt->execute(['user_id' => (int) $user['id']]);
    $rows = $stmt->fetchAll();

    foreach ($rows as &$row) {
        $row['handling'] = json_decode($row['handling'], true) ?: [];
    }
    unset($row);

    ecosort_json_response(200, [
        'success' => true,
        'records' => $rows
    ]);
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    // RUBRIK KEAMANAN: validasi origin membantu menolak request tulis lintas situs yang tidak berasal dari aplikasi ECOSORT.
ecosort_require_same_origin();
    $raw = file_get_contents('php://input');
    $data = $raw !== '' ? json_decode($raw, true) : [];
    if (!is_array($data)) {
// RUBRIK BACKEND: hasil proses dikirim kembali sebagai JSON beserta status HTTP agar frontend mengetahui sukses/gagal.
        ecosort_json_response(400, ['success' => false, 'message' => 'Format data tidak valid.']);
    }

    $validated = ecosort_history_payload($data);
    if ($validated['errors']) {
        ecosort_json_response(422, [
            'success' => false,
            'message' => 'Periksa kembali data riwayat.',
            'errors' => $validated['errors']
        ]);
    }

    $payload = $validated['payload'];
    try {
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
        $pdo->beginTransaction();
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $stmt = $pdo->prepare(
            'INSERT INTO classification_history ' .
            '(user_id, name, description, category, tone, icon, reason, recommendation, handling, tip) ' .
            'VALUES (:user_id, :name, :description, :category, :tone, :icon, :reason, :recommendation, :handling, :tip)'
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $stmt->execute([
            'user_id' => (int) $user['id'],
            'name' => $payload['name'],
            'description' => $payload['description'],
            'category' => $payload['category'],
            'tone' => $payload['tone'] !== '' ? $payload['tone'] : 'green',
            'icon' => $payload['icon'] !== '' ? $payload['icon'] : 'logo',
            'reason' => $payload['reason'],
            'recommendation' => $payload['recommendation'],
            'handling' => json_encode($payload['handling'], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
            'tip' => $payload['tip']
        ]);
        $recordId = (int) $pdo->lastInsertId();
        ecosort_record_activity(
            $pdo,
            $user,
            'classify',
            'Klasifikasi sampah disimpan',
            $payload['name'] . ' -> ' . $payload['category']
        );

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $created = $pdo->prepare(
            'SELECT id, user_id, name, description, category, tone, icon, reason, recommendation, handling, tip, created_at, updated_at ' .
            'FROM classification_history WHERE id = :id LIMIT 1'
        );
        $created->execute(['id' => $recordId]);
        $record = $created->fetch();
        $record['handling'] = json_decode($record['handling'], true) ?: [];
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
        $pdo->commit();

        ecosort_json_response(201, [
            'success' => true,
            'message' => 'Riwayat klasifikasi berhasil disimpan.',
            'record' => $record
        ]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
        }
        error_log('ECOSORT classification history create error: ' . $error->getMessage());
        ecosort_json_response(500, [
            'success' => false,
            'message' => 'Riwayat klasifikasi gagal disimpan.'
        ]);
    }
}

if ($_SERVER['REQUEST_METHOD'] === 'PUT') {
    // RUBRIK KEAMANAN: validasi origin membantu menolak request tulis lintas situs yang tidak berasal dari aplikasi ECOSORT.
ecosort_require_same_origin();
    $raw = file_get_contents('php://input');
    $data = $raw !== '' ? json_decode($raw, true) : [];
    if (!is_array($data)) {
// RUBRIK BACKEND: hasil proses dikirim kembali sebagai JSON beserta status HTTP agar frontend mengetahui sukses/gagal.
        ecosort_json_response(400, ['success' => false, 'message' => 'Format data tidak valid.']);
    }

    $idValue = $data['id'] ?? null;
    if (
        (!is_string($idValue) && !is_int($idValue)) ||
        !preg_match('/^\d+$/D', (string) $idValue)
    ) {
// RUBRIK BACKEND: hasil proses dikirim kembali sebagai JSON beserta status HTTP agar frontend mengetahui sukses/gagal.
        ecosort_json_response(422, ['success' => false, 'message' => 'ID riwayat tidak valid.']);
    }
    $id = (int) $idValue;
    if ($id <= 0) {
// RUBRIK BACKEND: hasil proses dikirim kembali sebagai JSON beserta status HTTP agar frontend mengetahui sukses/gagal.
        ecosort_json_response(422, ['success' => false, 'message' => 'ID riwayat tidak valid.']);
    }

    $validated = ecosort_history_payload($data);
    if ($validated['errors']) {
        ecosort_json_response(422, [
            'success' => false,
            'message' => 'Periksa kembali data riwayat.',
            'errors' => $validated['errors']
        ]);
    }

    $payload = $validated['payload'];
    try {
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
        $pdo->beginTransaction();
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $check = $pdo->prepare(
            'SELECT id FROM classification_history ' .
            'WHERE id = :id AND user_id = :user_id LIMIT 1 FOR UPDATE'
        );
        $check->execute(['id' => $id, 'user_id' => (int) $user['id']]);
        if (!$check->fetch()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
// RUBRIK BACKEND: hasil proses dikirim kembali sebagai JSON beserta status HTTP agar frontend mengetahui sukses/gagal.
            ecosort_json_response(404, ['success' => false, 'message' => 'Riwayat tidak ditemukan.']);
        }

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $stmt = $pdo->prepare(
            'UPDATE classification_history SET name = :name, description = :description, ' .
            'category = :category, tone = :tone, icon = :icon, reason = :reason, ' .
            'recommendation = :recommendation, handling = :handling, tip = :tip, ' .
            'updated_at = NOW() WHERE id = :id AND user_id = :user_id'
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $stmt->execute([
            'name' => $payload['name'],
            'description' => $payload['description'],
            'category' => $payload['category'],
            'tone' => $payload['tone'] !== '' ? $payload['tone'] : 'green',
            'icon' => $payload['icon'] !== '' ? $payload['icon'] : 'logo',
            'reason' => $payload['reason'],
            'recommendation' => $payload['recommendation'],
            'handling' => json_encode($payload['handling'], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
            'tip' => $payload['tip'],
            'id' => $id,
            'user_id' => (int) $user['id']
        ]);
        ecosort_record_activity(
            $pdo,
            $user,
            'history-edit',
            'Riwayat klasifikasi diperbarui',
            $payload['name'] . ' -> ' . $payload['category']
        );
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
        $pdo->commit();

        ecosort_json_response(200, [
            'success' => true,
            'message' => 'Riwayat berhasil diperbarui.'
        ]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
        }
        error_log('ECOSORT classification history update error: ' . $error->getMessage());
        ecosort_json_response(500, [
            'success' => false,
            'message' => 'Riwayat gagal diperbarui.'
        ]);
    }
}

if ($_SERVER['REQUEST_METHOD'] === 'DELETE') {
    // RUBRIK KEAMANAN: validasi origin membantu menolak request tulis lintas situs yang tidak berasal dari aplikasi ECOSORT.
ecosort_require_same_origin();
    $raw = file_get_contents('php://input');
    $data = $raw !== '' ? json_decode($raw, true) : [];
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (!is_array($data) || json_last_error() !== JSON_ERROR_NONE) {
// RUBRIK BACKEND: hasil proses dikirim kembali sebagai JSON beserta status HTTP agar frontend mengetahui sukses/gagal.
        ecosort_json_response(400, ['success' => false, 'message' => 'Format data tidak valid.']);
    }

    $idValue = $data['id'] ?? null;
    if (
        (!is_string($idValue) && !is_int($idValue)) ||
        !preg_match('/^\d+$/D', (string) $idValue)
    ) {
// RUBRIK BACKEND: hasil proses dikirim kembali sebagai JSON beserta status HTTP agar frontend mengetahui sukses/gagal.
        ecosort_json_response(422, ['success' => false, 'message' => 'ID riwayat tidak valid.']);
    }
    $id = (int) $idValue;
    if ($id <= 0) {
// RUBRIK BACKEND: hasil proses dikirim kembali sebagai JSON beserta status HTTP agar frontend mengetahui sukses/gagal.
        ecosort_json_response(422, ['success' => false, 'message' => 'ID riwayat tidak valid.']);
    }

    try {
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
        $pdo->beginTransaction();
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $stmt = $pdo->prepare(
            'DELETE FROM classification_history WHERE id = :id AND user_id = :user_id'
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $stmt->execute(['id' => $id, 'user_id' => (int) $user['id']]);
        if ($stmt->rowCount() === 0) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
            ecosort_json_response(404, [
                'success' => false,
                'message' => 'Riwayat tidak ditemukan.'
            ]);
        }
        ecosort_record_activity($pdo, $user, 'history-delete', 'Riwayat klasifikasi dihapus', 'ID riwayat ' . $id);
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
        $pdo->commit();

// RUBRIK BACKEND: hasil proses dikirim kembali sebagai JSON beserta status HTTP agar frontend mengetahui sukses/gagal.
        ecosort_json_response(200, ['success' => true, 'message' => 'Riwayat berhasil dihapus.']);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
        }
        error_log('ECOSORT classification history delete error: ' . $error->getMessage());
        ecosort_json_response(500, [
            'success' => false,
            'message' => 'Riwayat gagal dihapus.'
        ]);
    }
}

// RUBRIK BACKEND: hasil proses dikirim kembali sebagai JSON beserta status HTTP agar frontend mengetahui sukses/gagal.
ecosort_json_response(405, ['success' => false, 'message' => 'Metode request tidak diizinkan.']);
