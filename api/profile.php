<?php
/**
 * ECOSORT - DOKUMENTASI FILE
 * Peran folder: Folder endpoint backend. File PHP di sini menerima request dari frontend, memvalidasi sesi/role dan data, berinteraksi dengan database, lalu mengirim respons.
 * Peran file: Endpoint profil akun. Membaca profil, mengelola nama/foto, dan menangani perubahan password dengan verifikasi password lama.
 * Penjelasan alur kode:
 * - Memuat dependensi/config yang dibutuhkan oleh endpoint (jika ada).
 * - Membaca metode HTTP dan/atau payload request sesuai kebutuhan file.
 * - Memvalidasi identitas, hak akses, parameter, dan data sebelum query dijalankan.
 * - Menjalankan query database dengan PDO/prepared statement bila file mengakses database.
 * - Mengirim hasil atau pesan kegagalan dalam format respons yang ditentukan file.
 * PETA RUBRIK PENILAIAN TAHAP 5:
 * - Backend/request: READ/UPDATE profil; validasi nama/foto, verifikasi password lama sebelum ganti password, password_hash, dan transaksi.
 * - Database: telusuri getDatabaseConnection(), nama tabel, dan query SQL di bawah.
 * - CRUD: cocokkan SELECT=Read, INSERT=Create, UPDATE=Update, DELETE/soft-delete=Delete sesuai operasi yang benar-benar tersedia.
 * - Keamanan: periksa helper autentikasi/role, validasi server-side, prepared statement, session, dan hashing password bila relevan.
 * Catatan: rincian fungsi dan blok kode dijelaskan pada PDF panduan terpisah.
 */
/**
 * PROFIL AKUN
 * Tujuan: membaca dan memperbarui profil, termasuk nama, foto profil, serta perubahan password saat login.
 * Akses: User, Sub Admin, dan Super Admin; akun yang diproses ditentukan dari sesi aktif.
 * Tabel: users; activity_logs untuk audit perubahan profil bila cabang tersebut mencatat aktivitas.
 * Operasi: GET membaca profil/foto; POST/PUT atau action terkait memperbarui foto/nama/password sesuai percabangan aktual.
 * Alur foto: validasi upload dan MIME/ukuran -> UPDATE BLOB + MIME -> commit. Alur password: validasi password lama -> password_verify -> password_hash password baru -> UPDATE. Semua perubahan memakai ID akun dari sesi.
 * Keamanan: kepemilikan profil ditentukan server-side; verifikasi password lama sebelum ganti password; prepared statements; transaksi; validasi file gambar dan MIME.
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

// Fungsi ecosort_profile_fetch: menjalankan bagian proses yang dipisahkan agar alur endpoint lebih terstruktur.
function ecosort_profile_fetch(PDO $pdo, int $userId): ?array
{
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $stmt = $pdo->prepare(
        'SELECT id, name, email, role, status, registered_name, updated_at, ' .
        '(profile_photo IS NOT NULL AND profile_photo_mime IS NOT NULL) AS has_photo ' .
        'FROM users WHERE id = :id LIMIT 1'
    );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $stmt->execute(['id' => $userId]);
    $profile = $stmt->fetch();

    return $profile ?: null;
}

// Fungsi ecosort_profile_response: menjalankan bagian proses yang dipisahkan agar alur endpoint lebih terstruktur.
function ecosort_profile_response(array $profile): array
{
    return [
        'id' => (int) $profile['id'],
        'name' => $profile['name'],
        'registered_name' => $profile['registered_name'],
        'email' => $profile['email'],
        'role' => $profile['role'],
        'status' => $profile['status'],
        'has_photo' => (bool) $profile['has_photo'],
        'updated_at' => $profile['updated_at']
    ];
}

// Fungsi ecosort_profile_name: menjalankan bagian proses yang dipisahkan agar alur endpoint lebih terstruktur.
function ecosort_profile_name($value): string
{
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (!is_string($value)) {
        ecosort_json_response(422, [
            'success' => false,
            'message' => 'Nama harus berupa teks.'
        ]);
    }

    $name = trim($value);
    $length = function_exists('mb_strlen')
        ? mb_strlen($name, 'UTF-8')
        : strlen($name);
    if ($length < 3 || $length > 100) {
        ecosort_json_response(422, [
            'success' => false,
            'message' => 'Nama harus terdiri dari 3-100 karakter.'
        ]);
    }

    return $name;
}

if ($method === 'GET' && ($_GET['photo'] ?? '') === '1') {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $stmt = $pdo->prepare(
        'SELECT profile_photo, profile_photo_mime FROM users WHERE id = :id LIMIT 1'
    );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $stmt->execute(['id' => (int) $user['id']]);
    $photo = $stmt->fetch();
    $allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];

    if (
        !$photo ||
        !is_string($photo['profile_photo']) ||
        !in_array($photo['profile_photo_mime'], $allowedMimes, true)
    ) {
        http_response_code(404);
        exit;
    }

    header('Content-Type: ' . $photo['profile_photo_mime']);
    header('Content-Length: ' . strlen($photo['profile_photo']));
    header('X-Content-Type-Options: nosniff');
    echo $photo['profile_photo'];
    exit;
}

if ($method === 'GET') {
    $profile = ecosort_profile_fetch($pdo, (int) $user['id']);
    if (!$profile) {
        ecosort_json_response(404, [
            'success' => false,
            'message' => 'Profil tidak ditemukan.'
        ]);
    }

    ecosort_json_response(200, [
        'success' => true,
        'profile' => ecosort_profile_response($profile)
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

if ($method === 'POST') {
    $file = $_FILES['photo'] ?? null;
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (!is_array($file) || !isset($file['error'], $file['tmp_name'])) {
        ecosort_json_response(422, [
            'success' => false,
            'message' => 'Pilih foto profil terlebih dahulu.'
        ]);
    }

    if ($file['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name'])) {
        ecosort_json_response(422, [
            'success' => false,
            'message' => 'Foto profil gagal diunggah.'
        ]);
    }

    $fileSize = filesize($file['tmp_name']);
    if ($fileSize === false || $fileSize < 1 || $fileSize > 2 * 1024 * 1024) {
        ecosort_json_response(422, [
            'success' => false,
            'message' => 'Ukuran foto maksimal 2 MB.'
        ]);
    }

    $allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
    $imageInfo = @getimagesize($file['tmp_name']);
    $imageMime = is_array($imageInfo) ? ($imageInfo['mime'] ?? '') : '';
    $signature = file_get_contents($file['tmp_name'], false, null, 0, 12);
    $signatureMatches = is_string($signature) && (
        ($imageMime === 'image/jpeg' && substr($signature, 0, 3) === "\xFF\xD8\xFF") ||
        ($imageMime === 'image/png' && substr($signature, 0, 8) === "\x89PNG\r\n\x1A\n") ||
        (
            $imageMime === 'image/webp' &&
            substr($signature, 0, 4) === 'RIFF' &&
            substr($signature, 8, 4) === 'WEBP'
        )
    );
    if (
        !is_array($imageInfo) ||
        (int) ($imageInfo[0] ?? 0) < 1 ||
        (int) ($imageInfo[1] ?? 0) < 1 ||
        !in_array($imageMime, $allowedMimes, true) ||
        !$signatureMatches
    ) {
        ecosort_json_response(422, [
            'success' => false,
            'message' => 'Format foto harus JPEG, PNG, atau WebP yang valid.'
        ]);
    }

    $photoBytes = file_get_contents($file['tmp_name']);
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (!is_string($photoBytes) || strlen($photoBytes) !== $fileSize) {
        ecosort_json_response(500, [
            'success' => false,
            'message' => 'Foto profil gagal dibaca.'
        ]);
    }

    $name = array_key_exists('name', $_POST)
        ? ecosort_profile_name($_POST['name'])
        : (string) $user['name'];

    try {
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
        $pdo->beginTransaction();
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $update = $pdo->prepare(
            'UPDATE users SET name = :name, profile_photo = :photo, ' .
            'profile_photo_mime = :mime, updated_at = NOW() WHERE id = :id'
        );
        $update->bindValue(':name', $name);
        $update->bindValue(':photo', $photoBytes, PDO::PARAM_LOB);
        $update->bindValue(':mime', $imageMime);
        $update->bindValue(':id', (int) $user['id'], PDO::PARAM_INT);
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $update->execute();
        ecosort_record_activity(
            $pdo,
            $user,
            'profile',
            'Profil diperbarui',
            'Nama atau foto profil diubah'
        );
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
        }
        error_log('ECOSORT profile photo update error: ' . $error->getMessage());
        ecosort_json_response(500, [
            'success' => false,
            'message' => 'Foto profil gagal disimpan.'
        ]);
    }

    $_SESSION['user']['name'] = $name;
    $profile = ecosort_profile_fetch($pdo, (int) $user['id']);
    ecosort_json_response(200, [
        'success' => true,
        'message' => 'Profil berhasil diperbarui.',
        'profile' => ecosort_profile_response($profile)
    ]);
}

if ($method === 'DELETE') {
    $raw = file_get_contents('php://input');
    $data = $raw !== '' ? json_decode($raw, true) : [];
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (!is_array($data) || json_last_error() !== JSON_ERROR_NONE) {
        ecosort_json_response(400, [
            'success' => false,
            'message' => 'Format data tidak valid.'
        ]);
    }
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (isset($data['restore_name']) && !is_bool($data['restore_name'])) {
        ecosort_json_response(422, [
            'success' => false,
            'message' => 'Permintaan pemulihan nama tidak valid.'
        ]);
    }

    $restoreName = $data['restore_name'] ?? false;
    try {
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
        $pdo->beginTransaction();
        $name = (string) $user['name'];
        if ($restoreName) {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
            $find = $pdo->prepare(
                'SELECT registered_name FROM users WHERE id = :id LIMIT 1 FOR UPDATE'
            );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
            $find->execute(['id' => (int) $user['id']]);
            $registeredName = $find->fetchColumn();
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
            if (!is_string($registeredName) || trim($registeredName) === '') {
                throw new RuntimeException('Nama awal akun tidak tersedia.');
            }
            $name = $registeredName;
        }

        if ($restoreName) {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
            $update = $pdo->prepare(
                'UPDATE users SET name = :name, profile_photo = NULL, ' .
                'profile_photo_mime = NULL, updated_at = NOW() WHERE id = :id'
            );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
            $update->execute(['name' => $name, 'id' => (int) $user['id']]);
        } else {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
            $update = $pdo->prepare(
                'UPDATE users SET profile_photo = NULL, profile_photo_mime = NULL, ' .
                'updated_at = NOW() WHERE id = :id'
            );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
            $update->execute(['id' => (int) $user['id']]);
        }

        ecosort_record_activity(
            $pdo,
            $user,
            'profile',
            $restoreName ? 'Profil direset' : 'Foto profil dihapus',
            $restoreName
                ? 'Nama awal akun dan foto profil dipulihkan'
                : 'Foto profil dihapus'
        );
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
        }
        error_log('ECOSORT profile reset error: ' . $error->getMessage());
        ecosort_json_response(500, [
            'success' => false,
            'message' => $restoreName
                ? 'Profil gagal dikembalikan ke nama awal.'
                : 'Foto profil gagal dihapus.'
        ]);
    }

    $_SESSION['user']['name'] = $name;
    $profile = ecosort_profile_fetch($pdo, (int) $user['id']);
    ecosort_json_response(200, [
        'success' => true,
        'message' => $restoreName
            ? 'Profil dikembalikan ke pengaturan awal.'
            : 'Foto profil berhasil dihapus.',
        'profile' => ecosort_profile_response($profile)
    ]);
}

$raw = file_get_contents('php://input');
$data = $raw !== '' ? json_decode($raw, true) : [];
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!is_array($data) || json_last_error() !== JSON_ERROR_NONE) {
    ecosort_json_response(400, [
        'success' => false,
        'message' => 'Format data tidak valid.'
    ]);
}

$hasPasswordUpdate = array_key_exists('password', $data) || array_key_exists('current_password', $data);
if ($hasPasswordUpdate) {
    $currentPassword = $data['current_password'] ?? null;
    $newPassword = $data['password'] ?? null;

    if (
        !is_string($currentPassword) ||
        !is_string($newPassword) ||
        $currentPassword === '' ||
        $newPassword === ''
    ) {
        ecosort_json_response(422, [
            'success' => false,
            'message' => 'Kata sandi saat ini dan kata sandi baru wajib diisi.'
        ]);
    }

// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (strlen($newPassword) < 8) {
        ecosort_json_response(422, [
            'success' => false,
            'message' => 'Password minimal 8 karakter.'
        ]);
    }

    if (
        defined('PASSWORD_BCRYPT') &&
        PASSWORD_DEFAULT === PASSWORD_BCRYPT &&
        strlen($newPassword) > 72
    ) {
        ecosort_json_response(422, [
            'success' => false,
            'message' => 'Password maksimal 72 byte.'
        ]);
    }

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $stmt = $pdo->prepare('SELECT password_hash FROM users WHERE id = :id LIMIT 1');
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $stmt->execute(['id' => (int) $user['id']]);
    $account = $stmt->fetch();

// RUBRIK KEAMANAN PASSWORD: password_verify membandingkan password masukan dengan hash tersimpan tanpa membuka password asli.
    if (!$account || !password_verify($currentPassword, $account['password_hash'])) {
        ecosort_json_response(401, [
            'success' => false,
            'message' => 'Kata sandi saat ini salah.'
        ]);
    }

// RUBRIK KEAMANAN PASSWORD: password_hash menghasilkan hash satu arah untuk disimpan; jangan menyimpan password asli.
    $passwordHash = password_hash($newPassword, defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_DEFAULT);
    if ($passwordHash === false) {
        ecosort_json_response(500, [
            'success' => false,
            'message' => 'Gagal mengenkripsi password baru.'
        ]);
    }

    try {
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
        $pdo->beginTransaction();
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $update = $pdo->prepare(
            'UPDATE users SET password_hash = :password_hash, updated_at = NOW() WHERE id = :id'
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $update->execute([
            'password_hash' => $passwordHash,
            'id' => (int) $user['id']
        ]);
        ecosort_record_activity(
            $pdo,
            $user,
            'password',
            'Kata sandi diubah',
            'Kata sandi akun berhasil diperbarui'
        );
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
        }
        error_log('ECOSORT profile password update error: ' . $error->getMessage());
        ecosort_json_response(500, [
            'success' => false,
            'message' => 'Kata sandi gagal diperbarui.'
        ]);
    }

    ecosort_json_response(200, [
        'success' => true,
        'message' => 'Kata sandi berhasil diubah.'
    ]);
}

$name = ecosort_profile_name($data['name'] ?? null);
try {
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
    $pdo->beginTransaction();
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $stmt = $pdo->prepare(
        'UPDATE users SET name = :name, updated_at = NOW() WHERE id = :id'
    );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $stmt->execute(['name' => $name, 'id' => (int) $user['id']]);
    ecosort_record_activity(
        $pdo,
        $user,
        'profile',
        'Profil diperbarui',
        'Informasi nama akun diubah'
    );
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
    $pdo->commit();
} catch (Throwable $error) {
    if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
        $pdo->rollBack();
    }
    error_log('ECOSORT profile update error: ' . $error->getMessage());
    ecosort_json_response(500, [
        'success' => false,
        'message' => 'Profil gagal diperbarui.'
    ]);
}

$_SESSION['user']['name'] = $name;
$profile = ecosort_profile_fetch($pdo, (int) $user['id']);
ecosort_json_response(200, [
    'success' => true,
    'message' => 'Profil berhasil diperbarui.',
    'profile' => ecosort_profile_response($profile)
]);
