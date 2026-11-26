/* =====================================================
   ECOSORT - LAPORAN KONTEN (PDF)
   Dipakai oleh Sub Admin dan Super Admin untuk mengunduh:
   1. Laporan konten lengkap (Data Sampah + Panduan Penanganan)
      dari halaman Laporan.
   2. Laporan daftar untuk satu halaman data (hasil filter aktif)
      dari pratinjau ekspor.
===================================================== */

import { createPdf } from "./pdf.js";
import { downloadBlob } from "./xlsx.js";
import { getActiveSession } from "./auth.js";
import { isDataItemArray, readLocal, seedForKind } from "./database.js";
import { logActivity } from "./activity.js";

// Hanya dua peran ini yang boleh membuat laporan konten
const ALLOWED_ROLES = new Set(["Sub Admin", "Super Admin"]);

const KIND_LABEL = {
  waste: "Data Sampah",
  guides: "Panduan Penanganan",
  users: "Manajemen Pengguna",
  dataset: "Dataset Pelatihan"
};

// Urutan kategori yang ditampilkan lebih dulu; kategori lain menyusul
const CATEGORY_ORDER = ["Organik", "Anorganik", "B3", "Residu"];

/* ---------- HELPERS ---------- */

function formatDateTime(date = new Date()) {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      dateStyle: "long",
      timeStyle: "short"
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

function fileStamp(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function authorOf(session) {
  const name = String(session?.name || "").trim();
  const email = String(session?.email || "").trim();
  const who = name || email || "Pengguna";

  return `${who} (${session?.role || "-"})`;
}

// Membaca koleksi data dengan kunci yang sama seperti halaman data
function loadItems(kind) {
  const items = readLocal(
    `data-${kind}`,
    seedForKind(kind),
    isDataItemArray
  );

  return Array.isArray(items) ? items : [];
}

function countBy(items, picker) {
  const result = new Map();

  items.forEach(item => {
    const key = String(picker(item) || "Tanpa kategori");
    result.set(key, (result.get(key) || 0) + 1);
  });

  return result;
}

function sortedCategories(...maps) {
  const all = new Set();

  maps.forEach(map => map.forEach((_, key) => all.add(key)));

  return [...all].sort((a, b) => {
    const ia = CATEGORY_ORDER.indexOf(a);
    const ib = CATEGORY_ORDER.indexOf(b);

    if (ia !== -1 || ib !== -1) {
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    }

    return a.localeCompare(b, "id");
  });
}

function itemRows(items) {
  return items.map((item, index) => [
    String(index + 1),
    item.id,
    item.name,
    item.type,
    item.category,
    item.status,
    item.description
  ]);
}

const ITEM_COLUMNS = (nameLabel) => [
  { label: "No", width: 4, align: "center" },
  { label: "ID", width: 8 },
  { label: nameLabel, width: 17, bold: true },
  { label: "Jenis / Bentuk", width: 13 },
  { label: "Kategori", width: 10 },
  { label: "Status", width: 9 },
  { label: "Deskripsi", width: 31 }
];

/* =====================================================
   1. LAPORAN KONTEN LENGKAP
===================================================== */

export function buildContentReport({ waste, guides, session, now = new Date() }) {
  const pdf = createPdf({
    title: "Laporan Konten EcoSort",
    author: authorOf(session),
    runningTitle: "EcoSort  |  Laporan Konten"
  });

  pdf.banner(
    "Laporan Konten",
    "Data Sampah dan Panduan Penanganan"
  );

  pdf.metaList([
    ["Dibuat oleh", authorOf(session)],
    ["Tanggal cetak", formatDateTime(now)],
    ["Cakupan", "Seluruh data sampah dan panduan penanganan yang tersimpan saat ini"]
  ]);

  /* ----- Ringkasan ----- */

  const all = [...waste, ...guides];
  const active = all.filter(item => item.status === "Aktif").length;

  pdf.heading("Ringkasan Konten");

  pdf.statCards([
    { label: "Data sampah", value: waste.length },
    { label: "Panduan penanganan", value: guides.length },
    { label: "Konten aktif", value: active },
    { label: "Konten nonaktif", value: all.length - active }
  ]);

  /* ----- Distribusi kategori ----- */

  const wasteByCategory = countBy(waste, item => item.category);
  const guideByCategory = countBy(guides, item => item.category);
  const categories = sortedCategories(wasteByCategory, guideByCategory);

  pdf.heading(
    "Distribusi per Kategori",
    "Jumlah konten pada setiap kategori sampah."
  );

  pdf.table({
    columns: [
      { label: "Kategori", width: 28, bold: true },
      { label: "Data Sampah", width: 24, align: "center" },
      { label: "Panduan", width: 24, align: "center" },
      { label: "Total", width: 24, align: "center" }
    ],
    rows: [
      ...categories.map(category => {
        const w = wasteByCategory.get(category) || 0;
        const g = guideByCategory.get(category) || 0;
        return [category, String(w), String(g), String(w + g)];
      }),
      ["Jumlah", String(waste.length), String(guides.length), String(all.length)]
    ],
    emptyText: "Belum ada konten."
  });

  /* ----- Distribusi status ----- */

  const wasteActive = waste.filter(item => item.status === "Aktif").length;
  const guideActive = guides.filter(item => item.status === "Aktif").length;

  pdf.heading(
    "Distribusi per Status",
    "Konten nonaktif tetap tersimpan tetapi tidak digunakan sementara."
  );

  pdf.table({
    columns: [
      { label: "Status", width: 28, bold: true },
      { label: "Data Sampah", width: 24, align: "center" },
      { label: "Panduan", width: 24, align: "center" },
      { label: "Total", width: 24, align: "center" }
    ],
    rows: [
      [
        "Aktif",
        String(wasteActive),
        String(guideActive),
        String(wasteActive + guideActive)
      ],
      [
        "Nonaktif",
        String(waste.length - wasteActive),
        String(guides.length - guideActive),
        String(all.length - wasteActive - guideActive)
      ]
    ]
  });

  /* ----- Rincian ----- */

  pdf.heading(
    "Rincian Data Sampah",
    `${waste.length} data tercatat.`
  );

  pdf.table({
    columns: ITEM_COLUMNS("Nama"),
    rows: itemRows(waste),
    emptyText: "Belum ada data sampah."
  });

  pdf.heading(
    "Rincian Panduan Penanganan",
    `${guides.length} panduan tercatat.`
  );

  pdf.table({
    columns: ITEM_COLUMNS("Judul Panduan"),
    rows: itemRows(guides),
    emptyText: "Belum ada panduan penanganan."
  });

  return pdf.toBlob("Dokumen ini dibuat otomatis oleh EcoSort");
}

// Dipanggil dari halaman Laporan. Mengembalikan { ok, message }.
export function downloadContentReportPdf() {
  const session = getActiveSession();

  if (!session || !ALLOWED_ROLES.has(session.role)) {
    return {
      ok: false,
      message: "Hanya Sub Admin dan Super Admin yang dapat mengunduh laporan konten."
    };
  }

  const waste = loadItems("waste");
  const guides = loadItems("guides");

  if (!waste.length && !guides.length) {
    return {
      ok: false,
      message: "Belum ada konten untuk dilaporkan."
    };
  }

  const blob = buildContentReport({ waste, guides, session });

  downloadBlob(`laporan-konten-ecosort-${fileStamp()}.pdf`, blob);

  logActivity({
    type: "export",
    title: "Laporan konten diunduh",
    detail: `Format PDF · ${waste.length} data sampah, ${guides.length} panduan`
  });

  return {
    ok: true,
    message: "Laporan konten PDF berhasil diunduh."
  };
}

/* =====================================================
   2. LAPORAN DAFTAR (satu halaman data, sesuai filter)
   Kolom dan baris sama dengan tabel pratinjau ekspor.
===================================================== */

export function buildListReport({ kind, columns, items, filtered, session, now = new Date() }) {
  const label = KIND_LABEL[kind] || "Data";

  const pdf = createPdf({
    title: `Laporan ${label} EcoSort`,
    author: authorOf(session),
    runningTitle: `EcoSort  |  Laporan ${label}`
  });

  pdf.banner(`Laporan ${label}`, `${items.length} data`);

  pdf.metaList([
    ["Dibuat oleh", authorOf(session)],
    ["Tanggal cetak", formatDateTime(now)],
    [
      "Cakupan",
      filtered
        ? "Sesuai pencarian / filter yang sedang aktif"
        : "Seluruh data"
    ]
  ]);

  // Lebar kolom: deskripsi/email paling lebar, ID dan status paling sempit
  const widthOf = key => ({
    id: 8,
    name: 18,
    email: 20,
    type: 14,
    category: 11,
    status: 10,
    joined: 12,
    description: 30
  })[key] || 12;

  pdf.table({
    columns: [
      { label: "No", width: 4, align: "center" },
      ...columns.map(column => ({
        label: column.label,
        width: widthOf(column.key),
        bold: column.key === "name"
      }))
    ],
    rows: items.map((item, index) => [
      String(index + 1),
      ...columns.map(column => item[column.key] ?? "")
    ]),
    emptyText: "Tidak ada data."
  });

  return pdf.toBlob("Dokumen ini dibuat otomatis oleh EcoSort");
}

export function downloadListReportPdf({ kind, columns, items, filtered }) {
  const session = getActiveSession();

  if (!session || !ALLOWED_ROLES.has(session.role)) {
    return {
      ok: false,
      message: "Hanya Sub Admin dan Super Admin yang dapat mengunduh laporan."
    };
  }

  if (!items.length) {
    return { ok: false, message: "Tidak ada data untuk diekspor" };
  }

  const blob = buildListReport({ kind, columns, items, filtered, session });

  downloadBlob(`ecosort-${kind}-${fileStamp()}.pdf`, blob);

  logActivity({
    type: "export",
    title: `${KIND_LABEL[kind] || "Data"} diekspor`,
    detail: `Format PDF · ${items.length} data`
  });

  return {
    ok: true,
    message: `${items.length} data berhasil diekspor ke PDF`
  };
}
