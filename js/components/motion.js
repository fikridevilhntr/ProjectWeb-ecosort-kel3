/* =====================================================
   ECOSORT
   MOTION HELPER

   Tugas modul ini:
   1. Memasang class "is-booting" pada <body> saat halaman atau
      mode (login/daftar/super admin) baru tampil, sehingga
      animasi masuk di css/motion.css hanya berjalan sekali dan
      tidak terulang pada render ulang (mis. pesan error form).
   2. Menganimasikan angka statistik (count-up) saat dashboard tampil.

   Modul ini bersifat side-effect: cukup di-import satu kali.
===================================================== */

const BOOT_DURATION = 900;

let bootTimer = null;
let lastViewKey = null;

function reducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/* -----------------------------------------------------
   BOOT CLASS
----------------------------------------------------- */

export function replayMotion() {

  const body = document.body;

  if (!body || reducedMotion()) return;

  // Lepas class dulu agar animasi bisa dimulai ulang bila dipicu berturut-turut.
  body.classList.remove("is-booting");

  // Paksa reflow supaya browser menganggap class baru.
  void body.offsetWidth;

  body.classList.add("is-booting");

  window.clearTimeout(bootTimer);

  bootTimer = window.setTimeout(() => {
    body.classList.remove("is-booting");
  }, BOOT_DURATION);

}

/* -----------------------------------------------------
   COUNT-UP
   Mengubah teks angka seperti "3.856" atau "12" menjadi
   animasi hitung naik. Teks lain (mis. "98%") dibiarkan.
----------------------------------------------------- */

const NUMBER_PATTERN = /^\d{1,3}(\.\d{3})*$|^\d+$/;

function countUp(element) {

  if (element.dataset.counted) return;

  const original = element.textContent.trim();

  if (!NUMBER_PATTERN.test(original)) return;

  const target = Number(original.replace(/\./g, ""));

  if (!Number.isFinite(target) || target < 2) return;

  element.dataset.counted = "1";

  const format = new Intl.NumberFormat("id-ID");
  const duration = 600;
  const start = performance.now();

  function frame(now) {

    const progress = Math.min((now - start) / duration, 1);

    // easeOutCubic
    const eased = 1 - Math.pow(1 - progress, 3);

    element.textContent = format.format(Math.round(target * eased));

    if (progress < 1) {
      window.requestAnimationFrame(frame);
    } else {
      element.textContent = original;
    }

  }

  element.textContent = "0";

  window.requestAnimationFrame(frame);

}

function runCountUps(scope = document) {

  if (reducedMotion()) return;

  scope
    .querySelectorAll(".stat-value, .mini-stats b, .metric-card b")
    .forEach(countUp);

}

/* -----------------------------------------------------
   OBSERVER
   Mendeteksi tampilan baru (judul form berubah, halaman
   aplikasi pertama kali dirender) lalu memicu animasi.
----------------------------------------------------- */

function currentViewKey() {

  const authTitle = document.querySelector(
    ".auth-form h1, .superadmin-card h1, .superadmin-card h2"
  );

  if (authTitle) {
    return `auth:${authTitle.textContent.trim()}`;
  }

  if (document.querySelector(".app-shell")) {
    return "app";
  }

  return null;

}

function onDomChange() {

  const key = currentViewKey();

  if (key && key !== lastViewKey) {

    lastViewKey = key;

    replayMotion();

  }

  if (key === "app") {
    runCountUps();
  }

}

function start() {

  if (!document.body) return;

  // Tampilan yang sudah ada saat ini dianggap tampilan pertama.
  lastViewKey = currentViewKey();

  replayMotion();

  const observer = new MutationObserver(onDomChange);

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });

  onDomChange();

}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", start, { once: true });
} else {
  start();
}
