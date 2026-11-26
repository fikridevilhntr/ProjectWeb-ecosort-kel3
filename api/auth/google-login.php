<?php
/**
 * ECOSORT - GOOGLE OAUTH 2.0 LOGIN
 * Peran file: Endpoint login dengan Google OAuth 2.0 (ID Token verifikasi).
 * Metode HTTP: POST saja.
 * Keamanan: Verifikasi ID Token ke Google OAuth2 tokeninfo endpoint;
 *           session_regenerate_id(true); cookie HttpOnly/SameSite/Secure;
 *           role Super Admin tidak boleh ditetapkan lewat Google Login.
 */

ini_set('session.use_strict_mode', '1');
ini_set('session.use_only_cookies', '1');

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once __DIR__ . '/../config/database.php';

function respond($status, $data)
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(405, ['success' => false, 'message' => 'Metode request tidak diizinkan.']);
}

$input = json_decode(file_get_contents('php://input'), true);
if (!is_array($input)) {
    respond(400, ['success' => false, 'message' => 'Format data tidak valid.']);
}

$credential = (string) ($input['credential'] ?? '');
if ($credential === '') {
    respond(400, ['success' => false, 'message' => 'Google ID Token tidak ditemukan.']);
}

$googleClientId = getenv('GOOGLE_CLIENT_ID');

// Coba baca dari file .env dengan beberapa path yang mungkin
if ($googleClientId === false || $googleClientId === '') {
    $possibleEnvPaths = [
        __DIR__ . '/../../.env',
        __DIR__ . '/../../../.env',
        $_SERVER['DOCUMENT_ROOT'] . '/ecosort/.env',
        getcwd() . '/.env',
    ];

    foreach ($possibleEnvPaths as $envFile) {
        if (file_exists($envFile) && is_readable($envFile)) {
            $envLines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
            foreach ($envLines as $rawLine) {
                $line = trim($rawLine);
                if ($line === '' || strpos($line, '#') === 0) {
                    continue;
                }
                if (strpos($line, 'GOOGLE_CLIENT_ID=') === 0) {
                    $googleClientId = trim(substr($line, strlen('GOOGLE_CLIENT_ID=')));
                    $googleClientId = trim($googleClientId, '"\'');
                    break 2;
                }
            }
        }
    }
}

if ($googleClientId === false || $googleClientId === '') {
    // Fallback: Client ID publik untuk development (bukan rahasia)
    $googleClientId = '1060076300570-upvq4tkqtqkam3v23gmp1koi4ed4grbt.apps.googleusercontent.com';
}

$tokenInfoUrl = 'https://oauth2.googleapis.com/tokeninfo?id_token=' . urlencode($credential);
$tokenInfoJson = @file_get_contents($tokenInfoUrl);

if ($tokenInfoJson === false) {
    error_log('ECOSORT Google Login: Gagal menghubungi Google tokeninfo endpoint.');
    respond(401, ['success' => false, 'message' => 'Verifikasi token Google gagal. Silakan coba kembali.']);
}

$tokenInfo = json_decode($tokenInfoJson, true);

if (!is_array($tokenInfo) || isset($tokenInfo['error'])) {
    error_log('ECOSORT Google Login: Token Google tidak valid.');
    respond(401, ['success' => false, 'message' => 'Token Google tidak valid.']);
}

if ((string) ($tokenInfo['aud'] ?? '') !== $googleClientId) {
    error_log('ECOSORT Google Login: Audience token tidak cocok.');
    respond(401, ['success' => false, 'message' => 'Token Google tidak valid untuk aplikasi ini.']);
}

$issuer = (string) ($tokenInfo['iss'] ?? '');
if ($issuer !== 'accounts.google.com' && $issuer !== 'https://accounts.google.com') {
    error_log('ECOSORT Google Login: Issuer tidak valid: ' . $issuer);
    respond(401, ['success' => false, 'message' => 'Token Google tidak valid.']);
}

$expiry = (int) ($tokenInfo['exp'] ?? 0);
if ($expiry <= 0 || $expiry < time()) {
    error_log('ECOSORT Google Login: Token telah kedaluwarsa.');
    respond(401, ['success' => false, 'message' => 'Token Google telah kedaluwarsa. Silakan login kembali.']);
}

if (!filter_var($tokenInfo['email_verified'] ?? false, FILTER_VALIDATE_BOOLEAN)) {
    error_log('ECOSORT Google Login: Email tidak terverifikasi oleh Google.');
    respond(401, ['success' => false, 'message' => 'Email Google belum terverifikasi.']);
}

$googleId = (string) ($tokenInfo['sub'] ?? '');
$email = strtolower(trim((string) ($tokenInfo['email'] ?? '')));
$name = trim((string) ($tokenInfo['name'] ?? ''));

if ($googleId === '' || $email === '') {
    respond(400, ['success' => false, 'message' => 'Data pengguna dari Google tidak lengkap.']);
}

$pdo = getDatabaseConnection();

try {
    // SQLI-PREVENTION: nilai dari token Google dikirim sebagai parameter; tidak digabung ke teks SQL.
    $stmt = $pdo->prepare('SELECT id, name, email, role, status, google_id FROM users WHERE google_id = :google_id LIMIT 1');
    $stmt->execute(['google_id' => $googleId]);
    $userByGoogleId = $stmt->fetch(PDO::FETCH_ASSOC);

    if ($userByGoogleId) {
        $user = $userByGoogleId;
        $isExisting = true;
    } else {
        // SQLI-PREVENTION: pencarian email dan perubahan akun memakai parameter PDO.
        $stmt = $pdo->prepare('SELECT id, name, email, role, status, google_id FROM users WHERE email = :email LIMIT 1');
        $stmt->execute(['email' => $email]);
        $userByEmail = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($userByEmail) {
            $user = $userByEmail;
            $isExisting = true;

            if (empty($user['google_id'])) {
                $updateStmt = $pdo->prepare('UPDATE users SET google_id = :google_id WHERE id = :id');
                $updateStmt->execute(['google_id' => $googleId, 'id' => $user['id']]);
            }
        } else {
            $role = 'User';
            $status = 'Aktif';

            $stmt = $pdo->prepare(
                'INSERT INTO users (name, registered_name, email, password_hash, role, status, google_id)
                 VALUES (:name, :registered_name, :email, :password_hash, :role, :status, :google_id)'
            );
            $stmt->execute([
                'name' => $name !== '' ? $name : $email,
                'registered_name' => $name !== '' ? $name : $email,
                'email' => $email,
                'password_hash' => '',
                'role' => $role,
                'status' => $status,
                'google_id' => $googleId,
            ]);

            $userId = (int) $pdo->lastInsertId();

            $user = [
                'id' => $userId,
                'name' => $name !== '' ? $name : $email,
                'email' => $email,
                'role' => $role,
                'status' => $status,
                'google_id' => $googleId,
            ];
            $isExisting = false;
        }
    }

    if ($user['role'] === 'Super Admin') {
        error_log('ECOSORT Google Login: Ditolak - role Super Admin tidak diperbolehkan via Google.');
        respond(403, ['success' => false, 'message' => 'Login melalui Google tidak diizinkan untuk role ini.']);
    }

    if ($user['status'] !== 'Aktif') {
        respond(403, [
            'success' => false,
            'message' => 'Akun Anda belum aktif. Silakan menunggu persetujuan administrator.',
            'user' => ['role' => $user['role'], 'status' => $user['status']]
        ]);
    }

    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/ecosort/',
        'secure' => (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'),
        'httponly' => true,
        'samesite' => 'Lax'
    ]);

    if (session_status() !== PHP_SESSION_ACTIVE) {
        session_start();
    }

    session_regenerate_id(true);

    $_SESSION['user'] = [
        'id' => (int) $user['id'],
        'name' => $user['name'],
        'email' => $user['email'],
        'role' => $user['role']
    ];

    try {
        $activityId = 'ACT-' . bin2hex(random_bytes(12));
        $activity = $pdo->prepare(
            'INSERT INTO activity_logs
             (id, user_id, actor_email, actor_role, activity_type, title, detail, activity_at)
             VALUES
             (:id, :user_id, :email, :role, :type, :title, :detail, NOW(3))'
        );
        $activity->execute([
            'id' => $activityId,
            'user_id' => (int) $user['id'],
            'email' => $user['email'],
            'role' => $user['role'],
            'type' => 'google_login',
            'title' => 'Login dengan Google',
            'detail' => 'Pengguna berhasil login melalui Google OAuth 2.0'
        ]);
    } catch (Throwable $logError) {
        error_log('ECOSORT Google login activity error: ' . $logError->getMessage());
    }

    respond(200, [
        'success' => true,
        'message' => 'Login dengan Google berhasil.',
        'action' => $isExisting ? 'login' : 'register',
        'user' => [
            'id' => (int) $user['id'],
            'name' => $user['name'],
            'email' => $user['email'],
            'role' => $user['role']
        ]
    ]);

} catch (Throwable $e) {
    error_log('ECOSORT Google login error: ' . $e->getMessage());
    respond(500, ['success' => false, 'message' => 'Terjadi kesalahan pada server.']);
}