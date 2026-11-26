/* =====================================================
   ECOSORT - GAME DATA
   Data untuk mini game "Pilah Cepat":
   daftar tong, daftar sampah, dan penyimpanan rekor lokal.
===================================================== */

import { readLocal, writeLocal } from "../core/database.js";

/* -----------------------------------------------------
   TONG SAMPAH
   Kategori mengikuti klasifikasi EcoSort
   (Organik, Anorganik, Residu) ditambah B3 untuk limbah
   yang butuh jalur pengelolaan khusus.
----------------------------------------------------- */

export const BINS = [
  {
    id: "organik",
    label: "Organik",
    hint: "Sisa makanan & daun",
    emoji: "🌱"
  },
  {
    id: "anorganik",
    label: "Anorganik",
    hint: "Daur ulang, bersih",
    emoji: "♻️"
  },
  {
    id: "residu",
    label: "Residu",
    hint: "Kotor / sulit didaur",
    emoji: "🗑️"
  },
  {
    id: "b3",
    label: "B3",
    hint: "Berbahaya & khusus",
    emoji: "⚠️"
  }
];

export function binLabel(id) {
  return BINS.find(bin => bin.id === id)?.label || id;
}

/* -----------------------------------------------------
   DAFTAR SAMPAH
   Setiap item: nama, emoji, kategori benar, dan alasan
   singkat yang ditampilkan sebagai pembelajaran.
----------------------------------------------------- */

export const WASTE_ITEMS = [

  /* ---------- ORGANIK ---------- */

  { name: "Kulit pisang", emoji: "🍌", cat: "organik",
    why: "Sisa buah mudah terurai dan bisa dijadikan kompos." },
  { name: "Sisa nasi", emoji: "🍚", cat: "organik",
    why: "Sisa makanan adalah sampah organik yang dapat terurai." },
  { name: "Daun kering", emoji: "🍂", cat: "organik",
    why: "Daun adalah bahan hayati yang baik untuk kompos." },
  { name: "Ampas kopi", emoji: "☕", cat: "organik",
    why: "Ampas kopi bisa terurai dan sering dipakai sebagai campuran kompos." },
  { name: "Kulit jeruk", emoji: "🍊", cat: "organik",
    why: "Kulit buah termasuk sampah organik. Potong kecil agar lebih cepat terurai." },
  { name: "Sisa sayuran", emoji: "🥬", cat: "organik",
    why: "Sayuran sisa masakan mudah terurai dan cocok untuk kompos." },
  { name: "Kulit telur", emoji: "🥚", cat: "organik",
    why: "Cangkang telur berasal dari makhluk hidup dan dapat terurai." },
  { name: "Apel busuk", emoji: "🍎", cat: "organik",
    why: "Buah busuk tetap sampah organik dan bisa dikomposkan." },
  { name: "Tulang ikan", emoji: "🐟", cat: "organik",
    why: "Sisa lauk berbahan hayati termasuk organik." },
  { name: "Ranting kecil", emoji: "🌿", cat: "organik",
    why: "Ranting dan potongan tanaman adalah sampah organik kebun." },

  /* ---------- ANORGANIK (daur ulang, bersih) ---------- */

  { name: "Botol plastik bersih", emoji: "🧴", cat: "anorganik",
    why: "Plastik yang sudah dibilas bersih dapat didaur ulang." },
  { name: "Kaleng minuman", emoji: "🥫", cat: "anorganik",
    why: "Logam dapat didaur ulang berkali-kali bila dibilas bersih." },
  { name: "Kardus bersih", emoji: "📦", cat: "anorganik",
    why: "Kardus kering dan bersih bernilai tinggi untuk didaur ulang." },
  { name: "Koran bekas", emoji: "📰", cat: "anorganik",
    why: "Kertas kering dan bersih dapat didaur ulang." },
  { name: "Botol kaca", emoji: "🍾", cat: "anorganik",
    why: "Kaca dapat dilebur dan dipakai lagi. Pisahkan dari pecahan tajam." },
  { name: "Kertas HVS", emoji: "📄", cat: "anorganik",
    why: "Kertas bersih dan kering dapat didaur ulang." },
  { name: "Gelas plastik bersih", emoji: "🥤", cat: "anorganik",
    why: "Gelas plastik yang dibilas dapat dikumpulkan untuk didaur ulang." },
  { name: "Kaleng kemasan bersih", emoji: "🥫", cat: "anorganik",
    why: "Kaleng yang sudah dibilas termasuk anorganik daur ulang." },
  { name: "Majalah bekas", emoji: "📚", cat: "anorganik",
    why: "Kertas kering dan bersih dapat dikirim ke pengepul kertas." },

  /* ---------- RESIDU (kotor / sulit didaur ulang) ---------- */

  { name: "Tisu bekas", emoji: "🧻", cat: "residu",
    why: "Tisu bekas pakai kotor dan sulit didaur ulang, jadi masuk residu." },
  { name: "Puntung rokok", emoji: "🚬", cat: "residu",
    why: "Filternya sulit terurai dan tidak dapat didaur ulang." },
  { name: "Styrofoam bekas makanan", emoji: "🍱", cat: "residu",
    why: "Styrofoam berminyak sulit didaur ulang sehingga masuk residu." },
  { name: "Plastik kemasan berminyak", emoji: "🍟", cat: "residu",
    why: "Kemasan yang kotor atau berminyak tidak layak didaur ulang." },
  { name: "Masker bekas", emoji: "😷", cat: "residu",
    why: "Masker bekas pakai tercemar dan tidak dapat didaur ulang. Gunting talinya sebelum dibuang." },
  { name: "Sikat gigi bekas", emoji: "🪥", cat: "residu",
    why: "Bahan campuran membuatnya sulit didaur ulang." },
  { name: "Pecahan keramik", emoji: "🏺", cat: "residu",
    why: "Keramik tidak dapat didaur seperti kaca. Bungkus agar tidak melukai petugas." },
  { name: "Permen karet", emoji: "🍬", cat: "residu",
    why: "Permen karet lengket dan tidak dapat didaur ulang maupun dikomposkan." },
  { name: "Popok sekali pakai", emoji: "🧷", cat: "residu",
    why: "Popok bekas tercampur kotoran dan bahan sintetis, jadi masuk residu." },
  { name: "Sedotan bekas", emoji: "🥤", cat: "residu",
    why: "Sedotan kecil dan ringan umumnya lolos dari proses daur ulang." },

  /* ---------- B3 (limbah berbahaya & khusus) ---------- */

  { name: "Baterai bekas", emoji: "🔋", cat: "b3",
    why: "Baterai mengandung logam berbahaya. Serahkan ke titik pengumpulan B3." },
  { name: "Lampu neon", emoji: "💡", cat: "b3",
    why: "Lampu neon dan hemat energi mengandung merkuri, jadi termasuk B3." },
  { name: "Obat kedaluwarsa", emoji: "💊", cat: "b3",
    why: "Obat tidak boleh dibuang sembarangan karena mencemari lingkungan." },
  { name: "Kaleng cat", emoji: "🎨", cat: "b3",
    why: "Cat mengandung bahan kimia berbahaya dan perlu pengelolaan khusus." },
  { name: "Ponsel rusak", emoji: "📱", cat: "b3",
    why: "Limbah elektronik mengandung logam berat dan baterai, serahkan ke pengumpul e-waste." },
  { name: "Obat nyamuk semprot", emoji: "🧪", cat: "b3",
    why: "Kaleng aerosol dan pestisida termasuk bahan kimia berbahaya." },
  { name: "Termometer raksa", emoji: "🌡️", cat: "b3",
    why: "Raksa sangat beracun. Jangan dibuang bersama sampah biasa." },
  { name: "Jarum suntik", emoji: "💉", cat: "b3",
    why: "Benda tajam medis berisiko infeksi dan harus lewat jalur khusus." },
  { name: "Kabel charger rusak", emoji: "🔌", cat: "b3",
    why: "Perangkat elektronik rusak termasuk limbah elektronik (B3)." }

];

/* -----------------------------------------------------
   PENGATURAN MODE
----------------------------------------------------- */

export const MODES = {
  santai: {
    label: "Santai",
    description: "Lebih lambat, 5 nyawa",
    lives: 5,
    baseFall: 9,
    minFall: 4.2,
    levelStep: .5
  },
  normal: {
    label: "Normal",
    description: "Cepat, 3 nyawa",
    lives: 3,
    baseFall: 7,
    minFall: 2.6,
    levelStep: .55
  }
};

/* -----------------------------------------------------
   REKOR LOKAL (per akun, disimpan di perangkat ini)
----------------------------------------------------- */

const STORAGE_KEY = "game-sort-v1";

const EMPTY_STATS = {
  best: 0,
  games: 0,
  totalCorrect: 0,
  bestStreak: 0
};

function readAll() {
  try {
    const data = readLocal(STORAGE_KEY, {});
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}

export function getGameStats(email = "") {
  const all = readAll();
  const mine = all[String(email).toLowerCase()];
  const stats = { ...EMPTY_STATS, ...(mine || {}) };

  for (const key of Object.keys(EMPTY_STATS)) {
    if (!Number.isSafeInteger(stats[key]) || stats[key] < 0) {
      stats[key] = EMPTY_STATS[key];
    }
  }

  return stats;
}

export function saveGameResult(email = "", { score, correct, bestStreak }) {
  const key = String(email).toLowerCase();
  const all = readAll();
  const before = { ...EMPTY_STATS, ...(all[key] || {}) };

  const next = {
    best: Math.max(before.best, score),
    games: before.games + 1,
    totalCorrect: before.totalCorrect + correct,
    bestStreak: Math.max(before.bestStreak, bestStreak)
  };

  try {
    writeLocal(STORAGE_KEY, { ...all, [key]: next });
  } catch {
    // Penyimpanan penuh/diblokir: permainan tetap berjalan tanpa rekor.
  }

  return {
    stats: next,
    newRecord: score > before.best && score > 0
  };
}
