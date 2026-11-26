/* =====================================================
   ECOSORT - LAPORAN EVALUASI MODEL (PDF & EXCEL)
   Dipakai halaman Evaluasi Model (Super Admin) untuk
   mengunduh hasil evaluasi terakhir dalam dua format:

   1. PDF   : ringkasan metrik, tabel per kategori,
              confusion matrix, dan sampel salah klasifikasi.
   2. Excel : satu file dengan empat lembar (Ringkasan,
              Per Kategori, Confusion Matrix, Salah Klasifikasi).

   Isi kedua format diambil dari satu catatan evaluasi
   (record) yang sama, sehingga angkanya selalu identik.
===================================================== */

import { createPdf } from "../core/pdf.js";
import { buildXlsxWorkbook, downloadBlob } from "../core/xlsx.js";
import { getActiveSession } from "../core/auth.js";
import { logActivity } from "../core/activity.js";

import {
  CLASSES,
  UNCLASSIFIED,
  MODEL_INFO,
  formatPercent,
  formatDate
} from "./model.js";


/* =====================================================
   HELPERS
===================================================== */

function authorOf(session) {
  const name = String(session?.name || "").trim();
  const email = String(session?.email || "").trim();
  const who = name || email || "Pengguna";

  return `${who} (${session?.role || "-"})`;
}

function fileStamp(record) {
  const date = new Date(record.createdAt);

  return Number.isNaN(date.getTime())
    ? new Date().toISOString().slice(0, 10)
    : date.toISOString().slice(0, 10);
}

function isUsableRecord(record) {
  return Boolean(
    record &&
    record.metrics &&
    Array.isArray(record.metrics.perClass) &&
    Array.isArray(record.matrix) &&
    Array.isArray(record.errors)
  );
}

// Nilai metrik per kategori; "—" bila kategori tidak bisa dievaluasi
function classMetric(item, key) {
  return item.evaluable ? formatPercent(item[key], 2) : "—";
}

function errorCaption(record) {
  const total = record.errorCount ?? record.errors.length;

  if (!total) {
    return "Seluruh sampel uji sesuai dengan label dataset.";
  }

  return total > record.errors.length
    ? `${total} sampel tidak sesuai label. ${record.errors.length} sampel pertama ditampilkan.`
    : `${total} sampel tidak sesuai label.`;
}


/* =====================================================
   PDF
===================================================== */

// Ruang minimal yang dibutuhkan agar judul bagian tidak tertinggal
// sendirian di bawah halaman sementara tabelnya pindah ke halaman berikut
const HEADING_WITH_TABLE = 150;

export function buildModelReportPdf(record, { session = null, now = new Date() } = {}) {
  const { metrics } = record;
  const columns = [...CLASSES, UNCLASSIFIED];
  const author = authorOf(session);

  const pdf = createPdf({
    title: "Laporan Evaluasi Model EcoSort",
    author,
    runningTitle: "EcoSort  |  Laporan Evaluasi Model"
  });

  pdf.banner(
    "Laporan Evaluasi Model",
    `${record.modelName || MODEL_INFO.name}  |  ${record.versionLabel || "-"}`
  );

  pdf.metaList([
    ["Dibuat oleh", author],
    ["Tanggal evaluasi", formatDate(record.createdAt)],
    ["Tanggal cetak", formatDate(now)],
    ["Nama model", record.modelName || MODEL_INFO.name],
    ["Jenis model", MODEL_INFO.kind],
    ["Versi aturan", record.versionLabel || "-"],
    ["Sampel uji", `${metrics.total} sampel`],
    [
      "Sampel dilewati",
      `${record.skipped?.notActive ?? 0} bukan Aktif, ` +
        `${record.skipped?.invalidLabel ?? 0} label tidak dikenal`
    ]
  ]);

  /* ----- metrik keseluruhan ----- */

  pdf.heading(
    "Metrik keseluruhan",
    "Precision, Recall, dan F1-Score dihitung dengan rata-rata makro dari kategori yang dapat dievaluasi."
  );

  pdf.statCards([
    { label: "Accuracy", value: formatPercent(metrics.accuracy, 2) },
    { label: "Precision (macro)", value: formatPercent(metrics.precision, 2) },
    { label: "Recall (macro)", value: formatPercent(metrics.recall, 2) },
    { label: "F1-Score (macro)", value: formatPercent(metrics.f1, 2) }
  ]);

  pdf.metaList([
    ["Sampel benar", `${metrics.correct} dari ${metrics.total}`],
    ["Tidak terklasifikasi", `${metrics.unclassified} sampel`]
  ]);

  /* ----- per kategori ----- */

  pdf.ensureSpace(HEADING_WITH_TABLE);
  pdf.heading("Metrik per kategori");

  pdf.table({
    columns: [
      { label: "Kategori", width: 3, bold: true },
      { label: "Precision", width: 2, align: "center" },
      { label: "Recall", width: 2, align: "center" },
      { label: "F1-Score", width: 2, align: "center" },
      { label: "Jumlah Data", width: 2, align: "center" }
    ],
    rows: metrics.perClass.map(item => [
      String(item.name),
      classMetric(item, "precision"),
      classMetric(item, "recall"),
      classMetric(item, "f1"),
      String(item.support)
    ]),
    emptyText: "Tidak ada data kategori."
  });

  /* ----- confusion matrix ----- */

  pdf.ensureSpace(HEADING_WITH_TABLE);
  pdf.heading(
    "Confusion matrix",
    "Baris = kategori aktual (label dataset), kolom = kategori prediksi classifier."
  );

  pdf.table({
    columns: [
      { label: "Aktual / Prediksi", width: 1.6, bold: true },
      { label: "Organik", width: 1.1, align: "center" },
      { label: "Anorganik", width: 1.2, align: "center" },
      { label: "B3", width: 0.8, align: "center" },
      { label: "Residu", width: 1.0, align: "center" },
      { label: UNCLASSIFIED, width: 2.0, align: "center" }
    ],
    rows: record.matrix.map((row, index) => [
      String(CLASSES[index] ?? `Kelas ${index + 1}`),
      ...columns.map((_, col) => String(row?.[col] ?? 0))
    ]),
    emptyText: "Confusion matrix tidak tersedia."
  });

  /* ----- salah klasifikasi ----- */

  pdf.ensureSpace(HEADING_WITH_TABLE);
  pdf.heading("Sampel salah klasifikasi", errorCaption(record));

  pdf.table({
    columns: [
      { label: "No", width: 3, align: "center" },
      { label: "ID", width: 6 },
      { label: "Nama", width: 16, bold: true },
      { label: "Aktual", width: 9 },
      { label: "Prediksi", width: 11 },
      { label: "Alasan classifier", width: 30 }
    ],
    rows: record.errors.map((item, index) => [
      String(index + 1),
      String(item.id ?? ""),
      String(item.name ?? ""),
      String(item.actual ?? ""),
      String(item.predicted ?? ""),
      String(item.reason ?? "")
    ]),
    emptyText: "Tidak ada sampel yang salah klasifikasi."
  });

  /* ----- catatan ----- */

  pdf.heading("Catatan");

  pdf.paragraph(
    `${MODEL_INFO.name} adalah ${MODEL_INFO.kind.toLowerCase()}, bukan model hasil pelatihan. ` +
    "Karena itu tidak ada kurva training/validation; yang diukur adalah " +
    "seberapa sesuai keputusan aturan dengan label pada dataset Aktif."
  );

  return pdf.toBlob("Dokumen ini dibuat otomatis oleh EcoSort");
}


/* =====================================================
   EXCEL
===================================================== */

export function buildModelReportWorkbook(record, { session = null, now = new Date() } = {}) {
  const { metrics } = record;
  const columns = [...CLASSES, UNCLASSIFIED];

  const summary = [
    ["Laporan", "Evaluasi Model EcoSort"],
    ["Dibuat oleh", authorOf(session)],
    ["Tanggal evaluasi", formatDate(record.createdAt)],
    ["Tanggal cetak", formatDate(now)],
    ["Nama model", record.modelName || MODEL_INFO.name],
    ["Jenis model", MODEL_INFO.kind],
    ["Versi aturan", record.versionLabel || "-"],
    ["Jumlah sampel uji", metrics.total],
    ["Sampel dilewati (bukan Aktif)", record.skipped?.notActive ?? 0],
    ["Sampel dilewati (label tidak dikenal)", record.skipped?.invalidLabel ?? 0],
    ["Accuracy", formatPercent(metrics.accuracy, 2)],
    ["Precision (macro)", formatPercent(metrics.precision, 2)],
    ["Recall (macro)", formatPercent(metrics.recall, 2)],
    ["F1-Score (macro)", formatPercent(metrics.f1, 2)],
    ["Sampel benar", metrics.correct],
    ["Sampel tidak terklasifikasi", metrics.unclassified],
    ["Sampel salah klasifikasi", record.errorCount ?? record.errors.length]
  ].map(([label, value]) => ({ Keterangan: label, Nilai: value }));

  const perClass = metrics.perClass.map(item => ({
    Kategori: item.name,
    Precision: classMetric(item, "precision"),
    Recall: classMetric(item, "recall"),
    "F1-Score": classMetric(item, "f1"),
    "Jumlah Data": item.support
  }));

  const matrix = record.matrix.map((row, index) => {
    const line = { "Aktual / Prediksi": CLASSES[index] ?? `Kelas ${index + 1}` };

    columns.forEach((name, col) => {
      line[name] = Number(row?.[col] ?? 0);
    });

    return line;
  });

  const errors = record.errors.length
    ? record.errors.map((item, index) => ({
        No: index + 1,
        ID: item.id ?? "",
        Nama: item.name ?? "",
        "Label Aktual": item.actual ?? "",
        Prediksi: item.predicted ?? "",
        "Alasan Classifier": item.reason ?? ""
      }))
    : [{ Keterangan: errorCaption(record) }];

  return buildXlsxWorkbook(
    [
      { name: "Ringkasan", rows: summary },
      { name: "Per Kategori", rows: perClass },
      { name: "Confusion Matrix", rows: matrix },
      { name: "Salah Klasifikasi", rows: errors }
    ],
    { numbers: true }
  );
}


/* =====================================================
   DOWNLOAD
   format: "pdf" | "xlsx". Mengembalikan { ok, message }.
===================================================== */

const FORMATS = {
  pdf: { label: "PDF", extension: "pdf" },
  xlsx: { label: "Excel", extension: "xlsx" }
};

export function downloadModelReport(record, format = "pdf") {
  const target = FORMATS[format];

  if (!target) {
    return { ok: false, message: "Format laporan tidak dikenal." };
  }

  if (!isUsableRecord(record)) {
    return {
      ok: false,
      message: "Belum ada hasil evaluasi. Jalankan evaluasi terlebih dahulu."
    };
  }

  try {
    const session = getActiveSession();

    const blob =
      format === "pdf"
        ? buildModelReportPdf(record, { session })
        : buildModelReportWorkbook(record, { session });

    downloadBlob(
      `ecosort-laporan-evaluasi-model-${fileStamp(record)}.${target.extension}`,
      blob
    );

    logActivity({
      type: "export",
      title: "Laporan evaluasi model diunduh",
      detail: `Format ${target.label} · ${formatDate(record.createdAt, false)}`
    });

    return {
      ok: true,
      message: `Laporan evaluasi (${target.label}) berhasil diunduh.`
    };
  } catch (error) {
    console.error("ECOSORT: Gagal membuat laporan evaluasi.", error);

    return { ok: false, message: "Laporan gagal dibuat." };
  }
}
