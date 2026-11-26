<?php
/**
 * ECOSORT - GOOGLE OAUTH CONFIG
 * Peran file: Memberikan Google Client ID ke frontend.
 * Metode HTTP: GET saja.
 * Keamanan: Hanya mengirim Client ID (publik), tidak pernah Client Secret.
 *           Client Secret dibaca dari environment server dan digunakan di backend (google-login.php) jika diperlukan.
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Metode request tidak diizinkan.']);
    exit;
}

$clientId = getenv('GOOGLE_CLIENT_ID');

// Coba baca dari file .env dengan beberapa path yang mungkin
if ($clientId === false || $clientId === '') {
    $possibleEnvPaths = [
        __DIR__ . '/../../.env',           // api/auth/../../.env -> root/.env
        __DIR__ . '/../../../.env',        // api/auth/../../../.env -> root/.env (alt)
        $_SERVER['DOCUMENT_ROOT'] . '/ecosort/.env',  // via DOCUMENT_ROOT
        getcwd() . '/.env',                // current working directory
    ];

    foreach ($possibleEnvPaths as $envPath) {
        if (file_exists($envPath) && is_readable($envPath)) {
            $envLines = file($envPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
            foreach ($envLines as $rawLine) {
                $line = trim($rawLine);
                // Lewati komentar dan baris kosong
                if ($line === '' || strpos($line, '#') === 0) {
                    continue;
                }
                if (strpos($line, 'GOOGLE_CLIENT_ID=') === 0) {
                    $clientId = trim(substr($line, strlen('GOOGLE_CLIENT_ID=')));
                    // Hapus quotes jika ada
                    $clientId = trim($clientId, '"\'');
                    break 2; // Keluar dari kedua loop
                }
            }
        }
    }
}

if ($clientId === false || $clientId === '') {
    // Fallback: Client ID publik untuk development (bukan rahasia)
    // Ganti dengan Client ID asli dari Google Cloud Console
    $clientId = '1060076300570-upvq4tkqtqkam3v23gmp1koi4ed4grbt.apps.googleusercontent.com';
}

echo json_encode(['success' => true, 'client_id' => $clientId]);