/* =====================================================
   ECOSORT - LANDING EFFECTS
   Efek interaktif halaman landing: navbar, progress scroll,
   reveal, hitung angka, daun jatuh, demo klasifikasi, tilt kartu.
   Semua efek dimatikan bila pengguna memilih "kurangi gerakan".
===================================================== */

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/* ---------- Navbar, progress, tombol ke atas, link aktif ---------- */
function initScrollUI() {
  const nav = $(".public-nav");
  const bar = $(".scroll-progress");
  const toTop = $(".to-top");
  const links = $$(".nav-links a");
  const sections = links
    .map(a => $(a.getAttribute("href")))
    .filter(Boolean);

  let ticking = false;

  const update = () => {
    const y = window.scrollY;
    const max = document.documentElement.scrollHeight - window.innerHeight;

    nav?.classList.toggle("scrolled", y > 12);
    toTop?.classList.toggle("show", y > 600);
    if (bar) bar.style.transform = `scaleX(${max > 0 ? Math.min(y / max, 1) : 0})`;

    // Tandai menu aktif sesuai bagian yang sedang terlihat
    let current = null;
    sections.forEach(sec => {
      if (sec.getBoundingClientRect().top <= 140) current = sec.id;
    });
    links.forEach(a =>
      a.classList.toggle("active", a.getAttribute("href") === `#${current}`)
    );

    ticking = false;
  };

  window.addEventListener("scroll", () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(update);
    }
  }, { passive: true });

  toTop?.addEventListener("click", () =>
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" })
  );

  update();
}

/* ---------- Menu mobile ---------- */
function initMobileMenu() {
  const toggle = $(".nav-toggle");
  const panel = $("#nav-mobile");
  if (!toggle || !panel) return;

  const setOpen = open => {
    panel.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Tutup menu" : "Buka menu");
  };

  toggle.addEventListener("click", () =>
    setOpen(toggle.getAttribute("aria-expanded") !== "true")
  );

  // Tutup saat memilih menu, menekan Esc, atau layar melebar
  panel.addEventListener("click", event => {
    if (event.target.closest("a")) setOpen(false);
  });
  window.addEventListener("keydown", event => {
    if (event.key === "Escape") setOpen(false);
  });
  window.matchMedia("(min-width: 721px)").addEventListener("change", () => setOpen(false));
}

/* ---------- Reveal saat scroll + hitung angka ---------- */
function countUp(el) {
  const target = parseFloat(el.dataset.count);
  const suffix = el.dataset.suffix || "";
  if (!Number.isFinite(target)) return;

  if (reduceMotion) {
    el.textContent = target + suffix;
    return;
  }

  const duration = 1300;
  const start = performance.now();

  const step = now => {
    const t = Math.min((now - start) / duration, 1);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = Math.round(target * eased) + suffix;
    if (t < 1) requestAnimationFrame(step);
  };

  requestAnimationFrame(step);
}

function initReveal() {
  const items = $$("[data-reveal]");

  if (!("IntersectionObserver" in window)) {
    items.forEach(el => el.classList.add("in"));
    $$("[data-count]").forEach(countUp);
    return;
  }

  const io = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;

      const el = entry.target;
      el.classList.add("in");
      io.unobserve(el);

      $$("[data-count]", el).forEach(countUp);
      if (el.matches("[data-count]")) countUp(el);

      // Setelah animasi masuk selesai, aktifkan transisi hover/tilt kartu
      if (el.classList.contains("category-card") || el.classList.contains("process-card")) {
        setTimeout(() => el.classList.add("settled"), 1000);
      }
    });
  }, { threshold: 0.15, rootMargin: "0px 0px -40px 0px" });

  items.forEach(el => io.observe(el));
}

/* ---------- Daun jatuh di hero ---------- */
function initFallingLeaves() {
  const hero = $(".hero");
  if (!hero || reduceMotion) return;

  const shades = ["#4ade80", "#86efac", "#22c55e", "#bbf7d0"];

  const total = window.innerWidth < 720 ? 5 : 12;

  for (let i = 0; i < total; i += 1) {
    const leaf = document.createElement("span");
    const size = 10 + Math.random() * 14;

    leaf.className = "fall-leaf";
    leaf.style.left = `${Math.random() * 100}%`;
    leaf.style.width = `${size}px`;
    leaf.style.height = `${size * 1.5}px`;
    leaf.style.background = shades[i % shades.length];
    leaf.style.animationDuration = `${9 + Math.random() * 8}s`;
    leaf.style.animationDelay = `${-Math.random() * 14}s`;
    leaf.setAttribute("aria-hidden", "true");

    hero.appendChild(leaf);
  }
}

/* ---------- Demo klasifikasi otomatis ---------- */
const DEMO_EXAMPLES = [
  {
    text: "Kulit pisang dan sisa sayur",
    cat: "organik",
    label: "ORGANIK",
    title: "Kembali ke alam",
    tip: "Sisa makanan mudah terurai. Kumpulkan terpisah agar bisa diolah menjadi kompos."
  },
  {
    text: "Botol plastik bekas air mineral",
    cat: "anorganik",
    label: "ANORGANIK",
    title: "Beri kesempatan kedua",
    tip: "Kosongkan dan bilas, lalu pisahkan dari sampah basah agar bisa didaur ulang."
  },
  {
    text: "Tisu bekas dan popok sekali pakai",
    cat: "residu",
    label: "RESIDU",
    title: "Tangani dengan benar",
    tip: "Sulit diolah ulang. Bungkus rapat lalu buang ke tempat sampah residu."
  }
];

function initDemo() {
  const win = $(".demo-window");
  if (!win) return;

  const input = $(".demo-text", win);
  const go = $(".demo-go", win);
  const spin = $(".demo-spin", win);
  const result = $(".demo-result", win);
  const dots = $$(".demo-dots i");

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let visible = false;
  let index = 0;

  const showResult = ex => {
    result.className = `demo-result on ${ex.cat}`;
    $(".demo-chip", result).textContent = ex.label;
    $("h4", result).textContent = ex.title;
    $("p", result).textContent = ex.tip;
  };

  // Tanpa animasi: tampilkan satu contoh statis
  if (reduceMotion) {
    input.textContent = DEMO_EXAMPLES[0].text;
    showResult(DEMO_EXAMPLES[0]);
    return;
  }

  new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
  }, { threshold: 0.25 }).observe(win);

  async function waitVisible() {
    while (!visible) await sleep(300);
  }

  async function loop() {
    for (;;) {
      const ex = DEMO_EXAMPLES[index % DEMO_EXAMPLES.length];

      await waitVisible();

      dots.forEach((d, i) => d.classList.toggle("on", i === index % DEMO_EXAMPLES.length));
      result.className = "demo-result";
      spin.classList.remove("on");
      input.textContent = "";

      for (const ch of ex.text) {
        input.textContent += ch;
        await sleep(48 + Math.random() * 40);
      }

      await sleep(450);
      go.classList.add("pressed");
      await sleep(220);
      go.classList.remove("pressed");

      spin.classList.add("on");
      await sleep(1100);
      spin.classList.remove("on");

      showResult(ex);
      await sleep(3600);

      index += 1;
    }
  }

  loop();
}

/* ---------- Tilt kartu kategori (hanya pointer halus) ---------- */
function initTilt() {
  if (reduceMotion || !window.matchMedia("(hover: hover)").matches) return;

  $$(".category-card").forEach(card => {
    card.addEventListener("pointermove", event => {
      const r = card.getBoundingClientRect();
      const x = (event.clientX - r.left) / r.width - 0.5;
      const y = (event.clientY - r.top) / r.height - 0.5;

      card.style.transform =
        `perspective(900px) rotateX(${(-y * 7).toFixed(2)}deg) rotateY(${(x * 7).toFixed(2)}deg) translateY(-6px)`;
    });

    card.addEventListener("pointerleave", () => {
      card.style.transform = "";
    });
  });
}

/* ---------- Mulai ---------- */
function init() {
  window.__landingReady = true;
  initScrollUI();
  initMobileMenu();
  initReveal();
  initFallingLeaves();
  initDemo();
  initTilt();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
