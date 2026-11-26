/* =====================================================
   ECOSORT - DATABASE MODULE
   Original source: src/App.tsx
   Migration: Pure JavaScript ES Modules
===================================================== */

// Berkas ini adalah "database" prototipe berbasis penyimpanan browser
// (localStorage dan sessionStorage). Isinya: konfigurasi kunci penyimpanan,
// validator, pembaca/penulis data, utilitas CSV, data awal (seed),
// riwayat klasifikasi, dan pengelolaan sesi.

/* =====================================================
   STORAGE CONFIGURATION
===================================================== */

// Awalan untuk semua kunci localStorage milik aplikasi ini, agar tidak
// bentrok dengan data aplikasi lain pada domain yang sama
export const STORAGE_PREFIX = "ecosort:";

// Daftar peran yang valid di aplikasi
export const ROLES = [
  "Super Admin",
  "Sub Admin",
  "User"
];

// Daftar nama halaman yang valid di aplikasi
export const PAGES = [
  "dashboard",
  "users",
  "activity",
  "waste",
  "guides",
  "dataset",
  "model",
  "classify",
  "history",
  "game",
  "map",
  "reports",
  "profile",
  "settings"
];

/* =====================================================
   ROLE VALIDATION
===================================================== */

// True jika nilai berupa teks dan termasuk dalam daftar peran
export function isRole(value) {
  return (
    typeof value === "string" &&
    ROLES.includes(value)
  );
}

/* =====================================================
   PAGE VALIDATION
===================================================== */

// True jika nilai berupa teks dan termasuk dalam daftar halaman
export function isPage(value) {
  return (
    typeof value === "string" &&
    PAGES.includes(value)
  );
}

/* =====================================================
   DATA ITEM VALIDATION
===================================================== */

// Memeriksa bahwa nilai adalah array item data yang bentuknya benar:
// setiap item harus objek dan memiliki field id, name, type, category,
// status, dan description yang semuanya berupa teks.
// Dipakai sebagai validator saat membaca data dari penyimpanan.
export function isDataItemArray(value) {
  return (
    Array.isArray(value) &&
    value.every((item) => {
      // Tolak null, undefined, atau nilai non-objek
      if (!item || typeof item !== "object") {
        return false;
      }

      const record = item;

      return [
        "id",
        "name",
        "type",
        "category",
        "status",
        "description"
      ].every(
        (field) =>
          typeof record[field] === "string"
      );
    })
  );
}

/* =====================================================
   ORIGINAL LOCAL STORAGE READER
===================================================== */

// Membaca data JSON dari localStorage dengan aman.
// - key      : nama kunci (awalan STORAGE_PREFIX ditambahkan otomatis)
// - fallback : nilai yang dikembalikan jika data tidak ada, rusak, atau
//              gagal validasi
// - validate : fungsi pemeriksa bentuk data (opsional)
// Jika data gagal validasi, salinan cadangannya disimpan sekali ke kunci
// "...:invalid-backup" agar data asli tidak hilang begitu saja.
export function readLocal(
  key,
  fallback,
  validate
) {
  const storageKey = `${STORAGE_PREFIX}${key}`;

  try {
    const value = window.localStorage.getItem(
      storageKey
    );

    // Tidak ada data tersimpan
    if (!value) {
      return fallback;
    }

    const parsed = JSON.parse(value);

    // Lolos validasi (atau tidak ada validator): kembalikan data
    if (!validate || validate(parsed)) {
      return parsed;
    }

    // Data tidak valid: simpan cadangan satu kali (tidak menimpa cadangan lama)
    const backupKey =
      `${storageKey}:invalid-backup`;

    if (
      !window.localStorage.getItem(backupKey)
    ) {
      window.localStorage.setItem(
        backupKey,
        value
      );
    }

    return fallback;

  } catch {
    // JSON rusak atau localStorage tidak dapat diakses
    return fallback;
  }
}

/* =====================================================
   ORIGINAL LOCAL STORAGE WRITER
===================================================== */

// Menyimpan nilai (diubah ke JSON) ke localStorage dengan awalan kunci.
// Tidak ada try/catch di sini: error (mis. penyimpanan penuh) akan dilempar
// ke pemanggil.
export function writeLocal(key, value) {
  window.localStorage.setItem(
    `${STORAGE_PREFIX}${key}`,
    JSON.stringify(value)
  );
}

/* =====================================================
   ORIGINAL CSV DOWNLOAD
===================================================== */

// Mengunduh teks sebagai file di browser.
// Caranya: bungkus isi menjadi Blob, buat tautan sementara, klik otomatis,
// lalu hapus tautan dan lepaskan URL agar memori tidak bocor.
export function downloadFile(
  filename,
  content,
  type = "text/csv"
) {
  const blob = new Blob(
    [content],
    {
      type: `${type};charset=utf-8`
    }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;

  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
}

/* =====================================================
   ORIGINAL CSV CONVERTER
===================================================== */

// Mengubah array objek menjadi teks CSV.
// Header diambil dari kunci objek pertama; setiap nilai dibungkus tanda
// kutip dan tanda kutip di dalamnya digandakan (aturan CSV standar).
// Array kosong menghasilkan string kosong.
export function toCsv(rows) {
  if (!rows.length) {
    return "";
  }

  const headers = Object.keys(rows[0]);

  // Pembungkus nilai CSV: "nilai" dengan " di dalamnya menjadi ""
  const escape = (value) =>
    `"${String(value).replace(/"/g, '""')}"`;

  return [
    headers.map(escape).join(","),
    ...rows.map((row) =>
      headers
        .map((header) => escape(row[header]))
        .join(",")
    )
  ].join("\n");
}

/* =====================================================
   ORIGINAL WASTE DATA
===================================================== */

// Data awal jenis sampah. Dipakai sebagai dasar seed untuk halaman
// "waste" dan "guides" (lihat seedForKind).
export const wasteRows = [
  {
    name: "Kulit pisang",
    type: "Sisa makanan",
    category: "Organik",
    material: "Bahan alami",
    status: "Aktif"
  },
  {
    name: "Botol air mineral",
    type: "Botol plastik",
    category: "Anorganik",
    material: "Plastik PET",
    status: "Aktif"
  },
  {
    name: "Daun kering",
    type: "Sampah kebun",
    category: "Organik",
    material: "Bahan alami",
    status: "Aktif"
  },
  {
    name: "Tisu bekas",
    type: "Produk kertas",
    category: "Residu",
    material: "Kertas terkontaminasi",
    status: "Aktif"
  },
  {
    name: "Toples kaca",
    type: "Wadah kaca",
    category: "Anorganik",
    material: "Kaca",
    status: "Nonaktif"
  }
];

/* =====================================================
   SINKRONISASI AKUN -> MANAJEMEN PENGGUNA
===================================================== */

// Akun login disimpan di "accounts" (dengan hash kata sandi), sedangkan
// halaman Manajemen Pengguna membaca "data-users". Fungsi di bawah menjaga
// keduanya selaras: akun baru otomatis muncul di daftar Super Admin.

const MANAGED_ROLES = ["User", "Sub Admin"];
const USERS_SYNCED_KEY = "data-users-synced";

function formatJoinedDate(value) {
  const date = value ? new Date(value) : new Date();
  const safe = Number.isNaN(date.getTime()) ? new Date() : date;

  return safe.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric"
  });
}

function buildManagedUser({ name, email, role, createdAt }, id) {
  return {
    id,
    name: String(name || "").trim(),
    email: String(email || "").trim(),
    type: role,
    category: role,
    status: "Aktif",
    description: `Akun ${role} EcoSort`,
    joined: formatJoinedDate(createdAt)
  };
}

// Menambahkan satu akun ke daftar pengguna bila emailnya belum ada.
// Mengembalikan true jika ditambahkan. Error penyimpanan dilempar ke pemanggil.
export function upsertManagedUser(account) {
  const email = String(account?.email || "").trim().toLowerCase();

  if (!email || !MANAGED_ROLES.includes(account?.role)) {
    return false;
  }

  const users = readLocal("data-users", userSeed, Array.isArray);

  if (users.some(user =>
    String(user?.email || "").trim().toLowerCase() === email
  )) {
    return false;
  }

  writeLocal("data-users", [
    buildManagedUser(account, `USR-${Date.now()}`),
    ...users
  ]);

  return true;
}

// Menyamakan nama di daftar Manajemen Pengguna dengan nama di profil.
export function updateManagedUserName(email, name) {
  const target = String(email || "").trim().toLowerCase();
  const clean = String(name || "").trim();

  if (!target || clean.length < 3) return false;

  const users = readLocal("data-users", userSeed, Array.isArray);
  let changed = false;

  const next = users.map(user => {
    if (
      String(user?.email || "").trim().toLowerCase() === target &&
      user.name !== clean
    ) {
      changed = true;
      return { ...user, name: clean };
    }

    return user;
  });

  if (changed) writeLocal("data-users", next);

  return changed;
}

// True jika pengguna dengan email ini berstatus "Nonaktif" di Manajemen
// Pengguna. Dipakai saat login dan saat memeriksa sesi, sehingga akun yang
// dinonaktifkan tidak bisa masuk (dan sesi yang sedang berjalan berakhir).
export function isManagedUserInactive(email) {
  const target = String(email || "").trim().toLowerCase();

  if (!target) return false;

  try {
    const users = readLocal("data-users", userSeed, Array.isArray);

    return users.some(user =>
      String(user?.email || "").trim().toLowerCase() === target &&
      user.status === "Nonaktif"
    );
  } catch {
    return false;
  }
}

// Pemindahan satu kali: akun yang sudah terdaftar sebelum sinkronisasi ada
// dimasukkan ke daftar pengguna. Setelah itu penanda disimpan, sehingga
// pengguna yang kemudian dihapus Super Admin tidak muncul lagi.
export function syncUsersFromAccounts() {
  try {
    if (readLocal(USERS_SYNCED_KEY, false)) {
      return;
    }

    const accounts = readLocal("accounts", [], Array.isArray);
    const users = readLocal("data-users", userSeed, Array.isArray);

    const known = new Set(users.map(user =>
      String(user?.email || "").trim().toLowerCase()
    ));

    const stamp = Date.now();
    const added = [];

    accounts.forEach(account => {
      const email = String(account?.email || "").trim().toLowerCase();

      if (
        !email ||
        known.has(email) ||
        !MANAGED_ROLES.includes(account?.role)
      ) {
        return;
      }

      known.add(email);
      added.push(
        buildManagedUser(account, `USR-${stamp}-${added.length + 1}`)
      );
    });

    if (added.length) {
      writeLocal("data-users", [...added.reverse(), ...users]);
    }

    writeLocal(USERS_SYNCED_KEY, true);
  } catch (error) {
    console.error("ECOSORT: Sinkronisasi akun gagal.", error);
  }
}

/* =====================================================
   ORIGINAL USER SEED
===================================================== */

// Data awal pengguna. Tiap baris berupa [nama, email, peran, status],
// lalu diubah menjadi objek item data lengkap lewat .map di bawah.
// Peran dipakai juga sebagai "type" dan "category" agar cocok dengan bentuk
// item data umum (lihat isDataItemArray).
// Tidak ada akun contoh: daftar pengguna dimulai kosong dan terisi dari akun
// yang benar-benar mendaftar (lihat upsertManagedUser). Akun Super Admin
// bawaan tidak ditampilkan di daftar ini.
export const userSeed = [];

/* =====================================================
   DATASET SEED (data berlabel untuk evaluasi model)

   Deskripsi ditulis seperti input pengguna pada halaman
   klasifikasi (bahan, kondisi, karakteristik), karena
   itulah bentuk masukan yang diproses classifier.
   Label diberikan berdasarkan aturan pemilahan umum,
   bukan disesuaikan dengan keluaran classifier.
===================================================== */

// Tiap baris berupa [nama, jenis, kategori, status, deskripsi].
// Kelompok data (dipisah baris kosong): Organik, Anorganik, B3, Residu,
// lalu dua contoh berstatus "Nonaktif" (label belum final).
// Perhatikan: kategori "B3" ada di dataset ini, sedangkan dashboard hanya
// menghitung Organik, Anorganik, dan Residu.
export const datasetSampleSeed = [
  ["Kulit pisang", "Sisa makanan", "Organik", "Aktif", "Kulit pisang sisa makanan, masih basah, dan tidak tercampur bahan kimia."],
  ["Ampas kopi", "Sisa minuman", "Organik", "Aktif", "Ampas kopi sisa seduhan yang sudah dingin dan mudah terurai menjadi kompos."],
  ["Daun kering", "Sampah kebun", "Organik", "Aktif", "Daun kering dan ranting kecil hasil menyapu halaman rumah."],
  ["Sisa sayuran", "Sisa makanan", "Organik", "Aktif", "Potongan sisa sayur dan kulit wortel dari dapur yang belum busuk."],
  ["Kulit jeruk", "Sisa buah", "Organik", "Aktif", "Kulit buah jeruk sisa makan siang, basah, dan bisa dijadikan kompos."],
  ["Ampas teh", "Sisa minuman", "Organik", "Aktif", "Ampas teh sisa seduhan pagi hari yang masih basah dan mudah terurai."],
  ["Sisa nasi", "Sisa makanan", "Organik", "Aktif", "Sisa makanan berupa nasi dan lauk yang tidak habis dan sudah basi."],
  ["Potongan rumput", "Sampah kebun", "Organik", "Aktif", "Rumput dan daun hasil pangkas taman yang masih segar dan mudah terurai."],

  ["Botol air mineral", "Botol plastik", "Anorganik", "Aktif", "Botol plastik PET bekas air mineral, sudah kosong, bersih, dan sudah dibilas."],
  ["Kaleng minuman", "Kaleng", "Anorganik", "Aktif", "Kaleng aluminium bekas minuman yang sudah kosong dan bersih."],
  ["Kardus bekas", "Kemasan kertas", "Anorganik", "Aktif", "Kardus bekas kemasan paket, masih kering dan tidak terkontaminasi."],
  ["Toples kaca", "Wadah kaca", "Anorganik", "Aktif", "Toples kaca bekas selai, kosong, dan sudah dibilas bersih."],
  ["Koran bekas", "Kertas", "Anorganik", "Aktif", "Koran bekas yang masih kering dan bersih, bisa digunakan kembali."],
  ["Botol sirup", "Botol kaca", "Anorganik", "Aktif", "Botol kaca bekas sirup yang sudah kosong dan dicuci."],
  ["Kaleng sarden", "Kaleng", "Anorganik", "Aktif", "Kaleng logam bekas sarden yang sudah kosong dan dibilas."],
  ["Galon air", "Wadah plastik", "Anorganik", "Aktif", "Galon plastik HDPE bekas air minum, bersih dan masih bisa digunakan kembali."],

  ["Baterai bekas", "Limbah elektronik", "B3", "Aktif", "Baterai bekas remote televisi yang sudah habis dayanya."],
  ["Lampu LED rusak", "Limbah elektronik", "B3", "Aktif", "Lampu LED rumah tangga yang sudah mati dan tidak dipakai lagi."],
  ["Sisa cat tembok", "Bahan kimia", "B3", "Aktif", "Sisa cat tembok dalam kaleng yang sudah mengering sebagian."],
  ["Obat kedaluwarsa", "Limbah medis", "B3", "Aktif", "Obat tablet dan sirup kedaluwarsa dari kotak obat keluarga."],
  ["Jarum suntik", "Benda tajam", "B3", "Aktif", "Jarum suntik bekas pemakaian di rumah, ujungnya masih terbuka."],
  ["Botol pestisida", "Bahan kimia", "B3", "Aktif", "Botol pestisida semprot tanaman yang masih berisi sisa cairan."],
  ["Ponsel rusak", "Limbah elektronik", "B3", "Aktif", "Ponsel lama yang rusak dan tidak bisa menyala lagi."],
  ["Aki motor", "Limbah kendaraan", "B3", "Aktif", "Aki motor bekas yang sudah tidak berfungsi dan cairannya mulai bocor."],

  ["Tisu bekas", "Produk kertas", "Residu", "Aktif", "Tisu bekas pakai yang kotor terkena makanan dan tidak bisa didaur ulang."],
  ["Popok bayi", "Produk higienis", "Residu", "Aktif", "Popok bayi sekali pakai yang sudah terpakai."],
  ["Puntung rokok", "Sisa rokok", "Residu", "Aktif", "Puntung rokok sisa merokok yang sudah padam."],
  ["Styrofoam", "Kemasan", "Residu", "Aktif", "Styrofoam bekas kotak makanan dengan sisa minyak menempel."],
  ["Sachet kopi", "Kemasan", "Residu", "Aktif", "Sachet kopi instan bekas, kemasan multilapis yang sulit didaur ulang."],
  ["Pembalut bekas", "Produk higienis", "Residu", "Aktif", "Pembalut bekas pakai yang sudah dibungkus plastik kantong."],
  ["Masker sekali pakai", "Produk higienis", "Residu", "Aktif", "Masker sekali pakai bekas yang sudah kotor dan tidak bisa dibersihkan."],
  ["Kertas minyak", "Kemasan", "Residu", "Aktif", "Kertas minyak bekas bungkus gorengan, berminyak dan tidak bisa dibersihkan."],

  ["Kain perca", "Tekstil", "Residu", "Nonaktif", "Potongan kain perca bekas jahitan, kategori belum dipastikan."],
  ["Kantong belanja", "Kemasan", "Anorganik", "Nonaktif", "Kantong belanja bekas, menunggu peninjauan label."]
].map(
  // Ubah tiap baris menjadi objek dengan id berurutan: DT-001, DT-002, dst.
  ([name, type, category, status, description], index) => ({
    id: `DT-${String(index + 1).padStart(3, "0")}`,
    name,
    type,
    category,
    status,
    description
  })
);

/* =====================================================
   ORIGINAL DATA SEED GENERATOR
===================================================== */

// Mengembalikan data awal sesuai jenis halaman:
// - "users"   -> userSeed
// - "dataset" -> datasetSampleSeed
// - lainnya ("waste" atau "guides") -> dibangun dari wasteRows
export function seedForKind(kind) {
  if (kind === "users") {
    return userSeed;
  }

  if (kind === "dataset") {
    return datasetSampleSeed;
  }

  // Nama panduan, urutannya sejajar dengan baris pada wasteRows
  const guideNames = [
    "Cara membuat kompos",
    "Daur ulang botol PET",
    "Mengelola daun kering",
    "Penanganan tisu bekas",
    "Memilah wadah kaca"
  ];

  // Id berurutan: ES-001, ES-002, dst. Untuk "guides", nama dan deskripsi
  // berupa panduan; untuk "waste", nama sampah dan material utama.
  return wasteRows.map((row, index) => ({
    id: `ES-${String(index + 1).padStart(3, "0")}`,
    name:
      kind === "guides"
        ? guideNames[index]
        : row.name,
    type: row.type,
    category: row.category,
    status: row.status,
    description:
      kind === "guides"
        ? `Panduan praktis untuk ${row.name.toLowerCase()}.`
        : `Material utama: ${row.material}.`
  }));
}

/* =====================================================
   ORIGINAL HISTORY STORAGE
===================================================== */

/* Riwayat milik user: record lama tanpa ownerEmail tetap terlihat (kompatibilitas). */
// Memeriksa apakah sebuah catatan riwayat milik email tertentu.
// Catatan tanpa ownerEmail dianggap milik semua orang (data lama).
// Perbandingan email tidak membedakan huruf besar/kecil dan spasi tepi.
export function isHistoryOwnedBy(record, email) {
  const owner = String(record?.ownerEmail || "").trim().toLowerCase();
  return !owner || owner === String(email || "").trim().toLowerCase();
}

// Mengambil seluruh riwayat klasifikasi (semua pengguna; penyaringan
// per pemilik dilakukan di pemanggil dengan isHistoryOwnedBy)
export function getHistory() {
  return readLocal("history-v2", []);
}

// Menyimpan seluruh daftar riwayat klasifikasi
export function saveHistory(records) {
  writeLocal("history-v2", records);
}

/* =====================================================
   ORIGINAL DATA COLLECTION ACCESS
===================================================== */

// Mengambil koleksi data berdasarkan jenis. Jika belum ada atau bentuknya
// tidak valid, dipakai data awal dari seedForKind (belum otomatis disimpan).
export function getData(kind) {
  return readLocal(
    kind,
    seedForKind(kind),
    isDataItemArray
  );
}

// Menyimpan koleksi data berdasarkan jenis
export function saveData(kind, data) {
  writeLocal(kind, data);
}

/* =====================================================
   SESSION STORAGE
   Original session key:
   ecosort:session
===================================================== */

// Sesi sementara: disimpan di sessionStorage, hilang saat tab/browser ditutup.
// Mengembalikan null jika tidak ada atau datanya tidak bisa dibaca.
export function getTemporarySession() {
  try {
    const value =
      window.sessionStorage.getItem(
        "ecosort:session"
      );

    return value ? JSON.parse(value) : null;

  } catch {
    return null;
  }
}

// Menyimpan sesi sementara
export function saveTemporarySession(session) {
  window.sessionStorage.setItem(
    "ecosort:session",
    JSON.stringify(session)
  );
}

// Menghapus sesi sementara
export function removeTemporarySession() {
  window.sessionStorage.removeItem(
    "ecosort:session"
  );
}

/* =====================================================
   PERMANENT SESSION
===================================================== */

// Sesi persisten ("ingat saya"): disimpan di localStorage dengan kunci
// "ecosort:session", sehingga bertahan setelah browser ditutup
export function getPersistentSession() {
  return readLocal("session", null);
}

// Menyimpan sesi persisten
export function savePersistentSession(session) {
  writeLocal("session", session);
}

// Menghapus sesi persisten
export function removePersistentSession() {
  window.localStorage.removeItem(
    `${STORAGE_PREFIX}session`
  );
}

/* =====================================================
   CLEAR LOCAL PROTOTYPE DATA
===================================================== */

// Key (tanpa awalan "ecosort:") yang TIDAK ikut terhapus saat data lokal
// dibersihkan, karena merupakan data akun pengguna:
// - accounts          : akun terdaftar (email, peran, hash kata sandi)
// - session           : sesi "ingat saya", agar pengguna tidak keluar sendiri
// - data-users        : daftar pengguna pada Manajemen Pengguna
// - prototype-profile, profile, profile-owner : profil akun
// - activity-log-v1   : catatan aktivitas; hanya milik User yang dipangkas
//                       (lihat pruneNonAdminActivities di activity.js)
// Salinan cadangan data rusak ("<key>:invalid-backup") ikut dipertahankan.
export const ACCOUNT_STORAGE_KEYS = [
  "accounts",
  "session",
  "data-users",
  "data-users-synced",
  "accounts-purge-v1",
  "prototype-profile",
  "profile",
  "profile-owner",
  "activity-log-v1"
];

function isAccountKey(storageKey) {
  return ACCOUNT_STORAGE_KEYS.some(key => {
    const full = `${STORAGE_PREFIX}${key}`;

    return storageKey === full || storageKey.startsWith(`${full}:`);
  });
}

// Menghapus data prototipe di localStorage (kunci berawalan "ecosort:")
// KECUALI data akun pada ACCOUNT_STORAGE_KEYS. Tidak menyentuh
// sessionStorage. Mengembalikan jumlah kunci yang dihapus.
export function clearPrototypeData() {
  const targets = Object.keys(window.localStorage).filter(
    key => key.startsWith(STORAGE_PREFIX) && !isAccountKey(key)
  );

  targets.forEach(key => window.localStorage.removeItem(key));

  return targets.length;
}

/* =====================================================
   PEMBERSIHAN AKUN (SATU KALI)
===================================================== */

// Menghapus semua akun terdaftar dan daftar pengguna, kecuali Super Admin.
// Berjalan satu kali per browser (ditandai "accounts-purge-v1"), lalu tidak
// menyentuh data lagi. Akun Super Admin bawaan tidak tersimpan di "accounts"
// sehingga tetap bisa login. Bagian ini boleh dihapus setelah dijalankan.
const PURGE_KEY = "accounts-purge-v1";
const SUPER_ADMIN_EMAIL = "superadmin@ecosort.id";

function isSuperAdminAccount(account) {
  return (
    account?.role === "Super Admin" ||
    String(account?.email || "").trim().toLowerCase() === SUPER_ADMIN_EMAIL
  );
}

export function purgeNonSuperAdminAccounts() {
  try {
    if (readLocal(PURGE_KEY, false)) {
      return;
    }

    // Akun terdaftar: hanya Super Admin (jika ada) yang dipertahankan
    const accounts = readLocal("accounts", [], Array.isArray);
    writeLocal("accounts", accounts.filter(isSuperAdminAccount));

    // Daftar Manajemen Pengguna dikosongkan
    writeLocal("data-users", []);
    writeLocal("data-users-synced", true);

    // Profil sisa pendaftaran / milik akun lain
    window.localStorage.removeItem(`${STORAGE_PREFIX}prototype-profile`);

    const owner = String(readLocal("profile-owner", "") || "")
      .trim()
      .toLowerCase();

    if (owner && owner !== SUPER_ADMIN_EMAIL) {
      window.localStorage.removeItem(`${STORAGE_PREFIX}profile`);
      window.localStorage.removeItem(`${STORAGE_PREFIX}profile-owner`);
    }

    // Sesi login milik akun yang sudah dihapus
    const persistent = getPersistentSession();
    if (persistent && persistent.role !== "Super Admin") {
      removePersistentSession();
    }

    const temporary = getTemporarySession();
    if (temporary && temporary.role !== "Super Admin") {
      removeTemporarySession();
    }

    writeLocal(PURGE_KEY, true);
  } catch (error) {
    console.error("ECOSORT: Pembersihan akun gagal.", error);
  }
}

if (typeof window !== "undefined") {
  purgeNonSuperAdminAccounts();
}
