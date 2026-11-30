// Three.js 3D Candlelit Medieval Tavern Dice Table & Rigid-Body Physics Engine
(function (root) {
  'use strict';

  // Face value -> Euler rotation that puts that face pointing +Y (up toward camera)
  // BoxGeometry face order: 0:+X(3), 1:-X(4), 2:+Y(1), 3:-Y(6), 4:+Z(2), 5:-Z(5)
  const FACE_UP_QUATS = {};

  // Preload tabletop wood texture immediately while user is in the lobby (prevents any pop-in/flash!)
  const PLANK_TEX_URL = './assets/kcd-planks.jpg?v=10';
  const preloadedPlankImg = new Image();
  preloadedPlankImg.decoding = 'async';
  preloadedPlankImg.src = PLANK_TEX_URL;

  function initFaceQuats(THREE) {
    const map = {
      1: new THREE.Euler(0, 0, 0),
      6: new THREE.Euler(Math.PI, 0, 0),
      2: new THREE.Euler(-Math.PI / 2, 0, 0),
      5: new THREE.Euler(Math.PI / 2, 0, 0),
      3: new THREE.Euler(0, 0, Math.PI / 2),
      4: new THREE.Euler(0, 0, -Math.PI / 2),
    };
    for (const k of Object.keys(map)) {
      FACE_UP_QUATS[k] = new THREE.Quaternion().setFromEuler(map[k]);
    }
  }

  // ==================== PROCEDURAL PBR TEXTURES ====================
  function createRichOakTableTextures(THREE) {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 1024;
    const ctx = c.getContext('2d');

    const bumpC = document.createElement('canvas');
    bumpC.width = 512;
    bumpC.height = 512;
    const bctx = bumpC.getContext('2d');
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, 512, 512);

    // Warm rich aged honey-oak base gradient
    const bg = ctx.createRadialGradient(512, 480, 60, 512, 512, 740);
    bg.addColorStop(0, '#ab7338');
    bg.addColorStop(0.55, '#8e5a26');
    bg.addColorStop(1, '#683e16');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, 1024);

    // Individual plank tone variation (6 wide medieval oak planks)
    const plankCount = 6;
    const plankH = 1024 / plankCount;
    const plankTints = [
      'rgba(255, 210, 145, 0.05)',
      'rgba(45, 20, 5, 0.06)',
      'rgba(255, 220, 160, 0.03)',
      'rgba(35, 16, 4, 0.04)',
      'rgba(255, 205, 140, 0.05)',
      'rgba(40, 18, 5, 0.07)',
    ];
    for (let p = 0; p < plankCount; p++) {
      ctx.fillStyle = plankTints[p % plankTints.length];
      ctx.fillRect(0, p * plankH, 1024, plankH);
    }

    // Fine organic wood grain fibers + matching bump lines
    for (let y = 0; y < 1024; y += 2) {
      const wave = Math.sin(y * 0.025) * 14 + Math.cos(y * 0.009) * 22;
      const isDark = y % 4 === 0;
      ctx.strokeStyle = isDark ? 'rgba(56, 28, 8, 0.34)' : 'rgba(255, 226, 175, 0.09)';
      ctx.lineWidth = 1 + Math.random() * 1.9;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(340, y + wave * 0.5, 680, y - wave * 0.5, 1024, y);
      ctx.stroke();

      if (y % 4 === 0) {
        bctx.strokeStyle = isDark ? 'rgba(90,90,90,0.4)' : 'rgba(165,165,165,0.35)';
        bctx.lineWidth = 1;
        bctx.beginPath();
        bctx.moveTo(0, y / 2);
        bctx.lineTo(512, y / 2);
        bctx.stroke();
      }
    }

    // Natural oak wood knots
    const knots = [
      [210, 260, 34, 13],
      [790, 410, 28, 11],
      [340, 740, 38, 14],
      [720, 860, 26, 10],
    ];
    knots.forEach(([kx, ky, rx, ry]) => {
      const g = ctx.createRadialGradient(kx, ky, 2, kx, ky, rx);
      g.addColorStop(0, 'rgba(42, 19, 5, 0.58)');
      g.addColorStop(0.55, 'rgba(68, 34, 10, 0.28)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(kx, ky, rx, ry, 0.08, 0, Math.PI * 2);
      ctx.fill();
    });

    // Subtle handcrafted plank seams
    for (let i = 1; i < plankCount; i++) {
      const py = Math.round(i * plankH);
      ctx.fillStyle = 'rgba(28, 12, 3, 0.65)';
      ctx.fillRect(0, py - 1, 1024, 3);
      ctx.fillStyle = 'rgba(255, 224, 170, 0.1)';
      ctx.fillRect(0, py + 2, 1024, 1.5);

      bctx.fillStyle = '#2a2a2a';
      bctx.fillRect(0, Math.round(py / 2), 512, 2);
    }

    // Subtle aged surface scratches & patina
    ctx.strokeStyle = 'rgba(255, 225, 175, 0.07)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 40; i++) {
      const sx = Math.random() * 1024;
      const sy = Math.random() * 1024;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (Math.random() * 80 - 40), sy + (Math.random() * 26 - 13));
      ctx.stroke();
    }

    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const bumpMap = new THREE.CanvasTexture(bumpC);
    return { map, bumpMap };
  }

  function createWoodTexture(THREE, baseHex, darkHex, planks = 2) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 512, 512);

    for (let y = 0; y < 512; y += 2) {
      const wave = Math.sin(y * 0.045) * 8 + Math.cos(y * 0.015) * 14;
      ctx.strokeStyle = y % 4 === 0 ? darkHex : 'rgba(255, 215, 160, 0.06)';
      ctx.globalAlpha = 0.16 + Math.random() * 0.14;
      ctx.lineWidth = 1 + Math.random() * 1.6;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(170, y + wave * 0.5, 340, y - wave * 0.5, 512, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  function createTavernClothTexture(THREE) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');

    // Classic deep medieval olive-emerald tavern baize cloth (clean, refined, high contrast for ivory dice)
    const bg = ctx.createRadialGradient(256, 240, 35, 256, 256, 370);
    bg.addColorStop(0, '#364d2b');
    bg.addColorStop(0.65, '#26381e');
    bg.addColorStop(1, '#182513');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle woven square grid
    ctx.strokeStyle = 'rgba(10, 18, 7, 0.34)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 512; i += 24) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }

    // Fine wool felt micro-grain
    for (let i = 0; i < 3600; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255, 244, 210, 0.032)' : 'rgba(0, 0, 0, 0.055)';
      ctx.fillRect(x, y, 2, 2);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2.2, 2.6);
    return tex;
  }

  function createTurnedWoodCupTextures(THREE) {
    // High-craft matte lathe-turned medieval oak wood texture + bump map (zero plastic sheen!)
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');

    const bc = document.createElement('canvas');
    bc.width = 512;
    bc.height = 512;
    const bctx = bc.getContext('2d');
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, 512, 512);

    // Warm natural raw/oiled oak wood base (matching KCD wooden cup in reference screenshot 2)
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#96612d');
    grad.addColorStop(0.28, '#875424');
    grad.addColorStop(0.52, '#693d16'); // darker carved middle waist band
    grad.addColorStop(0.68, '#8b5727');
    grad.addColorStop(1, '#75461c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Fine vertical & slightly swirling natural oak wood grain
    for (let x = 0; x < 512; x += 2) {
      const wave = Math.sin(x * 0.06) * 5;
      const dark = x % 4 === 0;
      ctx.strokeStyle = dark ? 'rgba(42, 20, 6, 0.28)' : 'rgba(235, 185, 125, 0.08)';
      ctx.lineWidth = 1 + Math.random() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + wave, 170, x - wave, 340, x, 512);
      ctx.stroke();

      bctx.strokeStyle = dark ? 'rgba(95,95,95,0.4)' : 'rgba(155,155,155,0.35)';
      bctx.lineWidth = 1;
      bctx.beginPath();
      bctx.moveTo(x, 0);
      bctx.lineTo(x, 512);
      bctx.stroke();
    }

    // Horizontal lathe-turned decorative grooves (like the carved bands on the KCD cup!)
    const grooves = [78, 92, 215, 232, 325, 342, 430];
    grooves.forEach((gy) => {
      ctx.fillStyle = 'rgba(28, 13, 4, 0.55)';
      ctx.fillRect(0, gy, 512, 5);
      ctx.fillStyle = 'rgba(225, 175, 115, 0.14)';
      ctx.fillRect(0, gy + 5, 512, 3);

      bctx.fillStyle = '#202020';
      bctx.fillRect(0, gy, 512, 6);
      bctx.fillStyle = '#d0d0d0';
      bctx.fillRect(0, gy + 6, 512, 3);
    });

    // Subtle organic wood surface pores & wear
    for (let i = 0; i < 2400; i++) {
      const px = Math.random() * 512;
      const py = Math.random() * 512;
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(35, 16, 4, 0.12)' : 'rgba(220, 170, 110, 0.06)';
      ctx.fillRect(px, py, 2, 3);
    }

    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const bumpMap = new THREE.CanvasTexture(bc);
    return { map, bumpMap };
  }

  function createDieFaceTexture(THREE, value) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');

    // Clean, creamy antique ivory bone surface (matching reference screenshot — NO harsh dark box border!)
    const bg = ctx.createRadialGradient(118, 112, 20, 128, 128, 195);
    bg.addColorStop(0, '#f2e6c6');
    bg.addColorStop(0.75, '#e5d4a8');
    bg.addColorStop(1, '#d4be8c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 256);

    // Very subtle natural bone patina
    for (let i = 0; i < 240; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(110, 78, 38, 0.045)' : 'rgba(255, 252, 240, 0.06)';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }

    // Crisp, well-proportioned circular espresso-brown pips (exact match to reference bone dice)
    const L = 70, M = 128, R = 186;
    const coords = {
      1: [[M, M]],
      2: [[L, L], [R, R]],
      3: [[L, L], [M, M], [R, R]],
      4: [[L, L], [R, L], [L, R], [R, R]],
      5: [[L, L], [R, L], [M, M], [L, R], [R, R]],
      6: [[L, L], [R, L], [L, M], [R, M], [L, R], [R, R]],
    }[value];

    const radius = value === 1 ? 19 : 16.5;

    coords.forEach(([px, py]) => {
      // Soft carved lip
      ctx.fillStyle = 'rgba(255, 250, 236, 0.35)';
      ctx.beginPath();
      ctx.arc(px + 1, py + 1.5, radius + 1.2, 0, Math.PI * 2);
      ctx.fill();

      // Deep espresso-brown recessed pip
      const pg = ctx.createRadialGradient(px - 2, py - 2, 1.5, px, py, radius);
      pg.addColorStop(0, '#3a1f0e');
      pg.addColorStop(0.7, '#221006');
      pg.addColorStop(1, '#120702');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
    });

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  // Smooth rounded-edge 3D bone cube geometry (chunky, tactile, catches warm light on bevels)
  function createBeveledDieGeometry(THREE, size = 1.12) {
    const geom = new THREE.BoxGeometry(size, size, size, 6, 6, 6);
    const pos = geom.attributes.position;
    const half = size / 2;
    const bevel = 0.13;
    const v = new THREE.Vector3();

    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const ax = Math.abs(v.x);
      const ay = Math.abs(v.y);
      const az = Math.abs(v.z);
      const inner = half - bevel;
      if (ax > inner && ay > inner && az > inner) {
        const cx = Math.sign(v.x) * inner;
        const cy = Math.sign(v.y) * inner;
        const cz = Math.sign(v.z) * inner;
        const dir = new THREE.Vector3(v.x - cx, v.y - cy, v.z - cz).normalize();
        v.set(cx + dir.x * bevel, cy + dir.y * bevel, cz + dir.z * bevel);
      } else if (ax > inner && ay > inner) {
        const cx = Math.sign(v.x) * inner;
        const cy = Math.sign(v.y) * inner;
        const len = Math.hypot(v.x - cx, v.y - cy) || 1;
        v.x = cx + ((v.x - cx) / len) * bevel;
        v.y = cy + ((v.y - cy) / len) * bevel;
      } else if (ax > inner && az > inner) {
        const cx = Math.sign(v.x) * inner;
        const cz = Math.sign(v.z) * inner;
        const len = Math.hypot(v.x - cx, v.z - cz) || 1;
        v.x = cx + ((v.x - cx) / len) * bevel;
        v.z = cz + ((v.z - cz) / len) * bevel;
      } else if (ay > inner && az > inner) {
        const cy = Math.sign(v.y) * inner;
        const cz = Math.sign(v.z) * inner;
        const len = Math.hypot(v.y - cy, v.z - cz) || 1;
        v.y = cy + ((v.y - cy) / len) * bevel;
        v.z = cz + ((v.z - cz) / len) * bevel;
      }
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geom.computeVertexNormals();
    geom.computeBoundingBox();
    geom.computeBoundingSphere();
    return geom;
  }

  // ==================== MAIN 3D ENGINE ====================
  class TavernScene3D {
    constructor(container, callbacks = {}) {
      this.container = container;
      this.callbacks = callbacks; // { onDieClick(index), onCupPointerDown(e) }
      this.THREE = root.THREE;
      if (!this.THREE) {
        console.error('Three.js not loaded');
        return;
      }

      initFaceQuats(this.THREE);

      // Compact mobile-safe bounds so dice & cup NEVER overflow narrow portrait screens
      this.TRAY_HALF_W = 2.25;
      this.TRAY_HALF_H = 2.85;
      this.TRAY_CENTER_Z = 0.65;
      this.DIE_SIZE = 0.86;
      this.DIE_HALF = this.DIE_SIZE / 2;
      this.LEDGE_Z = -3.15; // recessed scoring strip at top of cloth table

      this.dice = []; // active rolled dice objects
      this.keptMeshes = []; // dice already locked earlier in turn
      this.isSimulatingRoll = false;
      this.rollSettleCallback = null;
      this.rollStartTime = 0;

      // 3D Cup state
      this.cupMode = 'idle'; // idle | physics | slamming | hidden
      this.cupPhys = {
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        rx: 0, rz: 0, vrx: 0, vrz: 0,
        targetLift: 0,
      };
      this.cupAnim = { t: 0, startPos: null, endPos: null, startRot: null, endRot: null };
      this.lastImpactSound = 0;
      this.clock = new this.THREE.Clock();

      this._initScene();
      this._buildTableAndTray();
      this._buildLeatherCup();
      this._initDieAssets();
      this._bindEvents();
      this._animate();
    }

    _initScene() {
      const THREE = this.THREE;
      const w = this.container.clientWidth || 380;
      const h = this.container.clientHeight || 500;

      this.scene = new THREE.Scene();

      this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 60);
      this._updateCameraForAspect(w / h);

      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(w, h);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.24;

      this.container.innerHTML = '';
      this.container.appendChild(this.renderer.domElement);

      // Bright, clear warm tavern daylight / overhead lantern illumination
      const hemi = new THREE.HemisphereLight(0xfff4df, 0x6e4722, 0.92);
      this.scene.add(hemi);

      const ambient = new THREE.AmbientLight(0xffedd2, 0.55);
      this.scene.add(ambient);

      // Main warm overhead directional key light
      const dirLight = new THREE.DirectionalLight(0xfff1d6, 1.35);
      dirLight.position.set(-2.2, 12.5, 4.2);
      dirLight.castShadow = true;
      dirLight.shadow.mapSize.set(1024, 1024);
      dirLight.shadow.camera.near = 2;
      dirLight.shadow.camera.far = 26;
      const d = 6.5;
      dirLight.shadow.camera.left = -d;
      dirLight.shadow.camera.right = d;
      dirLight.shadow.camera.top = d;
      dirLight.shadow.camera.bottom = -d;
      dirLight.shadow.bias = -0.001;
      this.scene.add(dirLight);

      // Soft warm rim fill light from opposite side so dice cup & dice sides stay crisp
      const fillLight = new THREE.DirectionalLight(0xffd7a3, 0.55);
      fillLight.position.set(4.5, 8.0, -3.5);
      this.scene.add(fillLight);

      this.raycaster = new THREE.Raycaster();
      this.pointerNDC = new THREE.Vector2();
    }

    _updateCameraForAspect(aspect) {
      // Automatically pull camera back on narrow portrait phones so all 6 dice & cup fit cleanly
      const safeAspect = Math.max(0.45, Math.min(1.4, aspect || 0.65));
      const extraPull = safeAspect < 0.78 ? (0.78 - safeAspect) * 9.5 : 0;
      this.camera.aspect = aspect;
      this.camera.position.set(0, 12.2 + extraPull, 3.0 + extraPull * 0.22);
      this.camera.lookAt(0, 0, -0.15);
      this.camera.updateProjectionMatrix();
    }

    _buildTableAndTray() {
      const THREE = this.THREE;

      // Use preloaded photorealistic KCD oak planks texture synchronously on frame 1 (zero flash!)
      const tableMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.78,
        metalness: 0.01,
      });

      const applyLoadedPlanks = () => {
        const photoTex = new THREE.Texture(preloadedPlankImg);
        photoTex.colorSpace = THREE.SRGBColorSpace;
        photoTex.anisotropy = 4;
        photoTex.needsUpdate = true;
        tableMat.map = photoTex;
        tableMat.color.setHex(0xffffff);
        tableMat.needsUpdate = true;
      };

      if (preloadedPlankImg.complete && preloadedPlankImg.naturalWidth > 0) {
        applyLoadedPlanks();
      } else {
        // Warm matching solid oak base color until image finishes (avoids jarring texture swap)
        tableMat.color.setHex(0x6e431c);
        preloadedPlankImg.addEventListener('load', applyLoadedPlanks, { once: true });
      }

      const tableMesh = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), tableMat);
      tableMesh.rotation.x = -Math.PI / 2;
      tableMesh.position.y = 0;
      tableMesh.receiveShadow = true;
      this.scene.add(tableMesh);
    }

    _buildLeatherCup() {
      const THREE = this.THREE;
      const { map: woodMap, bumpMap: woodBump } = createTurnedWoodCupTextures(THREE);

      this.cupGroup = new THREE.Group();

      // Pure matte turned-wood material (roughness 0.90, metalness 0.0 -> zero plastic look!)
      const woodMat = new THREE.MeshStandardMaterial({
        map: woodMap,
        bumpMap: woodBump,
        bumpScale: 0.055,
        roughness: 0.9,
        metalness: 0.0,
      });

      // Flat solid wood-grain top texture (concentric turned oak rings so it NEVER looks like a bowl!)
      const topC = document.createElement('canvas');
      topC.width = 256;
      topC.height = 256;
      const tctx = topC.getContext('2d');
      tctx.fillStyle = '#8b5727';
      tctx.fillRect(0, 0, 256, 256);
      for (let r = 12; r < 126; r += 7) {
        tctx.strokeStyle = r % 14 === 0 ? 'rgba(46, 22, 7, 0.28)' : 'rgba(230, 180, 120, 0.1)';
        tctx.lineWidth = 2;
        tctx.beginPath();
        tctx.arc(128, 128, r, 0, Math.PI * 2);
        tctx.stroke();
      }
      for (let y = 0; y < 256; y += 3) {
        tctx.strokeStyle = 'rgba(40, 18, 5, 0.14)';
        tctx.lineWidth = 1;
        tctx.beginPath();
        tctx.moveTo(0, y);
        tctx.lineTo(256, y);
        tctx.stroke();
      }
      const topTex = new THREE.CanvasTexture(topC);
      topTex.colorSpace = THREE.SRGBColorSpace;
      const topWoodMat = new THREE.MeshStandardMaterial({
        map: topTex,
        roughness: 0.88,
        metalness: 0.0,
      });

      // Inverted lathe-turned medieval wooden dice cup (flat solid wooden base facing UP, rim resting on table)
      const pts = [
        new THREE.Vector2(0.86, 0.0),   // wooden rim resting on table
        new THREE.Vector2(0.89, 0.12),  // rounded lip bead
        new THREE.Vector2(0.84, 0.28),
        new THREE.Vector2(0.82, 0.62),  // lower carved waist
        new THREE.Vector2(0.76, 0.84),  // lathe waist groove
        new THREE.Vector2(0.79, 1.15),  // mid body
        new THREE.Vector2(0.81, 1.48),  // upper bead
        new THREE.Vector2(0.78, 1.72),  // tapered top shoulder
        new THREE.Vector2(0.72, 1.84),  // crisp flat top bevel
        new THREE.Vector2(0.0, 1.84),   // completely flat solid wooden top!
      ];

      const cupGeo = new THREE.LatheGeometry(pts, 36);
      const cupMesh = new THREE.Mesh(cupGeo, woodMat);
      cupMesh.castShadow = true;
      cupMesh.receiveShadow = true;
      this.cupGroup.add(cupMesh);

      // Flat solid turned-wood top face cap
      const flatTop = new THREE.Mesh(new THREE.CircleGeometry(0.73, 36), topWoodMat);
      flatTop.rotation.x = -Math.PI / 2;
      flatTop.position.y = 1.845;
      flatTop.receiveShadow = true;
      this.cupGroup.add(flatTop);

      this.cupGroup.position.set(0, 0.01, this.TRAY_CENTER_Z);
      this.scene.add(this.cupGroup);
    }

    _initDieAssets() {
      const THREE = this.THREE;
      this.dieGeo = createBeveledDieGeometry(THREE, this.DIE_SIZE);

      // BoxGeometry face order: +X(3), -X(4), +Y(1), -Y(6), +Z(2), -Z(5)
      const faceVals = [3, 4, 1, 6, 2, 5];
      this.dieMaterials = faceVals.map((val) => {
        const tex = createDieFaceTexture(THREE, val);
        return new THREE.MeshStandardMaterial({
          map: tex,
          roughness: 0.44,
          metalness: 0.04,
        });
      });

      this.dieSelectedMaterials = faceVals.map((val) => {
        const tex = createDieFaceTexture(THREE, val);
        return new THREE.MeshStandardMaterial({
          map: tex,
          roughness: 0.36,
          metalness: 0.06,
          emissive: new THREE.Color(0x52360c),
          emissiveIntensity: 0.38,
        });
      });

      this.dieFarkleMaterials = faceVals.map((val) => {
        const tex = createDieFaceTexture(THREE, val);
        return new THREE.MeshStandardMaterial({
          map: tex,
          color: new THREE.Color(0xb8a299),
          roughness: 0.72,
          metalness: 0.02,
        });
      });
    }

    _createDieMesh(value) {
      const mesh = new this.THREE.Mesh(this.dieGeo, this.dieMaterials);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { value };
      return mesh;
    }

    // ==================== PUBLIC API ====================
    showCupIdle() {
      this.cupMode = 'idle';
      this.cupGroup.visible = true;
      this.cupPhys = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0, vrx: 0, vrz: 0, targetLift: 0 };
      this.cupGroup.position.set(0, 0.02, this.TRAY_CENTER_Z);
      this.cupGroup.rotation.set(0, 0, 0);
    }

    hideCup() {
      this.cupMode = 'hidden';
      this.cupGroup.visible = false;
    }

    applyCupMotion(ax, ay, intensity) {
      this.cupMode = 'physics';
      this.cupGroup.visible = true;
      this.cupPhys.targetLift = 1.05 + intensity * 0.55;
      this.cupPhys.vx += Math.max(-0.55, Math.min(0.55, ax * 0.042));
      this.cupPhys.vz += Math.max(-0.48, Math.min(0.48, ay * 0.036));
      this.cupPhys.vrz += Math.max(-0.35, Math.min(0.35, -ax * 0.028));
      this.cupPhys.vrx += Math.max(-0.32, Math.min(0.32, ay * 0.022));
    }

    relaxCup() {
      this.cupPhys.targetLift = 0;
    }

    clearRolledDice() {
      this.dice.forEach((d) => this.scene.remove(d.mesh));
      this.dice = [];
      this.isSimulatingRoll = false;
      this.rollSettleCallback = null;
    }

    clearAllDice() {
      this.clearRolledDice();
      this.keptMeshes.forEach((m) => this.scene.remove(m));
      this.keptMeshes = [];
    }

    // Render already-locked dice from earlier rolls on the wooden ledge
    syncKeptDice(keptValues) {
      this.keptMeshes.forEach((m) => this.scene.remove(m));
      this.keptMeshes = [];
      if (!Array.isArray(keptValues)) return;

      keptValues.forEach((val, idx) => {
        const mesh = this._createDieMesh(val);
        const pos = this._getLedgeSlotPosition(idx);
        mesh.position.set(pos.x, pos.y, pos.z);
        mesh.quaternion.copy(FACE_UP_QUATS[val]);
        mesh.scale.setScalar(0.8);
        this.scene.add(mesh);
        this.keptMeshes.push(mesh);
      });
    }

    // Static restore (e.g., after page state sync without rolling)
    setRolledDiceStatic(values, selectedIndices = [], isFarkle = false) {
      if (this.isSimulatingRoll) return;
      const sameVals =
        this.dice.length === values.length &&
        this.dice.every((d, i) => d.value === values[i]);

      if (!sameVals) {
        this.clearRolledDice();
        values.forEach((val, idx) => {
          const mesh = this._createDieMesh(val);
          const col = idx % 3;
          const row = Math.floor(idx / 3);
          const tx = (col - 1) * 1.45 + (Math.random() * 0.25 - 0.12);
          const tz = this.TRAY_CENTER_Z + (row - 0.5) * 1.55 + (Math.random() * 0.25 - 0.12);
          const yaw = (Math.random() * 0.5 - 0.25);
          const q = new this.THREE.Quaternion()
            .setFromAxisAngle(new this.THREE.Vector3(0, 1, 0), yaw)
            .multiply(FACE_UP_QUATS[val]);

          mesh.position.set(tx, this.DIE_HALF + 0.01, tz);
          mesh.quaternion.copy(q);
          mesh.userData = { index: idx, value: val };
          this.scene.add(mesh);

          this.dice.push({
            index: idx,
            value: val,
            mesh,
            trayPos: new this.THREE.Vector3(tx, this.DIE_HALF + 0.01, tz),
            trayQuat: q.clone(),
            selected: false,
            lerp: null,
            vel: new this.THREE.Vector3(),
            angVel: new this.THREE.Vector3(),
            settled: true,
          });
        });
      }

      this.updateSelectionVisuals(selectedIndices, isFarkle);
    }

    // Slam 3D cup -> anticipation pause -> lift & pour -> real 3D rigid-body dice collision roll!
    slamAndRoll(values, onSettled) {
      const THREE = this.THREE;
      this.clearRolledDice();
      this.cupMode = 'slamming';
      this.cupGroup.visible = true;
      this.cupGroup.position.set(0, 1.45, this.TRAY_CENTER_Z);
      this.cupGroup.rotation.set(0, 0, -0.08);
      this.cupAnim = { phase: 'slam', t: 0 };

      this.rollSettleCallback = onSettled;

      // 1) Slam down (240ms) -> SoundFX.playCupSlam
      setTimeout(() => {
        if (root.SoundFX) root.SoundFX.playCupSlam();
      }, 150);

      // 2) Anticipation pause (250ms) -> Lift cup & physically launch 3D dice!
      setTimeout(() => {
        this.cupAnim = { phase: 'lift', t: 0 };
        if (root.SoundFX) root.SoundFX.playCupOpen(values.length);
        this._spawnRollingDice(values);
      }, 480);
    }

    _spawnRollingDice(values) {
      const THREE = this.THREE;
      // Clear previous dice meshes WITHOUT clearing this.rollSettleCallback!
      this.dice.forEach((d) => this.scene.remove(d.mesh));
      this.dice = [];
      this.isSimulatingRoll = true;
      this.rollStartTime = performance.now();

      const count = values.length;
      values.forEach((val, idx) => {
        const mesh = this._createDieMesh(val);
        mesh.userData = { index: idx, value: val };

        // Start clustered under the lifted cup, staggered slightly in height
        const angle = (idx / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.5;
        const r = count === 1 ? 0 : 0.42 + Math.random() * 0.28;
        mesh.position.set(
          Math.cos(angle) * r,
          0.95 + idx * 0.22 + Math.random() * 0.2,
          this.TRAY_CENTER_Z + Math.sin(angle) * r
        );
        mesh.rotation.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
        this.scene.add(mesh);

        // Outward tumble velocity so dice scatter, bounce off wooden walls & collide!
        const speed = 3.2 + Math.random() * 3.4;
        const vel = new THREE.Vector3(
          Math.cos(angle) * speed + (Math.random() - 0.5) * 2.2,
          1.4 + Math.random() * 1.8,
          Math.sin(angle) * speed + (Math.random() - 0.5) * 2.2
        );
        const angVel = new THREE.Vector3(
          (Math.random() - 0.5) * 18,
          (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 18
        );

        const finalYaw = Math.random() * Math.PI * 2;
        const targetQuat = new THREE.Quaternion()
          .setFromAxisAngle(new THREE.Vector3(0, 1, 0), finalYaw)
          .multiply(FACE_UP_QUATS[val]);

        this.dice.push({
          index: idx,
          value: val,
          mesh,
          vel,
          angVel,
          targetQuat,
          trayPos: mesh.position.clone(),
          trayQuat: targetQuat.clone(),
          selected: false,
          lerp: null,
          settled: false,
          bounces: 0,
        });
      });
    }

    _getLedgeSlotPosition(slotIdx) {
      // Picked dice rest directly on the seamless wooden tabletop (no box/rail disconnect!)
      const spacing = 0.82;
      const startX = -2.05;
      return {
        x: startX + slotIdx * spacing,
        y: (this.DIE_HALF * 0.84) + 0.01,
        z: this.LEDGE_Z,
      };
    }

    // Physically lift selected dice off the tray and place them onto the wooden scoring ledge!
    updateSelectionVisuals(selectedIndices = [], isFarkle = false) {
      const THREE = this.THREE;
      const keptOffset = this.keptMeshes.length;

      this.dice.forEach((d, idx) => {
        const selOrder = selectedIndices.indexOf(idx);
        const shouldBeSelected = selOrder >= 0;

        if (isFarkle) {
          d.mesh.material = this.dieFarkleMaterials;
        } else {
          d.mesh.material = shouldBeSelected ? this.dieSelectedMaterials : this.dieMaterials;
        }

        if (shouldBeSelected) {
          const slot = this._getLedgeSlotPosition(keptOffset + selOrder);
          const targetPos = new THREE.Vector3(slot.x, slot.y, slot.z);
          const targetQuat = FACE_UP_QUATS[d.value].clone();

          if (!d.selected || !d.lerp || d.lerp.toPos.distanceTo(targetPos) > 0.05) {
            d.lerp = {
              t: 0,
              duration: 0.3,
              fromPos: d.mesh.position.clone(),
              toPos: targetPos,
              fromQuat: d.mesh.quaternion.clone(),
              toQuat: targetQuat,
              fromScale: d.mesh.scale.x,
              toScale: 0.8,
              arcHeight: 1.45,
            };
          }
          d.selected = true;
        } else if (d.selected) {
          // Physically hop back from ledge onto its resting spot in the wooden tray
          d.lerp = {
            t: 0,
            duration: 0.28,
            fromPos: d.mesh.position.clone(),
            toPos: d.trayPos.clone(),
            fromQuat: d.mesh.quaternion.clone(),
            toQuat: d.trayQuat.clone(),
            fromScale: d.mesh.scale.x,
            toScale: 1.0,
            arcHeight: 1.25,
          };
          d.selected = false;
        }
      });
    }

    // ==================== PHYSICS & RENDER LOOP ====================
    _stepDicePhysics(dt) {
      if (!this.isSimulatingRoll) return;
      const THREE = this.THREE;
      const elapsed = (performance.now() - this.rollStartTime) / 1000;

      const GRAVITY = -26.0;
      const floorY = this.DIE_HALF + 0.01;
      const minX = -this.TRAY_HALF_W + this.DIE_HALF + 0.06;
      const maxX = this.TRAY_HALF_W - this.DIE_HALF - 0.06;
      const minZ = this.TRAY_CENTER_Z - this.TRAY_HALF_H + this.DIE_HALF + 0.06;
      const maxZ = this.TRAY_CENTER_Z + this.TRAY_HALF_H - this.DIE_HALF - 0.06;

      let allSettled = true;

      for (let i = 0; i < this.dice.length; i++) {
        const d = this.dice[i];
        if (d.settled) continue;

        // Gravity & integration
        d.vel.y += GRAVITY * dt;
        d.mesh.position.addScaledVector(d.vel, dt);

        // Floor bounce & friction
        if (d.mesh.position.y <= floorY) {
          d.mesh.position.y = floorY;
          if (Math.abs(d.vel.y) > 0.85) {
            const impact = Math.min(1, Math.abs(d.vel.y) / 9);
            d.vel.y = -d.vel.y * 0.42;
            d.bounces++;
            this._playImpactSound(impact);
          } else {
            d.vel.y = 0;
          }
          // Floor rolling friction
          const fric = Math.pow(0.14, dt);
          d.vel.x *= fric;
          d.vel.z *= fric;
          d.angVel.multiplyScalar(Math.pow(0.12, dt));
        }

        // 4 Wooden Tray Wall Collisions
        if (d.mesh.position.x < minX) {
          d.mesh.position.x = minX;
          if (Math.abs(d.vel.x) > 0.7) this._playImpactSound(Math.min(1, Math.abs(d.vel.x) / 8));
          d.vel.x = Math.abs(d.vel.x) * 0.58;
          d.angVel.z -= d.vel.x * 1.2;
        } else if (d.mesh.position.x > maxX) {
          d.mesh.position.x = maxX;
          if (Math.abs(d.vel.x) > 0.7) this._playImpactSound(Math.min(1, Math.abs(d.vel.x) / 8));
          d.vel.x = -Math.abs(d.vel.x) * 0.58;
          d.angVel.z += d.vel.x * 1.2;
        }

        if (d.mesh.position.z < minZ) {
          d.mesh.position.z = minZ;
          if (Math.abs(d.vel.z) > 0.7) this._playImpactSound(Math.min(1, Math.abs(d.vel.z) / 8));
          d.vel.z = Math.abs(d.vel.z) * 0.58;
          d.angVel.x += d.vel.z * 1.2;
        } else if (d.mesh.position.z > maxZ) {
          d.mesh.position.z = maxZ;
          if (Math.abs(d.vel.z) > 0.7) this._playImpactSound(Math.min(1, Math.abs(d.vel.z) / 8));
          d.vel.z = -Math.abs(d.vel.z) * 0.58;
          d.angVel.x -= d.vel.z * 1.2;
        }

        // 3D tumble rotation + smooth deterministic face-up guidance as it slows
        const speed = d.vel.length();
        const spin = d.angVel.length();

        if (elapsed > 0.42 && speed < 3.4) {
          const blend = Math.min(1, dt * (5.5 + elapsed * 3.2));
          d.mesh.quaternion.slerp(d.targetQuat, blend);
          d.angVel.multiplyScalar(0.82);
        } else {
          const dq = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(d.angVel.x * dt, d.angVel.y * dt, d.angVel.z * dt)
          );
          d.mesh.quaternion.premultiply(dq);
        }

        const isResting =
          d.mesh.position.y <= floorY + 0.01 &&
          speed < 0.16 &&
          spin < 0.4 &&
          d.mesh.quaternion.angleTo(d.targetQuat) < 0.04;

        if (isResting || elapsed > 1.85) {
          d.mesh.position.y = floorY;
          d.mesh.quaternion.copy(d.targetQuat);
          d.vel.set(0, 0, 0);
          d.angVel.set(0, 0, 0);
          d.trayPos.copy(d.mesh.position);
          d.trayQuat.copy(d.targetQuat);
          d.settled = true;
        } else {
          allSettled = false;
        }
      }

      // Die-to-Die 3D Elastic Collisions!
      const minDist = this.DIE_SIZE * 1.14;
      for (let i = 0; i < this.dice.length; i++) {
        for (let j = i + 1; j < this.dice.length; j++) {
          const a = this.dice[i];
          const b = this.dice[j];
          const dx = b.mesh.position.x - a.mesh.position.x;
          const dz = b.mesh.position.z - a.mesh.position.z;
          const dy = b.mesh.position.y - a.mesh.position.y;
          const dist = Math.hypot(dx, dy, dz);

          if (dist > 0.0001 && dist < minDist) {
            const overlap = (minDist - dist) * 0.52;
            const nx = dx / dist;
            const nz = dz / dist;

            a.mesh.position.x -= nx * overlap;
            a.mesh.position.z -= nz * overlap;
            b.mesh.position.x += nx * overlap;
            b.mesh.position.z += nz * overlap;

            // Relative velocity along normal
            const rvx = b.vel.x - a.vel.x;
            const rvz = b.vel.z - a.vel.z;
            const velAlongNormal = rvx * nx + rvz * nz;

            if (velAlongNormal < 0) {
              const restitution = 0.65;
              const jImp = (-(1 + restitution) * velAlongNormal) * 0.5;
              a.vel.x -= jImp * nx;
              a.vel.z -= jImp * nz;
              b.vel.x += jImp * nx;
              b.vel.z += jImp * nz;

              a.angVel.y += (Math.random() - 0.5) * 4;
              b.angVel.y += (Math.random() - 0.5) * 4;

              if (Math.abs(velAlongNormal) > 0.8) {
                this._playImpactSound(Math.min(1, Math.abs(velAlongNormal) / 7));
              }
            }
          }
        }
      }

      if (allSettled) {
        this.isSimulatingRoll = false;
        const cb = this.rollSettleCallback;
        this.rollSettleCallback = null;
        if (typeof cb === 'function') cb();
      }
    }

    _playImpactSound(intensity) {
      const now = performance.now();
      if (now - this.lastImpactSound < 42) return;
      this.lastImpactSound = now;
      if (root.SoundFX) {
        root.SoundFX.playDieClick(0, 0.1 + intensity * 0.22, 0.88 + Math.random() * 0.28);
      }
    }

    _stepSelectionArcs(dt) {
      for (const d of this.dice) {
        if (!d.lerp) continue;
        d.lerp.t += dt / d.lerp.duration;
        const p = Math.min(1, d.lerp.t);
        // Smooth ease-out cubic
        const ease = 1 - Math.pow(1 - p, 3);

        d.mesh.position.lerpVectors(d.lerp.fromPos, d.lerp.toPos, ease);
        // Parabolic lift arc (feels like a hand picking the die up and setting it on the ledge!)
        d.mesh.position.y += Math.sin(p * Math.PI) * d.lerp.arcHeight;
        d.mesh.quaternion.slerpQuaternions(d.lerp.fromQuat, d.lerp.toQuat, ease);
        const s = d.lerp.fromScale + (d.lerp.toScale - d.lerp.fromScale) * ease;
        d.mesh.scale.setScalar(s);

        if (p >= 1) {
          d.lerp = null;
        }
      }
    }

    _stepCup(dt, elapsed) {
      if (!this.cupGroup.visible) return;

      if (this.cupMode === 'idle') {
        this.cupGroup.position.set(0, 0.03 + Math.sin(elapsed * 2.2) * 0.05, this.TRAY_CENTER_Z);
        this.cupGroup.rotation.set(0, 0, Math.sin(elapsed * 1.4) * 0.015);
      } else if (this.cupMode === 'physics') {
        const p = this.cupPhys;
        const k = 0.22;
        const damp = 0.74;
        p.vx = (p.vx - p.x * k) * damp;
        p.vz = (p.vz - p.z * k) * damp;
        p.vrx = (p.vrx - p.rx * k) * damp;
        p.vrz = (p.vrz - p.rz * k) * damp;

        p.x = Math.max(-1.6, Math.min(1.6, p.x + p.vx));
        p.z = Math.max(-1.5, Math.min(1.5, p.z + p.vz));
        p.rx = Math.max(-0.55, Math.min(0.55, p.rx + p.vrx));
        p.rz = Math.max(-0.55, Math.min(0.55, p.rz + p.vrz));
        p.y += (p.targetLift - p.y) * 0.22;

        this.cupGroup.position.set(p.x, 0.02 + p.y, this.TRAY_CENTER_Z + p.z);
        this.cupGroup.rotation.set(p.rx, 0, p.rz);
      } else if (this.cupMode === 'slamming') {
        this.cupAnim.t += dt;
        if (this.cupAnim.phase === 'slam') {
          // Crisp weighty slam onto the wooden planks
          const p = Math.min(1, this.cupAnim.t / 0.22);
          const ease = p * p;
          this.cupGroup.position.set(0, 1.35 * (1 - ease) + 0.01, this.TRAY_CENTER_Z);
          this.cupGroup.rotation.set(0, 0, -0.07 * (1 - ease));
        } else if (this.cupAnim.phase === 'lift') {
          // Smooth lift & tilt aside to reveal tumbling 3D dice
          const p = Math.min(1, this.cupAnim.t / 0.45);
          const ease = 1 - Math.pow(1 - p, 3);
          this.cupGroup.position.set(ease * 3.6, 0.01 + ease * 4.0, this.TRAY_CENTER_Z - ease * 1.4);
          this.cupGroup.rotation.set(-ease * 0.32, 0, -ease * 0.72);
          if (p >= 1) {
            this.cupMode = 'hidden';
            this.cupGroup.visible = false;
          }
        }
      }
    }

    _animate() {
      requestAnimationFrame(() => this._animate());
      const dt = Math.min(0.033, this.clock.getDelta());
      const elapsed = this.clock.elapsedTime;

      this._stepCup(dt, elapsed);
      this._stepDicePhysics(dt);
      this._stepSelectionArcs(dt);

      this.renderer.render(this.scene, this.camera);
    }

    // ==================== INPUT & RESIZE ====================
    _bindEvents() {
      const dom = this.renderer.domElement;

      dom.addEventListener('pointerdown', (e) => {
        const rect = dom.getBoundingClientRect();
        this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        this.raycaster.setFromCamera(this.pointerNDC, this.camera);

        // 1) If 3D cup is on the table, tapping the cup or anywhere on the rolling surface grabs it!
        if (this.cupGroup.visible && (this.cupMode === 'idle' || this.cupMode === 'physics')) {
          if (typeof this.callbacks.onCupPointerDown === 'function') {
            this.callbacks.onCupPointerDown(e);
            return;
          }
        }

        // 2) Check if user tapped any settled 3D die (exact raycast + generous touch fallback)
        if (!this.isSimulatingRoll && this.dice.length > 0) {
          const meshes = this.dice.map((d) => d.mesh);
          const hits = this.raycaster.intersectObjects(meshes, false);
          if (hits.length > 0) {
            const idx = hits[0].object.userData.index;
            if (typeof idx === 'number' && typeof this.callbacks.onDieClick === 'function') {
              this.callbacks.onDieClick(idx);
              return;
            }
          }

          // Mobile-friendly proximity fallback: pick closest die within ~38px of finger tap
          let bestIdx = -1;
          let bestDist = 40;
          const proj = new this.THREE.Vector3();
          for (const d of this.dice) {
            proj.copy(d.mesh.position).project(this.camera);
            const sx = (proj.x * 0.5 + 0.5) * rect.width;
            const sy = (-proj.y * 0.5 + 0.5) * rect.height;
            const dist = Math.hypot(sx - (e.clientX - rect.left), sy - (e.clientY - rect.top));
            if (dist < bestDist) {
              bestDist = dist;
              bestIdx = d.index;
            }
          }
          if (bestIdx >= 0 && typeof this.callbacks.onDieClick === 'function') {
            this.callbacks.onDieClick(bestIdx);
            return;
          }
        }
      });

      const onResize = () => {
        if (!this.container) return;
        const w = this.container.clientWidth || 380;
        const h = this.container.clientHeight || 500;
        this._updateCameraForAspect(w / h);
        this.renderer.setSize(w, h);
      };
      window.addEventListener('resize', onResize);
      this.resize = onResize;
    }
  }

  root.TavernScene3D = TavernScene3D;
}(window));
