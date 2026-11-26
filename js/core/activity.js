/* =====================================================
   ECOSORT - AKTIVITAS AKUN
   Mencatat kejadian penting pada setiap akun (User, Sub Admin,
   Super Admin) di penyimpanan lokal, lalu dibaca kembali oleh
   tab "Aktivitas akun" pada halaman Profil.

   Aturan:
   - Setiap catatan terikat pada email akun yang melakukannya.
   - Catatan Sub Admin dan Super Admin juga dibaca oleh halaman
     "Aktivitas Admin" milik Super Admin (lihat getAdminActivities).
     Karena itu, saat pemilik akun admin menghapus riwayatnya,
     catatan hanya disembunyikan dari tampilan akunnya sendiri
     dan tetap tersimpan sebagai arsip audit.
   - Pencatatan tidak boleh mengganggu fitur utama: semua error
     ditelan (logActivity tidak pernah melempar error).
   - Hanya jejak ringkas yang disimpan (judul + keterangan);
     tidak ada kata sandi atau isi data sensitif.
===================================================== */

import {
  readLocal,
  writeLocal,
  getPersistentSession,
  getTemporarySession
} from "./database.js";

const STORAGE_KEY = "activity-log-v1";

// Batas catatan per akun; yang paling lama dibuang lebih dulu
const MAX_PER_ACCOUNT = 150;

// Peran yang aktivitasnya dapat dipantau Super Admin
export const ADMIN_ROLES = ["Sub Admin", "Super Admin"];

/* ---------- JENIS AKTIVITAS ---------- */

// group  : untuk filter pada tampilan
// icon   : nama ikon di components/ui.js
// tone   : warna penanda (green | blue | yellow | red | gray)
export const ACTIVITY_TYPES = {
  login: { group: "akses", icon: "profile", tone: "green" },
  logout: { group: "akses", icon: "arrow", tone: "gray" },
  register: { group: "akses", icon: "plus", tone: "green" },
  password: { group: "akun", icon: "profile", tone: "blue" },
  game: { group: "game", icon: "game", tone: "green" },

  classify: { group: "klasifikasi", icon: "classify", tone: "green" },
  "history-edit": { group: "klasifikasi", icon: "edit", tone: "blue" },
  "history-delete": { group: "klasifikasi", icon: "history", tone: "red" },

  "content-add": { group: "konten", icon: "plus", tone: "green" },
  "content-edit": { group: "konten", icon: "edit", tone: "blue" },
  "content-delete": { group: "konten", icon: "close", tone: "red" },

  export: { group: "laporan", icon: "reports", tone: "yellow" },

  evaluation: { group: "model", icon: "model", tone: "blue" },

  profile: { group: "akun", icon: "profile", tone: "blue" },
  settings: { group: "akun", icon: "settings", tone: "gray" }
};

export const ACTIVITY_GROUPS = [
  { id: "all", label: "Semua" },
  { id: "akses", label: "Akses" },
  { id: "klasifikasi", label: "Klasifikasi" },
  { id: "konten", label: "Konten" },
  { id: "laporan", label: "Laporan" },
  { id: "model", label: "Model" },
  { id: "game", label: "Game" },
  { id: "akun", label: "Akun" }
];

/* ---------- HELPERS ---------- */

const normalizeEmail = value =>
  String(value || "").trim().toLowerCase();

function isActivityArray(value) {
  return (
    Array.isArray(value) &&
    value.every(entry =>
      entry &&
      typeof entry === "object" &&
      typeof entry.id === "string" &&
      typeof entry.at === "string" &&
      typeof entry.email === "string" &&
      typeof entry.type === "string" &&
      typeof entry.title === "string"
    )
  );
}

function readAll() {
  const all = readLocal(STORAGE_KEY, [], isActivityArray);
  return Array.isArray(all) ? all : [];
}

// Akun yang sedang aktif (sesi tetap diprioritaskan, sama seperti auth.js)
function currentActor() {
  try {
    const session = getPersistentSession() || getTemporarySession();

    if (session && typeof session.email === "string" && session.email.trim()) {
      return { email: session.email, role: session.role || "" };
    }
  } catch {
    /* sesi tidak terbaca: abaikan */
  }

  return null;
}

function shorten(value, max = 120) {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/* =====================================================
   API
===================================================== */

// Mencatat satu aktivitas. actor opsional ({ email, role }) dipakai saat
// sesi belum ada atau baru dihapus (login, logout, registrasi).
// Mengembalikan true jika tersimpan.
export function logActivity({ type, title, detail = "", actor = null }) {
  try {
    if (!ACTIVITY_TYPES[type] || !title) return false;

    const who = actor || currentActor();
    if (!who || !normalizeEmail(who.email)) return false;

    const email = normalizeEmail(who.email);

    const entry = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      at: new Date().toISOString(),
      email,
      role: String(who.role || ""),
      type,
      title: shorten(title, 80),
      detail: shorten(detail)
    };

    const others = [];
    const mine = [];

    readAll().forEach(item => {
      (item.email === email ? mine : others).push(item);
    });

    // Terbaru di depan; potong yang melebihi batas
    const trimmed = [entry, ...mine].slice(0, MAX_PER_ACCOUNT);

    writeLocal(STORAGE_KEY, [...trimmed, ...others]);

    return true;
  } catch (error) {
    console.error("ECOSORT: Aktivitas gagal dicatat.", error);
    return false;
  }
}

// Daftar aktivitas satu akun untuk tampilan akun itu sendiri, terbaru lebih
// dulu. Catatan yang sudah "dihapus" pemiliknya (clearedByOwner) tidak
// ditampilkan di sini.
export function getActivities(email) {
  const key = normalizeEmail(email);

  if (!key) return [];

  return readAll()
    .filter(item => item.email === key && !item.clearedByOwner)
    .sort((a, b) => b.at.localeCompare(a.at));
}

// Seluruh aktivitas akun Sub Admin dan Super Admin untuk halaman
// "Aktivitas Admin", terbaru lebih dulu. Termasuk catatan yang disembunyikan
// pemiliknya (ditandai clearedByOwner) karena fungsinya sebagai arsip audit.
export function getAdminActivities() {
  return readAll()
    .filter(item => ADMIN_ROLES.includes(item.role))
    .sort((a, b) => b.at.localeCompare(a.at));
}

// Dipakai saat data lokal dibersihkan dari Pengaturan: catatan Sub Admin dan
// Super Admin dipertahankan sebagai arsip audit, catatan lainnya (User)
// dihapus. Mengembalikan jumlah catatan yang dihapus.
export function pruneNonAdminActivities() {
  try {
    const all = readAll();
    const kept = all.filter(item => ADMIN_ROLES.includes(item.role));

    writeLocal(STORAGE_KEY, kept);

    return all.length - kept.length;
  } catch (error) {
    console.error("ECOSORT: Aktivitas gagal dipangkas.", error);
    return 0;
  }
}

// Menghapus aktivitas satu akun dari tampilan akun itu sendiri.
// - User              : catatan benar-benar dihapus.
// - Sub Admin / Super Admin : catatan hanya ditandai clearedByOwner agar
//   tetap terbaca di halaman Aktivitas Admin.
// Mengembalikan jumlah catatan yang dihapus/disembunyikan.
export function clearActivities(email) {
  const key = normalizeEmail(email);

  try {
    let affected = 0;
    const next = [];

    readAll().forEach(item => {
      if (item.email !== key || item.clearedByOwner) {
        next.push(item);
        return;
      }

      affected += 1;

      if (ADMIN_ROLES.includes(item.role)) {
        next.push({ ...item, clearedByOwner: true });
      }
    });

    writeLocal(STORAGE_KEY, next);

    return affected;
  } catch (error) {
    console.error("ECOSORT: Aktivitas gagal dihapus.", error);
    return 0;
  }
}

/* ---------- RINGKASAN & FORMAT WAKTU ---------- */

export function summarizeActivities(items, now = new Date()) {
  const weekAgo = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const lastLogin = items.find(item => item.type === "login");

  return {
    total: items.length,
    lastWeek: items.filter(item => new Date(item.at).getTime() >= weekAgo).length,
    lastLoginAt: lastLogin ? lastLogin.at : ""
  };
}

const pad = n => String(n).padStart(2, "0");

export function formatActivityTime(iso, now = new Date()) {
  const date = new Date(iso);

  if (Number.isNaN(date.getTime())) return "-";

  const diff = now.getTime() - date.getTime();
  const clock = `${pad(date.getHours())}.${pad(date.getMinutes())}`;

  if (diff < 60 * 1000) return "Baru saja";

  if (diff < 60 * 60 * 1000) {
    return `${Math.floor(diff / 60000)} menit lalu`;
  }

  const startOfDay = d =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

  const dayGap = Math.round(
    (startOfDay(now) - startOfDay(date)) / (24 * 60 * 60 * 1000)
  );

  if (dayGap === 0) return `Hari ini, ${clock}`;
  if (dayGap === 1) return `Kemarin, ${clock}`;

  try {
    return `${new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(date)}, ${clock}`;
  } catch {
    return `${date.toISOString().slice(0, 10)}, ${clock}`;
  }
}
