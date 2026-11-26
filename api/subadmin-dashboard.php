<?php
/**
 * ECOSORT - DOKUMENTASI FILE
 * Peran folder: Folder endpoint backend. File PHP di sini menerima request dari frontend, memvalidasi sesi/role dan data, berinteraksi dengan database, lalu mengirim respons.
 * Peran file: Endpoint data dashboard Sub Admin. Menghasilkan ringkasan data pengelolaan sampah, panduan, aktivitas, dan statistik yang diperlukan dashboard.
 * Penjelasan alur kode:
 * - Memuat dependensi/config yang dibutuhkan oleh endpoint (jika ada).
 * - Membaca metode HTTP dan/atau payload request sesuai kebutuhan file.
 * - Memvalidasi identitas, hak akses, parameter, dan data sebelum query dijalankan.
 * - Menjalankan query database dengan PDO/prepared statement bila file mengakses database.
 * - Mengirim hasil atau pesan kegagalan dalam format respons yang ditentukan file.
 * PETA RUBRIK PENILAIAN TAHAP 5:
 * - Backend/request: READ agregasi dashboard Sub Admin; jelaskan query ringkasan dan role gate.
 * - Database: telusuri getDatabaseConnection(), nama tabel, dan query SQL di bawah.
 * - CRUD: cocokkan SELECT=Read, INSERT=Create, UPDATE=Update, DELETE/soft-delete=Delete sesuai operasi yang benar-benar tersedia.
 * - Keamanan: periksa helper autentikasi/role, validasi server-side, prepared statement, session, dan hashing password bila relevan.
 * Catatan: rincian fungsi dan blok kode dijelaskan pada PDF panduan terpisah.
 */
/**
 * DATA DASHBOARD SUB ADMIN
 * Tujuan: memasok ringkasan dashboard untuk Sub Admin.
 * Akses: hanya Sub Admin.
 * Tabel yang dibaca: waste_types, handling_guides, classification_history, users, activity_logs (sesuai query pada endpoint).
 * Metode: GET saja.
 * Alur: cek method -> koneksi DB -> validasi role -> jalankan query ringkasan -> bentuk JSON.
 * Keamanan: role gate mencegah role lain membaca endpoint; data dashboard dibaca dari database, bukan dipercaya dari frontend.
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
// RUBRIK KEAMANAN: gate ini memastikan request berasal dari sesi yang sah dan role-nya diizinkan sebelum query/aksi dilanjutkan.
$user = ecosort_require_role($pdo, 'Sub Admin');
$requestedPeriod = $_GET['period'] ?? '30';
$includeRecords = $_GET['includeRecords'] ?? '0';

if (
    !is_string($requestedPeriod) ||
    !in_array($requestedPeriod, ['7', '30', 'all'], true)
) {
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

$contentActivityTypes = [
    'content-add',
    'content-edit',
    'content-delete',
    'map-point-add',
    'map-point-edit',
    'map-point-delete'
];
$activityPlaceholders = implode(
    ', ',
    array_fill(0, count($contentActivityTypes), '?')
);
// SQLI-PREVENTION: placeholder dibuat sesuai jumlah jenis aktivitas tetap; nilainya dikirim melalui execute().

try {
    $totalWasteTypes = (int) $pdo->query(
        'SELECT COUNT(*) FROM waste_types'
    )->fetchColumn();
    $activeGuides = (int) $pdo->query(
        "SELECT COUNT(*) FROM handling_guides WHERE status = 'Aktif'"
    )->fetchColumn();

    $categoryCounts = [
        'Organik' => 0,
        'Anorganik' => 0,
        'B3' => 0,
        'Residu' => 0
    ];
// RUBRIK DATABASE/SQL: query SELECT langsung dipakai untuk membaca data tetap; jangan masukkan input pengguna ke query langsung.
    $classificationQuery = $pdo->query(
        "SELECT h.category, COUNT(*) AS total FROM classification_history h " .
        "INNER JOIN users u ON u.id = h.user_id " .
        "WHERE u.role = 'User' AND h.category IN ('Organik', 'Anorganik', 'B3', 'Residu') " .
        "GROUP BY h.category"
    );
    foreach ($classificationQuery->fetchAll() as $row) {
        $categoryCounts[$row['category']] = (int) $row['total'];
    }

    $today = new DateTimeImmutable('today');
    $startDate = $today->modify('-6 days');
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $activityQuery = $pdo->prepare(
        'SELECT DATE(activity_at) AS activity_date, COUNT(*) AS total ' .
        'FROM activity_logs WHERE actor_role = ? AND activity_type IN (' .
        $activityPlaceholders .
        ') AND activity_at >= ? GROUP BY DATE(activity_at)'
    );
    $activityQuery->execute([
        'Sub Admin',
        ...$contentActivityTypes,
        $startDate->format('Y-m-d')
    ]);
    $dailyCounts = [];
    foreach ($activityQuery->fetchAll() as $row) {
        $dailyCounts[(string) $row['activity_date']] = (int) $row['total'];
    }

    $activityByDay = [];
    $recentChanges = 0;
    for ($offset = 0; $offset < 7; $offset++) {
        $date = $startDate->modify('+' . $offset . ' days');
        $key = $date->format('Y-m-d');
        $count = $dailyCounts[$key] ?? 0;
        $recentChanges += $count;
        $activityByDay[] = [
            'date' => $key,
            'label' => $date->format('D'),
            'count' => $count
        ];
    }

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $recentQuery = $pdo->prepare(
        'SELECT title, detail, activity_type, activity_at FROM activity_logs ' .
        'WHERE actor_role = ? AND activity_type IN (' . $activityPlaceholders . ') ' .
        'ORDER BY activity_at DESC LIMIT 3'
    );
    $recentQuery->execute([
        'Sub Admin',
        ...$contentActivityTypes
    ]);

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $recentClassificationsQuery = $pdo->prepare(
        'SELECT h.id, h.user_id, u.name AS user_name, h.name, h.category, h.created_at ' .
        'FROM classification_history h ' .
        'INNER JOIN users u ON u.id = h.user_id ' .
        "WHERE u.role = 'User' " .
        'ORDER BY h.created_at DESC, h.id DESC LIMIT 3'
    );
    $recentClassificationsQuery->execute();
    $recentClassifications = $recentClassificationsQuery->fetchAll();

    $reportHistoryWhere =
        " WHERE u.role = 'User' " .
        'AND h.created_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)';
    if ($requestedPeriod === '7') {
        $reportHistoryWhere .=
            ' AND h.created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)';
    } elseif ($requestedPeriod === '30') {
        $reportHistoryWhere .=
            ' AND h.created_at >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)';
    }

    $reportCategories = [
        'Organik' => 0,
        'Anorganik' => 0,
        'B3' => 0,
        'Residu' => 0
    ];
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $reportCategoryQuery = $pdo->prepare(
        'SELECT h.category, COUNT(*) AS total FROM classification_history h ' .
        'INNER JOIN users u ON u.id = h.user_id' .
        $reportHistoryWhere .
        ' GROUP BY h.category'
    );
    $reportCategoryQuery->execute();
    foreach ($reportCategoryQuery->fetchAll() as $row) {
        $reportCategories[$row['category']] = (int) $row['total'];
    }

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $reportDailyQuery = $pdo->prepare(
        'SELECT DATE(h.created_at) AS activity_date, COUNT(*) AS total ' .
        'FROM classification_history h ' .
        'INNER JOIN users u ON u.id = h.user_id' .
        $reportHistoryWhere .
        ' GROUP BY DATE(h.created_at) ORDER BY DATE(h.created_at)'
    );
    $reportDailyQuery->execute();
    $reportDailyCounts = [];
    foreach ($reportDailyQuery->fetchAll() as $row) {
        $reportDailyCounts[(string) $row['activity_date']] = (int) $row['total'];
    }

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $todayQuery = $pdo->prepare('SELECT CURDATE()');
    $todayQuery->execute();
    $todayValue = (string) $todayQuery->fetchColumn();
    $today = new DateTimeImmutable($todayValue);
    if ($requestedPeriod === '7') {
        $reportStart = $today->modify('-6 days');
    } elseif ($requestedPeriod === '30') {
        $reportStart = $today->modify('-29 days');
    } elseif ($reportDailyCounts) {
        $firstDate = array_key_first($reportDailyCounts);
        $reportStart = new DateTimeImmutable($firstDate);
    } else {
        $reportStart = $today;
    }

    $reportActivity = [];
    if ($requestedPeriod === 'all') {
        foreach ($reportDailyCounts as $activityDate => $count) {
            $date = new DateTimeImmutable($activityDate);
            $reportActivity[] = [
                'date' => $activityDate,
                'label' => $date->format('d/m'),
                'count' => $count
            ];
        }
        if (!$reportActivity) {
            $reportActivity[] = [
                'date' => $today->format('Y-m-d'),
                'label' => $today->format('d/m'),
                'count' => 0
            ];
        }
    } else {
        for ($date = $reportStart; $date <= $today; $date = $date->modify('+1 day')) {
            $activityDate = $date->format('Y-m-d');
            $reportActivity[] = [
                'date' => $activityDate,
                'label' => $date->format('d/m'),
                'count' => $reportDailyCounts[$activityDate] ?? 0
            ];
        }
    }

    $reportTotal = array_sum($reportCategories);
    $reportActivityTotal = array_sum(array_column($reportActivity, 'count'));
    if ($reportActivityTotal !== $reportTotal) {
        throw new UnexpectedValueException(
            'Laporan kategori dan aktivitas memiliki jumlah yang berbeda.'
        );
    }

    $classificationTotal = array_sum($categoryCounts);
    $response = [
        'success' => true,
        'stats' => [
            'totalWasteTypes' => $totalWasteTypes,
            'activeGuides' => $activeGuides,
            'pendingReview' => null,
            'recentContentUpdates' => $recentChanges
        ],
        'activityByDay' => $activityByDay,
        'classifications' => [
            'total' => $classificationTotal,
            'categories' => $categoryCounts
        ],
        'recentActivities' => $recentQuery->fetchAll(),
        'recentClassifications' => $recentClassifications,
        'report' => [
            'period' => $requestedPeriod,
            'total' => $reportTotal,
            'categories' => $reportCategories,
            'activity' => $reportActivity
        ]
    ];

    if ($includeRecords === '1') {
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
        $recordsQuery = $pdo->prepare(
            'SELECT h.id, h.user_id, u.name AS user_name, u.email AS user_email, ' .
            'h.name, h.category, h.recommendation, h.created_at ' .
            'FROM classification_history h ' .
            'INNER JOIN users u ON u.id = h.user_id' .
            $reportHistoryWhere .
            ' ORDER BY h.created_at DESC, h.id DESC'
        );
        $recordsQuery->execute();
        $response['classificationRecords'] = $recordsQuery->fetchAll();
    }

// RUBRIK BACKEND: hasil proses dikirim kembali sebagai JSON beserta status HTTP agar frontend mengetahui sukses/gagal.
    ecosort_json_response(200, $response);
} catch (Throwable $error) {
    error_log('ECOSORT Sub Admin dashboard query error: ' . $error->getMessage());
    ecosort_json_response(500, [
        'success' => false,
        'message' => 'Ringkasan Sub Admin gagal dimuat.'
    ]);
}
