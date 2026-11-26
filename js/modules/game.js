/* =====================================================
   ECOSORT - MINI GAME "PILAH CEPAT"

   Sampah jatuh dari atas. Pemain memilahnya ke tong yang
   benar dengan salah satu cara:
   - seret sampah ke tong,
   - ketuk/klik tong,
   - tekan tombol 1-4 pada keyboard.

   Aturan:
   - Salah tong atau sampah menyentuh dasar = kehilangan nyawa.
   - Jawaban benar beruntun menaikkan pengali skor (maks x4).
   - Tiap 8 jawaban benar naik level (sampah jatuh lebih cepat).
===================================================== */

import {
  BINS,
  WASTE_ITEMS,
  MODES,
  binLabel,
  getGameStats,
  saveGameResult
} from "./game-data.js";

const CORRECT_PER_LEVEL = 8;
const BASE_POINTS = 10;
const MAX_MULTIPLIER = 4;

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function shuffle(list) {
  const copy = [...list];

  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }

  return copy;
}

/* =====================================================
   MOUNT
   host      : elemen tempat game dirender
   options   : { email, onNavigate(page) }
   Mengembalikan fungsi destroy() untuk membersihkan event.
===================================================== */

export function mountGame(host, { email = "", onNavigate = () => {}, onResult = () => {} } = {}) {

  /* ---------- state ---------- */

  let mode = "santai";
  let status = "ready"; // ready | playing | paused | over

  let score = 0;
  let lives = MODES[mode].lives;
  let level = 1;
  let streak = 0;
  let bestStreak = 0;
  let correct = 0;
  let answered = 0;

  let bag = [];
  let current = null;       // item yang sedang jatuh
  let itemY = 0;
  let dragging = null;      // { dx, dy, startX, startY }
  let locked = false;       // true saat menunggu item berikutnya
  let spawnTimer = null;
  let lastFrame = 0;
  let rafId = 0;
  let arenaHeight = 360;
  let itemHeight = 124;

  const mistakes = new Map(); // nama item -> { item, picked }

  /* ---------- markup ---------- */

  host.innerHTML = `
    <section class="game-card" data-game>

      <div class="game-hud">

        <div class="hud-stat">
          <small>SKOR</small>
          <b data-hud="score">0</b>
        </div>

        <div class="hud-stat">
          <small>LEVEL</small>
          <b data-hud="level">1</b>
        </div>

        <div class="hud-stat">
          <small>KOMBO</small>
          <b data-hud="combo">x1</b>
        </div>

        <div class="hud-lives" data-hud="lives" aria-label="Nyawa"></div>

        <button
          type="button"
          class="hud-pause"
          data-game-action="pause"
          aria-label="Jeda permainan"
          disabled
        >
          ❚❚
        </button>

      </div>

      <div class="game-arena" data-arena>

        <div class="game-clouds" aria-hidden="true">
          <span></span><span></span><span></span>
        </div>

        <div
          class="game-item"
          data-item
          hidden
          role="img"
        >
          <span class="game-item-emoji" data-item-emoji></span>
          <span class="game-item-name" data-item-name></span>
        </div>

        <div class="game-float-layer" data-float></div>

        <div class="game-overlay" data-overlay></div>

      </div>

      <div class="game-feedback" data-feedback aria-live="polite">
        Seret sampah ke tong yang benar atau tekan angka 1-4.
      </div>

      <div class="game-bins" data-bins>
        ${BINS.map((bin, index) => `
          <button
            type="button"
            class="game-bin bin-${bin.id}"
            data-bin="${bin.id}"
            aria-label="Tong ${escapeHTML(bin.label)}. Tombol ${index + 1}"
          >
            <span class="bin-key">${index + 1}</span>
            <span class="bin-emoji" aria-hidden="true">${bin.emoji}</span>
            <b>${escapeHTML(bin.label)}</b>
            <small>${escapeHTML(bin.hint)}</small>
          </button>
        `).join("")}
      </div>

    </section>
  `;

  const $ = selector => host.querySelector(selector);

  const arena = $("[data-arena]");
  const itemEl = $("[data-item]");
  const itemEmoji = $("[data-item-emoji]");
  const itemName = $("[data-item-name]");
  const overlay = $("[data-overlay]");
  const feedback = $("[data-feedback]");
  const floatLayer = $("[data-float]");
  const pauseButton = $('[data-game-action="pause"]');

  /* ---------- HUD ---------- */

  function multiplier() {
    return Math.min(MAX_MULTIPLIER, 1 + Math.floor(streak / 5));
  }

  function renderHud() {

    $('[data-hud="score"]').textContent = score.toLocaleString("id-ID");
    $('[data-hud="level"]').textContent = String(level);

    const combo = $('[data-hud="combo"]');
    combo.textContent = `x${multiplier()}`;
    combo.classList.toggle("hot", multiplier() > 1);

    const max = MODES[mode].lives;

    $('[data-hud="lives"]').innerHTML = Array.from(
      { length: max },
      (_, index) =>
        `<span class="${index < lives ? "on" : "off"}">❤</span>`
    ).join("");

  }

  function say(message, tone = "info") {
    feedback.className = `game-feedback tone-${tone}`;
    feedback.innerHTML = message;
  }

  /* ---------- overlay ---------- */

  function showOverlay(html) {
    overlay.innerHTML = html;
    overlay.classList.add("show");
  }

  function hideOverlay() {
    overlay.classList.remove("show");
    overlay.innerHTML = "";
  }

  function startScreen() {

    const stats = getGameStats(email);

    showOverlay(`
      <div class="overlay-card">

        <span class="overlay-emoji" aria-hidden="true">♻️</span>

        <h2>Pilah Cepat</h2>

        <p class="overlay-lead">
          Pilah sampah ke tong yang benar sebelum menyentuh tanah.
        </p>

        <ul class="overlay-rules">
          <li><b>Seret</b> sampah ke tong, atau <b>ketuk</b> tongnya.</li>
          <li>Di keyboard, tekan <b>1 – 4</b>. <b>Spasi</b> untuk jeda.</li>
          <li>Jawaban benar beruntun menaikkan <b>kombo</b> skor.</li>
        </ul>

        <div class="mode-picker" role="radiogroup" aria-label="Pilih mode">
          ${Object.entries(MODES).map(([id, item]) => `
            <button
              type="button"
              role="radio"
              aria-checked="${id === mode}"
              class="${id === mode ? "active" : ""}"
              data-game-mode="${id}"
            >
              <b>${escapeHTML(item.label)}</b>
              <small>${escapeHTML(item.description)}</small>
            </button>
          `).join("")}
        </div>

        <button
          type="button"
          class="btn btn-primary overlay-start"
          data-game-action="start"
        >
          <span>Mulai Bermain</span>
        </button>

        <p class="overlay-best">
          ${
            stats.games
              ? `Rekor kamu <b>${stats.best.toLocaleString("id-ID")}</b> poin · ${stats.games} kali main`
              : "Belum ada rekor. Jadilah yang pertama!"
          }
        </p>

      </div>
    `);

    $('[data-game-action="start"]')?.focus({ preventScroll: true });

  }

  function pauseScreen() {
    showOverlay(`
      <div class="overlay-card compact">
        <span class="overlay-emoji" aria-hidden="true">⏸️</span>
        <h2>Dijeda</h2>
        <p class="overlay-lead">Ambil napas dulu. Permainan menunggumu.</p>
        <button type="button" class="btn btn-primary overlay-start" data-game-action="resume">
          <span>Lanjutkan</span>
        </button>
        <button type="button" class="btn btn-outline" data-game-action="quit">
          <span>Keluar ke menu</span>
        </button>
      </div>
    `);

    $('[data-game-action="resume"]')?.focus({ preventScroll: true });
  }

  function gameOverScreen(result) {

    const accuracy = answered
      ? Math.round((correct / answered) * 100)
      : 0;

    const review = [...mistakes.values()].slice(0, 4);

    showOverlay(`
      <div class="overlay-card result">

        <span class="overlay-emoji" aria-hidden="true">
          ${result.newRecord ? "🏆" : score >= 100 ? "🌟" : "🌍"}
        </span>

        <h2>${result.newRecord ? "Rekor baru!" : "Permainan selesai"}</h2>

        <div class="result-score">
          <b>${score.toLocaleString("id-ID")}</b>
          <small>POIN</small>
        </div>

        <div class="result-stats">
          <div><b>${correct}</b><small>Benar</small></div>
          <div><b>${accuracy}%</b><small>Akurasi</small></div>
          <div><b>${bestStreak}</b><small>Beruntun</small></div>
          <div><b>${level}</b><small>Level</small></div>
        </div>

        <div class="result-actions">
          <button type="button" class="btn btn-primary" data-game-action="again">
            <span>Main Lagi</span>
          </button>
          <button type="button" class="btn btn-outline" data-game-action="menu">
            <span>Ganti Mode</span>
          </button>
          <button type="button" class="btn btn-ghost" data-game-action="classify">
            <span>Klasifikasi Sungguhan</span>
          </button>
        </div>

        ${
          review.length
            ? `
              <div class="result-review">
                <h3>Yang perlu dipelajari</h3>
                <ul>
                  ${review.map(({ item, picked }) => `
                    <li>
                      <span class="rv-emoji" aria-hidden="true">${item.emoji}</span>
                      <div>
                        <b>${escapeHTML(item.name)}</b>
                        <em>→ ${escapeHTML(binLabel(item.cat))}</em>
                        <p>${escapeHTML(item.why)}${
                          picked
                            ? ""
                            : " <i>(terlambat dipilah)</i>"
                        }</p>
                      </div>
                    </li>
                  `).join("")}
                </ul>
              </div>
            `
            : `<p class="overlay-lead">Pemilahan tanpa kesalahan. Keren!</p>`
        }


      </div>
    `);

    $('[data-game-action="again"]')?.focus({ preventScroll: true });

  }

  /* ---------- item ---------- */

  function nextItem() {

    if (bag.length === 0) {
      bag = shuffle(WASTE_ITEMS);

      // Hindari item yang sama muncul dua kali berturut-turut
      if (current && bag[bag.length - 1].name === current.name) {
        bag.unshift(bag.pop());
      }
    }

    return bag.pop();

  }

  function fallSeconds() {

    const config = MODES[mode];

    return Math.max(
      config.minFall,
      config.baseFall - (level - 1) * config.levelStep
    );

  }

  function measure() {
    arenaHeight = arena.clientHeight;
    itemHeight = itemEl.offsetHeight || 124;
  }

  function placeItem(offsetX = 0) {
    itemEl.style.transform = `translate3d(${offsetX}px, ${itemY}px, 0)`;
  }

  function spawn() {

    if (status !== "playing") return;

    measure();

    current = nextItem();
    locked = false;
    itemY = -itemHeight;

    itemEmoji.textContent = current.emoji;
    itemName.textContent = current.name;
    itemEl.setAttribute("aria-label", current.name);

    itemEl.className = "game-item";
    itemEl.hidden = false;

    placeItem();

  }

  function queueSpawn(delay) {
    window.clearTimeout(spawnTimer);
    spawnTimer = window.setTimeout(spawn, delay);
  }

  /* ---------- floating text ---------- */

  function floatText(text, binId, tone = "good") {

    const bin = host.querySelector(`[data-bin="${binId}"]`);
    const arenaRect = arena.getBoundingClientRect();
    const rect = bin
      ? bin.getBoundingClientRect()
      : arenaRect;

    const node = document.createElement("span");

    node.className = `game-float ${tone}`;
    node.textContent = text;
    node.style.left = `${rect.left + rect.width / 2 - arenaRect.left}px`;
    node.style.top = `${arenaRect.height - 20}px`;

    floatLayer.appendChild(node);

    window.setTimeout(() => node.remove(), 900);

  }

  /* ---------- jawaban ---------- */

  function loseLife() {

    lives -= 1;
    streak = 0;

    renderHud();

    arena.classList.remove("hit");
    void arena.offsetWidth;
    arena.classList.add("hit");

    if (lives <= 0) {
      endGame();
      return true;
    }

    return false;

  }

  function resolve(binId) {

    if (status !== "playing" || !current || locked) return;

    locked = true;
    answered += 1;

    const item = current;
    const binButton = host.querySelector(`[data-bin="${binId}"]`);

    if (binId === item.cat) {

      streak += 1;
      correct += 1;
      bestStreak = Math.max(bestStreak, streak);

      const gained = BASE_POINTS * multiplier();

      score += gained;

      floatText(`+${gained}`, binId, "good");

      binButton?.classList.remove("bad");
      binButton?.classList.add("good");
      window.setTimeout(() => binButton?.classList.remove("good"), 420);

      itemEl.classList.add("drop-in");

      say(
        `<b>${escapeHTML(item.name)}</b> masuk <b>${escapeHTML(binLabel(item.cat))}</b>. ${escapeHTML(item.why)}`,
        "good"
      );

      const newLevel = 1 + Math.floor(correct / CORRECT_PER_LEVEL);

      if (newLevel > level) {

        level = newLevel;

        floatText(`Level ${level}!`, "organik", "level");

      }

      renderHud();

      queueSpawn(380);

    } else {

      mistakes.set(item.name, { item, picked: binId });

      binButton?.classList.add("bad");
      window.setTimeout(() => binButton?.classList.remove("bad"), 520);

      floatText("Salah", binId, "bad");

      itemEl.classList.add("wrong");

      say(
        `<b>${escapeHTML(item.name)}</b> seharusnya masuk <b>${escapeHTML(binLabel(item.cat))}</b>. ${escapeHTML(item.why)}`,
        "bad"
      );

      if (loseLife()) return;

      queueSpawn(1100);

    }

    current = null;

  }

  function missed() {

    if (!current || locked) return;

    locked = true;

    const item = current;

    answered += 1;

    mistakes.set(item.name, { item, picked: null });

    itemEl.classList.add("wrong");

    floatText("Terlambat!", item.cat, "bad");

    say(
      `<b>${escapeHTML(item.name)}</b> jatuh. Tempatnya di <b>${escapeHTML(binLabel(item.cat))}</b>. ${escapeHTML(item.why)}`,
      "bad"
    );

    current = null;

    if (loseLife()) return;

    queueSpawn(1100);

  }

  /* ---------- loop ---------- */

  function frame(now) {

    rafId = window.requestAnimationFrame(frame);

    const dt = Math.min((now - lastFrame) / 1000, .05);

    lastFrame = now;

    if (
      status !== "playing" ||
      !current ||
      locked ||
      dragging
    ) {
      return;
    }

    const travel = arenaHeight - itemHeight + itemHeight;

    itemY += (travel / fallSeconds()) * dt;

    placeItem();

    if (itemY >= arenaHeight - itemHeight * .55) {
      missed();
    }

  }

  /* ---------- kontrol permainan ---------- */

  function resetRound() {

    score = 0;
    level = 1;
    streak = 0;
    bestStreak = 0;
    correct = 0;
    answered = 0;
    lives = MODES[mode].lives;
    bag = [];
    current = null;
    locked = false;

    mistakes.clear();

    window.clearTimeout(spawnTimer);

    itemEl.hidden = true;

    say("Seret sampah ke tong yang benar atau tekan angka 1-4.");

    renderHud();

  }

  function start() {

    resetRound();

    hideOverlay();

    status = "playing";

    pauseButton.disabled = false;

    lastFrame = performance.now();

    queueSpawn(350);

  }

  function pause() {

    if (status !== "playing") return;

    status = "paused";

    window.clearTimeout(spawnTimer);

    pauseScreen();

  }

  function resume() {

    if (status !== "paused") return;

    hideOverlay();

    status = "playing";

    lastFrame = performance.now();

    if (!current) {
      queueSpawn(250);
    }

  }

  function toMenu() {

    status = "ready";

    window.clearTimeout(spawnTimer);

    pauseButton.disabled = true;

    resetRound();

    startScreen();

  }

  function endGame() {

    status = "over";

    window.clearTimeout(spawnTimer);

    pauseButton.disabled = true;

    itemEl.hidden = true;

    const result = saveGameResult(email, {
      score,
      correct,
      bestStreak
    });

    onResult(result.stats, { score, correct, bestStreak });

    window.setTimeout(() => gameOverScreen(result), 650);

  }

  /* ---------- seret (drag) ---------- */

  function binUnder(x, y) {

    const stack = document.elementsFromPoint(x, y);

    for (const el of stack) {

      const bin = el.closest?.("[data-bin]");

      if (bin && host.contains(bin)) {
        return bin.dataset.bin;
      }

    }

    return null;

  }

  function onPointerDown(event) {

    if (
      status !== "playing" ||
      !current ||
      locked ||
      event.button > 0
    ) {
      return;
    }

    dragging = {
      startX: event.clientX,
      startY: event.clientY,
      baseY: itemY
    };

    itemEl.setPointerCapture?.(event.pointerId);

    itemEl.classList.add("dragging");

    event.preventDefault();

  }

  function onPointerMove(event) {

    if (!dragging) return;

    const dx = event.clientX - dragging.startX;
    const dy = event.clientY - dragging.startY;

    itemY = dragging.baseY + dy;

    placeItem(dx);

    // Sorot tong yang sedang ditunjuk
    const target = binUnder(event.clientX, event.clientY);

    host.querySelectorAll("[data-bin]").forEach(bin => {
      bin.classList.toggle("target", bin.dataset.bin === target);
    });

  }

  function onPointerUp(event) {

    if (!dragging) return;

    const target = binUnder(event.clientX, event.clientY);

    dragging = null;

    itemEl.classList.remove("dragging");

    host.querySelectorAll("[data-bin]").forEach(bin => {
      bin.classList.remove("target");
    });

    if (target) {
      resolve(target);
      return;
    }

    // Dilepas bukan di tong: kembali ke jalur jatuh
    itemY = Math.min(
      Math.max(itemY, -itemHeight * .2),
      arenaHeight - itemHeight
    );

    itemEl.classList.add("snap");
    placeItem(0);

    window.setTimeout(() => itemEl.classList.remove("snap"), 220);

  }

  itemEl.addEventListener("pointerdown", onPointerDown);
  itemEl.addEventListener("pointermove", onPointerMove);
  itemEl.addEventListener("pointerup", onPointerUp);
  itemEl.addEventListener("pointercancel", onPointerUp);

  /* ---------- klik ---------- */

  function onClick(event) {

    const modeButton = event.target.closest("[data-game-mode]");

    if (modeButton && host.contains(modeButton)) {

      mode = modeButton.dataset.gameMode;

      resetRound();
      startScreen();

      return;

    }

    const action = event.target.closest("[data-game-action]");

    if (action && host.contains(action)) {

      switch (action.dataset.gameAction) {

        case "start":
        case "again":
          start();
          break;

        case "pause":
          pause();
          break;

        case "resume":
          resume();
          break;

        case "quit":
        case "menu":
          toMenu();
          break;

        case "classify":
          onNavigate("classify");
          break;

      }

      return;

    }

    const bin = event.target.closest("[data-bin]");

    if (bin && host.contains(bin)) {
      resolve(bin.dataset.bin);
    }

  }

  host.addEventListener("click", onClick);

  /* ---------- keyboard ---------- */

  function onKeyDown(event) {

    if (
      event.metaKey ||
      event.ctrlKey ||
      event.altKey
    ) {
      return;
    }

    const tag = document.activeElement?.tagName;

    if (tag === "INPUT" || tag === "TEXTAREA") return;

    if (status === "playing") {

      const index = Number(event.key) - 1;

      if (index >= 0 && index < BINS.length) {
        resolve(BINS[index].id);
        event.preventDefault();
        return;
      }

    }

    if (event.key === "Escape" || event.key.toLowerCase() === "p") {

      if (status === "playing") pause();
      else if (status === "paused") resume();

    }

    if (event.key === " " && status === "playing") {
      pause();
      event.preventDefault();
    }

  }

  document.addEventListener("keydown", onKeyDown);

  function onVisibility() {
    if (document.hidden) pause();
  }

  document.addEventListener("visibilitychange", onVisibility);

  window.addEventListener("resize", measure);

  /* ---------- mulai ---------- */

  renderHud();
  startScreen();

  rafId = window.requestAnimationFrame(frame);

  return function destroy() {

    window.cancelAnimationFrame(rafId);
    window.clearTimeout(spawnTimer);

    document.removeEventListener("keydown", onKeyDown);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("resize", measure);

    host.removeEventListener("click", onClick);

  };

}
