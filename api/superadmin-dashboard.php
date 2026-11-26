<?php
/**
 * ECOSORT - DOKUMENTASI FILE
 * Peran folder: Folder endpoint backend. File PHP di sini menerima request dari frontend, memvalidasi sesi/role dan data, berinteraksi dengan database, lalu mengirim respons.
 * Peran file: Endpoint data dashboard Super Admin. Menghasilkan statistik administrasi seperti akun, dataset, klasifikasi, dan aktivitas.
 * Penjelasan alur kode:
 * - Memuat dependensi/config yang dibutuhkan oleh endpoint (jika ada).
 * - Membaca metode HTTP dan/atau payload request sesuai kebutuhan file.
 * - Memvalidasi identitas, hak akses, parameter, dan data sebelum query dijalankan.
 * - Menjalankan query database dengan PDO/prepared statement bila file mengakses database.
 * - Mengirim hasil atau pesan kegagalan dalam format respons yang ditentukan file.
 * PETA RUBRIK PENILAIAN TAHAP 5:
 * - Backend/request: READ agregasi dashboard Super Admin; jelaskan query statistik dan role gate.
 * - Database: telusuri getDatabaseConnection(), nama tabel, dan query SQL di bawah.
 * - CRUD: cocokkan SELECT=Read, INSERT=Create, UPDATE=Update, DELETE/soft-delete=Delete sesuai operasi yang benar-benar tersedia.
 * - Keamanan: periksa helper autentikasi/role, validasi server-side, prepared statement, session, dan hashing password bila relevan.
 * Catatan: rincian fungsi dan blok kode dijelaskan pada PDF panduan terpisah.
 */
/**
 * DATA DASHBOARD SUPER ADMIN
 * Tujuan: memasok ringkasan administrasi dan statistik untuk Super Admin.
 * Akses: hanya Super Admin.
 * Tabel yang dibaca: users, dataset_items, waste_types, classification_history, activity_logs (sesuai query).
 * Metode: GET saja.
 * Alur: cek method -> koneksi -> role gate -> query agregasi/daftar ringkasan -> JSON.
 * Keamanan: pembatasan role dilakukan di backend; query agregasi dan data yang ditampilkan berasal dari database.
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/config/database.php';
require_once __DIR__ . '/require-auth.php';

// Endpoint ini hanya menerima GET; metode lain dihentikan dengan status HTTP 405.
if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET');
    ecosort_json_response(405, [
        'success' => false,
        'message' => 'Metode request tidak diizinkan.'
    ]);
}

// Membuka koneksi database melalui konfigurasi pusat.
$pdo = getDatabaseConnection();
ecosort_require_role($pdo, 'Super Admin');
$period = $_GET['period'] ?? '30';
$includeRecords = $_GET['includeRecords'] ?? '0';

// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!is_string($period) || !in_array($period, ['7', '30', 'all'], true)) {
    ecosort_json_response(422, [
        'success' => false,
        'message' => 'Periode laporan tidak valid.'
    ]);
}
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!is_string($includeRecords) || !in_array($includeRecords, ['0', '1'], true)) {
    ecosort_json_response(422, [
        'success' => false,
        'message' => 'Opsi data laporan tidak valid.'
    ]);
}

try {
    $today = (string) $pdo->query('SELECT CURDATE()')->fetchColumn();
    $todayDate = new DateTimeImmutable($today);

    $periodCondition = '';
    // SQLI-PREVENTION: filter tanggal hanya dipilih dari fragmen SQL tetap berdasarkan pilihan periode yang divalidasi.
    if ($period === '7') {
        $periodCondition = ' AND h.created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)';
    } elseif ($period === '30') {
        $periodCondition = ' AND h.created_at >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)';
    }
    $periodCondition .= ' AND h.created_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)';

    $categories = [
        'Organik' => 0,
        'Anorganik' => 0,
        'B3' => 0,
        'Residu' => 0
    ];
// RUBRIK DATABASE/SQL: query SELECT langsung dipakai untuk membaca data tetap; jangan masukkan input pengguna ke query langsung.
    $categoryQuery = $pdo->query(
        'SELECT h.category, COUNT(*) AS total FROM classification_history h ' .
        'WHERE 1 = 1' . $periodCondition . ' GROUP BY h.category'
    );
    foreach ($categoryQuery->fetchAll() as $row) {
        if (array_key_exists($row['category'], $categories)) {
            $categories[$row['category']] = (int) $row['total'];
        }
    }

// RUBRIK DATABASE/SQL: query SELECT langsung dipakai untuk membaca data tetap; jangan masukkan input pengguna ke query langsung.
    $dailyQuery = $pdo->query(
        'SELECT DATE(h.created_at) AS classification_date, COUNT(*) AS total ' .
        'FROM classification_history h WHERE 1 = 1' . $periodCondition .
        ' GROUP BY DATE(h.created_at) ORDER BY DATE(h.created_at) ASC'
    );
    $dailyCounts = [];
    foreach ($dailyQuery->fetchAll() as $row) {
        $dailyCounts[(string) $row['classification_date']] = (int) $row['total'];
    }

    if ($period === '7') {
        $reportStart = $todayDate->modify('-6 days');
    } elseif ($period === '30') {
        $reportStart = $todayDate->modify('-29 days');
    } elseif ($dailyCounts) {
        $reportStart = new DateTimeImmutable((string) array_key_first($dailyCounts));
    } else {
        $reportStart = $todayDate;
    }

    $reportActivity = [];
    if ($period === 'all') {
        foreach ($dailyCounts as $dateValue => $count) {
            $date = new DateTimeImmutable($dateValue);
            $reportActivity[] = [
                'date' => $dateValue,
                'label' => $date->format('d/m'),
                'count' => $count
            ];
        }
        if (!$reportActivity) {
            $reportActivity[] = [
                'date' => $todayDate->format('Y-m-d'),
                'label' => $todayDate->format('d/m'),
                'count' => 0
            ];
        }
    } else {
        for ($date = $reportStart; $date <= $todayDate; $date = $date->modify('+1 day')) {
            $dateValue = $date->format('Y-m-d');
            $reportActivity[] = [
                'date' => $dateValue,
                'label' => $date->format('d/m'),
                'count' => $dailyCounts[$dateValue] ?? 0
            ];
        }
    }

    $reportTotal = array_sum($categories);
    if (array_sum(array_column($reportActivity, 'count')) !== $reportTotal) {
        throw new UnexpectedValueException(
            'Total klasifikasi harian dan distribusi kategori tidak sama.'
        );
    }

    $allTimeCategories = array_fill_keys(
        ['Organik', 'Anorganik', 'B3', 'Residu'],
        0
    );
// RUBRIK DATABASE/SQL: query SELECT langsung dipakai untuk membaca data tetap; jangan masukkan input pengguna ke query langsung.
    $allTimeQuery = $pdo->query(
        'SELECT category, COUNT(*) AS total FROM classification_history GROUP BY category'
    );
    foreach ($allTimeQuery->fetchAll() as $row) {
        if (array_key_exists($row['category'], $allTimeCategories)) {
            $allTimeCategories[$row['category']] = (int) $row['total'];
        }
    }

    $userCount = (int) $pdo->query(
        'SELECT COUNT(*) FROM users'
    )->fetchColumn();
    $wasteTypeCount = (int) $pdo->query(
        'SELECT COUNT(*) FROM waste_types'
    )->fetchColumn();
    $classificationTotal = array_sum($allTimeCategories);
    $datasetCount = (int) $pdo->query(
        'SELECT COUNT(*) FROM dataset_items'
    )->fetchColumn();
// RUBRIK DATABASE/SQL: query SELECT langsung dipakai untuk membaca data tetap; jangan masukkan input pengguna ke query langsung.
    $recentActivities = $pdo->query(
        "SELECT title, detail, activity_type, activity_at, actor_email, actor_role " .
        "FROM activity_logs WHERE actor_role IN ('Sub Admin', 'Super Admin') " .
        'ORDER BY activity_at DESC, id DESC LIMIT 5'
    )->fetchAll();
// RUBRIK DATABASE/SQL: query SELECT langsung dipakai untuk membaca data tetap; jangan masukkan input pengguna ke query langsung.
    $recentClassifications = $pdo->query(
        'SELECT h.id, h.user_id, u.name AS user_name, h.name, h.category, h.created_at ' .
        'FROM classification_history h INNER JOIN users u ON u.id = h.user_id ' .
        'ORDER BY h.created_at DESC, h.id DESC LIMIT 5'
    )->fetchAll();

    $response = [
        'success' => true,
        'stats' => [
            'userCount' => $userCount,
            'wasteTypeCount' => $wasteTypeCount,
            'classificationTotal' => $classificationTotal,
            'datasetCount' => $datasetCount
        ],
        'activityByDay' => $reportActivity,
        'classifications' => [
            'total' => $classificationTotal,
            'categories' => $allTimeCategories
        ],
        'recentActivities' => $recentActivities,
        'recentClassifications' => $recentClassifications,
        'report' => [
            'period' => $period,
            'total' => $reportTotal,
            'categories' => $categories,
            'activity' => $reportActivity
        ]
    ];

    if ($includeRecords === '1') {
// RUBRIK DATABASE/SQL: query SELECT langsung dipakai untuk membaca data tetap; jangan masukkan input pengguna ke query langsung.
        $records = $pdo->query(
            'SELECT h.id, h.user_id, u.name AS user_name, u.email AS user_email, ' .
            'h.name, h.category, h.recommendation, h.created_at ' .
            'FROM classification_history h INNER JOIN users u ON u.id = h.user_id ' .
            'WHERE 1 = 1' . $periodCondition .
            ' ORDER BY h.created_at DESC, h.id DESC'
        )->fetchAll();
        $response['classificationRecords'] = $records;
    }

// RUBRIK BACKEND: hasil proses dikirim kembali sebagai JSON beserta status HTTP agar frontend mengetahui sukses/gagal.
    ecosort_json_response(200, $response);
} catch (Throwable $error) {
    error_log('ECOSORT Super Admin dashboard query error: ' . $error->getMessage());
    ecosort_json_response(500, [
        'success' => false,
        'message' => 'Ringkasan Super Admin gagal dimuat.'
    ]);
}
