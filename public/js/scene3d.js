// Three.js 3D Candlelit Medieval Tavern Dice Table & Rigid-Body Physics Engine
(function (root) {
  'use strict';

  // Face value -> Euler rotation that puts that face pointing +Y (up toward camera)
  // BoxGeometry face order: 0:+X(3), 1:-X(4), 2:+Y(1), 3:-Y(6), 4:+Z(2), 5:-Z(5)
  const FACE_UP_QUATS = {};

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
  function createWoodTexture(THREE, baseHex, darkHex, planks = 5) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 512, 512);

    // Organic wood grain fibers
    for (let y = 0; y < 512; y += 2) {
      const wave = Math.sin(y * 0.045) * 8 + Math.cos(y * 0.015) * 14;
      ctx.strokeStyle = y % 4 === 0 ? darkHex : 'rgba(255, 210, 150, 0.045)';
      ctx.globalAlpha = 0.14 + Math.random() * 0.16;
      ctx.lineWidth = 1 + Math.random() * 1.8;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(170, y + wave * 0.5, 340, y - wave * 0.5, 512, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Subtle wood knots
    for (let i = 0; i < 4; i++) {
      const kx = 60 + Math.random() * 390;
      const ky = 50 + Math.random() * 410;
      const g = ctx.createRadialGradient(kx, ky, 2, kx, ky, 24);
      g.addColorStop(0, 'rgba(18, 9, 4, 0.55)');
      g.addColorStop(0.5, 'rgba(35, 18, 8, 0.25)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(kx, ky, 28, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Plank seams
    if (planks > 1) {
      const step = 512 / planks;
      for (let i = 1; i < planks; i++) {
        const py = Math.round(i * step);
        ctx.fillStyle = 'rgba(12, 6, 2, 0.72)';
        ctx.fillRect(0, py - 1, 512, 3);
        ctx.fillStyle = 'rgba(255, 200, 130, 0.06)';
        ctx.fillRect(0, py + 2, 512, 1);
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  function createTrayWoodTexture(THREE) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');

    // Warm clear honey-oak wood board (matching reference screenshot)
    const bg = ctx.createRadialGradient(256, 240, 30, 256, 256, 370);
    bg.addColorStop(0, '#9c662d');
    bg.addColorStop(0.65, '#825120');
    bg.addColorStop(1, '#633b14');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 512);

    // Crisp horizontal oak wood grain
    for (let y = 0; y < 512; y += 2) {
      const wave = Math.sin(y * 0.04) * 7 + Math.cos(y * 0.014) * 12;
      ctx.strokeStyle = y % 4 === 0 ? '#4d2b0c' : 'rgba(255, 224, 168, 0.1)';
      ctx.globalAlpha = 0.14 + Math.random() * 0.14;
      ctx.lineWidth = 1 + Math.random() * 1.6;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(170, y + wave * 0.45, 340, y - wave * 0.45, 512, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Subtle natural wood knots
    for (let i = 0; i < 3; i++) {
      const kx = 80 + Math.random() * 350;
      const ky = 80 + Math.random() * 350;
      const g = ctx.createRadialGradient(kx, ky, 2, kx, ky, 18);
      g.addColorStop(0, 'rgba(55, 28, 8, 0.48)');
      g.addColorStop(0.6, 'rgba(78, 42, 14, 0.2)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(kx, ky, 22, 9, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft inner edge vignette for recessed depth
    const vig = ctx.createRadialGradient(256, 256, 175, 256, 256, 365);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(32, 16, 5, 0.34)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, 512, 512);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function createLeatherTexture(THREE) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d');

    // Warm saddle-tan / cognac aged leather (clear and bright, never black)
    const grad = ctx.createLinearGradient(0, 0, 512, 0);
    grad.addColorStop(0, '#784420');
    grad.addColorStop(0.32, '#a36233');
    grad.addColorStop(0.68, '#8a4f26');
    grad.addColorStop(1, '#683919');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Warm pebbled leather grain
    for (let i = 0; i < 4200; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const r = 1 + Math.random() * 2.2;
      ctx.fillStyle = Math.random() > 0.48 ? 'rgba(58, 28, 10, 0.16)' : 'rgba(235, 175, 112, 0.14)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle distressed leather highlights
    ctx.strokeStyle = 'rgba(245, 195, 135, 0.16)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 30; i++) {
      const sx = Math.random() * 512;
      const sy = Math.random() * 512;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (Math.random() * 42 - 21), sy + (Math.random() * 30 - 15));
      ctx.stroke();
    }

    // Vertical stitched seam
    ctx.fillStyle = 'rgba(48, 22, 8, 0.52)';
    ctx.fillRect(253, 0, 5, 512);
    ctx.strokeStyle = '#e6c382';
    ctx.lineWidth = 2.6;
    for (let y = 14; y < 500; y += 20) {
      ctx.beginPath();
      ctx.moveTo(244, y);
      ctx.lineTo(268, y + 4);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function createDieFaceTexture(THREE, value) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');

    // Aged carved ivory / bone gradient
    const bg = ctx.createRadialGradient(112, 108, 18, 128, 128, 180);
    bg.addColorStop(0, '#f3e5c3');
    bg.addColorStop(0.7, '#dfcca0');
    bg.addColorStop(1, '#b89f6f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle bone pores & age patina
    for (let i = 0; i < 450; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(95, 68, 35, 0.08)' : 'rgba(255, 250, 235, 0.09)';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }

    // Soft bevel border shading
    ctx.strokeStyle = 'rgba(85, 58, 28, 0.35)';
    ctx.lineWidth = 12;
    ctx.strokeRect(6, 6, 244, 244);

    // Pip positions
    const L = 66, M = 128, R = 190;
    const coords = {
      1: [[M, M]],
      2: [[L, L], [R, R]],
      3: [[L, L], [M, M], [R, R]],
      4: [[L, L], [R, L], [L, R], [R, R]],
      5: [[L, L], [R, L], [M, M], [L, R], [R, R]],
      6: [[L, L], [R, L], [L, M], [R, M], [L, R], [R, R]],
    }[value];

    const radius = value === 1 ? 26 : 19;
    const pipColor = value === 1 ? '#6e1914' : '#2a180d';

    coords.forEach(([px, py]) => {
      // Engraved rim highlight
      ctx.fillStyle = 'rgba(255, 248, 230, 0.45)';
      ctx.beginPath();
      ctx.arc(px + 1.5, py + 2, radius + 1.5, 0, Math.PI * 2);
      ctx.fill();

      // Deep carved pip recess
      const pg = ctx.createRadialGradient(px - 3, py - 3, 2, px, py, radius);
      pg.addColorStop(0, value === 1 ? '#92261e' : '#3d2415');
      pg.addColorStop(0.75, pipColor);
      pg.addColorStop(1, '#120904');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
    });

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // Create softly beveled 3D cube geometry for realistic bone dice edges
  function createBeveledDieGeometry(THREE, size = 1.02) {
    const geom = new THREE.BoxGeometry(size, size, size, 4, 4, 4);
    const pos = geom.attributes.position;
    const half = size / 2;
    const bevel = 0.085;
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

      // Tray interior bounds (vertical portrait aspect)
      this.TRAY_HALF_W = 2.65;
      this.TRAY_HALF_H = 3.1;
      this.TRAY_CENTER_Z = 0.55; // shift tray slightly down to leave room for scoring ledge at top
      this.DIE_SIZE = 1.02;
      this.DIE_HALF = this.DIE_SIZE / 2;
      this.LEDGE_Z = -3.45; // wooden scoring ledge above tray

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
      this.camera.position.set(0, 12.2, 4.1);
      this.camera.lookAt(0, 0, -0.05);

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

    _buildTableAndTray() {
      const THREE = this.THREE;
      const tableWoodTex = createWoodTexture(THREE, '#a87235', '#6e4319', 6);
      const railWoodTex = createWoodTexture(THREE, '#6b3f1c', '#3d210b', 2);
      const trayWoodTex = createTrayWoodTexture(THREE);

      // Bright warm honey-oak tabletop (matching reference screenshot)
      const tableMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(24, 28),
        new THREE.MeshStandardMaterial({ map: tableWoodTex, roughness: 0.72, metalness: 0.03 })
      );
      tableMesh.rotation.x = -Math.PI / 2;
      tableMesh.position.y = -0.02;
      tableMesh.receiveShadow = true;
      this.scene.add(tableMesh);

      // Recessed wooden tray bottom (clear warm oak board)
      const innerW = this.TRAY_HALF_W * 2;
      const innerH = this.TRAY_HALF_H * 2;
      const matMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(innerW, innerH),
        new THREE.MeshStandardMaterial({ map: trayWoodTex, roughness: 0.76, metalness: 0.03 })
      );
      matMesh.rotation.x = -Math.PI / 2;
      matMesh.position.set(0, 0.005, this.TRAY_CENTER_Z);
      matMesh.receiveShadow = true;
      this.scene.add(matMesh);

      // Thick beveled wooden tray rails (4 sides + corner posts like reference)
      const railMat = new THREE.MeshStandardMaterial({
        map: railWoodTex,
        roughness: 0.66,
        metalness: 0.04,
      });
      const railThick = 0.48;
      const railHeight = 0.62;

      const makeRail = (w, d, x, z) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, railHeight, d), railMat);
        m.position.set(x, railHeight / 2, z);
        m.castShadow = true;
        m.receiveShadow = true;
        this.scene.add(m);
      };

      // Top & Bottom rails
      makeRail(innerW + railThick * 2, railThick, 0, this.TRAY_CENTER_Z - this.TRAY_HALF_H - railThick / 2);
      makeRail(innerW + railThick * 2, railThick, 0, this.TRAY_CENTER_Z + this.TRAY_HALF_H + railThick / 2);
      // Left & Right rails
      makeRail(railThick, innerH, -this.TRAY_HALF_W - railThick / 2, this.TRAY_CENTER_Z);
      makeRail(railThick, innerH, this.TRAY_HALF_W + railThick / 2, this.TRAY_CENTER_Z);

      // Corner joints (classic medieval carpentry detail)
      const postGeo = new THREE.BoxGeometry(0.62, railHeight + 0.08, 0.62);
      [
        [-this.TRAY_HALF_W - railThick / 2, this.TRAY_CENTER_Z - this.TRAY_HALF_H - railThick / 2],
        [this.TRAY_HALF_W + railThick / 2, this.TRAY_CENTER_Z - this.TRAY_HALF_H - railThick / 2],
        [-this.TRAY_HALF_W - railThick / 2, this.TRAY_CENTER_Z + this.TRAY_HALF_H + railThick / 2],
        [this.TRAY_HALF_W + railThick / 2, this.TRAY_CENTER_Z + this.TRAY_HALF_H + railThick / 2],
      ].forEach(([px, pz]) => {
        const post = new THREE.Mesh(postGeo, railMat);
        post.position.set(px, (railHeight + 0.08) / 2, pz);
        post.castShadow = true;
        post.receiveShadow = true;
        this.scene.add(post);
      });

      // Centered Top Wooden Scoring Ledge (wide & clean now that candle is removed)
      const ledgeMesh = new THREE.Mesh(
        new THREE.BoxGeometry(innerW + railThick * 2, 0.16, 1.18),
        new THREE.MeshStandardMaterial({ map: railWoodTex, roughness: 0.7, metalness: 0.04 })
      );
      ledgeMesh.position.set(0, 0.08, this.LEDGE_Z);
      ledgeMesh.receiveShadow = true;
      ledgeMesh.castShadow = true;
      this.scene.add(ledgeMesh);
    }

    _buildLeatherCup() {
      const THREE = this.THREE;
      const leatherTex = createLeatherTexture(THREE);

      this.cupGroup = new THREE.Group();

      const leatherMat = new THREE.MeshStandardMaterial({
        map: leatherTex,
        roughness: 0.68,
        metalness: 0.06,
        side: THREE.DoubleSide,
      });

      const brassMat = new THREE.MeshStandardMaterial({
        color: 0xd9ad55,
        roughness: 0.32,
        metalness: 0.78,
      });

      // Inverted conical saddle-leather dice cup
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(1.12, 1.48, 2.45, 28, 1, true),
        leatherMat
      );
      body.position.y = 1.24;
      body.castShadow = true;
      body.receiveShadow = true;
      this.cupGroup.add(body);

      // Warm chestnut wood/leather top cap (bright and clearly defined)
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(1.13, 1.13, 0.14, 28),
        new THREE.MeshStandardMaterial({ color: 0x8a5127, roughness: 0.62, metalness: 0.08 })
      );
      cap.position.y = 2.46;
      cap.castShadow = true;
      this.cupGroup.add(cap);

      // Decorative brass medallion ring on top of cup (visible from top-down camera!)
      const topRing = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.055, 10, 28), brassMat);
      topRing.rotation.x = Math.PI / 2;
      topRing.position.y = 2.54;
      this.cupGroup.add(topRing);

      const centerStud = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.08, 16), brassMat);
      centerStud.position.y = 2.54;
      this.cupGroup.add(centerStud);

      // Thick brass lip rim at bottom
      const rim = new THREE.Mesh(new THREE.TorusGeometry(1.47, 0.08, 12, 32), brassMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.08;
      rim.castShadow = true;
      this.cupGroup.add(rim);

      // Mid & top hammered brass bands
      const bandTop = new THREE.Mesh(new THREE.TorusGeometry(1.16, 0.055, 10, 32), brassMat);
      bandTop.rotation.x = Math.PI / 2;
      bandTop.position.y = 2.15;
      this.cupGroup.add(bandTop);

      const bandMid = new THREE.Mesh(new THREE.TorusGeometry(1.33, 0.05, 10, 32), brassMat);
      bandMid.rotation.x = Math.PI / 2;
      bandMid.position.y = 0.95;
      this.cupGroup.add(bandMid);

      this.cupGroup.position.set(0, 0.02, this.TRAY_CENTER_Z);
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
        mesh.scale.setScalar(0.84);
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
      // 6 centered slots along the wooden scoring ledge at the top of the tray
      const spacing = 0.96;
      const startX = -2.4;
      return {
        x: startX + slotIdx * spacing,
        y: 0.16 + (this.DIE_HALF * 0.84),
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
              toScale: 0.84,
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
          const p = Math.min(1, this.cupAnim.t / 0.22);
          const ease = p * p;
          this.cupGroup.position.set(0, 1.45 * (1 - ease) + 0.02, this.TRAY_CENTER_Z);
          this.cupGroup.rotation.set(0, 0, -0.08 * (1 - ease));
        } else if (this.cupAnim.phase === 'lift') {
          const p = Math.min(1, this.cupAnim.t / 0.45);
          const ease = 1 - Math.pow(1 - p, 3);
          this.cupGroup.position.set(ease * 3.8, 0.02 + ease * 4.2, this.TRAY_CENTER_Z - ease * 1.6);
          this.cupGroup.rotation.set(-ease * 0.35, 0, -ease * 0.75);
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

        // 1) Check if user tapped the 3D cup
        if (this.cupGroup.visible && (this.cupMode === 'idle' || this.cupMode === 'physics')) {
          const cupHits = this.raycaster.intersectObject(this.cupGroup, true);
          if (cupHits.length > 0 && typeof this.callbacks.onCupPointerDown === 'function') {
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
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h);
      };
      window.addEventListener('resize', onResize);
      this.resize = onResize;
    }
  }

  root.TavernScene3D = TavernScene3D;
}(window));
