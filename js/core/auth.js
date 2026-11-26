/* =====================================================
   ECOSORT - AUTHENTICATION CORE
   Source: src/App.tsx
   Original login delay: 350ms
   Super Admin login delay: 450ms
===================================================== */

// Berkas logika autentikasi: validasi form, penyimpanan akun lokal
// (prototipe tanpa server), pembuatan dan pemulihan sesi, login, registrasi,
// lupa password, login Super Admin, dan logout.

// Fungsi bantu penyimpanan dari database.js (localStorage/sessionStorage)
import {
  readLocal,
  writeLocal,
  upsertManagedUser,
  isManagedUserInactive,
  getTemporarySession,
  getPersistentSession,
  saveTemporarySession,
  savePersistentSession,
  removeTemporarySession,
  removePersistentSession,
  isRole
} from "./database.js";
import { logActivity } from "./activity.js";

/* =====================================================
   AUTHENTICATION CONSTANTS
===================================================== */

// Mode form autentikasi yang diizinkan
export const AUTH_MODES = [
  "login",
  "register",
  "forgot"
];

// Kumpulan pesan yang ditampilkan ke pengguna (error validasi dan info)
export const AUTH_MESSAGES = {
  name: "Nama minimal 3 karakter.",
  email: "Masukkan alamat email yang valid.",
  password: "Kata sandi minimal 8 karakter.",

  requiredEmail: "Email wajib diisi.",
  requiredPassword: "Password wajib diisi.",

  forgot:
    "Permintaan pemulihan tercatat pada prototipe ini. Pengiriman email memerlukan backend.",

  register:
    "Akun berhasil dibuat. Silakan masuk dengan email dan kata sandi kamu.",

  emailTaken:
    "Email sudah terdaftar. Silakan masuk.",

  emailNotFound:
    "Akun dengan email ini belum terdaftar.",

  wrongPassword:
    "Kata sandi salah.",

  inactive:
    "Akun ini dinonaktifkan. Hubungi Super Admin untuk mengaktifkannya kembali.",

  wrongSuperAdmin:
    "Email atau kata sandi Super Admin salah.",

  google:
    "Login dengan Google akan tersedia setelah integrasi autentikasi selesai dikonfigurasi."
};

// Jeda buatan (ms) untuk mensimulasikan proses ke server
export const NORMAL_LOGIN_DELAY = 350;
export const SUPERADMIN_LOGIN_DELAY = 450;

/* =====================================================
   ROLE CONFIGURATION
===================================================== */

// Peran yang boleh dipilih lewat form biasa (Super Admin punya jalur sendiri)
export const AUTH_ROLES = [
  "User",
  "Sub Admin"
];

/* =====================================================
   VALIDATION
===================================================== */

// Pemeriksaan format email sederhana: ada teks, "@", teks, ".", lalu teks,
// dan tanpa spasi
export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Memvalidasi form login/register/forgot.
// - nama hanya diperiksa saat registrasi (minimal 3 karakter)
// - email selalu diperiksa formatnya
// - password diperiksa (minimal 8 karakter) kecuali mode lupa password
// Mengembalikan { valid, errors } dengan errors berisi pesan per field.
export function validateAuthForm({
  mode,
  name = "",
  email = "",
  password = ""
}) {
  const errors = {};

  if (
    mode === "register" &&
    name.trim().length < 3
  ) {
    errors.name = AUTH_MESSAGES.name;
  }

  if (!isValidEmail(email)) {
    errors.email = AUTH_MESSAGES.email;
  }

  if (
    mode !== "forgot" &&
    password.length < 8
  ) {
    errors.password = AUTH_MESSAGES.password;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors
  };
}

// Validasi form Super Admin: hanya memastikan email dan password tidak kosong
export function validateSuperAdminForm({
  email = "",
  password = ""
}) {
  const errors = {};

  if (!email.trim()) {
    errors.email = AUTH_MESSAGES.requiredEmail;
  }

  if (!password) {
    errors.password = AUTH_MESSAGES.requiredPassword;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors
  };
}

/* =====================================================
   DELAY HELPER
===================================================== */

// Menunda eksekusi selama sejumlah milidetik (dipakai dengan await)
function wait(milliseconds) {
  return new Promise(resolve => {
    window.setTimeout(resolve, milliseconds);
  });
}

/* =====================================================
   ACCOUNT STORAGE (prototipe, tanpa server)
   Kata sandi disimpan sebagai hash SHA-256 + salt,
   bukan teks asli. Ini hanya untuk prototipe lokal.
===================================================== */

// Kunci penyimpanan lokal untuk daftar akun
const ACCOUNTS_KEY = "accounts";

/* Akun Super Admin bawaan prototipe (ubah sesuai kebutuhan). */
export const SUPER_ADMIN_ACCOUNT = {
  email: "superadmin@ecosort.id",
  password: "EcoSort@2026"
};

// Menyeragamkan email: ubah ke teks, buang spasi tepi, huruf kecil
function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

const SESSION_KEY = "ecosort-session";

function readStoredSession() {
  try {
    const fromStorage = window.sessionStorage.getItem(SESSION_KEY);
    if (!fromStorage) return null;
    const parsed = JSON.parse(fromStorage);
    if (parsed && typeof parsed === "object" && typeof parsed.email === "string") {
      return parsed;
    }
  } catch (error) {
    console.warn("ECOSORT: Session browser tidak valid.", error);
  }

  return null;
}

function writeStoredSession(session) {
  if (!session || typeof session !== "object") {
    window.sessionStorage.removeItem(SESSION_KEY);
    return;
  }

  try {
    window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch (error) {
    console.warn("ECOSORT: Gagal mengingat sesi browser.", error);
  }
}

export function syncActiveSessionName(name, email = getActiveSession()?.email) {
  const normalizedEmail = normalizeEmail(email);
  const normalizedName = typeof name === "string" ? name.trim() : "";
  const active = readStoredSession() ||
    getPersistentSession() ||
    getTemporarySession();
  if (
    !normalizedName ||
    !normalizedEmail ||
    !active ||
    normalizeEmail(active.email) !== normalizedEmail
  ) {
    return false;
  }

  try {
    const updated = { ...active, name: normalizedName };
    writeStoredSession(updated);

    const persistent = getPersistentSession();
    if (persistent && normalizeEmail(persistent.email) === normalizedEmail) {
      savePersistentSession({ ...persistent, name: normalizedName });
    }

    const temporary = getTemporarySession();
    if (temporary && normalizeEmail(temporary.email) === normalizedEmail) {
      saveTemporarySession({ ...temporary, name: normalizedName });
    }
  } catch (error) {
    console.warn("ECOSORT: Nama sesi lokal gagal disinkronkan.", error);
    return false;
  }

  return true;
}

// Membaca daftar akun; jika data rusak atau bukan array, dipakai array kosong
function readAccounts() {
  return readLocal(ACCOUNTS_KEY, [], Array.isArray);
}

// Daftar akun untuk keperluan tampilan (nama, email, peran). Hash dan salt
// kata sandi sengaja tidak disertakan. Akun Super Admin bawaan ikut
// ditambahkan karena tidak tersimpan di daftar akun terdaftar.
export function listAccountDirectory() {
  const directory = readAccounts()
    .filter(account => account && typeof account.email === "string")
    .map(account => ({
      name: String(account.name || "").trim(),
      email: account.email,
      role: String(account.role || "")
    }));

  const builtIn = normalizeEmail(SUPER_ADMIN_ACCOUNT.email);

  if (!directory.some(account => normalizeEmail(account.email) === builtIn)) {
    directory.push({
      name: "Super Admin",
      email: SUPER_ADMIN_ACCOUNT.email,
      role: "Super Admin"
    });
  }

  return directory;
}

// Nama contoh bawaan UI. Nama ini bukan nama akun sungguhan, jadi tidak boleh
// menimpa nama yang didaftarkan.
export const PLACEHOLDER_NAMES = [
  "Andi Nugraha",
  "Sinta Aulia",
  "Raka Aditya",
  "Abiydal"
];

export function isPlaceholderName(name) {
  return PLACEHOLDER_NAMES.includes(String(name || "").trim());
}

// Nama yang didaftarkan untuk sebuah email ("" bila akun tidak ditemukan,
// misalnya Super Admin bawaan).
export function getAccountName(email) {
  const target = normalizeEmail(email);

  if (target) {
    const session = getPersistentSession() || getTemporarySession();
    const sessionName = typeof session?.email === "string" && normalizeEmail(session.email) === target
      ? String(session.name || "").trim()
      : "";

    if (sessionName) {
      return sessionName;
    }
  }

  const name = findAccount(email)?.name;
  return typeof name === "string" ? name.trim() : "";
}

// Nama awal akun saat registrasi (sebelum diubah lewat halaman Profil).
// Bila belum pernah diubah, hasilnya sama dengan nama akun saat ini.
export function getAccountOriginalName(email) {
  const target = normalizeEmail(email);

  if (target) {
    const session = getPersistentSession() || getTemporarySession();
    const sessionName = typeof session?.email === "string" && normalizeEmail(session.email) === target
      ? String(session.name || "").trim()
      : "";

    if (sessionName) {
      return sessionName;
    }
  }

  const account = findAccount(email);
  const original = account?.originalName;

  if (typeof original === "string" && original.trim()) {
    return original.trim();
  }

  return typeof account?.name === "string" ? account.name.trim() : "";
}

// Mengembalikan nama akun ke nama awal registrasi. Akun, email, peran,
// dan kata sandi TIDAK diubah. Mengembalikan nama hasil reset ("" bila
// akun tidak ditemukan).
export function resetAccountName(email) {
  const target = normalizeEmail(email);
  const accounts = readAccounts();
  const index = accounts.findIndex(
    account => normalizeEmail(account?.email) === target
  );

  if (index < 0) return "";

  const next = { ...accounts[index] };
  const original = String(next.originalName || next.name || "").trim();

  if (original.length >= 3) next.name = original;
  delete next.originalName;

  accounts[index] = next;
  writeLocal(ACCOUNTS_KEY, accounts);

  return String(next.name || "").trim();
}

// Memperbarui nama dan/atau role akun terdaftar (dipakai Manajemen Pengguna
// agar perubahan role berlaku saat login). Email dipakai sebagai kunci.
// Mengembalikan true jika akun ditemukan dan disimpan.
export function updateAccountProfile(email, { name, role } = {}) {
  const target = normalizeEmail(email);
  const accounts = readAccounts();
  const index = accounts.findIndex(
    account => normalizeEmail(account?.email) === target
  );

  if (index < 0) return false;

  const next = { ...accounts[index] };

  if (typeof name === "string" && name.trim().length >= 3) {
    // Simpan nama saat registrasi satu kali, agar "Hapus profil" bisa
    // mengembalikan nama ke kondisi awal
    if (!next.originalName) {
      next.originalName = String(next.name || "").trim();
    }

    next.name = name.trim();
  }

  if (AUTH_ROLES.includes(role)) {
    next.role = role;
  }

  accounts[index] = next;
  writeLocal(ACCOUNTS_KEY, accounts);

  return true;
}

// Mencari akun berdasarkan email (tanpa membedakan huruf besar/kecil).
// Mengembalikan akun, atau null jika tidak ditemukan.
function findAccount(email) {
  const target = normalizeEmail(email);
  return readAccounts().find(
    account => normalizeEmail(account.email) === target
  ) || null;
}

// Membuat salt acak 16 byte dalam format heksadesimal.
// Memakai crypto yang aman bila tersedia, jika tidak, Math.random sebagai cadangan.
function randomSalt() {
  const bytes = new Uint8Array(16);

  if (window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  // Ubah tiap byte menjadi 2 digit heksadesimal lalu gabungkan
  return Array.from(bytes, byte =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}

// Meng-hash password dengan salt memakai SHA-256 (Web Crypto API).
// Mengembalikan hash dalam bentuk string heksadesimal.
async function hashPassword(password, salt) {
  // Gabungkan salt dan password lalu ubah menjadi byte
  const data = new TextEncoder().encode(`${salt}:${password}`);

  if (window.crypto?.subtle) {
    const digest = await window.crypto.subtle.digest("SHA-256", data);

    return Array.from(new Uint8Array(digest), byte =>
      byte.toString(16).padStart(2, "0")
    ).join("");
  }

  /* Cadangan sederhana bila Web Crypto tidak tersedia. */
  // Hash djb2: jauh lebih lemah dari SHA-256, hanya untuk kompatibilitas
  let hash = 5381;

  for (const byte of data) {
    hash = ((hash << 5) + hash + byte) >>> 0;
  }

  return `fallback-${hash.toString(16)}`;
}


/* =====================================================
   GANTI KATA SANDI (dari halaman Profil)
   Kata sandi akun langsung diganti di penyimpanan akun,
   jadi login berikutnya wajib memakai kata sandi baru.
   Super Admin bawaan tidak ada di daftar akun, sehingga
   kata sandi barunya disimpan terpisah (salt + hash).
===================================================== */

// Kunci penyimpanan kredensial Super Admin bawaan yang sudah diganti
const SUPER_ADMIN_CREDENTIAL_KEY = "superadmin-credential";

function readSuperAdminCredential() {
  const stored = readLocal(SUPER_ADMIN_CREDENTIAL_KEY, null);

  if (
    stored &&
    typeof stored === "object" &&
    typeof stored.salt === "string" &&
    typeof stored.hash === "string"
  ) {
    return stored;
  }

  return null;
}

// Memeriksa kata sandi Super Admin: memakai kata sandi yang sudah diganti
// bila ada, jika belum pernah diganti memakai kata sandi bawaan.
async function isSuperAdminPasswordValid(password) {
  const stored = readSuperAdminCredential();

  if (stored) {
    return (await hashPassword(password, stored.salt)) === stored.hash;
  }

  return password === SUPER_ADMIN_ACCOUNT.password;
}

// Mengganti kata sandi akun yang sedang login.
// Alur: validasi input -> cari akun -> cek kata sandi saat ini
// -> simpan salt + hash baru. Mengembalikan { success, errors, message }.
export async function changeAccountPassword({
  email,
  currentPassword = "",
  newPassword = "",
  confirmPassword = ""
}) {
  if (!currentPassword) {
    return {
      success: false,
      errors: { current: "Kata sandi saat ini wajib diisi." }
    };
  }

  if (!newPassword || newPassword.length < 8) {
    return {
      success: false,
      errors: { next: AUTH_MESSAGES.password }
    };
  }

  if (newPassword !== confirmPassword) {
    return {
      success: false,
      errors: { confirm: "Konfirmasi kata sandi baru tidak cocok." }
    };
  }

  if (newPassword === currentPassword) {
    return {
      success: false,
      errors: {
        next: "Kata sandi baru tidak boleh sama dengan kata sandi saat ini."
      }
    };
  }

  try {
    const response = await fetch(new URL("../../api/profile.php", import.meta.url), {
      method: "PUT",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify({
        current_password: currentPassword,
        password: newPassword
      })
    });

    const data = await response.json();

    if (response.ok && data.success) {
      return {
        success: true,
        errors: {},
        message: data.message || "Kata sandi berhasil diubah."
      };
    }

    return {
      success: false,
      errors: {},
      message: data.message || "Kata sandi gagal diubah."
    };
  } catch (error) {
    console.warn("ECOSORT: Password API gagal, mencoba fallback lokal.", error);
  }

  const target = normalizeEmail(email);

  if (!target) {
    return {
      success: false,
      errors: {},
      message: "Akun tidak ditemukan. Silakan masuk ulang."
    };
  }

  try {
    const accounts = readAccounts();
    const index = accounts.findIndex(
      account => normalizeEmail(account?.email) === target
    );

    if (index >= 0) {
      const account = accounts[index];
      const currentHash = await hashPassword(currentPassword, account.salt);

      if (currentHash !== account.hash) {
        return {
          success: false,
          errors: { current: "Kata sandi saat ini salah." }
        };
      }

      const salt = randomSalt();
      const hash = await hashPassword(newPassword, salt);

      accounts[index] = {
        ...account,
        salt,
        hash,
        passwordChangedAt: new Date().toISOString()
      };

      writeLocal(ACCOUNTS_KEY, accounts);
    } else if (target === normalizeEmail(SUPER_ADMIN_ACCOUNT.email)) {
      if (!(await isSuperAdminPasswordValid(currentPassword))) {
        return {
          success: false,
          errors: { current: "Kata sandi saat ini salah." }
        };
      }

      const salt = randomSalt();
      const hash = await hashPassword(newPassword, salt);

      writeLocal(SUPER_ADMIN_CREDENTIAL_KEY, {
        salt,
        hash,
        changedAt: new Date().toISOString()
      });
    } else {
      return {
        success: false,
        errors: {},
        message: "Akun tidak ditemukan. Silakan masuk ulang."
      };
    }

    logActivity({
      type: "profile",
      title: "Kata sandi diubah",
      detail: "Kata sandi akun berhasil diganti"
    });

    return {
      success: true,
      errors: {},
      message: "Kata sandi berhasil diubah. Gunakan kata sandi baru saat masuk."
    };
  } catch (error) {
    console.error("ECOSORT: Kata sandi gagal diubah.", error);

    return {
      success: false,
      errors: {},
      message: "Kata sandi gagal diubah."
    };
  }
}

/* =====================================================
   REGISTER
   Original:
   writeLocal("prototype-profile", {name, email})
===================================================== */

// Membuat akun baru dan menyimpannya di penyimpanan lokal.
// Alur: validasi nama dan email -> cek email belum dipakai -> hash password
// -> simpan akun -> simpan profil prototipe.
export async function registerProfile({
  name,
  email,
  password,
  role = "User"
}) {
  // Nama harus ada dan minimal 3 karakter
  if (!name || name.trim().length < 3) {
    return {
      success: false,
      errors: { name: AUTH_MESSAGES.name },
      message: ""
    };
  }

  // Email harus ada dan formatnya valid
  if (!email || !isValidEmail(email)) {
    return {
      success: false,
      errors: { email: AUTH_MESSAGES.email },
      message: ""
    };
  }

  // Tolak jika email sudah terdaftar
  if (findAccount(email)) {
    return {
      success: false,
      errors: { email: AUTH_MESSAGES.emailTaken },
      message: ""
    };
  }

  // Peran di luar daftar yang diizinkan dikembalikan ke "User"
  const safeRole = AUTH_ROLES.includes(role) ? role : "User";

  try {
    // Hash password dengan salt unik; password asli tidak disimpan
    const salt = randomSalt();
    const hash = await hashPassword(password, salt);

    // Tambahkan akun baru ke daftar akun yang sudah ada
    writeLocal(ACCOUNTS_KEY, [
      ...readAccounts(),
      {
        name: name.trim(),
        email: email.trim(),
        role: safeRole,
        salt,
        hash,
        createdAt: new Date().toISOString()
      }
    ]);

    // Simpan profil ringkas (perilaku dari prototipe asli)
    writeLocal("prototype-profile", {
      name: name.trim(),
      email: email.trim()
    });

    // Tampilkan akun baru di Manajemen Pengguna (Super Admin).
    // Kegagalan di sini tidak boleh membatalkan pendaftaran.
    try {
      upsertManagedUser({
        name: name.trim(),
        email: email.trim(),
        role: safeRole,
        createdAt: new Date().toISOString()
      });
    } catch (syncError) {
      console.error(
        "ECOSORT: Akun belum masuk ke Manajemen Pengguna.",
        syncError
      );
    }

    logActivity({
      type: "register",
      title: "Akun dibuat",
      detail: `Pendaftaran akun ${safeRole}`,
      actor: { email: email.trim(), role: safeRole }
    });

    return {
      success: true,
      message: AUTH_MESSAGES.register
    };
  } catch (error) {
    console.error("ECOSORT: Registrasi gagal.", error);

    return {
      success: false,
      errors: {},
      message: "Akun gagal disimpan."
    };
  }
}

/* =====================================================
   AKUN DARI MANAJEMEN PENGGUNA
   Super Admin menambah pengguna dari halaman Manajemen
   Pengguna. Akun login dibuat langsung (email + hash kata
   sandi) sehingga pengguna bisa masuk tanpa registrasi.
   Berbeda dari registerProfile: tidak menimpa profil
   prototipe, tidak mencatat aktivitas atas nama pengguna
   baru, dan tidak menambah baris di daftar pengguna
   (halaman Manajemen Pengguna sudah menambahnya sendiri).
===================================================== */

export async function createManagedAccount({
  name,
  email,
  password,
  role = "User"
}) {
  if (!name || name.trim().length < 3) {
    return { success: false, errors: { name: AUTH_MESSAGES.name } };
  }

  if (!email || !isValidEmail(email)) {
    return { success: false, errors: { email: AUTH_MESSAGES.email } };
  }

  if (!password || password.length < 8) {
    return { success: false, errors: { password: AUTH_MESSAGES.password } };
  }

  if (!AUTH_ROLES.includes(role)) {
    return { success: false, errors: { category: "Role tidak valid." } };
  }

  // Email Super Admin bawaan tidak boleh dipakai ulang
  if (
    findAccount(email) ||
    normalizeEmail(email) === normalizeEmail(SUPER_ADMIN_ACCOUNT.email)
  ) {
    return { success: false, errors: { email: AUTH_MESSAGES.emailTaken } };
  }

  try {
    const salt = randomSalt();
    const hash = await hashPassword(password, salt);

    writeLocal(ACCOUNTS_KEY, [
      ...readAccounts(),
      {
        name: name.trim(),
        email: email.trim(),
        role,
        salt,
        hash,
        createdAt: new Date().toISOString()
      }
    ]);

    return { success: true };
  } catch (error) {
    console.error("ECOSORT: Akun pengguna gagal dibuat.", error);
    return {
      success: false,
      errors: {},
      message: "Akun gagal disimpan."
    };
  }
}

// Menghapus akun login saat pengguna dihapus dari Manajemen Pengguna,
// agar akun yang sudah dihapus tidak bisa masuk lagi.
// Mengembalikan true jika ada akun yang dihapus.
export function removeAccount(email) {
  const target = normalizeEmail(email);
  const before = readAccounts();
  const after = before.filter(
    account => normalizeEmail(account.email) !== target
  );

  if (after.length === before.length) return false;

  try {
    writeLocal(ACCOUNTS_KEY, after);
    return true;
  } catch (error) {
    console.error("ECOSORT: Akun gagal dihapus.", error);
    return false;
  }
}

/* =====================================================
   FORGOT PASSWORD
   Original prototype does not send email.
===================================================== */

// Memproses permintaan pemulihan password.
// Pada prototipe ini hanya memvalidasi email dan memberi pesan;
// tidak ada email yang benar-benar dikirim.
export function requestPasswordRecovery(email) {
  if (!email || !isValidEmail(email)) {
    return {
      success: false,
      message: AUTH_MESSAGES.email
    };
  }

  return {
    success: true,
    message: AUTH_MESSAGES.forgot
  };
}

/* =====================================================
   CREATE NORMAL USER SESSION
===================================================== */

// Membuat sesi untuk User/Sub Admin.
// remember = true -> sesi persisten (bertahan setelah browser ditutup);
// remember = false -> sesi sementara (hilang saat tab/browser ditutup).
export function createUserSession({
  role,
  email,
  remember = false
}) {
  // Peran harus termasuk peran yang diizinkan
  if (!AUTH_ROLES.includes(role)) {
    return {
      success: false,
      message: "Role tidak valid."
    };
  }

  // Email harus valid
  if (!email || !isValidEmail(email)) {
    return {
      success: false,
      message: AUTH_MESSAGES.email
    };
  }

  const session = {
    role,
    email
  };

  try {
    if (remember) {
      savePersistentSession(session);
    } else {
      saveTemporarySession(session);
    }

    logActivity({
      type: "login",
      title: "Masuk ke akun",
      detail: `Sebagai ${role}${remember ? " · sesi diingat di perangkat ini" : ""}`,
      actor: session
    });

    return {
      success: true,
      session
    };

  } catch (error) {
    console.error(
      "ECOSORT: Gagal menyimpan session.",
      error
    );

    return {
      success: false,
      message: "Session gagal disimpan."
    };
  }
}

/* =====================================================
   CREATE SUPER ADMIN SESSION
===================================================== */

// Membuat sesi Super Admin. Selalu sementara (tidak ada opsi "ingat saya").
export function createSuperAdminSession(email) {
  if (!email || !email.trim()) {
    return {
      success: false,
      message: AUTH_MESSAGES.requiredEmail
    };
  }

  const session = {
    role: "Super Admin",
    email: email.trim()
  };

  try {
    saveTemporarySession(session);

    logActivity({
      type: "login",
      title: "Masuk ke akun",
      detail: "Sebagai Super Admin",
      actor: session
    });

    return {
      success: true,
      session
    };

  } catch (error) {
    console.error(
      "ECOSORT: Super Admin session gagal.",
      error
    );

    return {
      success: false,
      message: "Session gagal disimpan."
    };
  }
}

/* =====================================================
   RESTORE SESSION
===================================================== */

// Membaca cache sesi browser untuk tampilan non-protected. Halaman terlindungi
// harus memvalidasi ulang identitas dan role melalui getAuthenticatedSession().
export function getActiveSession() {
  const stored = readStoredSession();
  const persistent = getPersistentSession();
  const temporary = getTemporarySession();

  const candidate = stored || persistent || temporary;

  if (
    candidate &&
    isRole(candidate.role) &&
    typeof candidate.email === "string"
  ) {
    if (
      candidate.role !== "Super Admin" &&
      isManagedUserInactive(candidate.email)
    ) {
      removeTemporarySession();
      removePersistentSession();
      window.sessionStorage.removeItem(SESSION_KEY);
      return null;
    }

    writeStoredSession(candidate);
    return candidate;
  }

  window.sessionStorage.removeItem(SESSION_KEY);
  return null;
}

export async function getAuthenticatedSession() {
  const response = await fetch(
    new URL("../../api/auth/check-session.php", import.meta.url),
    {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Accept": "application/json" }
    }
  );
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("Respons pemeriksaan sesi tidak berisi JSON yang valid.");
  }

  if (!response.ok || !data?.success) {
    if (response.status === 401 || response.status === 403) {
      removeTemporarySession();
      removePersistentSession();
      window.sessionStorage.removeItem(SESSION_KEY);
      return null;
    }
    throw new Error(data?.message || "Pemeriksaan sesi gagal.");
  }

  const user = data.user;
  if (
    !user ||
    !isRole(user.role) ||
    !Number.isInteger(user.id) ||
    typeof user.name !== "string" ||
    typeof user.email !== "string"
  ) {
    throw new Error("Identitas sesi dari server tidak valid.");
  }

  const session = {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role
  };
  writeStoredSession(session);
  syncActiveSessionName(user.name, user.email);
  return session;
}

/* =====================================================
   AUTHENTICATION CHECK
===================================================== */

// True jika ada sesi aktif yang valid
export function isAuthenticated() {
  return getActiveSession() !== null;
}

// True jika pengguna yang sedang login memiliki peran yang ditanyakan
export function hasRole(role) {
  const session = getActiveSession();

  return Boolean(
    session &&
    session.role === role
  );
}

/* =====================================================
   NORMAL LOGIN SUBMISSION
   Original delay: 350ms
===================================================== */

// Memproses login User/Sub Admin.
// Alur: validasi form -> cek peran -> jeda simulasi -> cari akun
// -> bandingkan hash password -> cocokkan peran akun -> buat sesi.

export async function submitNormalLogin({
  role = "User",
  email = "",
  password = "",
  remember = false
}) {

  // 1. Validasi input
  const validation = validateAuthForm({
    mode: "login",
    email,
    password
  });

  if (!validation.valid) {
    return {
      success: false,
      errors: validation.errors
    };
  }

  // 2. Validasi role
  if (!AUTH_ROLES.includes(role)) {
    return {
      success: false,
      errors: {
        role: "Role tidak valid."
      }
    };
  }

  try {

    // 3. Mengirim request ke backend PHP
    const response = await fetch(
      new URL("../../api/auth/login.php", import.meta.url),
      {
        method: "POST",

        credentials: "same-origin",

        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },

        body: JSON.stringify({
          email: normalizeEmail(email),
          password: password,
          expected_role: role
        })
      }
    );

    // 4. Membaca respons server
    const data = await response.json();

    // 5. Menangani login gagal
    if (!response.ok || !data.success) {
      return {
        success: false,
        errors: {},
        message: data.message || "Login gagal."
      };
    }

    // 6. Mengambil identitas pengguna dari database
    const user = data.user;

    if (
      !user ||
      !isRole(user.role) ||
      typeof user.id !== "number" ||
      typeof user.name !== "string" ||
      typeof user.email !== "string"
    ) {
      return {
        success: false,
        errors: {},
        message: "Data pengguna dari server tidak valid."
      };
    }

    // 7. Memastikan role akun sesuai pilihan
    if (!AUTH_ROLES.includes(user.role)) {
      return {
        success: false,
        errors: {},
        message: "Akun tidak dapat masuk melalui halaman ini."
      };
    }

    if (user.role !== role) {
      return {
        success: false,
        errors: {},
        message:
          `Akun ini terdaftar sebagai ${user.role}. ` +
          "Silakan pilih role yang sesuai."
      };
    }

    const session = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role
    };

    writeStoredSession(session);

    return {
      success: true,
      errors: {},
      action: "login",

      session,
      user: user
    };

  } catch (error) {

    console.error(
      "ECOSORT: Login API error.",
      error
    );

    return {
      success: false,
      errors: {},
      message:
        "Tidak dapat terhubung ke server. Periksa koneksi XAMPP."
    };

  }

}


/* =====================================================
   REGISTER SUBMISSION
   Original delay: 350ms
===================================================== */

// Memproses pengiriman form registrasi: validasi, jeda simulasi,
// lalu membuat akun. Hasilnya menandai action "register" dan mode berikutnya "login".

export async function submitRegistration({
  name = "",
  email = "",
  password = "",
  role = "User"
}) {

  // 1. Validasi input di sisi frontend
  const validation = validateAuthForm({
    mode: "register",
    name,
    email,
    password
  });

  if (!validation.valid) {
    return {
      success: false,
      errors: validation.errors
    };
  }

  if (!AUTH_ROLES.includes(role)) {
    return {
      success: false,
      errors: {
        role: "Role registrasi tidak valid."
      },
      message: "Pilih role registrasi yang tersedia."
    };
  }

  try {

    // 2. Mengirim data registrasi ke backend PHP
    const response = await fetch(
     new URL("../../api/auth/register.php", import.meta.url),
      {
        method: "POST",

        credentials: "same-origin",

        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },

        body: JSON.stringify({
          name: name.trim(),
          email: normalizeEmail(email),
          password,
          role
        })
      }
    );

    // 3. Membaca respons JSON dari PHP
    const data = await response.json();

    // 4. Menangani registrasi gagal
    if (!response.ok || !data.success) {
      const serverErrors =
        data?.errors &&
        typeof data.errors === "object" &&
        !Array.isArray(data.errors)
          ? data.errors
          : {};

      return {
        success: false,
        errors: Object.keys(serverErrors).length
          ? serverErrors
          : response.status === 409
            ? { email: data.message }
            : {},
        message: data.message || "Registrasi gagal."
      };

    }

    // 5. Mengembalikan hasil registrasi berhasil
    return {
      success: true,
      errors: {},
      message: data.message || AUTH_MESSAGES.register,
      action: "register",
      nextMode: "login"
    };

  } catch (error) {

    console.error(
      "ECOSORT: Registration API error.",
      error
    );

    return {
      success: false,
      errors: {},
      message:
        "Tidak dapat terhubung ke server. Periksa koneksi XAMPP."
    };

  }

}

/* =====================================================
   FORGOT PASSWORD SUBMISSION
   Original delay: 350ms
===================================================== */

// Memproses pengiriman form lupa password: validasi email, jeda simulasi,
// lalu memanggil requestPasswordRecovery.
export async function submitForgotPassword({
  email = ""
}) {
  const validation = validateAuthForm({
    mode: "forgot",
    email
  });

  if (!validation.valid) {
    return {
      success: false,
      errors: validation.errors
    };
  }

  await wait(NORMAL_LOGIN_DELAY);

  return {
    ...requestPasswordRecovery(email),
    errors: {},
    action: "forgot"
  };
}

/* =====================================================
   AUTHENTICATION FORM HANDLER
===================================================== */

// Pintu masuk tunggal untuk form autentikasi:
// meneruskan ke fungsi yang sesuai dengan mode (forgot / register / login).
export async function submitAuthentication({
  mode = "login",
  role = "User",
  name = "",
  email = "",
  password = "",
  remember = false
}) {
  // Tolak mode yang tidak dikenal
  if (!AUTH_MODES.includes(mode)) {
    return {
      success: false,
      message: "Mode autentikasi tidak valid.",
      errors: {}
    };
  }

  if (mode === "forgot") {
    return submitForgotPassword({
      email
    });
  }

  if (mode === "register") {
    return submitRegistration({
      name,
      email,
      password,
      role
    });
  }

  // Mode default: login
  return submitNormalLogin({
    role,
    email,
    password,
    remember
  });
}

/* =====================================================
   SUPER ADMIN LOGIN
   Original delay: 450ms
   Original validation only checks non-empty fields.
===================================================== */

// Memverifikasi Super Admin lewat PHP Session dan akun pada tabel users.
export async function submitSuperAdminAuthentication({
  email = "",
  password = ""
}) {
  const validation = validateSuperAdminForm({
    email,
    password
  });

  if (!validation.valid) {
    return {
      success: false,
      errors: validation.errors
    };
  }

  try {
    const response = await fetch(
      new URL("../../api/auth/login.php", import.meta.url),
      {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({
          email: normalizeEmail(email),
          password,
          expected_role: "Super Admin"
        })
      }
    );
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error("Respons login tidak berisi JSON yang valid.");
    }

    if (!response.ok || !data?.success) {
      return {
        success: false,
        errors: data?.errors || (
          response.status === 401
            ? { password: data?.message || AUTH_MESSAGES.wrongSuperAdmin }
            : {}
        ),
        message: data?.message || "Login Super Admin gagal."
      };
    }

    const user = data.user;
    if (
      !user ||
      user.role !== "Super Admin" ||
      !Number.isInteger(user.id) ||
      typeof user.name !== "string" ||
      typeof user.email !== "string"
    ) {
      throw new Error("Identitas Super Admin dari server tidak valid.");
    }

    const session = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role
    };
    writeStoredSession(session);
    return {
      success: true,
      errors: {},
      action: "superadmin-login",
      session,
      user
    };
  } catch (error) {
    console.error("ECOSORT: Login Super Admin API gagal.", error);
    return {
      success: false,
      errors: {},
      message: error.message || "Tidak dapat terhubung ke server."
    };
  }
}

/* =====================================================
   LOGOUT
   Original:
   remove localStorage session
   remove sessionStorage session
===================================================== */

// Menghapus sesi persisten dan sementara.
// Mengembalikan true jika berhasil, false jika terjadi error.
export function logout() {
  try {
    const active = getActiveSession();

    removePersistentSession();
    removeTemporarySession();
    window.sessionStorage.removeItem(SESSION_KEY);

    if (active) {
      logActivity({
        type: "logout",
        title: "Keluar dari akun",
        detail: `Sesi ${active.role} diakhiri`,
        actor: active
      });

      if (Number.isFinite(Number(active.id))) {
        fetch(new URL("../../api/auth/logout.php", import.meta.url), {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          keepalive: true
        }).then(async response => {
          const data = await response.json();
          if (!response.ok || !data.success) {
            throw new Error(data.message || "Logout server gagal.");
          }
        }).catch(error => {
          console.error("ECOSORT: Logout server gagal.", error);
        });
      }
    }

    return true;

  } catch (error) {
    console.error(
      "ECOSORT: Logout gagal.",
      error
    );

    return false;
  }
}

/* =====================================================
   GOOGLE LOGIN
   Original prototype message only.
===================================================== */

// Google OAuth 2.0 login via Google Identity Services.
// Mengembalikan Promise yang resolve dengan { success, message, user? }.
export function requestGoogleLogin() {
  return new Promise(async (resolve) => {
    let timeoutId = null;

    try {
      const clientId = await fetchGoogleClientId();
      console.log('ECOSORT: Google Client ID loaded:', clientId);
      await loadGoogleSDK();
      console.log('ECOSORT: Google SDK loaded.');
      initGoogleServices(clientId);

      googleLoginCallback = (credential) => {
        googleLoginCallback = null;
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        console.log('ECOSORT: Google callback received credential.');
        sendGoogleCredentialToBackend(credential).then(resolve);
      };

      // Timeout 30 detik jika callback Google tidak terpanggil
      timeoutId = setTimeout(() => {
        googleLoginCallback = null;
        resolve({
          success: false,
          message: 'Login dengan Google melebihi waktu tunggu. Silakan coba kembali.'
        });
      }, 30000);

      // Coba prompt, jika gagal coba renderButton sebagai fallback
      try {
        google.accounts.id.cancel();
        google.accounts.id.prompt();
        console.log('ECOSORT: Google prompt displayed.');
      } catch (promptError) {
        console.error('ECOSORT: Google prompt error:', promptError);
        // Jika prompt gagal, coba render button manual
        try {
          const buttonContainer = document.createElement('div');
          buttonContainer.id = 'google-gsi-button';
          document.body.appendChild(buttonContainer);
          google.accounts.id.renderButton(buttonContainer, {
            theme: 'outline',
            size: 'large',
            width: '100%'
          });
          console.log('ECOSORT: Google renderButton fallback displayed.');
        } catch (renderError) {
          console.error('ECOSORT: Google renderButton error:', renderError);
          clearTimeout(timeoutId);
          resolve({
            success: false,
            message: 'Google Identity Services tidak dapat ditampilkan. Periksa konsol browser untuk detail error.'
          });
        }
      }
    } catch (error) {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      console.error('ECOSORT: Google login initialization error.', error);
      resolve({
        success: false,
        message: error.message || 'Gagal memulai login dengan Google.'
      });
    }
  });
}

let googleClientId = null;
let googleLoginCallback = null;
let googleInitialized = false;

function loadGoogleSDK() {
  return new Promise((resolve, reject) => {
    if (window.google && window.google.accounts && window.google.accounts.id) {
      resolve();
      return;
    }
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.onload = () => resolve();
      existing.onerror = () => reject(new Error('Gagal memuat Google Identity Services SDK.'));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Gagal memuat Google Identity Services SDK.'));
    document.head.appendChild(script);
  });
}

async function fetchGoogleClientId() {
  if (googleClientId) return googleClientId;
  try {
    const response = await fetch('/ecosort/api/auth/google-config.php', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store'
    });
    if (response.ok) {
      const data = await response.json();
      if (data.client_id) {
        googleClientId = data.client_id;
        return googleClientId;
      }
    }
  } catch (error) {
    console.error('ECOSORT: Gagal mengambil konfigurasi Google OAuth.', error);
  }
  throw new Error('Konfigurasi Google OAuth tidak tersedia.');
}

function initGoogleServices(clientId) {
  if (googleInitialized) return;
  google.accounts.id.initialize({
    client_id: clientId,
    callback: (credentialResponse) => {
      if (googleLoginCallback) {
        googleLoginCallback(credentialResponse.credential);
      }
    }
  });
  googleInitialized = true;
}

async function sendGoogleCredentialToBackend(credential) {
  try {
    const response = await fetch('/ecosort/api/auth/google-login.php', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({ credential })
      });

    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error('Respons login Google tidak berisi JSON yang valid.');
    }

    if (!response.ok || !data?.success) {
      return {
        success: false,
        message: data?.message || 'Login dengan Google gagal.',
        errors: data?.errors || {}
      };
    }

    return {
      success: true,
      message: data.message || 'Login dengan Google berhasil.',
      action: data.action || 'login',
      user: data.user || null
    };
  } catch (error) {
    console.error('ECOSORT: Google login API error.', error);
    return {
      success: false,
      message: error.message || 'Tidak dapat terhubung ke server. Periksa koneksi XAMPP.'
    };
  }
}

/* =====================================================
   AVAILABLE ROLES
===================================================== */

// Mengembalikan salinan daftar peran, sehingga array aslinya tidak bisa
// diubah dari luar
export function getAvailableRoles() {
  return [...AUTH_ROLES];
}