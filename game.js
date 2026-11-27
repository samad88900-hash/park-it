/* Park It — free, offline-friendly 2D parking simulator. No paid API, no assets. */
(function () {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;
  const TAU = Math.PI * 2;

  const CAR = { len: 56, wid: 30, wheelbase: 34, maxSteer: 0.62, accel: 190, reverse: 120, brake: 300, max: 230, maxRev: 120 };

  const levels = [
    {
      name: "Straight Bay",
      intro: "Drive forward into the green bay. Keep it slow and straight.",
      par: 24,
      start: { x: 160, y: 180, angle: 0 },
      slot: { x: 720, y: 180, w: 130, h: 68, angle: 0 },
      obstacles: [
        { x: 720, y: 112, w: 160, h: 18, kind: "wall" },
        { x: 720, y: 248, w: 160, h: 18, kind: "wall" },
        { x: 720, y: 62, w: 118, h: 52, kind: "car", color: "#4b6570" },
        { x: 720, y: 298, w: 118, h: 52, kind: "car", color: "#8a6b52" },
        { x: 862, y: 142, w: 14, h: 14, kind: "cone" },
        { x: 862, y: 218, w: 14, h: 14, kind: "cone" }
      ]
    },
    {
      name: "Parallel Park",
      intro: "Slot between two cars. Use reverse and small steering moves.",
      par: 42,
      start: { x: 150, y: 470, angle: 0 },
      slot: { x: 560, y: 470, w: 132, h: 68, angle: 0 },
      obstacles: [
        { x: 560, y: 388, w: 620, h: 16, kind: "wall" },
        { x: 560, y: 552, w: 620, h: 16, kind: "wall" },
        { x: 424, y: 470, w: 112, h: 54, kind: "car", color: "#6b7280" },
        { x: 696, y: 470, w: 112, h: 54, kind: "car", color: "#3f6f8a" },
        { x: 300, y: 470, w: 14, h: 14, kind: "cone" }
      ]
    },
    {
      name: "Tight Garage",
      intro: "Turn into the vertical bay. Watch the walls and the cone.",
      par: 55,
      start: { x: 170, y: 520, angle: 0 },
      slot: { x: 780, y: 300, w: 124, h: 68, angle: -Math.PI / 2 },
      obstacles: [
        { x: 716, y: 300, w: 18, h: 190, kind: "wall" },
        { x: 844, y: 300, w: 18, h: 190, kind: "wall" },
        { x: 780, y: 205, w: 146, h: 18, kind: "wall" },
        { x: 600, y: 420, w: 14, h: 14, kind: "cone" },
        { x: 470, y: 250, w: 120, h: 52, kind: "car", color: "#7a5c5c" }
      ]
    }
  ];

  const BEST_KEY = "parkit.best";
  const THEME_KEY = "parkit.theme";

  let levelIndex = 0;
  let level = levels[0];
  let state = "intro";
  let overlayMode = "intro";
  let car = null;
  let keys = {};
  let touch = { up: false, down: false, left: false, right: false, brake: false };
  let startTime = 0;
  let lastTime = performance.now();
  let elapsed = 0;
  let hold = 0;
  let nearestDist = 999;
  let flash = 0;
  let shake = 0;
  let lastBeep = 0;
  let audioCtx = null;
  let soundOn = true;
  let bestMap = readBest();

  const els = {
    level: byId("hudLevel"), time: byId("hudTime"), damage: byId("hudDamage"),
    gear: byId("hudGear"), sensor: byId("hudSensor"),
    overlay: byId("overlay"), icon: byId("overlayIcon"), title: byId("overlayTitle"),
    text: byId("overlayText"), stars: byId("overlayStars"),
    primary: byId("overlayPrimary"), secondary: byId("overlaySecondary"),
    levelRow: byId("levelRow"), sound: byId("soundBtn"), theme: byId("themeBtn")
  };

  function byId(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function norm(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }

  function readBest() {
    try {
      const v = JSON.parse(localStorage.getItem(BEST_KEY) || "{}");
      return v && typeof v === "object" ? v : {};
    } catch (_) { return {}; }
  }

  function writeBest() {
    try { localStorage.setItem(BEST_KEY, JSON.stringify(bestMap)); } catch (_) {}
  }

  function resetCar() {
    car = {
      x: level.start.x, y: level.start.y, angle: level.start.angle,
      speed: 0, steer: 0, damage: 0, lastHit: 0
    };
    elapsed = 0;
    hold = 0;
    nearestDist = 999;
    flash = 0;
    shake = 0;
  }

  function buildLevelButtons() {
    els.levelRow.innerHTML = "";
    levels.forEach((lv, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "level-btn" + (i === levelIndex ? " active" : "");
      b.textContent = String(i + 1);
      b.title = lv.name;
      b.setAttribute("aria-label", "Level " + (i + 1) + ": " + lv.name);
      b.addEventListener("click", () => loadLevel(i, true));
      els.levelRow.appendChild(b);
    });
  }

  function loadLevel(index, showIntro) {
    levelIndex = clamp(index, 0, levels.length - 1);
    level = levels[levelIndex];
    resetCar();
    buildLevelButtons();
    if (showIntro) showOverlay("intro");
    else hideOverlay();
  }

  function showOverlay(mode) {
    overlayMode = mode;
    state = mode;
    els.overlay.hidden = false;
    els.stars.hidden = mode !== "win";
    els.secondary.hidden = mode === "intro";

    if (mode === "intro") {
      els.icon.textContent = "🅿️";
      els.title.textContent = "Level " + (levelIndex + 1) + " · " + level.name;
      els.text.textContent = level.intro;
      els.primary.textContent = "Start";
    } else if (mode === "win") {
      const stars = computeStars();
      const score = computeScore(stars);
      const prev = bestMap[levelIndex] || 0;
      if (score > prev) { bestMap[levelIndex] = score; writeBest(); }
      els.icon.textContent = "🏆";
      els.title.textContent = "Parked!";
      els.text.textContent = "Time " + elapsed.toFixed(1) + "s · Damage " + Math.round(car.damage) + "% · Best " + (bestMap[levelIndex] || score);
      els.stars.textContent = "★".repeat(stars) + "☆".repeat(3 - stars);
      els.primary.textContent = levelIndex < levels.length - 1 ? "Next level" : "Play again";
      els.secondary.textContent = "Retry";
    } else {
      els.icon.textContent = "💥";
      els.title.textContent = "Too much damage";
      els.text.textContent = "Take it slower. Reverse gently and tap the brakes.";
      els.primary.textContent = "Retry";
    }
    draw();
    updateHud();
  }

  function hideOverlay() {
    els.overlay.hidden = true;
    state = "playing";
    startTime = performance.now();
    lastTime = startTime;
  }

  function computeStars() {
    if (elapsed <= level.par && car.damage < 8) return 3;
    if (elapsed <= level.par * 1.6 && car.damage < 25) return 2;
    return 1;
  }

  function computeScore(stars) {
    return Math.max(0, stars * 1000 + Math.max(0, Math.round((level.par - elapsed) * 12)) - Math.round(car.damage * 4));
  }

  function input() {
    return {
      up: !!keys["w"] || !!keys["arrowup"] || touch.up,
      down: !!keys["s"] || !!keys["arrowdown"] || touch.down,
      left: !!keys["a"] || !!keys["arrowleft"] || touch.left,
      right: !!keys["d"] || !!keys["arrowright"] || touch.right,
      brake: !!keys[" "] || touch.brake
    };
  }

  function ensureAudio() {
    if (!soundOn) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
    } catch (_) { audioCtx = null; }
  }

  function beep(freq, dur, vol) {
    if (!soundOn || !audioCtx) return;
    try {
      const t = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t);
      osc.stop(t + dur);
    } catch (_) {}
  }

  function corners(rect) {
    const a = rect.angle || 0;
    const c = Math.cos(a), s = Math.sin(a);
    const hx = rect.w / 2, hy = rect.h / 2;
    return [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]].map(([x, y]) => ({
      x: rect.x + x * c - y * s,
      y: rect.y + x * s + y * c
    }));
  }

  function axes(points) {
    const out = [];
    for (let i = 0; i < points.length; i++) {
      const p = points[i], q = points[(i + 1) % points.length];
      const ex = q.x - p.x, ey = q.y - p.y;
      const len = Math.hypot(ex, ey) || 1;
      out.push({ x: -ey / len, y: ex / len });
    }
    return out;
  }

  function rectsOverlap(a, b) {
    const ca = corners(a), cb = corners(b);
    for (const ax of axes(ca).concat(axes(cb))) {
      const pa = ca.map(p => p.x * ax.x + p.y * ax.y);
      const pb = cb.map(p => p.x * ax.x + p.y * ax.y);
      if (Math.max.apply(null, pa) < Math.min.apply(null, pb) || Math.max.apply(null, pb) < Math.min.apply(null, pa)) return false;
    }
    return true;
  }

  function carRect() {
    return { x: car.x, y: car.y, w: CAR.len, h: CAR.wid, angle: car.angle };
  }

  function distPointRect(px, py, rect) {
    const a = -(rect.angle || 0);
    const c = Math.cos(a), s = Math.sin(a);
    const dx = px - rect.x, dy = py - rect.y;
    const lx = dx * c - dy * s;
    const ly = dx * s + dy * c;
    const hx = rect.w / 2, hy = rect.h / 2;
    const cx = clamp(lx, -hx, hx), cy = clamp(ly, -hy, hy);
    return Math.hypot(lx - cx, ly - cy);
  }

  function update(dt, now) {
    const inp = input();
    const prev = { x: car.x, y: car.y, angle: car.angle, speed: car.speed };

    const steerTarget = (inp.left ? -1 : 0) + (inp.right ? 1 : 0);
    car.steer += (steerTarget * CAR.maxSteer - car.steer) * Math.min(1, dt * 9);

    if (inp.up) car.speed += CAR.accel * dt;
    else if (inp.down) {
      if (car.speed > 8) car.speed -= CAR.brake * dt;
      else car.speed -= CAR.reverse * dt;
    } else {
      car.speed *= Math.pow(0.94, dt * 60);
    }
    if (inp.brake) car.speed *= Math.pow(0.82, dt * 60);
    car.speed = clamp(car.speed, -CAR.maxRev, CAR.max);

    car.angle += (car.speed / CAR.wheelbase) * Math.tan(car.steer) * dt;
    car.x += Math.cos(car.angle) * car.speed * dt;
    car.y += Math.sin(car.angle) * car.speed * dt;

    let hit = car.x < 30 || car.x > W - 30 || car.y < 30 || car.y > H - 30;
    if (!hit) {
      const cr = carRect();
      for (const o of level.obstacles) {
        if (rectsOverlap(cr, o)) { hit = true; break; }
      }
    }
    if (hit) {
      car.x = prev.x; car.y = prev.y; car.angle = prev.angle;
      const impact = Math.abs(prev.speed);
      car.speed = -prev.speed * 0.12;
      if (now - car.lastHit > 280) {
        car.damage = Math.min(100, car.damage + Math.max(2, impact * 0.11));
        car.lastHit = now;
        flash = 0.32;
        shake = Math.min(12, impact * 0.2);
        beep(150, 0.13, 0.07);
      }
    }

    nearestDist = 999;
    for (const o of level.obstacles) {
      const d = distPointRect(car.x, car.y, o) - CAR.wid / 2;
      if (d < nearestDist) nearestDist = d;
    }

    const interval = nearestDist < 42 ? 120 : nearestDist < 85 ? 260 : nearestDist < 140 ? 480 : 0;
    if (interval && now - lastBeep > interval) {
      beep(nearestDist < 42 ? 1050 : 760, 0.045, 0.035);
      lastBeep = now;
    }

    const parked = isParked() && !hit;
    hold = parked ? hold + dt : 0;
    elapsed = (now - startTime) / 1000;

    if (hold > 0.55) showOverlay("win");
    else if (car.damage >= 100) showOverlay("lose");
  }

  function isParked() {
    const s = level.slot;
    const dist = Math.hypot(car.x - s.x, car.y - s.y);
    const angleDiff = Math.abs(norm(car.angle - (s.angle || 0)));
    return dist < 17 && angleDiff < 0.20 && Math.abs(car.speed) < 12;
  }

  function rr(x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function drawLot() {
    ctx.fillStyle = "#2b3135";
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = "rgba(255,255,255,.045)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 80) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y <= H; y += 80) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    ctx.fillStyle = "rgba(255,255,255,.06)";
    ctx.fillRect(0, 0, W, 14); ctx.fillRect(0, H - 14, W, 14);
    ctx.fillRect(0, 0, 14, H); ctx.fillRect(W - 14, 0, 14, H);

    ctx.fillStyle = "rgba(255,255,255,.12)";
    for (let x = 100; x < W - 100; x += 150) ctx.fillRect(x, H / 2 - 2, 70, 4);
  }

  function drawSlot() {
    const s = level.slot;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle || 0);
    ctx.fillStyle = "rgba(92, 192, 158, .14)";
    rr(-s.w / 2, -s.h / 2, s.w, s.h, 9); ctx.fill();
    ctx.strokeStyle = "rgba(92, 192, 158, .95)";
    ctx.lineWidth = 4;
    ctx.setLineDash([12, 8]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = "rgba(92, 192, 158, .9)";
    ctx.beginPath();
    ctx.moveTo(-s.w / 2 + 18, 0);
    ctx.lineTo(-s.w / 2 + 42, -10);
    ctx.lineTo(-s.w / 2 + 42, 10);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawObstacle(o) {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(o.angle || 0);
    if (o.kind === "wall") {
      ctx.fillStyle = "#6a7178";
      rr(-o.w / 2, -o.h / 2, o.w, o.h, 4); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.16)";
      ctx.fillRect(-o.w / 2 + 3, -o.h / 2 + 3, o.w - 6, 3);
    } else if (o.kind === "cone") {
      ctx.fillStyle = "#f59e0b";
      ctx.beginPath();
      ctx.moveTo(0, -o.h / 2 - 5);
      ctx.lineTo(o.w / 2, o.h / 2);
      ctx.lineTo(-o.w / 2, o.h / 2);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.fillRect(-o.w / 2 + 2, -1, o.w - 4, 4);
    } else {
      ctx.fillStyle = "rgba(0,0,0,.28)";
      rr(-o.w / 2 + 3, -o.h / 2 + 4, o.w, o.h, 8); ctx.fill();
      ctx.fillStyle = o.color || "#64748b";
      rr(-o.w / 2, -o.h / 2, o.w, o.h, 8); ctx.fill();
      ctx.fillStyle = "rgba(12,20,28,.55)";
      rr(-12, -o.h / 2 + 5, 22, o.h - 10, 4); ctx.fill();
      ctx.fillStyle = "rgba(255,236,170,.85)";
      ctx.fillRect(o.w / 2 - 5, -o.h / 2 + 4, 4, 6);
      ctx.fillRect(o.w / 2 - 5, o.h / 2 - 10, 4, 6);
    }
    ctx.restore();
  }

  function drawCar(inp) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);

    ctx.fillStyle = "rgba(0,0,0,.32)";
    rr(-CAR.len / 2 + 4, -CAR.wid / 2 + 5, CAR.len, CAR.wid, 9); ctx.fill();

    ctx.fillStyle = "#111";
    [[-18, -CAR.wid / 2 - 2], [16, -CAR.wid / 2 - 2], [-18, CAR.wid / 2 - 4], [16, CAR.wid / 2 - 4]].forEach(([x, y]) => {
      rr(x, y, 12, 6, 2); ctx.fill();
    });

    const body = flash > 0 ? "#ff8f8f" : "#e8eef2";
    ctx.fillStyle = body;
    rr(-CAR.len / 2, -CAR.wid / 2, CAR.len, CAR.wid, 9); ctx.fill();

    ctx.fillStyle = "rgba(18,34,44,.62)";
    rr(-8, -CAR.wid / 2 + 5, 20, CAR.wid - 10, 5); ctx.fill();
    ctx.fillStyle = "rgba(18,34,44,.36)";
    rr(-26, -CAR.wid / 2 + 6, 13, CAR.wid - 12, 4); ctx.fill();

    ctx.fillStyle = "#fff3c4";
    ctx.fillRect(CAR.len / 2 - 5, -CAR.wid / 2 + 4, 5, 7);
    ctx.fillRect(CAR.len / 2 - 5, CAR.wid / 2 - 11, 5, 7);
    ctx.fillStyle = (inp.down || inp.brake) ? "#ff4d4d" : "#9b3a3a";
    ctx.fillRect(-CAR.len / 2 + 1, -CAR.wid / 2 + 4, 4, 7);
    ctx.fillRect(-CAR.len / 2 + 1, CAR.wid / 2 - 11, 4, 7);

    ctx.restore();
  }

  function drawMinimap() {
    const mw = 150, mh = 100, pad = 16;
    const x = W - mw - pad, y = pad;
    ctx.save();
    ctx.fillStyle = "rgba(8,12,10,.62)";
    rr(x - 5, y - 5, mw + 10, mh + 10, 9); ctx.fill();
    const sx = mw / W, sy = mh / H;
    ctx.fillStyle = "rgba(92,192,158,.32)";
    const s = level.slot;
    ctx.save();
    ctx.translate(x + s.x * sx, y + s.y * sy);
    ctx.rotate(s.angle || 0);
    ctx.fillRect(-s.w * sx / 2, -s.h * sy / 2, s.w * sx, s.h * sy);
    ctx.restore();
    ctx.fillStyle = "rgba(255,255,255,.25)";
    for (const o of level.obstacles) {
      if (o.kind === "wall") continue;
      ctx.fillRect(x + (o.x - o.w / 2) * sx, y + (o.y - o.h / 2) * sy, Math.max(2, o.w * sx), Math.max(2, o.h * sy));
    }
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(x + car.x * sx, y + car.y * sy, 3.5, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function draw() {
    const inp = input();
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake);
    drawLot();
    drawSlot();
    for (const o of level.obstacles) drawObstacle(o);
    drawCar(inp);
    drawMinimap();
    ctx.restore();

    if (flash > 0) {
      ctx.fillStyle = "rgba(255,70,70," + (flash * .35).toFixed(3) + ")";
      ctx.fillRect(0, 0, W, H);
    }
  }

  function updateHud() {
    els.level.textContent = (levelIndex + 1) + " / " + levels.length;
    els.time.textContent = (state === "playing" ? elapsed : 0).toFixed(1) + "s";
    els.damage.textContent = Math.round(car.damage) + "%";
    els.gear.textContent = car.speed > 2 ? "D" : car.speed < -2 ? "R" : "N";
    const sensor = nearestDist < 42 ? "Near!" : nearestDist < 85 ? "Close" : nearestDist < 140 ? "Watch" : "Clear";
    els.sensor.textContent = sensor;
    els.sensor.style.color = nearestDist < 42 ? "var(--red)" : nearestDist < 85 ? "var(--gold)" : "var(--text)";
  }

  function frame(now) {
    const dt = Math.min(0.033, (now - lastTime) / 1000);
    lastTime = now;
    if (flash > 0) flash = Math.max(0, flash - dt);
    if (shake > 0) shake = Math.max(0, shake - dt * 30);
    if (state === "playing") update(dt, now);
    draw();
    updateHud();
    requestAnimationFrame(frame);
  }

  els.primary.addEventListener("click", () => {
    ensureAudio();
    if (overlayMode === "intro") hideOverlay();
    else if (overlayMode === "win") loadLevel(levelIndex < levels.length - 1 ? levelIndex + 1 : 0, true);
    else loadLevel(levelIndex, false);
  });
  els.secondary.addEventListener("click", () => { ensureAudio(); loadLevel(levelIndex, false); });

  document.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].indexOf(k) !== -1) e.preventDefault();
    if (!keys[k]) ensureAudio();
    keys[k] = true;
    if (k === "r") loadLevel(levelIndex, false);
  });
  document.addEventListener("keyup", (e) => { keys[e.key.toLowerCase()] = false; });
  window.addEventListener("blur", () => { keys = {}; touch = { up: false, down: false, left: false, right: false, brake: false }; });

  document.querySelectorAll("[data-control]").forEach((btn) => {
    const control = btn.dataset.control;
    const on = (e) => { e.preventDefault(); ensureAudio(); touch[control] = true; btn.classList.add("active"); };
    const off = (e) => { e.preventDefault(); touch[control] = false; btn.classList.remove("active"); };
    btn.addEventListener("pointerdown", on);
    btn.addEventListener("pointerup", off);
    btn.addEventListener("pointercancel", off);
    btn.addEventListener("pointerleave", off);
  });

  els.sound.addEventListener("click", () => {
    soundOn = !soundOn;
    els.sound.textContent = soundOn ? "🔊" : "🔇";
    els.sound.setAttribute("aria-pressed", soundOn ? "true" : "false");
    els.sound.setAttribute("aria-label", soundOn ? "Sound on" : "Sound off");
    els.sound.title = soundOn ? "Sound on" : "Sound off";
    if (soundOn) { ensureAudio(); beep(700, .06, .04); }
  });

  function setTheme(theme) {
    const dark = theme === "dark";
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    els.theme.textContent = dark ? "☀️" : "🌙";
    els.theme.title = dark ? "Switch to light" : "Switch to dark";
    els.theme.setAttribute("aria-label", els.theme.title);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? "#0c0d0b" : "#fbf8f1";
    try { localStorage.setItem(THEME_KEY, dark ? "dark" : "light"); } catch (_) {}
  }
  els.theme.addEventListener("click", () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"));

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
  }

  window.ParkIt = {
    getState: () => ({
      level: levelIndex + 1, state: state,
      x: Math.round(car.x), y: Math.round(car.y),
      angle: Number(car.angle.toFixed(3)), speed: Number(car.speed.toFixed(1)),
      damage: Math.round(car.damage), elapsed: Number(elapsed.toFixed(2)),
      sensor: Math.round(nearestDist), hold: Number(hold.toFixed(2))
    }),
    loadLevel: (i) => loadLevel(i, true),
    restart: () => loadLevel(levelIndex, false)
  };

  setTheme((() => { try { return localStorage.getItem(THEME_KEY) || "light"; } catch (_) { return "light"; } })());
  loadLevel(0, true);
  requestAnimationFrame(frame);
})();
