/* Park It — free, offline-friendly 3D parking simulator. Three.js (local, MIT).
   Physics stays in a simple 960x640 plane; rendering maps it to a 3D world. */
(function () {
  "use strict";

  const S = 0.04;
  const W = 960;
  const H = 640;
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
  let cameraMode = "chase";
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

  let scene = null;
  let camera = null;
  let topCamera = null;
  let renderer = null;
  let staticGroup = null;
  let playerMesh = null;

  const els = {
    level: byId("hudLevel"), time: byId("hudTime"), damage: byId("hudDamage"),
    gear: byId("hudGear"), sensor: byId("hudSensor"),
    overlay: byId("overlay"), icon: byId("overlayIcon"), title: byId("overlayTitle"),
    text: byId("overlayText"), stars: byId("overlayStars"),
    primary: byId("overlayPrimary"), secondary: byId("overlaySecondary"),
    levelRow: byId("levelRow"), sound: byId("soundBtn"), theme: byId("themeBtn"),
    camera: byId("cameraBtn"), sceneWrap: byId("scene"), flash: byId("flash")
  };
  const mini = byId("minimap");
  const mctx = mini.getContext("2d");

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

  function makeCarMesh(color, L, Wd, isPlayer) {
    const group = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: color, roughness: .55, metalness: .08 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(L, .5, Wd), bodyMat);
    body.position.y = .5;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const glassMat = new THREE.MeshStandardMaterial({ color: 0x14232c, roughness: .35, metalness: .2 });
    const roof = new THREE.Mesh(new THREE.BoxGeometry(L * .52, .42, Wd * .86), glassMat);
    roof.position.set(-L * .07, .94, 0);
    roof.castShadow = true;
    group.add(roof);

    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: .95 });
    const radius = .22 * (L / 2.24);
    const wheelGeo = new THREE.CylinderGeometry(radius, radius, .16, 12);
    wheelGeo.rotateX(Math.PI / 2);
    [[L * .3, Wd / 2], [L * .3, -Wd / 2], [-L * .3, Wd / 2], [-L * .3, -Wd / 2]].forEach(([x, z]) => {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(x, radius + .05, z);
      w.castShadow = true;
      group.add(w);
    });

    const headMat = new THREE.MeshBasicMaterial({ color: isPlayer ? 0xfff3c4 : 0xd9d2b9 });
    [Wd * .3, -Wd * .3].forEach((z) => {
      const h = new THREE.Mesh(new THREE.BoxGeometry(.08, .12, .18), headMat);
      h.position.set(L / 2 - .02, .58, z);
      group.add(h);
    });

    const brakeMat = new THREE.MeshBasicMaterial({ color: 0x8f2f2f });
    [Wd * .3, -Wd * .3].forEach((z) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(.08, .12, .18), brakeMat);
      b.position.set(-L / 2 + .02, .58, z);
      group.add(b);
    });
    group.userData.brakeMat = brakeMat;
    return group;
  }

  function addStaticBox(x, y, z, w, h, d, color, opacity) {
    const mat = new THREE.MeshStandardMaterial({
      color: color, roughness: .9,
      transparent: opacity !== undefined, opacity: opacity === undefined ? 1 : opacity
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    staticGroup.add(mesh);
    return mesh;
  }

  function clearGroup(group) {
    while (group.children.length) {
      const obj = group.children.pop();
      obj.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
          else child.material.dispose();
        }
      });
    }
  }

  function buildStatic() {
    if (!staticGroup) return;
    clearGroup(staticGroup);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(W * S, H * S),
      new THREE.MeshStandardMaterial({ color: 0x2b3135, roughness: 1 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(W * S / 2, 0, H * S / 2);
    ground.receiveShadow = true;
    staticGroup.add(ground);

    addStaticBox(W * S / 2, .4, 0, W * S, .8, .5, 0x6a7178);
    addStaticBox(W * S / 2, .4, H * S, W * S, .8, .5, 0x6a7178);
    addStaticBox(0, .4, H * S / 2, .5, .8, H * S, 0x6a7178);
    addStaticBox(W * S, .4, H * S / 2, .5, .8, H * S, 0x6a7178);

    const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .11 });
    for (let x = 100; x < W - 100; x += 150) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(70 * S, .02, .12), lineMat);
      line.position.set(x * S, .012, H * S / 2);
      staticGroup.add(line);
    }

    const s = level.slot;
    const slotGroup = new THREE.Group();
    slotGroup.position.set(s.x * S, .02, s.y * S);
    slotGroup.rotation.y = -(s.angle || 0);

    const pad = new THREE.Mesh(
      new THREE.PlaneGeometry(s.w * S, s.h * S),
      new THREE.MeshBasicMaterial({ color: 0x5cc09e, transparent: true, opacity: .22, side: THREE.DoubleSide })
    );
    pad.rotation.x = -Math.PI / 2;
    slotGroup.add(pad);

    const edge = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(s.w * S, .04, s.h * S)),
      new THREE.LineBasicMaterial({ color: 0x7ce0bd })
    );
    slotGroup.add(edge);

    const arrow = new THREE.Mesh(
      new THREE.ConeGeometry(.24, .7, 14),
      new THREE.MeshBasicMaterial({ color: 0x7ce0bd })
    );
    arrow.rotation.z = -Math.PI / 2;
    arrow.position.set(-s.w * S / 2 + 1.1, .12, 0);
    slotGroup.add(arrow);
    staticGroup.add(slotGroup);

    for (const o of level.obstacles) {
      if (o.kind === "car") {
        const m = makeCarMesh(o.color || "#64748b", o.w * S, o.h * S, false);
        m.position.set(o.x * S, 0, o.y * S);
        m.rotation.y = -(o.angle || 0);
        staticGroup.add(m);
      } else if (o.kind === "cone") {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(.22, .6, 14),
          new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: .8 })
        );
        cone.position.set(o.x * S, .3, o.y * S);
        cone.castShadow = true;
        staticGroup.add(cone);
      } else {
        addStaticBox(o.x * S, .38, o.y * S, o.w * S, .76, o.h * S, 0x6a7178);
      }
    }
  }

  function initThree() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x20262a);
    scene.fog = new THREE.Fog(0x20262a, 34, 95);

    camera = new THREE.PerspectiveCamera(55, 1.5, .1, 300);
    topCamera = new THREE.PerspectiveCamera(48, 1.5, .1, 300);
    topCamera.up.set(0, 0, -1);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    els.sceneWrap.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x39434a, .9));
    const sun = new THREE.DirectionalLight(0xffffff, .85);
    sun.position.set(12, 22, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -30;
    sun.shadow.camera.right = 30;
    sun.shadow.camera.top = 30;
    sun.shadow.camera.bottom = -30;
    scene.add(sun);

    staticGroup = new THREE.Group();
    scene.add(staticGroup);

    playerMesh = makeCarMesh(0xe8eef2, CAR.len * S, CAR.wid * S, true);
    scene.add(playerMesh);

    resize();
    window.addEventListener("resize", resize);
  }

  function resize() {
    if (!renderer) return;
    const w = els.sceneWrap.clientWidth || 960;
    const h = els.sceneWrap.clientHeight || 640;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    topCamera.aspect = w / h;
    topCamera.updateProjectionMatrix();
  }

  function syncPlayer(inp) {
    if (!playerMesh) return;
    playerMesh.position.set(car.x * S, 0, car.y * S);
    playerMesh.rotation.y = -car.angle;
    playerMesh.userData.brakeMat.color.setHex((inp.down || inp.brake) ? 0xff3333 : 0x8f2f2f);
  }

  function updateCamera(dt) {
    if (!camera || !car) return;
    const hx = Math.cos(car.angle);
    const hz = Math.sin(car.angle);
    if (cameraMode === "chase") {
      const target = new THREE.Vector3(car.x * S, .7, car.y * S);
      const desired = new THREE.Vector3(car.x * S - hx * 7.5, 5.2, car.y * S - hz * 7.5);
      camera.position.lerp(desired, Math.min(1, dt * 5));
      camera.up.set(0, 1, 0);
      camera.lookAt(target.clone().add(new THREE.Vector3(hx * 2, 0, hz * 2)));
    } else {
      topCamera.position.set(car.x * S, 26, car.y * S + .01);
      topCamera.up.set(0, 0, -1);
      topCamera.lookAt(car.x * S, 0, car.y * S);
    }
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
    buildStatic();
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
      gain.gain.exponentialRampToValueAtTime(.0001, t + dur);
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
      car.speed *= Math.pow(.94, dt * 60);
    }
    if (inp.brake) car.speed *= Math.pow(.82, dt * 60);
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
      car.speed = -prev.speed * .12;
      if (now - car.lastHit > 280) {
        car.damage = Math.min(100, car.damage + Math.max(2, impact * .11));
        car.lastHit = now;
        flash = .32;
        shake = Math.min(12, impact * .2);
        beep(150, .13, .07);
      }
    }

    nearestDist = 999;
    for (const o of level.obstacles) {
      const d = distPointRect(car.x, car.y, o) - CAR.wid / 2;
      if (d < nearestDist) nearestDist = d;
    }

    const interval = nearestDist < 42 ? 120 : nearestDist < 85 ? 260 : nearestDist < 140 ? 480 : 0;
    if (interval && now - lastBeep > interval) {
      beep(nearestDist < 42 ? 1050 : 760, .045, .035);
      lastBeep = now;
    }

    const parked = isParked() && !hit;
    hold = parked ? hold + dt : 0;
    elapsed = (now - startTime) / 1000;

    if (hold > .55) showOverlay("win");
    else if (car.damage >= 100) showOverlay("lose");
  }

  function isParked() {
    const s = level.slot;
    const dist = Math.hypot(car.x - s.x, car.y - s.y);
    const angleDiff = Math.abs(norm(car.angle - (s.angle || 0)));
    return dist < 17 && angleDiff < .20 && Math.abs(car.speed) < 12;
  }

  function drawMinimap() {
    const c = mctx;
    c.clearRect(0, 0, mini.width, mini.height);
    const sx = mini.width / W, sy = mini.height / H;

    c.fillStyle = "rgba(255,255,255,.05)";
    c.fillRect(0, 0, mini.width, mini.height);

    const s = level.slot;
    c.save();
    c.translate(s.x * sx, s.y * sy);
    c.rotate(s.angle || 0);
    c.fillStyle = "rgba(92,192,158,.45)";
    c.fillRect(-s.w * sx / 2, -s.h * sy / 2, s.w * sx, s.h * sy);
    c.restore();

    c.fillStyle = "rgba(255,255,255,.24)";
    for (const o of level.obstacles) {
      if (o.kind === "wall") continue;
      c.fillRect((o.x - o.w / 2) * sx, (o.y - o.h / 2) * sy, Math.max(2, o.w * sx), Math.max(2, o.h * sy));
    }

    c.fillStyle = "#ffffff";
    c.beginPath();
    c.arc(car.x * sx, car.y * sy, 3.5, 0, TAU);
    c.fill();
  }

  function draw(dt) {
    if (!renderer) return;
    const inp = input();
    syncPlayer(inp);
    updateCamera(dt);

    const active = cameraMode === "chase" ? camera : topCamera;
    if (shake > 0) {
      active.position.x += (Math.random() - .5) * shake * .03;
      active.position.z += (Math.random() - .5) * shake * .03;
    }
    renderer.render(scene, active);
    drawMinimap();
    els.flash.style.opacity = flash > 0 ? String(Math.min(.9, flash * 2.4)) : "0";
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

  function toggleCamera() {
    cameraMode = cameraMode === "chase" ? "top" : "chase";
    els.camera.textContent = cameraMode === "top" ? "🔝" : "🎥";
    els.camera.title = cameraMode === "top" ? "Chase camera" : "Top camera";
    els.camera.setAttribute("aria-label", els.camera.title);
  }

  function frame(now) {
    const dt = Math.min(.033, (now - lastTime) / 1000);
    lastTime = now;
    if (flash > 0) flash = Math.max(0, flash - dt);
    if (shake > 0) shake = Math.max(0, shake - dt * 30);
    if (state === "playing") update(dt, now);
    draw(dt);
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
  els.camera.addEventListener("click", toggleCamera);

  document.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].indexOf(k) !== -1) e.preventDefault();
    if (!keys[k]) ensureAudio();
    keys[k] = true;
    if (k === "r") loadLevel(levelIndex, false);
    if (k === "c") toggleCamera();
  });
  document.addEventListener("keyup", (e) => { keys[e.key.toLowerCase()] = false; });
  window.addEventListener("blur", () => {
    keys = {};
    touch = { up: false, down: false, left: false, right: false, brake: false };
    document.querySelectorAll("[data-control]").forEach((b) => b.classList.remove("active"));
  });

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
      level: levelIndex + 1, state: state, camera: cameraMode,
      x: Math.round(car.x), y: Math.round(car.y),
      angle: Number(car.angle.toFixed(3)), speed: Number(car.speed.toFixed(1)),
      damage: Math.round(car.damage), elapsed: Number(elapsed.toFixed(2)),
      sensor: Math.round(nearestDist), hold: Number(hold.toFixed(2))
    }),
    loadLevel: (i) => loadLevel(i, true),
    restart: () => loadLevel(levelIndex, false)
  };

  setTheme((() => { try { return localStorage.getItem(THEME_KEY) || "light"; } catch (_) { return "light"; } })());
  initThree();
  loadLevel(0, true);
  requestAnimationFrame(frame);
})();
