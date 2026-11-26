/* =====================================================
   ECOSORT - IMPOR DATA (CSV)
   Dipakai halaman Data Sampah, Panduan Penanganan, dan Dataset.
   Membaca CSV, memvalidasi tiap baris, dan menyiapkan item baru.
   Penyimpanan dilakukan oleh DataPage setelah pengguna konfirmasi.
===================================================== */

export const IMPORT_MAX_BYTES = 1024 * 1024; // 1 MB
export const IMPORT_MAX_ROWS = 1000;

export const IMPORT_KINDS = ["waste", "guides", "dataset"];

const STATUS_ALLOWED = ["Aktif", "Nonaktif"];

const CATEGORIES = {
  waste: ["Organik", "Anorganik", "Residu"],
  guides: ["Organik", "Anorganik", "Residu"],
  dataset: ["Organik", "Anorganik", "B3", "Residu"]
};

// Nama kolom yang dikenali (huruf kecil, tanpa spasi/simbol)
const HEADER_ALIASES = {
  name: ["nama", "namasampah", "judul", "judulpanduan", "namajudul", "name", "title"],
  type: ["jenis", "jenisbentuk", "bentuk", "type"],
  category: ["kategori", "category"],
  status: ["status"],
  description: ["deskripsi", "description", "keterangan"]
};

export function importKindLabel(kind) {
  return {
    waste: "data sampah",
    guides: "panduan penanganan",
    dataset: "dataset"
  }[kind] || "data";
}

export function importCategories(kind) {
  return CATEGORIES[kind] || [];
}

/* ---------- Parser CSV (kutip, koma/titik koma, BOM) ---------- */

export function parseCsv(text) {
  const source = String(text || "").replace(/^\uFEFF/, "");

  // Excel Indonesia menyimpan CSV dengan pemisah ";"
  const firstLine = source.split(/\r?\n/, 1)[0] || "";
  const delimiter =
    (firstLine.match(/;/g) || []).length >
    (firstLine.match(/,/g) || []).length
      ? ";"
      : ",";

  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < source.length; i++) {
    const char = source[i];

    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter(r => r.some(value => String(value).trim() !== ""));
}

function normalizeHeader(value) {
  return String(value || "").toLowerCase().replace(/[^a-z]/g, "");
}

function matchCase(value, allowed) {
  const target = String(value || "").trim().toLowerCase();
  return allowed.find(item => item.toLowerCase() === target) || "";
}

// Kunci pembanding untuk mendeteksi data ganda
function duplicateKey(kind, item) {
  const parts = [item.name, item.category];

  // Dataset boleh punya nama sama dengan deskripsi (sampel) berbeda
  if (kind === "dataset") parts.push(item.description);

  return parts
    .map(part => String(part || "").trim().toLowerCase())
    .join("|");
}

/* ---------- Validasi & pembuatan item ---------- */

/**
 * @param {string} kind           waste | guides | dataset
 * @param {string} text           isi file CSV
 * @param {Array}  existingItems  data yang sudah ada (cek data ganda)
 */
export function analyzeImport(kind, text, existingItems = []) {
  const empty = { rows: [], valid: [], invalid: [] };

  if (!IMPORT_KINDS.includes(kind)) {
    return { ...empty, fatal: "Jenis data tidak mendukung impor." };
  }

  const table = parseCsv(text);

  if (table.length < 2) {
    return { ...empty, fatal: "File kosong atau hanya berisi baris judul." };
  }

  if (table.length - 1 > IMPORT_MAX_ROWS) {
    return { ...empty, fatal: `Maksimal ${IMPORT_MAX_ROWS} baris per impor.` };
  }

  const headers = table[0].map(normalizeHeader);
  const column = {};

  Object.entries(HEADER_ALIASES).forEach(([field, aliases]) => {
    const index = headers.findIndex(h => aliases.includes(h));
    if (index >= 0) column[field] = index;
  });

  const required = ["name", "type", "category", "description"];
  const labels = {
    name: kind === "guides" ? "Judul Panduan" : "Nama",
    type: "Jenis",
    category: "Kategori",
    description: "Deskripsi"
  };
  const missing = required.filter(field => column[field] === undefined);

  if (missing.length) {
    return {
      ...empty,
      fatal: `Kolom wajib tidak ditemukan: ${missing.map(f => labels[f]).join(", ")}.`
    };
  }

  const categories = CATEGORIES[kind];
  const seen = new Set(
    existingItems.map(item => duplicateKey(kind, item))
  );

  const rows = table.slice(1).map((cells, index) => {
    const get = field =>
      column[field] === undefined
        ? ""
        : String(cells[column[field]] ?? "").trim();

    const name = get("name");
    const type = get("type");
    const categoryRaw = get("category");
    const statusRaw = get("status");
    const description = get("description");

    const category = matchCase(categoryRaw, categories);
    const status = statusRaw ? matchCase(statusRaw, STATUS_ALLOWED) : "Aktif";

    // Aturan sama dengan form tambah/edit di DataPage
    const errors = [];

    if (name.length < 3) errors.push("Nama minimal 3 karakter");
    if (type.length < 2) errors.push("Jenis wajib diisi");

    if (!categoryRaw) errors.push("Kategori wajib diisi");
    else if (!category) {
      errors.push(`Kategori harus salah satu dari: ${categories.join(", ")}`);
    }

    if (statusRaw && !status) errors.push("Status harus Aktif atau Nonaktif");
    if (description.length < 5) errors.push("Deskripsi minimal 5 karakter");

    const item = { name, type, category, status, description };

    if (!errors.length) {
      const key = duplicateKey(kind, item);

      if (seen.has(key)) errors.push("Data sudah ada");
      else seen.add(key);
    }

    return {
      line: index + 2, // nomor baris di file (judul = baris 1)
      ...item,
      errors,
      item: errors.length ? null : item
    };
  });

  return {
    rows,
    valid: rows.filter(r => !r.errors.length),
    invalid: rows.filter(r => r.errors.length)
  };
}

/* ---------- Template CSV ---------- */

export function importTemplate(kind) {
  const nameLabel = kind === "guides" ? "Judul Panduan" : "Nama";

  const examples = {
    waste: [
      ["Kulit pisang", "Sisa makanan", "Organik", "Aktif", "Material utama: bahan alami."],
      ["Botol air mineral", "Botol plastik", "Anorganik", "Aktif", "Material utama: plastik PET."]
    ],
    guides: [
      ["Cara membuat kompos", "Sisa makanan", "Organik", "Aktif", "Panduan praktis membuat kompos dari sisa dapur."],
      ["Daur ulang botol PET", "Botol plastik", "Anorganik", "Aktif", "Panduan membersihkan dan memilah botol PET."]
    ],
    dataset: [
      ["Ampas kopi", "Sisa minuman", "Organik", "Aktif", "Ampas kopi sisa seduhan yang sudah dingin."],
      ["Baterai bekas", "Limbah elektronik", "B3", "Aktif", "Baterai bekas remote televisi yang sudah habis."]
    ]
  }[kind] || [];

  const escape = value => `"${String(value).replace(/"/g, '""')}"`;

  return [
    [nameLabel, "Jenis", "Kategori", "Status", "Deskripsi"],
    ...examples
  ].map(row => row.map(escape).join(",")).join("\r\n");
}
