/* =====================================================
   ECOSORT - DASHBOARD MODULE
   Source: src/App.tsx

   Original components:
   - AdminDashboard
   - UserDashboard
   - StatCard
   - BarChart
   - Donut
   - ActivityList
   - HistoryList

   Migration: Pure JavaScript
===================================================== */

// Berkas ini membangun HTML (string) untuk dashboard Admin/Sub Admin dan
// dashboard User. Semua fungsi render mengembalikan string HTML yang nantinya
// disisipkan ke halaman (misalnya lewat innerHTML).


// Fungsi pembuat ikon
import { icon } from "../core/icons.js";
// Fungsi pembuat tombol dan lencana (badge) dalam bentuk string HTML
import { button, badge } from "../core/components.js";
// Pembaca penyimpanan lokal dan pemeriksa kepemilikan riwayat
import { readLocal, isHistoryOwnedBy } from "../core/database.js";
// Pengambil sesi pengguna yang sedang login
import { getActiveSession } from "./auth.js?v=20261117-identity-refresh-2";
// Rekor mini game untuk kartu promo di dashboard User
import { getGameStats } from "../modules/game-data.js";

/* =====================================================
   HTML ESCAPE
===================================================== */

// Mengamankan teks sebelum disisipkan ke HTML dengan mengganti karakter
// khusus (& < > " ') menjadi entitas HTML. Ini mencegah injeksi HTML/XSS
// dari data yang berasal dari pengguna.
function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

/* =====================================================
   PAGE TITLE
   Original component: PageTitle
===================================================== */

// Membuat judul halaman: eyebrow (teks kecil di atas, opsional), judul,
// deskripsi, dan area tombol aksi (opsional).
// Catatan: "action" tidak di-escape karena berisi HTML dari fungsi tombol.
function pageTitle({
  eyebrow,
  title,
  description,
  action = ""
}) {
  return `
    <div class="page-title">
      <div>
        ${eyebrow ? `<span>${escapeHTML(eyebrow)}</span>` : ""}
        <h1>${escapeHTML(title)}</h1>
        <p>${escapeHTML(description)}</p>
      </div>
      ${action ? `<div class="page-title-actions">${action}</div>` : ""}
    </div>
  `;
}

/* =====================================================
   PANEL HEAD
   Original component: PanelHead
===================================================== */

// Membuat kepala panel: judul, subjudul (opsional), dan aksi di sisi kanan.
function panelHead({
  title,
  subtitle,
  action = ""
}) {
  return `
    <div class="panel-head">
      <div>
        <h3>${escapeHTML(title)}</h3>
        ${subtitle ? `<p>${escapeHTML(subtitle)}</p>` : ""}
      </div>
      ${action}
    </div>
  `;
}

/* =====================================================
   STAT CARD
   Original component: StatCard
===================================================== */

// Membuat kartu statistik: ikon berwarna (tone), judul, nilai utama,
// dan perubahan dibanding bulan lalu.
function statCard({
  title,
  value,
  change,
  iconName,
  tone = "green"
}) {
  return `
    <div class="stat-card">
      <div class="stat-icon ${escapeHTML(tone)}">
        ${icon(iconName)}
      </div>

      <div class="stat-title">
        ${escapeHTML(title)}
      </div>

      <div class="stat-value">
        ${escapeHTML(value)}
      </div>

      <div class="stat-change">
        <span>↗ ${escapeHTML(change)}</span> dari bulan lalu
      </div>
    </div>
  `;
}

/* =====================================================
   BAR CHART
   Original component: BarChart
===================================================== */

// Membuat placeholder diagram batang; data aktual dimuat dari API setelah render.
function barChart() {
  const vals = Array(7).fill(null);
  const days = Array(7).fill("—");
  const ticks = Array(5).fill("—");

  return `
    <div class="bar-chart">

      <div class="y-labels">
        ${ticks.map(value => `<span>${value}</span>`).join("")}
      </div>

      <div class="bars">
        ${vals.map((value, index) => `
          <div class="bar-col">
            <div
              class="bar"
              style="height: ${value || 0}%"
            >
              <span>${value === null ? "—" : value}</span>
            </div>

            <small>${days[index]}</small>
          </div>
        `).join("")}
      </div>

    </div>
  `;
}

/* =====================================================
   DONUT CHART
   Original component: Donut
===================================================== */

// Membuat placeholder diagram donat; angka dan distribusi diperbarui dari API.
function donut() {
  return `
    <div class="donut">
      <div>
        <b>—</b>
        <span>Total</span>
      </div>
    </div>
  `;
}

/* =====================================================
   CATEGORY LEGEND
   Original JSX preserved
===================================================== */

// Membuat legenda kategori yang persentasenya diisi dari API.
function categoryLegend() {
  return `
    <div class="legend">

      <span data-category="Organik">
        <i class="org"></i>
        Organik
        <b>—</b>
      </span>

      <span data-category="Anorganik">
        <i class="anorg"></i>
        Anorganik
        <b>—</b>
      </span>

      <span data-category="Residu">
        <i class="res"></i>
        Residu
        <b>—</b>
      </span>

      <span data-category="B3" hidden>
        <i style="background:#ef4444"></i>
        B3
        <b>—</b>
      </span>

    </div>
  `;
}

/* =====================================================
   ACTIVITY LIST
   Original component: ActivityList
===================================================== */

// Membuat placeholder daftar aktivitas terbaru hingga data API tiba.
function activityList() {
  return `
    <div class="activity-list">
      <div class="dashboard-history-empty">Memuat aktivitas...</div>
    </div>
  `;
}


/* =====================================================
   USER DASHBOARD - DYNAMIC HISTORY
===================================================== */

// Mengambil riwayat klasifikasi milik pengguna yang sedang login.
// Data yang rusak atau bukan milik pengguna ini disaring keluar.
function getHistoryRecords(serverRecords = null) {
  const records = Array.isArray(serverRecords)
    ? serverRecords
    : readLocal("history-v2", []);

  // Jika data bukan array, anggap kosong
  if (!Array.isArray(records)) {
    return [];
  }

  const email = getActiveSession()?.email;

  // Simpan hanya catatan yang: berupa objek, milik pengguna ini,
  // dan memiliki kategori berupa teks yang tidak kosong
  return records.filter(record =>
    record &&
    typeof record === "object" &&
    !Array.isArray(record) &&
    isHistoryOwnedBy(record, email) &&
    typeof record.category === "string" &&
    record.category.trim() !== ""
  );
}

// Menentukan waktu (timestamp, ms) sebuah catatan dengan urutan prioritas:
// 1) field timestamp, 2) field created_at / updated_at, 3) field date.
// Tidak menggunakan id sebagai timestamp karena id database adalah nomor
// baris, bukan waktu klasifikasi.
function getRecordTimestamp(record) {
  const directTimestamp = Number(record.timestamp);
  if (Number.isFinite(directTimestamp) && directTimestamp > 1e12) {
    return directTimestamp;
  }

  const isoCandidates = [
    record.created_at,
    record.updated_at,
    record.date,
    record.createdAt,
    record.updatedAt
  ];

  for (const value of isoCandidates) {
    if (typeof value !== "string" || !value.trim()) continue;

    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  const numericId = Number(record.id);
  if (Number.isFinite(numericId) && numericId > 1e12) {
    return numericId;
  }

  return 0;
}

// Menghitung statistik dashboard User: total klasifikasi, kategori
// terfavorit, dan jumlah klasifikasi pada bulan berjalan.
function getUserDashboardStats(records) {
  // Penghitung per kategori yang dikenal
  const categories = {
    Organik: 0,
    Anorganik: 0,
    B3: 0,
    Residu: 0
  };

  records.forEach(record => {
    const category = record.category.trim();

    // Hanya hitung kategori yang ada di daftar di atas
    if (Object.prototype.hasOwnProperty.call(
      categories,
      category
    )) {
      categories[category]++;
    }
  });

  // Cari kategori dengan hitungan tertinggi.
  // Jika seri, kategori yang lebih dulu dalam daftar yang dipilih.
  let favoriteCategory = "Belum ada";
  let highestCount = 0;

  Object.entries(categories).forEach(([name, count]) => {
    if (count > highestCount) {
      highestCount = count;
      favoriteCategory = name;
    }
  });

  const now = new Date();

  // Hitung catatan yang bulan dan tahunnya sama dengan sekarang
  const thisMonth = records.filter(record => {
    const timestamp = getRecordTimestamp(record);

    if (!timestamp) return false;

    const date = new Date(timestamp);

    return (
      date.getMonth() === now.getMonth() &&
      date.getFullYear() === now.getFullYear()
    );
  }).length;

  return {
    total: records.length,
    favoriteCategory,
    thisMonth
  };
}

/* =====================================================
   HISTORY LIST
   Original component: HistoryList

   Original storage key:
   history-v2
===================================================== */


// Membuat daftar riwayat klasifikasi.
// - compact = true menampilkan 3 item, false menampilkan 5 item
// - sourceRecords opsional; jika kosong, data dibaca dari penyimpanan lokal
function historyList(compact = false, sourceRecords = null) {

  const records = Array.isArray(sourceRecords)
    ? sourceRecords
    : getHistoryRecords();

  // Urutkan dari yang terbaru (salinan array, sehingga data asli tidak berubah)
  const sortedRecords = [...records].sort(
    (a, b) =>
      getRecordTimestamp(b) - getRecordTimestamp(a)
  );

  // Ambil sebagian saja sesuai mode tampilan
  const visibleRecords = sortedRecords.slice(
    0,
    compact ? 3 : 5
  );

  return `
    <div class="history-list">

      ${visibleRecords.map(record => {

    // Kelas warna ikon berdasarkan tone catatan
    const toneClass =
      record.tone === "blue"
        ? "c1"
        : record.tone === "gray"
          ? "c2"
          : "";

    // Nama cadangan jika catatan tidak punya nama
    const name = record.name || "Sampah tanpa nama";

    // Gunakan tanggal tersimpan; jika tidak ada, format dari timestamp
    // (locale Indonesia), dan jika itu pun tidak ada, tampilkan teks cadangan
    const date = record.date ||
      (
        getRecordTimestamp(record)
          ? new Intl.DateTimeFormat("id-ID", {
            dateStyle: "medium",
            timeStyle: "short"
          }).format(getRecordTimestamp(record))
          : "Tanggal tidak tersedia"
      );

    return `
          <div>

            <span class="history-symbol ${toneClass}">
              ${icon(record.icon || "classify", 18)}
            </span>

            <p>
              <b>${escapeHTML(name)}</b>
              <small>${escapeHTML(date)}</small>
            </p>

            ${badge(
      escapeHTML(record.category),
      record.tone || "green"
    )}

            ${icon("chevron", 15)}

          </div>
        `;
  }).join("")}

      ${visibleRecords.length === 0
      ? `
          <div class="dashboard-history-empty">
            Belum ada hasil klasifikasi.
            Mulai klasifikasi sampah pertamamu!
          </div>
        `
      : ""
    }

    </div>
  `;
}

/* =====================================================
   ADMIN DASHBOARD
   Original component: AdminDashboard
===================================================== */

// Nama sapaan berasal dari sesi server pengguna yang sedang login.
function getAdminDisplayName(session) {
  return String(session?.name || "").trim();
}

// Merender dashboard untuk peran admin.
// role === "Sub Admin" menampilkan versi Sub Admin; selain itu versi Super Admin.
// Ringkasan Sub Admin dimuat dari API; tampilan Super Admin lama tetap.
export function renderAdminDashboard(role, identity = getActiveSession()) {

  const sub = role === "Sub Admin";

  // Tombol aksi di judul halaman; atribut data-page dipakai untuk navigasi
  const action = button(
    sub ? "Tambah data sampah" : "Impor dataset",
    {
      iconName: "plus",
      attributes: `data-page="${sub ? "waste" : "dataset"}"`
    }
  );

  // Daftar kartu statistik, isinya berbeda untuk Sub Admin dan Super Admin
  const stats = [
    {
      title: sub ? "Total Data Sampah" : "Total Pengguna",
      value: "—",
      change: "Memuat...",
      iconName: sub ? "waste" : "users",
      tone: "green"
    },
    {
      title: sub ? "Panduan Aktif" : "Total Data Sampah",
      value: "—",
      change: "Memuat...",
      iconName: sub ? "guides" : "waste",
      tone: "blue"
    },
    {
      title: sub ? "Perlu Ditinjau" : "Total Dataset",
      value: "—",
      change: "Memuat...",
      iconName: "dataset",
      tone: "yellow"
    },
    {
      title: sub ? "Konten Diperbarui" : "Total Klasifikasi",
      value: "—",
      change: "Memuat...",
      iconName: sub ? "edit" : "classify",
      tone: "purple"
    }
  ];

  if (sub) {
    window.setTimeout(() => {
      loadSubAdminDashboard().catch(showSubAdminDashboardError);
    }, 0);
  } else {
    window.setTimeout(() => {
      loadSuperAdminDashboard().catch(showSuperAdminDashboardError);
    }, 0);
  }

  return `

    ${pageTitle({
    eyebrow: "RINGKASAN HARI INI",

    title: `Selamat datang, ${getAdminDisplayName(identity)}`,

    description: sub
      ? "Kelola informasi sampah dan panduan agar selalu relevan."
      : "Pantau aktivitas dan performa sistem EcoSort hari ini.",

    action
  })}

    <div class="stats-grid">

      ${stats.map(stat => statCard({
    ...stat
  })).join("")}

    </div>

    <div class="dashboard-grid">

      <div class="panel chart-panel">

        ${panelHead({
    title: sub
      ? "Aktivitas konten"
      : "Tren klasifikasi",

    subtitle: sub
      ? "Pembaruan dalam 7 hari terakhir"
      : "Jumlah klasifikasi dalam 7 hari terakhir"
  })}

        ${barChart()}

      </div>

      <div class="panel distribution">

        ${panelHead({
    title: "Distribusi kategori",
    subtitle: "Berdasarkan hasil klasifikasi"
  })}

        ${donut()}

        ${categoryLegend()}

      </div>

    </div>

    <div class="panel recent">

      ${panelHead({
    title: sub
      ? "Pembaruan terbaru"
      : "Aktivitas terbaru",

    subtitle: "Data dan aktivitas terkini",

    action: `
          <button
            class="text-button"
            data-page="${sub ? "waste" : "reports"}"
          >
            Lihat semua ${icon("arrow", 15)}
          </button>
        `
  })}

      ${activityList()}

    </div>

  `;
}

const SUBADMIN_CLASSIFICATION_CATEGORIES = [
  { name: "Organik", color: "#22c55e" },
  { name: "Anorganik", color: "#3b82f6" },
  { name: "B3", color: "#ef4444" },
  { name: "Residu", color: "#94a3b8" }
];

function readDashboardCount(value) {
  if (
    value === null ||
    value === undefined ||
    (typeof value === "string" && value.trim() === "") ||
    (typeof value !== "number" && typeof value !== "string")
  ) {
    return null;
  }

  const count = Number(value);
  return Number.isSafeInteger(count) && count >= 0 ? count : null;
}

function updateSubAdminClassificationChart(classifications) {
  const categoryData = classifications?.categories || {};
  const counts = SUBADMIN_CLASSIFICATION_CATEGORIES.map(({ name }) => {
    const count = readDashboardCount(categoryData[name]);
    if (categoryData[name] !== undefined && count === null) {
      console.error(`ECOSORT: Jumlah kategori ${name} tidak valid.`);
    }
    return count ?? 0;
  });
  const total = counts.reduce((sum, count) => sum + count, 0);
  const reportedTotal = readDashboardCount(classifications?.total);
  if (reportedTotal !== null && reportedTotal !== total) {
    console.error("ECOSORT: Total klasifikasi tidak cocok dengan jumlah kategori.");
  }

  const donutElement = document.querySelector(".donut");
  const donutTotal = donutElement?.querySelector("b");
  if (donutTotal) donutTotal.textContent = total.toLocaleString("id-ID");
  if (donutElement) {
    let position = 0;
    const segments = SUBADMIN_CLASSIFICATION_CATEGORIES.map(
      ({ color }, index) => {
        const start = position;
        position += total ? (counts[index] / total) * 100 : 0;
        return `${color} ${start}% ${position}%`;
      }
    );
    donutElement.style.background = total
      ? `conic-gradient(${segments.join(", ")})`
      : "conic-gradient(#e2e8f0 0% 100%)";
  }

  const exactPercentages = counts.map(count =>
    total ? (count / total) * 100 : 0
  );
  const percentages = exactPercentages.map(Math.floor);
  if (total > 0) {
    const remaining = 100 - percentages.reduce((sum, value) => sum + value, 0);
    const order = exactPercentages
      .map((value, index) => ({
        index,
        fraction: value - Math.floor(value)
      }))
      .sort((left, right) =>
        right.fraction - left.fraction || left.index - right.index
      );
    for (let index = 0; index < remaining; index += 1) {
      percentages[order[index].index] += 1;
    }
  }

  SUBADMIN_CLASSIFICATION_CATEGORIES.forEach(({ name }, index) => {
    const entry = document.querySelector(`.legend [data-category="${name}"]`);
    if (!entry) return;
    entry.hidden = name === "B3" && counts[index] === 0;
    const percent = entry.querySelector("b");
    if (percent) percent.textContent = `${percentages[index]}%`;
  });
}

function updateSubAdminDashboard(data) {
  const cards = document.querySelectorAll(".stats-grid .stat-card");
  const statValues = [
    data.stats.totalWasteTypes,
    data.stats.activeGuides,
    data.stats.pendingReview,
    data.stats.recentContentUpdates
  ];
  const statNotes = [
    "tersimpan di MySQL",
    "berstatus Aktif",
    "sumber data belum tersedia",
    "pembaruan 7 hari"
  ];

  cards.forEach((card, index) => {
    const value = card.querySelector(".stat-value");
    const change = card.querySelector(".stat-change");
    const indicator = change?.querySelector("span");
    if (value) {
      const count = readDashboardCount(statValues[index]);
      if (count === null && !(index === 2 && statValues[index] === null)) {
        console.error(`ECOSORT: Nilai statistik dashboard ke-${index + 1} tidak valid.`);
      }
      value.textContent = count === null
        ? "—"
        : count.toLocaleString("id-ID");
    }
    if (indicator) indicator.textContent = "↗";
    if (indicator?.nextSibling?.nodeType === Node.TEXT_NODE) {
      indicator.nextSibling.textContent = ` ${statNotes[index]}`;
    }
  });

  const activityByDay = Array.isArray(data.activityByDay)
    ? data.activityByDay
    : [];
  const activityCounts = activityByDay.map((day, index) => {
    const count = readDashboardCount(day?.count);
    if (count === null) {
      console.error(`ECOSORT: Jumlah aktivitas hari ke-${index + 1} tidak valid.`);
    }
    return count ?? 0;
  });
  const maxCount = Math.max(0, ...activityCounts);
  const ticks = maxCount
    ? [
        maxCount,
        Math.ceil(maxCount * 0.75),
        Math.ceil(maxCount * 0.5),
        Math.ceil(maxCount * 0.25),
        0
      ]
    : [0, 0, 0, 0, 0];
  document.querySelectorAll(".bar-chart .y-labels span").forEach((label, index) => {
    label.textContent = String(ticks[index] ?? 0);
  });

  const bars = document.querySelectorAll(".bar-chart .bar-col");
  bars.forEach((column, index) => {
    const day = activityByDay[index];
    if (!day) return;
    const bar = column.querySelector(".bar");
    const value = bar?.querySelector("span");
    const label = column.querySelector("small");
    const count = activityCounts[index] ?? 0;
    if (bar) bar.style.height = `${count === 0 ? 0 : (count / maxCount) * 100}%`;
    if (value) value.textContent = String(count);
    if (label) {
      const date = new Date(`${day.date}T12:00:00`);
      label.textContent = Number.isNaN(date.getTime())
        ? "—"
        : new Intl.DateTimeFormat("id-ID", { weekday: "short" }).format(date);
    }
  });

  updateSubAdminClassificationChart(data.classifications);

  const activityRoot = document.querySelector(".activity-list");
  if (activityRoot) {
    const contentActivities = Array.isArray(data.recentActivities)
      ? data.recentActivities
      : [];
    const classificationActivities = Array.isArray(data.recentClassifications)
      ? data.recentClassifications.map(record => ({
          title: "Klasifikasi pengguna",
          detail: `${record.user_name || "Pengguna"}: ${record.name || "Sampah"} → ${record.category || "Kategori tidak tersedia"}`,
          activity_type: "classification",
          activity_at: record.created_at
        }))
      : [];
    const activities = [...contentActivities, ...classificationActivities]
      .sort((a, b) => {
        const timeA = Date.parse(String(a.activity_at || "").replace(" ", "T")) || 0;
        const timeB = Date.parse(String(b.activity_at || "").replace(" ", "T")) || 0;
        return timeB - timeA;
      })
      .slice(0, 3);
    activityRoot.innerHTML = activities.length
      ? activities.map((activity, index) => {
          const date = new Date(String(activity.activity_at || "").replace(" ", "T"));
          const timestamp = Number.isNaN(date.getTime())
            ? "Waktu tidak tersedia"
            : new Intl.DateTimeFormat("id-ID", {
                dateStyle: "medium",
                timeStyle: "short"
              }).format(date);
          const iconName = activity.activity_type === "classification"
            ? "classify"
            : index === 0 ? "waste" : index === 1 ? "dataset" : "model";
          return `
            <div>
              <span class="activity-icon a${index}">${icon(iconName, 18)}</span>
              <p>
                <b>${escapeHTML(activity.detail || activity.title || "Aktivitas konten")}</b>
                <small>${escapeHTML(activity.title || "Aktivitas konten")}</small>
              </p>
              <time>${escapeHTML(timestamp)}</time>
              ${icon("chevron", 15)}
            </div>
          `;
        }).join("")
      : '<div class="dashboard-history-empty">Belum ada pembaruan konten atau klasifikasi pengguna.</div>';
  }
}

async function loadSubAdminDashboard() {
  const response = await fetch(
    new URL("../../api/subadmin-dashboard.php", import.meta.url),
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
    throw new Error("Respons ringkasan tidak berisi JSON yang valid.");
  }
  if (!response.ok || !data?.success) {
    throw new Error(data?.message || "Ringkasan Sub Admin gagal dimuat.");
  }
  updateSubAdminDashboard(data);
}

function updateSuperAdminDashboard(data) {
  const cards = document.querySelectorAll(".stats-grid .stat-card");
  const values = [
    data.stats.userCount,
    data.stats.wasteTypeCount,
    data.stats.datasetCount,
    data.stats.classificationTotal,
  ];
  const notes = [
    "seluruh akun di MySQL",
    "data pada tabel waste_types",
    "data pada tabel dataset_items",
    "seluruh riwayat MySQL"
  ];

  cards.forEach((card, index) => {
    const value = card.querySelector(".stat-value");
    const change = card.querySelector(".stat-change");
    const indicator = change?.querySelector("span");
    if (value) {
      value.textContent = (Number(values[index]) || 0).toLocaleString("id-ID");
    }
    if (indicator) indicator.textContent = "•";
    if (indicator?.nextSibling?.nodeType === Node.TEXT_NODE) {
      indicator.nextSibling.textContent = ` ${notes[index]}`;
    }
  });

  const activity = Array.isArray(data.activityByDay)
    ? data.activityByDay
    : [];
  const counts = activity.map(day => Number(day.count) || 0);
  const maxCount = Math.max(0, ...counts);
  const ticks = maxCount
    ? [maxCount, Math.ceil(maxCount * 0.75), Math.ceil(maxCount * 0.5), Math.ceil(maxCount * 0.25), 0]
    : [0, 0, 0, 0, 0];
  document.querySelectorAll(".bar-chart .y-labels span").forEach((label, index) => {
    label.textContent = String(ticks[index] ?? 0);
  });
  document.querySelectorAll(".bar-chart .bar-col").forEach((column, index) => {
    const item = activity[index];
    if (!item) return;
    const count = counts[index];
    const bar = column.querySelector(".bar");
    const value = bar?.querySelector("span");
    const label = column.querySelector("small");
    if (bar) {
      bar.style.height = `${maxCount ? (count / maxCount) * 100 : 0}%`;
      bar.setAttribute("aria-label", `${item.date}: ${count} klasifikasi`);
    }
    if (value) value.textContent = String(count);
    if (label) {
      const date = new Date(`${item.date}T12:00:00`);
      label.textContent = Number.isNaN(date.getTime())
        ? "—"
        : new Intl.DateTimeFormat("id-ID", { weekday: "short" }).format(date);
      label.title = item.date;
    }
  });

  const categoryData = data.classifications.categories || {};
  const categoryNames = ["Organik", "Anorganik", "B3", "Residu"];
  const colors = {
    Organik: "#22c55e",
    Anorganik: "#3b82f6",
    B3: "#ef4444",
    Residu: "#94a3b8"
  };
  const categoryCounts = categoryNames.map(name => Number(categoryData[name]) || 0);
  const total = Number(data.classifications.total) || 0;
  const donutElement = document.querySelector(".donut");
  const donutTotal = donutElement?.querySelector("b");
  if (donutTotal) donutTotal.textContent = total.toLocaleString("id-ID");
  if (donutElement) {
    let position = 0;
    const segments = categoryNames.map((name, index) => {
      const start = position;
      position += total ? (categoryCounts[index] / total) * 100 : 0;
      return `${colors[name]} ${start}% ${position}%`;
    });
    donutElement.style.background = total
      ? `conic-gradient(${segments.join(", ")})`
      : "conic-gradient(#e2e8f0 0% 100%)";
  }

  const exactPercentages = categoryCounts.map(count =>
    total ? (count / total) * 100 : 0
  );
  const percentages = exactPercentages.map(Math.floor);
  if (total > 0) {
    const remaining = 100 - percentages.reduce((sum, value) => sum + value, 0);
    const order = exactPercentages
      .map((value, index) => ({
        index,
        fraction: value - Math.floor(value)
      }))
      .sort((left, right) =>
        right.fraction - left.fraction || left.index - right.index
      );
    for (let index = 0; index < remaining; index += 1) {
      percentages[order[index].index] += 1;
    }
  }

  categoryNames.forEach((name, index) => {
    const entry = document.querySelector(`.legend [data-category="${name}"]`);
    if (!entry) return;
    entry.hidden = name === "B3" && categoryCounts[index] === 0;
    const percent = entry.querySelector("b");
    if (percent) percent.textContent = `${percentages[index]}%`;
  });

  const activityRoot = document.querySelector(".activity-list");
  if (activityRoot) {
    const contentActivities = Array.isArray(data.recentActivities)
      ? data.recentActivities
      : [];
    const classificationActivities = Array.isArray(data.recentClassifications)
      ? data.recentClassifications.map(record => ({
          title: "Klasifikasi pengguna",
          detail: `${record.user_name || "Pengguna"}: ${record.name || "Sampah"} → ${record.category || "Kategori tidak tersedia"}`,
          activity_type: "classification",
          activity_at: record.created_at
        }))
      : [];
    const activities = [...contentActivities, ...classificationActivities]
      .sort((left, right) => {
        const timeA = Date.parse(String(left.activity_at || "").replace(" ", "T")) || 0;
        const timeB = Date.parse(String(right.activity_at || "").replace(" ", "T")) || 0;
        return timeB - timeA;
      })
      .slice(0, 3);
    activityRoot.innerHTML = activities.length
      ? activities.map((item, index) => {
          const date = new Date(String(item.activity_at || "").replace(" ", "T"));
          const timestamp = Number.isNaN(date.getTime())
            ? "Waktu tidak tersedia"
            : new Intl.DateTimeFormat("id-ID", {
                dateStyle: "medium",
                timeStyle: "short"
              }).format(date);
          const title = item.title || "Aktivitas admin";
          return `
            <div>
              <span class="activity-icon a${index}">${icon(item.activity_type === "classification" ? "classify" : "users", 18)}</span>
              <p>
                <b>${escapeHTML(item.detail || title)}</b>
                <small>${escapeHTML(title)}</small>
              </p>
              <time>${escapeHTML(timestamp)}</time>
              ${icon("chevron", 15)}
            </div>
          `;
        }).join("")
      : '<div class="dashboard-history-empty">Belum ada aktivitas pada database.</div>';
  }
}

async function loadSuperAdminDashboard() {
  const response = await fetch(
    new URL("../../api/superadmin-dashboard.php?period=7", import.meta.url),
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
    throw new Error("Respons ringkasan tidak berisi JSON yang valid.");
  }
  if (!response.ok || !data?.success || !data.stats || !data.classifications) {
    throw new Error(data?.message || "Ringkasan Super Admin gagal dimuat.");
  }
  updateSuperAdminDashboard(data);
}

function showSuperAdminDashboardError(error) {
  console.error("ECOSORT: Ringkasan Super Admin gagal dimuat dari MySQL.", error);
  document.querySelectorAll(".stats-grid .stat-value").forEach(value => {
    value.textContent = "—";
  });
  document.querySelectorAll(".stats-grid .stat-change span").forEach(value => {
    value.textContent = "Gagal memuat";
  });
  const activityRoot = document.querySelector(".activity-list");
  if (activityRoot) {
    activityRoot.innerHTML =
      '<div class="dashboard-history-empty">Ringkasan gagal dimuat dari server.</div>';
  }
}

function showSubAdminDashboardError(error) {
  console.error("ECOSORT: Ringkasan Sub Admin gagal dimuat dari MySQL.", error);
  document.querySelectorAll(".stats-grid .stat-value").forEach(value => {
    value.textContent = "—";
  });
  document.querySelectorAll(".stats-grid .stat-change span").forEach(value => {
    value.textContent = "Gagal memuat";
  });
  const activityRoot = document.querySelector(".activity-list");
  if (activityRoot) {
    activityRoot.innerHTML =
      '<div class="dashboard-history-empty">Ringkasan gagal dimuat dari server.</div>';
  }
}

/* =====================================================
   USER DASHBOARD
   Original component: UserDashboard
===================================================== */


// Merender dashboard untuk User biasa. Berbeda dari dashboard admin,
// bagian riwayat dan statistik di sini memakai data nyata dari penyimpanan
// lokal milik pengguna yang sedang login.
export function renderUserDashboard(serverRecords = [], identity = getActiveSession()) {

  // Ambil riwayat milik pengguna, lalu urutkan dari yang terbaru
  const records = getHistoryRecords(serverRecords).sort(
    (a, b) =>
      getRecordTimestamp(b) - getRecordTimestamp(a)
  );

  // Hitung statistik ringkas dari riwayat tersebut
  const stats = getUserDashboardStats(records);

  const session = identity;

  const gameStats = getGameStats(session?.email);

  const displayName = String(session?.name || "").trim();

  return `

    <div class="user-welcome">

      <div>

        <span class="kicker">
          SELAMAT DATANG KEMBALI
        </span>

        <h1>
          Halo, ${escapeHTML(displayName)}!
          Sudah siap memilah hari ini?
        </h1>

        <p>
          Kenali karakteristik sampahmu dan dapatkan rekomendasi penanganan
          yang tepat.
        </p>

        ${button("Mulai klasifikasi", {
    iconName: "arrow",
    attributes: 'data-page="classify"'
  })}

      </div>

      <div class="welcome-art">

        ${icon("logo", 80)}

        <span class="spark s1"></span>
        <span class="spark s2"></span>
        <span class="spark s3"></span>

      </div>

    </div>

    <div class="mini-stats">

      <div>

        <span class="mini-icon">
          ${icon("classify")}
        </span>

        <p>
          Total klasifikasi
          <b>${stats.total} kali</b>
        </p>

      </div>

      <div>

        <span class="mini-icon blue">
          ${icon("logo")}
        </span>

        <p>
          Paling sering
          <b>${escapeHTML(stats.favoriteCategory)}</b>
        </p>

      </div>

      <div>

        <span class="mini-icon yellow">
          ${icon("history")}
        </span>

        <p>
          Bulan ini
          <b>${stats.thisMonth} klasifikasi</b>
        </p>

      </div>

    </div>

    <div class="game-promo">

      <div class="game-promo-art" aria-hidden="true">
        <span>🍌</span>
        <span>🔋</span>
        <span>📦</span>
      </div>

      <div class="game-promo-copy">

        <small>MINI GAME</small>

        <h3>Pilah Cepat</h3>

        <p>
          ${gameStats.games
            ? `Rekor kamu ${gameStats.best.toLocaleString("id-ID")} poin. Bisakah kamu memecahkannya?`
            : "Seret sampah ke tong yang benar sebelum menyentuh tanah. Seru dan bikin makin paham!"}
        </p>

      </div>

      ${button("Main Sekarang", {
    iconName: "game",
    attributes: 'data-page="game"'
  })}

    </div>

    <div class="user-grid">

      <div class="panel recent-user">

        ${panelHead({
    title: "Riwayat terbaru",
    subtitle: "Klasifikasi yang baru Anda lakukan"
  })}

        ${historyList(true, records)}

        ${button("Lihat semua riwayat", {
    variant: "ghost",
    full: true,
    attributes: 'data-page="history"'
  })}

      </div>

      <div class="panel tip-card">

        <span class="tip-label">
          TIPS HARI INI
        </span>

        <div class="tip-icon">
          ${icon("logo", 30)}
        </div>

        <h3>
          Bersihkan sebelum didaur ulang
        </h3>

        <p>
          Bilas kemasan plastik dan kaca sebelum memasukkannya ke tempat
          sampah anorganik.
        </p>

        <span class="tip-count">
          01 / 05
        </span>

      </div>

    </div>

  `;
}