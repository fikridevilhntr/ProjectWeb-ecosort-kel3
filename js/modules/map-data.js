/* =====================================================
   ECOSORT - MAP DATA
   Data titik pembuangan untuk halaman "Peta Sampah":
   API database, migrasi penyimpanan lama, dan perhitungan jarak.
===================================================== */

import { STORAGE_PREFIX } from "../core/database.js";

/* -----------------------------------------------------
   PUSAT PETA BAWAAN
   Dipakai saat izin lokasi belum diberikan atau ditolak.
   Ganti sesuai kota yang ingin ditampilkan pertama kali.
----------------------------------------------------- */

export const DEFAULT_CENTER = {
  lat: 0.7893,
  lng: 127.3774,
  label: "Ternate"
};

/* -----------------------------------------------------
   JENIS TITIK
----------------------------------------------------- */

export const POINT_TYPES = {
  tong: {
    label: "Tempat sampah umum",
    short: "Tong",
    emoji: "🗑️",
    color: "#166534"
  },
  tps: {
    label: "TPS / TPS3R",
    short: "TPS",
    emoji: "🚛",
    color: "#b45309"
  },
  bank: {
    label: "Bank sampah / daur ulang",
    short: "Bank sampah",
    emoji: "♻️",
    color: "#2563eb"
  },
  b3: {
    label: "Pengumpulan B3",
    short: "B3",
    emoji: "⚠️",
    color: "#dc2626"
  },
  dinas: {
    label: "Dinas / kantor pengelola",
    short: "Dinas",
    emoji: "🏛️",
    color: "#475569"
  }
};

/* -----------------------------------------------------
   DATA AWAL
   Titik awal disimpan di database oleh migration SQL.
----------------------------------------------------- */

/* -----------------------------------------------------
   PENYIMPANAN
----------------------------------------------------- */

const STORAGE_KEY = "map-points-v2";
const STORAGE_KEY_FULL = `${STORAGE_PREFIX}${STORAGE_KEY}`;
const API_URL = new URL("../../api/map-points.php", import.meta.url);

function normalizePoint(item) {
  if (!item || typeof item !== "object") return null;

  const id = typeof item.id === "string" ? item.id.trim() : "";
  const name = typeof item.name === "string" ? item.name.trim() : "";
  const type = typeof item.type === "string" ? item.type : "";
  const rawLat = item.lat;
  const rawLng = item.lng;
  const lat = typeof rawLat === "string" && rawLat.trim() === ""
    ? NaN
    : Number(rawLat);
  const lng = typeof rawLng === "string" && rawLng.trim() === ""
    ? NaN
    : Number(rawLng);

  if (
    !id ||
    name.length < 3 ||
    name.length > 80 ||
    !POINT_TYPES[type] ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  ) {
    return null;
  }

  return {
    id,
    name,
    type,
    address: typeof item.address === "string" ? item.address.trim() : "",
    hours: typeof item.hours === "string" ? item.hours.trim() : "",
    lat,
    lng,
    sourceUrl: typeof item.source_url === "string"
      ? item.source_url
      : typeof item.sourceUrl === "string"
        ? item.sourceUrl
        : "",
    status: item.status === "Nonaktif" ? "Nonaktif" : "Aktif"
  };
}

function pointPayload(point, includeId = false) {
  return {
    ...(includeId ? { id: point.id } : {}),
    name: point.name,
    type: point.type,
    address: point.address,
    hours: point.hours,
    lat: point.lat,
    lng: point.lng,
    source_url: point.sourceUrl || null,
    ...(point.status ? { status: point.status } : {})
  };
}

async function requestMapApi(method = "GET", data) {
  const response = await fetch(API_URL, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      "Accept": "application/json",
      ...(data ? { "Content-Type": "application/json" } : {})
    },
    ...(data ? { body: JSON.stringify(data) } : {})
  });

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error("Respons API peta tidak berisi JSON yang valid.");
  }

  if (!response.ok || !payload?.success) {
    const error = new Error(payload?.message || "Permintaan data peta gagal.");
    error.status = response.status;
    throw error;
  }

  return payload;
}

async function getPointRows() {
  const payload = await requestMapApi();
  if (!Array.isArray(payload.items)) {
    throw new Error("Respons API peta tidak berisi daftar titik.");
  }

  return payload.items.map(normalizePoint).filter(Boolean);
}

function readLegacyPoints() {
  let raw;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY_FULL);
  } catch (error) {
    console.error("ECOSORT: Data titik lokal tidak dapat dibaca.", error);
    return null;
  }

  if (raw === null) return null;

  try {
    const points = JSON.parse(raw);
    if (Array.isArray(points)) return points;
  } catch (error) {
    console.error("ECOSORT: Data titik lokal tidak valid.", error);
  }

  return null;
}

function pointIdentity(point) {
  return JSON.stringify([
    point.name.toLocaleLowerCase("id"),
    point.type,
    point.address.toLocaleLowerCase("id"),
    point.hours.toLocaleLowerCase("id"),
    point.lat.toFixed(7),
    point.lng.toFixed(7),
    point.sourceUrl
  ]);
}

async function migrateLegacyPoints(rows) {
  const legacy = readLegacyPoints();
  if (!legacy) return rows;

  const identities = new Set(rows.map(pointIdentity));
  let allValid = true;

  for (const item of legacy) {
    const point = normalizePoint(item);
    if (!point) {
      allValid = false;
      continue;
    }

    const sameId = rows.find(existingPoint => existingPoint.id === point.id);
    if (sameId) {
      if (pointIdentity(sameId) !== pointIdentity(point)) allValid = false;
      continue;
    }
    if (identities.has(pointIdentity(point))) continue;

    try {
      const payload = await requestMapApi("POST", pointPayload(point, true));
      const saved = normalizePoint(payload.item);
      if (!saved) throw new Error("Data titik hasil migrasi tidak valid.");
      rows.push(saved);
      identities.add(pointIdentity(saved));
    } catch (error) {
      if (error.status !== 409) throw error;

      const latestRows = await getPointRows();
      const existingById = latestRows.find(existingPoint => existingPoint.id === point.id);
      if (existingById && pointIdentity(existingById) !== pointIdentity(point)) {
        throw error;
      }
      const existing = existingById || latestRows.find(existingPoint =>
        pointIdentity(existingPoint) === pointIdentity(point)
      );
      if (!existing) throw error;

      rows = latestRows;
      identities.add(pointIdentity(existing));
    }
  }

  if (allValid) {
    try {
      window.localStorage.removeItem(STORAGE_KEY_FULL);
    } catch (error) {
      console.error("ECOSORT: Data titik lama tersimpan, tetapi tidak dapat dibersihkan.", error);
    }
  } else {
    console.warn("ECOSORT: Sebagian data titik lama tidak dapat dimigrasikan dan tetap disimpan lokal.");
  }

  return rows;
}

export async function listPoints({ migrateLegacy = false } = {}) {
  let rows = await getPointRows();
  if (migrateLegacy) rows = await migrateLegacyPoints(rows);
  return rows.filter(point => point.status === "Aktif");
}

export async function addPoint({ name, type, address = "", hours = "", lat, lng }) {
  const point = normalizePoint({
    id: "pending",
    name: String(name || "").trim(),
    type,
    address: String(address || "").trim(),
    hours: String(hours || "").trim(),
    lat: Number(lat),
    lng: Number(lng)
  });

  if (!point) return null;

  const payload = await requestMapApi("POST", pointPayload(point));
  return normalizePoint(payload.item);
}

export async function updatePoint(point) {
  const normalized = normalizePoint(point);
  if (!normalized) return null;

  const payload = await requestMapApi("PUT", pointPayload(normalized, true));
  return normalizePoint(payload.item);
}

export async function removePoint(id) {
  try {
    await requestMapApi("DELETE", { id });
    return true;
  } catch (error) {
    if (error.status === 404) return false;
    throw error;
  }
}

/* -----------------------------------------------------
   JARAK (rumus haversine, hasil dalam kilometer)
----------------------------------------------------- */

export function distanceKm(a, b) {
  const rad = value => (value * Math.PI) / 180;
  const earthRadius = 6371;

  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) *
      Math.cos(rad(b.lat)) *
      Math.sin(dLng / 2) ** 2;

  return 2 * earthRadius * Math.asin(Math.sqrt(h));
}

export function formatDistance(km) {
  if (!Number.isFinite(km)) return "";

  return km < 1
    ? `${Math.round(km * 1000)} m`
    : `${km.toLocaleString("id-ID", { maximumFractionDigits: 1 })} km`;
}
