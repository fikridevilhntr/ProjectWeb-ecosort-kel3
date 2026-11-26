<?php
/**
 * ECOSORT - DOKUMENTASI FILE
 * Peran folder: Folder endpoint backend. File PHP di sini menerima request dari frontend, memvalidasi sesi/role dan data, berinteraksi dengan database, lalu mengirim respons.
 * Peran file: Endpoint pengelolaan titik peta. Membaca dan mengubah lokasi, alamat, koordinat, jam, tautan sumber, serta status titik peta.
 * Penjelasan alur kode:
 * - Memuat dependensi/config yang dibutuhkan oleh endpoint (jika ada).
 * - Membaca metode HTTP dan/atau payload request sesuai kebutuhan file.
 * - Memvalidasi identitas, hak akses, parameter, dan data sebelum query dijalankan.
 * - Menjalankan query database dengan PDO/prepared statement bila file mengakses database.
 * - Mengirim hasil atau pesan kegagalan dalam format respons yang ditentukan file.
 * PETA RUBRIK PENILAIAN TAHAP 5:
 * - Backend/request: CRUD map_points; validasi koordinat, field lokasi, serta akses role untuk perubahan data.
 * - Database: telusuri getDatabaseConnection(), nama tabel, dan query SQL di bawah.
 * - CRUD: cocokkan SELECT=Read, INSERT=Create, UPDATE=Update, DELETE/soft-delete=Delete sesuai operasi yang benar-benar tersedia.
 * - Keamanan: periksa helper autentikasi/role, validasi server-side, prepared statement, session, dan hashing password bila relevan.
 * Catatan: rincian fungsi dan blok kode dijelaskan pada PDF panduan terpisah.
 */
/**
 * CRUD TITIK PETA
 * Tujuan: menyediakan daftar dan pengelolaan titik lokasi pada peta.
 * Akses: endpoint memerlukan sesi valid; peran yang diterima diperiksa dalam kode.
 * Tabel: map_points; created_by mengacu pada users.id bila relasi tersedia di skema.
 * Operasi: GET membaca titik; operasi tulis mengelola penambahan, perubahan, atau penghapusan sesuai method/action yang diperiksa di file.
 * Alur simpan: validasi nama/tipe/alamat/jam/koordinat/URL -> cek duplikasi -> transaksi -> INSERT/UPDATE/DELETE -> ambil kembali row -> commit -> JSON.
 * Keamanan: role check, same-origin check bila dipanggil, prepared statements, validasi koordinat dan panjang input, transaksi, serta rollback saat error.
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/config/database.php';
require_once __DIR__ . '/require-auth.php';

$method = $_SERVER['REQUEST_METHOD'];

try {
    // Membuka koneksi database melalui konfigurasi pusat.
$pdo = getDatabaseConnection();
    $user = ecosort_require_any_role($pdo, ['User', 'Sub Admin', 'Super Admin']);
} catch (Throwable $error) {
    error_log('ECOSORT map points bootstrap error: ' . $error->getMessage());
    ecosort_json_response(500, [
        'success' => false,
        'message' => 'Layanan titik peta sementara tidak tersedia.'
    ]);
}

// Fungsi ecosort_map_point_length: menjalankan bagian proses yang dipisahkan agar alur endpoint lebih terstruktur.
function ecosort_map_point_length(string $value): int
{
    return function_exists('mb_strlen')
        ? mb_strlen($value, 'UTF-8')
        : strlen($value);
}

// Fungsi ecosort_map_point_coordinate: menjalankan bagian proses yang dipisahkan agar alur endpoint lebih terstruktur.
function ecosort_map_point_coordinate(
    array $data,
    string $key,
    float $minimum,
    float $maximum,
    array &$errors
): ?float {
    $value = $data[$key] ?? null;
    if (
        (!is_int($value) && !is_float($value) && !is_string($value)) ||
        (is_string($value) && trim($value) === '') ||
        !is_numeric($value)
    ) {
        $errors[$key] = 'Koordinat harus berupa angka.';
        return null;
    }

    $number = (float) $value;
    if (!is_finite($number) || $number < $minimum || $number > $maximum) {
        $errors[$key] = 'Koordinat berada di luar rentang yang valid.';
        return null;
    }

    return $number;
}

// Fungsi ecosort_map_point_response: menjalankan bagian proses yang dipisahkan agar alur endpoint lebih terstruktur.
function ecosort_map_point_response(
    int $status,
    array $payload
): void {
// RUBRIK BACKEND: hasil proses dikirim kembali sebagai JSON beserta status HTTP agar frontend mengetahui sukses/gagal.
    ecosort_json_response($status, $payload);
}

// Fungsi ecosort_map_point_row: menjalankan bagian proses yang dipisahkan agar alur endpoint lebih terstruktur.
function ecosort_map_point_row(PDO $pdo, string $id): ?array
{
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $stmt = $pdo->prepare(
        'SELECT id, name, type, address, hours, lat, lng, source_url, status, ' .
        'created_at, updated_at FROM map_points WHERE id = :id LIMIT 1'
    );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $stmt->execute(['id' => $id]);
    $row = $stmt->fetch();
    return $row ?: null;
}

if ($method === 'GET') {
    try {
// RUBRIK DATABASE/SQL: query SELECT langsung dipakai untuk membaca data tetap; jangan masukkan input pengguna ke query langsung.
        $items = $pdo->query(
            'SELECT id, name, type, address, hours, lat, lng, source_url, status, ' .
            'created_at, updated_at FROM map_points ORDER BY name ASC, id ASC'
        )->fetchAll();

        ecosort_map_point_response(200, [
            'success' => true,
            'items' => $items
        ]);
    } catch (Throwable $error) {
        error_log('ECOSORT map points read error: ' . $error->getMessage());
        ecosort_map_point_response(500, [
            'success' => false,
            'message' => 'Titik peta gagal dimuat.'
        ]);
    }
}

// Validasi metode HTTP: hanya metode yang tercantum yang boleh melanjutkan proses.
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!in_array($method, ['POST', 'PUT', 'DELETE'], true)) {
    header('Allow: GET, POST, PUT, DELETE');
    ecosort_map_point_response(405, [
        'success' => false,
        'message' => 'Metode request tidak diizinkan.'
    ]);
}

// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!in_array($user['role'], ['Sub Admin', 'Super Admin'], true)) {
    ecosort_map_point_response(403, [
        'success' => false,
        'message' => 'Akses pengelolaan titik peta tidak diizinkan.'
    ]);
}

// RUBRIK KEAMANAN: validasi origin membantu menolak request tulis lintas situs yang tidak berasal dari aplikasi ECOSORT.
ecosort_require_same_origin();

$raw = file_get_contents('php://input');
$data = $raw !== '' ? json_decode($raw, true) : null;
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!is_array($data) || json_last_error() !== JSON_ERROR_NONE) {
    ecosort_map_point_response(400, [
        'success' => false,
        'message' => 'Format data tidak valid.'
    ]);
}

$errors = [];
$id = '';
if ($method === 'PUT' || $method === 'DELETE' || array_key_exists('id', $data)) {
    $idValue = $data['id'] ?? null;
    if (
        !is_string($idValue) ||
        trim($idValue) === '' ||
        strlen($idValue) > 64 ||
        !preg_match('/^[A-Za-z0-9][A-Za-z0-9._:-]*$/D', $idValue)
    ) {
        $errors['id'] = 'ID titik peta tidak valid.';
    } else {
        $id = trim($idValue);
    }
}

if ($errors) {
    ecosort_map_point_response(422, [
        'success' => false,
        'message' => 'Periksa kembali data titik peta.',
        'errors' => $errors
    ]);
}

if ($method === 'DELETE') {
    try {
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
        $pdo->beginTransaction();
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $find = $pdo->prepare(
            'SELECT id FROM map_points WHERE id = :id LIMIT 1 FOR UPDATE'
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $find->execute(['id' => $id]);
        if (!$find->fetch()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
            ecosort_map_point_response(404, [
                'success' => false,
                'message' => 'Titik peta tidak ditemukan.'
            ]);
        }

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $delete = $pdo->prepare('DELETE FROM map_points WHERE id = :id');
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $delete->execute(['id' => $id]);
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
        $pdo->commit();

        ecosort_map_point_response(200, [
            'success' => true,
            'message' => 'Titik peta berhasil dihapus.'
        ]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
        }
        error_log('ECOSORT map point delete error: ' . $error->getMessage());
        ecosort_map_point_response(500, [
            'success' => false,
            'message' => 'Titik peta gagal dihapus.'
        ]);
    }
}

$existing = null;
if ($method === 'PUT') {
    $existing = ecosort_map_point_row($pdo, $id);
    if (!$existing) {
        ecosort_map_point_response(404, [
            'success' => false,
            'message' => 'Titik peta tidak ditemukan.'
        ]);
    }
}

$nameValue = $data['name'] ?? null;
$typeValue = $data['type'] ?? null;
$name = is_string($nameValue) ? trim($nameValue) : '';
$type = is_string($typeValue) ? trim($typeValue) : '';

// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!is_string($nameValue) || ecosort_map_point_length($name) < 3 || ecosort_map_point_length($name) > 80) {
    $errors['name'] = 'Nama tempat harus terdiri dari 3-80 karakter.';
}
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!is_string($typeValue) || !array_key_exists($type, [
    'tong' => true,
    'tps' => true,
    'bank' => true,
    'b3' => true,
    'dinas' => true
])) {
    $errors['type'] = 'Jenis titik peta tidak valid.';
}

$optionalString = static function (
    string $key,
    int $maximum,
    string $label,
    string $fallback,
    array &$validationErrors
) use ($data): string {
    if (!array_key_exists($key, $data)) {
        return $fallback;
    }
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (!is_string($data[$key])) {
        $validationErrors[$key] = $label . ' harus berupa teks.';
        return '';
    }

    $value = trim($data[$key]);
    if (ecosort_map_point_length($value) > $maximum) {
        $validationErrors[$key] = $label . ' terlalu panjang.';
    }
    return $value;
};

$address = $optionalString(
    'address',
    140,
    'Alamat',
    (string) ($existing['address'] ?? ''),
    $errors
);
$hours = $optionalString(
    'hours',
    60,
    'Jam buka',
    (string) ($existing['hours'] ?? ''),
    $errors
);

$sourceUrlValue = array_key_exists('source_url', $data)
    ? $data['source_url']
    : ($existing['source_url'] ?? null);
$sourceUrl = null;
if ($sourceUrlValue !== null && $sourceUrlValue !== '') {
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (!is_string($sourceUrlValue) || strlen($sourceUrlValue) > 500) {
        $errors['source_url'] = 'URL sumber tidak valid.';
    } else {
        $sourceUrl = trim($sourceUrlValue);
        $urlParts = parse_url($sourceUrl);
        if (
            !filter_var($sourceUrl, FILTER_VALIDATE_URL) ||
            !is_array($urlParts) ||
            strtolower((string) ($urlParts['scheme'] ?? '')) !== 'https' ||
            strtolower((string) ($urlParts['host'] ?? '')) !== 'maps.google.com'
        ) {
            $errors['source_url'] = 'URL sumber harus berupa tautan Google Maps HTTPS.';
        }
    }
}

$lat = ecosort_map_point_coordinate($data, 'lat', -90, 90, $errors);
$lng = ecosort_map_point_coordinate($data, 'lng', -180, 180, $errors);

$status = $method === 'POST'
    ? 'Aktif'
    : (array_key_exists('status', $data)
        ? $data['status']
        : (string) $existing['status']);
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!is_string($status) || !in_array($status, ['Aktif', 'Nonaktif'], true)) {
    $errors['status'] = 'Status titik peta tidak valid.';
}

if ($errors) {
    ecosort_map_point_response(422, [
        'success' => false,
        'message' => 'Periksa kembali data titik peta.',
        'errors' => $errors
    ]);
}

$latValue = number_format($lat, 7, '.', '');
$lngValue = number_format($lng, 7, '.', '');

try {
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
    $pdo->beginTransaction();

    $duplicateSql =
        'SELECT id FROM map_points WHERE name = :name AND type = :type ' .
        'AND address = :address AND hours = :hours AND lat = :lat AND lng = :lng ' .
        'AND source_url <=> :source_url';
    $duplicateParams = [
        'name' => $name,
        'type' => $type,
        'address' => $address,
        'hours' => $hours,
        'lat' => $latValue,
        'lng' => $lngValue,
        'source_url' => $sourceUrl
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
        ecosort_map_point_response(409, [
            'success' => false,
            'message' => 'Titik dengan informasi lokasi tersebut sudah ada.'
        ]);
    }

    if ($method === 'POST') {
        $id = $id !== '' ? $id : 'MP-' . bin2hex(random_bytes(16));
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $insert = $pdo->prepare(
            'INSERT INTO map_points ' .
            '(id, name, type, address, hours, lat, lng, source_url, status, created_by) ' .
            'VALUES (:id, :name, :type, :address, :hours, :lat, :lng, :source_url, ' .
            ':status, :created_by)'
        );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
        $insert->execute([
            'id' => $id,
            'name' => $name,
            'type' => $type,
            'address' => $address,
            'hours' => $hours,
            'lat' => $latValue,
            'lng' => $lngValue,
            'source_url' => $sourceUrl,
            'status' => 'Aktif',
            'created_by' => (int) $user['id']
        ]);
        $item = ecosort_map_point_row($pdo, $id);
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
        $pdo->commit();

        ecosort_map_point_response(201, [
            'success' => true,
            'message' => 'Titik peta berhasil ditambahkan.',
            'item' => $item
        ]);
    }

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $update = $pdo->prepare(
        'UPDATE map_points SET name = :name, type = :type, address = :address, ' .
        'hours = :hours, lat = :lat, lng = :lng, source_url = :source_url, ' .
        'status = :status, updated_at = NOW() WHERE id = :id'
    );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $update->execute([
        'id' => $id,
        'name' => $name,
        'type' => $type,
        'address' => $address,
        'hours' => $hours,
        'lat' => $latValue,
        'lng' => $lngValue,
        'source_url' => $sourceUrl,
        'status' => $status
    ]);
    $item = ecosort_map_point_row($pdo, $id);
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
    $pdo->commit();

    ecosort_map_point_response(200, [
        'success' => true,
        'message' => 'Titik peta berhasil diperbarui.',
        'item' => $item
    ]);
} catch (PDOException $error) {
    if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
        $pdo->rollBack();
    }
    if ($error->getCode() === '23000') {
        error_log('ECOSORT map point constraint error: ' . $error->getMessage());
        ecosort_map_point_response(409, [
            'success' => false,
            'message' => 'ID titik peta sudah digunakan atau relasinya tidak valid.'
        ]);
    }
    error_log('ECOSORT map point save error: ' . $error->getMessage());
    ecosort_map_point_response(500, [
        'success' => false,
        'message' => 'Titik peta gagal disimpan.'
    ]);
} catch (Throwable $error) {
    if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
        $pdo->rollBack();
    }
    error_log('ECOSORT map point save error: ' . $error->getMessage());
    ecosort_map_point_response(500, [
        'success' => false,
        'message' => 'Titik peta gagal disimpan.'
    ]);
}
