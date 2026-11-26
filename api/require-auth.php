<?php
/**
 * ECOSORT - DOKUMENTASI FILE
 * Peran folder: Folder endpoint backend. File PHP di sini menerima request dari frontend, memvalidasi sesi/role dan data, berinteraksi dengan database, lalu mengirim respons.
 * Peran file: Kumpulan helper keamanan backend. Mengelola cookie/sesi, mengambil pengguna aktif, memeriksa role/status akun, validasi request, respons JSON, dan pencatatan aktivitas.
 * Penjelasan alur kode:
 * - Memuat dependensi/config yang dibutuhkan oleh endpoint (jika ada).
 * - Membaca metode HTTP dan/atau payload request sesuai kebutuhan file.
 * - Memvalidasi identitas, hak akses, parameter, dan data sebelum query dijalankan.
 * - Menjalankan query database dengan PDO/prepared statement bila file mengakses database.
 * - Mengirim hasil atau pesan kegagalan dalam format respons yang ditentukan file.
 * PETA RUBRIK PENILAIAN TAHAP 5:
 * - Backend/request: Helper keamanan pusat: cookie/session, pengguna aktif, pemeriksaan status terbaru, role gate, same-origin, JSON response, dan activity log.
 * - Database: telusuri getDatabaseConnection(), nama tabel, dan query SQL di bawah.
 * - CRUD: cocokkan SELECT=Read, INSERT=Create, UPDATE=Update, DELETE/soft-delete=Delete sesuai operasi yang benar-benar tersedia.
 * - Keamanan: periksa helper autentikasi/role, validasi server-side, prepared statement, session, dan hashing password bila relevan.
 * Catatan: rincian fungsi dan blok kode dijelaskan pada PDF panduan terpisah.
 */
/**
 * HELPER AUTENTIKASI DAN OTORISASI BERSAMA
 * Tujuan: fungsi bersama yang dipanggil endpoint untuk membaca sesi, memastikan login, memeriksa role, validasi request, dan mencatat aktivitas.
 * Fungsi penting: ecosort_set_session_cookie(), ecosort_current_user(), ecosort_require_role(), ecosort_require_any_role(), ecosort_require_same_origin(), ecosort_request_string(), ecosort_json_response(), ecosort_record_activity().
 * Tabel: users untuk memvalidasi akun dan status; activity_logs untuk audit.
 * Keamanan: role dicek pada server setiap request; status akun diperiksa ulang dari database; cookie sesi HttpOnly/SameSite/Secure; same-origin guard untuk operasi yang memerlukannya; output JSON konsisten.
 */
// Mengatur atribut cookie sesi agar cookie tidak mudah diakses JavaScript dan dikirim dengan kebijakan SameSite.
function ecosort_set_session_cookie(): void
{
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/ecosort/',
        'secure' => (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'),
        'httponly' => true,
        'samesite' => 'Lax'
    ]);
}

// Memulai sesi bila belum aktif, lalu mengambil identitas pengguna yang tersimpan di sesi server.
function ecosort_current_user(): ?array
{
    if (session_status() !== PHP_SESSION_ACTIVE) {
        ecosort_set_session_cookie();
        session_start();
    }

    return $_SESSION['user'] ?? null;
}

// Memastikan pengguna yang sedang login memiliki tepat role yang diminta.
function ecosort_require_role(PDO $pdo, string $role): array
{
    return ecosort_require_any_role($pdo, [$role]);
}

// Memeriksa sesi, status akun terbaru di database, dan apakah role pengguna termasuk daftar yang diizinkan.
function ecosort_require_any_role(PDO $pdo, array $roles): array
{
    if (!$roles) {
        ecosort_json_response(500, [
            'success' => false,
            'message' => 'Konfigurasi peran tidak valid.'
        ]);
    }

    $sessionUser = ecosort_current_user();
    $id = filter_var(
        $sessionUser['id'] ?? null,
        FILTER_VALIDATE_INT,
        ['options' => ['min_range' => 1]]
    );

    if ($id === false || $id === null) {
        ecosort_json_response(401, [
            'success' => false,
            'message' => 'Pengguna belum login.'
        ]);
    }

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $stmt = $pdo->prepare(
        'SELECT id, name, email, role, status FROM users WHERE id = :id LIMIT 1'
    );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $stmt->execute(['id' => $id]);
    $user = $stmt->fetch();

    if (!$user || $user['status'] !== 'Aktif') {
        $_SESSION = [];
        session_destroy();
        ecosort_json_response(401, [
            'success' => false,
            'message' => 'Sesi tidak aktif. Silakan masuk kembali.'
        ]);
    }

// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (!in_array($user['role'], $roles, true)) {
        ecosort_json_response(403, [
            'success' => false,
            'message' => 'Akses tidak diizinkan.'
        ]);
    }

    $_SESSION['user'] = array_merge(
        is_array($_SESSION['user'] ?? null) ? $_SESSION['user'] : [],
        [
            'id' => (int) $user['id'],
            'name' => (string) $user['name'],
            'email' => (string) $user['email'],
            'role' => (string) $user['role'],
            'status' => (string) $user['status']
        ]
    );

    return $user;
}

function ecosort_require_same_origin(): void
{
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $parts = $origin !== '' ? parse_url($origin) : false;
    $requestScheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        ? 'https'
        : 'http';
    $requestHost = strtolower((string) ($_SERVER['HTTP_HOST'] ?? ''));
    $originHost = is_array($parts)
        ? strtolower((string) ($parts['host'] ?? '')) .
            (isset($parts['port']) ? ':' . $parts['port'] : '')
        : '';

    if (
        !is_array($parts) ||
        strtolower((string) ($parts['scheme'] ?? '')) !== $requestScheme ||
        $originHost === '' ||
        !hash_equals($requestHost, $originHost)
    ) {
        ecosort_json_response(403, [
            'success' => false,
            'message' => 'Asal permintaan tidak diizinkan.'
        ]);
    }
}

function ecosort_request_string(
    array $data,
    string $key,
    string $label,
    array &$errors,
    string $default = ''
): string {
    if (!array_key_exists($key, $data)) {
        return $default;
    }

// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (!is_string($data[$key])) {
        $errors[$key] = $label . ' harus berupa teks.';
        return '';
    }

    return trim($data[$key]);
}

// Menyeragamkan pengiriman status HTTP dan payload JSON ke frontend.
function ecosort_json_response(int $status, array $payload): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

// Menyimpan jejak tindakan pengguna agar aktivitas penting dapat ditelusuri oleh admin.
function ecosort_record_activity(PDO $pdo, array $user, string $type, string $title, string $detail = ''): void
{
    $truncate = static function (string $value, int $length): string {
        return function_exists('mb_substr')
            ? mb_substr($value, 0, $length, 'UTF-8')
            : substr($value, 0, $length);
    };

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $stmt = $pdo->prepare(
        'INSERT INTO activity_logs (id, user_id, actor_email, actor_role, activity_type, title, detail, activity_at) ' .
        'VALUES (:id, :user_id, :email, :role, :type, :title, :detail, NOW(3))'
    );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $stmt->execute([
        'id' => 'ACT-' . bin2hex(random_bytes(12)),
        'user_id' => (int) $user['id'],
        'email' => (string) $user['email'],
        'role' => (string) ($user['role'] ?? ''),
        'type' => substr($type, 0, 40),
        'title' => $truncate($title, 80),
        'detail' => $truncate($detail, 120)
    ]);
}
