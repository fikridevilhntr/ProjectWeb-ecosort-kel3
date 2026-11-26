/* =====================================================
   ECOSORT - TAMPILAN AKTIVITAS ADMIN (SUPER ADMIN)
   Membuat HTML halaman "Aktivitas Admin": ringkasan, pencarian,
   filter peran/akun/kelompok, dan daftar aktivitas Sub Admin
   serta Super Admin dari catatan di activity.js.

   Penanganan klik/ketik dilakukan oleh halaman pemakai lewat
   atribut berikut:
     data-input="query" | "role" | "account"
     data-action="admin-activity-filter" (data-filter),
                 "admin-activity-more", "admin-activity-reset"
===================================================== */

import { icon } from "./icons.js";
import {
  ACTIVITY_GROUPS,
  ACTIVITY_TYPES,
  ADMIN_ROLES,
  formatActivityTime
} from "./activity.js";

export const ADMIN_ACTIVITY_PAGE_SIZE = 12;

export const ADMIN_ACTIVITY_DEFAULT_STATE = {
  query: "",
  role: "all",
  account: "all",
  group: "all",
  shown: ADMIN_ACTIVITY_PAGE_SIZE
};

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

const normalizeEmail = value =>
  String(value || "").trim().toLowerCase();

/* =====================================================
   DATA HELPERS
===================================================== */

// Peta email -> { name, role } dari direktori akun
function buildDirectory(accounts = []) {
  const map = new Map();

  accounts.forEach(account => {
    const key = normalizeEmail(account.email);

    if (key && !map.has(key)) {
      map.set(key, { name: account.name, role: account.role });
    }
  });

  return map;
}

// Nama tampilan: nama akun, atau bagian depan email jika akun tidak dikenal
function displayName(email, directory) {
  const known = directory.get(normalizeEmail(email));

  if (known?.name) return known.name;

  return String(email || "").split("@")[0] || "Tanpa nama";
}

// Akun yang pernah punya catatan, diurutkan menurut nama
export function listActors(items, accounts = []) {
  const directory = buildDirectory(accounts);
  const seen = new Map();

  items.forEach(item => {
    if (!seen.has(item.email)) {
      seen.set(item.email, {
        email: item.email,
        role: item.role,
        name: displayName(item.email, directory)
      });
    }
  });

  return [...seen.values()].sort((a, b) =>
    a.name.localeCompare(b.name, "id")
  );
}

export function isFiltering(state) {
  return Boolean(
    state.query.trim() ||
    state.role !== "all" ||
    state.account !== "all" ||
    state.group !== "all"
  );
}

export function filterAdminActivities(items, state, accounts = []) {
  const directory = buildDirectory(accounts);
  const query = state.query.trim().toLowerCase();

  return items.filter(item => {
    if (state.role !== "all" && item.role !== state.role) return false;
    if (state.account !== "all" && item.email !== state.account) return false;

    if (
      state.group !== "all" &&
      ACTIVITY_TYPES[item.type]?.group !== state.group
    ) {
      return false;
    }

    if (!query) return true;

    return [
      item.title,
      item.detail,
      item.email,
      item.role,
      displayName(item.email, directory)
    ].some(text => String(text || "").toLowerCase().includes(query));
  });
}

// items harus sudah terurut terbaru dulu
export function summarizeAdminActivities(items, now = new Date()) {
  const weekAgo = now.getTime() - 7 * 24 * 60 * 60 * 1000;

  return {
    total: items.length,
    lastWeek: items.filter(item => new Date(item.at).getTime() >= weekAgo).length,
    accounts: new Set(items.map(item => item.email)).size,
    lastAt: items[0]?.at || ""
  };
}

/* =====================================================
   RENDER
===================================================== */

function summaryCard(label, value) {
  return `
    <div class="act-stat">
      <b>${escapeHTML(value)}</b>
      <span>${escapeHTML(label)}</span>
    </div>
  `;
}

function roleBadge(role) {
  const tone = role === "Super Admin" ? "act-role-super" : "act-role-sub";

  return `<em class="act-role ${tone}">${escapeHTML(role || "Akun")}</em>`;
}

// Kotak pencarian + dropdown peran/akun
export function renderAdminActivityToolbar({ items, accounts, state }) {
  const actors = listActors(items, accounts).filter(
    actor => state.role === "all" || actor.role === state.role
  );

  return `
    <div class="table-toolbar act-toolbar">

      <div class="table-search">
        ${icon("search", 18)}

        <input
          type="search"
          data-input="query"
          value="${escapeHTML(state.query)}"
          placeholder="Cari aktivitas, nama, atau email..."
          aria-label="Cari aktivitas admin"
        />
      </div>

      <select data-input="role" aria-label="Filter peran">
        <option value="all" ${state.role === "all" ? "selected" : ""}>
          Semua peran
        </option>
        ${ADMIN_ROLES.map(role => `
          <option
            value="${escapeHTML(role)}"
            ${state.role === role ? "selected" : ""}
          >${escapeHTML(role)}</option>
        `).join("")}
      </select>

      <select data-input="account" aria-label="Filter akun">
        <option value="all" ${state.account === "all" ? "selected" : ""}>
          Semua akun
        </option>
        ${actors.map(actor => `
          <option
            value="${escapeHTML(actor.email)}"
            ${state.account === actor.email ? "selected" : ""}
          >${escapeHTML(actor.name)}</option>
        `).join("")}
      </select>

      ${isFiltering(state) ? `
        <button
          type="button"
          class="text-button toolbar-reset"
          data-action="admin-activity-reset"
        >Reset filter</button>
      ` : ""}

    </div>
  `;
}

// Chip kelompok + daftar + tombol muat lagi
export function renderAdminActivityResults({
  items,
  accounts,
  state,
  now = new Date()
}) {
  const directory = buildDirectory(accounts);

  // Chip kelompok hanya untuk kelompok yang punya catatan
  const present = new Set(items.map(item => ACTIVITY_TYPES[item.type]?.group));
  const groups = ACTIVITY_GROUPS.filter(
    group => group.id === "all" || present.has(group.id)
  );

  const filtered = filterAdminActivities(items, state, accounts);
  const visible = filtered.slice(0, state.shown);

  const chipsHTML = groups.length > 2
    ? `
      <div class="act-filters" role="group" aria-label="Filter kelompok aktivitas">
        ${groups.map(group => `
          <button
            type="button"
            class="act-chip ${group.id === state.group ? "active" : ""}"
            data-action="admin-activity-filter"
            data-filter="${escapeHTML(group.id)}"
            aria-pressed="${group.id === state.group}"
          >${escapeHTML(group.label)}</button>
        `).join("")}
      </div>
    `
    : "";

  let listHTML;

  if (!items.length) {
    listHTML = `
      <div class="act-empty">
        <b>Belum ada aktivitas admin</b>
        <span>Aktivitas Sub Admin dan Super Admin akan muncul di sini setelah mereka masuk dan mengelola konten.</span>
      </div>
    `;
  } else if (!filtered.length) {
    listHTML = `
      <div class="act-empty">
        <b>Tidak ada aktivitas yang cocok</b>
        <span>Ubah kata kunci atau filter untuk melihat aktivitas lainnya.</span>
      </div>
    `;
  } else {
    listHTML = `
      <ul class="act-list">
        ${visible.map(item => {
          const meta = ACTIVITY_TYPES[item.type] || { icon: "check", tone: "gray" };
          const name = displayName(item.email, directory);

          return `
            <li class="act-item">
              <span class="act-icon act-${escapeHTML(meta.tone)}">
                ${icon(meta.icon, 17)}
              </span>

              <div class="act-body">
                <b>${escapeHTML(item.title)}</b>
                ${item.detail ? `<span>${escapeHTML(item.detail)}</span>` : ""}
                <span class="act-actor">
                  ${roleBadge(item.role)}
                  ${escapeHTML(name)} · ${escapeHTML(item.email)}
                  ${item.clearedByOwner
                    ? '<em class="act-tag">Disembunyikan pemilik akun</em>'
                    : ""}
                </span>
              </div>

              <time datetime="${escapeHTML(item.at)}">
                ${escapeHTML(formatActivityTime(item.at, now))}
              </time>
            </li>
          `;
        }).join("")}
      </ul>
    `;
  }

  const countHTML = items.length
    ? `
      <p class="act-count" role="status">
        Menampilkan ${visible.length} dari ${filtered.length} aktivitas
      </p>
    `
    : "";

  const moreHTML = filtered.length > visible.length
    ? `
      <div class="act-more">
        <button
          type="button"
          class="btn btn-outline"
          data-action="admin-activity-more"
        >
          Tampilkan lebih banyak (${filtered.length - visible.length})
        </button>
      </div>
    `
    : "";

  return `${chipsHTML}${countHTML}${listHTML}${moreHTML}`;
}

// Isi halaman penuh (tanpa sidebar/header)
export function renderAdminActivityPage({
  items,
  accounts,
  state,
  now = new Date(),
  withTitle = true
}) {
  const summary = summarizeAdminActivities(items, now);

  const titleHTML = withTitle
    ? `
    <div class="page-title">
      <div>
        <h1>Aktivitas Admin</h1>
        <p>Pantau jejak aktivitas Sub Admin dan Super Admin pada sistem EcoSort.</p>
      </div>
    </div>
`
    : `
    <div class="panel-head">
      <div>
        <h3>Aktivitas Admin</h3>
        <p>Pantau jejak aktivitas Sub Admin dan Super Admin pada sistem EcoSort.</p>
      </div>
    </div>
`;

  return `${titleHTML}

    <div class="act-summary act-summary-4">
      ${summaryCard("Total aktivitas", summary.total)}
      ${summaryCard("7 hari terakhir", summary.lastWeek)}
      ${summaryCard("Akun tercatat", summary.accounts)}
      ${summaryCard(
        "Aktivitas terakhir",
        summary.lastAt ? formatActivityTime(summary.lastAt, now) : "-"
      )}
    </div>

    <div class="panel table-panel act-admin-panel">
      ${renderAdminActivityToolbar({ items, accounts, state })}

      <div class="act-admin-body" id="admin-activity-results">
        ${renderAdminActivityResults({ items, accounts, state, now })}
      </div>
    </div>
  `;
}
