// AI MAFIA - 3D town view (three.js). Loaded by index.html as a plain script, after three.min.js.
// It only DRAWS: the game state (T) still comes from the same game lines as the log, and the names, roles,
// subtitles and vote arrows are drawn by index.html on a flat canvas on top of this one.
(function () {
  'use strict';
  if (!window.THREE) return;
  const THREE = window.THREE, V3 = THREE.Vector3;
  const IS_FILE = location.protocol === 'file:'; // WebGL may not read images from file://, so heads show initials there
  const rr = i => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }; // fixed pseudo-random numbers
  const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = t => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const angLerp = (a, b, t) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; };
  const TALL = 1.12; // players are stretched a bit taller (heads stay square)
  const U = 0.72; // one "block" of a figure, in metres (a figure is 3.15 blocks tall)

  let renderer, scene, camera, canvas, sun, hemi, sky, skyT, stars, moon, sunBall, moonGlow, sunGlow, clouds = [], confetti;
  let sets = {}, cur = null, lampLights = [], lampMat, winLit, nightAmt = 0, skyNight = -1, lastT = 0, quality = 0, slow = 0, frameMs = 16, shTick = 9;
  let sfNow = false, fan = null, beacon = null, water = null, followOn = false, camAng = null; // camAng: where around the ring the close-up camera is aiming (swings the short way round between speakers)
  const figs = {}, texCache = {};
  const camPos = new V3(0, 9, 19), camLook = new V3(0, 1.1, 0), tmp = new V3(), tmp2 = new V3();

  // ---------- small builders ----------
  const std = (color, o) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.92, metalness: 0, flatShading: true }, o || {}));
  function add(parent, mesh, x, y, z, shadow) { mesh.position.set(x || 0, y || 0, z || 0); if (shadow !== false) { mesh.castShadow = true; mesh.receiveShadow = true; } parent.add(mesh); return mesh; }
  const box = (p, w, h, d, mat, x, y, z, sh) => add(p, new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat), x, y, z, sh);
  const cyl = (p, rt, rb, h, seg, mat, x, y, z, sh) => add(p, new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat), x, y, z, sh);
  const ball = (p, r, mat, x, y, z, sh) => add(p, new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mat), x, y, z, sh);
  function gable(p, w, h, d, mat, x, y, z) { // a pitched roof
    const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.lineTo(-w / 2, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2);
    return add(p, new THREE.Mesh(g, mat), x, y, z);
  }
  function canvasTex(size, draw, rx, ry) {
    const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    if (rx) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry || rx); }
    return t;
  }
  const grey = (v, a) => `rgba(${v},${v},${v},${a == null ? 1 : a})`;
  function speckle(g, s, n, lo, hi, a) { for (let i = 0; i < n; i++) { g.fillStyle = grey(lo + Math.floor(rr(i * 3.1 + s) * (hi - lo)), a); g.fillRect(rr(i + 1.7) * s, rr(i * 2.3 + 9) * s, 1 + rr(i + 5) * 3, 1 + rr(i + 8) * 3); } }
  const texCobble = () => canvasTex(512, (g, s) => {
    g.fillStyle = '#6f6a60'; g.fillRect(0, 0, s, s);
    const n = 9, c = s / n;
    for (let r = 0; r < n; r++) for (let q = -1; q < n; q++) {
      const x = q * c + (r % 2) * c / 2, y = r * c, k = rr(r * 13 + q * 7), v = 150 + Math.floor(k * 60);
      g.fillStyle = `rgb(${v},${v - 6},${v - 18})`; g.beginPath();
      const pad = 3 + rr(r + q * 3) * 2; g.roundRect(x + pad, y + pad, c - pad * 2, c - pad * 2, 9); g.fill();
      for (const dx of [0, s, -s]) if (dx) { g.beginPath(); g.roundRect(x + dx + pad, y + pad, c - pad * 2, c - pad * 2, 9); g.fill(); }
    }
    speckle(g, s, 500, 60, 230, 0.12);
  }, 6);
  const texGrass = () => canvasTex(256, (g, s) => { g.fillStyle = '#6aa85a'; g.fillRect(0, 0, s, s); for (let i = 0; i < 1400; i++) { g.fillStyle = ['#5d9a4f', '#79b866', '#63a455', '#86c06f'][Math.floor(rr(i) * 4)]; g.fillRect(rr(i + 3) * s, rr(i * 1.7 + 11) * s, 2, 3 + rr(i + 6) * 4); } }, 40);
  const texWood = (base) => canvasTex(256, (g, s) => { g.fillStyle = base; g.fillRect(0, 0, s, s); for (let i = 0; i < 8; i++) { g.fillStyle = grey(0, 0.05 + rr(i) * 0.1); g.fillRect(0, i * s / 8, s, s / 8 - 2); g.fillStyle = grey(0, 0.45); g.fillRect(0, (i + 1) * s / 8 - 2, s, 2); g.fillRect(rr(i + 20) * s, i * s / 8, 2, s / 8); } speckle(g, s, 300, 0, 60, 0.08); }, 4);
  const texTiles = (a, b) => canvasTex(256, (g, s) => { for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { g.fillStyle = (r + c) % 2 ? a : b; g.fillRect(c * s / 4, r * s / 4, s / 4, s / 4); } g.strokeStyle = grey(0, 0.18); g.lineWidth = 2; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * s / 4, 0); g.lineTo(i * s / 4, s); g.moveTo(0, i * s / 4); g.lineTo(s, i * s / 4); g.stroke(); } }, 5);
  const texConcrete = (base) => canvasTex(256, (g, s) => { g.fillStyle = base; g.fillRect(0, 0, s, s); speckle(g, s, 1200, 0, 255, 0.06); g.strokeStyle = grey(0, 0.25); g.lineWidth = 2; g.strokeRect(1, 1, s - 2, s - 2); }, 3);
  const texBrick = (base, mortar) => canvasTex(256, (g, s) => { g.fillStyle = mortar; g.fillRect(0, 0, s, s); const h = s / 8, w = s / 4; for (let r = 0; r < 8; r++) for (let c = -1; c < 4; c++) { g.fillStyle = base; g.globalAlpha = 0.75 + rr(r * 9 + c) * 0.25; g.fillRect(c * w + (r % 2) * w / 2 + 2, r * h + 2, w - 4, h - 4); } g.globalAlpha = 1; speckle(g, s, 400, 0, 80, 0.08); }, 4, 2);
  const texCork = () => canvasTex(256, (g, s) => { g.fillStyle = '#b78a55'; g.fillRect(0, 0, s, s); for (let i = 0; i < 2500; i++) { g.fillStyle = ['#a67a48', '#c79a63', '#8f683b', '#d1a770'][Math.floor(rr(i) * 4)]; g.fillRect(rr(i + 2) * s, rr(i * 1.3 + 5) * s, 2 + rr(i + 9) * 3, 2 + rr(i + 4) * 3); } }, 2, 1);
  const texCity = () => canvasTex(128, (g, s) => { g.fillStyle = '#000'; g.fillRect(0, 0, s, s); for (let r = 0; r < 8; r++) for (let c = 0; c < 5; c++) if (rr(r * 17 + c * 5) > 0.5) { g.fillStyle = rr(r + c * 3) > 0.3 ? '#ffd58a' : '#bfe3ff'; g.fillRect(c * s / 5 + 5, r * s / 8 + 4, s / 5 - 10, s / 8 - 8); } });
  const texGlow = () => canvasTex(128, (g, s) => { const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); });
  const texStripes = (a, b) => canvasTex(64, (g, s) => { for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? a : b; g.fillRect(i * s / 4, 0, s / 4, s); } }, 2, 1);
  const texClock = () => canvasTex(128, (g, s) => { g.fillStyle = '#f3ead2'; g.beginPath(); g.arc(s / 2, s / 2, s / 2 - 2, 0, 7); g.fill(); g.strokeStyle = '#3a2a1c'; g.lineWidth = 6; g.stroke(); g.lineWidth = 4; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.beginPath(); g.moveTo(s / 2 + Math.cos(a) * 46, s / 2 + Math.sin(a) * 46); g.lineTo(s / 2 + Math.cos(a) * 54, s / 2 + Math.sin(a) * 54); g.stroke(); } g.lineWidth = 6; g.beginPath(); g.moveTo(s / 2, s / 2); g.lineTo(s / 2 + 22, s / 2 - 18); g.moveTo(s / 2, s / 2); g.lineTo(s / 2 - 8, s / 2 - 44); g.stroke(); });
  const texMap = () => canvasTex(256, (g, s) => { g.fillStyle = '#d9c9a0'; g.fillRect(0, 0, s, s); g.strokeStyle = '#8a7a55'; g.lineWidth = 3; for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(rr(i) * s, 0); g.lineTo(rr(i + 9) * s, s); g.moveTo(0, rr(i + 3) * s); g.lineTo(s, rr(i + 5) * s); g.stroke(); } g.fillStyle = '#7d8f63'; for (let i = 0; i < 9; i++) g.fillRect(rr(i + 30) * s, rr(i + 40) * s, 22, 16); g.strokeStyle = '#c0261c'; g.lineWidth = 7; for (let i = 0; i < 4; i++) { const x = 30 + rr(i + 50) * 190, y = 30 + rr(i + 60) * 190; g.beginPath(); g.moveTo(x - 12, y - 12); g.lineTo(x + 12, y + 12); g.moveTo(x + 12, y - 12); g.lineTo(x - 12, y + 12); g.stroke(); } });

  // ---------- faces: the sprite image (or coloured initials) as a texture, shared by head, photos and headstones ----------
  function faceTex(p, api) {
    const e = api.getSprite(p), useImg = e.ok && e.img && !IS_FILE, col = e.color || api.colorOf(p.name);
    const src = useImg ? e.img.src : 'init:' + col + api.initials(p);
    const c = texCache[p.name];
    if (c && c.src === src) return c.tex;
    if (c) c.tex.dispose();
    let tex;
    if (useImg) tex = new THREE.Texture(e.img);
    else {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
      g.fillStyle = col; g.fillRect(0, 0, 128, 128); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 96, 128, 32);
      g.fillStyle = 'rgba(255,255,255,.95)'; g.font = '700 58px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(api.initials(p), 64, 64);
      tex = new THREE.CanvasTexture(cv);
    }
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.needsUpdate = true;
    texCache[p.name] = { src, tex };
    return tex;
  }
  const setMap = (mat, tex) => { if (mat.map !== tex) { mat.map = tex; mat.needsUpdate = true; } };

  // ---------- a player: blocky figure, face on the front AND back of the head, plus its soul and headstone ----------
  const stoneMat = std(0x8a9099, { roughness: 1 }), plotMat = std(0x3a3128);
  // A body of blocks on the joints of the VRoids: Robots.blockMover does the moving. at.<joint> = where to hang a block: limbs hang down (-y) from their joint, the rest stands up from it. J is measured in the T-pose, in metres
  function blockRig(parent, J, name) {
    const g = new THREE.Group(); g.scale.y = 1 / TALL; parent.add(g); // the body group is stretched by TALL, the joints are not (a stretched joint would bend out of shape); the blocks are simply made taller
    const M = Robots.blockMover(g, J, 3.15 * U * TALL, rr(name.length * 7 + name.charCodeAt(0)) * 6.28, name), at = {};
    for (const n in M.B) { at[n] = M.B[n]; if (/^(ua|la|ha)/.test(n)) { at[n] = new THREE.Group(); at[n].rotation.z = n.endsWith('L') ? Math.PI / 2 : -Math.PI / 2; M.B[n].add(at[n]); } }
    for (let i = 0; i < 3; i++) M.step({ t: 0, dt: 0.016 }); const crown = new THREE.Group(); crown.position.y = J.head; at.head.add(crown); return { g, at, crown, step: M.step }; // crown = top of the head, for the Mayor's hat
  }
  function makeFigure(name) {
    const g = new THREE.Group(), body = new THREE.Group(), ai = new THREE.Group(); g.add(body); body.add(ai); // ai = the AI body; your Minecraft-skin body (buildSteve) or a robot (setRobot) can sit next to it
    const mT = std(0x888888), mA = std(0x888888), mL = std(0x555555), mS = std(0x888888), mShoe = std(0x22252b);
    const face = [new THREE.MeshStandardMaterial({ roughness: 0.8 }), new THREE.MeshStandardMaterial({ roughness: 0.8 })];
    const TY = U * TALL, rig = blockRig(ai, { head: U - 0.02, hip: [0, 0.93 * TY, 0], waist: [0, 0.95 * TY, 0], neck: [0, 2.15 * TY, 0], shoulder: [0.76 * U, 1.96 * TY, 0], elbow: [0.76 * U + 0.42 * TY, 1.96 * TY, 0], hand: [0.76 * U + 0.86 * TY, 1.96 * TY, 0], leg: [0.26 * U, 0.9 * TY, 0], knee: [0.26 * U, 0.53 * TY, 0], foot: [0.26 * U, 0.16 * TY, 0] }, name);
    const blk = (slot, w, h, d, m, y, z) => { const b = box(slot, w * U, h * TY, d * U, m, 0, y * TY, (z || 0) * U); return b; };
    blk(rig.at.chest, 1.14, 1.22, 0.62, mT, 0.56); blk(rig.at.hips, 1.16, 0.16, 0.64, mL, 0.04); // body and belt
    for (const s of 'LR') { blk(rig.at['ul' + s], 0.45, 0.42, 0.5, mL, -0.17); blk(rig.at['ll' + s], 0.44, 0.4, 0.49, mL, -0.17); blk(rig.at['ft' + s], 0.47, 0.16, 0.62, mShoe, -0.08, 0.05); blk(rig.at['ua' + s], 0.36, 0.5, 0.42, mA, -0.17); blk(rig.at['la' + s], 0.35, 0.44, 0.41, mA, -0.18); blk(rig.at['ha' + s], 0.34, 0.24, 0.4, mS, -0.06); }
    const neck = rig.at.head, arms = [], head = add(neck, new THREE.Mesh(new THREE.BoxGeometry(U, U, U), [mS, mS, mS, mS, face[0], face[1]]), 0, 0.5 * U, 0); body.scale.y = TALL;
    // soul: the head, drifting up
    const soulMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    const soul = add(g, new THREE.Mesh(new THREE.BoxGeometry(U, U, U), soulMat), 0, 2.65 * U * TALL, 0, false); soul.visible = false;
    // headstone with their face carved in (both sides, so it reads from anywhere in the ring)
    const stone = new THREE.Group(); stone.visible = false; stone.scale.setScalar(1.3); g.add(stone);
    box(stone, 1.25, 0.1, 0.8, plotMat, 0, 0.05, 0);
    box(stone, 0.82, 0.85, 0.2, stoneMat, 0, 0.5, 0);
    const top = cyl(stone, 0.41, 0.41, 0.2, 20, stoneMat, 0, 0.92, 0); top.rotation.x = Math.PI / 2;
    const carve = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: 1 });
    for (const s of [1, -1]) { const pl = add(stone, new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.56), carve), 0, 0.84, s * 0.102, false); if (s < 0) pl.rotation.y = Math.PI; box(stone, 0.5, 0.04, 0.02, plotMat, 0, 0.42, s * 0.1, false); }
    scene.add(g);
    return { name, g, body, ai, arms, aRig: rig, aArms: arms, aNeck: neck, neck, head, soul, soulMat, stone, carve, face, mT, mA, mL, mS, col: '', yaw: 0, ph: rr(name.length * 7 + name.charCodeAt(0)) * 6.28, set: null, wasAlive: true, armL: 0, armR: 0 };
  }
  // ---------- Minecraft skin (64x64, or the old 64x32) on a Minecraft-shaped body: the human's alternative to the AI body ----------
  const MC_P = 3.15 * U / 32; // one skin pixel in metres, so a skinned player is as tall as everyone else
  function mcBox(parent, tex, mat, w, h, d, u, v, x, y, z, grow, mirror) {
    const geo = new THREE.BoxGeometry((w + grow) * MC_P, (h + grow) * MC_P, (d + grow) * MC_P), TH = tex.image.height;
    // image rectangles (x0, y0, x1, y1) of the 6 faces, in BoxGeometry order: +x (their left), -x (their right), top, bottom, +z (front), -z (back)
    let R = [[u + d + w, v + d, u + 2 * d + w, v + d + h], [u, v + d, u + d, v + d + h], [u + d, v, u + d + w, v + d], [u + d + w, v, u + d + 2 * w, v + d], [u + d, v + d, u + d + w, v + d + h], [u + 2 * d + w, v + d, u + 2 * d + 2 * w, v + d + h]];
    if (mirror) { R = [R[1], R[0], R[2], R[3], R[4], R[5]].map(r => [r[2], r[1], r[0], r[3]]); } // old skins: the left limb is the right one, flipped
    const uv = geo.attributes.uv;
    for (let f = 0; f < 6; f++) { const [x0, y0, x1, y1] = R[f]; for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, (x0 + uv.getX(k) * (x1 - x0)) / 64, 1 - (y0 + (1 - uv.getY(k)) * (y1 - y0)) / TH); } }
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
  }
  function buildSteve(f, img) {
    if (f.steve) { f.body.remove(f.steve); f.steveDispose && f.steveDispose(); }
    const legacy = img.height < 64, P = MC_P; let slim = false;
    try { // slim ("Alex") skins leave the last column of the arm empty
      const c = document.createElement('canvas'); c.width = 64; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      slim = !legacy && g.getImageData(47, 20, 1, 12).data.every((v, i) => i % 4 !== 3 || v === 0);
    } catch (e) {}
    const aw = slim ? 3 : 4;
    const tex = new THREE.Texture(img); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, alphaTest: 0.5 });
    const root = new THREE.Group(); f.body.add(root);
    const B = (par, w, h, d, u, v, x, y, z, gr, mir) => mcBox(par, tex, mat, w, h, d, u, v, x * P, y * P, z * P, gr || 0, mir);
    const Y = P * TALL, rig = blockRig(root, { head: 8.4 * P - 0.02, hip: [0, 12 * Y, 0], waist: [0, 12.2 * Y, 0], neck: [0, 24 * Y, 0], shoulder: [(4 + aw / 2) * P, 22 * Y, 0], elbow: [(4 + aw / 2) * P + 4 * Y, 22 * Y, 0], hand: [(4 + aw / 2) * P + 9 * Y, 22 * Y, 0], leg: [2 * P, 12 * Y, 0], knee: [2 * P, 6 * Y, 0], foot: [2 * P, 1 * Y, 0] }, f.name);
    const up = n => { const g = new THREE.Group(); g.scale.y = TALL; rig.at[n].add(g); return g; }; // the head stays square, everything else is stretched a bit
    const limb = (a, b, w, u, v, first, mir, gr) => { B(up(a), w, 6, 4, u, v, 0, first, 0, gr, mir); B(up(b), w, 6, 4, u, v + 6, 0, -3, 0, gr, mir); }; // arms and legs are cut in half at the elbow and the knee
    const tr = up('chest'); B(tr, 8, 12, 4, 16, 16, 0, 5.8, 0); if (!legacy) B(tr, 8, 12, 4, 16, 32, 0, 5.8, 0, 0.5);
    limb('ulR', 'llR', 4, 0, 16, -3, false); limb('ulL', 'llL', 4, legacy ? 0 : 16, legacy ? 16 : 48, -3, legacy); // their right is -x
    limb('uaR', 'laR', aw, 40, 16, -1, false); limb('uaL', 'laL', aw, legacy ? 40 : 32, legacy ? 16 : 48, -1, legacy);
    if (!legacy) { limb('ulR', 'llR', 4, 0, 32, -3, false, 0.5); limb('ulL', 'llL', 4, 0, 48, -3, false, 0.5); limb('uaR', 'laR', aw, 40, 32, -1, false, 0.5); limb('uaL', 'laL', aw, 48, 48, -1, false, 0.5); }
    const neck = rig.at.head, arms = []; B(neck, 8, 8, 8, 0, 0, 0, 4, 0); B(neck, 8, 8, 8, 32, 0, 0, 4, 0, 1);
    root.visible = false; f.steve = root; f.sRig = rig; f.sArms = arms; f.sNeck = neck; f.skinOn = false;
    f.steveDispose = () => { tex.dispose(); mat.dispose(); root.traverse(o => o.geometry && o.geometry.dispose()); };
  }
  // ---------- robot bodies (robots3d.js): the "gizmo" style. The model file loads once; until it has loaded
  // (or if it can't, e.g. when the page is opened as a file), players keep the default AI body. ----------
  const ROBOT_STYLES = { robot4: 'vroid:robonaut.json', vroid: 'vroid', vroidgen: 'vroidgen', badge: 'badge' }; // body style -> robot design in robots3d.js
  const robotState = {}; // kind -> 'loading' | 'ready' | 'failed'
  function robotReady(kind) {
    if (!window.Robots || !kind) return false;
    if (!robotState[kind]) { robotState[kind] = 'loading'; Robots.preload(kind).then(() => { robotState[kind] = 'ready'; }, err => { robotState[kind] = 'failed'; console.warn('Robot body unavailable, using the default body:', err.message); }); }
    return robotState[kind] === 'ready';
  }
  // "Robot" style: everyone, you included, is the robot model (bodies/robot.json). "Astronaut": the Astro design in robots3d.js. More models: drop a .json in bodies/ and add a style here.
  function robotKindFor(p, h) {
    const k = p.wear || ROBOT_STYLES[h.bodies] || null; /* p.wear: this one keeps its own style whatever the menu says */ if (k === 'vroidgen') return Robots.vroidGeneric(p.body || p.name); if (k !== 'vroid') return k; // VRoid: everybody has an own body (VROID_OWN in robots3d.js); until it has loaded they wear the plain suit / cardigan
    const nm = p.body || p.name, own = Robots.vroidFor(nm), plain = Robots.vroidPlain(nm); // p.body: a copy of somebody (the cursed bunker)
     return own === plain || robotReady(own) || !robotReady(plain) ? own : plain;
  }
  function setRobot(f, kind, p, h, e, hex) { // kind = robot design to show, or null for none
    if (f.robot && (!kind || f.robot.kind !== kind)) { f.body.remove(f.robot.group); f.robot.dispose(); f.robot = null; f.robotCol = f.robotLogo = f.robotLook = ''; }
    if (!kind) return;
    if (!f.robot) {
      f.robot = Robots.build(kind, { height: 3.15 * U * TALL, color: hex, phase: f.ph });
      f.robot.group.scale.y = 1 / TALL; // the body group is stretched by TALL; robots keep their own proportions
      f.robot.group.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
      f.body.add(f.robot.group);
    }
    if (f.robotCol !== hex) { f.robotCol = hex; f.robot.setColor(hex); }
    { // Robot 4 looks: keyed by the seat's sprite file name (e.g. "chatgpt"), else the player name; see bodies/robot4-looks.json
      const sk = (e.img && e.img.src ? decodeURIComponent(e.img.src.split('/').pop().replace(/\.[^.]+$/, '')) : p.name).toLowerCase(), lk = sk + '|' + (Robots.looksVer ? Robots.looksVer() : 0);
      if (f.robotLook !== lk && f.robot.setLook) { f.robotLook = lk; f.robot.setLook(sk); }
    }
    const useImg = e.ok && e.img && !IS_FILE, key = useImg ? e.img.src : 'init:' + h.initials(p);
    if (f.robotLogo !== key) { f.robotLogo = key; f.robot.setLogoSource(useImg ? e.img : h.initials(p), { bg: hex }); }
  }
  function setRobotMode(f, on) {
    on = on && !!f.robot; if (!!f.robotOn === on) return; f.robotOn = on;
    f.robot && (f.robot.group.visible = on);
    if (on) { f.ai.visible = false; if (f.steve) f.steve.visible = false; f.skinOn = false; f.arms = f.robot.arms; f.neck = f.robot.neck; }
    else { f.ai.visible = true; f.arms = f.aArms; f.neck = f.aNeck; }
  }
  // The Minecraft skin a player wears, or null (= the normal AI body, or a robot). Your own (skins/milkshake.png) follows the same rule.
  // With "Bodies: Default", a player wears one only if skins/<their name>.png exists; everyone else stays a normal AI body.
  function bodyFor(p, h) {
    if (h.bodies !== 'default') return null;
    const own = h.aiSkin && h.aiSkin(p); return own ? { key: 'file:' + own.src, img: own } : null;
  }
  function setSkinMode(f, on) {
    if (!f.steve) on = false; if (f.skinOn === on) return; f.skinOn = on;
    f.ai.visible = !on; if (f.steve) f.steve.visible = on; f.arms = on ? f.sArms : f.aArms; f.neck = on ? f.sNeck : f.aNeck;
  }
  function colourFigure(f, hex) {
    if (f.col === hex) return; f.col = hex;
    const c = new THREE.Color(hex);
    f.mT.color.copy(c); f.mA.color.copy(c).multiplyScalar(0.82); f.mL.color.copy(c).multiplyScalar(0.42); f.mS.color.copy(c).lerp(new THREE.Color(0xffffff), 0.12);
  }
  // st: { x, z, yaw, alive, diedAt, speaking, point (V3|null), look (V3|null), snap }
  // people fall towards the middle of the square. When the platform is in the way they twist while they topple, just far enough to land beside it
  function fallTurn(f, st, sec) {
    const r = Math.hypot(st.x, st.z), L = 3.15 * U * TALL * f.robot.tall * 0.98, free = 2.75; if (f.robot.skirt || r - L >= free || r < 0.5) return 0;
    const a = Math.acos(clamp((r * r + L * L - free * free) / (2 * r * L), -1, 1)); return (f.ph % 1 > 0.5 ? 1 : -1) * a * ease((sec - 0.35) / 1.0);
  }
  function updateFigure(f, st, t, dt) {
    const g = f.g; g.visible = true;
    const k = st.snap ? 1 : 1 - Math.pow(0.002, dt);
    g.position.x = lerp(g.position.x, st.x, k); g.position.z = lerp(g.position.z, st.z, k); g.position.y = st.y || 0;
    let yaw = st.yaw;
    const aim = st.point || st.look;
    if (aim && st.alive) yaw = Math.atan2(aim.x - g.position.x, aim.z - g.position.z);
    f.yaw = st.snap ? yaw : angLerp(f.yaw, yaw, 1 - Math.pow(0.01, dt));
    const td = st.alive ? 0 : (st.diedAt ? clamp((performance.now() - st.diedAt) / 1900, 0, 1) : 1);
    const person = f.robotOn && f.robot && String(f.robot.kind).indexOf('vroid:') === 0, sec = st.alive ? 0 : st.diedAt ? (performance.now() - st.diedAt) / 1000 : 99, D = window.Robots && Robots.DIE || { fade: 2.5, fadeFor: 0.9, stone: 2.9, stoneFor: 0.9 }; // people collapse, lie there and dissolve; robots keep the flying logo
    f.body.visible = person ? sec < D.fade + D.fadeFor : td < 0.45; f.soul.visible = !person && td > 0 && td < 0.9; f.stone.visible = person ? sec > D.stone : td > 0.3;
    if (f.robotOn && f.robot && f.robot.animate) f.robot.animate({ t, dt, speaking: !!st.speaking && st.alive, point: !!st.point && st.alive, look: !!st.look, alive: st.alive, td, die: person && !st.alive ? sec : null, hit: st.alive ? null : st.hit, sink: st.alive ? 0 : ease(td / 0.45) * 1.9, yaw: f.yaw, x: g.position.x, z: g.position.z, text: st.text || '', dance: !!st.dance, late: st.late || 0, free: !!st.free || !!st.dance }); // VRoid: real body language
    if (!st.alive) {
      g.rotation.y = st.yaw; // the stone faces the middle of the square
      f.body.position.y = person ? 0 : -ease(td / 0.45) * 1.9; f.body.rotation.z = 0; f.body.rotation.y = person ? f.yaw - st.yaw + fallTurn(f, st, sec) : 0;
      f.soulMat.color.setHex(st.hit === 'Fire' ? 0xff8a3a : st.hit === 'Ice' ? 0x7fd8ff : 0xffffff);
      f.soul.position.y = 2.65 * U * TALL + td * 3.4; f.soul.rotation.y = f.yaw - st.yaw + td * 2; f.soul.scale.setScalar(1 + td * 0.4); f.soulMat.opacity = clamp(1 - td / 0.9, 0, 1) * 0.9;
      f.stone.position.y = -2 * (1 - ease(person ? clamp((sec - D.stone) / D.stoneFor, 0, 1) : (td - 0.3) / 0.7));
      return;
    }
    g.rotation.y = f.yaw; f.body.position.y = 0; f.body.rotation.y = 0; f.stone.visible = false; f.soul.visible = false;
    if (f.robotOn && f.robot && f.robot.animate) { f.body.rotation.z = 0; return; } // no hopping for people with knees
    f.body.rotation.z = 0; f.away = (f.skinOn && f.sRig ? f.sRig : f.aRig).step({ t, dt, speaking: !!st.speaking, point: !!st.point, look: !!st.look, alive: true, yaw: f.yaw, x: g.position.x, z: g.position.z, text: st.text || '', dance: !!st.dance, late: st.late || 0, free: !!st.free || !!st.dance, groove: 'soft' }).away; // the block bodies move like the VRoids
  }

  // ---------- town ----------
  function house(p, a, r, w, d, h, wall, roof, seed) {
    const g = new THREE.Group(); g.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); g.rotation.y = Math.atan2(-g.position.x, -g.position.z); p.add(g);
    const mw = std(wall), mr = std(roof), trim = std(0x4a3628), doorM = std([0x5b3a26, 0x2f4b5c, 0x6a2f2a, 0x34513a][Math.floor(rr(seed) * 4)]);
    box(g, w, h, d, mw, 0, h / 2, 0); box(g, w + 0.1, 0.35, d + 0.1, std(0x77716a), 0, 0.17, 0);
    const rf = gable(g, w + 0.7, 1.5 + rr(seed + 1) * 0.8, d + 0.8, mr, 0, h, 0);
    if (rr(seed + 2) > 0.5) { rf.rotation.y = Math.PI / 2; rf.scale.set((d + 0.7) / (w + 0.7), 1, (w + 0.8) / (d + 0.8)); }
    box(g, 0.5, 1.5, 0.5, std(0x7a5a4a), w * 0.28, h + 1.1, -d * 0.2); // chimney
    box(g, 0.95, 1.8, 0.12, doorM, (rr(seed + 3) - 0.5) * w * 0.4, 0.9, d / 2 + 0.03); box(g, 1.5, 0.14, 0.6, std(0x8c857b), 0, 0.07, d / 2 + 0.3);
    const floors = h > 4.4 ? 2 : 1, cols = Math.max(2, Math.round(w / 2));
    const win = (x, y, z, ry, i) => { const m = rr(seed * 5 + i) > 0.4 ? winLit : winDark; const f = box(g, 0.95, 1.05, 0.1, trim, x, y, z, false); f.rotation.y = ry; const q = box(g, 0.75, 0.85, 0.14, m, x, y, z, false); q.rotation.y = ry; };
    let i = 0;
    for (let f = 0; f < floors; f++) {
      const y = floors === 2 ? 1.5 + f * 2.2 : h * 0.6;
      for (let c = 0; c < cols; c++) { const x = (c + 0.5) / cols * w - w / 2; if (f === 0 && Math.abs(x) < 0.8 && floors === 1) continue; if (f === 0 && floors === 2 && Math.abs(x - (rr(seed + 3) - 0.5) * w * 0.4) < 0.9) continue; win(x, y, d / 2 + 0.02, 0, i++); }
      for (const s of [-1, 1]) win(s * (w / 2 + 0.02), y, 0, Math.PI / 2, i++);
    }
    return g;
  }
  let winDark;
  function tree(p, x, z, s, kind) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s); p.add(g);
    cyl(g, 0.16, 0.24, 1.5, 6, std(0x5a4030), 0, 0.75, 0);
    const greens = [0x3f8f4a, 0x4fa056, 0x357a45, 0x5aa85a];
    if (kind) { for (let i = 0; i < 3; i++) add(g, new THREE.Mesh(new THREE.ConeGeometry(1.25 - i * 0.3, 1.5, 7), std(greens[i])), 0, 1.7 + i * 0.85, 0); }
    else { ball(g, 1.25, std(greens[0]), 0, 2.5, 0); ball(g, 0.9, std(greens[1]), 0.7, 2.1, 0.3); ball(g, 0.85, std(greens[3]), -0.6, 2.2, -0.4); ball(g, 0.75, std(greens[2]), 0.1, 3.3, 0.1); }
  }
  function buildTown() {
    const g = new THREE.Group(); scene.add(g);
    const grass = add(g, new THREE.Mesh(new THREE.CircleGeometry(140, 48), std(0xffffff, { map: texGrass(), flatShading: false })), 0, 0, 0); grass.rotation.x = -Math.PI / 2; grass.castShadow = false;
    const cob = texCobble(), cobM = std(0xffffff, { map: cob, flatShading: false, roughness: 1 });
    const plaza = add(g, new THREE.Mesh(new THREE.CircleGeometry(10.5, 56), cobM), 0, 0.03, 0); plaza.rotation.x = -Math.PI / 2; plaza.castShadow = false;
    const rim = add(g, new THREE.Mesh(new THREE.RingGeometry(10.5, 11.1, 56), std(0xb9b2a2)), 0, 0.04, 0); rim.rotation.x = -Math.PI / 2; rim.castShadow = false;
    const cob2 = cob.clone(); cob2.needsUpdate = true; cob2.repeat.set(1.2, 9);
    const roadM = std(0xe6e0d2, { map: cob2, flatShading: false, roughness: 1 });
    for (const a of [0, 100, 180, 260]) { const rd = add(g, new THREE.Mesh(new THREE.PlaneGeometry(3, 36), roadM), Math.sin(a * Math.PI / 180) * 28, 0.02, Math.cos(a * Math.PI / 180) * 28); rd.rotation.x = -Math.PI / 2; rd.rotation.z = -a * Math.PI / 180; rd.castShadow = false; }
    // fountain in the middle
    const stone = std(0xa9a69c), stone2 = std(0x8f8c84);
    cyl(g, 2.1, 2.3, 0.55, 24, stone, 0, 0.3, 0); cyl(g, 1.85, 1.85, 0.08, 24, stone2, 0, 0.55, 0);
    water = cyl(g, 1.8, 1.8, 0.06, 24, new THREE.MeshStandardMaterial({ color: 0x4fb3d9, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85 }), 0, 0.58, 0, false);
    cyl(g, 0.22, 0.34, 1.3, 10, stone, 0, 1.1, 0); cyl(g, 0.8, 0.3, 0.25, 14, stone2, 0, 1.8, 0); ball(g, 0.2, stone, 0, 2.05, 0);
    cyl(g, 0.7, 0.7, 0.04, 14, new THREE.MeshStandardMaterial({ color: 0x6cc6e6, roughness: 0.15, transparent: true, opacity: 0.85 }), 0, 1.9, 0, false);
    // houses on the back and sides (the camera side stays open)
    const walls = [0xe9d8b8, 0xd9b99a, 0xf0e4cf, 0xc9a98a, 0xdcc7a6, 0xe5c9b0, 0xcfd6c4, 0xe8cfc0], roofs = [0xa54b3a, 0x8d4233, 0x5d6672, 0xb05c40, 0x6f5a4c, 0x94503c];
    for (let i = 0; i < 11; i++) { const a = (62 + i * 23.6) * Math.PI / 180; if (i === 5) continue; house(g, a, 16.2 + rr(i + 3) * 2.2, 4.4 + rr(i) * 2, 4.2 + rr(i + 7) * 1.6, 3.4 + Math.floor(rr(i + 11) * 3) * 0.9, walls[i % 8], roofs[i % 6], i + 1); }
    for (let i = 0; i < 12; i++) { const a = (48 + i * 24) * Math.PI / 180; house(g, a + 0.2, 27 + rr(i + 31) * 6, 5 + rr(i + 40) * 2.5, 5, 3.6 + Math.floor(rr(i + 51) * 3), walls[(i + 3) % 8], roofs[(i + 2) % 6], i + 30); }
    // town hall with a clock tower, at the back
    const hall = new THREE.Group(); hall.position.set(0, 0, -18.5); g.add(hall);
    const hw = std(0xe3d6bd), hr = std(0x54606e), st2 = std(0x9a948a);
    box(hall, 11, 5, 5.5, hw, 0, 2.5, 0); gable(hall, 11.8, 2.2, 6.3, hr, 0, 5, 0).rotation.y = Math.PI / 2; hall.children[hall.children.length - 1].scale.set(6.3 / 11.8, 1, 11.8 / 6.3);
    box(hall, 3.4, 11, 3.4, hw, 0, 5.5, 1.4); add(hall, new THREE.Mesh(new THREE.ConeGeometry(2.9, 3, 4), hr), 0, 12.5, 1.4).rotation.y = Math.PI / 4;
    box(hall, 3.7, 0.3, 3.7, st2, 0, 11, 1.4); box(hall, 3.7, 0.3, 3.7, st2, 0, 7.6, 1.4);
    const clockM = new THREE.MeshStandardMaterial({ map: texClock(), roughness: 0.7, emissive: 0xfff0cf, emissiveMap: null, emissiveIntensity: 0 });
    const ck = add(hall, new THREE.Mesh(new THREE.CircleGeometry(1.15, 24), clockM), 0, 9.3, 3.12, false); sets._clock = clockM; void ck;
    box(hall, 1.9, 2.9, 0.2, std(0x4b2f22), 0, 1.45, 3.15); for (let i = 0; i < 3; i++) box(hall, 5 - i * 0.6, 0.18, 1.6 - i * 0.4, st2, 0, 0.09 + i * 0.18, 3.6);
    for (const x of [-4, -2.2, 2.2, 4]) { box(hall, 1.05, 1.9, 0.1, std(0x4a3628), x, 2.8, 2.78, false); box(hall, 0.85, 1.7, 0.14, rr(x + 9) > 0.3 ? winLit : winDark, x, 2.8, 2.78, false); }
    // street lamps with real light at night
    const pole = std(0x23262d, { roughness: 0.6 });
    for (let i = 0; i < 6; i++) {
      const a = [52, 96, 150, 210, 264, 308][i] * Math.PI / 180, r = i === 0 || i === 5 ? 11.4 : 9.9, x = Math.sin(a) * r, z = Math.cos(a) * r;
      cyl(g, 0.07, 0.11, 3.3, 8, pole, x, 1.65, z); cyl(g, 0.2, 0.26, 0.3, 8, pole, x, 0.15, z); box(g, 0.5, 0.06, 0.5, pole, x, 3.75, z);
      box(g, 0.34, 0.42, 0.34, lampMat, x, 3.5, z, false);
      const L = new THREE.PointLight(0xffc27a, 0, 17, 1.6); L.position.set(x, 3.4, z); g.add(L); lampLights.push(L);
    }
    // market stall, benches, planters, barrels
    const stall = new THREE.Group(); stall.position.set(-8.2, 0, -3.6); stall.rotation.y = 1.1; g.add(stall);
    const wood = std(0x8a6242), wood2 = std(0x6e4c33);
    for (const [x, z] of [[-1.2, -0.7], [1.2, -0.7], [-1.2, 0.7], [1.2, 0.7]]) box(stall, 0.12, 2.3, 0.12, wood2, x, 1.15, z);
    box(stall, 2.6, 0.12, 1.5, wood, 0, 0.95, 0); box(stall, 2.6, 0.9, 0.08, wood2, 0, 0.47, 0.7);
    const aw = box(stall, 3, 0.08, 2.1, new THREE.MeshStandardMaterial({ map: texStripes('#d9483b', '#f4ecd8'), roughness: 0.9 }), 0, 2.45, 0.1); aw.rotation.x = 0.22;
    const fruit = [0xe2572b, 0xf0b429, 0x7fb548, 0xc0392b]; for (let i = 0; i < 14; i++) ball(stall, 0.13, std(fruit[i % 4]), -1 + (i % 7) * 0.33, 1.13, -0.3 + Math.floor(i / 7) * 0.5);
    for (const a of [128, 232, 285, 75]) { const b = new THREE.Group(), ar = a * Math.PI / 180; b.position.set(Math.sin(ar) * 10, 0, Math.cos(ar) * 10); b.rotation.y = Math.atan2(-b.position.x, -b.position.z); g.add(b); box(b, 1.9, 0.1, 0.55, wood, 0, 0.5, 0); box(b, 1.9, 0.5, 0.09, wood, 0, 0.9, -0.25); for (const x of [-0.8, 0.8]) box(b, 0.1, 0.5, 0.5, pole, x, 0.25, 0); }
    const petals = [0xe85d75, 0xf2c14e, 0xf78154, 0xb5d99c, 0xd6a2e8];
    for (let i = 0; i < 6; i++) { const a = (i * 60) * Math.PI / 180, x = Math.sin(a) * 10.2, z = Math.cos(a) * 10.2; if (i === 0) continue; box(g, 1.3, 0.45, 0.7, std(0x7a5a44), x, 0.23, z).rotation.y = a; for (let k = 0; k < 6; k++) ball(g, 0.17, std(k % 2 ? 0x4f9a50 : petals[(i + k) % 5]), x + (rr(i * 9 + k) - 0.5) * 1, 0.55, z + (rr(i * 5 + k) - 0.5) * 0.4, false); }
    for (const [x, z] of [[8.3, -5.4], [8.9, -4.7], [-6.9, -7.2]]) { cyl(g, 0.34, 0.3, 0.8, 10, wood, x, 0.4, z); cyl(g, 0.36, 0.36, 0.06, 10, pole, x, 0.6, z, false); }
    // trees and far hills
    for (let i = 0; i < 46; i++) { const a = rr(i + 70) * Math.PI * 2, r = 21 + rr(i + 90) * 45, x = Math.sin(a) * r, z = Math.cos(a) * r; if (z > 6 && Math.abs(x) < 12 + z * 0.25) continue; tree(g, x, z, 1.1 + rr(i) * 1.1, i % 3 === 0); }
    for (const [x, z, s, k] of [[12.5, 4.5, 1.5, 0], [-12.8, 5.5, 1.6, 1], [-11.5, -9, 1.2, 0], [11.8, -8.5, 1.3, 1], [-18, 9, 1.9, 0], [18.5, 10, 1.8, 1]]) tree(g, x, z, s, k);
    const hillM = new THREE.MeshLambertMaterial({ color: 0x5c9a58 });
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + 0.3, m = add(g, new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), hillM), Math.sin(a) * 105, -4, Math.cos(a) * 105, false); m.scale.set(38 + rr(i) * 20, 13 + rr(i + 4) * 12, 38); }
    return g;
  }

  // ---------- sci-fi town: a ring-shaped station deck under a glass dome, with a neon street of pods around it ----------
  // Same layout as the classic town (plaza ring, pods where the houses were, hub where the town hall was), so cameras and players work unchanged.
  const SKY_SF = { dayTop: new THREE.Color(0x0d1650), dayBot: new THREE.Color(0x6a46a8), nightTop: new THREE.Color(0x02030c), nightBot: new THREE.Color(0x1a0d33) };
  const NEON = [0x22e0ff, 0xff3ca8, 0xffc233, 0x8cff5a, 0xb36bff], hexCss = c => '#' + c.toString(16).padStart(6, '0');
  const sf = { neon: [], lights: [], red: [], holo: null, rings: [], alarm: null, glow: {}, petals: null };
  function glow(p, col, size, x, y, z, k) { // soft halo around a light (cheap bloom)
    const id = col + '|' + k, m = sf.glow[id] || (sf.glow[id] = new THREE.SpriteMaterial({ map: sf.gtex || (sf.gtex = texGlow()), color: col, transparent: true, opacity: k, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); m.userData.k = k;
    const sp = new THREE.Sprite(m); sp.scale.set(size, size * 0.62, 1); sp.position.set(x, y, z); p.add(sp); return sp;
  }
  const neonMat = (color, k) => { const m = new THREE.MeshStandardMaterial({ color: 0x111418, emissive: color, emissiveIntensity: k || 1.2, roughness: 0.4, flatShading: true }); m.userData.k = k || 1.2; sf.neon.push(m); return m; };
  function signTex(text, color, w, h, size) {
    const c = document.createElement('canvas'); c.width = w || 256; c.height = h || 96; const g = c.getContext('2d');
    g.fillStyle = '#06070c'; g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = hexCss(color); g.lineWidth = 5; g.shadowColor = hexCss(color); g.shadowBlur = 10; g.strokeRect(6, 6, c.width - 12, c.height - 12);
    g.fillStyle = '#ffffff'; g.font = '800 ' + (size || 46) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowBlur = 16; g.fillText(text, c.width / 2, c.height / 2 + 3);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  function signMat(text, color, w, h, size, k) { const t = signTex(text, color, w, h, size); const m = new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: k || 1.1, roughness: 0.5 }); m.userData.k = k || 1.1; sf.neon.push(m); return m; }
  const texPanels = () => canvasTex(256, (g, s) => { g.fillStyle = '#151b29'; g.fillRect(0, 0, s, s); g.strokeStyle = '#2a3652'; g.lineWidth = 3; g.strokeRect(2, 2, s - 4, s - 4); g.lineWidth = 1; g.strokeStyle = '#202a40'; g.beginPath(); g.moveTo(s / 2, 0); g.lineTo(s / 2, s); g.moveTo(0, s / 2); g.lineTo(s, s / 2); g.stroke(); g.fillStyle = '#3a4868'; for (const [x, y] of [[12, 12], [s - 12, 12], [12, s - 12], [s - 12, s - 12]]) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); } speckle(g, s, 500, 20, 90, 0.08); }, 30, 30);
  const texPlaza = () => canvasTex(512, (g, s) => { for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { g.fillStyle = (r + c) % 2 ? '#1c2434' : '#212b3f'; g.fillRect(c * s / 4, r * s / 4, s / 4, s / 4); } g.strokeStyle = 'rgba(80,220,255,0.55)'; g.lineWidth = 2; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * s / 4, 0); g.lineTo(i * s / 4, s); g.moveTo(0, i * s / 4); g.lineTo(s, i * s / 4); g.stroke(); } speckle(g, s, 1500, 30, 110, 0.06); }, 5, 5);
  const texWindows = (seed) => canvasTex(128, (g, s) => { g.fillStyle = '#0a0d15'; g.fillRect(0, 0, s, s); const cols = [0x22e0ff, 0xff3ca8, 0xffc233, 0xdfeaff, 0x8cff5a]; for (let r = 0; r < 16; r++) for (let c = 0; c < 8; c++) { const v = rr(seed * 97 + r * 13 + c * 7); if (v < 0.5) continue; g.fillStyle = hexCss(cols[Math.floor(v * 40) % 5]); g.globalAlpha = 0.6 + (v % 0.1) * 4; g.fillRect(c * 16 + 3, r * 8 + 2, 10, 4); } g.globalAlpha = 1; });
  const texPlanet = () => canvasTex(256, (g, s) => { const gr = g.createLinearGradient(0, 0, 0, s); gr.addColorStop(0, '#6a3fa0'); gr.addColorStop(0.3, '#e0784a'); gr.addColorStop(0.5, '#f2b46a'); gr.addColorStop(0.7, '#b0508a'); gr.addColorStop(1, '#3a2a70'); g.fillStyle = gr; g.fillRect(0, 0, s, s); g.globalAlpha = 0.25; for (let i = 0; i < 40; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#201040'; g.fillRect(0, rr(i) * s, s, 2 + rr(i + 9) * 6); } g.globalAlpha = 1; });
  let stageOn = false;
  const LABELS = ['NOODLES', 'BAR', 'ARCADE', 'MED BAY', 'HOTEL', '24H', 'CYBER', 'SHOP', 'CAFE', 'GEAR', 'RAMEN'];
  // a lit shop: warm light, shelves with things on them, a counter, now and then a customer
  const texShop = (col, seed, door) => canvasTex(128, (g, s) => {
    const gr = g.createLinearGradient(0, 0, 0, s); gr.addColorStop(0, '#fff1cf'); gr.addColorStop(0.5, '#f0b870'); gr.addColorStop(1, '#6a3b2c'); g.fillStyle = gr; g.fillRect(0, 0, s, s); g.globalAlpha = 0.3; g.fillStyle = col; g.fillRect(0, 0, s, s); g.globalAlpha = 1;
    if (door) { g.fillStyle = '#141925'; g.fillRect(0, 0, s, 7); g.fillRect(0, 0, 9, s); g.fillRect(s - 9, 0, 9, s); g.fillRect(s / 2 - 3, 0, 6, s); g.fillRect(0, s * 0.72, s, s * 0.28); g.fillStyle = col; g.fillRect(s / 2 - 14, s * 0.4, 5, 24); g.fillRect(s / 2 + 9, s * 0.4, 5, 24); return; }
    for (let r = 0; r < 2; r++) { const y = 42 + r * 30; g.fillStyle = '#3a2430'; g.fillRect(0, y, s, 4); for (let i = 0; i < 9; i++) { const h = 8 + rr(seed * 7 + r * 11 + i) * 13; g.fillStyle = ['#d8404f', '#2f7fc0', '#f4e6c2', '#4a9a5c', '#7a4ca8'][Math.floor(rr(seed + r * 5 + i * 3) * 5)]; g.fillRect(6 + i * 13.5, y - h, 8, h); } }
    if (rr(seed + 21) > 0.4) { const x = 30 + rr(seed + 4) * 66; g.fillStyle = '#20141c'; g.beginPath(); g.arc(x, 62, 10, 0, 7); g.fill(); g.fillRect(x - 13, 72, 26, 50); }
    g.fillStyle = '#2a1a22'; g.fillRect(0, s - 24, s, 24); g.strokeStyle = '#141925'; g.lineWidth = 8; g.strokeRect(0, 0, s, s); g.lineWidth = 4; g.beginPath(); g.moveTo(s / 2, 0); g.lineTo(s / 2, s); g.stroke();
  });
  const shopMat = (col, seed, door) => { const t = texShop(hexCss(col), seed, door), m = new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.55, roughness: 0.3 }); m.userData.k = 0.55; sf.neon.push(m); return m; };
  function pod(p, a, r, w, d, h, seed) {
    const g = new THREE.Group(); g.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); g.rotation.y = Math.atan2(-g.position.x, -g.position.z); p.add(g);
    const col = NEON[Math.floor(rr(seed * 3.3) * NEON.length)], type = Math.floor(rr(seed + 5) * 3), label = LABELS[seed % LABELS.length];
    const hull = std([0x2d3546, 0x333c50, 0x262d3d][seed % 3], { roughness: 0.5, metalness: 0.3 }), trim = std(0x10141c, { roughness: 0.4, metalness: 0.4 });
    let fz;
    if (type === 1) {
      cyl(g, w / 2, w / 2 + 0.15, h, 14, hull, 0, h / 2, 0); fz = w / 2 + 0.07;
      add(g, new THREE.Mesh(new THREE.SphereGeometry(w / 2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), trim), 0, h, 0);
      const ring = add(g, new THREE.Mesh(new THREE.TorusGeometry(w / 2 + 0.18, 0.06, 6, 28), neonMat(col, 1.1)), 0, 0.3, 0, false); ring.rotation.x = Math.PI / 2;
    } else {
      box(g, w, h, d, hull, 0, h / 2, 0); box(g, w + 0.4, 0.3, d + 0.4, trim, 0, h + 0.15, 0); fz = d / 2;
      box(g, w + 0.14, 0.1, d + 0.14, neonMat(col, 1.1), 0, 0.3, 0, false);
      if (type === 2) add(g, new THREE.Mesh(new THREE.SphereGeometry(Math.min(w, d) * 0.3, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), hull), 0, h + 0.3, 0);
    }
    { const dx = type === 1 ? 0 : (rr(seed + 3) - 0.5) * w * 0.3; box(g, 1.3, 2.14, 0.1, neonMat(col, 0.9), dx, 1.05, fz, false); add(g, new THREE.Mesh(new THREE.PlaneGeometry(1.12, 2.0), shopMat(col, seed, true)), dx, 1.0, fz + 0.1, false);
      if (type !== 1) { for (const s of [-1, 1]) { const x0 = dx + s * 0.8, x1 = s * (w / 2 - 0.2), ww = Math.abs(x1 - x0); if (ww < 0.6) continue; box(g, ww + 0.1, 1.1, 0.06, trim, (x0 + x1) / 2, 1.2, fz, false); add(g, new THREE.Mesh(new THREE.PlaneGeometry(ww, 1), shopMat(col, seed * 3 + s, false)), (x0 + x1) / 2, 1.2, fz + 0.05, false); }
        const aw = box(g, w * 0.94, 0.06, 0.8, std(0xffffff, { map: texStripes(hexCss(col), '#1b2233'), roughness: 0.8, flatShading: false }), 0, 2.32, fz + 0.38, false); aw.rotation.x = 0.3; } }
    const sw = Math.min(type === 1 ? w * 0.7 : w * 0.85, 3.2), sg = add(g, new THREE.Mesh(new THREE.PlaneGeometry(sw, sw * 0.34), signMat(label, col, 256, 88, 44)), 0, Math.min(h - 0.6, 3.1) + 0.3, fz + 0.08, false);
    glow(g, col, sw * 1.7, 0, sg.position.y, fz + 0.3, 0.32);
    if (type !== 1 && h > 4.2) { const cols = Math.max(2, Math.round(w / 1.6)); for (let c = 0; c < cols; c++) { const x = (c + 0.5) / cols * w - w / 2; if (Math.abs(x) < 1.0) continue; const lit = rr(seed * 5 + c) > 0.35; box(g, 0.7, 0.55, 0.08, lit ? neonMat([0x22e0ff, 0xffc233, 0xff3ca8][c % 3], 0.9) : trim, x, h - 0.45, fz + 0.03, false); } }
    cyl(g, 0.03, 0.03, 1.6, 5, trim, w * 0.25, h + 1.1, -d * 0.2); ball(g, 0.1, neonMat(col, 1.4), w * 0.25, h + 1.95, -d * 0.2, false);
    if (rr(seed + 8) > 0.5) box(g, 0.22, 0.22, 0.22, sf.alarm, -w * 0.3, h + 0.4, d * 0.25, false);
    return g;
  }
  function buildSciFi() {
    const g = new THREE.Group(); scene.add(g);
    const metal = std(0x2a3140, { roughness: 0.45, metalness: 0.35 }), dark = std(0x10141c, { roughness: 0.4, metalness: 0.4 });
    sf.alarm = new THREE.MeshStandardMaterial({ color: 0x220808, emissive: 0xff2020, emissiveIntensity: 0, roughness: 0.4 });
    // the deck, the plaza and the glowing rings in it
    const deck = add(g, new THREE.Mesh(new THREE.CircleGeometry(70, 56), std(0xffffff, { map: texPanels(), flatShading: false, roughness: 0.7, metalness: 0.1 })), 0, 0, 0); deck.rotation.x = -Math.PI / 2; deck.castShadow = false;
    const plaza = add(g, new THREE.Mesh(new THREE.CircleGeometry(10.5, 56), std(0xffffff, { map: texPlaza(), flatShading: false, roughness: 0.4, metalness: 0.3 })), 0, 0.03, 0); plaza.rotation.x = -Math.PI / 2; plaza.castShadow = false;
    for (const [r0, r1, c, k] of [[10.5, 11.1, 0x22e0ff, 1.3], [8.1, 8.25, 0xff3ca8, 1.0]]) { const rg = add(g, new THREE.Mesh(new THREE.RingGeometry(r0, r1, 64), neonMat(c, k)), 0, 0.045, 0, false); rg.rotation.x = -Math.PI / 2; }
    for (const a of [0, 100, 180, 260]) {
      const rd = new THREE.Group(); rd.position.set(Math.sin(a * Math.PI / 180) * 28, 0.02, Math.cos(a * Math.PI / 180) * 28); rd.rotation.y = a * Math.PI / 180; g.add(rd);
      const road = add(rd, new THREE.Mesh(new THREE.PlaneGeometry(3, 36), std(0x1a2132, { roughness: 0.5, metalness: 0.3 })), 0, 0, 0, false); road.rotation.x = -Math.PI / 2;
      for (const x of [-1.3, 1.3]) { const st = add(rd, new THREE.Mesh(new THREE.PlaneGeometry(0.12, 36), neonMat(0x22e0ff, 0.9)), x, 0.01, 0, false); st.rotation.x = -Math.PI / 2; }
    }
    // hologram in the middle, where the fountain was
    cyl(g, 2.4, 2.7, 0.5, 8, metal, 0, 0.25, 0); const tr = add(g, new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.07, 6, 40), neonMat(0x22e0ff, 1.4)), 0, 0.52, 0, false); tr.rotation.x = Math.PI / 2;
    cyl(g, 1.5, 1.9, 0.25, 8, dark, 0, 0.62, 0); cyl(g, 0.9, 0.9, 0.06, 24, neonMat(0x22e0ff, 1.6), 0, 0.78, 0, false);
    const beam = sf.beam = add(g, new THREE.Mesh(new THREE.ConeGeometry(1.1, 2.6, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x22e0ff, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })), 0, 2.1, 0, false); void beam;
    const holo = new THREE.Group(); holo.position.y = 2.6; holo.scale.setScalar(0.55); g.add(holo); sf.holo = holo;
    holo.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 1), new THREE.MeshBasicMaterial({ color: 0x66f0ff, wireframe: true, transparent: true, opacity: 0.8, toneMapped: false })));
    holo.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial({ color: 0xff3ca8, wireframe: true, toneMapped: false })));
    sf.rings = [1.35, 1.6].map((r, i) => { const t = new THREE.Mesh(new THREE.TorusGeometry(r, 0.025, 6, 48), new THREE.MeshBasicMaterial({ color: i ? 0xff3ca8 : 0x22e0ff, toneMapped: false })); t.rotation.x = 1.2 + i * 0.5; holo.add(t); return t; });
    sf.stage = new THREE.Group(); sf.stage.visible = false; g.add(sf.stage); cyl(sf.stage, 2.6, 2.75, 0.36, 40, dark, 0, 0.65, 0); { const t = add(sf.stage, new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.06, 6, 60), neonMat(0xff3ca8, 1.6)), 0, 0.82, 0, false); t.rotation.x = Math.PI / 2; } // the hologram makes room for a dance floor (Day Zero)
    const hl = new THREE.PointLight(0x22e0ff, 6, 14, 1.5); hl.position.set(0, 3, 0); g.add(hl); glow(g, 0x22e0ff, 5, 0, 2.6, 0, 0.3).scale.set(5, 5, 1);
    // pods where the houses were, towers behind them, a far skyline
    for (let i = 0; i < 11; i++) { const a = (62 + i * 23.6) * Math.PI / 180; if (i === 5) continue; pod(g, a, 16.2 + rr(i + 3) * 2.2, 4.4 + rr(i) * 2, 4.2 + rr(i + 7) * 1.6, 3.4 + Math.floor(rr(i + 11) * 3) * 0.9, i + 1); }
    for (let i = 0; i < 12; i++) {
      const a = (48 + i * 24) * Math.PI / 180 + 0.2, r = 27 + rr(i + 31) * 6, w = 5 + rr(i + 40) * 2.5, h = 10 + rr(i + 51) * 18, t = new THREE.Group();
      t.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); t.rotation.y = Math.atan2(-t.position.x, -t.position.z); g.add(t);
      const tx = texWindows(i + 1); tx.repeat.set(Math.max(1, Math.round(w / 3)), Math.max(1, Math.round(h / 8)));
      const wm = new THREE.MeshStandardMaterial({ color: 0x2a3142, map: tx, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0.9, roughness: 0.6, metalness: 0.2 }); wm.userData.k = 0.9; sf.neon.push(wm);
      add(t, new THREE.Mesh(new THREE.BoxGeometry(w, h, w), wm), 0, h / 2, 0);
      box(t, w + 0.3, 0.4, w + 0.3, neonMat(NEON[i % 5], 1.2), 0, h + 0.2, 0, false);
      for (const s of [-1, 1]) box(t, 0.18, h, 0.18, neonMat(NEON[(i + 2) % 5], 1.1), s * (w / 2 + 0.02), h / 2, w / 2 + 0.02, false);
      if (i % 3 === 0) { const sm = add(t, new THREE.Mesh(new THREE.PlaneGeometry(w * 0.8, w * 0.28), signMat(['NEXUS', 'ORBITAL', 'SYNTH', 'VOID'][i % 4], NEON[i % 5], 256, 88, 44)), 0, Math.min(h - 1.5, 8), w / 2 + 0.05, false); void sm; }
    }
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + 0.1, r = 46 + rr(i + 5) * 14, w = 5 + rr(i + 8) * 5, h = 16 + rr(i + 12) * 34, tx = texWindows(i + 40); tx.repeat.set(Math.max(1, Math.round(w / 3)), Math.max(1, Math.round(h / 8)));
      const wm = new THREE.MeshStandardMaterial({ color: 0x1c2231, map: tx, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0.8, roughness: 0.7 }); wm.userData.k = 0.8; sf.neon.push(wm);
      add(g, new THREE.Mesh(new THREE.BoxGeometry(w, h, w), wm), Math.sin(a) * r, h / 2, Math.cos(a) * r, false);
    }
    // the hub at the back, where the town hall was: mast, dome and the big sign
    const hub = new THREE.Group(); hub.position.set(0, 0, -18.5); g.add(hub);
    box(hub, 12, 3.2, 6, metal, 0, 1.6, 0); box(hub, 12.4, 0.35, 6.4, dark, 0, 3.35, 0); box(hub, 12.1, 0.12, 6.1, neonMat(0x22e0ff, 1.2), 0, 0.5, 0, false);
    add(hub, new THREE.Mesh(new THREE.SphereGeometry(3, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x66e8ff, transparent: true, opacity: 0.35, roughness: 0.1, metalness: 0.2 })), -3.2, 3.5, 0.4, false);
    cyl(hub, 0.22, 0.4, 16, 8, dark, 3.4, 11, 0); for (const y of [5, 8.5, 12, 15]) { const rg = add(hub, new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.07, 6, 20), neonMat(y % 2 ? 0xff3ca8 : 0x22e0ff, 1.4)), 3.4, y, 0, false); rg.rotation.x = Math.PI / 2; }
    box(hub, 0.4, 0.4, 0.4, sf.alarm, 3.4, 19.2, 0, false);
    add(hub, new THREE.Mesh(new THREE.PlaneGeometry(8, 1.6), signMat('AI MAFIA', 0x8cff5a, 512, 100, 66, 1.3)), 0, 2.2, 3.08, false);
    // hover lamps (neon light on the deck), cargo, kiosk, benches, glow-plants
    const lamps = [52, 96, 150, 210, 264, 308];
    lamps.forEach((deg, i) => {
      const a = deg * Math.PI / 180, r = i === 0 || i === 5 ? 11.4 : 9.9, x = Math.sin(a) * r, z = Math.cos(a) * r, c = i % 2 ? 0xff3ca8 : 0x22e0ff;
      cyl(g, 0.06, 0.1, 3.4, 8, dark, x, 1.7, z); cyl(g, 0.2, 0.26, 0.3, 8, dark, x, 0.15, z);
      const lr = add(g, new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.06, 6, 20), neonMat(c, 1.5)), x, 3.5, z, false); lr.rotation.x = Math.PI / 2; cyl(g, 0.26, 0.26, 0.05, 16, neonMat(c, 1.8), x, 3.5, z, false);
      const L = new THREE.PointLight(c, 6, 15, 1.6); L.position.set(x, 3.3, z); g.add(L); sf.lights.push({ light: L, day: 6, night: 36 });
      glow(g, c, 2.6, x, 3.5, z, 0.42).scale.set(2.6, 2.6, 1);
      const pool = add(g, new THREE.Mesh(new THREE.CircleGeometry(2.6, 24), new THREE.MeshBasicMaterial({ map: sf.gtex, color: c, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending })), x, 0.06, z, false); pool.rotation.x = -Math.PI / 2; // light on the wet-looking deck
    });
    // string lights from lamp to lamp
    { const m4 = new THREE.Matrix4(), at = i => { const a = lamps[i] * Math.PI / 180, r = i === 0 || i === 5 ? 11.4 : 9.9; return [Math.sin(a) * r, Math.cos(a) * r]; }, pts = [], wire = [];
      for (let i = 0; i < 5; i++) { const [x0, z0] = at(i), [x1, z1] = at(i + 1), n = 15; let lx, ly, lz; for (let k = 0; k <= n; k++) { const u = k / n, out = 1 + Math.sin(u * Math.PI) * 0.16, x = lerp(x0, x1, u) * out, z = lerp(z0, z1, u) * out, y = 3.62 - Math.sin(u * Math.PI) * 0.75; if (k) wire.push(lx, ly, lz, x, y, z); if (k && k < n) pts.push([x, y - 0.09, z]); lx = x; ly = y; lz = z; } }
      const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(wire), 3)); g.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x0a0d14 })));
      const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), pts.length), c = new THREE.Color(); pts.forEach((q, i) => { bulbs.setMatrixAt(i, m4.makeTranslation(q[0], q[1], q[2])); bulbs.setColorAt(i, c.setHex([0xffd9a0, 0xffd9a0, 0xff9ccf, 0xffd9a0, 0x9fefff][i % 5])); }); g.add(bulbs); sf.bulbs = bulbs;
      const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts.flat()), 3)); g.add(new THREE.Points(hg, sf.bulbGlow = new THREE.PointsMaterial({ map: sf.gtex, color: 0xffc98a, size: 0.75, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }))); }
    // neon blossom trees between the shops, and their petals in the air
    { const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color(), L = [], bark = std(0x2a2030, { roughness: 0.8 }), spotsAt = [];
      [73.8, 121, 144.6, 215.4, 239, 286.2].forEach((deg, i) => {
        const a = deg * Math.PI / 180, r = 13.6 + rr(i + 61) * 0.7, x = Math.sin(a) * r, z = Math.cos(a) * r, h = 1.75 + rr(i + 71) * 0.4, t = new THREE.Group(); t.position.set(x, 0, z); t.rotation.y = i * 1.3; g.add(t); spotsAt.push([x, h, z]);
        cyl(t, 0.75, 0.85, 0.35, 10, metal, 0, 0.17, 0); const rg = add(t, new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.04, 6, 24), neonMat(0xff3ca8, 1.3)), 0, 0.36, 0, false); rg.rotation.x = Math.PI / 2;
        const tr = cyl(t, 0.09, 0.18, h, 6, bark, 0.05, h / 2, 0); tr.rotation.z = -0.06; for (const [ry, rz, l] of [[0.4, 0.8, 0.95], [2.5, 0.9, 0.9], [4.4, 0.7, 0.95]]) { const b = new THREE.Group(); b.position.y = h * 0.72; b.rotation.y = ry; t.add(b); const k = cyl(b, 0.04, 0.08, l, 5, bark, Math.sin(rz) * l / 2, Math.cos(rz) * l / 2, 0); k.rotation.z = -rz; }
        for (let k = 0; k < 26; k++) { const b = rr(i * 31 + k) * 6.283, u = rr(i * 17 + k * 3), R = Math.sqrt(u) * 1.25; L.push([x + Math.sin(b) * R, h + 0.35 + (1 - u) * 0.85 * rr(i + k * 5) + rr(k + i * 9) * 0.35, z + Math.cos(b) * R, 0.22 + rr(i * 5 + k) * 0.22, k]); }
        glow(g, 0xff6fc0, 4.6, x, h + 0.7, z, 0.2).scale.set(4.6, 3.4, 1);
      });
      const leaves = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xff4fae, emissiveIntensity: 0.32, roughness: 0.9, flatShading: true }), L.length);
      L.forEach((o, i) => { q.setFromEuler(e.set(o[4], o[4] * 2.1, 0)); leaves.setMatrixAt(i, m4.compose(v.set(o[0], o[1], o[2]), q, sc.set(o[3], o[3] * 0.72, o[3]))); leaves.setColorAt(i, c.setHex([0xff9fd2, 0xffb9e0, 0xf77fc0, 0xffd3ec][o[4] % 4])); }); leaves.castShadow = true; g.add(leaves);
      const n = 150, pp = new Float32Array(n * 3), sd = sf.petalSeed = []; for (let i = 0; i < n; i++) { const o = spotsAt[i % spotsAt.length], a = rr(i + 401) * 6.283, d = rr(i + 501) * 3.4; sd.push([o[0] + Math.sin(a) * d, o[2] + Math.cos(a) * d, 0.35 + rr(i + 601) * 0.35, rr(i + 701) * 4]); }
      const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); sf.petals = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xffa8d8, size: 0.13, transparent: true, opacity: 0.9, depthWrite: false })); sf.petals.frustumCulled = false; g.add(sf.petals); }

    for (const [x, z] of [[-12, 8], [12, 8], [0, -12]]) { const L = new THREE.PointLight(0xff2a2a, 0, 22, 1.6); L.position.set(x, 4.5, z); g.add(L); sf.red.push(L); }
    const kiosk = new THREE.Group(); kiosk.position.set(-8.2, 0, -3.6); kiosk.rotation.y = 1.1; g.add(kiosk);
    box(kiosk, 2.6, 1.0, 1.3, metal, 0, 0.5, 0); box(kiosk, 2.8, 0.1, 1.5, neonMat(0x22e0ff, 1.3), 0, 1.05, 0, false);
    const aw = box(kiosk, 3, 0.1, 2.1, neonMat(0xff3ca8, 1.1), 0, 2.45, 0.1); aw.rotation.x = 0.22;
    for (const [x, z] of [[-1.3, -0.65], [1.3, -0.65], [-1.3, 0.65], [1.3, 0.65]]) box(kiosk, 0.1, 2.3, 0.1, dark, x, 1.15, z);
    add(kiosk, new THREE.Mesh(new THREE.PlaneGeometry(2, 0.7), signMat('NOODLES', 0xffc233, 256, 90, 44)), 0, 1.75, 0.72, false);
    for (let i = 0; i < 4; i++) cyl(kiosk, 0.17, 0.12, 0.14, 12, std([0xe2572b, 0xf0b429, 0x8cff5a, 0xff3ca8][i]), -0.9 + i * 0.6, 1.17, 0.1);
    for (const a of [128, 232, 285, 75]) { const b = new THREE.Group(), ar = a * Math.PI / 180; b.position.set(Math.sin(ar) * 10, 0, Math.cos(ar) * 10); b.rotation.y = Math.atan2(-b.position.x, -b.position.z); g.add(b); box(b, 1.9, 0.12, 0.55, metal, 0, 0.5, 0); box(b, 1.9, 0.5, 0.09, metal, 0, 0.9, -0.25); box(b, 1.7, 0.05, 0.4, neonMat(0x22e0ff, 1.2), 0, 0.2, 0, false); for (const x of [-0.8, 0.8]) box(b, 0.1, 0.5, 0.5, dark, x, 0.25, 0); }
    for (let i = 1; i < 6; i++) { const a = (i * 60) * Math.PI / 180, x = Math.sin(a) * 10.2, z = Math.cos(a) * 10.2; box(g, 1.3, 0.45, 0.7, metal, x, 0.23, z).rotation.y = a; for (let k = 0; k < 5; k++) ball(g, 0.15, neonMat(k % 2 ? 0x8cff5a : NEON[(i + k) % 5], 1.5), x + (rr(i * 9 + k) - 0.5) * 1, 0.55 + rr(i + k) * 0.25, z + (rr(i * 5 + k) - 0.5) * 0.4, false); }
    const hazard = std(0xffffff, { map: texStripes('#f2c200', '#1a1a1a'), roughness: 0.7, metalness: 0.2 });
    for (const [x, z] of [[8.3, -5.4], [8.9, -4.7], [-6.9, -7.2]]) { box(g, 0.9, 0.9, 0.9, hazard, x, 0.45, z); box(g, 0.95, 0.08, 0.95, dark, x, 0.92, z); }
    // the glass dome: ribs and a faint pane, with the planet beyond
    const R = 70, ribM = std(0x1a2030, { roughness: 0.4, metalness: 0.5 });
    for (let i = 0; i < 10; i++) { const m = add(g, new THREE.Mesh(new THREE.TorusGeometry(R, 0.4, 6, 64, Math.PI), ribM), 0, 0, 0, false); m.rotation.y = i * Math.PI / 10; }
    for (const e of [14, 32, 52]) { const er = e * Math.PI / 180, m = add(g, new THREE.Mesh(new THREE.TorusGeometry(R * Math.cos(er), 0.3, 6, 64), ribM), 0, R * Math.sin(er), 0, false); m.rotation.x = Math.PI / 2; }
    const base = add(g, new THREE.Mesh(new THREE.TorusGeometry(R, 1.2, 6, 64), dark), 0, 0.3, 0, false); base.rotation.x = Math.PI / 2;
    const bs = add(g, new THREE.Mesh(new THREE.TorusGeometry(R - 1, 0.12, 6, 64), neonMat(0x22e0ff, 1.2)), 0, 0.6, 0, false); bs.rotation.x = Math.PI / 2;
    add(g, new THREE.Mesh(new THREE.SphereGeometry(R, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x6fe8ff, transparent: true, opacity: 0.035, side: THREE.BackSide, depthWrite: false, fog: false })), 0, 0, 0, false);
    const planet = add(g, new THREE.Mesh(new THREE.SphereGeometry(30, 32, 20), new THREE.MeshBasicMaterial({ map: texPlanet(), fog: false, toneMapped: false })), -105, 70, -170, false);
    const pr = add(g, new THREE.Mesh(new THREE.RingGeometry(40, 58, 64), new THREE.MeshBasicMaterial({ color: 0xd9b6ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, fog: false, depthWrite: false })), -105, 70, -170, false); pr.rotation.x = 1.25; pr.rotation.y = 0.3; void planet;
    // small versions of the five night buildings, standing around the ring (each in its room's colour)
    const mini = (deg, r, col, body, kind) => {
      const m = new THREE.Group(), a = deg * Math.PI / 180; m.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); m.rotation.y = a + Math.PI; g.add(m);
      const nm = c => new THREE.MeshBasicMaterial({ color: c }), bm = std(body, { roughness: 0.45, metalness: 0.5 });
      if (kind === 'mafia') { box(m, 3.4, 1.4, 2.6, bm, 0, 0.7, 0); box(m, 1.2, 1.0, 0.12, dark, 0, 0.5, 1.33); box(m, 1.0, 0.04, 0.05, nm(col), 0, 1.0, 1.4, false); box(m, 3.5, 0.08, 2.7, nm(col), 0, 1.42, 0, false); box(m, 3.3, 0.12, 2.5, bm, 0, 1.5, 0); }
      if (kind === 'doctor') { box(m, 3.2, 2.0, 2.6, std(0xdfe8ec, { roughness: 0.4, metalness: 0.2 }), 0, 1.0, 0); box(m, 3.3, 0.1, 2.7, nm(col), 0, 2.05, 0, false); box(m, 0.18, 0.7, 0.05, nm(0x3cff9a), 0, 1.3, 1.31, false); box(m, 0.7, 0.18, 0.05, nm(0x3cff9a), 0, 1.3, 1.31, false); box(m, 0.9, 1.0, 0.1, dark, 0, 0.5, 1.31); }
      if (kind === 'sheriff') { box(m, 3.2, 2.2, 2.6, bm, 0, 1.1, 0); box(m, 3.3, 0.12, 2.7, nm(col), 0, 2.25, 0, false); const st = add(m, new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 5), nm(col)), 0, 1.5, 1.31, false); st.rotation.x = Math.PI / 2; box(m, 1.0, 1.0, 0.1, dark, 0, 0.5, 1.31); }
      if (kind === 'vigilante') { box(m, 3.0, 2.8, 2.4, bm, 0, 1.4, 0); box(m, 3.1, 0.1, 2.5, nm(col), 0, 2.85, 0, false); box(m, 0.9, 0.5, 0.9, std(0x2c2f48), 0.8, 3.1, 0); cyl(m, 0.03, 0.03, 1.4, 5, bm, -1.0, 3.5, 0); ball(m, 0.07, nm(0xff3b30), -1.0, 4.2, 0, false); box(m, 2.4, 0.06, 0.05, nm(col), 0, 1.6, 1.21, false); }
      if (kind === 'jack') { box(m, 3.2, 1.6, 2.6, bm, 0, 0.8, 0); box(m, 3.3, 0.1, 2.7, nm(col), 0, 1.65, 0, false); cyl(m, 0.12, 0.2, 1.2, 8, bm, 0.9, 2.2, 0); ball(m, 0.28, new THREE.MeshBasicMaterial({ color: 0xfff3a0 }), 0.9, 2.95, 0, false); box(m, 0.9, 1.0, 0.1, dark, -0.5, 0.5, 1.31); }
      if (kind === 'serial') { box(m, 3.2, 1.2, 2.8, std(0x1c2a20, { roughness: 0.6, metalness: 0.4 }), 0, 0.6, 0); box(m, 1.0, 1.0, 0.1, dark, 0, 0.5, 1.41); box(m, 0.8, 0.04, 0.05, nm(col), 0, 1.05, 1.46, false); cyl(m, 0.3, 0.3, 1.0, 10, new THREE.MeshStandardMaterial({ color: 0x4dff6a, emissive: 0x2aff4a, emissiveIntensity: 0.6, transparent: true, opacity: 0.6 }), 1.0, 1.7, 0, false); box(m, 3.3, 0.08, 2.9, nm(col), 0, 1.22, 0, false); }
    };
    mini(45, 19, 0xff2f45, 0x2a2026, 'mafia'); mini(140, 19, 0x38e8ff, 0xdfe8ec, 'doctor'); mini(220, 19, 0xffb23c, 0x1d2640, 'sheriff'); mini(300, 19, 0xff3fd0, 0x26243c, 'vigilante'); mini(335, 19, 0x6dff4a, 0x1c2a20, 'serial'); mini(75, 19, 0xffd84a, 0x211c30, 'jack');
    glue(g, [holo, sf.stage, sf.beam]);
    return g;
  }
  // The town is hundreds of little boxes that never move. Drawing them one by one is slow, so everything that shares a kind of material is glued into one big mesh (same look, far fewer draw calls).
  function glue(g, skip) {
    g.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), m4 = new THREE.Matrix4(), packs = {}, col = new THREE.Color();
    const walk = o => { if (skip.includes(o)) return; o.children.forEach(walk); const m = o.material; if (!o.isMesh || o.isInstancedMesh || Array.isArray(m) || m.transparent || m.side !== THREE.FrontSide || !o.geometry.attributes.normal) return;
      const plain = m.isMeshStandardMaterial && !m.map && !m.emissiveMap && !m.vertexColors, neon = plain && m !== sf.alarm && sf.neon.includes(m), grey = plain && !neon && m !== sf.alarm && m.emissive.getHex() === 0;
      const key = [neon ? 'neon' : grey ? 'std' : m.uuid, neon || grey ? [m.roughness, m.metalness, m.flatShading, neon ? m.color.getHex() : ''].join() : '', o.castShadow, o.receiveShadow].join('|'); (packs[key] = packs[key] || { neon, grey, list: [] }).list.push(o); };
    walk(g);
    for (const k in packs) {
      const { neon, grey, list } = packs[k]; if (list.length < 2) continue; let nv = 0, ni = 0; for (const o of list) { const a = o.geometry; nv += a.attributes.position.count; ni += a.index ? a.index.count : a.attributes.position.count; }
      const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), C = neon || grey ? new Float32Array(nv * 3) : null, I = new Uint32Array(ni); let v = 0, q = 0;
      for (const o of list) {
        const geo = o.geometry.clone().applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld)), n = geo.attributes.position.count, ix = geo.index; P.set(geo.attributes.position.array, v * 3); N.set(geo.attributes.normal.array, v * 3); if (geo.attributes.uv) U.set(geo.attributes.uv.array, v * 2);
        if (C) { neon ? col.copy(o.material.emissive).multiplyScalar(o.material.userData.k) : col.copy(o.material.color); for (let i = 0; i < n; i++) { C[(v + i) * 3] = col.r; C[(v + i) * 3 + 1] = col.g; C[(v + i) * 3 + 2] = col.b; } }
        if (ix) for (let i = 0; i < ix.count; i++) I[q++] = ix.getX(i) + v; else for (let i = 0; i < n; i++) I[q++] = v + i; v += n; geo.dispose();
      }
      const geo = new THREE.BufferGeometry(), first = list[0]; geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(U, 2)); geo.setIndex(new THREE.BufferAttribute(I, 1));
      let mat = first.material;
      if (grey) { geo.setAttribute('color', new THREE.BufferAttribute(C, 3)); mat = mat.clone(); mat.color.setHex(0xffffff); mat.vertexColors = true; }
      if (neon) { // every lamp keeps its own light colour and strength, stored per corner
        geo.setAttribute('lamp', new THREE.BufferAttribute(C, 3)); mat = mat.clone(); mat.emissive.setHex(0xffffff); mat.userData = { k: 1 }; sf.neon = sf.neon.filter(x => !list.some(o => o.material === x)); sf.neon.push(mat);
        mat.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 lamp; varying vec3 vLamp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLamp = lamp;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLamp;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vLamp;'); }; mat.customProgramCacheKey = () => 'lamp';
      }
      const big = new THREE.Mesh(geo, mat); big.castShadow = first.castShadow; big.receiveShadow = first.receiveShadow; g.add(big); for (const o of list) o.parent.remove(o);
    }
    const still = o => { if (skip.includes(o)) return; o.matrixAutoUpdate = false; o.children.forEach(still); }; still(g); // nothing left in here moves
  }
  function sciFiLight(n, now) {
    scene.fog.color.copy(SKY_SF.dayBot).lerp(SKY_SF.nightBot, n); scene.fog.near = 60; scene.fog.far = 230;
    hemi.color.setHex(0xbfd6ff).lerp(cA.setHex(0x4a3a88), n); hemi.groundColor.setHex(0x3a3560).lerp(cB.setHex(0x120a20), n); hemi.intensity = lerp(1.9, 0.4, n);
    sun.color.setHex(0xdfeaff).lerp(cA.setHex(0x7a7cff), n); sun.intensity = lerp(3.2, 0.45, n); sun.position.set(lerp(14, -9, n), lerp(22, 20, n), lerp(10, -8, n));
    const pulse = 0.55 + 0.45 * Math.sin(now * 3);
    for (const m of sf.neon) m.emissiveIntensity = m.userData.k * (1 + 0.5 * n);
    for (const L of sf.lights) L.light.intensity = lerp(L.day, L.night, n);
    for (const L of sf.red) L.intensity = n * pulse * 26;
    sf.alarm.emissiveIntensity = n * (0.3 + pulse * 1.5);
    sf.stage.visible = !!stageOn; sf.hs = lerp(sf.hs ?? 1, followOn || stageOn ? 0 : 1, 0.12); sf.holo.visible = sf.beam.visible = sf.hs > 0.03; sf.holo.scale.setScalar(0.55 * sf.hs); sf.beam.material.opacity = 0.08 * sf.hs; /* it folds away while somebody talks: it stood right in front of them */ sf.holo.rotation.y = now * 0.5; sf.holo.position.y = 2.6 + Math.sin(now * 1.2) * 0.08; sf.rings[0].rotation.z = now * 0.8; sf.rings[1].rotation.z = -now * 0.6;
    for (const k in sf.glow) sf.glow[k].opacity = sf.glow[k].userData.k * (0.45 + 0.55 * n);
    sf.bulbGlow.opacity = 0.25 + 0.35 * n;
    { const a = sf.petals.geometry.attributes.position, sd = sf.petalSeed; for (let i = 0; i < sd.length; i++) { const o = sd[i], y = 2.9 - ((now * o[2] + o[3] * 3) % 2.9); a.setXYZ(i, o[0] + Math.sin(now * 0.9 + i) * 0.5, y + 0.05, o[1] + Math.cos(now * 0.7 + i * 2) * 0.5); } a.needsUpdate = true; }
  }

  // ---------- night rooms ----------
  function room(w, d, h, floorM, wallM, ceilM) {
    const g = new THREE.Group(); g.visible = false; scene.add(g);
    const fl = add(g, new THREE.Mesh(new THREE.PlaneGeometry(w, d + 6), floorM), 0, 0, 3); fl.rotation.x = -Math.PI / 2; fl.castShadow = false;
    box(g, w, h, 0.3, wallM, 0, h / 2, -d / 2 - 0.15); box(g, 0.3, h, d + 6, wallM, -w / 2 - 0.15, h / 2, 3); box(g, 0.3, h, d + 6, wallM, w / 2 + 0.15, h / 2, 3);
    if (ceilM) box(g, w, 0.3, d + 6, ceilM, 0, h + 0.15, 3, false);
    return g;
  }
  function photo(p, size) { // a pinned photo: white card + face
    const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: 0xffffff });
    add(g, new THREE.Mesh(new THREE.PlaneGeometry(size * 1.16, size * 1.22), new THREE.MeshBasicMaterial({ color: 0xf4efe4 })), 0, -size * 0.03, 0, false);
    add(g, new THREE.Mesh(new THREE.PlaneGeometry(size, size), m), 0, 0, 0.005, false);
    p.add(g); g.userData.m = m; return g;
  }
  // ---------- night rooms, sci-fi style (same neon space-station look as the day town; each room has its own colour) ----------
  const neonM = c => new THREE.MeshBasicMaterial({ color: c });
  const neon = (p, w, h, d, c, x, y, z) => box(p, w, h, d, neonM(c), x, y, z, false);
  const texGridF = (base, line, n) => canvasTex(256, (g, s) => { g.fillStyle = base; g.fillRect(0, 0, s, s); g.strokeStyle = line; g.lineWidth = 3; g.strokeRect(2, 2, s - 4, s - 4); g.globalAlpha = 0.25; g.beginPath(); g.moveTo(s / 2, 0); g.lineTo(s / 2, s); g.moveTo(0, s / 2); g.lineTo(s, s / 2); g.stroke(); g.globalAlpha = 1; speckle(g, s, 500, 0, 255, 0.05); }, n || 8, n || 8);
  const texPanelW = (base, seam, glow) => canvasTex(256, (g, s) => { g.fillStyle = base; g.fillRect(0, 0, s, s); g.strokeStyle = seam; g.lineWidth = 3; g.strokeRect(3, 3, s - 6, s - 6); g.beginPath(); g.moveTo(s / 2, 3); g.lineTo(s / 2, s - 3); g.stroke(); g.fillStyle = glow; for (let i = 0; i < 3; i++) g.fillRect(14, 20 + i * 12, 10, 5); speckle(g, s, 400, 0, 255, 0.05); }, 5, 2);
  const texHolo = (col, rows) => canvasTex(128, (g, s) => { g.clearRect(0, 0, s, s); g.fillStyle = col; g.globalAlpha = 0.18; g.fillRect(0, 0, s, s); g.globalAlpha = 0.5; for (let y = 0; y < s; y += 4) g.fillRect(0, y, s, 1); g.globalAlpha = 1; g.strokeStyle = col; g.lineWidth = 3; g.strokeRect(2, 2, s - 4, s - 4); g.globalAlpha = 0.7; for (let i = 0; i < (rows || 5); i++) { g.fillRect(12, 14 + i * 20, 30 + rr(i * 3.3) * 70, 6); } });
  function holo(p, w, h, col, x, y, z, ry, rows) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texHolo(col, rows), transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })); m.position.set(x, y, z); m.rotation.y = ry || 0; p.add(m); return m; }
  function sfRoom(w, d, h, floorBase, floorLine, wallBase, wallSeam, glow, trim) { // metal room: grid floor, panelled walls, a glowing skirting line, ceiling
    const g = room(w, d, h, std(0xffffff, { map: texGridF(floorBase, floorLine, 9), flatShading: false, roughness: 0.4, metalness: 0.4 }), std(0xffffff, { map: texPanelW(wallBase, wallSeam, glow), flatShading: false, roughness: 0.6, metalness: 0.3 }), std(0x0b0d12, { roughness: 0.6, metalness: 0.4 }));
    neon(g, w, 0.07, 0.05, trim, 0, 0.35, -d / 2 + 0.01); neon(g, 0.05, 0.07, d + 5.5, trim, -w / 2 + 0.01, 0.35, 3.2); neon(g, 0.05, 0.07, d + 5.5, trim, w / 2 - 0.01, 0.35, 3.2);
    neon(g, w, 0.06, 0.05, trim, 0, h - 0.3, -d / 2 + 0.01); neon(g, 0.05, 0.06, d + 5.5, trim, -w / 2 + 0.01, h - 0.3, 3.2); neon(g, 0.05, 0.06, d + 5.5, trim, w / 2 - 0.01, h - 0.3, 3.2);
    return g;
  }
  function crate(g, x, z, s, c, tint) { const b = box(g, s, s, s, std(c, { roughness: 0.5, metalness: 0.5 }), x, s / 2, z); neon(g, s * 1.02, 0.04, 0.04, tint, x, s * 0.88, z + s / 2 + 0.005); neon(g, 0.04, s * 0.5, 0.04, tint, x - s * 0.3, s * 0.5, z + s / 2 + 0.005); b.rotation.y = 0; return b; }
  function pointL(g, c, i, x, y, z, shadow) { const L = new THREE.PointLight(c, i, 24, 1.6); L.position.set(x, y, z); if (shadow) { L.castShadow = true; L.shadow.mapSize.set(512, 512); L.shadow.bias = -0.004; } g.add(L); return L; }

  function buildBunker(kind) { // the Mafia's night room: a red-lit blast-door bunker around a holographic city table. kind 'fire' = the same bunker burning, 'ice' = frozen over (Fire and Ice mode)
    const K = { fire: { R: 0xff7a1f, room: ['#1c130c', '#5a2a0a', '#261a12', '#4a2a14', '#ff7a1f'], holo: '#ff9a3d', l1: 0xff6a18, l2: 0xffd0a0, bg: 0x0f0804, fog: 0x1c0d04, hemi: [0xa8683a, 0x1c0d06, 0.45] }, ice: { R: 0x6fd6ff, room: ['#dbeaf2', '#8fc4dc', '#2a4252', '#4a7a94', '#8fe3ff'], holo: '#8fe3ff', l1: 0x7fd4ff, l2: 0xe6f7ff, bg: 0x08131a, fog: 0x10242f, hemi: [0x9fd0ea, 0x16303e, 0.6] } }[kind] || { R: 0xff2f45, room: ['#1a1418', '#4a1018', '#221a20', '#3a1a24', '#ff2f45'], holo: '#ff4a5c', l1: 0xff3048, l2: 0xffb8c0, bg: 0x0d0607, fog: 0x1a0809, hemi: [0x9a4a58, 0x1a0a0e, 0.45] };
    const R = K.R, g = sfRoom(15, 8, 4.2, ...K.room, R);
    const metal = std(0x30343c, { roughness: 0.4, metalness: 0.7 }), dark = std(0x120d10, { roughness: 0.5, metalness: 0.5 });
    // holo table in the middle: a dark plinth, a glowing rim and a turning red city
    cyl(g, 1.5, 1.6, 0.9, 24, metal, 0, 0.45, -0.4); const rim = cyl(g, 1.55, 1.55, 0.06, 36, neonM(R), 0, 0.93, -0.4, false); void rim; cyl(g, 1.4, 1.4, 0.05, 28, dark, 0, 0.96, -0.4, false);
    const city = new THREE.Group(); city.position.set(0, 1.0, -0.4); g.add(city); for (let i = 0; i < 26; i++) { const a = rr(i) * 6.28, r = 0.2 + rr(i + 9) * 1.0, hh = 0.1 + rr(i + 4) * 0.55; box(city, 0.14 + rr(i + 2) * 0.1, hh, 0.14 + rr(i + 6) * 0.1, new THREE.MeshBasicMaterial({ color: R, transparent: true, opacity: 0.55 }), Math.cos(a) * r, hh / 2, Math.sin(a) * r, false); }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.012, 6, 48), neonM(R)); ring.rotation.x = Math.PI / 2; ring.position.set(0, 1.0, -0.4); g.add(ring);
    // blast door on the back wall, wall of red monitors, pipes overhead
    box(g, 2.2, 3.0, 0.2, metal, 4.2, 1.5, -3.9); neon(g, 1.5, 0.08, 0.05, R, 4.2, 1.55, -3.78); cyl(g, 0.5, 0.5, 0.08, 24, dark, 4.2, 1.5, -3.8).rotation.x = Math.PI / 2; add(g, new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.04, 8, 32), neonM(R)), 4.2, 1.5, -3.76, false);
    for (let i = 0; i < 6; i++) { box(g, 1.0, 0.7, 0.08, dark, -5.2 + (i % 3) * 1.15, 1.8 + Math.floor(i / 3) * 0.85, -3.92); holo(g, 0.88, 0.58, K.holo, -5.2 + (i % 3) * 1.15, 1.8 + Math.floor(i / 3) * 0.85, -3.86, 0, 3 + i % 3); }
    for (const z of [-3, 1.6]) { const pipe = cyl(g, 0.1, 0.1, 15, 8, metal, 0, 3.8, z); pipe.rotation.z = Math.PI / 2; neon(g, 15, 0.03, 0.03, R, 0, 3.7, z + 0.1); }
    for (const x of [-6.6, 6.3]) cyl(g, 0.1, 0.1, 4.2, 8, metal, x, 2.1, -3.6);
    crate(g, -5.8, -2.6, 0.9, 0x3a3f48, R); crate(g, -4.7, -2.9, 0.9, 0x3a3f48, R); crate(g, 5.9, -1.4, 0.8, 0x3a3f48, R); crate(g, -6, 0.8, 0.8, 0x3a3f48, R);
    for (const [x, z] of [[-2.2, 1.2], [2.3, 1], [0, 1.9]]) { cyl(g, 0.3, 0.3, 0.1, 14, metal, x, 0.55, z); cyl(g, 0.05, 0.05, 0.55, 6, dark, x, 0.27, z); add(g, new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.015, 6, 20), neonM(R)), x, 0.51, z, false).rotation.x = Math.PI / 2; }
    pointL(g, K.l1, 55, 0, 3.0, -0.4, true); pointL(g, K.l2, 22, 0, 2.6, 5.5);
    let motes = null;
    if (kind) { // embers rising or snow falling, and flames in braziers or icicles and ice blocks
      const n = 140, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = (rr(i) - 0.5) * 14; a[i * 3 + 1] = rr(i + 200) * 4; a[i * 3 + 2] = -3.8 + rr(i + 400) * 8; }
      const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.BufferAttribute(a, 3)); motes = new THREE.Points(ge, new THREE.PointsMaterial({ color: kind === 'fire' ? 0xffa54a : 0xffffff, size: kind === 'fire' ? 0.05 : 0.06, transparent: true, opacity: 0.9, toneMapped: false })); motes.userData.dir = kind === 'fire' ? 1 : -1; g.add(motes);
      if (kind === 'fire') { for (const [x, z] of [[-3.6, -3.1], [2.3, -3.3], [6.5, 1.6], [-6.6, 2.4]]) { cyl(g, 0.45, 0.28, 0.5, 12, metal, x, 0.75, z); cyl(g, 0.06, 0.06, 0.6, 6, dark, x, 0.3, z); for (let i = 0; i < 6; i++) { const f = add(g, new THREE.Mesh(new THREE.ConeGeometry(0.16 + rr(i + x) * 0.1, 0.6 + rr(i + z) * 0.6, 7), new THREE.MeshBasicMaterial({ color: [0xff5a14, 0xff9a2a, 0xffd25a][i % 3], transparent: true, opacity: 0.8 })), x + (rr(i * 3 + x) - 0.5) * 0.45, 1.25 + rr(i + 7) * 0.2, z + (rr(i * 5 + z) - 0.5) * 0.45, false); (g.userData.flames ||= []).push(f); } } pointL(g, 0xff7a1f, 16, -3.6, 1.8, -2.7); }
      else { const iceM = new THREE.MeshStandardMaterial({ color: 0xc9f0ff, emissive: 0x3fa8d8, emissiveIntensity: 0.25, transparent: true, opacity: 0.75, roughness: 0.08, metalness: 0.1 });
        for (let i = 0; i < 34; i++) { const h = 0.3 + rr(i + 31) * 0.9, c = add(g, new THREE.Mesh(new THREE.ConeGeometry(0.06 + rr(i) * 0.06, h, 6), iceM), -7 + i * 0.43, 4.2 - h / 2, i % 2 ? -3.7 : -3.2 + rr(i + 5) * 2.5, false); c.rotation.x = Math.PI; }
        for (const [x, z, h] of [[-3.5, -3.3, 1.5], [-2.9, -3.5, 0.9], [2.4, -3.4, 1.3], [6.5, 1.4, 1.1], [-6.6, 2.4, 1.4], [5.4, -3.2, 2.1]]) { const c = add(g, new THREE.Mesh(new THREE.ConeGeometry(0.42, h, 5), iceM), x, h / 2, z, false); c.rotation.z = (rr(x + 9) - 0.5) * 0.35; } }
    }
    return { g, motes, bg: K.bg, fog: [K.fog, 10, 34], hemi: K.hemi, sun: 0, cam: [0, 3.3, 8.2, 0, 1.5, -0.7], sky: false, spin: [city, ring] };
  }
  function buildJail() { // the Jailor's night room: one cell, one lamp, and somebody standing in the dark on the other side of the bars
    const S0 = 0x9fc4e8, g = sfRoom(15, 8, 4.2, '#14181d', '#2a3640', '#1a1f26', '#2c3742', '#5a7a96', 0x3a5468);
    const iron = std(0x5a6570, { roughness: 0.35, metalness: 0.8 }), dark = std(0x0c0f13, { roughness: 0.7, metalness: 0.3 }), brick = std(0x2b333c, { roughness: 0.9 });
    // the cell: bars on the left side and part of the front, a heavy door frame, brick back wall
    for (let i = 0; i < 15; i++) cyl(g, 0.045, 0.045, 4.1, 8, iron, -1.0, 2.05, -3.8 + i * 0.36); for (const y of [0.25, 2.1, 4.0]) box(g, 0.1, 0.1, 5.2, iron, -1.0, y, -1.3);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 9; x++) box(g, 0.78, 0.4, 0.08, rr(x * 7 + y * 3) > 0.5 ? brick : std(0x323b46, { roughness: 0.9 }), -0.5 + x * 0.84 + (y % 2) * 0.4, 0.3 + y * 0.46, -3.93, false);
    // bunk, bucket, tally marks scratched into the wall, a tiny window with moonlight
    box(g, 2.6, 0.14, 1.0, iron, 5.4, 0.7, -3.0); box(g, 2.5, 0.16, 0.95, std(0x4a5866, { roughness: 1 }), 5.4, 0.84, -3.0); box(g, 0.6, 0.14, 0.7, std(0xaeb9c4, { roughness: 1 }), 6.3, 0.98, -3.0); for (const x of [4.25, 6.55]) box(g, 0.08, 0.7, 0.9, iron, x, 0.35, -3.0);
    cyl(g, 0.28, 0.22, 0.45, 12, iron, 3.4, 0.23, -3.3);
    for (let i = 0; i < 14; i++) box(g, 0.03, 0.3, 0.02, neonM(0x8fa3b6), 0.1 + (i % 7) * 0.13 + (i % 7 > 4 ? 0.2 : 0), 2.5 - Math.floor(i / 7) * 0.45, -3.87, false).rotation.z = i % 5 === 4 ? 1.1 : (rr(i) - 0.5) * 0.15;
    box(g, 1.3, 0.8, 0.06, neonM(0x9fc9ff), 4.9, 3.1, -3.88, false); for (let i = 0; i < 5; i++) cyl(g, 0.04, 0.04, 0.85, 6, iron, 4.4 + i * 0.25, 3.1, -3.82);
    // the lamp over the prisoner, its cone of light, and the corridor on the left: a stool, a lit exit sign far behind
    cyl(g, 0.02, 0.02, 0.9, 5, dark, 2.0, 3.75, -0.9); add(g, new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.35, 16, 1, true), new THREE.MeshStandardMaterial({ color: 0x3a444e, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.7 })), 2.0, 3.2, -0.9); ball(g, 0.12, neonM(0xfff2cc), 2.0, 3.08, -0.9, false);
    const cone = add(g, new THREE.Mesh(new THREE.ConeGeometry(1.7, 3.1, 28, 1, true), new THREE.MeshBasicMaterial({ color: 0xffeebb, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false })), 2.0, 1.55, -0.9, false); void cone;
    const sp = new THREE.SpotLight(0xffe6b8, 130, 9, 0.62, 0.5, 1.4); sp.position.set(2.0, 3.6, -0.7); sp.target.position.set(2.0, 0, -0.9); sp.castShadow = true; sp.shadow.mapSize.set(512, 512); g.add(sp); g.add(sp.target);
    pointL(g, 0xffe2b0, 14, 3.6, 2.7, 0.2); pointL(g, 0xbcd6f0, 10, 4.9, 2.7, -2.6); pointL(g, S0, 4, -6.4, 2.6, -3.4); // a cold light BEHIND the Jailor: he stays a silhouette
    box(g, 1.2, 2.6, 0.08, neonM(0x24394c), -5.6, 1.35, -3.9, false); neon(g, 1.3, 0.05, 0.05, S0, -5.6, 2.7, -3.86);
    crate(g, -6.6, 0.6, 0.8, 0x2a333c, 0x3a5468);
    return { g, bg: 0x06080a, fog: [0x06080a, 10, 30], hemi: [0x8fa8c0, 0x0a0c10, 0.12], sun: 0, cam: [0.3, 2.5, 7.4, 0.1, 1.65, -1.6], sky: false };
  }
  function buildDen() { // the Blackmailer's night room: a dark surveillance den, a wall of screens and tomorrow's silent player with tape over the mouth
    const P = 0xd93bff, g = sfRoom(15, 8, 4.2, '#141018', '#3a1a48', '#1a1420', '#321c40', '#d93bff', P);
    const metal = std(0x3a3344, { roughness: 0.4, metalness: 0.6 }), dark = std(0x0d0a12, { roughness: 0.5, metalness: 0.4 });
    for (let y = 0; y < 3; y++) for (let x = 0; x < 9; x++) { const px = -6 + x * 1.5; if (Math.abs(px) < 1.7) continue; box(g, 1.32, 0.86, 0.1, dark, px, 1.35 + y * 1.0, -3.92, false); holo(g, 1.18, 0.72, ['#d93bff', '#ff4a8a', '#7a5cff'][(x + y) % 3], px, 1.35 + y * 1.0, -3.85, 0, 3 + (x * y) % 3); }
    box(g, 2.9, 3.0, 0.1, dark, 0, 2.25, -3.93, false); neon(g, 3.0, 0.05, 0.05, P, 0, 3.78, -3.86); neon(g, 3.0, 0.05, 0.05, P, 0, 0.72, -3.86);
    const ph = photo(g, 2.0); ph.position.set(0, 2.3, -3.82); const tape = std(0xb9bcc4, { roughness: 0.6, metalness: 0.2 }); for (const a of [0.12, -0.1]) box(ph, 1.5, 0.3, 0.02, tape, 0, -0.42, 0.03 + (a < 0 ? 0.02 : 0), false).rotation.z = a; // tape over the mouth
    // desk with an old microphone that is crossed out, envelopes, a phone
    const dk = new THREE.Group(); dk.position.set(3.3, 0, 0.1); dk.rotation.y = -0.3; g.add(dk); box(dk, 2.8, 0.12, 1.2, metal, 0, 0.98, 0); box(dk, 0.9, 0.92, 1.1, dark, 0.9, 0.46, 0); box(dk, 0.1, 0.92, 1.1, metal, -1.3, 0.46, 0); neon(dk, 2.8, 0.03, 0.04, P, 0, 0.92, 0.62);
    cyl(dk, 0.16, 0.18, 0.05, 14, dark, -0.7, 1.07, 0); cyl(dk, 0.02, 0.02, 0.5, 6, metal, -0.7, 1.3, 0); ball(dk, 0.14, metal, -0.7, 1.62, 0); add(dk, new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.03, 8, 24), neonM(0xff3048)), -0.7, 1.58, 0.12, false); box(dk, 0.54, 0.05, 0.03, neonM(0xff3048), -0.7, 1.58, 0.13, false).rotation.z = 0.78;
    for (let i = 0; i < 5; i++) box(dk, 0.42, 0.02, 0.28, std(0xe8dfc8), 0.1 + i * 0.16, 1.06 + i * 0.015, 0.1 - i * 0.05, false).rotation.y = (rr(i) - 0.5) * 0.7;
    crate(g, -5.9, 0.4, 0.9, 0x2c2436, P); crate(g, -5.2, 1.5, 0.6, 0x2c2436, P);
    pointL(g, 0xd070ff, 34, 0, 3.3, 0.6, true); pointL(g, 0xff5a9a, 14, 4, 2.4, 1.5); pointL(g, 0xffffff, 6, 0, 2.6, -2.2);
    return { g, bg: 0x09060c, fog: [0x09060c, 12, 36], hemi: [0xc8a0e0, 0x140e1a, 0.4], sun: 0, cam: [0.4, 2.7, 7.4, 0, 1.75, -1.8], sky: false, photo: ph };
  }
  function buildAlley() { // the Snitch's night place: a wet neon alley, one ear against the wall and one lit window above
    const A = 0xffb066, g = new THREE.Group(); g.visible = false; scene.add(g);
    const brickT = canvasTex(256, (c, z) => { c.fillStyle = '#241c1a'; c.fillRect(0, 0, z, z); for (let y = 0; y < 8; y++) for (let x = -1; x < 5; x++) { const k = rr(x * 13 + y * 7); c.fillStyle = `rgb(${70 + k * 30},${46 + k * 18},${38 + k * 12})`; c.fillRect(x * 64 + (y % 2) * 32 + 2, y * 32 + 2, 60, 28); } speckle(c, z, 600, 0, 120, 0.08); }, 4, 2), wall = std(0xffffff, { map: brickT, flatShading: false, roughness: 0.95 }), metal = std(0x3c434c, { roughness: 0.4, metalness: 0.6 }), dark = std(0x101216, { roughness: 0.5, metalness: 0.3 });
    const fl = add(g, new THREE.Mesh(new THREE.PlaneGeometry(16, 14), std(0x23272d, { roughness: 0.25, metalness: 0.5 })), 0, 0, 1); fl.rotation.x = -Math.PI / 2;
    box(g, 9.5, 7, 0.4, wall, -3.2, 3.5, -4.0); box(g, 0.4, 7, 12, wall, 6.4, 3.5, 0); // the wall he listens at, and the house on the other side; between them you see the street
    // the lit window (two shadows are talking behind it) and a door
    box(g, 2.0, 1.5, 0.1, dark, -2.5, 3.0, -3.78, false); box(g, 1.8, 1.3, 0.06, neonM(0xffc777), -2.5, 3.0, -3.73, false); box(g, 0.06, 1.3, 0.05, dark, -2.5, 3.0, -3.68, false); for (const [x, h] of [[-2.95, 0.75], [-2.1, 0.85]]) { box(g, 0.42, h, 0.03, neonM(0x4a2c14), x, 2.35 + h / 2, -3.69, false); ball(g, 0.17, neonM(0x4a2c14), x, 2.4 + h + 0.08, -3.72, false); }
    box(g, 1.2, 2.3, 0.1, metal, -5.6, 1.15, -3.77); neon(g, 1.3, 0.06, 0.05, 0xff3fd0, -5.6, 2.4, -3.72);
    // pipes, dumpster, bin bags, puddle, neon sign, fire-escape
    for (const x of [1.0, 1.25]) cyl(g, 0.07, 0.07, 7, 8, metal, x, 3.5, -3.7); box(g, 2.2, 1.2, 1.1, std(0x2f5a4a, { roughness: 0.6, metalness: 0.4 }), -4.6, 0.65, -1.6).rotation.y = 0.25; box(g, 2.3, 0.1, 1.2, std(0x274a3d), -4.6, 1.3, -1.6).rotation.y = 0.25; for (const [x, z, k] of [[-3.0, -2.7, 0.4], [-2.6, -2.2, 0.32], [4.9, -2.6, 0.42]]) { const q = ball(g, k, dark, x, k * 0.75, z); q.scale.y = 0.85; }
    const pud = add(g, new THREE.Mesh(new THREE.CircleGeometry(1.3, 24), new THREE.MeshStandardMaterial({ color: 0x2a3a55, roughness: 0.03, metalness: 0.9 })), 1.6, 0.012, 1.5, false); pud.rotation.x = -Math.PI / 2; pud.scale.y = 0.6;
    holo(g, 0.9, 2.4, '#ff3fd0', 6.15, 3.6, -1.6, -Math.PI / 2, 7); neon(g, 0.05, 2.6, 0.05, 0x35e6ff, 6.12, 3.6, -0.95); for (let i = 0; i < 6; i++) box(g, 0.9, 0.05, 1.8, metal, 5.7, 5.4, -0.9 + i * 0.01, false);
    const city = texCity(), cols = [0xff3fd0, 0x35e6ff, 0xffb23c, 0x8a6bff]; for (let i = 0; i < 9; i++) { const w = 3 + rr(i) * 3, h = 12 + rr(i + 3) * 16, t = city.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, Math.round(h / 4)); add(g, new THREE.Mesh(new THREE.BoxGeometry(w, h, w), new THREE.MeshBasicMaterial({ map: t, color: cols[i % 4] })), -2 + i * 2.6, h / 2 - 2, -14 - rr(i + 5) * 14, false); }
    pointL(g, A, 30, -2.2, 3.0, -2.4, true); pointL(g, 0xff5ad8, 16, 5.0, 3.6, -1.0); pointL(g, 0x9fc0ff, 12, 0.5, 4.0, 5.0);
    return { g, bg: 0x0b0a16, fog: [0x141226, 16, 60], hemi: [0x8f86c8, 0x17151f, 0.55], sun: 0.4, cam: [1.4, 2.6, 7.2, -0.2, 1.9, -2.2], sky: true, night: 1 };
  }
  // the Mayor's top hat (drops onto his head when he reveals himself)
  function topHat() { const h = new THREE.Group(), blk = std(0x15151c, { roughness: 0.45, metalness: 0.2 }); cyl(h, 0.46, 0.46, 0.04, 26, blk, 0, 0.02, 0); cyl(h, 0.31, 0.28, 0.52, 26, blk, 0, 0.29, 0); cyl(h, 0.292, 0.288, 0.1, 26, std(0xc9a227, { roughness: 0.4, metalness: 0.4 }), 0, 0.1, 0); h.scale.setScalar(0.78); scene.add(h); return h; }
  function buildClinic() { // the Doctor's night room: a bright cyan-white med-bay with a scanner pod; the back wall shows who is being protected
    const C = 0x38e8ff, g = sfRoom(15, 8, 4.2, '#d8e6ea', '#7fb8c4', '#e8f1f3', '#b9d3da', '#38e8ff', C);
    const white = std(0xf4f8fa, { roughness: 0.4, metalness: 0.2 }), steel = std(0xaab8c0, { roughness: 0.3, metalness: 0.6 }), red = std(0xd6372c), dark = std(0x20303a);
    const panel = new THREE.MeshBasicMaterial({ color: 0xffffff }); for (const x of [-3.5, 0, 3.5]) box(g, 2, 0.05, 0.8, panel, x, 4.17, 0.5, false);
    pointL(g, 0xf4fbff, 34, -1, 3.8, 2.5, true);
    // scanner pod: a glass capsule on a base with a glowing ring that sweeps along it
    const pod = new THREE.Group(); pod.position.set(-4, 0, -1.4); pod.rotation.y = 0.3; g.add(pod);
    box(pod, 1.4, 0.5, 3.0, white, 0, 0.3, 0); box(pod, 1.0, 0.2, 2.6, steel, 0, 0.62, 0); box(pod, 0.9, 0.1, 1.2, std(0x2f8f8a), 0, 0.74, 0.5);
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.07, 8, 28, Math.PI), neonM(C)); arch.position.set(0, 0.7, 0.2); pod.add(arch);
    const glass = add(pod, new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 2.2, 20, 1, true, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0xbfeaf4, transparent: true, opacity: 0.22, roughness: 0.1, side: THREE.DoubleSide })), 0, 0.75, 0.0, false); glass.rotation.z = Math.PI / 2; glass.rotation.y = Math.PI / 2;
    cyl(g, 0.03, 0.03, 2.3, 6, steel, -6.1, 1.15, -2.4); box(g, 0.5, 0.04, 0.04, steel, -6.1, 2.3, -2.4); box(g, 0.2, 0.34, 0.08, new THREE.MeshStandardMaterial({ color: 0xbfe6f2, transparent: true, opacity: 0.8, roughness: 0.2 }), -5.9, 2.05, -2.4, false);
    // medicine cabinet with a green cross, work desk with a holo chart
    box(g, 1.7, 2.6, 0.6, white, 5.6, 1.3, -3.6); neon(g, 0.14, 0.6, 0.04, 0x3cff9a, 5.6, 1.9, -3.28); neon(g, 0.6, 0.14, 0.04, 0x3cff9a, 5.6, 1.9, -3.28); box(g, 0.03, 2.5, 0.02, steel, 5.6, 1.3, -3.29, false);
    box(g, 2.6, 0.1, 1, white, 3.5, 0.95, 0.2); for (const x of [2.4, 4.6]) box(g, 0.1, 0.95, 0.9, steel, x, 0.47, 0.2); box(g, 2.5, 0.03, 0.04, neonM(C), 3.5, 0.92, 0.72, false);
    holo(g, 1.1, 0.8, '#38e8ff', 3.5, 1.6, 0.1, -0.2, 5); cyl(g, 0.07, 0.07, 0.2, 8, std(0xf2c14e), 2.7, 1.1, 0.4);
    // back wall light box: the patient being protected tonight, with a heartbeat line
    box(g, 2.3, 2.3, 0.12, dark, 0, 2.35, -3.9, false);
    add(g, new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), new THREE.MeshBasicMaterial({ color: 0x1d5b53 })), 0, 2.35, -3.83, false); neon(g, 2.34, 0.04, 0.04, C, 0, 3.52, -3.84); neon(g, 2.34, 0.04, 0.04, C, 0, 1.18, -3.84);
    const ph = photo(g, 1.25); ph.position.set(0, 2.5, -3.8);
    const beat = new THREE.Line(new THREE.BufferGeometry().setFromPoints([[-0.95, 0], [-0.4, 0], [-0.25, 0.14], [-0.1, -0.18], [0.05, 0.22], [0.2, 0], [0.95, 0]].map(q => new V3(q[0], q[1], 0))), new THREE.LineBasicMaterial({ color: 0x7dffb5 })); beat.position.set(0, 1.52, -3.8); g.add(beat);
    // a porthole window onto space
    add(g, new THREE.Mesh(new THREE.CircleGeometry(0.85, 28), new THREE.MeshBasicMaterial({ color: 0x0a1030 })), -4.8, 2.7, -3.97, false); add(g, new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.08, 8, 28), steel), -4.8, 2.7, -3.95, false);
    for (let i = 0; i < 12; i++) ball(g, 0.012, neonM(0xffffff), -5.5 + rr(i) * 1.4, 2.1 + rr(i + 4) * 1.2, -3.94, false); ball(g, 0.2, new THREE.MeshBasicMaterial({ color: 0x6aa8ff }), -4.2, 3.1, -3.94, false);
    return { g, bg: 0xdfe8ec, fog: [0xdfe8ec, 30, 80], hemi: [0xffffff, 0xb8c6cc, 0.85], sun: 0, cam: [0.4, 2.7, 7.4, 0, 1.5, -1.2], sky: false, photo: ph };
  }
  function buildOffice() { // the Sheriff's night room: a navy and amber command office around a holographic evidence wall (photos of everyone, joined by light strings)
    const A = 0xffb23c, g = sfRoom(15, 8, 4.2, '#141b2a', '#2f4f8a', '#1a2336', '#2a3c60', '#ffb23c', A);
    const metal = std(0x3a4660, { roughness: 0.4, metalness: 0.6 }), dark = std(0x0e1420, { roughness: 0.5, metalness: 0.4 });
    // evidence wall: a dark glass board in an amber frame (the game pins everyone's photo here)
    box(g, 6.8, 3.2, 0.1, dark, 0, 2.55, -3.94, false); neon(g, 6.9, 0.06, 0.05, A, 0, 4.17, -3.86); neon(g, 6.9, 0.06, 0.05, A, 0, 0.93, -3.86); neon(g, 0.06, 3.2, 0.05, A, -3.42, 2.55, -3.86); neon(g, 0.06, 3.2, 0.05, A, 3.42, 2.55, -3.86);
    add(g, new THREE.Mesh(new THREE.PlaneGeometry(6.5, 2.9), new THREE.MeshBasicMaterial({ map: texHolo('#4a8fff', 8), transparent: true, opacity: 0.55 })), 0, 2.55, -3.88, false);
    const board = new THREE.Group(); board.position.set(0, 2.55, -3.86); g.add(board);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.47, 0.58, 4), new THREE.MeshBasicMaterial({ color: 0xffdf5d })); ring.rotation.z = Math.PI / 4; ring.visible = false; ring.position.z = 0.02; board.add(ring);
    // console desk with holo screens, chair, server racks, a radar ring overhead
    const desk = new THREE.Group(); desk.position.set(-4, 0, 0.3); desk.rotation.y = 0.35; g.add(desk);
    box(desk, 2.8, 0.12, 1.3, metal, 0, 0.98, 0); box(desk, 0.9, 0.92, 1.2, dark, -0.9, 0.46, 0); box(desk, 0.1, 0.92, 1.2, metal, 1.3, 0.46, 0); neon(desk, 2.8, 0.03, 0.04, A, 0, 0.93, 0.66);
    holo(desk, 1.0, 0.65, '#4a8fff', -0.5, 1.55, -0.3, 0.1, 5); holo(desk, 0.8, 0.55, '#ffb23c', 0.7, 1.5, -0.2, -0.2, 4); box(desk, 0.5, 0.03, 0.36, std(0x9aa8c8), -0.2, 1.06, 0.15, false);
    box(g, 0.7, 0.1, 0.7, metal, -5, 0.6, 1.8); box(g, 0.7, 0.9, 0.1, metal, -5.1, 1.1, 2.15).rotation.y = 0.35; cyl(g, 0.05, 0.05, 0.6, 6, dark, -5, 0.3, 1.8);
    for (let i = 0; i < 2; i++) { box(g, 1, 2.4, 0.8, metal, 5.6 + i * 1.05, 1.2, -3.4); for (let k = 0; k < 6; k++) { neon(g, 0.6, 0.05, 0.04, k % 2 ? 0x37ff9a : A, 5.6 + i * 1.05, 0.5 + k * 0.32, -2.99); } }
    fan = new THREE.Group(); fan.position.set(0, 3.9, 0.6); g.add(fan); add(fan, new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.03, 6, 40), neonM(A)), 0, 0, 0, false).rotation.x = Math.PI / 2; add(fan, new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.02, 6, 32), neonM(0x4a8fff)), 0, -0.05, 0, false).rotation.x = Math.PI / 2; box(fan, 2.0, 0.025, 0.04, neonM(A), 0, 0, 0, false); box(fan, 0.04, 0.025, 2.0, neonM(A), 0, 0, 0, false);
    pointL(g, 0xffe2b8, 30, 0.5, 3.4, 0.5, true); pointL(g, 0x4a8fff, 18, -4, 2.8, -2);
    const strings = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x37e6ff })); strings.position.z = 0.012; board.add(strings);
    return { g, bg: 0x090d16, fog: [0x090d16, 14, 40], hemi: [0xaac4ff, 0x141a2a, 0.45], sun: 0, cam: [0.6, 2.7, 7.4, 0.4, 1.95, -2.2], sky: false, board, ring, strings, photos: {}, sig: '' };
  }
  function buildRoof() { // the Vigilante's night room: a neon cyberpunk rooftop with a billboard, a sniper nest and a skyline
    const M = 0xff3fd0, C = 0x35e6ff, g = new THREE.Group(); g.visible = false; scene.add(g);
    const deck = std(0xffffff, { map: texGridF('#1b1a27', '#3a2f66', 8), flatShading: false, roughness: 0.4, metalness: 0.4 }), wall = std(0x2a2840, { roughness: 0.4, metalness: 0.5 }), metal = std(0x4b5068, { roughness: 0.4, metalness: 0.6 });
    box(g, 16, 1, 12, deck, 0, -0.5, 0); for (const [w, d, x, z] of [[16, 0.4, 0, -6], [0.4, 12, -8, 0], [0.4, 12, 8, 0]]) { box(g, w, 0.9, d, wall, x, 0.45, z); neon(g, w, 0.05, d, M, x, 0.92, z); }
    // stair hut with a holographic wanted poster
    box(g, 3, 2.8, 2.6, std(0x22243a, { roughness: 0.5, metalness: 0.5 }), 5, 1.4, -3.2); box(g, 3.3, 0.16, 2.9, wall, 5, 2.88, -3.2); neon(g, 3.3, 0.05, 0.05, C, 5, 2.8, -1.86); box(g, 1, 2, 0.1, metal, 5.9, 1, -1.88); neon(g, 0.06, 2, 0.04, C, 5.35, 1, -1.82);
    const poster = photo(g, 0.95); poster.position.set(4.25, 1.55, -1.88); const fr = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.8, 4), new THREE.MeshBasicMaterial({ color: 0xff4d3f })); fr.rotation.z = Math.PI / 4; fr.position.z = 0.01; poster.add(fr);
    pointL(g, 0xff7ae0, 26, 4.6, 2.5, -0.9);
    // billboard on legs with a scrolling neon sign, water tank, vents, antenna dish
    for (const x of [-6.2, -3.8]) cyl(g, 0.06, 0.06, 2.6, 6, metal, x, 1.3, -4.6); box(g, 3.2, 1.5, 0.12, std(0x14121f, { roughness: 0.5 }), -5, 3.2, -4.6); holo(g, 3.0, 1.3, '#ff3fd0', -5, 3.2, -4.52, 0, 6); neon(g, 3.3, 0.06, 0.05, M, -5, 4.0, -4.5); neon(g, 3.3, 0.06, 0.05, M, -5, 2.4, -4.5);
    cyl(g, 1.0, 1.0, 1.6, 16, std(0x39435c, { roughness: 0.4, metalness: 0.6 }), -1.5, 1.5, -4.2); neon(g, 2.0, 0.05, 0.05, C, -1.5, 1.3, -3.2); add(g, new THREE.Mesh(new THREE.ConeGeometry(1.1, 0.6, 16), metal), -1.5, 2.6, -4.2);
    box(g, 1.2, 0.7, 0.9, metal, 1.8, 0.35, -4.7); cyl(g, 0.25, 0.25, 0.5, 10, metal, 1.8, 0.95, -4.7);
    cyl(g, 0.03, 0.03, 4, 5, metal, 7.2, 2, -5.2); beacon = ball(g, 0.09, new THREE.MeshBasicMaterial({ color: 0xff3b30 }), 7.2, 4.05, -5.2, false);
    const dish = add(g, new THREE.Mesh(new THREE.SphereGeometry(0.6, 14, 8, 0, Math.PI * 2, 0, 1.0), metal), -7.0, 1.6, -1.0); dish.rotation.z = Math.PI / 2 + 0.5; cyl(g, 0.04, 0.04, 1.2, 6, metal, -7.0, 0.6, -1.0);
    // sniper nest: a case with a rail rifle
    box(g, 1.1, 0.7, 0.8, std(0x2c2f48, { roughness: 0.4, metalness: 0.6 }), 1.9, 0.35, -0.6).rotation.y = 0.3; neon(g, 1.1, 0.04, 0.04, M, 1.9, 0.72, -0.2).rotation.y = 0.3;
    const rf = new THREE.Group(); rf.position.set(1.9, 0.76, -0.6); rf.rotation.y = 1.0; g.add(rf); box(rf, 1.5, 0.07, 0.08, std(0x14161e, { roughness: 0.3, metalness: 0.7 }), 0, 0, 0); box(rf, 0.45, 0.14, 0.09, std(0x2a2f48), -0.65, -0.02, 0); neon(rf, 1.2, 0.02, 0.02, C, 0, 0.045, 0); cyl(rf, 0.035, 0.035, 0.3, 8, std(0x14161e), 0.1, 0.08, 0).rotation.z = Math.PI / 2;
    // skyline of neon towers
    const city = texCity(); const cols = [0xff3fd0, 0x35e6ff, 0xffb23c, 0x8a6bff];
    for (let i = 0; i < 26; i++) { const w = 4 + rr(i) * 5, h = 6 + rr(i + 3) * 26, x = -56 + i * 4.6 + rr(i + 8) * 3, z = -20 - rr(i + 5) * 32; const t = city.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Math.max(1, Math.round(w / 3)), Math.max(1, Math.round(h / 4))); const b = add(g, new THREE.Mesh(new THREE.BoxGeometry(w, h, w), new THREE.MeshBasicMaterial({ map: t, color: cols[i % 4] })), x, h / 2 - 9, z, false); neon(g, w * 1.02, 0.25, w * 1.02, cols[(i + 1) % 4], x, h - 9, z); void b; }
    const ground = add(g, new THREE.Mesh(new THREE.PlaneGeometry(300, 300), new THREE.MeshBasicMaterial({ color: 0x08071a })), 0, -9, 0, false); ground.rotation.x = -Math.PI / 2;
    return { g, bg: 0x100d26, fog: [0x1c1840, 40, 170], hemi: [0x9c8cf0, 0x2a2848, 1.0], sun: 1.6, cam: [-1.2, 2.9, 8.2, 0.6, 1.9, -3], sky: true, night: 1, photo: poster };
  }
  function buildLair() { // the Serial Killer's night room: a toxic-green underground lab hideout, specimen tanks, a surgical table; the victim's photo hangs under a red frame
    const G = 0x6dff4a, g = sfRoom(15, 8, 4.2, '#0f1512', '#1f4a22', '#141c18', '#233a26', '#6dff4a', G);
    const steel = std(0x4b5a52, { roughness: 0.4, metalness: 0.7 }), dark = std(0x0a0f0c, { roughness: 0.5, metalness: 0.4 });
    // one harsh green strip light and a rail with robotic claws along the back wall
    neon(g, 3.0, 0.06, 0.2, 0xc8ffb0, 0, 3.9, 0.6); pointL(g, 0x7dff5a, 40, 0, 3.3, 0.6, true); pointL(g, 0x2a6a3a, 16, -4, 2.5, -2);
    box(g, 12, 0.08, 0.1, steel, 0, 3.75, -3.7, false);
    for (let i = -4; i <= 4; i++) { cyl(g, 0.02, 0.02, 0.5, 5, steel, i * 1.3, 3.5, -3.7, false); box(g, 0.22, 0.06, 0.06, steel, i * 1.3, 3.2, -3.7, false); neon(g, 0.04, 0.04, 0.04, G, i * 1.3, 3.12, -3.66); }
    // photo wall: the victim of the night under a red frame
    box(g, 4.4, 3.1, 0.1, dark, 0, 2.05, -3.94, false); neon(g, 4.5, 0.05, 0.05, G, 0, 3.62, -3.86); neon(g, 4.5, 0.05, 0.05, G, 0, 0.48, -3.86);
    const ph = photo(g, 1.25); ph.position.set(0, 2.05, -3.8);
    const fr = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.0, 4), new THREE.MeshBasicMaterial({ color: 0xff2f3f })); fr.rotation.z = Math.PI / 4; fr.position.z = 0.01; ph.add(fr);
    // surgical table with a holo scan, glowing specimen tanks, crates
    const tb = new THREE.Group(); tb.position.set(3.8, 0, 0.1); tb.rotation.y = -0.25; g.add(tb);
    box(tb, 2.6, 0.12, 1.2, steel, 0, 0.95, 0); for (const [x, z] of [[-1.1, -0.45], [1.1, -0.45], [-1.1, 0.45], [1.1, 0.45]]) box(tb, 0.1, 0.9, 0.1, steel, x, 0.45, z); neon(tb, 2.5, 0.03, 0.04, G, 0, 0.9, 0.6); holo(tb, 0.9, 0.6, '#6dff4a', 0.3, 1.55, 0, 0, 4);
    for (const [x, z] of [[-6, -2.6], [-4.9, -3.0], [6.2, -3]]) { cyl(g, 0.55, 0.55, 0.2, 16, steel, x, 0.1, z); const tank = cyl(g, 0.5, 0.5, 2.0, 16, new THREE.MeshStandardMaterial({ color: 0x4dff6a, emissive: 0x2aff4a, emissiveIntensity: 0.5, transparent: true, opacity: 0.55, roughness: 0.2 }), x, 1.2, z, false); void tank; cyl(g, 0.55, 0.55, 0.2, 16, steel, x, 2.3, z); neon(g, 0.02, 1.9, 0.02, 0xd8ffd0, x + 0.15, 1.2, z + 0.3); }
    box(g, 0.7, 0.1, 0.7, steel, -4.3, 0.55, 1.6); box(g, 0.7, 0.9, 0.1, steel, -4.4, 1.05, 1.95).rotation.y = 0.3; cyl(g, 0.05, 0.05, 0.55, 6, dark, -4.3, 0.27, 1.6);
    crate(g, 6.4, -1.4, 0.9, 0x2a3a30, G); crate(g, 5.5, -2.5, 0.8, 0x2a3a30, G);
    const slime = add(g, new THREE.Mesh(new THREE.CircleGeometry(1.1, 18), new THREE.MeshBasicMaterial({ color: 0x35ff55, transparent: true, opacity: 0.22 })), -1.4, 0.01, 0.6, false); slime.rotation.x = -Math.PI / 2;
    return { g, bg: 0x070c08, fog: [0x070c08, 12, 38], hemi: [0xb0ffc0, 0x101a12, 0.35], sun: 0, cam: [0.4, 2.7, 7.4, 0, 1.7, -1.6], sky: false, photo: ph };
  }

  function buildLab() { // the Jack of all Trades' night room: a mad scientist's lab, gold lightning and purple glass, with the three gadgets on pedestals
    const Y = 0xffd84a, P = 0xb36bff, g = sfRoom(15, 8, 4.2, '#17151f', '#5a4a1a', '#1d1a2a', '#3a2f55', '#ffd84a', Y);
    const steel = std(0x4a4a60, { roughness: 0.35, metalness: 0.75 }), dark = std(0x0e0c16, { roughness: 0.5, metalness: 0.4 }), glassM = (c, e) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: e, transparent: true, opacity: 0.55, roughness: 0.2 });
    // tesla coil in the middle-left: a stack of rings with a glowing orb, and a spinning halo
    cyl(g, 0.7, 0.8, 0.4, 16, steel, -3.2, 0.2, -1.6); cyl(g, 0.25, 0.35, 1.6, 12, steel, -3.2, 1.2, -1.6);
    for (let i = 0; i < 4; i++) add(g, new THREE.Mesh(new THREE.TorusGeometry(0.42 - i * 0.05, 0.05, 8, 20), neonM(Y)), -3.2, 1.0 + i * 0.35, -1.6, false).rotation.x = Math.PI / 2;
    ball(g, 0.45, new THREE.MeshBasicMaterial({ color: 0xfff3a0 }), -3.2, 2.7, -1.6, false); const halo = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.025, 6, 40), neonM(P)); halo.position.set(-3.2, 2.7, -1.6); halo.rotation.x = 1.2; g.add(halo);
    pointL(g, 0xffe27a, 40, -3.2, 2.7, -1.2, true);
    // lightning arcs from the coil to the wall (jagged lines)
    for (let k = 0; k < 3; k++) { const pts = [], a = -0.6 + k * 0.6; let x = -3.2, y = 2.7; for (let i = 0; i <= 7; i++) { pts.push(new V3(x, y, -1.6 - i * 0.3)); x += (a * 0.5) + (rr(i + k * 9) - 0.5) * 0.5; y += (rr(i + k * 5) - 0.5) * 0.5; } const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xfff3a0 })); g.add(l); }
    // workbench with bubbling flasks and a microscope
    const bench = new THREE.Group(); bench.position.set(3.6, 0, -2.3); g.add(bench);
    box(bench, 4.2, 0.12, 1.2, steel, 0, 1.0, 0); box(bench, 4.0, 0.9, 1.0, dark, 0, 0.45, 0); neon(bench, 4.2, 0.03, 0.04, Y, 0, 0.96, 0.62);
    [[-1.5, 0xff4adf, 0.3], [-0.7, 0x4dff8a, 0.36], [0.1, 0x6ad8ff, 0.28], [0.9, 0xffd84a, 0.33]].forEach(([x, c, r]) => { ball(bench, r, glassM(c, 0.7), x, 1.35, 0, false); cyl(bench, r * 0.3, r * 0.3, 0.3, 8, glassM(c, 0.4), x, 1.75, 0, false); for (let i = 0; i < 4; i++) ball(bench, 0.04, neonM(0xffffff), x + (rr(i + x) - 0.5) * 0.2, 1.4 + i * 0.12, 0.05, false); });
    cyl(bench, 0.06, 0.06, 0.5, 8, steel, 1.7, 1.3, 0); box(bench, 0.14, 0.4, 0.14, steel, 1.7, 1.7, 0.1); cyl(bench, 0.09, 0.09, 0.2, 8, dark, 1.7, 1.95, 0.2);
    // back wall: a chalk-holo blackboard of equations, with the target's portrait pinned on it
    box(g, 5.4, 2.8, 0.1, dark, 0.2, 2.35, -3.94, false); neon(g, 5.5, 0.05, 0.05, Y, 0.2, 3.76, -3.86); neon(g, 5.5, 0.05, 0.05, Y, 0.2, 0.94, -3.86);
    holo(g, 5.0, 2.4, '#ffd84a', 0.2, 2.35, -3.86, 0, 8);
    const ph = photo(g, 1.1); ph.position.set(0.2, 2.45, -3.8);
    // the three gadgets on pedestals in front of the wall: a Shield disc, a Bug (little eye) and a Dart
    [[-1.4, 'shield', 0x38e8ff], [0.2, 'bug', 0xffd84a], [1.8, 'dart', 0xff3fd0]].forEach(([x, k, c]) => {
      cyl(g, 0.4, 0.45, 0.8, 14, steel, x, 0.4, -3.1); cyl(g, 0.45, 0.45, 0.05, 14, neonM(c), x, 0.82, -3.1, false);
      if (k === 'shield') { const sh = cyl(g, 0.3, 0.3, 0.05, 6, glassM(c, 0.9), x, 1.15, -3.1, false); sh.rotation.x = Math.PI / 2; }
      if (k === 'bug') { ball(g, 0.16, glassM(c, 0.9), x, 1.1, -3.1, false); for (const d of [-1, 1]) cyl(g, 0.012, 0.012, 0.3, 4, neonM(c), x + d * 0.14, 1.02, -3.1, false).rotation.z = d * 0.8; }
      if (k === 'dart') { const dt = cyl(g, 0.0, 0.05, 0.45, 8, neonM(c), x, 1.15, -3.1, false); dt.rotation.z = Math.PI / 2; }
    });
    // gears and pipes on the ceiling, a bubbling green tank, crates
    const gear = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.12, 6, 10), steel); gear.position.set(5.6, 3.0, -3.7); g.add(gear);
    cyl(g, 0.1, 0.1, 15, 8, steel, 0, 3.9, 0.8).rotation.z = Math.PI / 2; for (const x of [-4, 0, 4]) neon(g, 0.05, 0.4, 0.05, P, x, 3.65, 0.8);
    cyl(g, 0.7, 0.7, 0.15, 16, steel, -6.1, 0.08, -1.2); cyl(g, 0.62, 0.62, 2.4, 16, glassM(0x6dff4a, 0.5), -6.1, 1.35, -1.2, false); cyl(g, 0.7, 0.7, 0.15, 16, steel, -6.1, 2.6, -1.2); for (let i = 0; i < 8; i++) ball(g, 0.05, neonM(0xd8ffd0), -6.1 + (rr(i) - 0.5) * 0.7, 0.6 + rr(i + 3) * 1.8, -1.2 + (rr(i + 7) - 0.5) * 0.7, false);
    crate(g, 6.3, -0.2, 0.8, 0x3a3250, Y); crate(g, -5.2, 1.2, 0.8, 0x3a3250, P);
    pointL(g, 0xb36bff, 20, 3, 3.0, 0.5);
    return { g, bg: 0x08060e, fog: [0x08060e, 12, 38], hemi: [0xd0b0ff, 0x1a1428, 0.4], sun: 0, cam: [0.4, 2.7, 7.4, 0, 1.8, -1.8], sky: false, spin: [halo, gear], photo: ph };
  }

  // ---------- sky ----------
  const SKY = { dayTop: new THREE.Color(0x4f9fe0), dayBot: new THREE.Color(0xd9ecf5), nightTop: new THREE.Color(0x070a22), nightBot: new THREE.Color(0x2a2a5c) };
  function buildSky() {
    const geo = new THREE.SphereGeometry(220, 24, 14), n = geo.attributes.position.count; skyT = new Float32Array(n);
    for (let i = 0; i < n; i++) skyT[i] = clamp(geo.attributes.position.getY(i) / 220 * 1.6 + 0.05, 0, 1);
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false })); sky.renderOrder = -10; scene.add(sky);
    const sp = new Float32Array(500 * 3); for (let i = 0; i < 500; i++) { const a = rr(i) * Math.PI * 2, e = 0.08 + rr(i + 600) * 1.4, r = 200; sp[i * 3] = Math.cos(a) * Math.cos(e) * r; sp[i * 3 + 1] = Math.sin(e) * r; sp[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r; }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false })); scene.add(stars);
    const glow = texGlow();
    moon = add(scene, new THREE.Mesh(new THREE.SphereGeometry(7, 20, 12), new THREE.MeshBasicMaterial({ color: 0xf1eed8, fog: false, transparent: true })), -70, 85, -150, false);
    moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xcfd6ff, transparent: true, opacity: 0, fog: false, depthWrite: false, blending: THREE.AdditiveBlending })); moonGlow.scale.setScalar(70); moonGlow.position.copy(moon.position); scene.add(moonGlow);
    sunBall = add(scene, new THREE.Mesh(new THREE.SphereGeometry(8, 20, 12), new THREE.MeshBasicMaterial({ color: 0xfff6d8, fog: false, transparent: true, toneMapped: false })), 85, 95, -140, false);
    sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xfff0c0, transparent: true, opacity: 0, fog: false, depthWrite: false, blending: THREE.AdditiveBlending })); sunGlow.scale.setScalar(110); sunGlow.position.copy(sunBall.position); scene.add(sunGlow);
    const cm = new THREE.MeshLambertMaterial({ color: 0xffffff, fog: false });
    for (let i = 0; i < 7; i++) { const c = new THREE.Group(); for (let k = 0; k < 4; k++) { const m = add(c, new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), cm), (k - 1.5) * 5 + rr(i * 4 + k) * 2, rr(i + k) * 1.5, rr(i * 7 + k) * 3, false); m.scale.set(5 + rr(i + k * 3) * 3, 2.2 + rr(k + i) * 1.2, 4); } c.position.set(-130 + i * 42 + rr(i) * 20, 48 + rr(i + 2) * 22, -90 - rr(i + 5) * 60); scene.add(c); clouds.push(c); }
    // confetti for the winners
    const cn = 260, cp = new Float32Array(cn * 3), cc = new Float32Array(cn * 3), cols = [0xff6b61, 0xffd166, 0x7ee787, 0x5cc8ff, 0xc792ff, 0xffffff];
    for (let i = 0; i < cn; i++) { cp[i * 3] = (rr(i) - 0.5) * 20; cp[i * 3 + 1] = rr(i + 300) * 12; cp[i * 3 + 2] = (rr(i + 700) - 0.5) * 16; const c = new THREE.Color(cols[i % 6]); cc[i * 3] = c.r; cc[i * 3 + 1] = c.g; cc[i * 3 + 2] = c.b; }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(cp, 3)); cg.setAttribute('color', new THREE.BufferAttribute(cc, 3));
    confetti = new THREE.Points(cg, new THREE.PointsMaterial({ size: 0.3, vertexColors: true, toneMapped: false })); confetti.visible = false; confetti.frustumCulled = false; scene.add(confetti);
  }
  const cA = new THREE.Color(), cB = new THREE.Color();
  function paintSky(n) {
    if (Math.abs(n - skyNight) < 0.004) return; skyNight = n;
    const P = sfNow ? SKY_SF : SKY; cA.copy(P.dayTop).lerp(P.nightTop, n); cB.copy(P.dayBot).lerp(P.nightBot, n);
    const col = sky.geometry.attributes.color;
    for (let i = 0; i < skyT.length; i++) { const t = skyT[i]; col.setXYZ(i, lerp(cB.r, cA.r, t), lerp(cB.g, cA.g, t), lerp(cB.b, cA.b, t)); }
    col.needsUpdate = true;
  }

  // ---------- init ----------
  function init(wrap, overlay) {
    try {
      canvas = document.createElement('canvas'); canvas.id = 'town3d';
      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      wrap.insertBefore(canvas, overlay);
      renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
      scene = new THREE.Scene(); scene.fog = new THREE.Fog(0xd9ecf5, 45, 190);
      camera = new THREE.PerspectiveCamera(38, 1.6, 0.3, 500);
      hemi = new THREE.HemisphereLight(0xdcefff, 0x7a8a5a, 1.2); scene.add(hemi);
      sun = new THREE.DirectionalLight(0xfff1d6, 2.8); sun.position.set(14, 22, 10); sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = -17; sc.right = 17; sc.top = 17; sc.bottom = -17; sc.near = 1; sc.far = 70; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
      scene.add(sun); scene.add(sun.target);
      lampMat = new THREE.MeshStandardMaterial({ color: 0xf4f0e0, emissive: 0xffc27a, emissiveIntensity: 0, roughness: 0.4 });
      winLit = new THREE.MeshStandardMaterial({ color: 0x8fb4cf, emissive: 0xffc56e, emissiveIntensity: 0, roughness: 0.25 });
      winDark = new THREE.MeshStandardMaterial({ color: 0x6f93ad, roughness: 0.25 });
      buildSky();
      sets.town = { g: buildTown(), sky: true };
      sets.scifi = { g: buildSciFi(), sky: true }; sets.scifi.g.visible = false;
      sets.mafia = buildBunker(); sets.doctor = buildClinic(); sets.sheriff = buildOffice(); sets.vigilante = buildRoof(); sets.serial = buildLair(); sets.jack = buildLab(); sets.jail = buildJail(); sets.blackmail = buildDen(); sets.snitch = buildAlley(); sets.fire = buildBunker('fire'); sets.ice = buildBunker('ice');
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); api.lost = true; });
      return true;
    } catch (err) { console.warn('3D town unavailable, using the flat view:', err); try { canvas && canvas.remove(); } catch {} renderer = null; return false; }
  }

  // ---------- per frame ----------
  function fitCam(px, py, pz, lx, ly, lz, aspect, k) {
    const f = Math.max(1, 1.5 / aspect); tmp.set(px - lx, py - ly, pz - lz).multiplyScalar(f).add(tmp2.set(lx, ly, lz));
    camPos.lerp(tmp, k); camLook.lerp(tmp2, k);
  }
  function applyQuality() {
    const dpr = window.devicePixelRatio || 1;
    renderer.setPixelRatio(api.film ? 1 : quality === 0 ? Math.min(dpr, 1.5) : quality === 1 ? Math.min(dpr, 1) : 0.8);
  }
  let sizeW = 0, sizeH = 0, qApplied = -1;
  // A private thought: the town goes dark, a coloured spotlight falls on the player and rings glow around their feet
  let inn = 0, innRig = null, innCol = null; const INNER = { red: 0xff1f38, blue: 0x2f6bff, gold: 0xffa51f, pink: 0xff4fa8, ice: 0x35d0ff };
  function innerLight(T, want, sp, dt) {
    if (want && !innRig) { const g = innRig = new THREE.Group(); scene.add(g); g.rings = [[0.0, 1.05, 0.95], [1.05, 1.75, 0.5], [1.75, 2.5, 0.75], [2.5, 3.3, 0.22]].map(([a, b, o]) => { const m = new THREE.Mesh(a ? new THREE.RingGeometry(a, b, 72) : new THREE.CircleGeometry(b, 56), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.rotation.x = -Math.PI / 2; m.position.y = 0.055 + a * 0.004; m.userData.o = o; m.renderOrder = 2; g.add(m); return m; });
      const s = g.spot = new THREE.SpotLight(0xffffff, 0, 16, 0.42, 0.6, 1.3); s.position.set(0, 9, 0); g.add(s); g.add(s.target); g.fill = new THREE.PointLight(0xffffff, 0, 9, 1.4); g.add(g.fill); g.rim = new THREE.PointLight(0xffffff, 0, 12, 1.3); g.rim.position.set(0, 1.2, 0); g.add(g.rim); innCol = new THREE.Color(); }
    if (sf && sf.holo) { sf.rings[0].visible = sf.rings[1].visible = !want; if (want) sf.holo.visible = false; } inn = clamp(inn + (want ? dt / 0.35 : -dt / 0.3), 0, 1); if (!innRig) return; const k = inn * inn * (3 - 2 * inn); innRig.visible = k > 0.01; if (!innRig.visible) return;
    if (want) { innCol.setHex(INNER[T.inner.side] || INNER.blue); innRig.position.set(sp.x, 0, sp.z); const d = Math.hypot(sp.x, sp.z) || 1; innRig.fill.position.set(-sp.x / d * 2.6, 2.6, -sp.z / d * 2.6); }
    const pulse = 0.92 + Math.sin(lastT * 2.2) * 0.08; for (const m of innRig.rings) { m.material.color.copy(innCol); if (m === innRig.rings[0]) m.material.color.lerp(cB.setHex(0xffffff), 0.6); m.material.opacity = m.userData.o * k * pulse; }
    innRig.spot.intensity = 150 * k; innRig.spot.color.copy(innCol).lerp(cB.setHex(0xffffff), 0.72); innRig.fill.intensity = 9 * k; innRig.fill.color.copy(innCol).lerp(cB.setHex(0xffffff), 0.7); innRig.rim.intensity = 26 * k; innRig.rim.color.copy(innCol);
    hemi.intensity *= 1 - 0.93 * k; sun.intensity *= 1 - 0.97 * k; hemi.color.lerp(innCol, 0.6 * k);
    cB.copy(innCol).multiplyScalar(0.035); scene.fog.color.lerp(cB, k); scene.fog.near = lerp(scene.fog.near, 7, k); scene.fog.far = lerp(scene.fog.far, 17, k);
    if (k > 0.35) { sky.visible = stars.visible = moon.visible = moonGlow.visible = sunBall.visible = sunGlow.visible = false; scene.background = (innRig.bg || (innRig.bg = new THREE.Color())).copy(scene.fog.color); }
  }
  function frame(T, W, H, h) {
    if (!renderer || api.lost) return false;
    const now = (h.film ? h.film.now : performance.now()) / 1000, dt = Math.min(0.1, lastT ? now - lastT : 0.016); lastT = now;
    // slow machine? Draw a little less sharp, then refresh the shadows less often. (Switching shadows off completely made everything freeze for a moment, so that is gone.)
    frameMs = lerp(frameMs, dt * 1000, 0.05); if (frameMs > (quality ? 33 : 23)) { if (++slow > 90 && quality < 2 && !api.film) { quality++; slow = 0; frameMs = 16; } } else slow = Math.max(0, slow - 1);
    if (qApplied !== quality) { applyQuality(); qApplied = quality; sizeW = 0; }
    if (sizeW !== W || sizeH !== H) { renderer.setSize(W, H, false); sizeW = W; sizeH = H; camera.aspect = W / H; camera.updateProjectionMatrix(); }
    const name = sets[T.scene] && T.scene !== 'day' && T.scene !== 'night' ? T.scene : 'town', S = sets[name], snap = cur !== name;
    if (snap) { for (const k of ['town', 'mafia', 'doctor', 'sheriff', 'vigilante', 'serial', 'jack', 'jail', 'blackmail', 'snitch', 'fire', 'ice']) sets[k].g.visible = k === name; cur = name; }
    const pk = n => T.players.find(p => p.name === n);
    const wantSF = name === 'town' && h.townStyle === 'scifi'; if (wantSF !== sfNow) { sfNow = wantSF; skyNight = -1; }
    sets.town.g.visible = name === 'town' && !sfNow; sets.scifi.g.visible = sfNow; for (const k in sets) if (sets[k] && sets[k].g) sets[k].g.matrixWorldAutoUpdate = sets[k].g.visible; // rooms nobody is in cost nothing

    // light and sky
    const wantNight = name === 'town' ? (T.scene === 'night' ? 1 : 0) : (S.night || 0);
    nightAmt = snap && name !== 'town' ? wantNight : lerp(nightAmt, wantNight, 1 - Math.pow(0.12, dt)); if (Math.abs(nightAmt - wantNight) < 0.002) nightAmt = wantNight;
    const n = nightAmt;
    sky.visible = stars.visible = !!S.sky; moon.visible = moonGlow.visible = !!S.sky && n > 0.02 && !sfNow; sunBall.visible = sunGlow.visible = !!S.sky && n < 0.98 && !sfNow; for (const c of clouds) c.visible = name === 'town' && !sfNow;
    if (S.sky) {
      paintSky(n); stars.material.opacity = sfNow ? 0.9 : n * 0.9; moon.material.opacity = n; moonGlow.material.opacity = n * 0.55; sunBall.material.opacity = 1 - n; sunGlow.material.opacity = (1 - n) * 0.7;
      scene.background = null;
    } else scene.background = (S._bg || (S._bg = new THREE.Color(S.bg)));
    if (name === 'town' && sfNow) sciFiLight(n, now);
    else if (name === 'town') {
      scene.fog.color.copy(SKY.dayBot).lerp(SKY.nightBot, n); scene.fog.near = 45; scene.fog.far = 190;
      hemi.color.setHex(0xdcefff).lerp(cA.setHex(0x5868b8), n); hemi.groundColor.setHex(0x7a8a5a).lerp(cB.setHex(0x1c2230), n); hemi.intensity = lerp(1.2, 0.5, n);
      sun.color.setHex(0xfff1d6).lerp(cA.setHex(0x9fb6ff), n); sun.intensity = lerp(2.8, 0.55, n);
      sun.position.set(lerp(14, -9, n), lerp(22, 20, n), lerp(10, -8, n));
      for (const L of lampLights) L.intensity = n * 42;
      lampMat.emissiveIntensity = n * 2.4; winLit.emissiveIntensity = n * 1.7; winLit.color.setHex(0x8fb4cf).lerp(cA.setHex(0x3a3020), n); winDark.color.setHex(0x6f93ad).lerp(cA.setHex(0x1c2233), n);
      sets._clock.emissiveMap = sets._clock.map; sets._clock.emissiveIntensity = n * 0.55;
      for (const c of clouds) { c.position.x += dt * 0.6; if (c.position.x > 150) c.position.x = -150; }
      if (water) water.position.y = 0.58 + Math.sin(now * 1.3) * 0.012;
    } else {
      scene.fog.color.setHex(S.fog[0]); scene.fog.near = S.fog[1]; scene.fog.far = S.fog[2];
      hemi.color.setHex(S.hemi[0]); hemi.groundColor.setHex(S.hemi[1]); hemi.intensity = S.hemi[2];
      sun.color.setHex(0x9fb6ff); sun.intensity = S.sun; sun.position.set(-9, 20, -8);
    }
    if (fan) fan.rotation.y = now * 1.6; if (beacon) beacon.visible = Math.sin(now * 3) > 0; if (S && S.spin) { S.spin[0].rotation.y = now * 0.5; S.spin[1].rotation.z = now * 0.3; }
    if (S && S.motes) { const a = S.motes.geometry.attributes.position, d = S.motes.userData.dir; for (let i = 0; i < a.count; i++) { let y = a.getY(i) + d * dt * (0.25 + rr(i) * 0.5); if (y > 4) y = 0; if (y < 0) y = 4; a.setY(i, y); a.setX(i, a.getX(i) + Math.sin(now * 1.5 + i) * dt * 0.15); } a.needsUpdate = true; if (S.g.userData.flames) S.g.userData.flames.forEach((f, i) => { f.scale.y = 0.85 + Math.sin(now * 9 + i * 1.7) * 0.22; }); }

    stageOn = !!h.stage;
    // who stands where
    const place = {}, list = T.players, cnt = list.length;
    let ringR = 4.6, wd = 0, wsw = 0, wideX = 0, wideZ = 20;
    if (name === 'town') {
      ringR = clamp(3.4 + cnt * 0.26, 4.8, 7.4);
      const spk = T.speaker ? pk(T.speaker) : null;
      wd = ringR * 2 + 10.5; wsw = Math.sin(now * 0.08) * 0.22; wideX = Math.sin(wsw) * wd; wideZ = Math.cos(wsw) * wd;
      list.forEach((p, i) => {
        const live = p.alive !== false || !!T.talk, a = (i / cnt) * Math.PI * 2 + Math.PI / cnt, speaking = p.name === T.speaker && live, r = ringR - (speaking ? 0.7 : 0), x = Math.sin(a) * r, z = Math.cos(a) * r;
        const st = place[p.name] = { x, z, yaw: Math.atan2(-x, -z), alive: live, diedAt: p.diedAt, hit: T.hit && T.hit[p.name], speaking, snap, text: speaking ? T.text : '', free: name === 'town' && !!h.orbit /* setup screen, no game running */, dance: name === 'town' && !!h.orbit && !!h.party, late: Math.min(i, cnt - i) * 0.28 }; // hidden setup menu: everybody dances, each one a moment after their neighbour (counted both ways round the ring, so neighbours never bump into each other)
        const v = T.votes[p.name], vt = v && v !== 'SKIP' ? pk(v) : null;
        if (vt && vt !== p && live) st.pointName = vt.name;
        else if (spk && spk !== p && (spk.alive !== false || T.talk)) st.lookName = spk.name;
      });
      const fsp = T.speaker && place[T.speaker];
      followOn = api.follow && !!(fsp && fsp.alive && T.text); // camera goes to whoever is talking or voting; once the last vote is in, nobody speaks and it pulls back to the whole ring
      for (const p of list) { const st = place[p.name]; if (st === fsp && followOn) continue; const q = place[st.pointName || st.lookName]; if (q) { const v = new V3(q.x, 0, q.z); if (st.pointName) st.point = v; else st.look = v; } }
      if (h.stage) list.forEach((p, i) => { // Day Zero: one dancer in front, the others join behind him in rows
        const k = i - 1, row = Math.floor(k / 5), n = 5, x = i ? (k % n - (n - 1) / 2) * 2.5 + (row % 2 ? 1.25 : 0) : 0, z = i ? -4.3 - row * 2.4 : 0;
        place[p.name] = { x, z, y: i ? 0 : 0.83, yaw: Math.atan2(-x * 0.25, 9 - z), alive: true, speaking: p.name === T.speaker, text: p.name === T.speaker ? T.text : '', snap, free: true, dance: true, late: i * 0.07 };
      });
    } else if (name === 'mafia' && h.film && h.film.crowd) { // the cursed bunker: as many people as you like. The first one stands on the table, the rest fill the floor from the table outwards, and when the floor is full they stand in each other
      const spots = []; for (let z = -3.1; z < 3.7; z += 1.12) for (let x = -6.3 + (Math.round((z + 3.1) / 1.12) % 2) * 0.55; x < 6.4; x += 1.12) if (Math.hypot(x, z + 0.4) > 2.05) spots.push([x, z]);
      spots.sort((a, b) => Math.hypot(a[0], (a[1] + 0.4) * 1.25) - Math.hypot(b[0], (b[1] + 0.4) * 1.25));
      list.forEach((p, i) => { const s = i ? spots[(i - 1) % spots.length] : [0, -0.4], lap = i ? Math.floor((i - 1) / spots.length) : 0, x = s[0] + (rr(i + 3) - 0.5) * 0.3 + lap * 0.45, z = s[1] + (rr(i + 8) - 0.5) * 0.3 + lap * 0.4; place[p.name] = { x, z, y: i ? 0 : 1.0, yaw: i ? Math.atan2(-x * 0.55, 5 - z) : 0, alive: true, speaking: false, snap }; });
    } else if (name === 'mafia' || name === 'fire' || name === 'ice') {
      const R0 = { mafia: ['Mafia', 'Blackmailer'], fire: ['Fire'], ice: ['Ice'] }[name]; let who = list.filter(p => p.alive && R0.includes(p.role) && p.name !== T.jail); const sp = T.speaker && pk(T.speaker); if (!who.length && sp) who = [sp];
      who.forEach((p, i) => { const a = who.length === 1 ? Math.PI : Math.PI + (i / (who.length - 1) - 0.5) * 2.1, x = Math.sin(a) * 2.9, z = Math.cos(a) * 2.9 - 0.4; place[p.name] = { x, z, yaw: Math.atan2(-x, -0.4 - z), alive: true, speaking: p.name === T.speaker, snap }; });
    } else if (name === 'jail') { // the prisoner under the lamp, the Jailor in the dark behind the bars (a prisoner never sees who it is: then nobody stands there)
      const a = T.actor && pk(T.actor), q = T.jail && pk(T.jail); if (q) place[q.name] = { x: 2.0, z: -0.9, yaw: -0.55, alive: true, speaking: q.name === T.speaker, snap };
      if (a && a !== q) place[a.name] = { x: -3.0, z: 0.1, yaw: 1.75, alive: true, speaking: a.name === T.speaker, snap };
    } else {
      const a = T.actor && pk(T.actor);
      if (a) place[a.name] = name === 'snitch' ? { x: -0.45, z: -3.1, yaw: -1.35, alive: true, speaking: false, snap } : name === 'blackmail' ? { x: -2.5, z: -0.6, yaw: 0.6, alive: true, speaking: false, snap, look: new V3(0, 0, -4) } : name === 'doctor' ? { x: 1.2, z: -1, yaw: -0.2, alive: true, speaking: true, snap } : name === 'sheriff' ? { x: 3.9, z: -1.2, yaw: Math.PI + 0.45, alive: true, speaking: false, snap, look: new V3(1.5, 0, -4) } : name === 'serial' ? { x: -2.2, z: 0.2, yaw: 0.5, alive: true, speaking: false, snap, look: new V3(0, 0, -4) } : name === 'jack' ? { x: 1.4, z: 0.6, yaw: -0.3, alive: true, speaking: false, snap, look: new V3(0, 0, -4) } : { x: -1.6, z: -1.2, yaw: 0.35, alive: true, speaking: false, snap };
    }
    if (T.inner && place[T.inner.who]) place[T.inner.who].speaking = false; // thinking, not talking
    if (h.film && name !== 'town') for (const k in place) { const st = place[k]; st.speaking = !!h.film.talk; st.text = h.film.talk ? h.film.say(k) : ''; st.dance = !!h.film.dance; st.late = h.film.crowd ? (rr(list.findIndex(p => p.name === k) + 21)) * 1.6 : 0; if (h.film.face) { st.look = null; st.yaw = Math.atan2(S.cam[0] - st.x, S.cam[2] - st.z); } } // the playground: a night room without a game
    for (const p of list) {
      let f = figs[p.name]; if (!f) f = figs[p.name] = makeFigure(p.name);
      const tex = faceTex(p, h), e = h.getSprite(p);
      setMap(f.face[0], tex); setMap(f.face[1], tex); setMap(f.soulMat, tex); setMap(f.carve, tex);
      colourFigure(f, e.color || h.colorOf(p.name));
      const wear = bodyFor(p, h), wantSkin = !!wear;
      const wantKind = wantSkin ? null : robotKindFor(p, h), robotKind = wantKind && robotReady(wantKind) ? wantKind : null;
      if (wear && f.skinVer !== wear.key) { f.skinVer = wear.key; try { buildSteve(f, wear.img); } catch (err) { console.warn('skin failed:', err); } }
      if (f.robotOn && !robotKind) setRobotMode(f, false); // leave robot mode before the skin/default switch below
      setSkinMode(f, wantSkin);
      try { setRobot(f, robotKind, p, h, e, e.color || h.colorOf(p.name)); } catch (err) { console.warn('robot body failed:', err); }
      setRobotMode(f, !!robotKind);
      const st = place[p.name];
      if (!st) { f.g.visible = false; p._on = false; continue; }
      if (f.set !== name) { st.snap = true; f.set = name; }
      updateFigure(f, st, h.stage && h.slow ? now * h.slow : now, dt); f.g.position.y = st.y || 0;
      // where the name tag goes (screen pixels), for the flat overlay
      tmp.set(f.g.position.x, (p.mayor && st.alive ? 0.5 : 0) + (st.alive ? 3.15 * U * TALL * (f.robotOn && f.robot ? f.robot.tall : 1) + f.body.position.y : 1.8) + 0.2, f.g.position.z);
      { const aw = f.robotOn ? f.robot && f.robot.away : f.away; if (aw && st && st.alive) tmp.add(aw); } // dancing: the tag stays above the head
      const dist = tmp.distanceTo(camera.position); tmp.project(camera);
      p._on = tmp.z < 1 && tmp.z > -1; p._ax = (tmp.x * 0.5 + 0.5) * W; p._ay = (-tmp.y * 0.5 + 0.5) * H; p._d = dist;
      p._fs = clamp(H / dist * 0.36 / Math.tan(camera.fov * Math.PI / 360) * 0.5, 10.5, 21);
      if ((h.orbit && h.party || h.stage) && p._on) p._ay = Math.max(p._ay, p._fs * 2.1); // dancing close to the camera: keep the name on the screen
    }
    { // the Mayor's hat: it drops from above when he reveals himself, then stays on
      const m = list.find(p => p.mayor), f = m && figs[m.name], st = m && place[m.name]; if (m && !api.hat) api.hat = topHat();
      if (api.hat) { const on = !!(f && st && st.alive && f.g.visible); api.hat.visible = on; if (on) { const rb = f.robotOn && f.robot, cr = rb ? f.robot.crown : (f.skinOn && f.sRig || f.aRig).crown, q = m.hatAt ? clamp((performance.now() - m.hatAt) / 900, 0, 1) : 1, fall = (1 - q * q) * 3; if (cr) { cr.updateWorldMatrix(true, false); cr.getWorldPosition(api.hat.position); cr.getWorldQuaternion(api.hat.quaternion); } else { api.hat.rotation.set(0.06, f.yaw, 0.1); api.hat.position.set(f.g.position.x, 3.15 * U * TALL * (rb ? f.robot.tall : 1) + f.body.position.y - 0.06, f.g.position.z); } api.hat.position.y += fall - 0.05; } } }
    for (const k in figs) if (!list.some(p => p.name === k)) { scene.remove(figs[k].g); if (h.film && figs[k].robot) figs[k].robot.dispose(); delete figs[k]; }

    // room details that follow the game
    const tgt = T.target ? pk(T.target) : null;
    if (name === 'doctor' || name === 'vigilante' || name === 'serial' || name === 'jack' || name === 'blackmail') { S.photo.visible = !!tgt; if (tgt) setMap(S.photo.userData.m, faceTex(tgt, h)); }
    if (name === 'sheriff') {
      const sig = list.map(p => p.name).join('|');
      if (S.sig !== sig) { // pin everyone's photo to the cork board, joined by red string
        S.sig = sig; for (const k in S.photos) S.board.remove(S.photos[k]); S.photos = {};
        const cols = Math.ceil(cnt / 2), pts = [];
        list.forEach((p, i) => { const row = i < cols ? 0 : 1, c = row ? i - cols : i, nrow = row ? cnt - cols : cols; const ph = photo(S.board, 0.62); ph.position.set((c - (nrow - 1) / 2) * (5.6 / Math.max(cols, 1)) + (rr(i + 2) - 0.5) * 0.12, (row ? -0.62 : 0.62) + (rr(i + 9) - 0.5) * 0.2, 0.01); ph.rotation.z = (rr(i + 5) - 0.5) * 0.16; add(ph, new THREE.Mesh(new THREE.CircleGeometry(0.04, 8), new THREE.MeshBasicMaterial({ color: 0xd6372c })), 0, 0.33, 0.012, false); S.photos[p.name] = ph; pts.push(ph.position); });
        const seg = []; for (let i = 0; i < pts.length; i++) for (const j of [1, cols]) { const q = pts[(i + j) % pts.length]; if (q !== pts[i]) seg.push(pts[i].x, pts[i].y + 0.33, 0, q.x, q.y + 0.33, 0); }
        S.strings.geometry.dispose(); S.strings.geometry = new THREE.BufferGeometry(); S.strings.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(seg), 3));
      }
      for (const p of list) { const ph = S.photos[p.name]; if (!ph) continue; setMap(ph.userData.m, faceTex(p, h)); ph.userData.m.color.setHex(p.alive === false ? 0x555555 : 0xffffff); }
      const tp = tgt && S.photos[tgt.name]; S.ring.visible = !!tp; if (tp) { S.ring.position.set(tp.position.x, tp.position.y, 0.03); S.ring.scale.setScalar(1.25 + Math.sin(now * 5) * 0.06); }
    }
    confetti.visible = name === 'town' && !!T.over;
    if (confetti.visible) { const a = confetti.geometry.attributes.position; for (let i = 0; i < a.count; i++) { let y = a.getY(i) - dt * (1.2 + rr(i) * 1.6); if (y < 0) y = 12; a.setY(i, y); a.setX(i, a.getX(i) + Math.sin(now * 2 + i) * dt * 0.5); } a.needsUpdate = true; }

    // camera: a slow drift, leaning towards whoever is speaking
    const aspect = W / H, k = snap ? 1 : 1 - Math.pow(0.08, dt);
    if (name === 'town' && h.stage) { // in front of the dancers, swaying a little
      const n = cnt - 1, far = 8.6 + Math.min(3, Math.ceil(n / 5)) * 1.7, a = Math.sin(now * 0.22) * 0.3; camAng = null;
      fitCam(Math.sin(a) * far, 3.6 + Math.min(1, n / 10) * 1.5, 1 + Math.cos(a) * far, 0, 2.3, -1 - Math.min(2.5, n * 0.25), aspect, snap ? 1 : 0.03);
    } else if (name === 'town' && h.orbit) { // setup screen: stand in the middle of the ring and turn once every 36 seconds, faces in view the whole way round
      const a = -now * Math.PI * 2 / (h.orbitSec || 53), rr0 = ringR + 4;
      const hh = h.orbitH || 4.6, pitch = (h.orbitTilt != null ? h.orbitTilt : 32) * Math.PI / 180; camPos.set(0, hh, 0); camLook.set(Math.sin(a) * 10, hh - Math.tan(pitch) * 10, Math.cos(a) * 10); camAng = null; // head height above the crowd, neck tipped down 32 degrees
    } else if (name === 'town') {
      const sw = wsw, d = wd, hgt = 3.6 + ringR * 0.8, sp = T.speaker && place[T.speaker], kk = snap ? 1 : 1 - Math.pow(0.1, dt);
      if (followOn && sp) { // close-up: the camera stands near the middle of the ring and swings round to face whoever is talking (everyone keeps facing the middle, so you see their face)
        const ta = Math.atan2(sp.x, sp.z), rs = Math.hypot(sp.x, sp.z);
        if (camAng === null || snap) camAng = ta;
        let da = ta - camAng; da = ((da + 3 * Math.PI) % (2 * Math.PI)) - Math.PI; // shortest way round
        camAng += da * (snap ? 1 : 1 - Math.pow(0.12, dt));
        const rc = rs - 7; // 7 units from the speaker; on small rings that is past the middle, so the camera circles inside the ring as speakers change
        fitCam(Math.sin(camAng) * rc, 4.0, Math.cos(camAng) * rc, Math.sin(camAng) * rs, 1.5, Math.cos(camAng) * rs, aspect, snap ? 1 : 0.5);
      } else {
        camAng = null; let lx = 0, lz = -0.4; if (sp && sp.alive) { lx = sp.x * 0.3; lz = sp.z * 0.3 - 0.4; }
        fitCam(Math.sin(sw) * d + lx * 0.5, hgt, Math.cos(sw) * d, lx, 2.5, lz - 1, aspect, kk);
      }
    } else if (h.film) { const c = h.film.cam(name, S.cam, n => figs[n] && figs[n].g.visible ? { x: figs[n].g.position.x, z: figs[n].g.position.z, yaw: figs[n].yaw || 0, tall: figs[n].robot ? figs[n].robot.tall : 1 } : null); camPos.set(c[0], c[1], c[2]); camLook.set(c[3], c[4], c[5]);
    } else { const c = S.cam, sw = Math.sin(now * 0.25) * 0.35; fitCam(c[0] + sw, c[1], c[2], c[3], c[4], c[5], aspect, k); }
    camera.position.copy(camPos); camera.lookAt(camLook);
    sun.target.position.set(0, 0, 0);
    { const sp = name === 'town' && T.inner && place[T.inner.who]; innerLight(T, !!sp, sp, dt); }
    renderer.shadowMap.autoUpdate = false; if (snap || api.film || h.film || ++shTick >= (quality > 1 ? 4 : 2)) { shTick = 0; renderer.shadowMap.needsUpdate = true; } // shadows every second frame: half the work, nobody can tell
    renderer.render(scene, camera);
    return true;
  }
  function show(on) { if (canvas) canvas.style.display = on ? 'block' : 'none'; }
  const api = { init, frame, show, lost: false, follow: true, get quality() { return quality; }, get close() { return followOn; } };
  window.Town3D = api;
})();
