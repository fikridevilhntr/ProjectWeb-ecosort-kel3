/* =====================================================
   ECOSORT - PEMBUAT FILE PDF TANPA LIBRARY
   Sama seperti xlsx.js, modul ini tidak membutuhkan library
   eksternal sehingga tetap berjalan saat dibuka offline.
   Memakai font standar PDF (Helvetica) sehingga tidak ada
   font yang perlu disematkan. Fitur: kop halaman, kartu
   ringkasan, tabel dengan teks yang dibungkus otomatis,
   header tabel diulang di tiap halaman, serta nomor halaman.
===================================================== */

/* ---------- UKURAN HALAMAN (satuan: point, A4 portrait) ---------- */

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 42;
const CONTENT_W = PAGE_W - MARGIN * 2;
const FOOTER_H = 34;
const BOTTOM = PAGE_H - FOOTER_H - 14;

/* ---------- WARNA (RGB 0-1) ---------- */

const hex = value => [
  parseInt(value.slice(1, 3), 16) / 255,
  parseInt(value.slice(3, 5), 16) / 255,
  parseInt(value.slice(5, 7), 16) / 255
];

const COLOR = {
  brand: hex("#166534"),
  brandSoft: hex("#f0fdf4"),
  text: hex("#0f172a"),
  muted: hex("#64748b"),
  line: hex("#e2e8f0"),
  zebra: hex("#f8fafc"),
  white: hex("#ffffff")
};

/* ---------- LEBAR HURUF HELVETICA (per 1000 unit, ASCII 32-126) ---------- */

const W_REGULAR = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584
];

const W_BOLD = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
  333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
  611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584
];

/* ---------- PENYANDIAN TEKS (WinAnsi / Windows-1252) ---------- */

// Karakter Unicode di luar Latin-1 yang punya kode di WinAnsi
const CP1252 = {
  "\u20ac": 0x80, "\u201a": 0x82, "\u0192": 0x83, "\u201e": 0x84,
  "\u2026": 0x85, "\u2020": 0x86, "\u2021": 0x87, "\u02c6": 0x88,
  "\u2030": 0x89, "\u0160": 0x8a, "\u2039": 0x8b, "\u0152": 0x8c,
  "\u017d": 0x8e, "\u2018": 0x91, "\u2019": 0x92, "\u201c": 0x93,
  "\u201d": 0x94, "\u2022": 0x95, "\u2013": 0x96, "\u2014": 0x97,
  "\u02dc": 0x98, "\u2122": 0x99, "\u0161": 0x9a, "\u203a": 0x9b,
  "\u0153": 0x9c, "\u017e": 0x9e, "\u0178": 0x9f
};

// Mengubah teks apa pun menjadi string "satu karakter = satu byte" (WinAnsi).
// Karakter yang tidak didukung diganti "?" agar dokumen tetap valid.
function encodeText(value) {
  let out = "";

  for (const char of String(value ?? "").normalize("NFC")) {
    const code = char.codePointAt(0);

    if (code === 9) out += " ";
    else if (code < 32 || code === 127) out += "";
    else if (code < 128) out += char;
    // 0x80-0x9F: byte WinAnsi hasil encode sebelumnya (supaya aman dipanggil ulang)
    else if (code >= 128 && code <= 159) out += char;
    else if (code >= 160 && code <= 255) out += char;
    else if (CP1252[char]) out += String.fromCharCode(CP1252[char]);
    else out += "?";
  }

  return out;
}

// Lebar simbol WinAnsi yang umum dipakai: [reguler, tebal]
const W_SYMBOL = {
  0x85: [1000, 1000], 0x91: [222, 278], 0x92: [222, 278],
  0x93: [333, 500], 0x94: [333, 500], 0x95: [350, 350],
  0x96: [556, 556], 0x97: [1000, 1000]
};

function charWidth(char, bold) {
  const code = char.charCodeAt(0);

  if (code >= 32 && code <= 126) {
    return (bold ? W_BOLD : W_REGULAR)[code - 32];
  }

  if (W_SYMBOL[code]) {
    return W_SYMBOL[code][bold ? 1 : 0];
  }

  // Huruf beraksen dan simbol lain: perkiraan lebar rata-rata
  return 556;
}

function textWidth(text, size, bold) {
  let total = 0;

  for (let i = 0; i < text.length; i++) {
    total += charWidth(text[i], bold);
  }

  return (total * size) / 1000;
}

// Membungkus teks menjadi beberapa baris sesuai lebar yang tersedia
function wrapText(value, maxWidth, size, bold) {
  const text = encodeText(value).replace(/\s+/g, " ").trim();

  if (!text) return [""];

  const lines = [];
  let line = "";

  const pushLongWord = word => {
    let chunk = "";

    for (const char of word) {
      if (textWidth(chunk + char, size, bold) > maxWidth && chunk) {
        lines.push(chunk);
        chunk = char;
      } else {
        chunk += char;
      }
    }

    return chunk;
  };

  for (const word of text.split(" ")) {
    const attempt = line ? `${line} ${word}` : word;

    if (textWidth(attempt, size, bold) <= maxWidth) {
      line = attempt;
      continue;
    }

    if (line) lines.push(line);

    line = textWidth(word, size, bold) > maxWidth
      ? pushLongWord(word)
      : word;
  }

  if (line) lines.push(line);

  return lines;
}

const escapePdf = value =>
  value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");

const num = value => Number(value.toFixed(2));

const rgb = color => color.map(c => num(c)).join(" ");

/* =====================================================
   KELAS DOKUMEN
===================================================== */

class PdfDocument {
  constructor({ title = "", author = "", runningTitle = "" } = {}) {
    this.title = title;
    this.author = author;
    this.runningTitle = runningTitle;
    this.pages = [];
    this.ops = null;
    this.y = 0;
    this.addPage();
  }

  /* ----- halaman ----- */

  addPage() {
    this.ops = [];
    this.pages.push(this.ops);
    this.y = MARGIN;

    // Halaman kedua dan seterusnya memakai kop kecil
    if (this.pages.length > 1 && this.runningTitle) {
      this.text(this.runningTitle, MARGIN, this.y + 8, {
        size: 8,
        color: COLOR.muted
      });
      this.hline(this.y + 15, MARGIN, PAGE_W - MARGIN, COLOR.line);
      this.y += 30;
    }
  }

  ensureSpace(height) {
    if (this.y + height > BOTTOM) {
      this.addPage();
      return true;
    }

    return false;
  }

  /* ----- primitif gambar ----- */

  // (x, baseline) dalam koordinat dari atas halaman
  text(value, x, baseline, { size = 9, bold = false, color = COLOR.text, align = "left", width = 0 } = {}) {
    const content = encodeText(value);
    if (!content) return;

    let px = x;
    const measured = textWidth(content, size, bold);

    if (align === "center") px = x + (width - measured) / 2;
    if (align === "right") px = x + width - measured;

    this.ops.push(
      `BT /${bold ? "F2" : "F1"} ${size} Tf ${rgb(color)} rg ` +
      `${num(px)} ${num(PAGE_H - baseline)} Td (${escapePdf(content)}) Tj ET`
    );
  }

  rect(x, top, w, h, color) {
    this.ops.push(
      `${rgb(color)} rg ${num(x)} ${num(PAGE_H - top - h)} ${num(w)} ${num(h)} re f`
    );
  }

  strokeRect(x, top, w, h, color, lineWidth = 0.8) {
    this.ops.push(
      `${rgb(color)} RG ${lineWidth} w ` +
      `${num(x)} ${num(PAGE_H - top - h)} ${num(w)} ${num(h)} re S`
    );
  }

  hline(top, x1, x2, color, lineWidth = 0.6) {
    this.ops.push(
      `${rgb(color)} RG ${lineWidth} w ` +
      `${num(x1)} ${num(PAGE_H - top)} m ${num(x2)} ${num(PAGE_H - top)} l S`
    );
  }

  /* ----- komponen tingkat tinggi ----- */

  // Kop halaman pertama: pita hijau berisi nama aplikasi dan judul laporan
  banner(title, subtitle) {
    this.rect(0, 0, PAGE_W, 92, COLOR.brand);
    this.text("EcoSort", MARGIN, 36, { size: 11, bold: true, color: hex("#bbf7d0") });
    this.text(title, MARGIN, 62, { size: 20, bold: true, color: COLOR.white });

    if (subtitle) {
      this.text(subtitle, MARGIN, 80, { size: 9, color: hex("#dcfce7") });
    }

    this.y = 92 + 20;
  }

  // Baris informasi "Label: nilai"
  metaList(rows) {
    const labelW = 92;

    rows.forEach(([label, value]) => {
      const lines = wrapText(value, CONTENT_W - labelW, 9, false);

      this.ensureSpace(lines.length * 13 + 2);

      this.text(label, MARGIN, this.y + 9, { size: 9, color: COLOR.muted });

      lines.forEach((line, index) => {
        this.text(line, MARGIN + labelW, this.y + 9 + index * 13, { size: 9 });
      });

      this.y += lines.length * 13 + 2;
    });

    this.y += 8;
  }

  heading(value, note = "") {
    this.ensureSpace(56);
    this.y += 6;

    this.rect(MARGIN, this.y, 3, 14, COLOR.brand);
    this.text(value, MARGIN + 10, this.y + 11, { size: 12, bold: true });

    this.y += 22;

    if (note) {
      const lines = wrapText(note, CONTENT_W, 8.5, false);

      lines.forEach(line => {
        this.text(line, MARGIN, this.y + 8, { size: 8.5, color: COLOR.muted });
        this.y += 12;
      });
    }

    this.y += 4;
  }

  // Deretan kartu angka ringkasan. cards: [{ label, value }]
  statCards(cards) {
    const gap = 10;
    const width = (CONTENT_W - gap * (cards.length - 1)) / cards.length;
    const height = 54;

    this.ensureSpace(height + 8);

    cards.forEach((card, index) => {
      const x = MARGIN + index * (width + gap);

      this.rect(x, this.y, width, height, COLOR.brandSoft);
      this.strokeRect(x, this.y, width, height, hex("#bbf7d0"));

      this.text(String(card.value), x + 12, this.y + 28, {
        size: 18,
        bold: true,
        color: COLOR.brand
      });

      wrapText(card.label, width - 24, 8, false).slice(0, 2).forEach((line, i) => {
        this.text(line, x + 12, this.y + 41 + i * 9, { size: 8, color: COLOR.muted });
      });
    });

    this.y += height + 14;
  }

  paragraph(value, { size = 9, color = COLOR.muted } = {}) {
    wrapText(value, CONTENT_W, size, false).forEach(line => {
      this.ensureSpace(size + 5);
      this.text(line, MARGIN, this.y + size, { size, color });
      this.y += size + 4;
    });

    this.y += 6;
  }

  // Tabel. columns: [{ label, width (pecahan), align }], rows: [[sel, ...]]
  table({ columns, rows, emptyText = "Tidak ada data." }) {
    const PAD_X = 5;
    const PAD_Y = 5;
    const SIZE = 8;
    const LEADING = 10.5;
    const HEAD_H = 22;

    const total = columns.reduce((sum, c) => sum + c.width, 0);
    const widths = columns.map(c => (c.width / total) * CONTENT_W);

    const drawHeader = () => {
      this.rect(MARGIN, this.y, CONTENT_W, HEAD_H, COLOR.brand);

      let x = MARGIN;

      columns.forEach((column, i) => {
        this.text(column.label, x + PAD_X, this.y + 14, {
          size: SIZE,
          bold: true,
          color: COLOR.white,
          align: column.align || "left",
          width: widths[i] - PAD_X * 2
        });

        x += widths[i];
      });

      this.y += HEAD_H;
    };

    // Header + minimal satu baris harus muat sebelum tabel dimulai
    this.ensureSpace(HEAD_H + 30);
    drawHeader();

    if (!rows.length) {
      this.rect(MARGIN, this.y, CONTENT_W, 28, COLOR.zebra);
      this.text(emptyText, MARGIN, this.y + 17, {
        size: 9,
        color: COLOR.muted,
        align: "center",
        width: CONTENT_W
      });
      this.hline(this.y + 28, MARGIN, MARGIN + CONTENT_W, COLOR.line);
      this.y += 28 + 12;
      return;
    }

    const maxRowH = BOTTOM - (MARGIN + 30 + HEAD_H);

    rows.forEach((row, rowIndex) => {
      let wrapped = row.map((cell, i) => {
        const bold = Boolean(columns[i].bold);
        return wrapText(cell, widths[i] - PAD_X * 2, SIZE, bold);
      });

      let lineCount = Math.max(...wrapped.map(lines => lines.length));
      let height = lineCount * LEADING + PAD_Y * 2;

      // Baris yang lebih tinggi dari satu halaman dipotong dengan tanda "..."
      if (height > maxRowH) {
        lineCount = Math.floor((maxRowH - PAD_Y * 2) / LEADING);
        height = lineCount * LEADING + PAD_Y * 2;

        wrapped = wrapped.map(lines => {
          if (lines.length <= lineCount) return lines;
          const cut = lines.slice(0, lineCount);
          cut[lineCount - 1] = cut[lineCount - 1].replace(/.{0,3}$/, "...");
          return cut;
        });
      }

      if (this.ensureSpace(height)) {
        drawHeader();
      }

      if (rowIndex % 2 === 1) {
        this.rect(MARGIN, this.y, CONTENT_W, height, COLOR.zebra);
      }

      let x = MARGIN;

      wrapped.forEach((lines, i) => {
        lines.forEach((line, lineIndex) => {
          this.text(line, x + PAD_X, this.y + PAD_Y + SIZE + lineIndex * LEADING - 1, {
            size: SIZE,
            bold: Boolean(columns[i].bold),
            align: columns[i].align || "left",
            width: widths[i] - PAD_X * 2
          });
        });

        x += widths[i];
      });

      this.hline(this.y + height, MARGIN, MARGIN + CONTENT_W, COLOR.line);
      this.y += height;
    });

    this.y += 14;
  }

  /* ----- keluaran ----- */

  toBlob(footerLabel = "") {
    const pageCount = this.pages.length;

    // Footer ditulis di akhir karena jumlah halaman baru diketahui sekarang
    this.pages.forEach((ops, index) => {
      this.ops = ops;

      this.hline(PAGE_H - FOOTER_H, MARGIN, PAGE_W - MARGIN, COLOR.line);

      if (footerLabel) {
        this.text(footerLabel, MARGIN, PAGE_H - FOOTER_H + 16, {
          size: 8,
          color: COLOR.muted
        });
      }

      this.text(`Halaman ${index + 1} dari ${pageCount}`, MARGIN, PAGE_H - FOOTER_H + 16, {
        size: 8,
        color: COLOR.muted,
        align: "right",
        width: CONTENT_W
      });
    });

    return new Blob([this.build()], { type: "application/pdf" });
  }

  build() {
    // Susunan objek: 1 Katalog, 2 Pages, 3 F1, 4 F2, 5 Info,
    // lalu pasangan (halaman, isi halaman) untuk tiap halaman
    const FIRST_PAGE_OBJ = 6;
    const objects = [];

    const pageRefs = this.pages.map((_, i) => `${FIRST_PAGE_OBJ + i * 2} 0 R`);

    objects[1] = `<< /Type /Catalog /Pages 2 0 R >>`;
    objects[2] = `<< /Type /Pages /Kids [${pageRefs.join(" ")}] /Count ${this.pages.length} >>`;
    objects[3] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`;
    objects[4] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`;

    const now = new Date();
    const pad = n => String(n).padStart(2, "0");
    const stamp =
      `D:${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
      `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

    objects[5] =
      `<< /Title (${escapePdf(encodeText(this.title))}) ` +
      `/Author (${escapePdf(encodeText(this.author))}) ` +
      `/Creator (EcoSort) /Producer (EcoSort) /CreationDate (${stamp}) >>`;

    this.pages.forEach((ops, i) => {
      const pageObj = FIRST_PAGE_OBJ + i * 2;
      const stream = ops.join("\n");

      objects[pageObj] =
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageObj + 1} 0 R >>`;

      objects[pageObj + 1] =
        `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
    });

    // Seluruh isi memakai karakter 1 byte, jadi panjang string = panjang byte
    let output = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
    const offsets = [];

    for (let id = 1; id < objects.length; id++) {
      offsets[id] = output.length;
      output += `${id} 0 obj\n${objects[id]}\nendobj\n`;
    }

    const xrefStart = output.length;

    output += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;

    for (let id = 1; id < objects.length; id++) {
      output += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
    }

    output +=
      `trailer\n<< /Size ${objects.length} /Root 1 0 R /Info 5 0 R >>\n` +
      `startxref\n${xrefStart}\n%%EOF`;

    const bytes = new Uint8Array(output.length);

    for (let i = 0; i < output.length; i++) {
      bytes[i] = output.charCodeAt(i) & 0xff;
    }

    return bytes;
  }
}

export function createPdf(options) {
  return new PdfDocument(options);
}

export { PAGE_W, PAGE_H, CONTENT_W };
