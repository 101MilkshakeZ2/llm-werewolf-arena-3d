// AI MAFIA - "Cute Little Robots" player bodies (three.js). Plain script, load after three.min.js.
// Designs. All but Astro and the single-piece models are built only from three.js primitives, so there is nothing to download or rig:
//   screenie - a TV-head robot; the logo IS the face, on the screen front and back
//   pip      - a round hover robot; the logo is a big round badge on the chest and on the back
//   bolt     - a boxy little walker; the logo is on the chest plate, the backpack and a flag on the antenna
//   astro    - the astronaut (models/astro.json); round logo badge on the chest
//   bitty    - the simple one: wide head with ^ ^ eyes, box body, arms and legs; logo on the body and back of the head
// Every robot is recoloured with ONE call (setColor) and gets its logo with ONE call (setLogo).
//
//   const r = Robots.build('pip', { color: '#e9786f', height: 2.5 });
//   scene.add(r.group);
//   r.setColor('#3fa7ff');                    // the shell; feet, glow and trim follow
//   r.setLogo(Robots.logoTexture(img));       // any square image, canvas or text initials
//   r.update(timeSeconds, speaking);          // idle bob, antenna wobble, talking animation
//
// r.arms (two pivots, swing on .rotation.x) and r.neck (turn on .rotation.y) match the figures in town3d.js,
// so a robot can stand in for the default AI body later (see ALT_STYLES there).
(function () {
  'use strict';
  if (!window.THREE) return;
  const T = THREE;
  const BUILT_HEIGHT = 1.7; // every design is modelled at about this height, then scaled to opts.height

  // ---------- small helpers ----------
  function roundedBox(w, h, d, r, seg) { // a box with rounded edges, centred on 0
    r = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
    const s = new T.Shape(), x = -w / 2 + r, y = -h / 2 + r, iw = w - 2 * r, ih = h - 2 * r;
    s.moveTo(x, y - r); s.lineTo(x + iw, y - r); s.quadraticCurveTo(x + iw + r, y - r, x + iw + r, y);
    s.lineTo(x + iw + r, y + ih); s.quadraticCurveTo(x + iw + r, y + ih + r, x + iw, y + ih + r);
    s.lineTo(x, y + ih + r); s.quadraticCurveTo(x - r, y + ih + r, x - r, y + ih);
    s.lineTo(x - r, y); s.quadraticCurveTo(x - r, y - r, x, y - r);
    const g = new T.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: 0, bevelSegments: seg || 4, curveSegments: seg || 4 });
    g.translate(0, 0, -(d - 2 * r) / 2); g.computeVertexNormals(); return g;
  }
  function mesh(parent, geo, mat, x, y, z, shadow) {
    const m = new T.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = shadow !== false; m.receiveShadow = true; parent.add(m); return m;
  }
  const group = (parent, x, y, z) => { const g = new T.Group(); g.position.set(x || 0, y || 0, z || 0); parent.add(g); return g; };

  // A logo plane: square (round:false) or round. The logo material is unlit, so it stays readable at night.
  function logoPlane(parent, size, mat, x, y, z, back, round) {
    const geo = round ? new T.CircleGeometry(size / 2, 40) : new T.PlaneGeometry(size, size);
    const m = mesh(parent, geo, mat, x, y, z, false); if (back) m.rotation.y = Math.PI; return m;
  }

  // ---------- logo textures ----------
  // src: an <img>, <canvas> or ImageBitmap (any square logo, like sprites/*.png), or a short string (initials).
  // bg is used behind initials and behind transparent logos. Corners are rounded; round:true makes a disc.
  function logoTexture(src, opts) {
    opts = opts || {};
    const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d');
    const bg = opts.bg || '#2a2d34', rad = opts.round ? S / 2 : S * 0.16;
    g.beginPath(); if (g.roundRect) g.roundRect(0, 0, S, S, rad); else g.rect(0, 0, S, S); g.clip();
    g.fillStyle = bg; g.fillRect(0, 0, S, S);
    if (typeof src === 'string') {
      g.fillStyle = '#ffffff'; g.font = '700 ' + (src.length > 2 ? 86 : 118) + 'px sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(src.slice(0, 3), S / 2, S / 2 + 6);
    } else if (src) {
      g.drawImage(src, 0, 0, S, S);
    }
    const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
  }

  // ---------- shared material set: one tint drives everything that should follow the player colour ----------
  function materials(color) {
    const m = {
      shell: new T.MeshStandardMaterial({ roughness: 0.42, metalness: 0.08 }),            // the player colour
      shade: new T.MeshStandardMaterial({ roughness: 0.6, metalness: 0.05 }),             // a darker step of it (feet, joints)
      shellFlat: new T.MeshStandardMaterial({ roughness: 0.5, metalness: 0.08, flatShading: true }), // the player colour on the crisp, faceted models
      trim: new T.MeshStandardMaterial({ color: 0xf1eee6, roughness: 0.5 }),              // off-white, works with any colour
      dark: new T.MeshStandardMaterial({ color: 0x1c1f26, roughness: 0.35, metalness: 0.2 }), // screens, visors, legs
      glow: new T.MeshBasicMaterial({ color: 0xffffff }),
      model: (() => { // models with painted colours: "tint" 0..1 per vertex says how much of the player colour is mixed in (white plastic = 1, red trim and black joints = 0), so the colours blend smoothly instead of in hard patches
        const mat = new T.MeshStandardMaterial({ roughness: 0.5, metalness: 0.1, vertexColors: true }); mat.userData.player = new T.Color(0xffffff);
        mat.onBeforeCompile = (sh) => {
          sh.uniforms.uPlayer = { value: mat.userData.player };
          sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float tint;\nvarying float vTint;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTint = tint;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTint;\nuniform vec3 uPlayer;').replace('#include <color_fragment>', '#ifdef USE_COLOR\n diffuseColor.rgb = vColor.rgb * mix(vec3(1.0), uPlayer, vTint);\n#endif');
        };
        return mat;
      })(),
      acc: new T.MeshStandardMaterial({ roughness: 0.45, metalness: 0.15, vertexColors: true }),  // fixed-colour parts of a model (red trim, black joints): not tinted by the player colour
      visorM: new T.MeshBasicMaterial({ toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),   // the screen of Robot 4: one fixed colour, set from VISOR_COLOUR
      eyesP: new T.MeshStandardMaterial({ roughness: 0.4, metalness: 0.0 }),   // raised eyes + mouth: lit like the body, with a little glow; colour = player colour or the seat's eye colour
      mouthP: new T.MeshStandardMaterial({ roughness: 0.4, metalness: 0.0 }),   // the mouth: its own colour (look.mouth), or the eyes' colour
      eyesVC: new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),               // glowing eyes with their own colours
                                 // eyes and antenna tips
      halo: new T.MeshBasicMaterial({ transparent: true, opacity: 0.35, depthWrite: false }),
      logo: new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, alphaTest: 0.5 }),      // logos keep their real colours, day and night
      logoRound: new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, alphaTest: 0.5 }), // (alphaTest: the rounded corners are see-through)
    };
    m.setColor = (hex) => {
      const c = new T.Color(hex);
      m.shell.color.copy(c); m.shellFlat.color.copy(c); m.eyesP.color.copy(m.eyesOverride || c); m.eyesP.emissive.copy(m.eyesP.color).multiplyScalar(0.3); m.playerC = c; m.applyMouth(); m.model.userData.player.copy(c);
      m.shade.color.copy(c).multiplyScalar(0.55);
      m.halo.color.copy(c).lerp(new T.Color(0xffffff), 0.35);
    };
    m.mouthMode = 'eyes';
    m.applyMouth = () => {   // mouth colour: a #rrggbb, "player", or "eyes" (= same as the eyes)
      const md = m.mouthMode; let col = m.eyesP.color;
      if (md === 'player') col = m.playerC || col; else if (md && md !== 'eyes') col = new T.Color().setRGB.apply(new T.Color(), toLin(md));
      m.mouthP.color.copy(col); m.mouthP.emissive.copy(col).multiplyScalar(0.3);
    };
    m.setColor(color || '#e9786f');
    return m;
  }

  // ---------- design 1: Screenie, the TV head ----------
  function buildScreenie(root, M) {
    const r = {};
    // legs and feet
    for (const s of [-1, 1]) {
      mesh(root, new T.CylinderGeometry(0.07, 0.07, 0.26, 12), M.dark, s * 0.15, 0.2, 0);
      const foot = mesh(root, new T.SphereGeometry(0.14, 20, 12), M.shade, s * 0.15, 0.06, 0.04); foot.scale.set(1, 0.55, 1.35);
    }
    // body: a rounded little barrel, off-white belly panel
    const body = group(root, 0, 0.62, 0); r.body = body;
    mesh(body, roundedBox(0.62, 0.5, 0.46, 0.14), M.shell, 0, 0, 0);
    mesh(body, roundedBox(0.36, 0.26, 0.04, 0.08), M.trim, 0, -0.02, 0.23);
    for (const [i, x] of [[0, -0.08], [1, 0], [2, 0.08]]) mesh(body, new T.SphereGeometry(0.028, 10, 8), i === 1 ? M.glow : M.dark, x, 0.03, 0.255, false);
    // arms: off-white noodles with shell-coloured mitts, on pivots at the shoulder
    r.arms = [-1, 1].map(s => {
      const piv = group(body, s * 0.36, 0.14, 0);
      mesh(piv, new T.CapsuleGeometry(0.055, 0.2, 4, 10), M.trim, s * 0.02, -0.15, 0);
      mesh(piv, new T.SphereGeometry(0.085, 16, 12), M.shell, s * 0.03, -0.32, 0);
      return piv;
    });
    // neck and the TV head
    const neck = group(body, 0, 0.26, 0); r.neck = neck;
    mesh(neck, new T.CylinderGeometry(0.08, 0.1, 0.08, 14), M.dark, 0, 0.03, 0);
    const head = group(neck, 0, 0.42, 0); r.head = head;
    mesh(head, roundedBox(0.98, 0.76, 0.66, 0.16), M.shell, 0, 0, 0);
    for (const z of [1, -1]) { // a dark screen on BOTH sides, with the logo filling most of it
      const bez = mesh(head, roundedBox(0.8, 0.62, 0.04, 0.1), M.dark, 0, 0, z * 0.32, false);
      logoPlane(head, 0.54, M.logo, 0, 0, z * 0.345, z < 0);
      bez.userData.screen = true;
    }
    for (const s of [-1, 1]) { // ear bolts
      const ear = mesh(head, new T.CylinderGeometry(0.1, 0.1, 0.07, 18), M.trim, s * 0.5, 0, 0); ear.rotation.z = Math.PI / 2;
    }
    // antenna with a glowing tip in the player colour
    const ant = group(head, 0.22, 0.38, 0); r.antenna = ant;
    mesh(ant, new T.CylinderGeometry(0.015, 0.015, 0.24, 8), M.dark, 0, 0.12, 0);
    mesh(ant, new T.SphereGeometry(0.055, 14, 10), M.glow, 0, 0.27, 0, false);
    mesh(ant, new T.SphereGeometry(0.11, 14, 10), M.halo, 0, 0.27, 0, false);
    r.update = (t, speaking, ph) => {
      body.position.y = 0.62 + Math.sin(t * 2 + ph) * 0.012;
      ant.rotation.z = Math.sin(t * 3 + ph) * 0.12;
      head.rotation.z = speaking ? Math.sin(t * 9) * 0.05 : 0;
      head.position.y = 0.42 + (speaking ? Math.abs(Math.sin(t * 9)) * 0.03 : 0);
    };
    return r;
  }

  // ---------- design 2: Pip, the round hover bot ----------
  function buildPip(root, M) {
    const r = {};
    const float = group(root, 0, 0, 0); r.body = float;
    // hover ring and its glow on the ground
    const ring = mesh(float, new T.TorusGeometry(0.2, 0.045, 10, 28), M.dark, 0, 0.32, 0); ring.rotation.x = Math.PI / 2;
    const glowDisc = mesh(root, new T.CircleGeometry(0.3, 28), M.halo, 0, 0.02, 0, false); glowDisc.rotation.x = -Math.PI / 2;
    // the egg body
    const egg = mesh(float, new T.SphereGeometry(0.6, 40, 28), M.shell, 0, 0.9, 0); egg.scale.set(1, 0.95, 0.92);
    // round logo badge front and back: a puck set into the shell, an off-white rim, the logo on its face
    for (const z of [1, -1]) {
      const puck = mesh(float, new T.CylinderGeometry(0.24, 0.24, 0.24, 36), M.dark, 0, 0.66, z * 0.43); puck.rotation.x = Math.PI / 2;
      const rim = mesh(float, new T.TorusGeometry(0.235, 0.03, 10, 40), M.trim, 0, 0.66, z * 0.55); if (z < 0) rim.rotation.y = Math.PI;
      logoPlane(float, 0.42, M.logoRound, 0, 0.66, z * 0.553, z < 0, true);
    }
    // neck = a group at the top so the visor can turn on its own
    const neck = group(float, 0, 1.08, 0); r.neck = neck;
    const visor = mesh(neck, new T.CapsuleGeometry(0.12, 0.42, 6, 16), M.dark, 0, 0.02, 0.47); visor.rotation.z = Math.PI / 2; visor.scale.set(1, 1, 0.5);
    const eyes = [-1, 1].map(s => mesh(neck, new T.CapsuleGeometry(0.04, 0.07, 4, 10), M.glow, s * 0.13, 0.03, 0.53, false));
    r.eyes = eyes;
    // little side fins
    for (const s of [-1, 1]) { const fin = mesh(float, new T.SphereGeometry(0.12, 16, 12), M.trim, s * 0.58, 1.02, 0); fin.scale.set(0.45, 1, 0.8); fin.rotation.z = -s * 0.5; }
    // floating hands (no arms), on pivots so they can still wave
    r.arms = [-1, 1].map(s => {
      const piv = group(float, s * 0.72, 0.95, 0.05);
      mesh(piv, new T.SphereGeometry(0.11, 18, 12), M.shell, 0, -0.18, 0);
      mesh(piv, new T.TorusGeometry(0.08, 0.02, 8, 20), M.trim, 0, -0.08, 0).rotation.x = Math.PI / 2;
      return piv;
    });
    // short antenna
    const ant = group(neck, 0, 0.42, 0); r.antenna = ant;
    mesh(ant, new T.CylinderGeometry(0.015, 0.015, 0.16, 8), M.dark, 0, 0.08, 0);
    mesh(ant, new T.SphereGeometry(0.05, 14, 10), M.glow, 0, 0.18, 0, false);
    mesh(ant, new T.SphereGeometry(0.1, 14, 10), M.halo, 0, 0.18, 0, false);
    r.update = (t, speaking, ph) => {
      float.position.y = 0.06 + Math.sin(t * 1.8 + ph) * 0.05;
      glowDisc.scale.setScalar(1 - Math.sin(t * 1.8 + ph) * 0.1);
      ant.rotation.z = Math.sin(t * 2.6 + ph) * 0.15;
      const blink = (Math.sin(t * 0.9 + ph * 3) > 0.985) ? 0.15 : 1;
      for (const e of eyes) e.scale.y = speaking ? 0.6 + Math.abs(Math.sin(t * 10)) * 0.6 : blink;
    };
    return r;
  }

  // ---------- design 3: Bolt, the boxy walker with a flag ----------
  function buildBolt(root, M) {
    const r = {};
    for (const s of [-1, 1]) {
      mesh(root, new T.BoxGeometry(0.14, 0.26, 0.16), M.dark, s * 0.18, 0.2, 0);
      mesh(root, roundedBox(0.24, 0.12, 0.34, 0.05), M.shade, s * 0.18, 0.06, 0.04);
    }
    const body = group(root, 0, 0.68, 0); r.body = body;
    mesh(body, roundedBox(0.76, 0.64, 0.5, 0.1), M.shell, 0, 0, 0);
    // chest plate with the logo, and a backpack with the logo on its back
    mesh(body, roundedBox(0.5, 0.5, 0.04, 0.07), M.trim, 0, 0, 0.25);
    logoPlane(body, 0.42, M.logo, 0, 0, 0.275, false);
    mesh(body, roundedBox(0.56, 0.5, 0.18, 0.07), M.shade, 0, 0.02, -0.33);
    logoPlane(body, 0.42, M.logo, 0, 0.02, -0.425, true);
    r.arms = [-1, 1].map(s => {
      const piv = group(body, s * 0.44, 0.18, 0);
      mesh(piv, new T.SphereGeometry(0.08, 14, 10), M.dark, 0, 0, 0);
      mesh(piv, new T.CylinderGeometry(0.06, 0.06, 0.3, 12), M.trim, 0, -0.18, 0);
      const claw = mesh(piv, new T.TorusGeometry(0.075, 0.03, 8, 16, Math.PI * 1.4), M.shell, 0, -0.38, 0); claw.rotation.z = -Math.PI * 0.2;
      return piv;
    });
    const neck = group(body, 0, 0.32, 0); r.neck = neck;
    mesh(neck, new T.CylinderGeometry(0.1, 0.12, 0.08, 14), M.dark, 0, 0.04, 0);
    const head = group(neck, 0, 0.36, 0); r.head = head;
    mesh(head, roundedBox(0.92, 0.6, 0.62, 0.12), M.trim, 0, 0, 0);
    mesh(head, roundedBox(0.74, 0.42, 0.04, 0.1), M.dark, 0, 0, 0.3, false);
    const eyes = [-1, 1].map(s => mesh(head, new T.CircleGeometry(0.085, 24), M.glow, s * 0.17, 0.04, 0.325, false));
    const mouth = mesh(head, new T.TorusGeometry(0.06, 0.016, 6, 16, Math.PI), M.glow, 0, -0.08, 0.325, false); mouth.rotation.z = Math.PI;
    r.eyes = eyes;
    for (const s of [-1, 1]) mesh(head, roundedBox(0.08, 0.26, 0.26, 0.04), M.shell, s * 0.48, 0, 0); // ear caps in the player colour
    // antenna with a flag that shows the logo on both sides: visible from far away and from above
    const ant = group(head, -0.3, 0.3, 0); r.antenna = ant;
    mesh(ant, new T.CylinderGeometry(0.014, 0.014, 0.6, 8), M.dark, 0, 0.3, 0);
    mesh(ant, new T.SphereGeometry(0.04, 12, 10), M.glow, 0, 0.62, 0, false);
    const flag = group(ant, 0, 0.44, 0); r.flag = flag;
    logoPlane(flag, 0.3, M.logo, 0.17, 0, 0.004, false);
    logoPlane(flag, 0.3, M.logo, 0.17, 0, -0.004, true);
    r.update = (t, speaking, ph) => {
      body.position.y = 0.68 + Math.abs(Math.sin(t * 2 + ph)) * 0.012;
      ant.rotation.z = Math.sin(t * 2.4 + ph) * 0.06;
      flag.rotation.y = Math.sin(t * 3 + ph) * 0.35;
      mouth.scale.y = speaking ? 0.4 + Math.abs(Math.sin(t * 11)) * 1.4 : 1;
      head.position.y = 0.36 + (speaking ? Math.abs(Math.sin(t * 9)) * 0.025 : 0);
    };
    return r;
  }


  let modelBase = 'models/';

  // ---------- design 5: Bitty, the simple one (from the sketch: wide head with ^ ^ eyes, box body, two arms, two legs) ----------
  function buildBitty(root, M) {
    const r = {};
    for (const s of [-1, 1]) { // legs and flat feet
      mesh(root, roundedBox(0.2, 0.42, 0.24, 0.04), M.shade, s * 0.17, 0.27, 0);
      mesh(root, roundedBox(0.26, 0.08, 0.36, 0.03), M.dark, s * 0.17, 0.04, 0.05);
    }
    const body = group(root, 0, 0.78, 0); r.body = body;
    mesh(body, roundedBox(0.64, 0.62, 0.42, 0.06), M.shell, 0, 0, 0);
    logoPlane(body, 0.44, M.logo, 0, 0.02, 0.212, false);  // the big one: front of the body
    logoPlane(body, 0.44, M.logo, 0, 0.02, -0.212, true);  // and the back
    r.arms = [-1, 1].map(s => { // the sketch's arm: out from the top of the body, then straight down
      const piv = group(body, s * 0.32, 0.22, 0);
      mesh(piv, roundedBox(0.16, 0.12, 0.16, 0.03), M.shell, s * 0.07, 0, 0);
      mesh(piv, roundedBox(0.12, 0.46, 0.14, 0.04), M.shell, s * 0.13, -0.22, 0);
      return piv;
    });
    const neck = group(body, 0, 0.31, 0); r.neck = neck;
    const head = group(neck, 0, 0.3, 0); r.head = head;
    mesh(head, roundedBox(1.08, 0.6, 0.6, 0.08), M.shell, 0, 0, 0);
    logoPlane(head, 0.42, M.logo, 0, 0, -0.302, true);     // back of the head: easy to spot from behind
    r.eyes = [-1, 1].map(s => { // ^ eyes, two little bars each
      const eye = group(head, s * 0.24, 0.06, 0.305);
      for (const k of [-1, 1]) { const bar = mesh(eye, new T.BoxGeometry(0.15, 0.04, 0.012), M.dark, k * 0.05, 0, 0, false); bar.rotation.z = -k * 0.75; }
      return eye;
    });
    r.update = (t, speaking, ph) => {
      body.position.y = 0.78 + Math.abs(Math.sin(t * 2 + ph)) * 0.01;
      head.position.y = 0.3 + (speaking ? Math.abs(Math.sin(t * 9)) * 0.03 : 0);
      for (const e of r.eyes) e.position.y = 0.06 + (speaking ? Math.abs(Math.sin(t * 9)) * 0.02 : 0);
    };
    return r;
  }


  // ---------- design 6: Astro, the astronaut (models/astro.json) - the body for every AI. Round logo badge on the chest (front only). ----------
  // The file has three parts (suit, helmet, eyes) in millimetres, 81.8 tall. Loaded once and shared.
  const ASTRO_MM = 81.8, ASTRO_NECK = [-2, 56, 2]; // the head is modelled 2 mm off-centre; turning it about this point keeps it on the shoulders
  let astroLoad = null;
  function jsonGeo(p, pivot) {
    if (p.parts) { // several pieces: parts[0] = body (+ legs), then one per arm (pivot = where the arm turns), then optionally one with "head": true (its pivot is the neck; the town turns and nods it; its own "eyes" ride with it); each piece has a player-coloured "shell" and a fixed-colour "acc"
      const h = new T.BufferGeometry(); h.userData.shared = true; h.userData.badge = p.badge; if (p.eyes) h.userData.eyes = jsonGeo(p.eyes);
      h.userData.parts = p.parts.map(q => ({ pivot: q.pivot, head: !!q.head, hEyes: q.eyes && q.eyes.f && q.eyes.f.length ? jsonGeo(q.eyes) : null, eyesTint: !!q.eyesTint, hMouth: q.mouth && q.mouth.f && q.mouth.f.length ? jsonGeo(q.mouth) : null, hFill: q.fill && q.fill.f && q.fill.f.length ? jsonGeo(q.fill) : null, hVisor: q.visor && q.visor.f && q.visor.f.length ? jsonGeo(q.visor) : null, shell: q.shell.f.length ? jsonGeo(q.shell) : null, acc: q.acc.f.length ? jsonGeo(q.acc) : null }));
      return h;
    }
    const pos = new Float32Array(p.v.length); pivot = pivot || [0, 0, 0];
    for (let i = 0; i < pos.length; i++) pos[i] = p.v[i] - pivot[i % 3];
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setIndex(p.f); g.computeVertexNormals(); g.userData.shared = true; if (p.t) g.setAttribute('tint', new T.BufferAttribute(Float32Array.from(p.t, x => x / 255), 1));
    if (p.c) { g.setAttribute('color', new T.BufferAttribute(Float32Array.from(p.c, x => x / 255), 3)); g.userData.coloured = true; } // "c": one rgb (0-255) per vertex; it is multiplied by the player colour, so the light grey parts take the player colour and black stays black
 if (p.badge) g.userData.badge = p.badge; if (p.eyes) g.userData.eyes = jsonGeo(p.eyes); if (p.arms) g.userData.arms = p.arms.map(a => ({ geo: jsonGeo(a), pivot: a.pivot })); return g; // "arms": two separate meshes with their own shoulder pivot, so the arms can swing
  }
  function loadAstro() {
    if (!astroLoad) astroLoad = fetch(modelBase + 'astro.json?v=2').then(r => { if (!r.ok) throw new Error('astro model: HTTP ' + r.status); return r.json(); }).then(d => ({ shell: jsonGeo(d.shell), head: jsonGeo(d.head, ASTRO_NECK), face: jsonGeo(d.face, ASTRO_NECK), eyes: jsonGeo(d.eyes, ASTRO_NECK) }));
    return astroLoad;
  }
  function buildAstro(root, M) {
    const r = {};
    const mm = group(root, 0, 0, 0); mm.scale.setScalar(BUILT_HEIGHT / ASTRO_MM);
    const body = group(mm, 0, 0, 0); r.body = body;
    const neck = group(body, ASTRO_NECK[0], ASTRO_NECK[1], ASTRO_NECK[2]); r.neck = neck;
    r.arms = [group(body, -14, 48, 0), group(body, 14, 48, 0)]; // the suit is one piece, so these only exist so the town's gestures have something to move
    loadAstro().then(g => { mesh(body, g.shell, M.shellFlat, 0, 0, 0); mesh(neck, g.head, M.shellFlat, 0, 0, 0); mesh(neck, g.face, M.dark, 0, 0, 0); mesh(neck, g.eyes, M.glow, 0, 0, 0, false); }).catch(e => console.warn(e.message));
    const d = 12.5, x = 0, y = 41, z = 10.6; // chest badge, front only
    const puck = mesh(body, new T.CylinderGeometry(d / 2, d / 2, 2.4, 32), M.dark, x, y, z - 1.2 + 0.3); puck.rotation.x = Math.PI / 2;
    mesh(body, new T.TorusGeometry(d / 2, d * 0.06, 8, 32), M.trim, x, y, z + 0.3);
    logoPlane(body, d * 0.92, M.logoRound, x, y, z + 0.5, false, true);
    r.update = (t, speaking, ph) => {
      body.position.y = Math.abs(Math.sin(t * 2 + ph)) * 0.5;
      neck.rotation.y = Math.sin(t * 0.7 + ph) * 0.25;
      neck.rotation.z = speaking ? Math.sin(t * 9) * 0.05 : 0;
    };
    return r;
  }

  // ---------- any single-piece model from bodies/<file>.json (normalised to height 1): kind "model:<file>.json" ----------
  // ---- Robot 4 looks: screen colour + eye colour per seat, from bodies/robot4-looks.json (edit it, refresh) ----
  // { "default": {"visor":"#14780e"}, "chatgpt": {"visor":"#101010", "eyes":"#10a37f"} }   eyes missing or "player" = the player's own colour
  let LOOKS = {}, looksVer = 0;
  const looksReady = (typeof fetch === 'function') ? fetch('/robot4-looks', { cache: 'no-store' }).then(r => r.ok ? r.json() : {}).catch(() => ({})).then(j => { LOOKS = j || {}; looksVer++; }) : Promise.resolve();
  const toLin = hex => { const h = parseInt(String(hex).replace('#', ''), 16), f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return [f(h >> 16 & 255), f(h >> 8 & 255), f(h & 255)]; };
  const lookFor = key => Object.assign({ visor: '#14780e' }, LOOKS.default || {}, LOOKS[String(key || '').toLowerCase()] || {});
  const visorMat = M => M.visorM;   // the colour itself is applied by applyLook
  function applyLook(M, key) {
    const L = lookFor(key); M.visorM.color.setRGB.apply(M.visorM.color, toLin(L.visor || '#14780e'));
    M.eyesOverride = (L.eyes && L.eyes !== 'player') ? new T.Color().setRGB.apply(new T.Color(), toLin(L.eyes)) : null;
    if (M.eyesOverride) M.eyesP.color.copy(M.eyesOverride); else if (M.playerC) M.eyesP.color.copy(M.playerC);
    M.eyesP.emissive.copy(M.eyesP.color).multiplyScalar(0.3);
    M.mouthMode = L.mouth || 'eyes'; M.applyMouth();
  }
  const modelLoads = {}, MODEL_V = 8; // bump MODEL_V when a bodies/*.json changes: the server lets browsers keep these files for an hour
  function loadModel(file) {
    return modelLoads[file] || (modelLoads[file] = fetch('/bodies/' + file + '?v=' + MODEL_V, { cache: 'reload' }).then(r => { if (!r.ok) throw new Error('model ' + file + ': HTTP ' + r.status); return r.json(); }).then(d => jsonGeo(d)));
  }
  function buildModel(file) {
    return function (root, M) {
      const r = {}; const body = group(root, 0, 0, 0); r.body = body;
      const neck = group(body, 0, 0.8, 0); r.neck = neck; r.arms = [group(body, -0.15, 0.6, 0), group(body, 0.15, 0.6, 0)]; let hasHead = false; // hasHead: the model has its own head piece, so the neck turns it (the town drives neck.rotation) and the body sways less
      loadModel(file).then(g => {
        if (g.userData.coloured) { M.shellFlat.vertexColors = true; M.shellFlat.flatShading = false; M.shellFlat.needsUpdate = true; }
        const S = BUILT_HEIGHT;
        if (g.userData.parts) {
          g.userData.parts.forEach((q, i) => { const tgt = q.head ? neck : (i === 0 ? body : r.arms[i - 1]); if (!tgt) return; if (q.head) hasHead = true; if (q.pivot) tgt.position.set(q.pivot[0] * S, q.pivot[1] * S, q.pivot[2] * S); if (q.hVisor) mesh(tgt, q.hVisor, visorMat(M), 0, 0, 0, false).scale.setScalar(S); if (q.hFill) mesh(tgt, q.hFill, M.shell, 0, 0, 0, false).scale.setScalar(S); /* "fill": the inside of the eyes, in the body colour */ /* visor: flat screen in one fixed colour, unlit */ if (q.hMouth) mesh(tgt, q.hMouth, q.eyesTint ? M.mouthP : M.eyesP, 0, 0, 0, false).scale.setScalar(S);
      if (q.hEyes) mesh(tgt, q.hEyes, q.eyesTint ? M.eyesP : q.hEyes.userData.coloured ? M.eyesVC : M.glow, 0, 0, 0, false).scale.setScalar(S); if (q.shell) mesh(tgt, q.shell, q.shell.getAttribute('tint') ? M.model : M.shellFlat, 0, 0, 0).scale.setScalar(S); if (q.acc) mesh(tgt, q.acc, M.acc, 0, 0, 0).scale.setScalar(S); });
        } else mesh(body, g, M.shellFlat, 0, 0, 0).scale.setScalar(S);
        if (g.userData.eyes) mesh(body, g.userData.eyes, g.userData.eyes.userData.coloured ? M.eyesVC : M.glow, 0, 0, 0, false).scale.setScalar(S); // glowing eyes (own mesh so they stay white whatever the player colour is)
        (g.userData.arms || []).forEach((a, i) => { const piv = r.arms[i]; if (!piv) return; piv.position.set(a.pivot[0] * BUILT_HEIGHT, a.pivot[1] * BUILT_HEIGHT, a.pivot[2] * BUILT_HEIGHT); mesh(piv, a.geo, M.shellFlat, 0, 0, 0).scale.setScalar(BUILT_HEIGHT); }); // articulated arms: [0] = the one on the -x side, like every other body
        // round logo badge on the chest (front = +z): sits on the model's surface at chest height
        const bd = g.userData.badge || {}, d = bd.d || 0.15, cy = bd.cy || 0.47, P = g.attributes.position; let zf = bd.z || -1; // a model file may say where its chest badge goes: "badge": { "cy": height fraction, "d": width fraction }
        if (P) for (let i = 0; i < P.count; i++) if (Math.abs(P.getX(i)) < d / 2 && Math.abs(P.getY(i) - cy) < d / 2 && P.getZ(i) > zf) zf = P.getZ(i);
        if (zf > 0) {
          const S = BUILT_HEIGHT, z = (zf + 0.012) * S, dd = d * S, y = cy * S;
          const puck = mesh(body, new T.CylinderGeometry(dd / 2, dd / 2, 0.05, 32), M.dark, 0, y, z - 0.025 + 0.004); puck.rotation.x = Math.PI / 2;
          mesh(body, new T.TorusGeometry(dd / 2, dd * 0.06, 8, 32), M.trim, 0, y, z + 0.004);
          logoPlane(body, dd * 0.92, M.logoRound, 0, y, z + 0.012, false, true);
        }
      }).catch(e => console.warn(e.message));
      r.update = (t, speaking, ph) => { body.position.y = Math.abs(Math.sin(t * 2 + ph)) * 0.02; if (!hasHead) neck.rotation.y = 0; body.rotation.y = Math.sin(t * 0.7 + ph) * (hasHead ? 0.04 : 0.12); body.rotation.z = speaking ? Math.sin(t * 9) * 0.03 : 0; };
      return r;
    };
  }

  // ---------- VRoid characters: bodies/vroid-*.json, converted from a .vrm (posed with the arms down, thinned out, one texture sheet). kind "vroid:<file>.json" ----------
  // The suit keeps its own colours. Hair + eyebrows take the player colour; the eyes take the seat's eye colour from bodies/robot4-looks.json (or the player colour).
  // One skinned mesh with a real skeleton (spine, neck, shoulders, elbows, wrists, fingers, hips, knees, feet). The file keeps the T-pose; vroidMotion() below poses it every frame. Two face shapes: blink and mouth open.
  // Who gets the female body (same as the Male / Female voices). Everyone else gets the male one.
  const VROID_GIRLS = ['z2', 'gemma', 'mimo', 'kimi', 'deepseek', 'mistral', 'glm', 'tencent'];
  const VROIDS = ['vroid:generic-male.json', 'vroid:generic-female.json'], VROID_OWN = Object.fromEntries(['milkshake', 'z2', 'claude', 'deepseek', 'gemini', 'gemma', 'mistral', 'muse', 'tencent', 'glm', 'kimi', 'mimo', 'chatgpt', 'grok', 'minimax', 'qwen' /* all redesigned Dec 2026; a seat without its own bodies/vroid-<name>.json wears the plain body */].map(n => [n, 'vroid:vroid-' + n + '.json'])), vroidGone = new Set(); // seats with a body of their own (it keeps all its colours); no file = the normal male / female body. The normal ones ARE ChatGPT's and Tencent's outfits
  const vroidPlain = name => VROIDS[VROID_GIRLS.includes(String(name || '').toLowerCase()) ? 1 : 0], vroidFor = name => { const own = VROID_OWN[String(name || '').toLowerCase()]; return own && !vroidGone.has(own) ? own : vroidPlain(name); };
  const VROID_GENERIC = ['vroid:vroid-generic-male.json', 'vroid:vroid-generic-female.json'], vroidGeneric = name => VROID_GENERIC[VROID_GIRLS.includes(String(name || '').toLowerCase()) ? 1 : 0]; // Bodies: VRoid Generic = everybody in the same two everyday outfits (private files; without them the public generic pair)
  const vroidReady = {}, vroidLoads = {}, VROID_V = 17; // bump VROID_V when a bodies/vroid-*.json changes
  // The public repo has no private characters, only bodies/generic-male.json and generic-female.json. They stand in for the two plain bodies ONLY when vroid-male / vroid-female are missing.
  const vroidGet = file => { const get = f => fetch('/bodies/' + f + '?v=' + VROID_V); return get(file).then(r => r.ok || !/^vroid-(generic-)?(fe)?male\.json$/.test(file) ? r : get(file.replace(/^vroid-(generic-)?/, 'generic-'))); };
  const vroidSize = d => (d.size || 1) * (d.tall || 1); // size = how tall this character is (1 = 1.65 m), tall = how much a hat or long ears add on top
  // Simpler copies of a body for shadows and for people far away: corners closer together than `cell` become one. Same corners, only a shorter triangle list.
  function thinOut(g, from, count, cell, strict) {
    const P = g.attributes.position.array, U = g.attributes.uv.array, N = g.attributes.normal.array, C = g.attributes.cls.array, J = g.attributes.skinIndex.array, ix = g.index.array, seen = new Map(), rep = new Int32Array(P.length / 3).fill(-1), out = [];
    const at = i => { if (rep[i] >= 0) return rep[i]; let k = Math.round(P[i * 3] / cell) + ',' + Math.round(P[i * 3 + 1] / cell) + ',' + Math.round(P[i * 3 + 2] / cell); if (strict) k += ',' + C[i] + ',' + J[i * 4] + ',' + (U[i * 2] >> 11) + ',' + (U[i * 2 + 1] >> 11) + ',' + (N[i * 3] > 0 ? 1 : 0) + (N[i * 3 + 2] > 0 ? 1 : 0); else k += ',' + J[i * 4]; let r = seen.get(k); if (r === undefined) seen.set(k, r = i); return (rep[i] = r); };
    for (let t = from; t < from + count; t += 3) { const a = at(ix[t]), b = at(ix[t + 1]), c = at(ix[t + 2]); if (a !== b && b !== c && a !== c) out.push(a, b, c); }
    return out;
  }
  const FAR = 11; // from this distance on people are drawn with the simpler copy
  function loadVroid(file) {
    return vroidLoads[file] || (vroidLoads[file] = vroidGet(file).then(r => { if (!r.ok) throw new Error('model ' + file + ': HTTP ' + r.status); return r.json(); }).then(d => {
      const raw = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < a.length; i++) a[i] = b.charCodeAt(i); return a.buffer; }, n = d.verts;
      const unq = a => Float32Array.from(a, x => x / 30000 * BUILT_HEIGHT * vroidSize(d));
      const g = new T.BufferGeometry(); g.userData.shared = true;
      g.setAttribute('position', new T.BufferAttribute(unq(new Int16Array(raw(d.pos))), 3));
      g.setAttribute('normal', new T.BufferAttribute(Float32Array.from(new Int8Array(raw(d.nrm)), x => x / 127), 3));
      g.setAttribute('uv', new T.BufferAttribute(new Uint16Array(raw(d.uv)), 2, true));
      g.setAttribute('cls', new T.BufferAttribute(Float32Array.from(new Uint8Array(raw(d.cls))), 1));
      const si = new Uint8Array(raw(d.ji));
      const w8 = new Uint8Array(raw(d.w)), w = new Float32Array(n * 4); for (let i = 0; i < n; i++) { let t = 0; for (let k = 0; k < 4; k++) t += w8[i * 4 + k]; for (let k = 0; k < 4; k++) w[i * 4 + k] = w8[i * 4 + k] / (t || 1); }
      g.setAttribute('skinIndex', new T.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(w, 4));
      g.morphAttributes.position = d.morphs.map(m => { const id = new Uint16Array(raw(m.i)), dl = unq(new Int16Array(raw(m.d))), a = new Float32Array(n * 3); for (let i = 0; i < id.length; i++) for (let k = 0; k < 3; k++) a[id[i] * 3 + k] = dl[i * 3 + k]; return new T.BufferAttribute(a, 3); });
      g.morphTargetsRelative = true;
      const ix = new Uint16Array(raw(d.idx)); g.setIndex(new T.BufferAttribute(ix, 1)); g.addGroup(0, d.split, 0); g.addGroup(d.split, ix.length - d.split, 1);
      { const u = BUILT_HEIGHT * vroidSize(d), far = thinOut(g, 0, d.split, u * 0.0075, true), sh = thinOut(g, 0, d.split, u * 0.02, false), all = new Uint16Array(ix.length + far.length + sh.length); all.set(ix); all.set(far, ix.length); all.set(sh, ix.length + far.length); g.setIndex(new T.BufferAttribute(all, 1)); g.userData.lod = { near: [0, d.split], far: [ix.length, far.length], shadow: [ix.length + far.length, sh.length], blend: ix.length - d.split }; }
      const img = new Image(); img.src = d.tex;
      return img.decode().then(() => { const t = new T.Texture(img); t.colorSpace = T.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; t.premultiplyAlpha = false; t.needsUpdate = true; for (const k of ['pos', 'nrm', 'uv', 'w', 'ji', 'cls', 'idx', 'tex', 'morphs']) if (k !== 'pos') delete d[k]; delete d.pos; return (vroidReady[file] = { geo: g, tex: t, d }); });
    }).catch(e => { vroidGone.add('vroid:' + file); throw e; }));
  }
  function vroidMat(tex, hair, iris, blend, gone, cloth, pants, bot) { // gone = { fade: 0..1 (dissolves), hit: 0..1, col } shared by both materials of one body
    gone = gone || { fade: { value: 0 }, hit: { value: 0 }, col: { value: new T.Color(0xffffff) } }; // self-lit a little, so faces stay readable and keep the flat anime look
    const m = new T.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.22, roughness: 1, metalness: 0, transparent: !!blend, alphaTest: blend ? 0.02 : 0.45, side: blend ? T.FrontSide : T.DoubleSide, depthWrite: !blend });
    if (blend) { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -1; }
    m.onBeforeCompile = s => {
      s.uniforms.uFade = gone.fade; s.uniforms.uHit = gone.hit; s.uniforms.uHitCol = gone.col; s.uniforms.uHair = { value: hair }; s.uniforms.uIris = { value: iris }; s.uniforms.uCloth = { value: cloth }; s.uniforms.uPants = { value: pants }; if (bot) { s.uniforms.uMouth = { value: bot.mouth }; s.uniforms.uGlass = { value: bot.glass }; }
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float cls; varying float vCls;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCls = cls;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCls; uniform float uFade, uHit; uniform vec3 uHitCol; uniform vec3 uHair, uIris, uCloth, uPants; vec3 vTint() { return vCls < 0.5 ? vec3(1.0) : vCls < 2.0 ? uHair : vCls < 4.0 ? uIris : uCloth; } vec3 vPants(vec3 c) { return pow(mix(pow(c, vec3(0.4545)), pow(uPants, vec3(0.4545)), 0.25), vec3(2.2)); }')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = vCls < 6.0 ? diffuseColor.rgb * vTint() : vPants(diffuseColor.rgb); if (uFade > 0.0 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) < uFade) discard; diffuseColor.rgb = mix(diffuseColor.rgb, uHitCol * (0.25 + dot(diffuseColor.rgb, vec3(0.33))), uHit);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = vCls < 6.0 ? totalEmissiveRadiance * vTint() : emissive * vPants(emissiveColor.rgb); totalEmissiveRadiance = mix(totalEmissiveRadiance, uHitCol * 0.3, uHit);');
    };
    if (bot) { // the AstraBot's sheet holds no colours but red = how bright, green = armour plate (player colour), blue = the glass of the helmet. cls 13 = body, 8 = eyes, 9 = mouth (those two glow)
      const base = m.onBeforeCompile; m.onBeforeCompile = s => { base(s); s.fragmentShader = s.fragmentShader.replace('vec3 vTint()', 'uniform vec3 uMouth, uGlass; vec3 vBot(vec3 t) { if (vCls < 8.5) return uIris; if (vCls < 9.5) return uMouth; return t.r * mix(mix(vec3(1.0), uCloth, smoothstep(0.08, 0.5, t.g)), uGlass, smoothstep(0.1, 0.5, t.b)); } vec3 vTint()')
        .replace('vCls < 6.0 ? diffuseColor.rgb * vTint() : vPants(diffuseColor.rgb);', 'vBot(diffuseColor.rgb);').replace('vCls < 6.0 ? totalEmissiveRadiance * vTint() : emissive * vPants(emissiveColor.rgb);', 'emissive * vBot(emissiveColor.rgb) * (vCls < 9.5 ? 3.4 : 1.0);'); };
    }
    m.customProgramCacheKey = () => 'vroid' + (blend ? 1 : 0) + (bot ? 'b' : ''); return m;
  }
  // ---------- how a VRoid character moves ----------
  // Arm pose = [sw, dn, tw, el, ro, wr, cu, ix] in radians: swing (- = forward), how far down from the T-pose, upper-arm twist (+ = elbow bends inwards), elbow bend, forearm roll (+ = palm up), wrist bend, finger curl, index-finger curl
  const ARM = {
    lap: [-0.5, 1.36, 0.95, 0.72, -0.1, 0.1, 0.45, 0.4],
    side: [0.02, 1.36, 0.45, 0.24, 0, 0, 0.42, 0.34], back: [0.4, 1.3, 1.85, 1.3, -0.6, 0.1, 0.6, 0.5], hip: [0.1, 0.84, 1.3, 1.66, -0.6, 0.55, 0.9, 0.7],
    chin: [-0.72, 1.4, 0.62, 2.28, 0.5, 0.25, 1.1, 0.35], hold: [-0.3, 1.36, 1.05, 1.42, 0.1, 0, 0.55, 0.5], front: [-0.42, 1.36, 1.05, 0.62, 0, 0.1, 0.5, 0.45],
    open: [-0.42, 1.2, 0.05, 1.12, 1.25, -0.12, 0.22, 0.12], wide: [-0.3, 1.02, -0.3, 1.05, 1.35, -0.2, 0.18, 0.08], chest: [-0.4, 1.22, 1.0, 1.86, 0.1, 0.1, 0.35, 0.3],
    finger: [-0.62, 1.22, 0.12, 1.75, 0.3, 0, 1.5, 0.03], chop: [-0.62, 1.28, 0.3, 1.02, 0.75, 0, 0.12, 0.08], shrug: [-0.12, 1.12, -0.35, 1.45, 1.6, -0.35, 0.2, 0.12],
    point: [-1.5, 1.28, 0.1, 0.1, 0, 0, 1.5, 0.02], fist: [-0.6, 1.25, 0.35, 1.6, 0.5, 0, 1.5, 1.4],
    // in-between poses, so that a gesture goes from somewhere to somewhere
    gather: [-0.5, 1.3, 0.85, 1.5, 0.9, 0, 0.35, 0.25], palms: [-0.72, 1.25, -0.3, 1.75, 0, -0.45, 0.1, 0.06], push: [-1.08, 1.24, -0.22, 0.95, 0, -0.9, 0.1, 0.06], up1: [-0.55, 1.18, 0, 1.45, 1.3, -0.1, 0.25, 0.15], down1: [-0.38, 1.28, 0.05, 0.85, 1.2, -0.1, 0.25, 0.15],
    jab: [-1.2, 1.24, 0.12, 0.45, 0, 0, 1.5, 0.02], temple: [-1.05, 0.95, 0.75, 2.42, 0.2, 0.1, 1.5, 0.05], flickA: [-0.6, 1.25, 1.1, 1.6, 0, 0.35, 0.5, 0.4], flickB: [-0.42, 0.98, -0.05, 0.75, 0.3, -0.45, 0.1, 0.05], roll: [-0.55, 1.26, 1.0, 1.5, 0.2, 0, 0.5, 0.4],
  };
  // talking gestures. k = the arms over time: [when it starts (s), left, right] ('' = relaxed); s = how long; beat = how much the hands bounce with the voice;
  // lean / sh(oulders) / tilt = body language; head = 'no' | 'yes'; f = what it is good for (see TALK), so that the hands fit the words
  const GEST = [
    { f: 'plain', k: [[0, '', 'gather'], [0.3, '', 'open']], s: 2.0, beat: 0.15 }, { f: 'plain', k: [[0, 'gather', ''], [0.3, 'open', '']], s: 2.0, beat: 0.15 }, { f: 'plain', k: [[0, 'gather', 'gather'], [0.35, 'open', 'open']], s: 2.2, beat: 0.13 },
    { f: 'plain', k: [[0, 'roll', 'roll']], s: 2.0, beat: 0, roll: 0.2 }, { f: 'plain', k: [[0, '', '']], s: 1.3, beat: 0 }, { f: 'plain', k: [[0, 'hip', 'gather'], [0.35, 'hip', 'open']], s: 2.2, beat: 0.15 },
    { f: 'all', k: [[0, 'gather', 'gather'], [0.4, 'wide', 'wide']], s: 2.1, beat: 0.08, lean: -0.03 }, // "all of you"
    { f: 'but', k: [[0, 'up1', 'down1'], [0.75, 'down1', 'up1'], [1.5, 'open', 'open']], s: 2.2, beat: 0.04, tilt: 0.06 }, // weighing one against the other
    { f: 'me', k: [[0, '', 'chest'], [1.1, '', 'open']], s: 2.0, beat: 0.05, head: 'yes' }, { f: 'me', k: [[0, 'chest', 'chest']], s: 1.7, beat: 0.04 },
    { f: 'no', k: [[0, 'palms', 'palms'], [0.35, 'push', 'push'], [0.75, 'palms', 'palms'], [1.1, 'push', 'push']], s: 1.8, beat: 0, lean: -0.05, head: 'no' }, { f: 'no', k: [[0, '', 'flickA'], [0.4, '', 'flickB']], s: 1.5, beat: 0.03, head: 'no' },
    { f: 'you', k: [[0, '', 'gather'], [0.25, '', 'jab'], [0.6, '', 'finger'], [0.85, '', 'jab']], s: 1.7, beat: 0.05, lean: 0.07 }, { f: 'you', k: [[0, 'hip', 'finger'], [0.3, 'hip', 'jab']], s: 1.7, beat: 0.06, lean: 0.05 },
    { f: 'hard', k: [[0, '', 'finger'], [0.3, '', 'chop']], s: 1.8, beat: 0.26, lean: 0.05 }, { f: 'hard', k: [[0, 'gather', 'gather'], [0.3, 'chop', 'chop']], s: 1.8, beat: 0.2, lean: 0.05 }, { f: 'hard', k: [[0, '', 'fist']], s: 1.5, beat: 0.2, lean: 0.05 },
    { f: 'ask', k: [[0, 'gather', 'gather'], [0.3, 'shrug', 'shrug']], s: 1.9, beat: 0.03, sh: 0.2, tilt: 0.12 }, { f: 'ask', k: [[0, '', 'gather'], [0.3, '', 'shrug']], s: 1.7, beat: 0.04, sh: 0.1, tilt: -0.1 },
    { f: 'think', k: [[0, 'hold', 'chin'], [1.2, '', 'open']], s: 2.1, beat: 0, tilt: 0.08 }, { f: 'think', k: [[0, '', 'temple'], [1.0, '', 'open']], s: 1.9, beat: 0.03 },
  ];
  const TALK = [ // words -> kind of gesture, in order of how clearly they ask for it
    ['ask', /\?|\b(who|why|how come|what if|no idea|not sure)\b/i], ['no', /\b(no|not|never|isn't|didn't|don't|wasn't|innocent|stop|nonsense)\b/i], ['you', /\b(you|your|vote|voting|sus|suspicious|lying|liar|accus\w*|mafia)\b/i], ['me', /\b(i'm|i am|me|my|myself|trust me|i was|i checked|i protected)\b/i],
    ['think', /\b(think|maybe|perhaps|wonder|guess|remember|wait|hmm+)\b/i], ['but', /\b(but|or|either|instead|although|however|versus|while)\b/i], ['all', /\b(everyone|everybody|all|we|us|town|nobody|together)\b/i], ['hard', /!|\b(must|need|now|clearly|exactly|obviously|definitely|enough)\b/i],
  ];
  // everybody talks in their own way: e = how big and quick, love = the kinds of gestures they like, hip = stands with a hand on the hip more often
  const MANNER = { z2: { e: 1.3, love: 'you hard all' }, grok: { e: 1.15, love: 'you no' }, muse: { e: 1.15, love: 'all me' }, claude: { e: 0.85, love: 'but think' }, qwen: { e: 0.75, love: 'think but' }, minimax: { e: 0.6, love: 'plain' }, deepseek: { e: 0.75, love: 'me ask' }, gemini: { e: 1.05, love: 'ask me' }, kimi: { e: 0.8, love: 'me think' }, glm: { e: 0.9, love: 'think ask' }, mimo: { e: 1.2, love: 'all ask' }, mistral: { e: 1.1, love: 'hard all' }, gemma: { e: 0.95, love: 'but all' }, milkshake: { e: 1, love: 'no me' }, male: { e: 0.8, love: 'but hard' }, female: { e: 0.9, love: 'me all' } };
  // standing around: [left, right, how likely]
  const ARM_SIT = [['lap', 'lap', 1], ['lap', 'side', 1], ['lap', 'lap', 1], ['hold', 'chin', 1]];
  const IDLE = [['side', 'side', 5], ['back', 'back', 3], ['front', 'front', 2], ['hip', 'side', 1.6], ['side', 'hip', 1.6], ['hold', 'chin', 1.8]];
  // ---------- the dance (setup screen with the menu hidden): bodies/dance.json is a recording of a real dancer. Everybody does it, each one a moment after their neighbour ----------
  const DANCE = { d: null, asked: false, t0: 0, seen: -9 };
  function danceLoad() {
    DANCE.asked = true;
    fetch('/bodies/dance.json?v=1').then(r => { if (!r.ok) throw new Error('no dance.json'); return r.json(); }).then(j => { const b = Uint8Array.from(atob(j.data), c => c.charCodeAt(0)); DANCE.d = { fps: j.fps, n: j.frames, bones: j.bones, a: new Int16Array(b.buffer), w: j.bones.length * 4 + 4 }; }).catch(e => console.warn(e.message));
  }
  // A person dies: jerks back, the knees give way, falls forward, lies still, and dissolves (seconds). The town raises the headstone when the body is nearly gone.
  const DIE = { fade: 2.5, fadeFor: 0.9, stone: 2.9, stoneFor: 0.9 };
  const DIE_KEYS = [ // time, thigh, knee, trunk pitch, spine curl, head pitch, head turn, foot
    [0, 0, 0, 0, 0, 0, 0, 0], [0.16, -0.06, 0.12, -0.05, -0.2, -0.3, 0, 0], [0.42, -0.55, 1.15, 0.12, 0.12, 0.1, 0.1, 0.2], [0.68, 0.02, 1.5, 0.2, 0.3, 0.55, 0.25, 0.9], [0.86, 0.12, 1.42, 0.34, 0.32, 0.6, 0.4, 1.1],
    [1.3, 1.5, 0.08, 1.5, 0, -0.12, 1.15, 1.2], [1.4, 1.46, 0.16, 1.45, -0.05, -0.2, 1.15, 1.15], [1.54, 1.5, 0.07, 1.5, 0, -0.06, 1.2, 1.2], [9, 1.5, 0.07, 1.5, 0, -0.06, 1.2, 1.2]];
  // Somebody in a skirt sinks to the knees, sits back and slumps over: the hips stay upright, so the skirt stays down
  const DIE_SIT = [
    [0, 0, 0, 0, 0, 0, 0, 0], [0.16, -0.06, 0.12, -0.04, -0.15, -0.25, 0, 0], [0.42, -0.5, 1.1, 0.04, 0.1, 0.1, 0.1, 0.2], [0.68, -0.1, 1.67, 0.05, 0.12, 0.25, 0.15, 0.9], [0.86, -0.3, 1.87, 0.05, 0.16, 0.35, 0.2, 1.1],
    [1.4, -1.22, 2.79, 0.12, 0.62, 0.55, 0.25, 1.2], [1.55, -1.2, 2.77, 0.1, 0.56, 0.48, 0.25, 1.2], [1.8, -1.22, 2.79, 0.12, 0.62, 0.6, 0.28, 1.2], [9, -1.22, 2.79, 0.12, 0.62, 0.6, 0.28, 1.2]];
  // ... and in a wide dress she stays up on her knees and slumps from the waist, or the knees would come through the front of the dress
  const DIE_DRESS = DIE_SIT.slice(0, 4).concat([[0.86, -0.1, 1.69, 0.08, 0.3, 0.4, 0.2, 1.1], [1.4, -0.12, 1.71, 0.16, 0.85, 0.6, 0.25, 1.2], [1.55, -0.12, 1.71, 0.14, 0.78, 0.52, 0.25, 1.2], [1.8, -0.12, 1.71, 0.16, 0.85, 0.66, 0.28, 1.2], [9, -0.12, 1.71, 0.16, 0.85, 0.66, 0.28, 1.2]]);
  function vroidMotion(B, d, S, ph) { // B = bones by name. Returns step(o): o = { t, dt, speaking, point, look, alive, td, yaw, x, z }
    const Q = T.Quaternion, V = T.Vector3, X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1), q1 = new Q(), q2 = new Q(), q3 = new Q(), v1 = new V(), v2 = new V(), v3 = new V();
    const rnd = n => { const x = Math.sin(n * 127.1 + ph * 311.7) * 43758.5453; return x - Math.floor(x); }, ease = x => x * x * (3 - 2 * x), cl = (x, a, b) => Math.min(b, Math.max(a, x));
    const at = n => new V().fromArray(d.bones.find(b => b.n === n).at).multiplyScalar(S), P = {}; for (const b of d.bones) P[b.n] = at(b.n);
    const springs = {}; const spring = (k, to, rate, dt) => { const s = springs[k] || (springs[k] = [to, 0]); const w = rate, e = Math.exp(-w * dt), c = s[0] - to, j = s[1] + w * c; s[0] = to + (c + j * dt) * e; s[1] = (s[1] - w * j * dt) * e; return s[0]; }; // smooth start and stop, never overshoots
    const hipL = P.ulL.clone().sub(P.hips), hipR = P.ulR.clone().sub(P.hips), up = P.ulL.y - P.llL.y, lo = P.llL.y - P.ftL.y, footY = P.ftL.y, wide = P.ftL.x + 0.012 * S;
    const uRest = P.llL.clone().sub(P.ulL).normalize(), lRest = P.ftL.clone().sub(P.llL).normalize();
    let last = null, gait = 0, gaitOn = 0, turn = 0, spk = 0, pt = 0, gSlot = -1, gest = GEST[0], gEnd = 0, gAt = 0, gText = '', used = [], iEnd = 0, idle = IDLE[0], iN = 0, gN = 0, look = 0, lookUp = 0, lEnd = 0, lN = 0, nodAt = -9, nodK = 1, earEnd = 0, earAt = -9, earWho = 0, eN = 0;
    const feet = { L: { x: wide, z: 0, yaw: 0.16, y: 0 }, R: { x: -wide, z: 0, yaw: -0.16, y: 0 } };
    function arm(s, side, p, beat, breath) { // side: +1 = the character's left arm (+x)
      B['sh' + s].quaternion.setFromAxisAngle(Z, side * (springs.sh ? springs.sh[0] : 0) + side * breath * 0.02);
      const lim = d.lim || d.bot && [1.14, 0.4, 1.35], k = lim ? i => i > 0 && i < 4 ? Math.min(p[i], lim[i - 1]) : p[i] : i => p[i]; // the AstraBot has a wide chest and thick arms: held further out, never folded across
      q1.setFromAxisAngle(X, k(0) + beat * -0.35); q2.setFromAxisAngle(Z, -side * k(1)); q3.setFromAxisAngle(X, k(2)); B['ua' + s].quaternion.copy(q1).multiply(q2).multiply(q3);
      q1.setFromAxisAngle(Y, -side * Math.max(0.03, k(3) - beat * 0.9)); q2.setFromAxisAngle(X, -k(4)); B['la' + s].quaternion.copy(q1).multiply(q2);
      B['ha' + s].quaternion.setFromAxisAngle(Z, -side * (k(5) + beat * 0.5));
      q1.setFromAxisAngle(Z, -side * k(6) * 0.85); B['fp' + s].quaternion.copy(q1); q1.setFromAxisAngle(Z, -side * k(6)); B['fi' + s].quaternion.copy(q1);
      q1.setFromAxisAngle(Z, -side * k(7) * 0.85); B['ip' + s].quaternion.copy(q1); q1.setFromAxisAngle(Z, -side * k(7)); B['ii' + s].quaternion.copy(q1);
    }
    const DWN = new V(0, -1, 0), qU0 = new Q().setFromUnitVectors(uRest, DWN), qL0 = new Q().setFromUnitVectors(lRest, DWN), mir = v => new V(-v.x, v.y, v.z), qU1 = new Q().setFromUnitVectors(mir(uRest), DWN), qL1 = new Q().setFromUnitVectors(mir(lRest), DWN), qa = new Q(), qb = new Q(), hp = new V(), side = ph % 1 > 0.5 ? 1 : -1; // half of them land with the head to the left, half to the right
    const KEYS = d.skirt === 2 ? DIE_DRESS : d.skirt ? DIE_SIT : DIE_KEYS;
    function collapse(sec) {
      let i = 0; while (i < KEYS.length - 2 && sec > KEYS[i + 1][0]) i++;
      const a = KEYS[i], b = KEYS[i + 1], x = cl((sec - a[0]) / (b[0] - a[0]), 0, 1), e = i === 4 ? x * x : ease(x), K = a.map((v, j) => v + (b[j] - v) * e), w = ease(cl(sec / 0.14, 0, 1)); // toppling over speeds up like a real fall
      const [, A, N, C, curl, hx, hy, ft] = K, lie = ease(cl((sec - 0.8) / 0.5, 0, 1));
      // the feet stay where they stood; whatever is lowest (foot, knee, belly) rests on the ground
      const knee = up * Math.cos(A), hip = Math.max(knee + 0.035 * S, knee + lo * Math.cos(A + N) + footY * (1 - 0.6 * lie), (d.skirt ? 0.1 : 0.062) * S);
      qa.setFromAxisAngle(X, C); q1.copy(B.hips.quaternion).slerp(qa, w); B.hips.quaternion.copy(q1);
      hp.set((hipL.x + hipR.x) / 2, hipL.y, hipL.z).applyQuaternion(qa); hp.set(P.hips.x - hp.x, Math.max(hip - hp.y, 0.068 * S), P.ftL.z + up * Math.sin(A) + lo * Math.sin(A + N) - hp.z); B.hips.position.lerp(hp, w);
      qb.setFromAxisAngle(X, curl); if (d.skirt) qb.multiply(q1.setFromAxisAngle(Z, side * 0.16 * lie)); B.spine.quaternion.slerp(qb, w); qb.setFromAxisAngle(X, curl * 0.8); B.chest.quaternion.slerp(qb, w);
      for (const [b2, k] of [[B.neck, 0.4], [B.head, 0.6]]) { q1.setFromAxisAngle(Y, side * hy * k); q2.setFromAxisAngle(X, hx * k); b2.quaternion.slerp(q1.multiply(q2), w); }
      for (const [s, off, sd] of [['L', hipL, 1], ['R', hipR, -1]]) {
        const lag = sd * side * 0.07 * (1 - lie * 0.4); B['ul' + s].position.copy(v1.copy(off).applyQuaternion(B.hips.quaternion).add(B.hips.position));
        q3.setFromAxisAngle(Z, sd * 0.06).multiply(q1.setFromAxisAngle(X, A + lag)); qa.copy(q3).multiply(sd > 0 ? qU0 : qU1); q3.multiply(q1.setFromAxisAngle(X, Math.max(0, N - lag))); qb.copy(q3).multiply(sd > 0 ? qL0 : qL1); // upper leg, then lower leg, both in the frame of the body
        q2.copy(B['ul' + s].quaternion).multiply(B['ll' + s].quaternion); // where the shin was before
        B['ul' + s].quaternion.slerp(qa, w); q2.slerp(qb, w); B['ll' + s].quaternion.copy(q1.copy(B['ul' + s].quaternion).invert().multiply(q2));
        q3.multiply(q1.setFromAxisAngle(X, ft)); B['ft' + s].quaternion.slerp(q1.copy(qb).invert().multiply(q3), w);
      }
      // arms: one hand to the chest, then slack; on the ground one arm lies beside the head, the other along the body
      const chest = [-0.4, 1.22, 1.0, 1.86, 0.1, 0.1, 0.6, 0.5], slack = [-0.12, 1.3, 0.3, 0.3, 0, 0, 0.5, 0.4], upA = [0.05, 0.25, -1.5, 1.25, 0, 0, 0.35, 0.25], along = [0.12, 1.16, 0.2, 0.2, 0, 0, 0.5, 0.4], hang = [-0.75, 1.3, 0.2, 0.25, 0, 0, 0.4, 0.3], one = d.skirt ? (sec < 0.55 ? chest : hang) : sec < 0.55 ? chest : sec < 0.85 ? slack : upA, two = d.skirt ? (sec < 0.85 ? slack : hang) : sec < 0.85 ? slack : along;
      const L = side > 0 ? one : two, R = side > 0 ? two : one; for (let i = 0; i < 8; i++) { cur.L[i] = spring('L' + i, L[i], 9, stepDt); cur.R[i] = spring('R' + i, R[i], 9, stepDt); } arm('L', 1, cur.L, 0, 0); arm('R', -1, cur.R, 0, 0);
    }
    let stepDt = 0.016;
    function leg(s, off, f) { // two-bone reach: the hips may sway, the shoe stays where it is
      const h = v1.copy(off).applyQuaternion(B.hips.quaternion).add(B.hips.position); B['ul' + s].position.copy(h);
      const to = v2.set(f.x, footY + f.y, f.z).sub(h); let D = Math.min(to.length(), (up + lo) * 0.9995); to.normalize();
      const a = Math.acos(cl((up * up + D * D - lo * lo) / (2 * up * D), -1, 1)); v3.set(Math.cos(f.yaw), 0, -Math.sin(f.yaw)); // the knee bends towards the toes
      const uDir = to.clone().applyAxisAngle(v3, -a), knee = uDir.clone().multiplyScalar(up), lDir = to.clone().multiplyScalar(D).sub(knee).normalize();
      q3.setFromAxisAngle(Y, f.yaw * 0.7);
      q1.setFromUnitVectors(v3.copy(uRest).applyQuaternion(q3), uDir).multiply(q3); B['ul' + s].quaternion.copy(q1);
      q3.setFromAxisAngle(Y, f.yaw * 0.7); q2.setFromUnitVectors(v3.copy(lRest).applyQuaternion(q3), lDir).multiply(q3); B['ll' + s].quaternion.copy(q1).invert().multiply(q2);
      q1.setFromAxisAngle(Y, f.yaw); q3.setFromAxisAngle(X, f.y > 0 ? cl(f.y / S * 5, 0, 0.5) : 0); B['ft' + s].quaternion.copy(q2).invert().multiply(q1).multiply(q3);
    }
    // --- dancing: every bone gets the direction it had on the real dancer; the hips go up or down until the standing foot touches the ground
    let dk = 0; const tagAt = new V(), K = {}, W = {}, dirTo = (a, b) => P[b].clone().sub(P[a]).normalize(), fit = (a, b, x, y) => new Q().setFromUnitVectors(dirTo(a, b), new V(x, y, 0));
    for (const [s, x] of [['L', 1], ['R', -1]]) { K['ua' + s] = fit('ua' + s, 'la' + s, x, 0); K['la' + s] = fit('la' + s, 'ha' + s, x, 0); K['ha' + s] = K['la' + s]; K['ul' + s] = fit('ul' + s, 'll' + s, 0, -1); K['ll' + s] = fit('ll' + s, 'ft' + s, 0, -1); }
    const DOWN = new V(0, -1, 0), maxLeg = d.skirt ? 0.75 : 1.9;
    function dance(sec) {
      const c = DANCE.d, f = ((sec * c.fps) % c.n + c.n) % c.n, i = Math.floor(f), u = f - i, A = i * c.w, C = ((i + 1) % c.n) * c.w, a = c.a, num = j => (a[A + j] + (a[C + j] - a[A + j]) * u) / 10000, e = c.w - 4;
      c.bones.forEach((n, k) => { const q = W[n] || (W[n] = new Q()); q.fromArray(a, A + k * 4); q1.fromArray(a, C + k * 4); q.normalize().slerp(q1.normalize(), u); if (K[n]) q.multiply(K[n]); });
      for (const s of 'LR') { const n = 'ul' + s; v1.copy(uRest); if (s === 'R') v1.x *= -1; v1.applyQuaternion(W[n]); const an = v1.angleTo(DOWN); if (an > maxLeg) { q1.setFromAxisAngle(v2.copy(v1).cross(DOWN).normalize(), an - maxLeg); W[n].premultiply(q1); W['ll' + s].premultiply(q1); W['ft' + s].premultiply(q1); } }
      const leg = up + lo, hp = v3.set(P.hips.x + num(e) * leg, 0, P.hips.z + num(e + 1) * leg), y = {};
      for (const [s, off] of [['L', hipL], ['R', hipR]]) y[s] = v1.copy(off).applyQuaternion(W.hips).y + v2.copy(P['ll' + s]).sub(P['ul' + s]).applyQuaternion(W['ul' + s]).y + v2.copy(P['ft' + s]).sub(P['ll' + s]).applyQuaternion(W['ll' + s]).y;
      const hl = num(e + 2), hr = num(e + 3), wl = 1 / (1 + Math.exp((hl - hr) * 60)); hp.y = footY + (hl * leg - y.L) * wl + (hr * leg - y.R) * (1 - wl); for (const [s, h] of [['L', y.L], ['R', y.R]]) if (hp.y + h < footY) hp.y = footY - h;
      const set = (n, parent) => { q2.copy(parent).invert().multiply(W[n]); B[n].quaternion.slerp(q2, dk); };
      B.hips.position.lerp(hp, dk); B.hips.quaternion.slerp(W.hips, dk); set('spine', W.hips); set('chest', W.spine); set('neck', W.chest); set('head', W.neck);
      for (const [s, off] of [['L', hipL], ['R', hipR]]) {
        B['ul' + s].position.copy(off).applyQuaternion(B.hips.quaternion).add(B.hips.position); B['ul' + s].quaternion.slerp(W['ul' + s], dk); set('ll' + s, W['ul' + s]); set('ft' + s, W['ll' + s]);
        q3.setFromAxisAngle(Z, 0); B['sh' + s].quaternion.slerp(q3, dk); set('ua' + s, W.chest); set('la' + s, W['ua' + s]); set('ha' + s, W['la' + s]);
      }
    }
    const man = MANNER[d.who] || { e: 1, love: '' };
    const cur = { L: ARM.side.slice(), R: ARM.side.slice() };
    return function step(o) {
      const t = o.t, dt = cl(o.dt || 0.016, 0.001, 0.05), w = t + ph * 7;
      // --- how fast are we moving and turning? (the town slides the figure around; the feet have to walk along)
      let vx = 0, vz = 0, vy = 0; if (last && o.x != null) { const c = Math.cos(o.yaw), n = Math.sin(o.yaw), dx = (o.x - last.x) / dt, dz = (o.z - last.z) / dt; vx = dx * c - dz * n; vz = dx * n + dz * c; let a = (o.yaw - last.yaw) % 6.2832; if (a > 3.1416) a -= 6.2832; if (a < -3.1416) a += 6.2832; vy = a / dt; }
      if (o.x != null) last = { x: o.x, z: o.z, yaw: o.yaw };
      const speed = Math.hypot(vx, vz), jump = speed > 12; if (jump) { vx = vz = vy = 0; }
      const go = jump ? 0 : cl(speed / 0.5, 0, 1), spin = cl(Math.abs(vy) / 1.1, 0, 1);
      gaitOn += (Math.max(go, spin * 0.75) - gaitOn) * (1 - Math.exp(-9 * dt)); if (gaitOn > 0.02) gait += dt * (5.5 + cl(speed, 0, 3) * 2.2);
      spk += ((o.speaking ? 1 : 0) - spk) * (1 - Math.exp(-5 * dt)); pt += ((o.point ? 1 : 0) - pt) * (1 - Math.exp(-6 * dt));
      // --- voice: a wobbly signal that drives the mouth, the beats of the hands and the small nods
      const syl = Math.max(0, Math.sin(t * 12.5 + ph) * 0.6 + Math.sin(t * 7.3 + ph * 2) * 0.5), phrase = 0.35 + 0.65 * ease(cl(Math.sin(t * 1.35 + ph) * 0.9 + 0.75, 0, 1)), beat = Math.sin(t * 5.1 + ph) * phrase * spk;
      if (o.dance) { if (!DANCE.asked) danceLoad(); if (t - DANCE.seen > 0.6 || t < DANCE.seen) DANCE.t0 = t; if (DANCE.d) DANCE.seen = t; }
      const dt0 = t - DANCE.t0 - (o.late || 0), dOn = o.dance && DANCE.d && dt0 > 0; dk += ((dOn ? 1 : 0) - dk) * (1 - Math.exp(-(dOn ? 4.5 : 7) * dt)); if (dk < 0.004) dk = 0; else if (dk > 0.997) dk = 1;
      // --- choose what the arms do
      if (o.speaking && (t > gEnd || o.text !== gText)) { // next gesture: one that fits the words (each kind once per message), or one this character likes, or a plain one
        if (o.text !== gText) { gText = o.text; used = []; } gN++; const x = String(o.text || ''), a = rnd(gN + 40), fits = TALK.filter(q => !used.includes(q[0]) && q[1].test(x)).map(q => q[0]), love = man.love.split(' ');
        let f = 'plain'; if (fits.length && a < (used.length ? 0.55 : 0.9)) { f = fits.find(q => love.includes(q)) || fits[Math.floor(rnd(gN + 41) * Math.min(3, fits.length))]; used.push(f); } else if (a < 0.72 && !x) f = love[Math.floor(rnd(gN + 42) * love.length)] || 'plain';
        const pool = GEST.filter(q => q.f === f && q !== gest); gest = pool[Math.floor(rnd(gN + 43) * pool.length)] || GEST[0]; gAt = t; gEnd = t + gest.s * (1.12 - 0.12 * man.e) + rnd(gN + 90) * 0.8;
      }
      if (!o.speaking) gEnd = 0;
      if (t > iEnd) { iN++; let r = rnd(iN + 200) * IDLE.reduce((a, b) => a + b[2], 0); idle = IDLE.find(b => (r -= b[2]) <= 0) || IDLE[0]; if ((d.bot || d.lim) && idle.includes('back')) idle = IDLE[0]; /* hands do not go through a backpack */ iEnd = t + 7 + rnd(iN + 300) * 11; }
      const g = o.speaking ? gest : null, gt = t - gAt, key = g && g.k.reduce((a, b) => gt >= b[0] ? b : a, g.k[0]), alive = o.alive !== false;
      if (o.sit) idle = ARM_SIT[iN % ARM_SIT.length]; // on the couch
      if (o.force) idle = [o.force, o.force, 1], iEnd = 1e9; if (o.gest != null) gest = GEST[o.gest], gEnd = 1e9;
      let L = ARM[g ? key[1] || 'side' : idle[0]], R = ARM[g ? key[2] || 'side' : idle[1]]; if (gaitOn > 0.35 && !g) L = R = ARM.side; if (o.point) { R = ARM.point; L = ARM[idle[0] === 'hip' ? 'hip' : 'side']; } if (!alive) L = R = ARM.side;
      const rate = o.point ? 9 : g ? 7 + 2.5 * man.e : 4;
      for (let i = 0; i < 8; i++) { cur.L[i] = spring('L' + i, L[i], rate, dt); cur.R[i] = spring('R' + i, R[i], rate, dt); }
      // --- body: breathing, weight on one leg and then the other, lean
      const br = Math.sin(w * 1.45), sway = Math.sin(w * 0.27) + 0.35 * Math.sin(w * 0.61 + 1), shift = spring('shift', cl(sway * 1.6, -1, 1) * (1 - gaitOn) * (0.75 + 0.25 * spk), 1.8, dt);
      spring('sh', (g && g.sh) || 0, 7, dt);
      const lean = spring('lean', ((g && g.lean) || 0) * man.e + (o.point ? 0.07 : 0) + (alive ? 0 : 0.5), 4, dt), tilt = spring('tilt', (g && g.tilt) || 0, 5, dt), slump = alive ? 0 : ease(cl((o.td || 0) / 0.3, 0, 1));
      const bob = Math.abs(Math.sin(gait)) * 0.012 * gaitOn;
      B.hips.position.set(P.hips.x + shift * 0.022 * S, P.hips.y + (-0.0015 - Math.abs(shift) * 0.003 + br * 0.0012 - 0.012 * gaitOn + bob - slump * (d.skirt ? 0.012 : 0.16)) * S, P.hips.z);
      q1.setFromAxisAngle(Z, shift * 0.05); q2.setFromAxisAngle(Y, Math.sin(w * 0.33) * 0.05 + (o.point ? 0.16 * pt : 0)); B.hips.quaternion.copy(q2).multiply(q1);
      q1.setFromAxisAngle(Z, -shift * 0.045); q2.setFromAxisAngle(X, lean * 0.5 + beat * 0.012); B.spine.quaternion.copy(q2).multiply(q1);
      q1.setFromAxisAngle(Z, -shift * 0.03 + Math.sin(t * 1.9 + ph) * 0.02 * spk); q2.setFromAxisAngle(X, lean * 0.5 - 0.012 - br * 0.012); q3.setFromAxisAngle(Y, Math.sin(t * 1.15 + ph) * 0.07 * spk + (o.point ? 0.12 * pt : 0)); B.chest.quaternion.copy(q3).multiply(q2).multiply(q1);
      // --- feet: planted, unless we walk or turn on the spot
      for (const [s, sd, off] of [['L', 1, 0], ['R', -1, Math.PI]]) {
        const f = feet[s], c = Math.sin(gait + off), k = gaitOn, stride = cl(speed / 1.6, 0, 1) * 0.2 * S, dx = speed > 0.05 ? vx / speed : 0, dz = speed > 0.05 ? vz / speed : 0, swing = -Math.cos(gait + off);
        f.x = sd * wide + dx * swing * stride * k; f.z = P.ftL.z + (sd > 0 ? 0.01 : -0.01) * S + dz * swing * stride * k; f.y = Math.max(0, c) * 0.05 * S * k; f.yaw = sd * 0.16;
      }
      if (o.sit) { // sitting (therapy): o.sit = height of the seat, as a part of a person's height. The hips rest on it, the feet stand in front of it
        B.hips.position.set(P.hips.x, o.sit * BUILT_HEIGHT + 0.052 * S + br * 0.001 * S, P.hips.z); q1.setFromAxisAngle(X, -0.1); B.hips.quaternion.multiply(q1);
        for (const [s, sd] of [['L', 1], ['R', -1]]) { const f = feet[s]; f.x = sd * wide * (d.skirt ? 0.8 : 1.25); f.y = 0; f.z = P.hips.z + up * 1.02 + (sd > 0 ? 0.02 : -0.02) * S; f.yaw = sd * (d.skirt ? 0 : 0.14); }
      }
      leg('L', hipL, feet.L); leg('R', hipR, feet.R);
      // --- arms (a little swing when walking)
      const as = Math.sin(gait + 1.57) * 0.28 * gaitOn * go, live = Math.sin(w * 0.9) * 0.018; cur.L[0] += as + live; cur.R[0] += -as - live;
      const rl = spring('roll', (g && g.roll) || 0, 6, dt) * man.e; if (rl > 0.004) { const c = t * 7.5; cur.L[0] -= Math.sin(c) * rl * 0.16; cur.L[3] += Math.cos(c) * rl * 0.16; cur.R[0] -= Math.sin(c + 3.14) * rl * 0.16; cur.R[3] += Math.cos(c + 3.14) * rl * 0.16; } // hands rolling around each other
      arm('L', 1, cur.L, g && key[1] && key[1] !== 'hip' ? beat * g.beat * man.e : 0, br); arm('R', -1, cur.R, g && key[2] && !o.point ? beat * g.beat * man.e : 0, br);
      // --- head: quick glances instead of a constant swing; listeners look at the speaker and nod now and then
      if (t > lEnd) { lN++; const a = rnd(lN + 500), big = o.speaking ? 0.5 : o.look ? 0.16 : 0.55; look = (a - 0.5) * 2 * big * (rnd(lN + 600) > 0.35 ? 1 : 0.2); lookUp = (rnd(lN + 700) - 0.5) * 0.12; lEnd = t + (o.speaking ? 0.9 : 1.6) + rnd(lN + 800) * (o.speaking ? 1.6 : 4); if (o.look && !o.speaking && rnd(lN + 900) > 0.62) { nodAt = t + 0.3; nodK = rnd(lN + 950) > 0.3 ? 1 : 0; } }
      const na = t - nodAt, nod = na > 0 && na < 1.1 ? Math.sin(na * 11.4) * Math.sin(na / 1.1 * Math.PI) : 0;
      const shake = g && g.head && gt < 1.25 ? Math.sin(gt * 10) * Math.sin(gt / 1.25 * Math.PI) * man.e : 0, hy = spring('hy', (o.point || !alive ? 0 : look) - (o.point ? 0.22 : 0), 9, dt) + (nodK ? 0 : nod * 0.2) + (g && g.head === 'no' ? shake * 0.2 : 0), hx = spring('hx', (o.point || !alive ? 0 : lookUp) + (alive ? 0 : 0.5), 8, dt) + (nodK ? nod * 0.1 : 0) + (g && g.head === 'yes' ? shake * 0.1 : 0) + spk * (syl * 0.035 - 0.01 + Math.abs(beat) * 0.03), hz = tilt + Math.sin(w * 0.41) * 0.025 + look * 0.08;
      const turnHead = (b, k) => { q1.setFromAxisAngle(Y, hy * k); q2.setFromAxisAngle(X, (hx - lean * 0.7) * k); q3.setFromAxisAngle(Z, hz * k); b.quaternion.copy(q1).multiply(q2).multiply(q3); };
      turnHead(B.neck, 0.4); turnHead(B.head, 0.6);
      if (dk && DANCE.d && o.die == null) { const full = dk; if (o.groove === 'soft') dk *= 0.5; dance(dt0); dk = full; // 'soft': the real dance at half size, and the arms stay out of the body
        if (o.groove === 'soft') for (const [s2, sd] of [['L', 1], ['R', -1]]) { const q = B['ua' + s2].quaternion; v1.set(sd, 0, 0).applyQuaternion(q); if (v1.x * sd < 0.3) { v2.copy(v1); v2.x = sd * 0.3; const r = Math.sqrt(Math.max(0, 1 - 0.09)) / Math.max(0.001, Math.hypot(v1.y, v1.z)); v2.y *= r; v2.z *= r; q.premultiply(q1.setFromUnitVectors(v1, v2)); } } }
      if (o.die != null) { stepDt = dt; collapse(o.die); }
      if (B.earL) { // ears: a quick flick now and then, perked while someone else talks, flat when dead
        if (t > earEnd) { eN++; earAt = t; earWho = rnd(eN + 1100); earEnd = t + 1.8 + rnd(eN + 1200) * 5; }
        const e = t - earAt, flick = e < 0.42 ? Math.sin(e / 0.42 * Math.PI * 2) * (1 - e / 0.42) : 0, perk = spring('perk', o.look && !o.speaking ? 1 : 0, 6, dt), flat = spring('flat', alive ? 0 : 1, 5, dt);
        for (const [n, sd, on] of [['earL', 1, earWho < 0.62], ['earR', -1, earWho > 0.38]]) { q1.setFromAxisAngle(Z, sd * (-flat * 0.6 + perk * 0.08 - (on ? flick * 0.3 : 0) - spk * syl * 0.03)); q2.setFromAxisAngle(X, perk * 0.1 - flat * 0.45); B[n].quaternion.copy(q1).multiply(q2); }
      }
      let away = null; if (dk) { B.head.updateWorldMatrix(true, false); B.head.getWorldPosition(v1); B.hips.parent.localToWorld(v2.copy(P.head)); away = tagAt.copy(v1).sub(v2); } // how far the dance has carried the head away from its spot: the name tag goes along
      return { mouth: spk * cl(0.08 + syl * 0.75, 0, 0.85) * phrase, away };
    };
  }
  // ---------- how the AstraBot moves: in the game he is a toy in two pieces, the head and everything else. On the setup screen and in therapy (o.free) he uses his joints and moves like the VRoids ----------
  function botMotion(B, d, S, ph) {
    const Q = T.Quaternion, V = T.Vector3, X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1), q = new Q(), qa = new Q(), qh = new Q(), v1 = new V(), v2 = new V(), tag = new V(), cl = (x, a, b) => Math.min(b, Math.max(a, x)), ease = x => x * x * (3 - 2 * x);
    const rnd = n => { const x = Math.sin(n * 127.1 + ph * 311.7) * 43758.5453; return x - Math.floor(x); }, P = {}; for (const b of d.bones) P[b.n] = new V().fromArray(b.at).multiplyScalar(S);
    let last = null, go = 0, gait = 0, spk = 0, pt = 0, dk = 0, dt0 = 0, hy = 0, hx = 0, look = 0, up = 0, lEnd = 0, lN = 0, nodAt = -9;
    const loose = vroidMotion(B, d, S, ph), I = new Q(); let free = false;
    const stiff = () => { // every joint back to how the toy stands: arms hanging, legs straight, all of it carried by the hips
      for (const n in B) if (n !== 'hips' && n !== 'head') { B[n].quaternion.copy(I); }
      for (const [s, sd] of [['L', 1], ['R', -1]]) { B['ua' + s].quaternion.setFromAxisAngle(Z, -sd * d.hang[0]); B['la' + s].quaternion.setFromAxisAngle(Z, -sd * d.hang[1]); }
    };
    return function step(o) {
      if (o.free && o.die == null) { free = true; return loose(o); }
      if (free) { free = false; last = null; } stiff();
      const t = o.t, dt = cl(o.dt || 0.016, 0.001, 0.05), k = r => 1 - Math.exp(-r * dt), w = t + ph * 7, alive = o.alive !== false;
      let sp = 0; if (last && o.x != null) { let a = (o.yaw - last.yaw) % 6.2832; if (a > 3.1416) a -= 6.2832; if (a < -3.1416) a += 6.2832; sp = Math.hypot(o.x - last.x, o.z - last.z) / dt; sp = sp > 12 ? 0 : Math.max(sp, Math.abs(a / dt) * 0.4); } if (o.x != null) last = { x: o.x, z: o.z, yaw: o.yaw };
      go += (cl(sp / 0.5, 0, 1) - go) * k(9); if (go > 0.02) gait += dt * (7 + cl(sp, 0, 3) * 1.5);
      spk += ((o.speaking && alive ? 1 : 0) - spk) * k(6); pt += ((o.point && alive ? 1 : 0) - pt) * k(6); if (o.dance && dk < 0.01) dt0 = t; const dOn = o.dance && alive && t - dt0 >= (o.late || 0); dk = Math.max(o.dance ? 0.01 : 0, dk + ((dOn ? 1 : 0) - dk) * k(5)); if (!o.dance && dk < 0.004) dk = 0;
      const syl = Math.max(0, Math.sin(t * 12.5 + ph) * 0.6 + Math.sin(t * 7.3 + ph * 2) * 0.5), bt = (t - dt0 - (o.late || 0)) * 6.4, hop = Math.abs(Math.sin(bt)), dj = dk > 0.011 ? dk : 0;
      // the whole body: it rocks on its boots, waddles when it walks, hops and spins when it dances
      const roll = Math.sin(w * 0.8) * 0.014 + Math.sin(gait) * 0.075 * go + Math.sin(t * 5.1 + ph) * 0.028 * spk + Math.sin(bt) * 0.13 * dj, pitch = 0.04 * spk * Math.sin(t * 2.3 + ph) + 0.1 * pt, s8 = bt / (Math.PI * 8), sf = s8 - Math.floor(s8), turn = Math.sin(w * 0.33) * 0.05 + Math.sin(t * 1.3 + ph) * 0.09 * spk + (Math.sin(bt * 0.5) * 0.35 + (sf > 0.75 ? ease((sf - 0.75) * 4) * 6.2832 : 0)) * dj;
      let y = (Math.abs(Math.sin(gait)) * 0.03 * go + Math.max(0, Math.sin(t * 5.1 + ph)) * 0.01 * spk + hop * 0.05 * dj) * S, z = 0, tip = pitch;
      if (o.die != null) { // knocked back, then falls flat on its face like a toy, one small bounce
        const a = o.die, f = cl((a - 0.3) / 0.6, 0, 1), b = a > 0.9 ? Math.max(0, Math.sin((a - 0.9) / 0.32 * Math.PI)) * (a < 1.22 ? 0.09 : 0) : 0, back = Math.sin(cl(a / 0.3, 0, 1) * Math.PI) * 0.16; tip = -back + (f * f * 1.5708 - b); y = (d.flat || 0.18) * S * Math.sin(Math.max(0, tip)); z = -0.45 * S * f * f;
      }
      q.setFromAxisAngle(Y, turn * (o.die != null ? 0 : 1)); qa.setFromAxisAngle(X, tip); q.multiply(qa); qa.setFromAxisAngle(Z, o.die != null ? 0 : roll); q.multiply(qa);
      B.hips.quaternion.copy(q); B.hips.position.copy(v1.copy(P.hips).applyQuaternion(q)); B.hips.position.y += y; B.hips.position.z += z; for (const n of ['ulL', 'ulR']) { B[n].position.copy(v2.copy(P[n]).sub(P.hips).applyQuaternion(q)).add(B.hips.position); B[n].quaternion.copy(q); } // the legs are not children of the hips
      // the head: glances around, looks at whoever talks, nods along
      if (t > lEnd) { lN++; const big = o.speaking ? 0.45 : o.look ? 0.14 : 0.6; look = (rnd(lN + 500) - 0.5) * 2 * big * (rnd(lN + 600) > 0.35 ? 1 : 0.2); up = (rnd(lN + 700) - 0.5) * 0.14; lEnd = t + (o.speaking ? 0.9 : 1.6) + rnd(lN + 800) * (o.speaking ? 1.6 : 4); if (o.look && !o.speaking && rnd(lN + 900) > 0.6) nodAt = t + 0.3; }
      const na = t - nodAt, nod = na > 0 && na < 1.1 ? Math.sin(na * 11.4) * Math.sin(na / 1.1 * Math.PI) : 0; hy += ((o.point || !alive || dj > 0.3 ? 0 : look) - hy) * k(8); hx += ((alive && !o.point ? up : 0) - hx) * k(7);
      qh.setFromAxisAngle(Y, hy - Math.sin(bt * 0.5) * 0.3 * dj); qa.setFromAxisAngle(X, hx + nod * 0.12 + spk * syl * 0.05 - pitch * 0.6 + Math.cos(bt * 2) * 0.07 * dj); qh.multiply(qa); qa.setFromAxisAngle(Z, alive ? -roll * 0.7 + look * 0.1 : 0); B.head.quaternion.copy(qh.multiply(qa));
      let away = null; if (dj) { B.head.updateWorldMatrix(true, false); B.head.getWorldPosition(v1); B.hips.parent.localToWorld(v2.copy(P.head)); away = tag.copy(v1).sub(v2); }
      return { mouth: spk * cl(0.08 + syl * 0.75, 0, 0.85), away };
    };
  }
  // The same moves for a body made of blocks (town3d.js: the AI body and the Minecraft skins). J = where its joints are, in metres, standing in a T-pose, for the left side only: { hip, waist, neck, shoulder, elbow, hand, leg, knee, foot }.
  // Returns the joints as groups to hang the blocks on, and step(o), which moves them exactly like a VRoid
  function blockMover(parent, J, S, ph, who) {
    const B = {}, bones = [], add = (n, pa, v) => { const g = B[n] = new T.Group(), b = { n, at: v.map(x => x / S), p: pa ? bones.findIndex(q => q.n === pa) : -1 }, o = pa ? bones[b.p].at : [0, 0, 0]; bones.push(b); g.position.set(...b.at.map((x, i) => (x - o[i]) * S)); (pa ? B[pa] : parent).add(g); };
    add('hips', '', J.hip); add('spine', 'hips', J.waist); add('chest', 'spine', J.waist); add('neck', 'chest', J.neck); add('head', 'neck', J.neck);
    for (const [s, k] of [['L', 1], ['R', -1]]) { const m = v => [v[0] * k, v[1], v[2]]; add('sh' + s, 'chest', m(J.shoulder)); add('ua' + s, 'sh' + s, m(J.shoulder)); add('la' + s, 'ua' + s, m(J.elbow)); add('ha' + s, 'la' + s, m(J.hand)); for (const f of ['fp', 'ip']) { add(f + s, 'ha' + s, m(J.hand)); add(f[0] + 'i' + s, f + s, m(J.hand)); } add('ul' + s, '', m(J.leg)); add('ll' + s, 'ul' + s, m(J.knee)); add('ft' + s, 'll' + s, m(J.foot)); }
    return { B, step: vroidMotion(B, { bones, who, lim: [1.5, 0.4, 1.35] }, S, ph) };
  }
  function buildVroid(file) {
    return function (root, M) {
      const r = {}; r.neck = new T.Group(); r.arms = [new T.Group(), new T.Group()]; // stand-ins: this body moves itself (r.animate)
      const hair = new T.Color(0xffffff), iris = new T.Color(0xffffff), cloth = new T.Color(0xffffff), pants = new T.Color(0xffffff), hsl = {}; let mats = [], me = null, eye = null, mouthC = null, move = null, mouth = 0, was = 0, pc = new T.Color(0xffffff), badge = null; const gone = { fade: { value: 0 }, hit: { value: 0 }, col: { value: new T.Color(0xffffff) } };
      const lift = (out, c, lo, hi) => { out.copy(c); out.getHSL(hsl, T.SRGBColorSpace); out.setHSL(hsl.h, hsl.s, Math.min(hi, Math.max(lo, hsl.l)), T.SRGBColorSpace); }; // pure black hair would hide every strand
      const paint = () => { lift(hair, pc, 0.2, 1); lift(cloth, pc, 0.16, 0.95); pants.copy(pc); // cls in the body file: 1 hair, 3 eyes, 5 jumper, 7 trousers mixed with the player's colour: 3 parts their own colour, 1 part the player's
      lift(iris, eye || pc, 0.45, 0.85); lift(bot.mouth, mouthC || eye || pc, 0.4, 0.85); };
      const bot = { mouth: new T.Color(0xffffff), glass: new T.Color(0xffffff) }; // AstraBot only: mouth and visor colours from bodies/robot4-looks.json (the Robot colours page)
      r.setColor = hex => { pc.set(hex); paint(); };
      r.setLook = key => { const L = lookFor(key); mouthC = /^#/.test(L.mouth || '') ? new T.Color(L.mouth) : null; { const g = new T.Color(/^#/.test(L.visor || '') ? L.visor : '#424242'); bot.glass.setRGB(0.55, 0.9, 1.25).multiply(g).multiplyScalar(1 / 0.0545); } eye = L.eyes && L.eyes !== 'player' ? new T.Color(L.eyes) : null; paint(); };
      r.animate = o => {
        if (!me) return; const mv = move(o), dead = o.die != null, out = dead ? Math.min(1, Math.max(0, (o.die - DIE.fade) / DIE.fadeFor)) : 0;
        gone.fade.value = out; me.castShadow = out < 0.5; if (badge) badge.visible = out < 0.4;
        gone.hit.value = dead && o.hit ? Math.min(0.8, Math.max(0, (o.die - 0.5) / 1.1)) : 0; if (o.hit) gone.col.value.setHex(o.hit === 'Fire' ? 0xff5a14 : 0x7fd8ff); // Fire and Ice: scorched or frozen over
        r.away = mv.away; mouth += (mv.mouth - mouth) * 0.5;
        const k = me.morphTargetInfluences, bl = (o.t + (r.ph || 0) * 1.7) % (3.4 + ((r.ph || 0) % 1) * 2); if (!k) return;
        k[0] = dead ? Math.min(1, Math.max(0, (o.die - 0.3) / 0.35)) : o.alive === false ? 1 : bl < 0.17 ? Math.sin(bl / 0.17 * Math.PI) : 0; k[1] = mouth; // blink, talk
      };
      const ready = ({ geo, tex, d }) => {
        const S = BUILT_HEIGHT * vroidSize(d); r.tall = vroidSize(d); r.skirt = !!d.skirt; r.dress = d.skirt === 2;
        mats = [vroidMat(tex, hair, iris, false, gone, cloth, pants, d.bot && bot), vroidMat(tex, hair, iris, true, gone, cloth, pants, d.bot && bot)];
        me = new T.SkinnedMesh(geo, mats); me.castShadow = me.receiveShadow = true; root.add(me);
        me.boundingSphere = new T.Sphere(new T.Vector3(0, S * 0.5, 0), S * 1.5); // generous, so dancing people never vanish at the edge of the picture; people behind the camera are not drawn at all
        { const L = geo.userData.lod, set = (gr, a) => { gr.start = a[0]; gr.count = a[1]; }, e = new T.Vector3(), c = new T.Vector3(), back = gr => { if (gr) gr.materialIndex ? gr.count = L.blend : set(gr, L.near); };
          me.onBeforeShadow = (a, b, cm, d2, e2, f, gr) => { if (gr) gr.materialIndex ? gr.count = 0 : set(gr, L.shadow); }; me.onAfterShadow = (a, b, cm, d2, e2, f, gr) => back(gr);
          me.onBeforeRender = (a, b, cam, d2, m, gr) => { if (gr && !gr.materialIndex) set(gr, !Robots.fullDetail && e.setFromMatrixPosition(cam.matrixWorld).distanceTo(c.setFromMatrixPosition(me.matrixWorld)) > FAR ? L.far : L.near); }; me.onAfterRender = (a, b, cam, d2, m, gr) => back(gr); }
        const B = {}, list = d.bones.map(b => { const o = new T.Bone(); B[b.n] = o; return o; });
        d.bones.forEach((b, i) => { const pa = b.p < 0 ? null : d.bones[b.p].at; list[i].position.set(...b.at.map((v, k) => (v - (pa ? pa[k] : 0)) * S)); (b.p < 0 ? root : list[b.p]).add(list[i]); });
        me.bind(new T.Skeleton(list, d.bones.map(b => new T.Matrix4().makeTranslation(-b.at[0] * S, -b.at[1] * S, -b.at[2] * S))), new T.Matrix4());
        d.who = file.replace(/^vroid-|\.json$/g, ''); move = vroidMotion(B, d, S, r.ph || 0); for (let i = 0; i < 3; i++) move({ t: 0, dt: 0.016 });
        const P = geo.attributes.position, girl = file.includes('female'), bx = d.badge ? d.badge[0] : girl ? 0.043 : 0.056, by = d.badge ? d.badge[1] : girl ? 0.757 : 0.738, bd = d.badge ? d.badge[2] : girl ? 0.054 : 0.06, c = d.bones.find(b => b.n === 'chest').at; let z = 0; // small round logo on the chest, like a badge on the suit
        for (let i = 0; i < d.verts; i++) if (Math.hypot(P.getX(i) / S - bx, P.getY(i) / S - by) < bd / 2) z = Math.max(z, P.getZ(i) / S);
        { const hd = d.bones.find(b => b.n === 'head').at; let top = 0; for (let i = 0; i < d.verts; i++) if (Math.hypot(P.getX(i) / S - hd[0], P.getZ(i) / S - hd[2]) < 0.035) top = Math.max(top, P.getY(i) / S); r.crown = group(B.head, 0, (top - hd[1]) * S, 0); } // top of the head, between ears or hat: the Mayor's top hat sits here
        const b = badge = group(B.chest, (bx - c[0]) * S, (by - c[1]) * S, (z + (girl ? -0.004 : 0.001) - c[2]) * S); b.rotation.set(d.badge ? d.badge[3] : girl ? -0.42 : -0.12, d.badge ? d.badge[4] : girl ? 0.2 : 0.26, 0);
        mesh(b, new T.TorusGeometry(bd * S / 2, bd * S * 0.05, 8, 32), M.trim, 0, 0, 0, false); logoPlane(b, bd * S * 0.96, M.logoRound, 0, 0, 0.004, false, true);
      };
      r.start = () => { const v = vroidReady[file]; if (v) ready(v); else loadVroid(file).then(ready).catch(e => console.warn(e.message)); };
      r.update = (t, speaking) => { r.animate({ t, dt: Math.min(0.05, Math.max(0.001, t - was)), speaking }); was = t; }; // therapy room and other places that only know "time + speaking"
      r.dispose = () => { for (const m of mats) m.dispose(); if (me) me.skeleton.dispose(); };
      return r;
    };
  }
  // ---------- April Fools: nobody is there. Only the round logo badge floats in the air... and the ground still shows the shadow of a person ----------
  function buildBadge(root, M) {
    const H = BUILT_HEIGHT, r = { neck: new T.Group(), arms: [new T.Group(), new T.Group()] }, y0 = H * 0.66, size = H * 0.24;
    const b = group(root, 0, y0, 0), ring = mesh(b, new T.TorusGeometry(size / 2, size * 0.055, 10, 40), M.shell, 0, 0, 0); ring.receiveShadow = false;
    mesh(b, new T.CylinderGeometry(size / 2, size / 2, size * 0.05, 40), M.trim, 0, 0, 0).rotation.x = Math.PI / 2;
    logoPlane(b, size * 0.94, M.logoRound, 0, 0, size * 0.032, false, true); logoPlane(b, size * 0.94, M.logoRound, 0, 0, -size * 0.032, true, true);
    const ghost = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), man = group(root, 0, 0, 0); // drawn into the shadow map only
    mesh(man, new T.SphereGeometry(H * 0.075, 12, 10), ghost, 0, H * 0.92, 0); mesh(man, new T.CapsuleGeometry(H * 0.095, H * 0.24, 4, 10), ghost, 0, H * 0.65, 0);
    for (const s of [-1, 1]) mesh(man, new T.CapsuleGeometry(H * 0.042, H * 0.4, 4, 8), ghost, s * H * 0.055, H * 0.24, 0);
    const arms = [-1, 1].map(s => { const a = group(man, s * H * 0.135, H * 0.8, 0); mesh(a, new T.CapsuleGeometry(H * 0.03, H * 0.3, 4, 8), ghost, 0, -H * 0.17, 0); return a; });
    let talk = 0, aim = 0, scale = 0;
    r.animate = o => {
      const k = 1 - Math.exp(-8 * (o.dt || 0.016)), w = o.t + (r.ph || 0); talk += ((o.speaking ? 1 : 0) - talk) * k; aim += ((o.point ? 1 : 0) - aim) * k;
      if (o.alive === false) { // the badge drops, bounces once and lies flat. o.sink = how far the town has already pulled the body into the ground
        if (!scale) scale = root.getWorldScale(new T.Vector3()).y || 1;
        const f = Math.min(1, (o.td || 0) / 0.2), f2 = Math.min(1, Math.max(0, ((o.td || 0) - 0.2) / 0.12)), lie = size * 0.06;
        b.position.set(0, lie + (y0 - lie) * (1 - f * f) + Math.sin(f2 * Math.PI) * H * 0.07 + (o.sink || 0) / scale, 0); b.rotation.set(-Math.PI / 2 * f, 0, (1 - f2) * f * 0.8); man.visible = false; return;
      }
      man.visible = true;
      b.position.set(Math.sin(w * 0.7) * H * 0.012, y0 + Math.sin(w * 1.6) * H * 0.014 + talk * Math.abs(Math.sin(o.t * 7.5)) * H * 0.075, aim * H * 0.16);
      b.rotation.set(talk * Math.sin(o.t * 7.5) * 0.12 - aim * 0.18, Math.sin(w * 0.8) * 0.3 * (1 - aim) * (1 - talk * 0.6), talk * Math.sin(o.t * 3.7) * 0.22);
      man.position.y = talk * Math.abs(Math.sin(o.t * 7.5)) * H * 0.03;
      arms[0].rotation.x = -talk * (0.8 + Math.sin(o.t * 6) * 0.5); arms[1].rotation.x = -talk * (0.8 - Math.sin(o.t * 6) * 0.5) * (1 - aim) - aim * 1.55;
    };
    let was = 0; r.update = (t, speaking) => { r.animate({ t, dt: Math.min(0.05, Math.max(0.001, t - was)), speaking }); was = t; };
    return r;
  }
  const preload = (kind) => kind === 'astro' ? loadAstro() : kind.indexOf('vroid:') === 0 ? Promise.all([loadVroid(kind.slice(6)), looksReady]) : kind.indexOf('model:') === 0 ? Promise.all([loadModel(kind.slice(6)), looksReady]).then(r => r[0]) : Promise.resolve();

  const KINDS = {
    screenie: { label: 'Screenie', blurb: 'TV head. The logo is the face, on the screen front and back.', build: buildScreenie },
    pip: { label: 'Pip', blurb: 'Round hover bot. Big round logo badge on the chest and the back.', build: buildPip },
    bolt: { label: 'Bolt', blurb: 'Boxy walker. Logo on the chest, the backpack and a flag on the antenna.', build: buildBolt },
    astro: { label: 'Astro', blurb: 'The astronaut. Round logo badge on the chest.', build: buildAstro },
    bitty: { label: 'Bitty', blurb: 'The simple one. Wide head with ^ ^ eyes; the logo is on the body and the back of the head.', build: buildBitty },
  };

  function build(kind, opts) {
    opts = opts || {};
    const k = KINDS[kind] || (kind === 'badge' ? { build: buildBadge } : kind && kind.indexOf('vroid:') === 0 ? { build: buildVroid(kind.slice(6)) } : kind && kind.indexOf('model:') === 0 ? { build: buildModel(kind.slice(6)) } : KINDS.screenie);
    const g = new T.Group(), root = new T.Group(); g.add(root);
    root.scale.setScalar((opts.height || BUILT_HEIGHT) / BUILT_HEIGHT);
    const M = materials(opts.color);
    const parts = k.build(root, M);
    const ph = opts.phase != null ? opts.phase : Math.random() * 6.28;
    parts.ph = ph; if (parts.start) parts.start();
    const api = {
      animate: parts.animate || null, // a body that moves itself (VRoid); the town calls this instead of its own arm swing
      get away() { return parts.away || null; }, // while dancing: how far the head is from its usual spot (metres), so the name tag can follow
      get crown() { return parts.crown || null; },
      get tall() { return parts.tall || 1; },
      get skirt() { return !!parts.skirt; }, get dress() { return !!parts.dress; }, // how high the name tag has to float (1 = normal)
      kind, group: g, root, materials: M, arms: parts.arms, neck: parts.neck, parts,
      setColor: (hex) => { M.setColor(hex); if (parts.setColor) parts.setColor(hex); },
      setLook: (key) => { applyLook(M, key); if (parts.setLook) parts.setLook(key); },   // Robot 4: per-seat screen + eye colours (see robot4-looks.json)
      setLogo: (tex) => {
        for (const m of [M.logo, M.logoRound]) { m.map = tex; m.needsUpdate = true; }
      },
      update: (t, speaking) => parts.update(t, !!speaking, ph),
      dispose: () => {
        if (parts.dispose) parts.dispose();
        g.traverse(o => o.geometry && !o.geometry.userData.shared && o.geometry.dispose());
        for (const key of Object.keys(M)) if (M[key] && M[key].isMaterial) M[key].dispose();
        for (const m of [M.logo, M.logoRound]) if (m.map) m.map.dispose();
      },
    };
    if (parts.setColor) parts.setColor(opts.color || '#ffffff');
    // the round badge gets its own round-cropped copy of the logo
    api.setLogoSource = (src, logoOpts) => {
      const sq = logoTexture(src, logoOpts), rd = logoTexture(src, Object.assign({}, logoOpts, { round: true }));
      for (const [m, t] of [[M.logo, sq], [M.logoRound, rd]]) { if (m.map) m.map.dispose(); m.map = t; m.needsUpdate = true; }
    };
    api.setLogoSource(opts.logo || '?', { bg: opts.logoBg });
    return api;
  }

  // where the model files are (relative to the page); call before the first model robot is built
  const setModelBase = (base) => { modelBase = base.replace(/\/?$/, '/'); };
  window.Robots = { blockMover, ARM, DIE, VROIDS, VROID_OWN, vroidFor, vroidPlain, vroidGeneric, VROID_GENERIC, KINDS, build, logoTexture, BUILT_HEIGHT, setModelBase, preload, looksVer: () => looksVer, getLooks: () => LOOKS, setLooks: (j) => { LOOKS = j || {}; looksVer++; } };
})();
