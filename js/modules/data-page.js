
/* =====================================================
   ECOSORT - DATA MANAGEMENT MODULE
   Source: src/App.tsx
   Original components:
   - DataPage
   - ItemDetail
   - Modal

   Pure JavaScript ES Modules
===================================================== */

import {
  readLocal,
  writeLocal,
  seedForKind,
  downloadFile,
  toCsv,
  syncUsersFromAccounts,
  STORAGE_PREFIX
} from "../core/database.js";

import { buildXlsx, downloadBlob } from "../core/xlsx.js";
import { logActivity } from "../core/activity.js";
import {
  updateAccountProfile,
  createManagedAccount,
  removeAccount
} from "../core/auth.js";
import {
  analyzeImport,
  importTemplate,
  importKindLabel,
  importCategories,
  IMPORT_KINDS,
  IMPORT_MAX_BYTES,
  IMPORT_MAX_ROWS
} from "../core/import-data.js";
import { downloadListReportPdf } from "../core/content-report.js";
import { Icon } from "../components/ui.js";
import { mountCustomSelects } from "../components/custom-select.js";

/* =====================================================
   CONSTANTS
===================================================== */

const PER_PAGE = 5;

const META = {
  users: [
    "Manajemen Pengguna",
    "Kelola akun dan hak akses seluruh pengguna EcoSort.",
    "Tambah pengguna"
  ],

  waste: [
    "Data Sampah",
    "Kelola jenis, karakteristik, dan kategori sampah.",
    "Tambah data sampah"
  ],

  guides: [
    "Panduan Penanganan",
    "Kelola rekomendasi penanganan untuk setiap jenis sampah.",
    "Tambah panduan"
  ],

  dataset: [
    "Dataset Pelatihan",
    "Kelola data berlabel untuk pelatihan dan pengujian model.",
    "Tambah data"
  ]
};

/* =====================================================
   HELPERS
===================================================== */

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function iconHTML(name, size = 18) {
  return Icon({ name, size }).outerHTML;
}

function badgeHTML(text, tone = "green") {
  return `
    <span class="badge badge-${escapeHTML(tone)}">
      <i class="badge-dot"></i>
      ${escapeHTML(text)}
    </span>
  `;
}

function buttonHTML(text, options = {}) {
  const {
    variant = "primary",
    icon = "",
    action = "",
    type = "button",
    disabled = false
  } = options;

  return `
    <button
      type="${type}"
      class="btn btn-${variant}"
      ${action ? `data-action="${escapeHTML(action)}"` : ""}
      ${disabled ? "disabled" : ""}
    >
      ${icon ? iconHTML(icon, 18) : ""}
      ${escapeHTML(text)}
    </button>
  `;
}

/* =====================================================
   DATA VALIDATION
===================================================== */

function isValidKind(kind) {
  return Object.prototype.hasOwnProperty.call(META, kind);
}

function getInitialItems(kind) {
  // Akun yang sudah terdaftar ikut tampil di Manajemen Pengguna
  if (kind === "users") {
    syncUsersFromAccounts();
  }

  const items = readLocal(
    `data-${kind}`,
    seedForKind(kind)
  );

  // Migrasi: status "Draft" sudah dihapus, data lama diubah menjadi "Nonaktif"
  if (
    Array.isArray(items) &&
    items.some(item => item?.status === "Draft")
  ) {
    const migrated = items.map(item =>
      item?.status === "Draft"
        ? { ...item, status: "Nonaktif" }
        : item
    );

    try {
      writeLocal(`data-${kind}`, migrated);
    } catch (error) {
      console.error("ECOSORT: Gagal memigrasi status Draft.", error);
    }

    return migrated;
  }

  return items;
}

/* =====================================================
   COMPONENT: PAGE TITLE
===================================================== */

function renderPageTitle(kind) {
  const meta = META[kind];

  return `
    <div class="page-title">

      <div>
        <h1>${escapeHTML(meta[0])}</h1>
        <p>${escapeHTML(meta[1])}</p>
      </div>

      <div class="page-title-actions">

        ${IMPORT_KINDS.includes(kind)
          ? buttonHTML("Impor", {
              variant: "outline",
              action: "import"
            })
          : ""}

        ${buttonHTML("Ekspor", {
          variant: "outline",
          action: "export"
        })}

        ${buttonHTML(meta[2], {
          icon: "plus",
          action: "add"
        })}

      </div>

    </div>
  `;
}

/* =====================================================
   COMPONENT: DATASET SUMMARY
===================================================== */

function renderDatasetSummary(items) {
  const total = items.length;
  const training = Math.round(total * 0.8);
  const testing = Math.round(total * 0.2);

  return `
    <div class="dataset-summary">

      <div>
        <b>${total}</b>
        <span>Total data berlabel</span>
      </div>

      <div>
        <b>${training}</b>
        <span>Data pelatihan · 80%</span>
      </div>

      <div>
        <b>${testing}</b>
        <span>Data pengujian · 20%</span>
      </div>

      <div class="split-bar">
        <span></span>
        <i></i>
      </div>

    </div>
  `;
}

/* =====================================================
   COMPONENT: TOOLBAR
===================================================== */

function renderToolbar(state) {
  const { kind, query, category, status } = state;

  return `
    <div class="table-toolbar">

      <div class="table-search">

        ${iconHTML("search")}

        <input
          type="search"
          data-input="query"
          value="${escapeHTML(query)}"
          placeholder="Cari ${
            kind === "users"
              ? "nama atau email"
              : "data sampah"
          }..."
          aria-label="Cari data"
        />

      </div>

      <select
        data-input="category"
        aria-label="Filter kategori"
      >
        ${[
          "Semua kategori",
          ...(kind === "users"
            ? ["User", "Sub Admin"]
            : kind === "dataset"
              ? ["Organik", "Anorganik", "B3", "Residu"]
              : ["Organik", "Anorganik", "Residu"])
        ].map(value => `
          <option
            ${category === value ? "selected" : ""}
          >${value}</option>
        `).join("")}
      </select>

      <select
        data-input="status"
        aria-label="Filter status"
      >
        ${[
          "Semua status",
          "Aktif",
          "Nonaktif",
          ...(kind === "users" ? ["Menunggu"] : [])
        ].map(value => `
          <option
            ${status === value ? "selected" : ""}
          >${value}</option>
        `).join("")}
      </select>

      ${(query ||
        category !== "Semua kategori" ||
        status !== "Semua status")
        ? `
          <button
            class="text-button toolbar-reset"
            data-action="reset"
          >
            Reset filter
          </button>
        `
        : ""
      }

    </div>
  `;
}

/* =====================================================
   COMPONENT: TABLE ROW
===================================================== */

function renderTableRow(item, kind, index, selected) {
  const isUser = kind === "users";

  const initials = (item.name || "")
    .split(" ")
    .map(part => part[0] || "")
    .join("")
    .slice(0, 2);

  const categoryTone =
    item.category === "Organik"
      ? "green"
      : item.category === "Anorganik"
        ? "blue"
        : item.category === "Sub Admin"
          ? "blue"
          : item.category === "B3"
            ? "red"
            : "gray";

  const statusTone =
    item.status === "Aktif"
      ? "green"
      : "gray";

  return `
    <tr>

      <td>
        <input
          type="checkbox"
          data-select-id="${escapeHTML(item.id)}"
          ${selected.includes(item.id) ? "checked" : ""}
          aria-label="Pilih ${escapeHTML(item.name)}"
        />
      </td>

      ${isUser
        ? `
          <td>
            <div class="table-name">

              <span class="tiny-avatar">
                ${escapeHTML(initials)}
              </span>

              <p>
                <b>${escapeHTML(item.name)}</b>
                <small>${escapeHTML(item.email || "")}</small>
              </p>

            </div>
          </td>

          <td>
            ${badgeHTML(item.category, categoryTone)}
          </td>

          <td>
            ${badgeHTML(item.status, statusTone)}
          </td>

          <td>${escapeHTML(item.joined || "Hari ini")}</td>
        `
        : `
          <td>
            <div class="table-name">

              <span class="waste-thumb t${index % 3}">
                ${iconHTML(
                  item.category === "Organik"
                    ? "logo"
                    : item.category === "Anorganik"
                      ? "waste"
                      : item.category === "B3"
                        ? "bell"
                        : "close",
                  18
                )}
              </span>

              <p>
                <b>${escapeHTML(item.name)}</b>
                <small>ID: ${escapeHTML(item.id)}</small>
              </p>

            </div>
          </td>

          <td>${escapeHTML(item.type)}</td>

          <td>
            ${badgeHTML(item.category, categoryTone)}
          </td>

          <td>
            ${badgeHTML(item.status, statusTone)}
          </td>
        `
      }

      <td>
        <div class="row-actions">

          <button
            type="button"
            title="Lihat"
            aria-label="Lihat ${escapeHTML(item.name)}"
            data-action="view"
            data-id="${escapeHTML(item.id)}"
          >
            ${iconHTML("eye", 17)}
          </button>

          <button
            type="button"
            title="Edit"
            aria-label="Edit ${escapeHTML(item.name)}"
            data-action="edit"
            data-id="${escapeHTML(item.id)}"
          >
            ${iconHTML("edit", 17)}
          </button>

          <button
            type="button"
            title="Hapus"
            aria-label="Hapus ${escapeHTML(item.name)}"
            data-action="delete"
            data-id="${escapeHTML(item.id)}"
          >
            ${iconHTML("waste", 17)}
          </button>

        </div>
      </td>

    </tr>
  `;
}

/* =====================================================
   COMPONENT: TABLE
===================================================== */

function renderTable(state, filtered, visible) {
  const {
    kind,
    selected,
    currentPage,
    pageCount
  } = state;

  const allSelected =
    visible.length > 0 &&
    visible.every(item => selected.includes(item.id));

  return `
    <div class="table-scroll">

      <table>

        <thead>
          <tr>

            <th>
              <input
                type="checkbox"
                data-input="select-all"
                ${allSelected ? "checked" : ""}
                aria-label="Pilih semua data pada halaman"
              />
            </th>

            ${kind === "users"
              ? `
                <th>Pengguna</th>
                <th>Role</th>
                <th>Status</th>
                <th>Bergabung</th>
              `
              : `
                <th>
                  ${kind === "guides"
                    ? "Judul panduan"
                    : "Nama sampah"}
                </th>
                <th>Jenis / bentuk</th>
                <th>Kategori</th>
                <th>Status</th>
              `
            }

            <th>Aksi</th>

          </tr>
        </thead>

        <tbody>

          ${visible.length
            ? visible.map((item, index) =>
                renderTableRow(item, kind, index, selected)
              ).join("")
            : `
              <tr>
                <td colspan="6">

                  <div class="table-empty">

                    <b>Tidak ada hasil</b>

                    <span>
                      Ubah kata kunci atau reset filter untuk melihat data.
                    </span>

                    <button data-action="reset">
                      Reset filter
                    </button>

                  </div>

                </td>
              </tr>
            `
          }

        </tbody>

      </table>

    </div>

    ${renderPagination(filtered.length, currentPage, pageCount)}
  `;
}

/* =====================================================
   COMPONENT: PAGINATION
===================================================== */

function renderPagination(total, currentPage, pageCount) {
  const start = total
    ? (currentPage - 1) * PER_PAGE + 1
    : 0;

  const end = Math.min(
    currentPage * PER_PAGE,
    total
  );

  return `
    <div class="pagination">

      <span>
        Menampilkan ${start}–${end} dari ${total} data
      </span>

      <div>

        <button
          data-page="${currentPage - 1}"
          ${currentPage === 1 ? "disabled" : ""}
          aria-label="Halaman sebelumnya"
        >
          ‹
        </button>

        ${Array.from(
          { length: pageCount },
          (_, index) => index + 1
        ).slice(0, 5).map(number => `
          <button
            data-page="${number}"
            class="${currentPage === number ? "active" : ""}"
          >
            ${number}
          </button>
        `).join("")}

        <button
          data-page="${currentPage + 1}"
          ${currentPage === pageCount ? "disabled" : ""}
          aria-label="Halaman berikutnya"
        >
          ›
        </button>

      </div>

    </div>
  `;
}

/* =====================================================
   COMPONENT: SELECTION BAR
===================================================== */

function renderSelectionBar(selected) {
  if (!selected.length) return "";

  return `
    <div class="selection-bar">

      ${selected.length} data dipilih

      <button data-action="clear-selection">
        Batalkan pilihan
      </button>

    </div>
  `;
}

/* =====================================================
   COMPONENT: ITEM DETAIL
===================================================== */

function renderItemDetail(item, kind) {
  return `
    <div
      class="modal-backdrop"
      data-action="backdrop-close"
      role="presentation"
    >

      <div
        class="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="detail-title"
        data-modal-content
      >

        <div class="modal-head">

          <div>

            <span class="detail-kicker">
              DETAIL ${kind === "users" ? "PENGGUNA" : "DATA"}
            </span>

            <h3 id="detail-title">
              ${escapeHTML(item.name)}
            </h3>

            <p>${escapeHTML(item.id)}</p>

          </div>

          <button
            type="button"
            data-action="close-modal"
            aria-label="Tutup detail"
          >
            ${iconHTML("close")}
          </button>

        </div>

        <div class="modal-body detail-grid">

          <div>
            <small>
              ${kind === "users" ? "Email" : "Jenis / bentuk"}
            </small>

            <b>
              ${escapeHTML(
                kind === "users"
                  ? item.email
                  : item.type
              )}
            </b>
          </div>

          <div>
            <small>Kategori / role</small>
            <b>${escapeHTML(item.category)}</b>
          </div>

          <div>
            <small>Status</small>
            <b>${escapeHTML(item.status)}</b>
          </div>

          ${kind === "users"
            ? ""
            : `
              <div class="detail-wide">
                <small>Deskripsi</small>
                <p>${escapeHTML(item.description)}</p>
              </div>
            `
          }

        </div>

        <div class="modal-actions">

          ${buttonHTML("Tutup", {
            variant: "outline",
            action: "close-modal"
          })}

          ${buttonHTML("Edit data", {
            icon: "edit",
            action: "edit-from-detail"
          })}

        </div>

      </div>

    </div>
  `;
}

/* =====================================================
   EXPORT CSV: KOLOM, BARIS, DAN PRATINJAU TABEL
===================================================== */

// Daftar kolom ekspor. Label yang sama dipakai sebagai judul kolom
// pada tabel pratinjau dan sebagai header file CSV, sehingga isi file
// yang diunduh identik dengan tabel yang dilihat pengguna.
function exportColumns(kind) {
  if (kind === "users") {
    return [
      { key: "id", label: "ID" },
      { key: "name", label: "Nama" },
      { key: "email", label: "Email" },
      { key: "category", label: "Role", badge: true },
      { key: "status", label: "Status", badge: true },
      { key: "joined", label: "Bergabung" }
    ];
  }

  return [
    { key: "id", label: "ID" },
    {
      key: "name",
      label: kind === "guides" ? "Judul Panduan" : "Nama"
    },
    { key: "type", label: "Jenis / Bentuk" },
    { key: "category", label: "Kategori", badge: true },
    { key: "status", label: "Status", badge: true },
    { key: "description", label: "Deskripsi", wide: true }
  ];
}

function exportRows(kind, items) {
  const columns = exportColumns(kind);

  return items.map((item, index) => {
    const row = { No: index + 1 };

    columns.forEach(({ key, label }) => {
      row[label] = item[key] ?? "";
    });

    return row;
  });
}

function exportFileName(kind) {
  return `ecosort-${kind}-${new Date().toISOString().slice(0, 10)}.csv`;
}

function exportXlsxName(kind) {
  return exportFileName(kind).replace(/\.csv$/, ".xlsx");
}

function exportTone(column, value) {
  if (column.key === "status") {
    return value === "Aktif" ? "green" : "gray";
  }

  if (value === "Organik") return "green";
  if (value === "Anorganik" || value === "Sub Admin") return "blue";
  if (value === "B3") return "red";
  if (value === "Super Admin") return "yellow";

  return "gray";
}

function renderExportModal({ kind, items, filtered }) {
  const columns = exportColumns(kind);
  const rows = exportRows(kind, items);
  const columnCount = columns.length + 1;

  const headCells = [
    `<th class="export-no">No</th>`,
    ...columns.map(column => `<th>${escapeHTML(column.label)}</th>`)
  ].join("");

  const bodyRows = rows.map((row, index) => `
    <tr>
      <td class="export-no">${row.No}</td>
      ${columns.map(column => {
        const value = items[index][column.key] ?? "";

        if (value === "") {
          return `<td class="export-empty">—</td>`;
        }

        if (column.badge) {
          return `<td>${badgeHTML(value, exportTone(column, value))}</td>`;
        }

        return `
          <td class="${column.wide ? "export-wide" : ""}">
            ${escapeHTML(value)}
          </td>
        `;
      }).join("")}
    </tr>
  `).join("");

  return `
    <div
      class="modal-backdrop"
      data-action="backdrop-close"
      role="presentation"
    >

      <div
        class="modal modal-export"
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-title"
        data-modal-content
      >

        <div class="modal-head">

          <div>

            <span class="detail-kicker">PRATINJAU EKSPOR CSV</span>

            <h3 id="export-title">
              Data yang akan diekspor
            </h3>

            <p>
              Periksa isi tabel di bawah. Pilih PDF untuk laporan siap cetak,
              Excel (.xlsx) agar kolom rapi dan siap dibaca, atau CSV untuk
              data mentah.
            </p>

          </div>

          <button
            type="button"
            data-action="close-modal"
            aria-label="Tutup pratinjau ekspor"
          >
            ${iconHTML("close")}
          </button>

        </div>

        <div class="modal-body export-body">

          <div class="export-summary">
            <span><b>${rows.length}</b> baris</span>
            <span><b>${columnCount}</b> kolom</span>
            <span class="export-file">${escapeHTML(exportFileName(kind))}</span>
            ${filtered
              ? `<span class="export-note">Sesuai pencarian / filter yang aktif</span>`
              : ""}
          </div>

          <div class="table-scroll export-scroll">
            <table class="export-table">
              <thead>
                <tr>${headCells}</tr>
              </thead>
              <tbody>${bodyRows}</tbody>
            </table>
          </div>

        </div>

        <div class="modal-actions">

          ${buttonHTML("Tutup", {
            variant: "outline",
            action: "close-modal"
          })}

          ${buttonHTML("Unduh CSV", {
            variant: "outline",
            action: "download-export"
          })}

          ${buttonHTML("Unduh PDF", {
            variant: "outline",
            action: "download-pdf"
          })}

          ${buttonHTML("Unduh Excel (.xlsx)", {
            action: "download-xlsx"
          })}

        </div>

      </div>

    </div>
  `;
}

/* =====================================================
   KETERANGAN OTOMATIS PENGGUNA
===================================================== */

// Pengguna tidak punya kolom deskripsi di formulir. Field "description"
// tetap diisi agar bentuk data seragam (lihat isDataItemArray):
// - pengguna baru           -> "Akun <role> EcoSort"
// - edit, teks masih bawaan -> ikut berubah bila role diganti
// - edit, teks sudah diubah -> dibiarkan apa adanya
function userAutoDescription(existing, role) {
  const auto = /^Akun .+ EcoSort$/;
  const previous = existing?.description;

  if (previous && !auto.test(previous)) {
    return previous;
  }

  return `Akun ${role || "User"} EcoSort`;
}

/* =====================================================
   COMPONENT: IMPOR DATA (CSV)
===================================================== */

function renderImportModal(kind, state) {
  const result = state?.result;
  const MAX_SHOWN = 50;
  const label = importKindLabel(kind);
  const nameLabel = kind === "guides" ? "Judul Panduan" : "Nama";

  let body = `
    <p class="import-help">
      Unggah file <b>.csv</b> berisi ${escapeHTML(label)}. Kolom wajib:
      <b>${nameLabel}</b>, <b>Jenis</b>, <b>Kategori</b>
      (${importCategories(kind).join(", ")}), dan <b>Deskripsi</b>.
      Kolom <b>Status</b> (Aktif / Nonaktif) boleh dikosongkan dan
      dianggap Aktif. Maksimal ${Math.round(IMPORT_MAX_BYTES / 1024 / 1024)} MB
      dan ${IMPORT_MAX_ROWS} baris.
    </p>

    <label class="field">
      <span>File CSV</span>
      <input
        type="file"
        accept=".csv,text/csv"
        data-import-file
      />
    </label>

    <button
      type="button"
      class="text-button"
      data-action="download-template"
    >
      Unduh template CSV
    </button>
  `;

  if (state?.error) {
    body += `<p class="import-error" role="alert">${escapeHTML(state.error)}</p>`;
  }

  if (result && !result.fatal) {
    const invalidRows = result.invalid.slice(0, MAX_SHOWN);

    body += `
      <div class="export-summary">
        <span><b>${result.rows.length}</b> baris dibaca</span>
        <span><b>${result.valid.length}</b> siap diimpor</span>
        <span><b>${result.invalid.length}</b> ditolak</span>
        <span class="export-file">${escapeHTML(state.fileName)}</span>
      </div>
    `;

    if (result.valid.length) {
      body += `
        <div class="table-scroll export-scroll">
          <table class="export-table">
            <thead>
              <tr>
                <th>${nameLabel}</th>
                <th>Jenis</th>
                <th>Kategori</th>
                <th>Status</th>
                <th>Deskripsi</th>
              </tr>
            </thead>
            <tbody>
              ${result.valid.slice(0, MAX_SHOWN).map(row => `
                <tr>
                  <td>${escapeHTML(row.name)}</td>
                  <td>${escapeHTML(row.type)}</td>
                  <td>${badgeHTML(row.category, exportTone({ key: "category" }, row.category))}</td>
                  <td>${badgeHTML(row.status, exportTone({ key: "status" }, row.status))}</td>
                  <td class="export-wide">${escapeHTML(row.description)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
        ${result.valid.length > MAX_SHOWN
          ? `<p class="import-help">Menampilkan ${MAX_SHOWN} dari ${result.valid.length} baris.</p>`
          : ""}
      `;
    }

    if (invalidRows.length) {
      body += `
        <div class="import-rejected">
          <b>Baris yang ditolak</b>
          <ul>
            ${invalidRows.map(row => `
              <li>Baris ${row.line}: ${escapeHTML(row.errors.join("; "))}</li>
            `).join("")}
          </ul>
          ${result.invalid.length > MAX_SHOWN
            ? `<p class="import-help">…dan ${result.invalid.length - MAX_SHOWN} baris lainnya.</p>`
            : ""}
        </div>
      `;
    }
  }

  const canImport = Boolean(result && !result.fatal && result.valid.length);

  return `
    <div
      class="modal-backdrop"
      data-action="backdrop-close"
      role="presentation"
    >
      <div
        class="modal modal-export"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-title"
        data-modal-content
      >
        <div class="modal-head">
          <div>
            <span class="detail-kicker">IMPOR DATA</span>
            <h3 id="import-title">Impor ${escapeHTML(label)} dari CSV</h3>
          </div>
          <button
            type="button"
            data-action="close-modal"
            aria-label="Tutup impor"
          >
            ${iconHTML("close")}
          </button>
        </div>

        <div class="modal-body export-body">${body}</div>

        <div class="modal-actions">
          ${buttonHTML("Batal", {
            variant: "outline",
            action: "close-modal"
          })}
          ${canImport
            ? buttonHTML(`Impor ${result.valid.length} data`, {
                action: "confirm-import"
              })
            : ""}
        </div>
      </div>
    </div>
  `;
}

/* =====================================================
   COMPONENT: ADD / EDIT / DELETE MODAL
===================================================== */

function renderModal({
  type,
  kind,
  title,
  item,
  serverBacked = false
}) {
  if (type === "delete") {
    return `
      <div
        class="modal-backdrop"
        data-action="backdrop-close"
        role="presentation"
      >

        <form
          class="modal"
          data-modal-form
          role="dialog"
          aria-modal="true"
          data-modal-content
        >

          <div class="modal-head">

            <div class="delete-icon">
              ${iconHTML("waste")}

              <h3>${escapeHTML(title)}</h3>

              <p>
                ${serverBacked
                  ? "Data akan dinonaktifkan di MySQL agar riwayat tetap tersimpan."
                  : "Tindakan ini tidak dapat dibatalkan. Data akan dihapus dari penyimpanan lokal."}
              </p>
            </div>

            <button
              type="button"
              data-action="close-modal"
              aria-label="Tutup modal"
            >
              ${iconHTML("close")}
            </button>

          </div>

          <div class="modal-actions">

            ${buttonHTML("Batal", {
              variant: "outline",
              action: "close-modal"
            })}

            ${buttonHTML("Ya, hapus", {
              variant: "danger",
              type: "submit"
            })}

          </div>

        </form>

      </div>
    `;
  }

  const form = item || {
    id: "",
    name: "",
    email: "",
    type: kind === "users" ? "User" : "",
    category: kind === "users" ? "User" : "",
    status: "Aktif",
    description: "",
    joined: "Hari ini"
  };

  const isUser = kind === "users";

  return `
    <div
      class="modal-backdrop"
      data-action="backdrop-close"
      role="presentation"
    >

      <form
        class="modal"
        data-modal-form
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        novalidate
        data-modal-content
      >

        <div class="modal-head">

          <div>
            <h3 id="modal-title">${escapeHTML(title)}</h3>
          </div>

          <button
            type="button"
            data-action="close-modal"
            aria-label="Tutup modal"
          >
            ${iconHTML("close")}
          </button>

        </div>

        <div class="modal-body">

          <label class="field">

            <span>${isUser ? "Nama lengkap" : "Nama / judul"}</span>

            <div class="input-wrap">
              <input
                name="name"
                value="${escapeHTML(form.name)}"
                placeholder="Masukkan nama data"
                data-first-input
              />
            </div>

            <small class="field-error" data-error="name"></small>

          </label>

          ${isUser
            ? `
              <label class="field">

                <span>Alamat email</span>

                <div class="input-wrap">
                  <input
                    name="email"
                    type="email"
                    value="${escapeHTML(form.email || "")}"
                    placeholder="nama@email.com"
                    ${item ? "readonly" : ""}
                  />
                </div>

                <small class="field-error" data-error="email"></small>

              </label>

              ${item
                ? ""
                : `
                  <label class="field">

                    <span>Kata sandi</span>

                    <div class="input-wrap">
                      <input
                        name="password"
                        type="password"
                        autocomplete="new-password"
                        placeholder="Minimal 8 karakter"
                      />
                    </div>

                    <small class="field-error" data-error="password"></small>

                  </label>
                `}
            `
            : `
              <label class="field">

                <span>Jenis / bentuk</span>

                <div class="input-wrap">
                  <input
                    name="type"
                    value="${escapeHTML(form.type)}"
                    placeholder="Contoh: Botol plastik"
                  />
                </div>

                <small class="field-error" data-error="type"></small>

              </label>
            `
          }

          <label class="field">

            <span>${isUser ? "Role" : "Kategori"}</span>

            <select name="category">

              ${isUser
                ? ["User", "Sub Admin"].map(value => `
                    <option
                      ${form.category === value ? "selected" : ""}
                    >${value}</option>
                  `).join("")
                : `
                  <option value="">Pilih kategori</option>
                  ${(kind === "dataset"
                    ? ["Organik", "Anorganik", "B3", "Residu"]
                    : ["Organik", "Anorganik", "Residu"]).map(value => `
                    <option
                      ${form.category === value ? "selected" : ""}
                    >${value}</option>
                  `).join("")}
                `
              }

            </select>

          </label>

          <label class="field">

            <span>Status</span>

            <select name="status">

              <option ${form.status === "Aktif" ? "selected" : ""}>
                Aktif
              </option>

              ${isUser
                ? `<option ${form.status === "Menunggu" ? "selected" : ""}>Menunggu</option>`
                : ""}

              <option ${form.status === "Nonaktif" ? "selected" : ""}>
                Nonaktif
              </option>

            </select>

          </label>

          ${isUser
            ? ""
            : `
              <label class="field">

                <span>Deskripsi</span>

                <textarea
                  name="description"
                  placeholder="Tambahkan deskripsi singkat..."
                >${escapeHTML(form.description)}</textarea>

                <small class="field-error" data-error="description"></small>

              </label>
            `
          }

        </div>

        <div class="modal-actions">

          ${buttonHTML("Batal", {
            variant: "outline",
            action: "close-modal"
          })}

          ${buttonHTML("Simpan perubahan", {
            type: "submit"
          })}

        </div>

      </form>

    </div>
  `;
}

/* =====================================================
   MAIN DATA PAGE CLASS
===================================================== */

export class DataPage {

  constructor({
    kind,
    serverBacked = false,
    onToast = () => {}
  }) {
    if (!isValidKind(kind)) {
      throw new Error(`Jenis data tidak valid: ${kind}`);
    }

    this.kind = kind;
    this.onToast = onToast;
    this.serverBacked =
      serverBacked && ["users", "waste", "guides", "dataset"].includes(kind);

    this.items = this.serverBacked ? [] : getInitialItems(kind);

    this.query = "";
    this.category = "Semua kategori";
    this.status = "Semua status";

    this.selected = [];
    this.pageIndex = 1;

    this.action = null;
    this.activeItem = null;
    this.importState = null;

    this.root = null;
    this.unsubscribe = null;
    this.unmountSelects = () => {};

    this.handleClick = this.handleClick.bind(this);
    this.handleInput = this.handleInput.bind(this);
    this.handleChange = this.handleChange.bind(this);
    this.handleSubmit = this.handleSubmit.bind(this);
    this.handleKeydown = this.handleKeydown.bind(this);
    this.handleStorage = this.handleStorage.bind(this);
  }

  /* ===================================================
     FILTERED DATA
  =================================================== */

  get filtered() {
    const term = this.query.trim().toLowerCase();

    return this.items.filter(item => {

      const matchesQuery =
        !term ||
        [
          item.name,
          item.email,
          item.type,
          item.description
        ]
          .filter(Boolean)
          .some(value =>
            String(value).toLowerCase().includes(term)
          );

      const matchesCategory =
        this.category === "Semua kategori" ||
        item.category === this.category;

      const matchesStatus =
        this.status === "Semua status" ||
        item.status === this.status;

      return (
        matchesQuery &&
        matchesCategory &&
        matchesStatus
      );
    });
  }

  get pageCount() {
    return Math.max(
      1,
      Math.ceil(this.filtered.length / PER_PAGE)
    );
  }

  get currentPage() {
    return Math.min(this.pageIndex, this.pageCount);
  }

  get visible() {
    return this.filtered.slice(
      (this.currentPage - 1) * PER_PAGE,
      this.currentPage * PER_PAGE
    );
  }

  /* ===================================================
     STORAGE
  =================================================== */

  persist() {
    if (this.serverBacked) return;

    writeLocal(
      `data-${this.kind}`,
      this.items
    );
  }

  async apiRequest(method, payload = null) {
    const resources = {
      users: "superadmin-users",
      waste: "waste-types",
      guides: "handling-guides",
      dataset: "dataset-items"
    };
    const resource = resources[this.kind];
    const options = {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Accept": "application/json" }
    };

    if (payload !== null) {
      options.headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(payload);
    }

    const response = await fetch(
      new URL(`../../api/${resource}.php`, import.meta.url),
      options
    );
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error("Respons server tidak berisi JSON yang valid.");
    }

    if (!data || typeof data !== "object" || !response.ok || !data.success) {
      const requestError = new Error(
        data?.message || "Permintaan gagal."
      );
      requestError.fields = data?.errors || {};
      throw requestError;
    }

    return data;
  }

  async loadServerItems({ notify = true } = {}) {
    if (!this.serverBacked) return true;

    try {
      const result = await this.apiRequest("GET");
      if (!Array.isArray(result.items)) {
        throw new Error("Respons data dari server tidak valid.");
      }

      this.items = result.items;
      const ids = new Set(this.items.map(item => item.id));
      this.selected = this.selected.filter(id => ids.has(id));
      this.update();
      return true;
    } catch (error) {
      console.error(`ECOSORT: Gagal memuat ${this.kind} dari MySQL.`, error);
      if (notify) {
        this.onToast(
          error.message || "Data gagal dimuat dari server.",
          "error"
        );
      }
      return false;
    }
  }

  /* ===================================================
     RENDER
  =================================================== */

  render() {
    const meta = META[this.kind];

    return `
      ${renderPageTitle(this.kind)}

      ${this.kind === "dataset"
        ? renderDatasetSummary(this.items)
        : ""
      }

      <div class="panel table-panel">

        ${renderToolbar({
          kind: this.kind,
          query: this.query,
          category: this.category,
          status: this.status
        })}

        ${renderSelectionBar(this.selected)}

        ${renderTable(
          {
            kind: this.kind,
            selected: this.selected,
            currentPage: this.currentPage,
            pageCount: this.pageCount
          },
          this.filtered,
          this.visible
        )}

      </div>

      ${this.renderActionModal()}
    `;
  }

  renderActionModal() {
    if (!this.action) return "";

    if (this.action === "export") {
      return renderExportModal({
        kind: this.kind,
        items: this.filtered,
        filtered:
          Boolean(this.query.trim()) ||
          this.category !== "Semua kategori" ||
          this.status !== "Semua status"
      });
    }

    if (this.action === "import") {
      return renderImportModal(this.kind, this.importState);
    }

    if (this.action === "view" && this.activeItem) {
      return renderItemDetail(
        this.activeItem,
        this.kind
      );
    }

    if (this.action === "delete" && this.activeItem) {
      return renderModal({
        type: "delete",
        kind: this.kind,
        title: `Hapus ${this.activeItem.name}?`,
        item: this.activeItem,
        serverBacked: this.serverBacked
      });
    }

    if (
      this.action === "add" ||
      this.action === "edit"
    ) {
      return renderModal({
        type: this.action,
        kind: this.kind,
        title: `${this.action === "add" ? "Tambah" : "Edit"} ${
          this.kind === "users"
            ? "pengguna"
            : this.kind === "guides"
              ? "panduan"
              : "data sampah"
        }`,
        item: this.activeItem
      });
    }

    return "";
  }

  mount(root) {
    if (!root) {
      throw new Error("Elemen root DataPage tidak ditemukan.");
    }

    this.destroy();

    this.root = root;

    this.root.addEventListener("click", this.handleClick);
    this.root.addEventListener("input", this.handleInput);
    this.root.addEventListener("change", this.handleChange);
    this.root.addEventListener("submit", this.handleSubmit);

    window.addEventListener("keydown", this.handleKeydown);
    window.addEventListener("storage", this.handleStorage);

    this.update();
    if (this.serverBacked) {
      this.loadServerItems();
    }

    return () => this.destroy();
  }

  update() {
    if (!this.root) return;

    // Lepas dropdown kustom lama sebelum HTML dirender ulang
    this.unmountSelects();

    this.root.innerHTML = this.render();

    // Dropdown filter/form berwarna biru (select asli tetap dipakai)
    this.unmountSelects = mountCustomSelects(this.root);

    if (this.action && this.action !== "view") {
      this.root.querySelector("[data-first-input]")?.focus();
    }
  }

  destroy() {
    if (!this.root) return;

    this.root.removeEventListener("click", this.handleClick);
    this.root.removeEventListener("input", this.handleInput);
    this.root.removeEventListener("change", this.handleChange);
    this.root.removeEventListener("submit", this.handleSubmit);

    window.removeEventListener("keydown", this.handleKeydown);
    window.removeEventListener("storage", this.handleStorage);

    this.unmountSelects();
    this.unmountSelects = () => {};

    this.root = null;
  }

  /* ===================================================
     ACTION MANAGEMENT
  =================================================== */

  openAction(action, item = null) {
    this.activeItem = item;
    this.action = action;
    this.update();
  }

  closeAction() {
    this.action = null;
    this.activeItem = null;
    this.importState = null;
    this.update();
  }

  /* ===================================================
     IMPOR DATA (CSV)
  =================================================== */

  openImport() {
    if (!IMPORT_KINDS.includes(this.kind)) return;

    this.importState = null;
    this.openAction("import");
  }

  async handleImportFile(file) {
    if (!file) return;

    if (file.size > IMPORT_MAX_BYTES) {
      this.importState = {
        error: "Ukuran file melebihi batas 1 MB."
      };
      this.update();
      return;
    }

    if (!/\.csv$/i.test(file.name)) {
      this.importState = {
        error: "Format file harus .csv. Simpan dari Excel lewat Save As > CSV."
      };
      this.update();
      return;
    }

    try {
      const text = await file.text();
      const result = analyzeImport(this.kind, text, this.items);

      this.importState = result.fatal
        ? { error: result.fatal, fileName: file.name }
        : { result, fileName: file.name };
    } catch (error) {
      console.error("ECOSORT: Gagal membaca file impor.", error);
      this.importState = { error: "File tidak dapat dibaca." };
    }

    this.update();
  }

  async confirmImport() {
    const result = this.importState?.result;

    if (!result?.valid.length) return;

    if (this.serverBacked) {
      let saved = 0;
      let firstError = "";

      for (const row of result.valid) {
        try {
          await this.apiRequest("POST", row.item);
          saved += 1;
        } catch (error) {
          firstError = firstError || error.message;
        }
      }

      this.importState = null;
      this.action = null;
      this.activeItem = null;
      this.pageIndex = 1;
      const loaded = await this.loadServerItems({ notify: false });

      if (saved === result.valid.length && loaded) {
        this.onToast(`${saved} data berhasil disimpan ke MySQL.`);
      } else {
        const detail = firstError || (
          loaded ? "Sebagian data ditolak server." : "Daftar gagal dimuat ulang."
        );
        this.onToast(
          `${saved} dari ${result.valid.length} data berhasil disimpan. ${detail}`,
          "error"
        );
      }
      return;
    }

    const stamp = Date.now();

    const created = result.valid.map((row, index) => ({
      ...row.item,
      id: `${this.kind.toUpperCase()}-${stamp}-${index + 1}`
    }));

    const previous = this.items;
    this.items = [...created, ...this.items];

    try {
      writeLocal(`data-${this.kind}`, this.items);
    } catch (error) {
      console.error("ECOSORT: Gagal menyimpan hasil impor.", error);
      this.items = previous;
      this.onToast(
        "Penyimpanan penuh, impor dibatalkan.",
        "error"
      );
      return;
    }

    logActivity({
      type: "content-add",
      title: `${META[this.kind][0]} diimpor`,
      detail: `Format CSV · ${created.length} berhasil, ${result.invalid.length} ditolak`
    });

    this.onToast(
      `${created.length} data berhasil diimpor`
    );

    this.importState = null;
    this.action = null;
    this.activeItem = null;
    this.pageIndex = 1;

    this.update();
  }

  downloadImportTemplate() {
    downloadFile(
      `ecosort-template-impor-${this.kind}.csv`,
      "\uFEFF" + importTemplate(this.kind)
    );
  }

  /* ===================================================
     SAVE DATA
  =================================================== */

  async saveItem(payload) {
    if (!payload) return;

    if (this.serverBacked) {
      const isEdit = this.action === "edit" && this.activeItem;
      const form = this.root?.querySelector("[data-modal-form]");

      try {
        const result = await this.apiRequest(
          isEdit ? "PUT" : "POST",
          payload
        );
        this.action = null;
        this.activeItem = null;
        this.pageIndex = 1;
        const loaded = await this.loadServerItems({ notify: false });

        if (loaded) {
          this.onToast(result.message || "Data berhasil disimpan.");
        } else {
          this.onToast(
            `${result.message || "Data berhasil disimpan."} Daftar gagal dimuat ulang.`,
            "error"
          );
        }
      } catch (error) {
        console.error(`ECOSORT: Gagal menyimpan ${this.kind} ke MySQL.`, error);
        Object.entries(error.fields || {}).forEach(([field, message]) => {
          const errorElement = form?.querySelector(`[data-error="${field}"]`);
          if (errorElement) errorElement.textContent = message;
        });
        this.onToast(error.message || "Data gagal disimpan.", "error");
      }
      return;
    }

    if (this.action === "edit" && this.activeItem) {

      this.items = this.items.map(item =>
        item.id === this.activeItem.id
          ? {
              ...payload,
              id: item.id
            }
          : item
      );

      // Role dan nama harus ikut berubah di akun login, bukan hanya di daftar
      if (this.kind === "users") {
        try {
          updateAccountProfile(this.activeItem.email, {
            name: payload.name,
            role: payload.category
          });
        } catch (error) {
          console.error("ECOSORT: Akun login gagal diperbarui.", error);
        }
      }

      logActivity({
        type: "content-edit",
        title: `${META[this.kind][0]} diperbarui`,
        detail: `${payload.name} (${this.activeItem.id})`
      });

      this.onToast(
        `${payload.name} berhasil diperbarui`
      );

    } else {

      const created = {
        ...payload,
        id: `${this.kind.toUpperCase()}-${Date.now()}`
      };

      this.items = [
        created,
        ...this.items
      ];

      logActivity({
        type: "content-add",
        title: `${META[this.kind][0]} ditambahkan`,
        detail: `${payload.name} (${created.id})`
      });

      this.onToast(
        `${payload.name} berhasil ditambahkan`
      );
    }

    this.persist();

    this.action = null;
    this.activeItem = null;

    this.pageIndex = 1;

    this.update();
  }

  /* ===================================================
     DELETE DATA
  =================================================== */

  async deleteItem() {
    if (!this.activeItem) return;

    const name = this.activeItem.name;
    const id = this.activeItem.id;

    if (this.serverBacked) {
      try {
        const result = await this.apiRequest("DELETE", { id });
        this.action = null;
        this.activeItem = null;
        this.selected = this.selected.filter(selectedId => selectedId !== id);
        const loaded = await this.loadServerItems({ notify: false });

        if (loaded) {
          this.onToast(result.message || `${name} berhasil dinonaktifkan.`);
        } else {
          this.onToast(
            `${result.message || `${name} berhasil dinonaktifkan.`} Daftar gagal dimuat ulang.`,
            "error"
          );
        }
      } catch (error) {
        console.error(`ECOSORT: Gagal menonaktifkan ${this.kind}.`, error);
        this.onToast(error.message || "Data gagal dinonaktifkan.", "error");
      }
      return;
    }

    // Akun login ikut dihapus agar pengguna yang dihapus tidak bisa masuk lagi
    if (this.kind === "users") {
      removeAccount(this.activeItem.email);
    }

    this.items = this.items.filter(
      item => item.id !== id
    );

    this.selected = this.selected.filter(
      selectedId => selectedId !== id
    );

    this.persist();

    logActivity({
      type: "content-delete",
      title: `${META[this.kind][0]} dihapus`,
      detail: `${name} (${id})`
    });

    this.onToast(
      `${name} berhasil dihapus`
    );

    this.action = null;
    this.activeItem = null;

    this.update();
  }

  /* ===================================================
     EXPORT CSV
  =================================================== */

  // Tombol "Ekspor": tampilkan pratinjau tabel lebih dulu
  exportItems() {
    if (!this.filtered.length) {
      this.onToast(
        "Tidak ada data untuk diekspor",
        "error"
      );

      return;
    }

    this.openAction("export");
  }

  // Tombol "Unduh CSV" di dalam pratinjau
  downloadExport() {
    const items = this.filtered;

    if (!items.length) {
      this.onToast(
        "Tidak ada data untuk diekspor",
        "error"
      );

      return;
    }

    // BOM agar Excel membaca karakter UTF-8 dengan benar
    downloadFile(
      exportFileName(this.kind),
      "\uFEFF" + toCsv(exportRows(this.kind, items))
    );

    logActivity({
      type: "export",
      title: `${META[this.kind][0]} diekspor`,
      detail: `Format CSV · ${items.length} data`
    });

    this.onToast(
      `${items.length} data berhasil diekspor`
    );

    this.closeAction();
  }

  // Tombol "Unduh PDF": laporan siap cetak sesuai data yang difilter
  downloadPdf() {
    const items = this.filtered;

    if (!items.length) {
      this.onToast(
        "Tidak ada data untuk diekspor",
        "error"
      );

      return;
    }

    try {
      const result = downloadListReportPdf({
        kind: this.kind,
        columns: exportColumns(this.kind),
        items,
        filtered:
          Boolean(this.query.trim()) ||
          this.category !== "Semua kategori" ||
          this.status !== "Semua status"
      });

      this.onToast(
        result.message,
        result.ok ? "success" : "error"
      );

      if (result.ok) {
        this.closeAction();
      }
    } catch (error) {
      console.error("ECOSORT: Ekspor PDF gagal.", error);

      this.onToast(
        "PDF gagal dibuat. Silakan coba kembali.",
        "error"
      );
    }
  }

  // Tombol "Unduh Excel": tabel rapi dengan lebar kolom otomatis
  downloadXlsx() {
    const items = this.filtered;

    if (!items.length) {
      this.onToast(
        "Tidak ada data untuk diekspor",
        "error"
      );

      return;
    }

    downloadBlob(
      exportXlsxName(this.kind),
      buildXlsx(
        exportRows(this.kind, items),
        META[this.kind][0]
      )
    );

    logActivity({
      type: "export",
      title: `${META[this.kind][0]} diekspor`,
      detail: `Format Excel · ${items.length} data`
    });

    this.onToast(
      `${items.length} data berhasil diekspor ke Excel`
    );

    this.closeAction();
  }

  /* ===================================================
     FILTER RESET
  =================================================== */

  resetFilters() {
    this.query = "";
    this.category = "Semua kategori";
    this.status = "Semua status";

    this.pageIndex = 1;

    this.update();
  }

  /* ===================================================
     SELECTION
  =================================================== */

  toggleAll(checked) {
    const visibleIds = this.visible.map(
      item => item.id
    );

    this.selected = checked
      ? Array.from(
          new Set([
            ...this.selected,
            ...visibleIds
          ])
        )
      : this.selected.filter(
          id => !visibleIds.includes(id)
        );

    this.update();
  }

  toggleSelected(id, checked) {
    this.selected = checked
      ? [...new Set([...this.selected, id])]
      : this.selected.filter(
          selectedId => selectedId !== id
        );

    this.update();
  }

  /* ===================================================
     FORM VALIDATION
  =================================================== */

  validateForm(formData) {
    const errors = {};

    if (formData.name.trim().length < 3) {
      errors.name = "Nama minimal 3 karakter.";
    }

    if (
      this.kind === "users" &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
        formData.email || ""
      )
    ) {
      errors.email = "Email tidak valid.";
    }

    // Pengguna baru wajib punya kata sandi agar bisa langsung masuk
    if (
      this.kind === "users" &&
      !this.activeItem &&
      (formData.password || "").length < 8
    ) {
      errors.password = "Kata sandi minimal 8 karakter.";
    }

    if (
      this.kind !== "users" &&
      formData.type.trim().length < 2
    ) {
      errors.type = "Jenis wajib diisi.";
    }

    if (
      this.kind !== "users" &&
      (formData.description || "").trim().length < 5
    ) {
      errors.description = "Deskripsi minimal 5 karakter.";
    }

    return errors;
  }

  /* ===================================================
     EVENT: INPUT
  =================================================== */

  handleInput(event) {
    const target = event.target;

    if (target.dataset.input === "query") {
      this.query = target.value;
      this.pageIndex = 1;

      const position = target.selectionStart;

      this.update();

      const newInput = this.root.querySelector(
        '[data-input="query"]'
      );

      newInput?.focus();

      if (position !== null) {
        newInput?.setSelectionRange(position, position);
      }
    }
  }

  /* ===================================================
     EVENT: CHANGE
  =================================================== */

  handleChange(event) {
    const target = event.target;

    if (target.matches("[data-import-file]")) {
      this.handleImportFile(target.files?.[0]);
      return;
    }

    if (target.dataset.input === "category") {
      this.category = target.value;
      this.pageIndex = 1;
      this.update();
    }

    if (target.dataset.input === "status") {
      this.status = target.value;
      this.pageIndex = 1;
      this.update();
    }

    if (target.dataset.input === "select-all") {
      this.toggleAll(target.checked);
    }

    if (target.dataset.selectId) {
      this.toggleSelected(
        target.dataset.selectId,
        target.checked
      );
    }
  }

  /* ===================================================
     EVENT: CLICK
  =================================================== */

  handleClick(event) {
    const pageButton = event.target.closest("[data-page]");

    if (pageButton && this.root.contains(pageButton)) {
      const page = Number(pageButton.dataset.page);

      if (Number.isInteger(page)) {
        this.pageIndex = Math.max(
          1,
          Math.min(this.pageCount, page)
        );

        this.update();
      }

      return;
    }

    const actionButton = event.target.closest("[data-action]");

    if (!actionButton || !this.root.contains(actionButton)) {
      return;
    }

    const action = actionButton.dataset.action;

    switch (action) {

      case "add":
        this.openAction("add");
        break;

      case "import":
        this.openImport();
        break;

      case "confirm-import":
        this.confirmImport();
        break;

      case "download-template":
        this.downloadImportTemplate();
        break;

      case "export":
        this.exportItems();
        break;

      case "download-export":
        this.downloadExport();
        break;

      case "download-xlsx":
        this.downloadXlsx();
        break;

      case "download-pdf":
        this.downloadPdf();
        break;

      case "reset":
        this.resetFilters();
        break;

      case "clear-selection":
        this.selected = [];
        this.update();
        break;

      case "view":
      case "edit":
      case "delete": {
        const item = this.items.find(
          entry => entry.id === actionButton.dataset.id
        );

        if (item) {
          this.openAction(action, item);
        }

        break;
      }

      case "close-modal":
        this.closeAction();
        break;

      case "backdrop-close":
        if (event.target === actionButton) {
          this.closeAction();
        }
        break;

      case "edit-from-detail":
        this.openAction("edit", this.activeItem);
        break;
    }
  }

  /* ===================================================
     EVENT: SUBMIT
  =================================================== */

  handleSubmit(event) {
    if (!event.target.matches("[data-modal-form]")) {
      return;
    }

    event.preventDefault();

    if (this.action === "delete") {
      this.deleteItem();
      return;
    }

    const formData = Object.fromEntries(
      new FormData(event.target).entries()
    );

    const errors = this.validateForm(formData);

    Object.entries(errors).forEach(([field, message]) => {
      const errorElement = event.target.querySelector(
        `[data-error="${field}"]`
      );

      if (errorElement) {
        errorElement.textContent = message;
      }
    });

    if (Object.keys(errors).length) {
      return;
    }

    // Kata sandi tidak ikut disimpan di daftar pengguna
    const { password, ...formFields } = formData;

    const payload = {
      ...(this.activeItem || {}),
      ...formFields,
      // Email adalah kunci akun login, jadi tidak diubah lewat edit
      ...(this.kind === "users" && this.activeItem
        ? { email: this.activeItem.email }
        : {}),
      name: formData.name.trim(),
      type:
        this.kind === "users"
          ? formData.category
          : formData.type.trim(),
      description:
        this.kind === "users"
          ? userAutoDescription(this.activeItem, formData.category)
          : formData.description.trim()
    };

    if (this.serverBacked) {
      const requestPayload = this.kind === "users"
        ? {
            id: payload.id,
            name: payload.name,
            email: payload.email,
            role: payload.category,
            status: payload.status,
            ...(!this.activeItem ? { password } : {})
          }
        : payload;
      this.saveItem(requestPayload);
      return;
    }

    // Pengguna baru: buat akun login (email + kata sandi) lebih dulu,
    // supaya bisa langsung masuk tanpa registrasi.
    if (this.kind === "users" && !this.activeItem) {
      if (this.creatingAccount) return;
      this.creatingAccount = true;

      const form = event.target;

      createManagedAccount({
        name: payload.name,
        email: payload.email,
        password,
        role: payload.category
      }).then(result => {
        this.creatingAccount = false;

        if (!result.success) {
          Object.entries(result.errors || {}).forEach(([field, message]) => {
            const errorElement = form.querySelector(
              `[data-error="${field}"]`
            );

            if (errorElement) errorElement.textContent = message;
          });

          if (result.message) this.onToast(result.message, "error");

          return;
        }

        this.saveItem(payload);
      });

      return;
    }

    this.saveItem(payload);
  }

  /* ===================================================
     EVENT: STORAGE (perubahan dari tab lain)
  =================================================== */

  // Saat ada akun baru terdaftar di tab lain, daftar pengguna ikut diperbarui
  // tanpa perlu memuat ulang halaman.
  handleStorage(event) {
    if (
      this.kind !== "users" ||
      event.key !== `${STORAGE_PREFIX}data-users`
    ) {
      return;
    }

    this.items = getInitialItems(this.kind);

    const ids = new Set(this.items.map(item => item.id));
    this.selected = this.selected.filter(id => ids.has(id));

    // Jangan render ulang saat formulir sedang terbuka agar isian tidak hilang
    if (!this.action) {
      this.update();
    }
  }

  /* ===================================================
     EVENT: ESCAPE
  =================================================== */

  handleKeydown(event) {
    if (
      event.key === "Escape" &&
      this.action
    ) {
      this.closeAction();
    }
  }
}

/* =====================================================
   CONVENIENCE RENDERER
===================================================== */

export function createDataPage(options) {
  return new DataPage(options);
}