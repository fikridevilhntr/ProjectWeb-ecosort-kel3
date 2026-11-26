/* =====================================================
   ECOSORT - TAMPILAN AKTIVITAS AKUN
   Membuat HTML panel "Aktivitas akun" (ringkasan, filter,
   daftar, tombol muat lagi/hapus) dari catatan aktivitas.
   Penanganan klik dilakukan oleh halaman pemakai lewat
   atribut data-action berikut:
     activity-filter (data-filter), activity-more, activity-clear
===================================================== */

import { icon } from "./icons.js";
import {
  ACTIVITY_GROUPS,
  ACTIVITY_TYPES,
  formatActivityTime,
  summarizeActivities
} from "./activity.js";

export const ACTIVITY_PAGE_SIZE = 8;

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

const ROLE_INTRO = {
  User: "Jejak klasifikasi, riwayat, dan perubahan akun Anda.",
  "Sub Admin": "Jejak pengelolaan konten, laporan, dan perubahan akun Anda.",
  "Super Admin": "Jejak pengelolaan sistem, konten, evaluasi model, dan akun Anda."
};

function summaryCard(label, value) {
  return `
    <div class="act-stat">
      <b>${escapeHTML(value)}</b>
      <span>${escapeHTML(label)}</span>
    </div>
  `;
}

// items  : seluruh aktivitas akun (terbaru dulu)
// filter : id grup aktif ("all" atau salah satu group)
// shown  : jumlah baris yang ditampilkan
export function renderActivityPanel({ role, items, filter = "all", shown = ACTIVITY_PAGE_SIZE, now = new Date(), allowClear = false }) {
  const summary = summarizeActivities(items, now);

  // Hanya tampilkan filter untuk grup yang punya catatan
  const present = new Set(items.map(item => ACTIVITY_TYPES[item.type]?.group));
  const groups = ACTIVITY_GROUPS.filter(
    group => group.id === "all" || present.has(group.id)
  );

  const activeFilter = groups.some(group => group.id === filter) ? filter : "all";

  const filtered = activeFilter === "all"
    ? items
    : items.filter(item => ACTIVITY_TYPES[item.type]?.group === activeFilter);

  const visible = filtered.slice(0, shown);

  const filterHTML = groups.length > 2
    ? `
      <div class="act-filters" role="group" aria-label="Filter aktivitas">
        ${groups.map(group => `
          <button
            type="button"
            class="act-chip ${group.id === activeFilter ? "active" : ""}"
            data-action="activity-filter"
            data-filter="${escapeHTML(group.id)}"
            aria-pressed="${group.id === activeFilter}"
          >${escapeHTML(group.label)}</button>
        `).join("")}
      </div>
    `
    : "";

  const listHTML = visible.length
    ? `
      <ul class="act-list">
        ${visible.map(item => {
          const meta = ACTIVITY_TYPES[item.type] || { icon: "check", tone: "gray" };

          return `
            <li class="act-item">
              <span class="act-icon act-${escapeHTML(meta.tone)}">
                ${icon(meta.icon, 17)}
              </span>

              <div class="act-body">
                <b>${escapeHTML(item.title)}</b>
                ${item.detail ? `<span>${escapeHTML(item.detail)}</span>` : ""}
              </div>

              <time datetime="${escapeHTML(item.at)}">
                ${escapeHTML(formatActivityTime(item.at, now))}
              </time>
            </li>
          `;
        }).join("")}
      </ul>
    `
    : `
      <div class="act-empty">
        <b>Belum ada aktivitas</b>
        <span>Aktivitas akun Anda akan muncul di sini setelah Anda mulai menggunakan EcoSort.</span>
      </div>
    `;

  const moreHTML = filtered.length > visible.length
    ? `
      <div class="act-more">
        <button type="button" class="btn btn-outline" data-action="activity-more">
          Tampilkan lebih banyak (${filtered.length - visible.length})
        </button>
      </div>
    `
    : "";

  const clearHTML = allowClear && items.length
    ? `
      <div class="settings-actions">
        <button type="button" class="btn btn-outline" data-action="activity-clear">
          Hapus riwayat aktivitas
        </button>
      </div>
    `
    : "";

  return `
    <div class="panel-head">
      <div>
        <h3>Aktivitas akun</h3>
        <p>${escapeHTML(ROLE_INTRO[role] || "Aktivitas terbaru pada akun ini.")}</p>
      </div>
    </div>

    <div class="act-summary">
      ${summaryCard("Total aktivitas", summary.total)}
      ${summaryCard("7 hari terakhir", summary.lastWeek)}
      ${summaryCard(
        "Masuk terakhir",
        summary.lastLoginAt ? formatActivityTime(summary.lastLoginAt, now) : "-"
      )}
    </div>

    ${filterHTML}
    ${listHTML}
    ${moreHTML}
    ${clearHTML}
  `;
}
