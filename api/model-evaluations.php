<?php
/**
 * ECOSORT - DOKUMENTASI FILE
 * Peran folder: Folder endpoint backend. File PHP di sini menerima request dari frontend, memvalidasi sesi/role dan data, berinteraksi dengan database, lalu mengirim respons.
 * Peran file: Endpoint riwayat evaluasi model. Menyimpan dan menampilkan metrik evaluasi, kelas, confusion matrix, serta informasi kesalahan model.
 * Penjelasan alur kode:
 * - Memuat dependensi/config yang dibutuhkan oleh endpoint (jika ada).
 * - Membaca metode HTTP dan/atau payload request sesuai kebutuhan file.
 * - Memvalidasi identitas, hak akses, parameter, dan data sebelum query dijalankan.
 * - Menjalankan query database dengan PDO/prepared statement bila file mengakses database.
 * - Mengirim hasil atau pesan kegagalan dalam format respons yang ditentukan file.
 * PETA RUBRIK PENILAIAN TAHAP 5:
 * - Backend/request: CRUD/READ model_evaluations; jelaskan penyimpanan metrik/JSON evaluasi dan validasi payload.
 * - Database: telusuri getDatabaseConnection(), nama tabel, dan query SQL di bawah.
 * - CRUD: cocokkan SELECT=Read, INSERT=Create, UPDATE=Update, DELETE/soft-delete=Delete sesuai operasi yang benar-benar tersedia.
 * - Keamanan: periksa helper autentikasi/role, validasi server-side, prepared statement, session, dan hashing password bila relevan.
 * Catatan: rincian fungsi dan blok kode dijelaskan pada PDF panduan terpisah.
 */
/**
 * RIWAYAT EVALUASI MODEL
 * Tujuan: menyimpan dan menampilkan hasil evaluasi model klasifikasi.
 * Akses: Super Admin.
 * Tabel: model_evaluations; kode memeriksa keberadaan kolom tertentu (evaluated_by) agar kompatibel dengan variasi skema.
 * Operasi: GET membaca evaluasi; operasi tulis menyimpan hasil evaluasi sesuai cabang di file.
 * Keamanan: pemeriksaan role Super Admin, prepared statements, validasi payload evaluasi, JSON untuk metrik/matriks, dan penanganan error.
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

// SQLI-PREVENTION: pemeriksaan skema memakai nama tabel/kolom tetap, bukan input request.
$hasEvaluatedByColumn = (bool) $pdo->query(
    "SHOW COLUMNS FROM model_evaluations LIKE 'evaluated_by'"
)->fetch();

if ($method === 'GET') {
    try {
        // SQLI-PREVENTION: pilihan SELECT di bawah adalah dua query tetap, dipilih dari hasil pemeriksaan skema.
        $selectSql = 'SELECT id, created_at, model_name, classifier_version, version_label, ' .
            'model_signature, dataset_signature, skipped, classes, confusion_matrix, ' .
            'metrics, error_count, errors FROM model_evaluations ' .
            'ORDER BY created_at DESC, id DESC LIMIT 20';
        if ($hasEvaluatedByColumn) {
            $selectSql = 'SELECT id, created_at, evaluated_by, model_name, classifier_version, version_label, ' .
                'model_signature, dataset_signature, skipped, classes, confusion_matrix, ' .
                'metrics, error_count, errors FROM model_evaluations ' .
                'ORDER BY created_at DESC, id DESC LIMIT 20';
        }
// RUBRIK DATABASE/SQL: query SELECT langsung dipakai untuk membaca data tetap; jangan masukkan input pengguna ke query langsung.
        $rows = $pdo->query($selectSql)->fetchAll();
        $records = array_map(static function (array $row) use ($hasEvaluatedByColumn): array {
            $decode = static function (string $value, string $field): array {
                $decoded = json_decode($value, true);
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
                if (!is_array($decoded) || json_last_error() !== JSON_ERROR_NONE) {
                    throw new UnexpectedValueException(
                        'Data evaluasi tersimpan tidak valid pada kolom ' . $field . '.'
                    );
                }
                return $decoded;
            };

            return [
                'id' => (string) $row['id'],
                'createdAt' => (string) $row['created_at'],
                'evaluatedBy' => $hasEvaluatedByColumn
                    ? ($row['evaluated_by'] === null ? null : (int) $row['evaluated_by'])
                    : null,
                'modelName' => (string) $row['model_name'],
                'classifierVersion' => (string) $row['classifier_version'],
                'versionLabel' => (string) $row['version_label'],
                'modelSignature' => (string) $row['model_signature'],
                'datasetSignature' => (string) $row['dataset_signature'],
                'skipped' => $decode((string) $row['skipped'], 'skipped'),
                'classes' => $decode((string) $row['classes'], 'classes'),
                'matrix' => $decode((string) $row['confusion_matrix'], 'confusion_matrix'),
                'metrics' => $decode((string) $row['metrics'], 'metrics'),
                'errorCount' => (int) $row['error_count'],
                'errors' => $decode((string) $row['errors'], 'errors')
            ];
        }, $rows);

        ecosort_json_response(200, [
            'success' => true,
            'records' => $records
        ]);
    } catch (Throwable $error) {
        error_log('ECOSORT model evaluation read error: ' . $error->getMessage());
        ecosort_json_response(500, [
            'success' => false,
            'message' => 'Riwayat evaluasi model gagal dimuat.'
        ]);
    }
}

// Validasi metode HTTP: hanya metode yang tercantum yang boleh melanjutkan proses.
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!in_array($method, ['POST', 'DELETE'], true)) {
    header('Allow: GET, POST, DELETE');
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

if ($method === 'DELETE') {
    if (($data['clear'] ?? null) !== true) {
        ecosort_json_response(422, [
            'success' => false,
            'message' => 'Konfirmasi penghapusan riwayat evaluasi tidak valid.'
        ]);
    }
    try {
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
        $pdo->beginTransaction();
        $count = (int) $pdo->query('SELECT COUNT(*) FROM model_evaluations')->fetchColumn();
        $pdo->exec('DELETE FROM model_evaluations');
        if ($count > 0) {
            ecosort_record_activity(
                $pdo,
                $admin,
                'evaluation',
                'Riwayat evaluasi model dihapus',
                $count . ' hasil evaluasi'
            );
        }
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
        $pdo->commit();
        ecosort_json_response(200, [
            'success' => true,
            'message' => 'Riwayat evaluasi model berhasil dihapus.'
        ]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
            $pdo->rollBack();
        }
        error_log('ECOSORT model evaluation clear error: ' . $error->getMessage());
        ecosort_json_response(500, [
            'success' => false,
            'message' => 'Riwayat evaluasi model gagal dihapus.'
        ]);
    }
}

$errors = [];
$id = $data['id'] ?? null;
$modelName = $data['modelName'] ?? null;
$classifierVersion = $data['classifierVersion'] ?? null;
$versionLabel = $data['versionLabel'] ?? null;
$modelSignature = $data['modelSignature'] ?? null;
$datasetSignature = $data['datasetSignature'] ?? null;
$skipped = $data['skipped'] ?? null;
$classes = $data['classes'] ?? null;
$matrix = $data['matrix'] ?? null;
$metrics = $data['metrics'] ?? null;
$errorCount = $data['errorCount'] ?? null;
$evaluationErrors = $data['errors'] ?? null;

// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
if (!is_string($id) || !preg_match('/^EVAL-[A-Za-z0-9-]{1,60}$/D', $id)) {
    $errors['id'] = 'ID evaluasi tidak valid.';
}
foreach ([
    'modelName' => [$modelName, 150],
    'classifierVersion' => [$classifierVersion, 50],
    'versionLabel' => [$versionLabel, 100]
] as $field => [$value, $maxLength]) {
// RUBRIK VALIDASI SERVER: kondisi berikut memeriksa format/tipe/rentang input dari request sebelum data diproses atau disimpan.
    if (!is_string($value) || trim($value) === '' || strlen($value) > $maxLength) {
        $errors[$field] = 'Informasi model tidak valid.';
    }
}
if (
    !is_string($modelSignature) ||
    !preg_match('/^[a-f0-9]{8}$/iD', $modelSignature)
) {
    $errors['modelSignature'] = 'Signature model tidak valid.';
}
if (
    !is_string($datasetSignature) ||
    !preg_match('/^[a-f0-9]{8}$/iD', $datasetSignature)
) {
    $errors['datasetSignature'] = 'Signature dataset tidak valid.';
}
$expectedClasses = ['Organik', 'Anorganik', 'B3', 'Residu'];
if ($classes !== $expectedClasses) {
    $errors['classes'] = 'Daftar kategori evaluasi tidak valid.';
}
$validSkipped = is_array($skipped)
    && isset($skipped['notActive'], $skipped['invalidLabel'])
    && is_int($skipped['notActive'])
    && $skipped['notActive'] >= 0
    && is_int($skipped['invalidLabel'])
    && $skipped['invalidLabel'] >= 0;
if (!$validSkipped) {
    $errors['skipped'] = 'Ringkasan data yang dilewati tidak valid.';
}
$validMatrix = is_array($matrix)
    && count($matrix) === 4;
if ($validMatrix) {
    foreach ($matrix as $row) {
        if (!is_array($row) || count($row) !== 5) {
            $validMatrix = false;
            break;
        }
        foreach ($row as $cell) {
            if (!is_int($cell) || $cell < 0) {
                $validMatrix = false;
                break 2;
            }
        }
    }
}
if (!$validMatrix) {
    $errors['matrix'] = 'Matriks klasifikasi tidak valid.';
}
if (
    !is_array($metrics) ||
    !isset($metrics['total'], $metrics['correct'], $metrics['accuracy'], $metrics['perClass']) ||
    !is_int($metrics['total']) ||
    $metrics['total'] < 0 ||
    !is_int($metrics['correct']) ||
    $metrics['correct'] < 0 ||
    $metrics['correct'] > $metrics['total'] ||
    !is_numeric($metrics['accuracy']) ||
    (float) $metrics['accuracy'] < 0 ||
    (float) $metrics['accuracy'] > 1 ||
    !is_array($metrics['perClass'])
) {
    $errors['metrics'] = 'Metrik evaluasi tidak valid.';
}
if (
    !is_int($errorCount) ||
    $errorCount < 0 ||
    !is_array($evaluationErrors) ||
    count($evaluationErrors) > 100
) {
    $errors['errors'] = 'Rincian kesalahan evaluasi tidak valid.';
}
if ($errors) {
    ecosort_json_response(422, [
        'success' => false,
        'message' => 'Hasil evaluasi tidak valid.',
        'errors' => $errors
    ]);
}

$jsonFlags = JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR;
try {
// RUBRIK DATABASE: mulai transaksi agar beberapa perubahan terkait berhasil seluruhnya atau dibatalkan bersama.
    $pdo->beginTransaction();

    $insertColumns = [
        'id',
        'model_name',
        'classifier_version',
        'version_label',
        'model_signature',
        'dataset_signature',
        'skipped',
        'classes',
        'confusion_matrix',
        'metrics',
        'error_count',
        'errors'
    ];
    $insertPlaceholders = [
        ':id',
        ':model_name',
        ':classifier_version',
        ':version_label',
        ':model_signature',
        ':dataset_signature',
        ':skipped',
        ':classes',
        ':confusion_matrix',
        ':metrics',
        ':error_count',
        ':errors'
    ];
    $insertParams = [
        'id' => $id,
        'model_name' => trim($modelName),
        'classifier_version' => trim($classifierVersion),
        'version_label' => trim($versionLabel),
        'model_signature' => strtolower($modelSignature),
        'dataset_signature' => strtolower($datasetSignature),
        'skipped' => json_encode($skipped, $jsonFlags),
        'classes' => json_encode($classes, $jsonFlags),
        'confusion_matrix' => json_encode($matrix, $jsonFlags),
        'metrics' => json_encode($metrics, $jsonFlags),
        'error_count' => $errorCount,
        'errors' => json_encode($evaluationErrors, $jsonFlags)
    ];

    if ($hasEvaluatedByColumn) {
        // SQLI-PREVENTION: nama kolom/placeholder berasal dari daftar tetap; nilai data tetap di-bind saat execute.
        $insertColumns[] = 'evaluated_by';
        $insertPlaceholders[] = ':evaluated_by';
        $insertParams['evaluated_by'] = (int) $admin['id'];
    }

// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $insert = $pdo->prepare(
        'INSERT INTO model_evaluations (' . implode(', ', $insertColumns) . ') ' .
        'VALUES (' . implode(', ', $insertPlaceholders) . ')'
    );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $insert->execute($insertParams);
    ecosort_record_activity(
        $pdo,
        $admin,
        'evaluation',
        'Evaluasi model dijalankan',
        'Accuracy ' . number_format((float) $metrics['accuracy'] * 100, 1) .
            '% · ' . $metrics['total'] . ' data uji'
    );
// RUBRIK DATABASE/SQL: query disiapkan sebagai prepared statement; nilai request dimasukkan melalui bind/execute, bukan digabung mentah ke SQL.
    $select = $pdo->prepare(
        'SELECT created_at FROM model_evaluations WHERE id = :id LIMIT 1'
    );
// RUBRIK SQL: execute menjalankan query dengan parameter yang sudah disiapkan; parameter menghindari injeksi SQL.
    $select->execute(['id' => $id]);
    $createdAt = $select->fetchColumn();
// RUBRIK DATABASE: commit mengesahkan seluruh perubahan dalam transaksi setelah proses berhasil.
    $pdo->commit();

    ecosort_json_response(201, [
        'success' => true,
        'message' => 'Hasil evaluasi berhasil disimpan.',
        'createdAt' => (string) $createdAt
    ]);
} catch (PDOException $error) {
    if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
        $pdo->rollBack();
    }
    if ($error->getCode() === '23000') {
        ecosort_json_response(409, [
            'success' => false,
            'message' => 'ID evaluasi sudah digunakan.'
        ]);
    }
    error_log('ECOSORT model evaluation save error: ' . $error->getMessage());
    ecosort_json_response(500, [
        'success' => false,
        'message' => 'Hasil evaluasi gagal disimpan.'
    ]);
} catch (Throwable $error) {
    if ($pdo->inTransaction()) {
// RUBRIK DATABASE: rollback membatalkan perubahan yang belum di-commit ketika proses gagal.
        $pdo->rollBack();
    }
    error_log('ECOSORT model evaluation save error: ' . $error->getMessage());
    ecosort_json_response(500, [
        'success' => false,
        'message' => 'Hasil evaluasi gagal disimpan.'
    ]);
}
