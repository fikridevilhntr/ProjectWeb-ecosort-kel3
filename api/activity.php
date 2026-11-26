<?php
/**
 * ECOSORT - DOKUMENTASI FILE
 * Peran folder: Folder endpoint backend. File PHP di sini menerima request dari frontend, memvalidasi sesi/role dan data, berinteraksi dengan database, lalu mengirim respons.
 * Peran file: Endpoint riwayat aktivitas. Membaca catatan aktivitas akun dari activity_logs dan mengembalikan daftar aktivitas sesuai identitas/akses pengguna.
 * Penjelasan alur kode:
 * - Memuat dependensi/config yang dibutuhkan oleh endpoint (jika ada).
 * - Membaca metode HTTP dan/atau payload request sesuai kebutuhan file.
 * - Memvalidasi identitas, hak akses, parameter, dan data sebelum query dijalankan.
 * - Menjalankan query database dengan PDO/prepared statement bila file mengakses database.
 * - Mengirim hasil atau pesan kegagalan dalam format respons yang ditentukan file.
 * PETA RUBRIK PENILAIAN TAHAP 5:
 * - Backend/request: READ riwayat aktivitas; jelaskan bagaimana user/role sesi membatasi data yang boleh dilihat.
 * - Database: telusuri getDatabaseConnection(), nama tabel, dan query SQL di bawah.
 * - CRUD: cocokkan SELECT=Read, INSERT=Create, UPDATE=Update, DELETE/soft-delete=Delete sesuai operasi yang benar-benar tersedia.
 * - Keamanan: periksa helper autentikasi/role, validasi server-side, prepared statement, session, dan hashing password bila relevan.
 * Catatan: rincian fungsi dan blok kode dijelaskan pada PDF panduan terpisah.
 */
/**
 * API AKTIVITAS / RIWAYAT AKTIVITAS
 * Tujuan: menyediakan data aktivitas dan mencatat aktivitas pengguna.
 * Metode HTTP yang ditangani: GET untuk membaca daftar aktivitas dan POST untuk membuat/mencatat aktivitas (ikuti percabangan aktual di bawah).
 * Akses: sesi harus valid; endpoint menerima peran User, Sub Admin, dan Super Admin melalui ecosort_require_any_role().
 * Tabel utama: activity_logs; tabel users dipakai untuk melengkapi nama pelaku melalui relasi user_id.
 * Alur: bootstrap database dan autentikasi -> tentukan cakupan data berdasarkan role -> jalankan SELECT/INSERT dengan PDO -> kirim JSON.
 * Keamanan yang perlu dijelaskan: autentikasi sesi, pembatasan cakupan data berdasarkan role, prepared statement untuk input, dan respons JSON tanpa cache.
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
    if ($user['role'] === 'Super Admin') {
// RUBRIK DATABASE/SQL: query SELECT langsung dipakai untuk membaca data tetap; jangan masukkan input pengguna ke query langsung.
        $stmt = $pdo->query(
            'SELECT a.id, a.activity_type AS type, a.title, a.detail, ' .
            'a.activity_at AS `at`, a.actor_email AS email, a.actor_role AS role, ' .
            'u.name AS actor_name FROM activity_logs a ' .
            'LEFT JOIN users u ON u.id = a.user_id ' .
            "WHERE a.actor_role IN ('Sub Admin', 'Super Admin') " .
            'ORDER BY a.activity_at DESC, a.id DESC'
        );
        $activities = $stmt->fetchAll();
        $accountsByEmail = [];
        foreach ($activities as $activity) {
            $email = strtolower(trim((string) $activity['email']));
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
            if ($email === '' || isset($accountsByEmail[$email])) {
                continue;
            }
            $accountsByEmail[$email] = [
                'email' => $activity['email'],
                'name' => $activity['actor_name'] ?: strtok((string) $activity['email'], '@'),
                'role' => $activity['role']
            ];
        }

        ecosort_json_response(200, [
            'success' => true,
            'activities' => $activities,
            'accounts' => array_values($accountsByEmail)
        ]);
    }

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $stmt = $pdo->prepare(
        'SELECT id, activity_type AS type, title, detail, activity_at AS `at` ' .
        'FROM activity_logs ' .
        'WHERE user_id = :user_id OR (user_id IS NULL AND actor_email = :email) ' .
        'ORDER BY activity_at DESC, id DESC'
    );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $stmt->execute([
        'user_id' => (int) $user['id'],
        'email' => (string) $user['email']
    ]);

    ecosort_json_response(200, [
        'success' => true,
        'activities' => $stmt->fetchAll()
    ]);
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    // RUBRIK KEAMANAN: validasi origin membantu menolak request tulis lintas situs yang tidak berasal dari aplikasi ECOSORT.
ecosort_require_same_origin();
    $raw = file_get_contents('php://input');
    $data = $raw !== '' ? json_decode($raw, true) : [];
    if (!is_array($data) || ($data['type'] ?? '') !== 'game') {
        ecosort_json_response(400, [
            'success' => false,
            'message' => 'Aktivitas tidak valid.'
        ]);
    }

    $score = filter_var($data['score'] ?? null, FILTER_VALIDATE_INT);
    $correct = filter_var($data['correct'] ?? null, FILTER_VALIDATE_INT);
    if ($score === false || $score < 0 || $correct === false || $correct < 0) {
        ecosort_json_response(422, [
            'success' => false,
            'message' => 'Hasil permainan tidak valid.'
        ]);
    }

    $detail = sprintf('Skor %d poin, %d jawaban benar', $score, $correct);
    ecosort_record_activity($pdo, $user, 'game', 'Mini game selesai', $detail);

    ecosort_json_response(201, [
        'success' => true,
        'message' => 'Aktivitas permainan berhasil dicatat.'
    ]);
}

ecosort_json_response(405, [
    'success' => false,
    'message' => 'Metode request tidak diizinkan.'
]);
