/* Park It — free, offline-friendly 3D city driving game. Three.js (local, MIT).
   No paid API, no CDN at runtime. Roads, traffic and missions are procedural. */
(function () {
  "use strict";

  const S = 0.04;
  const W = 960;
  const H = 640;
  const TAU = Math.PI * 2;
  const ROAD_H = [140, 320, 500];
  const ROAD_V = [160, 400, 640, 880];
  const ROAD_W = 70;
  const CAR = { len: 56, wid: 30, wheelbase: 34, maxSteer: .62, accel: 190, reverse: 120, brake: 300, max: 230, maxRev: 120 };

  const missions = [
    {
      name: "Bay Park",
      goal: "Reach the green bay and stop.",
      intro: "Drive east along the road into the green bay. Brake and stop inside it.",
      par: 24, traffic: 2,
      start: { x: 200, y: 124, angle: 0 },
      checkpoints: [{ x: 820, y: 124, angle: 0, stop: true, label: "Parking bay" }]
    },
    {
      name: "City Delivery",
      goal: "Pick up at gold, drop at green.",
      intro: "Collect the package at the gold pin, then deliver it across the city. Watch the traffic.",
      par: 58, traffic: 6,
      start: { x: 200, y: 124, angle: 0 },
      checkpoints: [
        { x: 640, y: 384, r: 34, label: "Pickup" },
        { x: 160, y: 484, angle: 0, stop: true, label: "Drop-off" }
      ]
    },
    {
      name: "Taxi Run",
      goal: "Pick up the fare, drop at the hotel.",
      intro: "Busy streets ahead. Pick up the fare at gold, then drop it at the green hotel pin.",
      par: 75, traffic: 9,
      start: { x: 200, y: 304, angle: 0 },
      checkpoints: [
        { x: 400, y: 484, r: 34, label: "Pickup" },
        { x: 880, y: 484, angle: 0, stop: true, label: "Hotel" }
      ]
    },
    {
      name: "City Sprint",
      goal: "Clear 4 checkpoints fast.",
      intro: "Four checkpoints through the city. Keep moving, dodge the traffic, beat the clock.",
      par: 85, traffic: 12,
      start: { x: 200, y: 124, angle: 0 },
      checkpoints: [
        { x: 400, y: 124, r: 36, label: "Checkpoint 1" },
        { x: 640, y: 304, r: 36, label: "Checkpoint 2" },
        { x: 880, y: 484, r: 36, label: "Checkpoint 3" },
        { x: 400, y: 484, r: 36, label: "Checkpoint 4" }
      ]
    }
  ];

  const BEST_KEY = "parkit.city.best";
  const THEME_KEY = "parkit.theme";

  let levelIndex = 0;
  let mission = missions[0];
  let phase = 0;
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
  let lastAccel = 0;
  let wheelSpin = 0;
  let engineOsc = null;
  let engineGain = null;
  let engineFilter = null;
  let frameCount = 0;
  let lastFrameAt = performance.now();
  let seed = 7;
  let buildings = [];
  let traffic = [];

  let scene = null;
  let camera = null;
  let topCamera = null;
  let renderer = null;
  let staticGroup = null;
  let trafficGroup = null;
  let marker = null;
  let playerMesh = null;
  let trafficLights = [];

  const els = {
    level: byId("hudLevel"), time: byId("hudTime"), damage: byId("hudDamage"),
    gear: byId("hudGear"), speed: byId("hudSpeed"), sensor: byId("hudSensor"),
    missionName: byId("missionName"), missionGoal: byId("missionGoal"),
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
  function rand() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }

  function readBest() {
    try {
      const v = JSON.parse(localStorage.getItem(BEST_KEY) || "{}");
      return v && typeof v === "object" ? v : {};
    } catch (_) { return {}; }
  }
  function writeBest() {
    try { localStorage.setItem(BEST_KEY, JSON.stringify(bestMap)); } catch (_) {}
  }

  function onRoad(x, y) {
    return ROAD_H.some(ry => Math.abs(y - ry) < ROAD_W / 2 + 6) ||
           ROAD_V.some(rx => Math.abs(x - rx) < ROAD_W / 2 + 6);
  }

  function makeCarMesh(color, L, Wd, isPlayer) {
    const root = new THREE.Group();
    const tilt = new THREE.Group();
    root.add(tilt);
    root.userData.tilt = tilt;

    const halfL = L / 2;
    const depth = Wd * .9;
    const radius = .22 * (L / 2.24);

    const profile = new THREE.Shape();
    profile.moveTo(-halfL, .22);
    profile.lineTo(halfL, .22);
    profile.quadraticCurveTo(halfL + .06, .30, halfL, .66);
    profile.lineTo(L * .20, .76);
    profile.lineTo(L * .02, 1.20);
    profile.lineTo(-L * .24, 1.26);
    profile.lineTo(-L * .38, .82);
    profile.lineTo(-halfL, .74);
    profile.closePath();

    const bodyGeo = new THREE.ExtrudeGeometry(profile, {
      depth: depth, bevelEnabled: true, bevelSize: .05,
      bevelThickness: .05, bevelSegments: 2, curveSegments: 6
    });
    bodyGeo.translate(0, 0, -depth / 2);
    const bodyMat = new THREE.MeshStandardMaterial({ color: color, roughness: .38, metalness: .32 });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.castShadow = true;
    body.receiveShadow = true;
    tilt.add(body);

    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x12212a, roughness: .16, metalness: .55,
      transparent: true, opacity: .92, side: THREE.DoubleSide
    });
    const side = new THREE.Shape();
    side.moveTo(L * .14, .82);
    side.lineTo(L * .00, 1.16);
    side.lineTo(-L * .22, 1.20);
    side.lineTo(-L * .34, .86);
    side.closePath();
    const sideGeo = new THREE.ShapeGeometry(side);
    [-1, 1].forEach((sign) => {
      const pane = new THREE.Mesh(sideGeo, glassMat);
      pane.position.z = sign * (depth / 2 + .012);
      tilt.add(pane);
    });

    function slopedGlass(x1, y1, x2, y2) {
      const dx = x2 - x1, dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      const pane = new THREE.Mesh(new THREE.BoxGeometry(.05, len, depth * .82), glassMat);
      pane.position.set((x1 + x2) / 2, (y1 + y2) / 2, 0);
      pane.rotation.z = Math.atan2(-dx, dy);
      tilt.add(pane);
    }
    slopedGlass(L * .20, .78, L * .02, 1.18);
    slopedGlass(-L * .24, 1.24, -L * .36, .84);

    const darkMat = new THREE.MeshStandardMaterial({ color: 0x0c1115, roughness: .6 });
    const grille = new THREE.Mesh(new THREE.BoxGeometry(.06, .16, depth * .52), darkMat);
    grille.position.set(halfL + .015, .43, 0);
    tilt.add(grille);

    const headMat = new THREE.MeshStandardMaterial({
      color: 0xffedb0, emissive: isPlayer ? 0xffd36b : 0x000000,
      emissiveIntensity: .75, roughness: .3
    });
    [depth * .32, -depth * .32].forEach((z) => {
      const h = new THREE.Mesh(new THREE.BoxGeometry(.09, .13, .22), headMat);
      h.position.set(halfL - .03, .60, z);
      tilt.add(h);
    });

    const brakeMat = new THREE.MeshStandardMaterial({ color: 0x8f2020, emissive: 0x000000, roughness: .4 });
    [depth * .32, -depth * .32].forEach((z) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(.09, .13, .22), brakeMat);
      b.position.set(-halfL + .03, .56, z);
      tilt.add(b);
    });
    root.userData.brakeMat = brakeMat;

    const mirrorMat = new THREE.MeshStandardMaterial({ color: color, roughness: .5 });
    [depth / 2 + .08, -depth / 2 - .08].forEach((z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(.16, .10, .16), mirrorMat);
      m.position.set(L * .12, .92, z);
      tilt.add(m);
    });

    const tireMat = new THREE.MeshStandardMaterial({ color: 0x111214, roughness: .95 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xb9c0c4, roughness: .35, metalness: .65 });
    const wheelGeo = new THREE.CylinderGeometry(radius, radius, .17, 18);
    wheelGeo.rotateX(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(radius * .62, radius * .62, .18, 14);
    rimGeo.rotateX(Math.PI / 2);

    const wheels = [];
    [[L * .31, depth / 2 + .03, true], [L * .31, -depth / 2 - .03, true],
     [-L * .31, depth / 2 + .03, false], [-L * .31, -depth / 2 - .03, false]].forEach(([x, z, front]) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, radius + .02, z);
      tilt.add(pivot);
      const tire = new THREE.Mesh(wheelGeo, tireMat);
      tire.castShadow = true;
      pivot.add(tire);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      pivot.add(rim);
      wheels.push({ pivot, tire, rim, front });
    });
    root.userData.wheels = wheels;
    root.userData.wheelRadius = radius;
    return root;
  }

  function addBox(group, x, y, z, w, h, d, color, opts) {
    const o = opts || {};
    const mat = new THREE.MeshStandardMaterial({
      color: color, roughness: o.roughness === undefined ? .85 : o.roughness,
      metalness: o.metalness || 0,
      transparent: o.opacity !== undefined, opacity: o.opacity === undefined ? 1 : o.opacity
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = o.cast !== false;
    mesh.receiveShadow = true;
    group.add(mesh);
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

  function buildCity() {
    if (!staticGroup) return;
    clearGroup(staticGroup);
    trafficLights = [];
    buildings = [];
    seed = 7;

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(W * S, H * S),
      new THREE.MeshStandardMaterial({ color: 0x8d9a8f, roughness: 1 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(W * S / 2, 0, H * S / 2);
    ground.receiveShadow = true;
    staticGroup.add(ground);

    const roadMat = 0x3b4248;
    ROAD_H.forEach(ry => addBox(staticGroup, W * S / 2, .015, ry * S, W * S, .03, ROAD_W * S, roadMat, { cast: false }));
    ROAD_V.forEach(rx => addBox(staticGroup, rx * S, .016, H * S / 2, ROAD_W * S, .03, H * S, roadMat, { cast: false }));

    const lineMat = new THREE.MeshBasicMaterial({ color: 0xf2f4ef, transparent: true, opacity: .55 });
    ROAD_H.forEach(ry => {
      for (let x = 40; x < W - 20; x += 62) {
        if (ROAD_V.some(rx => Math.abs(x - rx) < 48)) continue;
        const l = new THREE.Mesh(new THREE.BoxGeometry(26 * S, .01, .12), lineMat);
        l.position.set(x * S, .04, ry * S);
        staticGroup.add(l);
      }
    });
    ROAD_V.forEach(rx => {
      for (let y = 30; y < H - 20; y += 62) {
        if (ROAD_H.some(ry => Math.abs(y - ry) < 48)) continue;
        const l = new THREE.Mesh(new THREE.BoxGeometry(.12, .01, 26 * S), lineMat);
        l.position.set(rx * S, .04, y * S);
        staticGroup.add(l);
      }
    });

    const blockX = [[0, 125], [195, 365], [435, 605], [675, 845], [915, 960]];
    const blockY = [[0, 105], [175, 285], [355, 465], [535, 640]];
    const palette = [0xc9b7a3, 0xb9c2c6, 0xd0c0ad, 0xaab7bd, 0xcbb9b0, 0xbcc6b5];
    blockX.forEach((bx) => blockY.forEach((by) => {
      const x0 = bx[0] + 7, x1 = bx[1] - 7, y0 = by[0] + 7, y1 = by[1] - 7;
      if (x1 - x0 < 18 || y1 - y0 < 18) return;
      addBox(staticGroup, (x0 + x1) / 2 * S, .05, (y0 + y1) / 2 * S,
        (x1 - x0) * S, .1, (y1 - y0) * S, 0xc4c8c0, { cast: false });

      const split = (x1 - x0) > 120 && rand() > .35;
      const pieces = split
        ? [[x0, (x0 + x1) / 2 - 5], [(x0 + x1) / 2 + 5, x1]]
        : [[x0, x1]];
      pieces.forEach(([px0, px1]) => {
        const w = (px1 - px0) * (.7 + rand() * .22);
        const h = (y1 - y0) * (.62 + rand() * .3);
        const cx = (px0 + px1) / 2 + (rand() - .5) * 8;
        const cy = (y0 + y1) / 2 + (rand() - .5) * 8;
        const height = 1.4 + rand() * 3.6;
        const color = palette[Math.floor(rand() * palette.length)];
        addBox(staticGroup, cx * S, .1 + height / 2, cy * S, w * S, height, h * S, color);
        buildings.push({ x: cx, y: cy, w: w, h: h, angle: 0, kind: "building" });

        const winMat = new THREE.MeshBasicMaterial({ color: 0xffe8a8, transparent: true, opacity: .72 });
        const floors = Math.max(1, Math.floor(height / .8));
        for (let f = 0; f < floors; f++) {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(w * S * .66, .1, .02), winMat);
          strip.position.set(cx * S, .55 + f * .8, cy * S + h * S / 2 + .012);
          staticGroup.add(strip);
        }
      });
    }));

    ROAD_H.forEach(ry => ROAD_V.forEach(rx => {
      const px = rx * S, pz = ry * S;
      addBox(staticGroup, px + .9, .8, pz + .9, .08, 1.6, .08, 0x4b555c);
      const hMat = new THREE.MeshBasicMaterial({ color: 0x44d17a });
      const vMat = new THREE.MeshBasicMaterial({ color: 0xcf3b3b });
      const hl = new THREE.Mesh(new THREE.BoxGeometry(.12, .18, .12), hMat);
      hl.position.set(px + .9, 1.62, pz + .9);
      const vl = new THREE.Mesh(new THREE.BoxGeometry(.12, .18, .12), vMat);
      vl.position.set(px + .72, 1.62, pz + 1.08);
      staticGroup.add(hl); staticGroup.add(vl);
      trafficLights.push({ h: hMat, v: vMat });
    }));

    marker = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x37e08c, transparent: true, opacity: .85, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.62, .07, 8, 28), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = .1;
    marker.add(ring);
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0x37e08c });
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(.22, .55, 12), arrowMat);
    arrow.position.y = 1.7;
    marker.add(arrow);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(.32, .32, 1.5, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x37e08c, transparent: true, opacity: .12, side: THREE.DoubleSide })
    );
    beam.position.y = .8;
    marker.add(beam);
    marker.userData = { ringMat: ringMat, arrowMat: arrowMat, beamMat: beam.material, arrow: arrow };
    staticGroup.add(marker);
  }

  function initThree() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9fc5e2);
    scene.fog = new THREE.Fog(0x9fc5e2, 38, 110);

    camera = new THREE.PerspectiveCamera(55, 1.5, .1, 300);
    topCamera = new THREE.PerspectiveCamera(48, 1.5, .1, 300);
    topCamera.up.set(0, 0, -1);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    els.sceneWrap.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x6d7a72, 1.05));
    const sun = new THREE.DirectionalLight(0xfff3dc, .95);
    sun.position.set(14, 24, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -30;
    sun.shadow.camera.right = 30;
    sun.shadow.camera.top = 30;
    sun.shadow.camera.bottom = -30;
    scene.add(sun);

    staticGroup = new THREE.Group();
    trafficGroup = new THREE.Group();
    scene.add(staticGroup);
    scene.add(trafficGroup);

    playerMesh = makeCarMesh(0xe8eef2, CAR.len * S, CAR.wid * S, true);
    scene.add(playerMesh);

    buildCity();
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

  function trafficAngle(t) {
    if (t.axis === "h") return t.dir > 0 ? 0 : Math.PI;
    return t.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
  }

  function trafficRect(t) {
    return t.axis === "h"
      ? { x: t.pos, y: t.lane, w: CAR.len, h: CAR.wid, angle: trafficAngle(t) }
      : { x: t.lane, y: t.pos, w: CAR.len, h: CAR.wid, angle: trafficAngle(t) };
  }

  function spawnTraffic() {
    if (!trafficGroup) return;
    clearGroup(trafficGroup);
    traffic = [];
    const colors = [0xe0b444, 0x4d7fa3, 0xa85b52, 0x6d8f70, 0xd7d9d4, 0x7d6a9c, 0xcf7b45];
    for (let i = 0; i < mission.traffic; i++) {
      const axis = levelIndex === 0 ? "h" : (rand() > .5 ? "h" : "v");
      const dir = rand() > .5 ? 1 : -1;
      let lane, pos;
      if (axis === "h") {
        const roads = levelIndex === 0 ? ROAD_H.slice(1) : ROAD_H;
        lane = roads[Math.floor(rand() * roads.length)] + (dir > 0 ? -16 : 16);
        pos = 60 + rand() * (W - 120);
        if (Math.abs(lane - mission.start.y) < 26 && Math.abs(pos - mission.start.x) < 150) pos += 190 * dir;
      } else {
        lane = ROAD_V[Math.floor(rand() * ROAD_V.length)] + (dir > 0 ? -16 : 16);
        pos = 40 + rand() * (H - 80);
      }
      let guard = 0;
      while (guard++ < 8 && mission.checkpoints.some((cp) => {
        if (!cp.stop) return false;
        const x = axis === "h" ? pos : lane;
        const y = axis === "h" ? lane : pos;
        return Math.hypot(x - cp.x, y - cp.y) < 95;
      })) pos += 150 * dir;
      const mesh = makeCarMesh(colors[Math.floor(rand() * colors.length)], CAR.len * S, CAR.wid * S, false);
      trafficGroup.add(mesh);
      traffic.push({ mesh: mesh, axis: axis, lane: lane, dir: dir, pos: pos, base: 55 + rand() * 48, speed: 45 });
    }
    traffic.forEach(t => syncTraffic(t));
  }

  function syncTraffic(t) {
    const angle = trafficAngle(t);
    if (t.axis === "h") t.mesh.position.set(t.pos * S, 0, t.lane * S);
    else t.mesh.position.set(t.lane * S, 0, t.pos * S);
    t.mesh.rotation.y = -angle;
  }

  function resetCar() {
    car = {
      x: mission.start.x, y: mission.start.y, angle: mission.start.angle,
      speed: 0, steer: 0, damage: 0, lastHit: 0
    };
    phase = 0;
    elapsed = 0;
    hold = 0;
    nearestDist = 999;
    flash = 0;
    shake = 0;
    lastAccel = 0;
    wheelSpin = 0;
    spawnTraffic();
  }

  function currentTarget() { return mission.checkpoints[phase] || null; }

  function buildLevelButtons() {
    els.levelRow.innerHTML = "";
    missions.forEach((m, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "level-btn" + (i === levelIndex ? " active" : "");
      b.textContent = String(i + 1);
      b.title = m.name;
      b.setAttribute("aria-label", "Mission " + (i + 1) + ": " + m.name);
      b.addEventListener("click", () => loadLevel(i, true));
      els.levelRow.appendChild(b);
    });
  }

  function loadLevel(index, showIntro) {
    levelIndex = clamp(index, 0, missions.length - 1);
    mission = missions[levelIndex];
    resetCar();
    buildLevelButtons();
    els.missionName.textContent = "Mission " + (levelIndex + 1) + " · " + mission.name;
    els.missionGoal.textContent = mission.goal;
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
      els.icon.textContent = "🚗";
      els.title.textContent = "Mission " + (levelIndex + 1) + " · " + mission.name;
      els.text.textContent = mission.intro + " Press W / ↑ or ▲ to drive.";
      els.primary.textContent = "Drive";
    } else if (mode === "win") {
      const stars = computeStars();
      const score = computeScore(stars);
      const prev = bestMap[levelIndex] || 0;
      if (score > prev) { bestMap[levelIndex] = score; writeBest(); }
      els.icon.textContent = "🏁";
      els.title.textContent = "Mission complete!";
      els.text.textContent = "Time " + elapsed.toFixed(1) + "s · Damage " + Math.round(car.damage) + "% · Best " + (bestMap[levelIndex] || score);
      els.stars.textContent = "★".repeat(stars) + "☆".repeat(3 - stars);
      els.primary.textContent = levelIndex < missions.length - 1 ? "Next mission" : "Play again";
      els.secondary.textContent = "Retry";
    } else {
      els.icon.textContent = "💥";
      els.title.textContent = "Car wrecked";
      els.text.textContent = "Slow down near traffic and buildings. Tap ▼ or Space to brake.";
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
    if (elapsed <= mission.par && car.damage < 10) return 3;
    if (elapsed <= mission.par * 1.6 && car.damage < 28) return 2;
    return 1;
  }
  function computeScore(stars) {
    return Math.max(0, stars * 1000 + Math.max(0, Math.round((mission.par - elapsed) * 12)) - Math.round(car.damage * 4));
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
      if (!engineOsc) {
        engineOsc = audioCtx.createOscillator();
        engineFilter = audioCtx.createBiquadFilter();
        engineGain = audioCtx.createGain();
        engineOsc.type = "sawtooth";
        engineOsc.frequency.value = 58;
        engineFilter.type = "lowpass";
        engineFilter.frequency.value = 420;
        engineFilter.Q.value = 1.2;
        engineGain.gain.value = 0;
        engineOsc.connect(engineFilter).connect(engineGain).connect(audioCtx.destination);
        engineOsc.start();
      }
    } catch (_) { audioCtx = null; engineOsc = null; engineGain = null; engineFilter = null; }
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
  function carRect() { return { x: car.x, y: car.y, w: CAR.len, h: CAR.wid, angle: car.angle }; }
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

  function nearestAhead(t) {
    let best = Infinity;
    for (const o of traffic) {
      if (o === t || o.axis !== t.axis || o.dir !== t.dir || Math.abs(o.lane - t.lane) > 18) continue;
      const d = (o.pos - t.pos) * t.dir;
      if (d > 0 && d < best) best = d;
    }
    const lateral = t.axis === "h" ? Math.abs(car.y - t.lane) : Math.abs(car.x - t.lane);
    if (lateral < 28) {
      const p = t.axis === "h" ? car.x : car.y;
      const d = (p - t.pos) * t.dir;
      if (d > 0 && d < best) best = d;
    }
    const cycle = (performance.now() / 1000) % 12;
    const green = t.axis === "h" ? cycle < 6 : cycle >= 6;
    const tx = t.axis === "h" ? t.pos : t.lane;
    const ty = t.axis === "h" ? t.lane : t.pos;
    const nearGoal = mission.checkpoints.some((cp) => cp.stop && Math.hypot(tx - cp.x, ty - cp.y) < 85);
    if (!green && !nearGoal) {
      const cross = t.axis === "h" ? ROAD_V : ROAD_H;
      for (const c of cross) {
        const d = (c - t.pos) * t.dir;
        if (d > 0 && d < 60 && d < best) best = d;
      }
    }
    return best;
  }

  function updateTraffic(dt) {
    for (const t of traffic) {
      const ahead = nearestAhead(t);
      let target = t.base;
      if (ahead < 85) target = t.base * clamp((ahead - 20) / 65, 0, 1);
      const tx = t.axis === "h" ? t.pos : t.lane;
      const ty = t.axis === "h" ? t.lane : t.pos;
      if (mission.checkpoints.some((cp) => cp.stop && Math.hypot(tx - cp.x, ty - cp.y) < 95)) target = Math.max(target, t.base * 1.25);
      t.speed += (target - t.speed) * Math.min(1, dt * 4);
      t.pos += t.dir * t.speed * dt;
      const limit = t.axis === "h" ? W : H;
      if (t.pos < -80) t.pos = limit + 80;
      if (t.pos > limit + 80) t.pos = -80;
      syncTraffic(t);
    }
    const cycle = (performance.now() / 1000) % 12;
    const hGreen = cycle < 6;
    for (const l of trafficLights) {
      l.h.color.setHex(hGreen ? 0x44d17a : 0xcf3b3b);
      l.v.color.setHex(hGreen ? 0xcf3b3b : 0x44d17a);
    }
  }

  function checkMission(dt) {
    const target = currentTarget();
    if (!target) return;
    const d = Math.hypot(car.x - target.x, car.y - target.y);
    if (target.stop) {
      const aligned = Math.abs(norm(car.angle - (target.angle || 0))) < .3;
      if (d < 26 && aligned && Math.abs(car.speed) < 12) hold += dt;
      else hold = 0;
      if (hold > .55) showOverlay("win");
    } else if (d < (target.r || 34)) {
      phase++;
      hold = 0;
      beep(900, .09, .05);
      if (phase >= mission.checkpoints.length) showOverlay("win");
    }
  }

  function hitCar(now, impact) {
    if (now - car.lastHit < 280) return;
    car.damage = Math.min(100, car.damage + Math.max(2, impact * .11));
    car.lastHit = now;
    flash = .32;
    shake = Math.min(12, impact * .2);
    beep(150, .13, .07);
  }

  function update(dt, now) {
    const inp = input();
    const prev = { x: car.x, y: car.y, angle: car.angle, speed: car.speed };
    updateTraffic(dt);

    const steerTarget = (inp.left ? -1 : 0) + (inp.right ? 1 : 0);
    car.steer += (steerTarget * CAR.maxSteer - car.steer) * Math.min(1, dt * 9);

    if (inp.up) car.speed += CAR.accel * dt;
    else if (inp.down) {
      if (car.speed > 8) car.speed -= CAR.brake * dt;
      else car.speed -= CAR.reverse * dt;
    } else car.speed *= Math.pow(.94, dt * 60);
    if (inp.brake) car.speed *= Math.pow(.82, dt * 60);
    if (!onRoad(car.x, car.y)) car.speed *= Math.pow(.88, dt * 60);
    car.speed = clamp(car.speed, -CAR.maxRev, CAR.max);
    lastAccel = (car.speed - prev.speed) / Math.max(dt, .001);

    car.angle += (car.speed / CAR.wheelbase) * Math.tan(car.steer) * dt;
    car.x += Math.cos(car.angle) * car.speed * dt;
    car.y += Math.sin(car.angle) * car.speed * dt;

    const cr = carRect();
    let hit = car.x < 30 || car.x > W - 30 || car.y < 30 || car.y > H - 30;
    let hitTraffic = null;
    if (!hit) for (const b of buildings) {
      if (rectsOverlap(cr, b)) { hit = true; break; }
    }
    if (!hit) for (const t of traffic) {
      if (rectsOverlap(cr, trafficRect(t))) { hit = true; hitTraffic = t; break; }
    }
    if (hit) {
      car.x = prev.x; car.y = prev.y; car.angle = prev.angle;
      if (hitTraffic) {
        car.x -= Math.cos(prev.angle) * 18;
        car.y -= Math.sin(prev.angle) * 18;
        car.x = clamp(car.x, 32, W - 32);
        car.y = clamp(car.y, 32, H - 32);
        hitTraffic.pos += hitTraffic.dir * 48;
        hitTraffic.speed = hitTraffic.base;
      }
      car.speed = -Math.abs(prev.speed) * .12 - 6;
      hitCar(now, Math.abs(prev.speed));
    }

    nearestDist = 999;
    for (const b of buildings) {
      const d = distPointRect(car.x, car.y, b) - CAR.wid / 2;
      if (d < nearestDist) nearestDist = d;
    }
    for (const t of traffic) {
      const d = distPointRect(car.x, car.y, trafficRect(t)) - CAR.wid / 2;
      if (d < nearestDist) nearestDist = d;
    }
    const interval = nearestDist < 42 ? 120 : nearestDist < 85 ? 260 : nearestDist < 140 ? 480 : 0;
    if (interval && now - lastBeep > interval) {
      beep(nearestDist < 42 ? 1050 : 760, .045, .035);
      lastBeep = now;
    }

    elapsed = (now - startTime) / 1000;
    if (state === "playing") checkMission(dt);
    if (state === "playing" && car.damage >= 100) showOverlay("lose");
  }

  function syncPlayer(inp, dt) {
    if (!playerMesh) return;
    playerMesh.position.set(car.x * S, 0, car.y * S);
    playerMesh.rotation.y = -car.angle;

    const speedRatio = clamp(Math.abs(car.speed) / CAR.max, 0, 1);
    const tilt = playerMesh.userData.tilt;
    tilt.rotation.x = clamp(car.steer * speedRatio * .11, -.09, .09);
    tilt.rotation.z = clamp(lastAccel * .0008, -.07, .07);
    tilt.position.y = Math.sin(performance.now() * .018) * Math.min(.018, speedRatio * .018);

    const braking = inp.down || inp.brake;
    playerMesh.userData.brakeMat.color.setHex(braking ? 0xff3b3b : 0x8f2020);
    playerMesh.userData.brakeMat.emissive.setHex(braking ? 0xff2222 : 0x000000);
    playerMesh.userData.brakeMat.emissiveIntensity = braking ? .9 : 0;

    wheelSpin += (car.speed * dt) / playerMesh.userData.wheelRadius;
    for (const w of playerMesh.userData.wheels) {
      if (w.front) w.pivot.rotation.y = -car.steer * .55;
      w.tire.rotation.z = -wheelSpin;
      w.rim.rotation.z = -wheelSpin;
    }
    if (engineOsc && engineGain && engineFilter && audioCtx) {
      const t = audioCtx.currentTime;
      engineOsc.frequency.setTargetAtTime(58 + Math.abs(car.speed) * 1.15, t, .08);
      engineFilter.frequency.setTargetAtTime(420 + speedRatio * 900, t, .08);
      engineGain.gain.setTargetAtTime((soundOn && state === "playing") ? .008 + speedRatio * .018 : 0, t, .1);
    }
  }

  function updateCamera(dt) {
    if (!camera || !car) return;
    const hx = Math.cos(car.angle);
    const hz = Math.sin(car.angle);
    if (cameraMode === "chase") {
      const speedRatio = clamp(Math.abs(car.speed) / CAR.max, 0, 1);
      const dist = 7.6 - speedRatio * 1.1;
      const height = 5.1 - speedRatio * .55;
      const fov = 55 + speedRatio * 7;
      if (Math.abs(camera.fov - fov) > .05) { camera.fov = fov; camera.updateProjectionMatrix(); }
      const target = new THREE.Vector3(car.x * S, .75, car.y * S);
      const desired = new THREE.Vector3(car.x * S - hx * dist, height, car.y * S - hz * dist);
      camera.position.lerp(desired, Math.min(1, dt * 5));
      camera.up.set(0, 1, 0);
      camera.lookAt(target.clone().add(new THREE.Vector3(hx * 2.2, 0, hz * 2.2)));
    } else {
      topCamera.position.set(car.x * S, 26, car.y * S + .01);
      topCamera.up.set(0, 0, -1);
      topCamera.lookAt(car.x * S, 0, car.y * S);
    }
  }

  function drawMarker(now) {
    if (!marker) return;
    const target = currentTarget();
    marker.visible = !!target && state !== "win";
    if (!target) return;
    marker.position.set(target.x * S, .03, target.y * S);
    const pulse = 1 + Math.sin(now * .005) * .08;
    marker.scale.set(pulse, 1, pulse);
    marker.userData.arrow.position.y = 1.7 + Math.sin(now * .004) * .12;
    const color = target.stop ? 0x37e08c : 0xffc94d;
    marker.userData.ringMat.color.setHex(color);
    marker.userData.arrowMat.color.setHex(color);
    marker.userData.beamMat.color.setHex(color);
  }

  function drawMinimap() {
    const c = mctx;
    c.clearRect(0, 0, mini.width, mini.height);
    const sx = mini.width / W, sy = mini.height / H;
    c.fillStyle = "rgba(140,155,145,.22)";
    c.fillRect(0, 0, mini.width, mini.height);
    c.fillStyle = "rgba(45,52,58,.75)";
    ROAD_H.forEach(ry => c.fillRect(0, (ry - ROAD_W / 2) * sy, mini.width, ROAD_W * sy));
    ROAD_V.forEach(rx => c.fillRect((rx - ROAD_W / 2) * sx, 0, ROAD_W * sx, mini.height));
    c.fillStyle = "rgba(30,36,40,.42)";
    for (const b of buildings) c.fillRect((b.x - b.w / 2) * sx, (b.y - b.h / 2) * sy, b.w * sx, b.h * sy);

    const target = currentTarget();
    if (target) {
      c.fillStyle = target.stop ? "#37e08c" : "#ffc94d";
      c.beginPath();
      c.arc(target.x * sx, target.y * sy, 4, 0, TAU);
      c.fill();
    }
    c.fillStyle = "#e5a94b";
    for (const t of traffic) {
      const x = (t.axis === "h" ? t.pos : t.lane) * sx;
      const y = (t.axis === "h" ? t.lane : t.pos) * sy;
      c.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.arc(car.x * sx, car.y * sy, 3.5, 0, TAU);
    c.fill();
  }

  function draw(dt, now) {
    if (!renderer) return;
    const inp = input();
    syncPlayer(inp, dt);
    updateCamera(dt);
    drawMarker(now);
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
    els.level.textContent = (levelIndex + 1) + " / " + missions.length;
    els.time.textContent = (state === "playing" ? elapsed : 0).toFixed(1) + "s";
    els.damage.textContent = Math.round(car.damage) + "%";
    els.gear.textContent = car.speed > 2 ? "D" : car.speed < -2 ? "R" : "N";
    els.speed.textContent = Math.round(Math.abs(car.speed) * .36) + " km/h";
    const sensor = nearestDist < 42 ? "Near!" : nearestDist < 85 ? "Close" : nearestDist < 140 ? "Watch" : "Clear";
    els.sensor.textContent = sensor;
    els.sensor.style.color = nearestDist < 42 ? "var(--red)" : nearestDist < 85 ? "var(--gold)" : "var(--text)";
    const target = currentTarget();
    if (target && state === "playing") {
      els.missionGoal.textContent = (target.label ? target.label + " · " : "") + mission.goal;
    }
  }

  function toggleCamera() {
    cameraMode = cameraMode === "chase" ? "top" : "chase";
    els.camera.textContent = cameraMode === "top" ? "🔝" : "🎥";
    els.camera.title = cameraMode === "top" ? "Chase camera" : "Top camera";
    els.camera.setAttribute("aria-label", els.camera.title);
  }

  function frame(now) {
    frameCount++;
    lastFrameAt = now;
    const dt = Math.min(.033, (now - lastTime) / 1000);
    lastTime = now;
    if (flash > 0) flash = Math.max(0, flash - dt);
    if (shake > 0) shake = Math.max(0, shake - dt * 30);
    if (state === "playing") update(dt, now);
    else updateTraffic(dt);
    draw(dt, now);
    updateHud();
    requestAnimationFrame(frame);
  }

  els.primary.addEventListener("click", () => {
    ensureAudio();
    if (overlayMode === "intro") hideOverlay();
    else if (overlayMode === "win") loadLevel(levelIndex < missions.length - 1 ? levelIndex + 1 : 0, true);
    else loadLevel(levelIndex, false);
  });
  els.secondary.addEventListener("click", () => { ensureAudio(); loadLevel(levelIndex, false); });
  els.camera.addEventListener("click", toggleCamera);

  document.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].indexOf(k) !== -1) e.preventDefault();
    if (!keys[k]) ensureAudio();
    keys[k] = true;
    if (state === "intro" && ["w", "arrowup", "s", "arrowdown", "a", "arrowleft", "d", "arrowright", " "].indexOf(k) !== -1) hideOverlay();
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
    const on = (e) => {
      e.preventDefault();
      ensureAudio();
      if (state === "intro") hideOverlay();
      touch[control] = true;
      btn.classList.add("active");
    };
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
      mission: levelIndex + 1, name: mission.name, phase: phase, targets: mission.checkpoints.length,
      state: state, camera: cameraMode,
      x: Math.round(car.x), y: Math.round(car.y), angle: Number(car.angle.toFixed(3)),
      speed: Number(car.speed.toFixed(1)), damage: Math.round(car.damage),
      elapsed: Number(elapsed.toFixed(2)), sensor: Math.round(nearestDist), hold: Number(hold.toFixed(2)),
      traffic: traffic.length,
      frames: frameCount,
      trafficPos: traffic.slice(0, 4).map(t => ({ a: t.axis, p: Math.round(t.pos), l: Math.round(t.lane), d: t.dir, s: Math.round(t.speed) })),
      lightH: ((performance.now() / 1000) % 12) < 6,
      wheels: playerMesh ? playerMesh.userData.wheels.length : 0,
      wheelSpin: playerMesh ? Number(playerMesh.userData.wheels[0].tire.rotation.z.toFixed(1)) : 0
    }),
    loadLevel: (i) => loadLevel(i, true),
    restart: () => loadLevel(levelIndex, false),
    _warp: (x, y, a) => { car.x = x; car.y = y; car.angle = a === undefined ? 0 : a; car.speed = 0; }
  };

  setTheme((() => { try { return localStorage.getItem(THEME_KEY) || "light"; } catch (_) { return "light"; } })());
  initThree();
  loadLevel(0, true);
  requestAnimationFrame(frame);
  setInterval(() => {
    if (performance.now() - lastFrameAt > 400) frame(performance.now());
  }, 250);
})();
