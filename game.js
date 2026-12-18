/* =========================================================================
   JAT SWAG 3D RACING — game.js
   Haryana highway endless racer · Three.js r128 · vanilla JS
   -------------------------------------------------------------------------
   ARCHITECTURE NOTES
   - Nothing blocks the first frame. Fallback procedural meshes are built
     instantly; embedded CC0 models parse in the background and swap in.
   - Every .glb load has a hard timeout and an onError handler, so a missing
     file or a CORS block can NEVER freeze the game.
   ========================================================================= */
(function () {
  'use strict';

  /* ------------------------------- CONFIG ------------------------------- */
  var CONFIG = {
    laneWidth: 3.5,
    roadWidth: 11,
    laneX: [-3.5, 0, 3.5],

    segmentLength: 60,
    segmentCount: 9,
    roadLength: 700,

    startSpeed: 22,
    maxSpeed: 66,
    speedPerMeter: 0.0125,

    camX: 0,
    camY: 2.6,
    camZ: 7.6,

    fireEveryMeters: 10,
    fireStartAt: 10,

    // Nitro: silver doodh-can pickups on the road refill the tank.
    nitroGain: 45,
    nitroDrainPerSec: 34,
    nitroBoostSpeed: 17,

    // Model orientation: change these if your own .glb faces the wrong way.
    tharYaw: Math.PI,
    cowYaw: 0,
    carYaw: 0,

    // Length (metres) each model is auto-scaled to.
    tharLength: 4.6,
    cowLength: 2.6,
    carLength: 4.3
  };

  var FALLBACK_MSG = 'Three.js load nahi hua. Internet connection check karo ' +
    'ya CDN block ho raha hai — phir page refresh karo.';

  /* --------------------------- BOOT GUARD ------------------------------- */
  if (typeof THREE === 'undefined') {
    fatal(FALLBACK_MSG);
    return;
  }

  function fatal(msg) {
    var f = document.getElementById('fatal');
    var m = document.getElementById('fatalMsg');
    if (m) m.textContent = msg;
    if (f) f.classList.remove('hidden');
  }

  /* ------------------------------- DOM ---------------------------------- */
  var el = {
    canvas: document.getElementById('gameCanvas'),
    hud: document.getElementById('hud'),
    distance: document.getElementById('distance'),
    fireBtn: document.getElementById('fireBtn'),
    fireLabel: document.getElementById('fireLabel'),
    subtitle: document.getElementById('subtitle'),
    startScreen: document.getElementById('startScreen'),
    gameOverScreen: document.getElementById('gameOverScreen'),
    pauseScreen: document.getElementById('pauseScreen'),
    startBtn: document.getElementById('startBtn'),
    restartBtn: document.getElementById('restartBtn'),
    resumeBtn: document.getElementById('resumeBtn'),
    goMessage: document.getElementById('goMessage'),
    finalDistance: document.getElementById('finalDistance'),
    bestDistance: document.getElementById('bestDistance'),
    muteBtn: document.getElementById('muteBtn'),
    pauseBtn: document.getElementById('pauseBtn'),
    musicBtn: document.getElementById('musicBtn'),
    musicBtnMenu: document.getElementById('musicBtnMenu'),
    flash: document.getElementById('flashFx'),
    touchLeft: document.getElementById('touchLeft'),
    touchRight: document.getElementById('touchRight'),
    nitroWrap: document.getElementById('nitroWrap'),
    nitroFill: document.getElementById('nitroFill'),
    nitroBtn: document.getElementById('nitroBtn')
  };

  /* ------------------------------ HELPERS ------------------------------- */
  function rand(min, max) { return min + Math.random() * (max - min); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function damp(current, target, lambda, dt) {
    return current + (target - current) * (1 - Math.exp(-lambda * dt));
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* ----------------------------- RENDERER ------------------------------- */
  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: el.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance'
    });
  } catch (err) {
    fatal('WebGL is not available on this device/browser. Hardware acceleration on karke dobara try karo.');
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if ('outputEncoding' in renderer) renderer.outputEncoding = THREE.sRGBEncoding;
  if ('toneMapping' in renderer) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
  }

  var maxAniso = renderer.capabilities.getMaxAnisotropy
    ? Math.min(renderer.capabilities.getMaxAnisotropy(), 8)
    : 1;

  /* ------------------------------- SCENE -------------------------------- */
  var SKY = 0xdcc39e;
  var scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(0xe6cfa8, 50, 310);

  /* ------------------------------ SKY DOME ------------------------------ */
  // Gradient sky + a warm sun glow. Cheap, and gives the horizon that
  // hazy North-India afternoon feel instead of a flat blue wall.
  var skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(760, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color(0x5f7fa8) },
        mid: { value: new THREE.Color(0xc7b299) },
        bottom: { value: new THREE.Color(0xf3cf9d) }
      },
      vertexShader:
        'varying vec3 vP;' +
        'void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
        'varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 bottom;' +
        'void main(){' +
        '  float h = normalize(vP).y;' +
        '  vec3 c = mix(bottom, mid, smoothstep(-0.06, 0.30, h));' +
        '  c = mix(c, top, smoothstep(0.24, 0.88, h));' +
        '  gl_FragColor = vec4(c, 1.0);' +
        '}'
    })
  );
  skyDome.frustumCulled = false;
  skyDome.renderOrder = -10;
  scene.add(skyDome);

  var sunGlowCanvas = makeCanvas(128, 128);
  (function () {
    var ctx = sunGlowCanvas.getContext('2d');
    var grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,252,230,1)');
    grad.addColorStop(0.18, 'rgba(255,242,190,0.85)');
    grad.addColorStop(0.5, 'rgba(255,226,150,0.25)');
    grad.addColorStop(1, 'rgba(255,220,140,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  })();
  var sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(sunGlowCanvas),
    color: 0xffd9a0,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending
  }));
  sunSprite.position.set(-240, 175, -520);
  sunSprite.scale.set(150, 150, 1);
  sunSprite.renderOrder = -9;
  scene.add(sunSprite);

  var camera = new THREE.PerspectiveCamera(
    62, window.innerWidth / window.innerHeight, 0.1, 900
  );
  camera.position.set(0, 2.6, 7.6);
  camera.lookAt(0, 1.4, 0);

  var camBase = new THREE.Vector3(0, 2.6, 7.6);

  /* ------------------------------- LIGHT -------------------------------- */
  var hemi = new THREE.HemisphereLight(0xcfe0ee, 0x8a6b44, 0.68);
  scene.add(hemi);

  var ambient = new THREE.AmbientLight(0xffffff, 0.06);
  scene.add(ambient);

  var sun = new THREE.DirectionalLight(0xffc98a, 1.35);
  sun.position.set(-55, 42, -45);
  sun.castShadow = true;
  sun.shadow.mapSize.width = 2048;
  sun.shadow.mapSize.height = 2048;
  sun.shadow.camera.left = -85;
  sun.shadow.camera.right = 85;
  sun.shadow.camera.top = 85;
  sun.shadow.camera.bottom = -85;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 330;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  sun.target.position.set(0, 0, -40);
  scene.add(sun);
  scene.add(sun.target);

  /* ------------------------------ ASSETS -------------------------------- */
  var ASSETS = {
    roadTex: null,
    dirtTex: null,
    grassTex: null,
    mustardTex: null,
    cropTex: null
  };

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function canvasTexture(canvas, repeatX, repeatY) {
    var t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX || 1, repeatY || 1);
    t.anisotropy = maxAniso;
    if ('encoding' in t) t.encoding = THREE.sRGBEncoding;
    return t;
  }

  /* ---- asphalt (11m x 16m tile) ---- */
  function makeRoadTexture() {
    var w = 512, h = 1024;
    var c = makeCanvas(w, h);
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#35353b';
    ctx.fillRect(0, 0, w, h);

    // stone-chip noise: two grain sizes for a closer tarmac feel
    for (var i = 0; i < 26000; i++) {
      var g = Math.floor(rand(30, 96));
      ctx.fillStyle = 'rgba(' + g + ',' + g + ',' + (g + 5) + ',' + rand(0.12, 0.5).toFixed(2) + ')';
      var s = rand(1, 3.2);
      ctx.fillRect(rand(0, w), rand(0, h), s, s);
    }
    for (var j = 0; j < 2600; j++) {
      var g2 = Math.floor(rand(70, 130));
      ctx.fillStyle = 'rgba(' + g2 + ',' + g2 + ',' + (g2 + 4) + ',' + rand(0.1, 0.32).toFixed(2) + ')';
      ctx.fillRect(rand(0, w), rand(0, h), rand(1, 2), rand(1, 2));
    }

    // dark repair patches
    for (var p = 0; p < 9; p++) {
      ctx.fillStyle = 'rgba(20,20,24,' + rand(0.1, 0.24).toFixed(2) + ')';
      ctx.fillRect(rand(0, w - 90), rand(0, h - 60), rand(30, 90), rand(16, 54));
    }

    // wheel-polished bands in all three lanes
    ctx.fillStyle = 'rgba(22,22,27,0.22)';
    var laneCentres = [w * 1 / 6, w * 3 / 6, w * 5 / 6];
    for (var b = 0; b < laneCentres.length; b++) {
      ctx.fillRect(laneCentres[b] - w * 0.075, 0, w * 0.055, h);
      ctx.fillRect(laneCentres[b] + w * 0.02, 0, w * 0.055, h);
    }

    // dashed lane dividers: two dashes per 16m tile, slightly worn paint
    function dash(x) {
      ctx.fillStyle = 'rgba(238,234,218,0.92)';
      ctx.fillRect(x - 5, 10, 10, 224);
      ctx.fillRect(x - 5, 522, 10, 224);
      ctx.fillStyle = 'rgba(53,53,59,0.5)';
      for (var d = 0; d < 26; d++) {
        ctx.fillRect(x + rand(-5, 4), rand(10, 746), rand(1, 3), rand(1, 4));
      }
    }
    dash(w * 0.341);
    dash(w * 0.659);

    // solid edge lines with worn gaps
    ctx.fillStyle = 'rgba(238,234,218,0.82)';
    for (var e = 0; e < h; e += 46) {
      if (Math.random() < 0.12) continue;
      var segLen = rand(26, 44);
      ctx.fillRect(16, e, 10, segLen);
      ctx.fillRect(w - 26, e + rand(-4, 4), 10, segLen);
    }

    // tar repair cracks + wandering tar snakes
    ctx.strokeStyle = 'rgba(16,16,20,0.6)';
    ctx.lineWidth = 3;
    for (var k = 0; k < 15; k++) {
      ctx.beginPath();
      var x0 = rand(24, w - 24), y0 = rand(0, h);
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + rand(-60, 60), y0 + rand(40, 140));
      ctx.lineTo(x0 + rand(-80, 80), y0 + rand(90, 220));
      ctx.stroke();
    }
    return c;
  }

  /* ---- dirt shoulder ---- */
  function makeDirtTexture() {
    var w = 256, h = 256;
    var c = makeCanvas(w, h);
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#8a6442';
    ctx.fillRect(0, 0, w, h);
    for (var i = 0; i < 3800; i++) {
      var shade = Math.floor(rand(85, 175));
      ctx.fillStyle = 'rgba(' + shade + ',' + Math.floor(shade * 0.73) + ',' + Math.floor(shade * 0.5) + ',' + rand(0.15, 0.6).toFixed(2) + ')';
      var s = rand(1, 4);
      ctx.fillRect(rand(0, w), rand(0, h), s, s);
    }
    ctx.fillStyle = 'rgba(96,62,34,0.35)';
    for (var b = 0; b < 4; b++) {
      ctx.fillRect(0, rand(0, h), w, rand(3, 9));
    }
    return c;
  }

  /* ---- green crop field ---- */
  function makeGrassTexture() {
    var w = 256, h = 256;
    var c = makeCanvas(w, h);
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#4f7f31';
    ctx.fillRect(0, 0, w, h);
    for (var i = 0; i < 5200; i++) {
      var g = Math.floor(rand(90, 150));
      ctx.fillStyle = 'rgba(' + Math.floor(g * 0.55) + ',' + g + ',' + Math.floor(g * 0.32) + ',' + rand(0.2, 0.75).toFixed(2) + ')';
      ctx.fillRect(rand(0, w), rand(0, h), rand(1, 2), rand(3, 7));
    }
    return c;
  }

  /* ---- mustard (sarson) field ---- */
  function makeMustardTexture() {
    var w = 256, h = 256;
    var c = makeCanvas(w, h);
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#b6bd38';
    ctx.fillRect(0, 0, w, h);
    for (var i = 0; i < 6000; i++) {
      var bright = Math.random() < 0.72;
      ctx.fillStyle = bright
        ? 'rgba(' + Math.floor(rand(240, 255)) + ',' + Math.floor(rand(205, 238)) + ',' + Math.floor(rand(30, 85)) + ',' + rand(0.5, 1).toFixed(2) + ')'
        : 'rgba(' + Math.floor(rand(95, 145)) + ',' + Math.floor(rand(125, 175)) + ',' + Math.floor(rand(25, 55)) + ',0.75)';
      var s = rand(2.5, 6);
      ctx.fillRect(rand(0, w), rand(0, h), s, s);
    }
    return c;
  }

  /* ---- brick wall ---- */
  function makeBrickTexture() {
    var w = 128, h = 128;
    var c = makeCanvas(w, h);
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#d8c0a4';
    ctx.fillRect(0, 0, w, h);
    var bh = 16, bw = 32;
    for (var row = 0; row < h / bh; row++) {
      var off = (row % 2) * (bw / 2);
      for (var col = -1; col < w / bw + 1; col++) {
        var r = Math.floor(rand(150, 180));
        ctx.fillStyle = 'rgb(' + r + ',' + Math.floor(r * 0.52) + ',' + Math.floor(r * 0.38) + ')';
        ctx.fillRect(col * bw + off + 1.5, row * bh + 1.5, bw - 3, bh - 3);
      }
    }
    return c;
  }

  /* ---- mud plaster (village house walls) ---- */
  function makeMudTexture() {
    var w = 256, h = 256;
    var c = makeCanvas(w, h);
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#b58a5c';
    ctx.fillRect(0, 0, w, h);
    for (var i = 0; i < 3600; i++) {
      var shade = Math.floor(rand(120, 205));
      ctx.fillStyle = 'rgba(' + shade + ',' + Math.floor(shade * 0.76) + ',' + Math.floor(shade * 0.48) + ',' + rand(0.12, 0.5).toFixed(2) + ')';
      ctx.fillRect(rand(0, w), rand(0, h), rand(1, 3), rand(1, 3));
    }
    // straw flecks
    ctx.fillStyle = 'rgba(220,196,140,0.5)';
    for (var s = 0; s < 260; s++) {
      ctx.fillRect(rand(0, w), rand(0, h), rand(2, 7), 1);
    }
    // hairline cracks
    ctx.strokeStyle = 'rgba(92,62,38,0.32)';
    ctx.lineWidth = 1;
    for (var k = 0; k < 6; k++) {
      ctx.beginPath();
      var x0 = rand(0, w), y0 = rand(0, h);
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + rand(-18, 18), y0 + rand(10, 42));
      ctx.stroke();
    }
    return c;
  }

  /* ---- number plate ---- */
  function makePlateTexture() {
    var w = 512, h = 128;
    var c = makeCanvas(w, h);
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffb020';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    var grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#ffe066');
    grad.addColorStop(0.5, '#ffb020');
    grad.addColorStop(1, '#ff7a00');
    ctx.fillStyle = grad;
    ctx.font = 'bold 74px Arial Black, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('HR 16 JAT', w / 2, h / 2 + 3);
    return c;
  }

  /* ---- radial flash sprite ---- */
  function makeFlashTexture() {
    var s = 128;
    var c = makeCanvas(s, s);
    var ctx = c.getContext('2d');
    var g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.2, 'rgba(255,240,160,1)');
    g.addColorStop(0.45, 'rgba(255,170,40,0.85)');
    g.addColorStop(1, 'rgba(255,120,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    return c;
  }

  /* ---- road sign ---- */
  function makeSignTexture(line1, line2) {
    var w = 512, h = 160;
    var c = makeCanvas(w, h);
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#0f5b2f';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#eef5e6';
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = '#f4f8ee';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 56px Arial, sans-serif';
    ctx.fillText(line1, w / 2, h / 2 - 18);
    ctx.font = 'bold 34px Arial, sans-serif';
    ctx.fillText(line2, w / 2, h / 2 + 40);
    return c;
  }

  /* ---- painted village wall (JAT / HR 16 / Haryanvi slogan) ---- */
  function makeWallPaintTexture(line1, line2) {
    var w = 512, h = 256;
    var c = makeCanvas(w, h);
    var ctx = c.getContext('2d');
    ctx.fillStyle = '#8d4f34';
    ctx.fillRect(0, 0, w, h);
    var bw = 64, bh = 32;
    for (var row = 0; row <= h / bh; row++) {
      var off = (row % 2) * (bw / 2);
      for (var col = -1; col <= w / bw; col++) {
        var r = Math.floor(rand(150, 186));
        ctx.fillStyle = 'rgb(' + r + ',' + Math.floor(r * 0.55) + ',' + Math.floor(r * 0.4) + ')';
        ctx.fillRect(col * bw + off + 2, row * bh + 2, bw - 4, bh - 4);
      }
    }
    ctx.fillStyle = 'rgba(240, 234, 220, 0.93)';
    ctx.fillRect(16, 38, w - 32, h - 74);
    ctx.fillStyle = '#b32a1e';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 88px Arial Black, Arial, sans-serif';
    ctx.fillText(line1, w / 2, h / 2 - 24);
    ctx.fillStyle = '#1f3d8a';
    ctx.font = 'bold 42px Arial, sans-serif';
    ctx.fillText(line2, w / 2, h / 2 + 62);
    return c;
  }

  /* ------------------------- SHARED GEOMETRY ---------------------------- */
  var G = {
    box: new THREE.BoxGeometry(1, 1, 1),
    sphere: new THREE.SphereGeometry(1, 14, 10),
    cylinder: new THREE.CylinderGeometry(1, 1, 1, 16),
    cone: new THREE.ConeGeometry(1, 1, 12),
    plane: new THREE.PlaneGeometry(1, 1)
  };

  function box(w, h, d, mat, x, y, z, parent) {
    var m = new THREE.Mesh(G.box, mat);
    m.scale.set(w, h, d);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true;
    m.receiveShadow = true;
    if (parent) parent.add(m);
    return m;
  }

  function cyl(radius, height, mat, x, y, z, parent) {
    var m = new THREE.Mesh(G.cylinder, mat);
    m.scale.set(radius, height, radius);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true;
    m.receiveShadow = true;
    if (parent) parent.add(m);
    return m;
  }

  function blob(radius, mat, x, y, z, parent) {
    var m = new THREE.Mesh(G.sphere, mat);
    m.scale.set(radius, radius, radius);
    m.position.set(x || 0, y || 0, z || 0);
    m.castShadow = true;
    m.receiveShadow = true;
    if (parent) parent.add(m);
    return m;
  }

  /* ------------------------- TEXTURES & MATERIALS ---------------------- */
  ASSETS.roadTex = canvasTexture(makeRoadTexture(), 1, CONFIG.roadLength / 16);
  ASSETS.dirtTex = canvasTexture(makeDirtTexture(), 2, CONFIG.roadLength / 8);
  ASSETS.grassTex = canvasTexture(makeGrassTexture(), 70, 70);
  ASSETS.mustardTex = canvasTexture(makeMustardTexture(), 10, 10);
  ASSETS.brickTex = canvasTexture(makeBrickTexture(), 3, 2);
  ASSETS.mudTex = canvasTexture(makeMudTexture(), 3, 2);
  ASSETS.plateTex = canvasTexture(makePlateTexture(), 1, 1);
  ASSETS.flashTex = canvasTexture(makeFlashTexture(), 1, 1);

  var MAT = {
    road: new THREE.MeshStandardMaterial({ map: ASSETS.roadTex, roughness: 0.96, metalness: 0.02 }),
    dirt: new THREE.MeshStandardMaterial({ map: ASSETS.dirtTex, roughness: 1 }),
    grass: new THREE.MeshStandardMaterial({ map: ASSETS.grassTex, roughness: 1, color: 0xd8d2a4 }),
    mustard: new THREE.MeshStandardMaterial({ map: ASSETS.mustardTex, roughness: 1 }),
    wall: new THREE.MeshStandardMaterial({ map: ASSETS.brickTex, roughness: 0.95 }),
    mud: new THREE.MeshStandardMaterial({ map: ASSETS.mudTex, roughness: 1 }),
    mudRoof: new THREE.MeshStandardMaterial({ color: 0x9a764c, roughness: 1 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.9 }),
    tank: new THREE.MeshStandardMaterial({ color: 0x1f2e3a, roughness: 0.55, metalness: 0.15 }),
    tankBlue: new THREE.MeshStandardMaterial({ color: 0x255a7a, roughness: 0.5, metalness: 0.2 }),
    roof: new THREE.MeshStandardMaterial({ color: 0x8a4a30, roughness: 0.9 }),
    door: new THREE.MeshStandardMaterial({ color: 0x3a2b20, roughness: 0.9 }),
    window: new THREE.MeshStandardMaterial({ color: 0x1d2a33, roughness: 0.25, metalness: 0.6 }),
    trunk: new THREE.MeshStandardMaterial({ color: 0x6b4b2a, roughness: 0.95, flatShading: true }),
    leafA: new THREE.MeshStandardMaterial({ color: 0x33582a, roughness: 0.92, flatShading: true }),
    leafB: new THREE.MeshStandardMaterial({ color: 0x4a6b33, roughness: 0.92, flatShading: true }),
    concrete: new THREE.MeshStandardMaterial({ color: 0x9a9a96, roughness: 0.95 }),
    poleDark: new THREE.MeshStandardMaterial({ color: 0x3a3a38, roughness: 0.85, metalness: 0.3 }),
    straw: new THREE.MeshStandardMaterial({ color: 0xc9a14e, roughness: 1, flatShading: true }),
    sign1: new THREE.MeshStandardMaterial({ map: canvasTexture(makeSignTexture('ROHTAK', '12 km'), 1, 1), roughness: 0.8, side: THREE.DoubleSide }),
    sign2: new THREE.MeshStandardMaterial({ map: canvasTexture(makeSignTexture('MEHAM', '5 km'), 1, 1), roughness: 0.8, side: THREE.DoubleSide }),
    sign3: new THREE.MeshStandardMaterial({ map: canvasTexture(makeSignTexture('JAT DHABA', '1 km'), 1, 1), roughness: 0.8, side: THREE.DoubleSide }),
    wallPaintA: new THREE.MeshStandardMaterial({ map: canvasTexture(makeWallPaintTexture('JAT', 'HR 16  SWAG'), 1, 1), roughness: 0.9, side: THREE.DoubleSide }),
    wallPaintB: new THREE.MeshStandardMaterial({ map: canvasTexture(makeWallPaintTexture('RAM RAM', 'JAT  CHORA'), 1, 1), roughness: 0.9, side: THREE.DoubleSide }),
    // rural Haryana props
    clothWhite: new THREE.MeshStandardMaterial({ color: 0xf3ece0, roughness: 0.95 }),
    clothRed: new THREE.MeshStandardMaterial({ color: 0xb23a2a, roughness: 0.92 }),
    skin: new THREE.MeshStandardMaterial({ color: 0x8a5a3b, roughness: 0.85 }),
    beard: new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 1 }),
    cotWood: new THREE.MeshStandardMaterial({ color: 0x8a6238, roughness: 0.95 }),
    cotRope: new THREE.MeshStandardMaterial({ color: 0xc9a866, roughness: 1 }),
    hukka: new THREE.MeshStandardMaterial({ color: 0x6a5236, roughness: 0.7, metalness: 0.25 }),
    hukkaGold: new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.45, metalness: 0.7 }),
    pumpGreen: new THREE.MeshStandardMaterial({ color: 0x2f6b46, roughness: 0.6, metalness: 0.45 }),
    tractorRed: new THREE.MeshStandardMaterial({ color: 0xa82c1e, roughness: 0.55, metalness: 0.35 }),
    tractorYellow: new THREE.MeshStandardMaterial({ color: 0xd9a521, roughness: 0.6, metalness: 0.3 }),
    buffalo: new THREE.MeshStandardMaterial({ color: 0x24211f, roughness: 0.9 }),
    water: new THREE.MeshStandardMaterial({ color: 0x2f7d9a, roughness: 0.2, metalness: 0.4 }),
    stone: new THREE.MeshStandardMaterial({ color: 0x8d8478, roughness: 1, flatShading: true }),
    dryGrass: new THREE.MeshStandardMaterial({ color: 0x9aa04a, roughness: 1, flatShading: true })
  };
  G.ico = new THREE.IcosahedronGeometry(1, 0);

  /* ------------------- REAL CC0 PBR TEXTURE UPGRADE --------------------- */
  // Embedded ambientCG maps replace the painted canvas textures as soon as
  // they decode. If the payload is missing or the browser refuses it, the
  // procedural maps above stay in place and nothing breaks.
  (function upgradeTextures() {
    var pack = window.JAT_TEXTURE_DATA;
    if (!pack || typeof THREE.TextureLoader === 'undefined') return;

    function load(key, srgb, repeatX, repeatY) {
      if (!pack[key]) return null;
      var t = new THREE.TextureLoader().load(pack[key]);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeatX, repeatY);
      t.anisotropy = maxAniso;
      if (srgb && 'encoding' in t) t.encoding = THREE.sRGBEncoding;
      return t;
    }

    var dirt = load('dirt', true, 2, CONFIG.roadLength / 8);
    var dirtN = load('dirtNormal', false, 2, CONFIG.roadLength / 8);
    var grass = load('grass', true, 160, 160);
    var grassN = load('grassNormal', false, 160, 160);
    var plaster = load('plaster', true, 4, 3);
    var plasterN = load('plasterNormal', false, 4, 3);
    var brick = load('brick', true, 3, 2);
    var brickN = load('brickNormal', false, 3, 2);
    var roof = load('roof', true, 4, 3);
    var roofN = load('roofNormal', false, 4, 3);
    var asphaltN = load('asphaltNormal', false, 1, CONFIG.roadLength / 16);

    if (dirt) {
      MAT.dirt.map = dirt;
      MAT.dirt.normalMap = dirtN;
      MAT.dirt.normalScale.set(0.75, 0.75);
      MAT.dirt.color.setHex(0xffffff);
      MAT.dirt.needsUpdate = true;
      ASSETS.dirtTex = dirt;
    }
    if (grass) {
      MAT.grass.map = grass;
      MAT.grass.normalMap = grassN;
      MAT.grass.normalScale.set(0.6, 0.6);
      MAT.grass.color.setHex(0xffffff);
      MAT.grass.needsUpdate = true;
      ASSETS.grassTex = grass;
    }
    if (plaster) {
      MAT.mud.map = plaster;
      MAT.mud.normalMap = plasterN;
      MAT.mud.normalScale.set(0.8, 0.8);
      MAT.mud.color.setHex(0xf4ece0);
      MAT.mud.needsUpdate = true;
    }
    if (brick) {
      MAT.wall.map = brick;
      MAT.wall.normalMap = brickN;
      MAT.wall.normalScale.set(0.85, 0.85);
      MAT.wall.color.setHex(0xffffff);
      MAT.wall.needsUpdate = true;
    }
    if (roof) {
      MAT.mudRoof.map = roof;
      MAT.mudRoof.normalMap = roofN;
      MAT.mudRoof.normalScale.set(0.7, 0.7);
      MAT.mudRoof.color.setHex(0xffffff);
      MAT.mudRoof.needsUpdate = true;
    }
    if (asphaltN) {
      MAT.road.normalMap = asphaltN;
      MAT.road.normalScale.set(0.45, 0.45);
      MAT.road.needsUpdate = true;
      ASSETS.roadNormal = asphaltN;
    }
  })();

  /* ------------------------------- ROAD -------------------------------- */
  var roadMesh = new THREE.Mesh(G.plane, MAT.road);
  roadMesh.rotation.x = -Math.PI / 2;
  roadMesh.scale.set(CONFIG.roadWidth, CONFIG.roadLength, 1);
  roadMesh.position.set(0, 0.02, -290);
  roadMesh.receiveShadow = true;
  scene.add(roadMesh);

  var ground = new THREE.Mesh(G.plane, MAT.grass);
  ground.rotation.x = -Math.PI / 2;
  ground.scale.set(1600, 1600, 1);
  ground.position.set(0, -0.02, -250);
  ground.receiveShadow = true;
  scene.add(ground);

  var shoulderGeo = new THREE.PlaneGeometry(6, CONFIG.roadLength);
  for (var sSide = -1; sSide <= 1; sSide += 2) {
    var shoulder = new THREE.Mesh(shoulderGeo, MAT.dirt);
    shoulder.rotation.x = -Math.PI / 2;
    shoulder.position.set(sSide * 8.5, 0.01, -290);
    shoulder.receiveShadow = true;
    scene.add(shoulder);
  }

  // Distant hazy hills on both horizons — infinite-distance backdrop that
  // gives the flat fields depth instead of a hard sky/ground line.
  (function buildHills() {
    var nearMat = new THREE.MeshBasicMaterial({ color: 0x8b9a7d, fog: false });
    var farMat = new THREE.MeshBasicMaterial({ color: 0xc7b294, fog: false });
    var hills = [
      [-150, -3, -360, 150, 20, 70, nearMat],
      [165, -3, -390, 170, 24, 80, nearMat],
      [-230, -4, -520, 220, 30, 110, farMat],
      [240, -4, -540, 240, 34, 120, farMat],
      [0, -6, -620, 340, 42, 140, farMat]
    ];
    for (var i = 0; i < hills.length; i++) {
      var hh = hills[i];
      var m = new THREE.Mesh(G.sphere, hh[6]);
      m.scale.set(hh[3], hh[4], hh[5]);
      m.position.set(hh[0], hh[1], hh[2]);
      m.frustumCulled = false;
      scene.add(m);
    }
  })();

  /* ------------------------------ SCENERY ------------------------------ */
  function buildTree() {
    var g = new THREE.Group();
    var trunk = new THREE.Mesh(G.cylinder, MAT.trunk);
    trunk.scale.set(0.28, 3.6, 0.28);
    trunk.position.y = 1.8;
    trunk.castShadow = true;
    g.add(trunk);

    var blobs = [
      [0, 4.0, 0, 1.8, MAT.leafA],
      [1.0, 3.5, 0.25, 1.15, MAT.leafB],
      [-0.9, 3.7, -0.3, 1.25, MAT.leafA],
      [0.05, 5.0, 0.05, 1.0, MAT.leafB]
    ];
    for (var i = 0; i < blobs.length; i++) {
      var b = blobs[i];
      var leaf = new THREE.Mesh(G.ico, b[4]);
      leaf.scale.setScalar(b[3]);
      leaf.position.set(b[0], b[1], b[2]);
      leaf.castShadow = true;
      leaf.receiveShadow = true;
      g.add(leaf);
    }
    return g;
  }

  function buildHouse() {
    var g = new THREE.Group();
    // plinth + mud-plaster walls + flat mud roof (typical Haryana village house)
    box(6.24, 0.28, 4.86, MAT.concrete, 0, 0.14, 0, g);
    box(5.6, 3.0, 4.2, MAT.mud, 0, 1.62, 0, g);
    box(5.95, 0.24, 4.55, MAT.mudRoof, 0, 3.22, 0, g);

    // roof parapet
    box(5.95, 0.44, 0.24, MAT.mud, 0, 3.55, 2.14, g);
    box(0.24, 0.44, 4.55, MAT.mud, -2.86, 3.55, 0, g);
    box(0.24, 0.44, 4.55, MAT.mud, 2.86, 3.55, 0, g);
    box(5.95, 0.44, 0.24, MAT.mud, 0, 3.55, -2.14, g);

    // wooden door + chhajja (overhang)
    box(1.32, 2.25, 0.12, MAT.wood, 0, 1.25, 2.13, g);
    box(2.5, 0.14, 0.95, MAT.mudRoof, 0, 2.6, 2.5, g);

    // two small wooden windows
    box(0.98, 0.86, 0.12, MAT.wood, -1.85, 1.9, 2.14, g);
    box(0.98, 0.86, 0.12, MAT.wood, 1.85, 1.9, 2.14, g);

    // rooftop water drum + a little stair block
    cyl(0.3, 0.58, MAT.tank, 1.85, 3.62, -1.2, g);
    box(1.25, 0.55, 1.45, MAT.mud, -2.1, 3.5, -1.05, g);
    return g;
  }

  // Placeholder for slots that only have a real-model version. If the model
  // pack is missing the slot simply stays hidden — no visual glitch.
  function buildEmpty() { return new THREE.Group(); }

  // Overhead village water tank on concrete stilts — classic Haryana skyline.
  function buildWaterTank() {    var g = new THREE.Group();
    box(3.4, 0.24, 3.4, MAT.concrete, 0, 0.12, 0, g);

    var lx = [-1.2, 1.2], lz = [-1.2, 1.2];
    for (var a = 0; a < 2; a++) {
      for (var b = 0; b < 2; b++) {
        cyl(0.14, 3.0, MAT.concrete, lx[a], 1.62, lz[b], g);
      }
    }
    box(2.5, 0.1, 0.1, MAT.concrete, 0, 2.4, 1.2, g);
    box(2.5, 0.1, 0.1, MAT.concrete, 0, 2.4, -1.2, g);

    cyl(1.55, 1.5, MAT.tank, 0, 3.85, 0, g);
    cyl(1.62, 0.14, MAT.tankBlue, 0, 4.62, 0, g);
    cyl(0.09, 3.4, MAT.pumpGreen, -1.35, 1.72, 1.15, g);

    // ladder
    box(0.06, 2.2, 0.06, MAT.poleDark, 1.52, 2.35, 0.72, g);
    box(0.06, 2.2, 0.06, MAT.poleDark, 1.52, 2.35, 1.06, g);
    for (var r = 0; r < 5; r++) {
      box(0.06, 0.05, 0.4, MAT.poleDark, 1.52, 1.55 + r * 0.4, 0.89, g);
    }
    return g;
  }

  function buildPole() {
    var g = new THREE.Group();
    cyl(0.12, 8.6, MAT.concrete, 0, 4.3, 0, g);
    box(2.6, 0.12, 0.14, MAT.poleDark, 0, 8.15, 0, g);
    for (var i = -1; i <= 1; i++) {
      cyl(0.06, 0.16, MAT.window, i * 0.95, 8.3, 0, g);
    }
    return g;
  }

  function buildHaystack() {
    var g = new THREE.Group();
    var body = new THREE.Mesh(G.cylinder, MAT.straw);
    body.scale.set(1.15, 1.5, 1.15);
    body.position.y = 0.75;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);
    var top = new THREE.Mesh(G.cone, MAT.straw);
    top.scale.set(1.2, 1.25, 1.2);
    top.position.y = 2.1;
    top.castShadow = true;
    g.add(top);
    return g;
  }

  function buildSign(signMat) {
    var g = new THREE.Group();
    box(0.09, 2.6, 0.09, MAT.poleDark, -1.25, 1.3, 0, g);
    box(0.09, 2.6, 0.09, MAT.poleDark, 1.25, 1.3, 0, g);
    var p = new THREE.Mesh(G.plane, signMat);
    p.scale.set(3.4, 1.05, 1);
    p.position.y = 2.55;
    g.add(p);
    return g;
  }

  /* ---------------------- RURAL HARYANA PROPS -------------------------- */
  // Tau ji on a charpai with his hukka — the most Haryanvi sight on the highway.
  function buildCharpai() {
    var g = new THREE.Group();
    var cot = new THREE.Group();
    var lx = [-1.02, 1.02], lz = [-0.58, 0.58];

    for (var a = 0; a < 2; a++) {
      for (var b = 0; b < 2; b++) {
        cyl(0.07, 0.64, MAT.cotWood, lx[a], 0.32, lz[b], cot);
      }
    }
    box(2.34, 0.12, 0.12, MAT.cotWood, 0, 0.64, -0.58, cot);
    box(2.34, 0.12, 0.12, MAT.cotWood, 0, 0.64, 0.58, cot);
    box(0.12, 0.12, 1.28, MAT.cotWood, -1.12, 0.64, 0, cot);
    box(0.12, 0.12, 1.28, MAT.cotWood, 1.12, 0.64, 0, cot);

    // woven charpai ropes
    var i;
    for (i = 0; i < 8; i++) {
      box(0.045, 0.035, 1.2, MAT.cotRope, -1.02 + i * 0.29, 0.7, 0, cot);
    }
    for (i = 0; i < 5; i++) {
      box(2.24, 0.035, 0.045, MAT.cotRope, 0, 0.695, -0.52 + i * 0.26, cot);
    }
    g.add(cot);

    // tau ji, cross-legged
    var tau = new THREE.Group();
    tau.position.set(-0.2, 0.72, 0.02);

    var legA = box(0.8, 0.2, 0.26, MAT.clothWhite, 0.05, 0.1, 0.16, tau);
    legA.rotation.y = 0.62;
    var legB = box(0.8, 0.2, 0.26, MAT.clothWhite, 0.05, 0.1, -0.1, tau);
    legB.rotation.y = -0.62;

    cyl(0.29, 0.66, MAT.clothWhite, 0, 0.47, 0, tau);        // kurta
    box(0.64, 0.2, 0.36, MAT.clothWhite, 0, 0.82, 0, tau);   // shoulders
    var armL = box(0.15, 0.52, 0.16, MAT.skin, -0.36, 0.6, 0.1, tau);
    armL.rotation.z = 0.42;
    armL.rotation.x = 0.3;
    box(0.15, 0.5, 0.16, MAT.skin, 0.35, 0.58, 0.06, tau);   // right arm

    blob(0.2, MAT.skin, 0, 1.02, 0, tau);                    // head
    box(0.3, 0.26, 0.14, MAT.beard, 0, 0.92, 0.16, tau);     // beard
    box(0.27, 0.06, 0.08, MAT.beard, 0, 1.01, 0.2, tau);     // moustache
    cyl(0.25, 0.15, MAT.clothRed, 0, 1.19, 0, tau);          // pagdi
    blob(0.21, MAT.clothRed, 0, 1.27, 0, tau);
    blob(0.09, MAT.clothRed, 0.16, 1.32, 0.05, tau);         // turban knot
    g.add(tau);

    // hukka
    var hk = new THREE.Group();
    hk.position.set(1.32, 0.7, -0.12);
    cyl(0.18, 0.16, MAT.hukka, 0, 0.08, 0, hk);
    blob(0.22, MAT.hukka, 0, 0.27, 0, hk);
    cyl(0.05, 0.5, MAT.hukkaGold, 0, 0.56, 0, hk);
    cyl(0.13, 0.13, MAT.hukka, 0, 0.87, 0, hk);
    cyl(0.03, 0.66, MAT.hukka, 0.2, 0.62, 0.12, hk).rotation.z = -0.72;
    var mouth = cyl(0.026, 0.44, MAT.hukkaGold, 0.44, 0.45, 0.26, hk);
    mouth.rotation.z = 0.4;
    mouth.rotation.x = 0.9;
    g.add(hk);

    // looping hukka smoke, animated locally in updateHukka()
    var puffs = [];
    for (i = 0; i < 4; i++) {
      var pm = new THREE.SpriteMaterial({
        map: ASSETS.flashTex,
        color: 0xece7dc,
        transparent: true,
        opacity: 0,
        depthWrite: false
      });
      var ps = new THREE.Sprite(pm);
      ps.position.set(1.32, 1.05, -0.12);
      ps.scale.set(0.01, 0.01, 1);
      g.add(ps);
      puffs.push({
        s: ps,
        t: i / 4,
        speed: rand(0.14, 0.22),
        phase: rand(0, Math.PI * 2),
        x0: 1.32 + rand(-0.06, 0.06),
        y0: 1.02,
        sc: rand(0.55, 0.95)
      });
    }
    g.userData.hukka = { puffs: puffs };
    return g;
  }

  // Village hand pump, bucket and a little concrete trough.
  function buildHandpump() {
    var g = new THREE.Group();
    box(1.6, 0.22, 1.15, MAT.concrete, 0, 0.11, 0, g);
    cyl(0.17, 1.5, MAT.pumpGreen, 0, 0.95, 0, g);
    box(0.54, 0.18, 0.24, MAT.pumpGreen, 0, 1.73, 0, g);
    var spout = cyl(0.07, 0.46, MAT.pumpGreen, 0, 1.58, 0.3, g);
    spout.rotation.x = Math.PI / 2;
    var lever = box(0.09, 0.07, 0.95, MAT.poleDark, 0, 1.85, -0.34, g);
    lever.rotation.x = -0.42;
    blob(0.09, MAT.hukkaGold, 0, 1.83, 0.02, g);

    cyl(0.27, 0.32, MAT.poleDark, 0.58, 0.3, 0.52, g);
    cyl(0.23, 0.05, MAT.water, 0.58, 0.42, 0.52, g);

    box(1.7, 0.32, 0.55, MAT.concrete, -1.25, 0.16, 0.4, g);
    cyl(0.05, 1.4, MAT.pumpGreen, -1.25, 0.85, 0.46, g);
    return g;
  }

  // Desi tractor parked in the field.
  function buildTractor() {
    var g = new THREE.Group();
    box(3.5, 0.5, 1.2, MAT.tractorRed, 0, 0.9, 0, g);
    box(1.8, 0.9, 1.06, MAT.tractorRed, 1.0, 1.35, 0, g);
    box(0.09, 0.62, 0.82, MAT.poleDark, 1.9, 1.3, 0, g);
    box(0.92, 1.05, 1.0, MAT.tractorRed, -0.85, 1.55, 0, g);
    box(0.72, 0.3, 0.9, MAT.poleDark, -0.85, 1.1, 0, g);
    box(2.0, 0.14, 1.3, MAT.tractorYellow, -0.1, 0.78, 0, g);
    cyl(0.07, 1.05, MAT.poleDark, 1.55, 1.95, -0.34, g);

    var sw = cyl(0.3, 0.06, MAT.poleDark, -0.15, 1.92, 0.1, g);
    sw.rotation.z = Math.PI / 2;

    function tractorWheel(x, y, z, r, w) {
      var wm = new THREE.Mesh(G.cylinder, MAT.poleDark);
      wm.scale.set(r, w, r);
      wm.position.set(x, y, z);
      wm.rotation.x = Math.PI / 2;
      wm.castShadow = true;
      g.add(wm);
      var hub = new THREE.Mesh(G.cylinder, MAT.tractorYellow);
      hub.scale.set(r * 0.45, w + 0.04, r * 0.45);
      hub.position.set(x, y, z);
      hub.rotation.x = Math.PI / 2;
      g.add(hub);
    }
    tractorWheel(-1.05, 0.82, 0.82, 0.8, 0.36);
    tractorWheel(-1.05, 0.82, -0.82, 0.8, 0.36);
    tractorWheel(1.28, 0.46, 0.7, 0.46, 0.26);
    tractorWheel(1.28, 0.46, -0.7, 0.46, 0.26);

    box(1.5, 0.5, 0.25, MAT.tractorRed, -2.0, 1.1, 0, g);
    return g;
  }

  // Buffalo standing in the mustard, completely unbothered.
  function buildBuffalo() {
    var g = new THREE.Group();
    var body = blob(0.8, MAT.buffalo, 0, 1.05, 0, g);
    body.scale.set(1.3, 0.82, 0.72);
    blob(0.46, MAT.buffalo, 0.98, 1.2, 0, g);
    box(0.55, 0.32, 0.4, MAT.buffalo, 1.3, 1.0, 0, g);
    blob(0.15, MAT.beard, 1.16, 1.32, 0.24, g);

    var h1 = cyl(0.07, 0.55, MAT.beard, 0.98, 1.62, 0.26, g);
    h1.rotation.z = 1.0;
    h1.rotation.x = -0.4;
    var h2 = cyl(0.07, 0.55, MAT.beard, 0.98, 1.62, -0.26, g);
    h2.rotation.z = 1.0;
    h2.rotation.x = 0.4;

    var legs = [[-0.62, 0.3], [-0.62, -0.3], [0.58, 0.3], [0.58, -0.3]];
    for (var i = 0; i < legs.length; i++) {
      cyl(0.11, 0.92, MAT.buffalo, legs[i][0], 0.46, legs[i][1], g);
    }
    var tail = cyl(0.045, 0.9, MAT.buffalo, -0.98, 1.1, 0, g);
    tail.rotation.z = 0.32;
    return g;
  }

  // Painted brick wall: JAT / HR 16 / village slogan.
  function buildWallSign(paintMat) {
    var g = new THREE.Group();
    box(0.62, 3.0, 0.62, MAT.wall, -3.2, 1.5, 0, g);
    box(0.62, 3.0, 0.62, MAT.wall, 3.2, 1.5, 0, g);
    box(7.0, 0.4, 0.72, MAT.roof, 0, 3.05, 0, g);
    box(6.7, 2.8, 0.3, MAT.wall, 0, 1.55, -0.18, g);
    var p = new THREE.Mesh(G.plane, paintMat);
    p.scale.set(6.4, 2.6, 1);
    p.position.set(0, 1.6, 0.02);
    g.add(p);
    return g;
  }

  // Courtyard wall, metal gate, tulsi pot and a clothesline with desi clothes.
  function buildCourtyard() {
    var g = new THREE.Group();
    box(3.4, 1.15, 0.22, MAT.mud, -2.25, 0.58, 0, g);
    box(3.4, 1.15, 0.22, MAT.mud, 2.25, 0.58, 0, g);
    box(0.52, 1.7, 0.52, MAT.mud, -0.62, 0.85, 0, g);
    box(0.52, 1.7, 0.52, MAT.mud, 0.62, 0.85, 0, g);
    for (var i = 0; i < 5; i++) {
      box(0.05, 1.15, 0.05, MAT.poleDark, -0.4 + i * 0.2, 0.62, 0.02, g);
    }
    box(1.1, 0.06, 0.06, MAT.poleDark, 0, 1.18, 0.02, g);

    cyl(0.26, 0.38, MAT.clothRed, -1.25, 0.2, -0.9, g);
    blob(0.3, MAT.leafB, -1.25, 0.62, -0.9, g);

    cyl(0.05, 2.3, MAT.cotWood, -1.9, 1.15, -2.3, g);
    cyl(0.05, 2.3, MAT.cotWood, 1.9, 1.15, -2.3, g);
    box(4.0, 0.02, 0.02, MAT.poleDark, 0, 2.24, -2.3, g);
    box(0.82, 0.62, 0.03, MAT.clothRed, -1.15, 1.9, -2.3, g);
    box(0.72, 0.56, 0.03, MAT.clothWhite, 0.05, 1.92, -2.3, g);
    box(0.64, 0.5, 0.03, MAT.tractorYellow, 1.2, 1.94, -2.3, g);
    return g;
  }

  var segments = [];
  var scrollOffset = 0;

  function createSegment() {
    var seg = new THREE.Group();
    var slots = { fields: [], trees: [], houses: [], poles: [], hays: [], signs: [], specials: [] };
    var i;

    for (i = 0; i < 6; i++) {
      var field = new THREE.Mesh(G.plane, MAT.grass);
      field.rotation.x = -Math.PI / 2;
      field.receiveShadow = true;
      seg.add(field);
      slots.fields.push(field);
    }

    // small shoulder stones + dry grass tufts (one draw call each per segment)
    var dummy = new THREE.Object3D();
    var rockMesh = new THREE.InstancedMesh(G.ico, MAT.stone, 14);
    for (i = 0; i < 14; i++) {
      dummy.position.set((i % 2 ? 1 : -1) * rand(6.4, 10.6), rand(0.03, 0.14), rand(-29, 29));
      dummy.rotation.set(rand(0, 3.1), rand(0, 3.1), rand(0, 3.1));
      dummy.scale.set(rand(0.09, 0.3), rand(0.06, 0.18), rand(0.09, 0.3));
      dummy.updateMatrix();
      rockMesh.setMatrixAt(i, dummy.matrix);
    }
    rockMesh.instanceMatrix.needsUpdate = true;
    rockMesh.castShadow = true;
    rockMesh.receiveShadow = true;
    rockMesh.frustumCulled = false;
    seg.add(rockMesh);

    var tuftMesh = new THREE.InstancedMesh(G.cone, MAT.dryGrass, 24);
    for (i = 0; i < 24; i++) {
      dummy.position.set((i % 2 ? 1 : -1) * rand(6.2, 8.4), 0.16, rand(-29, 29));
      dummy.rotation.set(rand(-0.12, 0.12), rand(0, 3.1), rand(-0.12, 0.12));
      dummy.scale.set(rand(0.08, 0.16), rand(0.28, 0.55), rand(0.08, 0.16));
      dummy.updateMatrix();
      tuftMesh.setMatrixAt(i, dummy.matrix);
    }
    tuftMesh.instanceMatrix.needsUpdate = true;
    tuftMesh.castShadow = false;
    tuftMesh.receiveShadow = true;
    tuftMesh.frustumCulled = false;
    seg.add(tuftMesh);

    // highway delineator posts with red reflectors whipping past the edges
    var REFLECTOR_MAT = new THREE.MeshStandardMaterial({
      color: 0x550000, emissive: 0xff2a18, emissiveIntensity: 1.6, roughness: 0.4
    });
    var postMesh = new THREE.InstancedMesh(G.box, MAT.concrete, 14);
    var reflMesh = new THREE.InstancedMesh(G.box, REFLECTOR_MAT, 14);
    var reflIdx = 0;
    for (var rSide = -1; rSide <= 1; rSide += 2) {
      for (var rZ = -27; rZ <= 27; rZ += 9) {
        dummy.position.set(rSide * 5.85, 0.35, rZ);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.13, 0.7, 0.13);
        dummy.updateMatrix();
        postMesh.setMatrixAt(reflIdx, dummy.matrix);
        dummy.position.set(rSide * 5.85, 0.62, rZ);
        dummy.scale.set(0.17, 0.13, 0.17);
        dummy.updateMatrix();
        reflMesh.setMatrixAt(reflIdx, dummy.matrix);
        reflIdx++;
      }
    }
    postMesh.instanceMatrix.needsUpdate = true;
    reflMesh.instanceMatrix.needsUpdate = true;
    postMesh.castShadow = false;
    reflMesh.castShadow = false;
    postMesh.frustumCulled = false;
    reflMesh.frustumCulled = false;
    seg.add(postMesh);
    seg.add(reflMesh);
    for (i = 0; i < 6; i++) {
      var tree = buildTree();
      prepareSlot(tree, Math.random() < 0.45 ? 'palm' : 'tree');
      seg.add(tree);
      slots.trees.push(tree);
    }
    for (i = 0; i < 3; i++) {
      var house = buildHouse();
      prepareSlot(house, Math.random() < 0.72 ? pick(['house_a', 'house_b', 'cottage']) : null);
      seg.add(house);
      slots.houses.push(house);
    }
    for (i = 0; i < 2; i++) {
      var pole = buildPole();
      seg.add(pole);
      slots.poles.push(pole);
    }
    for (i = 0; i < 3; i++) {
      var hay = buildHaystack();
      prepareSlot(hay, 'hay');
      seg.add(hay);
      slots.hays.push(hay);
    }
    var sign = buildSign(MAT.sign1);
    seg.add(sign);
    slots.signs.push(sign);

    // One special rural prop is shown per segment (hidden ones cost nothing
    // to render, so this stays fast on phones). Keys swap in real CC0 models
    // when available; the procedural version remains the fallback.
    var specialBuilders = [
      buildCharpai,
      buildHandpump,
      buildTractor,
      buildBuffalo,
      buildWaterTank,
      buildCourtyard,
      function () { return buildWallSign(MAT.wallPaintA); },
      function () { return buildWallSign(MAT.wallPaintB); },
      buildEmpty,
      buildEmpty,
      buildEmpty,
      buildEmpty,
      buildEmpty,
      buildEmpty,
      buildEmpty,
      buildCow,
      function () { return buildCar(pick(CAR_COLORS)); },
      function () { return buildCar(pick(CAR_COLORS)); },
      function () { return buildSign(MAT.sign2); }
    ];
    var specialKeys = [
      null, null, 'tractor', 'bull', 'watertower_a', null, null, null,
      'well', 'market', 'stand', 'temple', 'hut', 'cart', 'watertower_b',
      'cow2', 'sedan', 'sports', 'sign'
    ];
    for (i = 0; i < specialBuilders.length; i++) {
      var special = specialBuilders[i]();
      special.userData.deferHidden = true;
      prepareSlot(special, specialKeys[i]);
      special.visible = false;
      seg.add(special);
      slots.specials.push(special);
    }

    seg.userData.slots = slots;
    return seg;
  }

  var SIGN_MATS = [MAT.sign1, MAT.sign2, MAT.sign3];

  function randomizeSegment(seg) {
    var slots = seg.userData.slots;
    var i, item, side;

    for (i = 0; i < slots.fields.length; i++) {
      item = slots.fields[i];
      side = (i % 2 === 0) ? -1 : 1;
      var fw = rand(16, 30);
      var fd = rand(14, 26);
      item.material = Math.random() < 0.55 ? MAT.mustard : MAT.grass;
      item.visible = true;
      item.scale.set(fw, fd, 1);
      item.rotation.z = rand(0, Math.PI * 2);
      item.position.set(side * (7.5 + fw / 2 + rand(0, 12)), 0.035, rand(-30, 30));
    }

    for (i = 0; i < slots.trees.length; i++) {
      item = slots.trees[i];
      side = (i % 2 === 0) ? -1 : 1;
      item.visible = true;
      item.position.set(side * rand(10.5, 34), 0, rand(-30, 30));
      item.rotation.y = rand(0, Math.PI * 2);
      var ts = rand(0.8, 1.35);
      item.scale.set(ts, ts * rand(0.95, 1.12), ts);
    }

    for (i = 0; i < slots.houses.length; i++) {
      item = slots.houses[i];
      side = (i % 2 === 0) ? -1 : 1;
      item.visible = Math.random() < 0.78;
      item.position.set(side * rand(15, 26), 0, rand(-28, 28));
      item.rotation.y = side < 0 ? 0.55 : -0.55;
    }

    for (i = 0; i < slots.poles.length; i++) {
      item = slots.poles[i];
      side = (i % 2 === 0) ? -1 : 1;
      item.visible = true;
      item.position.set(side * 7.6, 0, rand(-28, 28));
    }

    for (i = 0; i < slots.hays.length; i++) {
      item = slots.hays[i];
      side = (i % 2 === 0) ? -1 : 1;
      item.visible = Math.random() < 0.72;
      item.position.set(side * rand(9, 17), 0, rand(-28, 28));
      item.scale.setScalar(rand(0.8, 1.25));
    }

    for (i = 0; i < slots.signs.length; i++) {
      item = slots.signs[i];
      side = Math.random() < 0.5 ? -1 : 1;
      item.visible = Math.random() < 0.34;
      item.position.set(side * 7.2, 0, rand(-26, 26));
      item.rotation.y = side < 0 ? 0 : Math.PI;
      item.children[2].material = pick(SIGN_MATS);
    }

    // exactly one rural "hero" prop per segment, alternating sides
    var specials = slots.specials;
    var ready = [];
    for (i = 0; i < specials.length; i++) {
      var sp = specials[i];
      var hasProc = sp.userData.procRoot && sp.userData.procRoot.children.length > 0;
      var hasModel = sp.userData.modelKey && MODELS[sp.userData.modelKey];
      if (sp.userData.modelClone || hasProc || hasModel) ready.push(i);
    }
    var chosen = ready.length ? ready[Math.floor(Math.random() * ready.length)]
                              : Math.floor(Math.random() * specials.length);
    for (i = 0; i < specials.length; i++) {
      specials[i].visible = (i === chosen);
    }
    var hero = specials[chosen];
    trySwapModel(hero);
    side = Math.random() < 0.5 ? -1 : 1;
    hero.position.set(side * rand(13, 19), 0, rand(-25, 25));
    hero.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
    var hs = rand(0.92, 1.12);
    hero.scale.set(hs, hs, hs);
  }

  function buildScenery() {
    for (var i = 0; i < CONFIG.segmentCount; i++) {
      var seg = createSegment();
      randomizeSegment(seg);
      seg.position.z = 40 - i * CONFIG.segmentLength;
      scene.add(seg);
      segments.push(seg);
    }
  }

  /* ------------------------------- CLOUDS ------------------------------ */
  var cloudMat = new THREE.MeshBasicMaterial({ color: 0xf7fafc, fog: false, transparent: true, opacity: 0.5, depthWrite: false });
  var clouds = [];
  function buildClouds() {
    for (var i = 0; i < 7; i++) {
      var cl = new THREE.Group();
      for (var j = 0; j < 3; j++) {
        var puff = new THREE.Mesh(G.sphere, cloudMat);
        puff.scale.set(rand(13, 22), rand(1.8, 3.6), rand(8, 14));
        puff.position.set(j * 8 - 8 + rand(-3, 3), rand(-1, 1), rand(-3, 3));
        cl.add(puff);
      }
      cl.position.set(rand(-180, 180), rand(50, 86), rand(-120, -450));
      scene.add(cl);
      clouds.push(cl);
    }
  }

  /* --------------------------- PLAYER VEHICLE -------------------------- */
  var THAR_BODY = new THREE.MeshStandardMaterial({ color: 0x121216, roughness: 0.42, metalness: 0.6 });
  var THAR_DARK = new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.9, metalness: 0.15 });
  var GLASS = new THREE.MeshStandardMaterial({ color: 0x0b141c, roughness: 0.08, metalness: 0.95, transparent: true, opacity: 0.9 });
  var TIRE = new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.95 });
  var RIM = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.9 });
  var TAIL = new THREE.MeshStandardMaterial({ color: 0x3a0000, emissive: 0xff1a00, emissiveIntensity: 1.5, roughness: 0.4 });
  var HEAD = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff0c0, emissiveIntensity: 1.2, roughness: 0.3 });
  var CHROME = new THREE.MeshStandardMaterial({ color: 0x3a3a3e, roughness: 0.4, metalness: 0.85 });

  function makeWheel(radius, width, parent, x, y, z) {
    var wg = new THREE.Group();
    wg.position.set(x, y, z);
    wg.rotation.z = Math.PI / 2;

    var tire = new THREE.Mesh(G.cylinder, TIRE);
    tire.scale.set(radius, width, radius);
    tire.castShadow = true;
    wg.add(tire);

    var hub = new THREE.Mesh(G.cylinder, RIM);
    hub.scale.set(radius * 0.46, width + 0.02, radius * 0.46);
    wg.add(hub);

    var spinner = new THREE.Group();
    for (var k = 0; k < 4; k++) {
      var spoke = new THREE.Mesh(G.box, RIM);
      spoke.scale.set(radius * 0.12, width + 0.05, radius * 0.82);
      spoke.rotation.y = (k * Math.PI) / 4;
      spinner.add(spoke);
    }
    wg.add(spinner);
    wg.userData.spinner = spinner;

    if (parent) parent.add(wg);
    return wg;
  }

  function buildThar() {
    var g = new THREE.Group();

    box(1.98, 0.78, 4.25, THAR_BODY, 0, 0.98, 0, g);          // main body
    box(1.9, 0.36, 1.3, THAR_BODY, 0, 1.45, -1.25, g);        // bonnet
    box(1.82, 0.85, 2.05, GLASS, 0, 1.78, 0.28, g);           // cabin glass
    box(1.96, 0.14, 2.3, THAR_BODY, 0, 2.27, 0.25, g);        // roof
    box(1.72, 0.1, 1.9, THAR_BODY, 0, 1.35, 0.28, g);         // belt line

    // pillars
    var px = [-0.9, 0.9];
    var pz = [-0.75, 1.3];
    for (var a = 0; a < 2; a++) {
      for (var b = 0; b < 2; b++) {
        box(0.12, 0.9, 0.12, THAR_BODY, px[a], 1.78, pz[b], g);
      }
    }

    // bumpers + grille
    box(2.06, 0.3, 0.34, CHROME, 0, 0.72, -2.18, g);
    box(2.06, 0.3, 0.34, CHROME, 0, 0.72, 2.18, g);
    box(1.6, 0.28, 0.08, THAR_DARK, 0, 1.18, -2.17, g);
    box(1.5, 0.12, 0.06, CHROME, 0, 1.0, -2.19, g);

    // lights
    box(0.32, 0.22, 0.08, HEAD, -0.72, 1.3, -2.19, g);
    box(0.32, 0.22, 0.08, HEAD, 0.72, 1.3, -2.19, g);
    box(0.26, 0.3, 0.08, TAIL, -0.78, 1.32, 2.19, g);
    box(0.26, 0.3, 0.08, TAIL, 0.78, 1.32, 2.19, g);

    // wheels
    makeWheel(0.56, 0.42, g, -1.0, 0.56, -1.45);
    makeWheel(0.56, 0.42, g, 1.0, 0.56, -1.45);
    makeWheel(0.56, 0.42, g, -1.0, 0.56, 1.45);
    makeWheel(0.56, 0.42, g, 1.0, 0.56, 1.45);

    // rear spare tyre (stepney)
    var step = new THREE.Mesh(G.cylinder, TIRE);
    step.scale.set(0.5, 0.22, 0.5);
    step.rotation.x = Math.PI / 2;
    step.position.set(0, 1.42, 2.32);
    step.castShadow = true;
    g.add(step);
    var stepHub = new THREE.Mesh(G.cylinder, RIM);
    stepHub.scale.set(0.22, 0.24, 0.22);
    stepHub.rotation.x = Math.PI / 2;
    stepHub.position.set(0, 1.42, 2.36);
    g.add(stepHub);

    // roof light bar
    box(1.25, 0.1, 0.16, CHROME, 0, 2.4, -0.72, g);
    box(0.22, 0.14, 0.12, HEAD, -0.38, 2.46, -0.72, g);
    box(0.22, 0.14, 0.12, HEAD, 0, 2.46, -0.72, g);
    box(0.22, 0.14, 0.12, HEAD, 0.38, 2.46, -0.72, g);

    // snorkel + mirrors + side steps
    cyl(0.06, 1.05, THAR_DARK, 0.92, 1.8, -0.82, g);
    box(0.06, 0.14, 0.22, THAR_DARK, -1.02, 1.7, -0.66, g);
    box(0.06, 0.14, 0.22, THAR_DARK, 1.02, 1.7, -0.66, g);
    box(0.16, 0.08, 1.5, CHROME, -1.0, 0.6, 0.15, g);
    box(0.16, 0.08, 1.5, CHROME, 1.0, 0.6, 0.15, g);

    return g;
  }

  var playerRig = new THREE.Group();
  scene.add(playerRig);
  var playerVisual = new THREE.Group();
  playerRig.add(playerVisual);
  playerVisual.add(buildThar());

  // "HR 16 JAT" number plate (stays attached even after a .glb swap)
  var plateMat = new THREE.MeshBasicMaterial({ map: ASSETS.plateTex, side: THREE.DoubleSide });
  var plate = new THREE.Mesh(G.plane, plateMat);
  plate.scale.set(1.15, 0.29, 1);
  plate.position.set(0, 0.72, 2.37);
  playerRig.add(plate);

  // Nitro exhaust flames (blue outer, orange core) + rear glow light.
  var nitroFlames = [];
  [-0.62, 0.62].forEach(function (fx) {
    var outer = new THREE.Sprite(new THREE.SpriteMaterial({
      map: ASSETS.flashTex, color: 0x3f8cff, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    outer.position.set(fx, 0.42, 2.66);
    outer.scale.set(0.85, 1.7, 1);
    outer.visible = false;
    playerRig.add(outer);
    var inner = new THREE.Sprite(new THREE.SpriteMaterial({
      map: ASSETS.flashTex, color: 0xffa63f, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    inner.position.set(fx, 0.42, 2.6);
    inner.scale.set(0.45, 0.95, 1);
    inner.visible = false;
    playerRig.add(inner);
    nitroFlames.push({ outer: outer, inner: inner, base: rand(0.85, 1.15) });
  });
  var nitroLight = new THREE.PointLight(0x66bbff, 0, 9, 2);
  nitroLight.position.set(0, 0.7, 3.1);
  playerRig.add(nitroLight);

  // ------------------------- ROOF ARTILLERY -------------------------
  var GUN_METAL = new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.42, metalness: 0.9 });
  var GUN_DARK = new THREE.MeshStandardMaterial({ color: 0x121518, roughness: 0.72, metalness: 0.55 });
  var GUN_GOLD = new THREE.MeshStandardMaterial({ color: 0xb8912f, roughness: 0.35, metalness: 0.85 });

  var artillery = new THREE.Group();
  artillery.position.set(0, 2.34, 0.18);
  playerRig.add(artillery);

  // mount plate bolted on the roof
  box(0.94, 0.09, 0.94, GUN_DARK, 0, 0.02, 0, artillery);
  box(0.72, 0.05, 0.12, GUN_GOLD, 0, 0.07, -0.3, artillery);
  box(0.72, 0.05, 0.12, GUN_GOLD, 0, 0.07, 0.3, artillery);

  // turret hub + cradle
  cyl(0.25, 0.2, GUN_METAL, 0, 0.12, 0, artillery);
  box(0.52, 0.12, 0.32, GUN_DARK, 0, 0.24, 0.02, artillery);

  // side shield plates
  var shieldL = box(0.05, 0.5, 0.66, GUN_METAL, -0.36, 0.42, -0.12, artillery);
  shieldL.rotation.y = 0.18;
  var shieldR = box(0.05, 0.5, 0.66, GUN_METAL, 0.36, 0.42, -0.12, artillery);
  shieldR.rotation.y = -0.18;

  // ammo box + belt + grab handles
  box(0.24, 0.26, 0.4, GUN_DARK, 0.34, 0.22, 0.26, artillery);
  box(0.16, 0.12, 0.06, GUN_GOLD, 0.3, 0.3, 0.46, artillery);
  box(0.04, 0.04, 0.34, GUN_METAL, -0.31, 0.3, 0.18, artillery);
  box(0.04, 0.04, 0.34, GUN_METAL, 0.31, 0.3, 0.06, artillery);

  // elevating barrel assembly (recoils on every shot)
  var gunBarrel = new THREE.Group();
  gunBarrel.position.set(0, 0.36, 0.02);
  gunBarrel.rotation.x = -0.14;
  artillery.add(gunBarrel);

  var tube = cyl(0.075, 1.3, GUN_METAL, 0, 0, -0.6, gunBarrel);
  tube.rotation.x = Math.PI / 2;

  var ring1 = cyl(0.1, 0.07, GUN_GOLD, 0, 0, -0.32, gunBarrel);
  ring1.rotation.x = Math.PI / 2;
  var ring2 = cyl(0.095, 0.06, GUN_DARK, 0, 0, -0.95, gunBarrel);
  ring2.rotation.x = Math.PI / 2;

  // muzzle brake
  box(0.24, 0.2, 0.2, GUN_DARK, 0, 0, -1.28, gunBarrel);
  box(0.13, 0.13, 0.16, GUN_GOLD, 0, 0, -1.35, gunBarrel);

  // breech + sights
  box(0.24, 0.24, 0.3, GUN_DARK, 0, 0.02, 0.12, gunBarrel);
  box(0.03, 0.13, 0.13, GUN_METAL, 0.14, 0.14, -0.3, gunBarrel);
  box(0.03, 0.1, 0.1, GUN_DARK, -0.14, 0.12, -0.9, gunBarrel);

  // muzzle rig lives at the tip of the barrel
  var muzzle = new THREE.Group();
  muzzle.position.set(0, 0, -1.42);
  gunBarrel.add(muzzle);

  var flashMat = new THREE.SpriteMaterial({
    map: ASSETS.flashTex,
    color: 0xffe066,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
    opacity: 1
  });
  var flashSprite = new THREE.Sprite(flashMat);
  flashSprite.scale.set(0.01, 0.01, 1);
  muzzle.add(flashSprite);

  var glowMat = new THREE.SpriteMaterial({
    map: ASSETS.flashTex,
    color: 0xff8a2a,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
    opacity: 1
  });
  var glowSprite = new THREE.Sprite(glowMat);
  glowSprite.scale.set(0.01, 0.01, 1);
  muzzle.add(glowSprite);

  var muzzleLight = new THREE.PointLight(0xffb347, 0, 26, 2);
  muzzle.add(muzzleLight);

  var smokes = [];
  var casings = [];

  function spawnSmoke() {
    var wp = new THREE.Vector3();
    muzzle.getWorldPosition(wp);
    for (var i = 0; i < 6; i++) {
      var m = new THREE.SpriteMaterial({
        map: ASSETS.flashTex,
        color: 0xb9b3a6,
        transparent: true,
        opacity: 0.5,
        depthWrite: false
      });
      var sp = new THREE.Sprite(m);
      sp.scale.set(0.45, 0.45, 1);
      sp.position.copy(wp);
      sp.position.x += rand(-0.12, 0.12);
      sp.position.y += rand(-0.08, 0.12);
      sp.position.z += rand(-0.12, 0.12);
      scene.add(sp);
      smokes.push({
        s: sp,
        life: rand(0.55, 1.05),
        life0: 1,
        vx: rand(-0.55, 0.55),
        vy: rand(0.5, 1.5),
        vz: rand(-1.8, 0.3),
        sc: rand(0.5, 1.15)
      });
      smokes[smokes.length - 1].life0 = smokes[smokes.length - 1].life;
    }
  }

  function spawnCasing() {
    var wp = new THREE.Vector3();
    muzzle.getWorldPosition(wp);
    var shell = new THREE.Mesh(G.box, GUN_GOLD);
    shell.scale.set(0.05, 0.05, 0.13);
    shell.position.copy(wp);
    scene.add(shell);
    casings.push({
      m: shell,
      life: 1.3,
      vx: rand(1.1, 2.6),
      vy: rand(1.6, 3.2),
      vz: rand(0.1, 1.1),
      spin: rand(-11, 11)
    });
  }

  function updateShotFx(dt) {
    for (var i = smokes.length - 1; i >= 0; i--) {
      var p = smokes[i];
      p.life -= dt;
      p.s.position.x += p.vx * dt;
      p.s.position.y += p.vy * dt;
      p.s.position.z += p.vz * dt;
      p.vy += 0.35 * dt;
      var age = 1 - Math.max(0, p.life) / p.life0;
      p.s.scale.setScalar(p.sc * (0.5 + age * 2.2));
      p.s.material.opacity = Math.max(0, 1 - age) * 0.42;
      if (p.life <= 0) {
        scene.remove(p.s);
        p.s.material.dispose();
        smokes.splice(i, 1);
      }
    }

    for (var c = casings.length - 1; c >= 0; c--) {
      var k = casings[c];
      k.life -= dt;
      k.m.position.x += k.vx * dt;
      k.m.position.y += k.vy * dt;
      k.m.position.z += k.vz * dt;
      k.vy -= 11 * dt;
      k.m.rotation.x += k.spin * dt;
      k.m.rotation.z += k.spin * 0.6 * dt;
      if (k.life <= 0 || k.m.position.y < -0.4) {
        scene.remove(k.m);
        casings.splice(c, 1);
      }
    }
  }

  function clearShotFx() {
    for (var i = 0; i < smokes.length; i++) {
      scene.remove(smokes[i].s);
      smokes[i].s.material.dispose();
    }
    smokes.length = 0;
    for (var c = 0; c < casings.length; c++) scene.remove(casings[c].m);
    casings.length = 0;
  }

  /* --------------------------- NITRO PICKUPS --------------------------- */
  // The big silver stainless doodh-can (100-litre tin wala can) sits on the
  // road as a nitro pickup. Drive over it to refill; burn with SHIFT / 🔥.
  var CAN_STEEL = new THREE.MeshStandardMaterial({ color: 0xd7dde3, roughness: 0.28, metalness: 0.92 });
  var CAN_DARK = new THREE.MeshStandardMaterial({ color: 0x8b939b, roughness: 0.42, metalness: 0.85 });
  var CAN_BAND = new THREE.MeshStandardMaterial({ color: 0x1f6fb2, roughness: 0.5, metalness: 0.3 });
  var nitroPickups = [];

  function buildMilkCan() {
    var g = new THREE.Group();
    var disposables = [];

    cyl(0.34, 0.95, CAN_STEEL, 0, 0.48, 0, g);                       // body
    var shoulderGeo = new THREE.CylinderGeometry(0.15, 0.34, 0.3, 20);
    disposables.push(shoulderGeo);
    var shoulder = new THREE.Mesh(shoulderGeo, CAN_STEEL);
    shoulder.position.y = 1.1;
    shoulder.castShadow = true;
    g.add(shoulder);
    cyl(0.15, 0.2, CAN_STEEL, 0, 1.33, 0, g);                        // neck
    cyl(0.2, 0.1, CAN_DARK, 0, 1.47, 0, g);                          // lid cap

    var bandGeo = new THREE.CylinderGeometry(0.348, 0.348, 0.2, 20, 1, true);
    disposables.push(bandGeo);
    var band = new THREE.Mesh(bandGeo, CAN_BAND);
    band.position.y = 0.62;
    g.add(band);

    // rolled rims top + bottom
    [0.1, 0.92].forEach(function (ry) {
      var rimGeo = new THREE.TorusGeometry(0.34, 0.032, 8, 24);
      disposables.push(rimGeo);
      var rim = new THREE.Mesh(rimGeo, CAN_DARK);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = ry;
      rim.castShadow = true;
      g.add(rim);
    });

    // side handles
    [-1, 1].forEach(function (sd) {
      var hGeo = new THREE.TorusGeometry(0.15, 0.028, 8, 16);
      disposables.push(hGeo);
      var handle = new THREE.Mesh(hGeo, CAN_DARK);
      handle.position.set(sd * 0.39, 0.98, 0);
      handle.rotation.y = Math.PI / 2;
      handle.castShadow = true;
      g.add(handle);
    });

    // glowing pickup ring + sparkle so it reads from far down the road
    var ringGeo = new THREE.RingGeometry(0.58, 0.82, 28);
    disposables.push(ringGeo);
    var ringMat = new THREE.MeshBasicMaterial({
      color: 0x53d7ff, transparent: true, opacity: 0.85,
      side: THREE.DoubleSide, depthWrite: false
    });
    disposables.push(ringMat);
    var ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    g.add(ring);

    var sparkMat = new THREE.SpriteMaterial({
      map: ASSETS.flashTex, color: 0x8fe6ff, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    disposables.push(sparkMat);
    var spark = new THREE.Sprite(sparkMat);
    spark.position.y = 2.3;
    spark.scale.set(0.85, 0.85, 1);
    g.add(spark);

    g.userData.ring = ring;
    g.userData.spark = spark;
    g.userData.disposables = disposables;
    return g;
  }

  function disposeCan(p) {
    var list = p.userData.disposables || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].dispose) list[i].dispose();
    }
  }

  function spawnNitroCan(lane, z) {
    var can = buildMilkCan();
    can.position.set(CONFIG.laneX[lane], 0, z);
    can.userData.lane = lane;
    can.userData.bob = Math.random() * Math.PI * 2;
    scene.add(can);
    nitroPickups.push(can);
  }

  function clearNitroPickups() {
    for (var i = 0; i < nitroPickups.length; i++) {
      scene.remove(nitroPickups[i]);
      disposeCan(nitroPickups[i]);
    }
    nitroPickups.length = 0;
  }

  function updateNitroPickups(dt) {
    if (state.mode === 'playing' && state.distance >= state.nextNitroAt) {
      spawnNitroCan(Math.floor(rand(0, 3)), -95 - rand(0, 25));
      state.nextNitroAt = state.distance + rand(38, 62);
    }
    for (var i = nitroPickups.length - 1; i >= 0; i--) {
      var p = nitroPickups[i];
      if (state.mode === 'playing' || state.mode === 'crash') {
        p.position.z += state.speed * dt;
      }
      p.rotation.y += dt * 1.6;
      p.position.y = 0.03 + Math.sin(state.time * 3 + p.userData.bob) * 0.05;
      var pulse = 1 + Math.sin(state.time * 6 + p.userData.bob) * 0.14;
      if (p.userData.ring) p.userData.ring.scale.set(pulse, pulse, 1);
      if (p.userData.spark) {
        var ss = 0.7 + Math.sin(state.time * 7 + p.userData.bob) * 0.22;
        p.userData.spark.scale.set(ss, ss, 1);
      }

      var taken = false;
      if (state.mode === 'playing' &&
          Math.abs(p.position.z) < 2.1 &&
          Math.abs(p.position.x - playerRig.position.x) < 1.55) {
        taken = true;
        state.nitroCharge = clamp(state.nitroCharge + CONFIG.nitroGain, 0, 100);
        var burstPos = new THREE.Vector3(p.position.x, 0.9, p.position.z);
        spawnBlastSmoke(burstPos, 0x7fe0ff, 10, 0.7, 1.6, 1.5);
        state.shake = Math.max(state.shake, 0.22);
        say('Silver doodh-can mila — NITRO bhar gaya!', 1900);
        updateNitroUI();
      }

      if (taken || p.position.z > 16) {
        scene.remove(p);
        disposeCan(p);
        nitroPickups.splice(i, 1);
      }
    }
  }

  function updateNitroFlames() {
    var on = state.nitroActive && state.mode === 'playing';
    for (var i = 0; i < nitroFlames.length; i++) {
      var f = nitroFlames[i];
      f.outer.visible = on;
      f.inner.visible = on;
      if (on) {
        var fl = 0.8 + Math.random() * 0.5;
        f.outer.scale.set(0.85 * fl * f.base, 1.7 * fl, 1);
        f.outer.material.opacity = 0.8;
        f.inner.scale.set(0.45 * fl, 0.95 * fl, 1);
        f.inner.material.opacity = 0.9;
      }
    }
    nitroLight.intensity = on ? 2.2 : 0;
  }

  function updateNitroUI() {
    if (el.nitroFill) {
      el.nitroFill.style.width = Math.round(state.nitroCharge) + '%';
    }
    if (el.nitroWrap) el.nitroWrap.classList.toggle('active', state.nitroActive);
    if (el.nitroBtn) el.nitroBtn.classList.toggle('active', state.nitroHeld);
  }

  /* ------------------------------ OBSTACLES ---------------------------- */
  var COW_WHITE = new THREE.MeshStandardMaterial({ color: 0xf1ece0, roughness: 0.85 });
  var COW_SPOT = new THREE.MeshStandardMaterial({ color: 0x2f2a26, roughness: 0.9 });
  var COW_PINK = new THREE.MeshStandardMaterial({ color: 0xd98a8a, roughness: 0.8 });
  var COW_EYE = new THREE.MeshStandardMaterial({ color: 0x120d0a, roughness: 0.4 });
  var HORN = new THREE.MeshStandardMaterial({ color: 0xd9c89a, roughness: 0.6 });
  var CAR_GLASS = new THREE.MeshStandardMaterial({ color: 0x14202a, roughness: 0.1, metalness: 0.9 });
  var CAR_LIGHT = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xfff2cc, emissiveIntensity: 1.1, roughness: 0.3 });
  var CAR_TAIL = new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff2410, emissiveIntensity: 1.2, roughness: 0.4 });
  var CAR_TRIM = new THREE.MeshStandardMaterial({ color: 0x2a2a2c, roughness: 0.4, metalness: 0.7 });

  var CAR_COLORS = [0xf2f3f5, 0x17191d, 0x8b8f94, 0x5b1f22, 0x12283f, 0x2f4f3e, 0x6e1423, 0xc0c4c8];
  var carMatCache = {};
  function carBodyMat(color) {
    if (!carMatCache[color]) {
      carMatCache[color] = new THREE.MeshStandardMaterial({ color: color, roughness: 0.3, metalness: 0.68 });
    }
    return carMatCache[color];
  }

  function buildCow() {
    var g = new THREE.Group();

    var body = new THREE.Mesh(G.sphere, COW_WHITE);
    body.scale.set(0.74, 0.74, 1.18);
    body.position.set(0, 1.08, 0.15);
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    var head = new THREE.Mesh(G.sphere, COW_WHITE);
    head.scale.set(0.37, 0.4, 0.52);
    head.position.set(0, 1.18, -1.15);
    head.castShadow = true;
    g.add(head);

    var snout = new THREE.Mesh(G.sphere, COW_PINK);
    snout.scale.set(0.22, 0.2, 0.28);
    snout.position.set(0, 1.05, -1.55);
    g.add(snout);

    box(0.3, 0.12, 0.18, COW_WHITE, -0.34, 1.36, -1.12, g);
    box(0.3, 0.12, 0.18, COW_WHITE, 0.34, 1.36, -1.12, g);
    blob(0.055, COW_EYE, -0.17, 1.28, -1.36, g);
    blob(0.055, COW_EYE, 0.17, 1.28, -1.36, g);

    var hornL = new THREE.Mesh(G.cone, HORN);
    hornL.scale.set(0.06, 0.28, 0.06);
    hornL.position.set(-0.19, 1.55, -1.08);
    hornL.rotation.z = 0.35;
    g.add(hornL);
    var hornR = new THREE.Mesh(G.cone, HORN);
    hornR.scale.set(0.06, 0.28, 0.06);
    hornR.position.set(0.19, 1.55, -1.08);
    hornR.rotation.z = -0.35;
    g.add(hornR);

    var legs = [[-0.38, -0.62], [0.38, -0.62], [-0.38, 0.82], [0.38, 0.82]];
    for (var i = 0; i < legs.length; i++) {
      cyl(0.085, 0.78, COW_WHITE, legs[i][0], 0.39, legs[i][1], g);
    }

    var tail = cyl(0.045, 0.8, COW_WHITE, 0, 1.15, 1.3, g);
    tail.rotation.x = 0.5;
    blob(0.09, COW_SPOT, 0, 0.82, 1.52, g);

    var udder = new THREE.Mesh(G.sphere, COW_PINK);
    udder.scale.set(0.26, 0.2, 0.3);
    udder.position.set(0, 0.72, 0.55);
    g.add(udder);

    var spots = [[-0.62, 1.3, 0.45, 0.28], [0.6, 1.18, -0.2, 0.24], [-0.55, 0.95, -0.55, 0.22], [0.48, 1.45, 0.75, 0.2]];
    for (var s = 0; s < spots.length; s++) {
      var spot = new THREE.Mesh(G.sphere, COW_SPOT);
      spot.scale.set(spots[s][3], spots[s][3] * 0.9, spots[s][3] * 1.3);
      spot.position.set(spots[s][0], spots[s][1], spots[s][2]);
      g.add(spot);
    }
    return g;
  }

  function buildCar(color) {
    var bodyMat = carBodyMat(color);
    var g = new THREE.Group();

    box(1.85, 0.62, 4.1, bodyMat, 0, 0.68, 0, g);
    box(1.76, 0.26, 1.2, bodyMat, 0, 1.03, -1.3, g);
    box(1.76, 0.24, 0.9, bodyMat, 0, 1.02, 1.5, g);
    box(1.62, 0.52, 1.9, CAR_GLASS, 0, 1.28, 0.1, g);
    box(1.68, 0.1, 1.95, bodyMat, 0, 1.57, 0.1, g);

    box(0.1, 0.55, 0.12, bodyMat, -0.78, 1.28, -0.8, g);
    box(0.1, 0.55, 0.12, bodyMat, 0.78, 1.28, -0.8, g);
    box(0.1, 0.55, 0.12, bodyMat, -0.78, 1.28, 1.0, g);
    box(0.1, 0.55, 0.12, bodyMat, 0.78, 1.28, 1.0, g);

    box(1.9, 0.22, 0.26, CAR_TRIM, 0, 0.5, -2.02, g);
    box(1.9, 0.22, 0.26, CAR_TRIM, 0, 0.5, 2.02, g);
    box(1.2, 0.2, 0.07, CAR_TRIM, 0, 0.78, -2.06, g);
    box(0.28, 0.16, 0.07, CAR_LIGHT, -0.62, 0.82, -2.07, g);
    box(0.28, 0.16, 0.07, CAR_LIGHT, 0.62, 0.82, -2.07, g);
    box(0.26, 0.18, 0.07, CAR_TAIL, -0.66, 0.86, 2.07, g);
    box(0.26, 0.18, 0.07, CAR_TAIL, 0.66, 0.86, 2.07, g);

    var wheels = [];
    wheels.push(makeWheel(0.36, 0.3, g, -0.9, 0.36, -1.32));
    wheels.push(makeWheel(0.36, 0.3, g, 0.9, 0.36, -1.32));
    wheels.push(makeWheel(0.36, 0.3, g, -0.9, 0.36, 1.32));
    wheels.push(makeWheel(0.36, 0.3, g, 0.9, 0.36, 1.32));
    g.userData.wheels = wheels;

    return g;
  }

  var obstacles = [];
  var templates = { thar: null, cow: null, car: null };

  var LUXURY_PAINTS = [0xf2f3f5, 0x17191d, 0x8b8f94, 0x5b1f22, 0x12283f, 0x2f4f3e, 0x6e1423, 0xc0c4c8];

  // Quaternius modern cars ship with a single 'White'/'Blue' body material.
  // Clone just that material on each spawn and repaint it a luxury colour.
  function tintTrafficPaint(clone) {
    var hex = pick(LUXURY_PAINTS);
    clone.traverse(function (o) {
      if (!o.isMesh || !o.material) return;
      if (Array.isArray(o.material)) {
        o.material = o.material.map(function (m) {
          if (m && (m.name === 'White' || m.name === 'Blue')) {
            var nm = m.clone();
            nm.color.setHex(hex);
            nm.metalness = 0.55;
            nm.roughness = 0.35;
            return nm;
          }
          return m;
        });
      } else if (o.material.name === 'White' || o.material.name === 'Blue') {
        var one = o.material.clone();
        one.color.setHex(hex);
        one.metalness = 0.55;
        one.roughness = 0.35;
        o.material = one;
      }
    });
    return clone;
  }

  function makeObstacleMesh(type) {
    if (type === 'cow') {
      var cowProto = MODELS.cow2 || MODELS.bull || MODELS.cow || templates.cow;
      return cowProto ? cowProto.clone(true) : buildCow();
    }
    var traffic = [];
    if (MODELS.sports) traffic.push(MODELS.sports, MODELS.sports, MODELS.sports);
    if (MODELS.suv) traffic.push(MODELS.suv, MODELS.suv, MODELS.suv);
    if (MODELS.sedan) traffic.push(MODELS.sedan, MODELS.sedan, MODELS.sedan);
    if (MODELS.hatch) traffic.push(MODELS.hatch);
    if (MODELS.pickup) traffic.push(MODELS.pickup);
    if (MODELS.truck) traffic.push(MODELS.truck);
    if (templates.car) traffic.push(templates.car);
    if (!traffic.length && MODELS.taxi) traffic.push(MODELS.taxi);
    if (!traffic.length) return buildCar(pick(CAR_COLORS));
    var clone = pick(traffic).clone(true);
    // repaint modern Quaternius bodies; texture-based cars keep their skin
    return tintTrafficPaint(clone);
  }

  function spawnObstacle(type, lane, z) {
    var obj = makeObstacleMesh(type);
    obj.position.set(CONFIG.laneX[lane], 0, z);
    obj.userData.type = type;
    obj.userData.lane = lane;
    obj.userData.speed = type === 'cow' ? rand(1.5, 5) : rand(5, 13);
    obj.userData.passed = false;
    obj.userData.drift = 0;
    obj.userData.bob = Math.random() * Math.PI * 2;

    if (type === 'cow' && Math.random() < 0.45) {
      obj.userData.drift = rand(0.8, 1.35) * (Math.random() < 0.5 ? -1 : 1);
      obj.rotation.y = obj.userData.drift > 0 ? -Math.PI / 2 : Math.PI / 2;
    }

    scene.add(obj);
    obstacles.push(obj);
    return obj;
  }

  /* --------------------------- GLB LOADING ----------------------------- */
  // Never blocks anything: resolves to null on error, timeout or CORS block.
  function normalizeModel(root, targetLength, yaw) {
    var bounds = new THREE.Box3().setFromObject(root);
    var size = bounds.getSize(new THREE.Vector3());
    var longest = Math.max(size.x, size.z) || 1;
    root.scale.multiplyScalar(targetLength / longest);
    root.rotation.y = yaw || 0;
    root.updateMatrixWorld(true);

    var b2 = new THREE.Box3().setFromObject(root);
    var center = b2.getCenter(new THREE.Vector3());
    root.position.x -= center.x;
    root.position.z -= center.z;
    root.position.y -= b2.min.y;

    root.traverse(function (o) {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        if (o.material && 'side' in o.material) o.material.side = THREE.FrontSide;
      }
    });

    var wrap = new THREE.Group();
    wrap.add(root);
    return wrap;
  }

  function loadGLB(url, targetLength, yaw) {
    return new Promise(function (resolve) {
      if (typeof THREE.GLTFLoader === 'undefined') {
        resolve(null);
        return;
      }
      var settled = false;
      var timer = setTimeout(function () {
        if (!settled) { settled = true; resolve(null); }
      }, 4000);

      function finish(value) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      }

      try {
        var loader = new THREE.GLTFLoader();
        loader.load(
          url,
          function (gltf) {
            try { finish(normalizeModel(gltf.scene, targetLength, yaw)); }
            catch (e) { finish(null); }
          },
          undefined,
          function () { finish(null); }
        );
      } catch (e) {
        finish(null);
      }
    });
  }

  function swapPlayerModel(model) {
    playerVisual.clear();
    playerVisual.add(model);
    templates.thar = model;
  }

  /* -------------------- EMBEDDED CC0 VILLAGE MODELS --------------------- */
  // Poly Pizza CC0 assets, embedded as base64 so they load from file://
  // without a local server. Parsing is staggered so the first frame and the
  // driving loop never stall. Every slot keeps its procedural fallback until
  // the real model is ready.
  var MODELS = {};
  var MODEL_SPECS = {
    house_a:      { size: 9.0,  mode: 'foot', yaw: 0 },
    house_b:      { size: 9.0,  mode: 'foot', yaw: 0 },
    cottage:      { size: 8.0,  mode: 'foot', yaw: 0 },
    hut:          { size: 5.0,  mode: 'foot', yaw: 0 },
    market:       { size: 12.0, mode: 'foot', yaw: 0 },
    stand:        { size: 4.0,  mode: 'foot', yaw: 0 },
    well:         { size: 3.0,  mode: 'foot', yaw: 0 },
    watertower_a: { size: 9.0,  mode: 'height', yaw: 0 },
    watertower_b: { size: 8.0,  mode: 'height', yaw: 0 },
    temple:       { size: 4.5,  mode: 'height', yaw: 0 },
    tree:         { size: 7.0,  mode: 'height', yaw: 0 },
    palm:         { size: 8.0,  mode: 'height', yaw: 0 },
    hay:          { size: 2.6,  mode: 'height', yaw: 0 },
    cart:         { size: 3.4,  mode: 'foot', yaw: 0 },
    tractor:      { size: 4.2,  mode: 'foot', yaw: Math.PI / 2 },
    sign:         { size: 4.0,  mode: 'foot', yaw: 0 },
    cow:          { size: 2.5,  mode: 'foot', yaw: 0 },
    bull:         { size: 2.7,  mode: 'foot', yaw: 0 },
    cow2:         { size: 2.5,  mode: 'foot', yaw: 0 },
    pickup:       { size: 4.8,  mode: 'foot', yaw: Math.PI },
    taxi:         { size: 4.6,  mode: 'foot', yaw: Math.PI },
    truck:        { size: 7.0,  mode: 'foot', yaw: Math.PI },
    sports:       { size: 4.5,  mode: 'foot', yaw: Math.PI },
    suv:          { size: 4.9,  mode: 'foot', yaw: Math.PI },
    sedan:        { size: 4.7,  mode: 'foot', yaw: Math.PI },
    hatch:        { size: 4.2,  mode: 'foot', yaw: Math.PI },
    wheat:        { size: 3.0,  mode: 'height', yaw: 0 },
    corn:         { size: 3.4,  mode: 'height', yaw: 0 }
  };

  function decodeBase64(b64) {
    var bin = window.atob(b64);
    var len = bin.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  // A GLB cow is skinned. We only ever need its standing rest pose, so the
  // skinned mesh is baked into a normal mesh — this makes .clone() safe and
  // cheap for dozens of roadside cows.
  function bakeSkinned(root) {
    var skinned = [];
    root.traverse(function (o) { if (o.isSkinnedMesh) skinned.push(o); });
    for (var i = 0; i < skinned.length; i++) {
      var src = skinned[i];
      var mesh = new THREE.Mesh(src.geometry, src.material);
      mesh.position.copy(src.position);
      mesh.quaternion.copy(src.quaternion);
      mesh.scale.copy(src.scale);
      mesh.name = src.name;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (src.parent) src.parent.add(mesh);
      if (src.parent) src.parent.remove(src);
    }
  }

  function normalizeAsset(root, spec) {
    bakeSkinned(root);
    var b0 = new THREE.Box3().setFromObject(root);
    var size0 = b0.getSize(new THREE.Vector3());
    var dim = spec.mode === 'height' ? size0.y : Math.max(size0.x, size0.z);
    if (!isFinite(dim) || dim <= 0.01) dim = 1;
    root.scale.multiplyScalar(spec.size / dim);
    root.rotation.y = spec.yaw || 0;
    root.updateMatrixWorld(true);

    var b = new THREE.Box3().setFromObject(root);
    var center = b.getCenter(new THREE.Vector3());
    root.position.x -= center.x;
    root.position.z -= center.z;
    root.position.y -= b.min.y;

    root.traverse(function (o) {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      var mats = Array.isArray(o.material) ? o.material : [o.material];
      for (var m = 0; m < mats.length; m++) {
        var mat = mats[m];
        if (!mat) continue;
        if ('side' in mat) mat.side = THREE.FrontSide;
        if (mat.map && 'encoding' in mat.map) mat.map.encoding = THREE.sRGBEncoding;
        mat.needsUpdate = true;
      }
    });

    var wrap = new THREE.Group();
    wrap.add(root);
    return wrap;
  }

  // Move a slot's procedural children into a subgroup so a real model can
  // replace them without destroying the fallback (used if parsing fails).
  function prepareSlot(obj, key) {
    if (!obj.userData.procRoot) {
      var proc = new THREE.Group();
      proc.name = 'procedural';
      while (obj.children.length) proc.add(obj.children[0]);
      obj.add(proc);
      obj.userData.procRoot = proc;
    }
    obj.userData.modelKey = key || null;
    trySwapModel(obj);
  }

  function trySwapModel(obj) {
    var key = obj.userData.modelKey;
    if (!key || obj.userData.modelClone || !MODELS[key]) return;
    if (obj.userData.deferHidden && !obj.visible) return;
    if (obj.userData.procRoot) obj.userData.procRoot.visible = false;
    var clone = MODELS[key].clone(true);
    clone.name = 'model-' + key;
    clone.userData.asset = key;
    obj.add(clone);
    obj.userData.modelClone = clone;
  }

  function refreshModelSlots() {
    if (!segments) return;
    for (var i = 0; i < segments.length; i++) {
      var slots = segments[i].userData.slots;
      if (!slots) continue;
      for (var k in slots) {
        if (!Object.prototype.hasOwnProperty.call(slots, k)) continue;
        var list = slots[k];
        for (var j = 0; j < list.length; j++) trySwapModel(list[j]);
      }
    }
  }

  (function loadModelPack() {
    var data = window.JAT_MODEL_DATA;
    if (!data || typeof THREE.GLTFLoader === 'undefined') return;
    var queue = [];
    for (var k in data) {
      if (data[k] && MODEL_SPECS[k]) queue.push(k);
    }
    function next() {
      if (!queue.length) return;
      var key = queue.shift();
      var timer = setTimeout(function () { next(); }, 2500); // never wedge
      try {
        var loader = new THREE.GLTFLoader();
        loader.parse(decodeBase64(data[key]), '', function (gltf) {
          clearTimeout(timer);
          try {
            MODELS[key] = normalizeAsset(gltf.scene, MODEL_SPECS[key]);
            MODELS[key].userData.asset = key;
            refreshModelSlots();
          } catch (e) { /* keep procedural fallback */ }
          setTimeout(next, 16);
        }, function () {
          clearTimeout(timer);
          setTimeout(next, 16);
        });
      } catch (e) {
        clearTimeout(timer);
        setTimeout(next, 16);
      }
    }
    setTimeout(next, 60);
  })();


  // Optional custom vehicle slots stay procedural by default. The embedded
  // CC0 pack above supplies the village, traffic and cow models, so there is
  // no missing-file request and no console noise on a clean install.

  /* ------------------------------ BUILD -------------------------------- */
  buildScenery();
  buildClouds();

  /* ------------------------------- STATE ------------------------------- */
  var state = {
    mode: 'menu',              // menu | playing | paused | crash | over
    distance: 0,
    speed: 0,
    lane: 1,
    fireReadyAt: CONFIG.fireStartAt,
    fireReadyShown: false,
    nextSpawnAt: 25,
    shake: 0,
    crashTimer: 0,
    crashSpin: 0,
    flashTimer: 0,
    gunRecoil: 0,
    time: 0,
    muted: false,
    best: 0,
    overMessage: '',
    blastVoiceCool: 0,
    nitroCharge: 25,
    nitroHeld: false,
    nitroActive: false,
    nextNitroAt: 18
  };

  try {
    state.best = parseInt(window.localStorage.getItem('jatSwagBest') || '0', 10) || 0;
  } catch (e) { state.best = 0; }

  var tracers = [];
  var lastFireLabel = '';
  var subtitleTimer = null;

  /* ------------------------------- AUDIO --------------------------------
     Voice slots (files already included in this folder):
       ramram.mp3       -> game start  ("Ram Ram Bhai Sareya Ne!")
       goli_chalgi.mp3  -> aerial firing dialogue ("Goli chalgi tere yaar ke!")
       game_over.mp3    -> any crash ("Tera to game baj gaya!")
     Real gun sounds (CC0 recording of live shots, trimmed + mastered):
       gunshot.mp3      -> artillery crack
       boom.mp3         -> heavy cannon thump layered under it
       blast.mp3        -> traffic car explosion (heavy echo / low pitch)
       car_blast.mp3    -> blast dialogue ("Arre dekh, gaadi hawa mein ud gayi!")
     Background song (toggle any time, always restarts at 0:00):
       song.mp3
     Every .play() is promise-caught, so a missing file never breaks the game.
  ----------------------------------------------------------------------- */
  var audio = {
    ramram: document.getElementById('aud-ramram'),
    goli: document.getElementById('aud-goli'),
    gameover: document.getElementById('aud-gameover'),
    gun: document.getElementById('aud-gun'),
    boom: document.getElementById('aud-boom'),
    blast: document.getElementById('aud-blast'),
    carblast: document.getElementById('aud-carblast'),
    song: document.getElementById('aud-song')
  };

  // Plain effect player: no subtitle, no speech fallback, never throws.
  function playFx(key, vol) {
    var a = audio[key];
    if (!a || state.muted) return;
    try { a.currentTime = 0; } catch (e) { /* not ready yet */ }
    a.volume = vol == null ? 1 : vol;
    try {
      var p = a.play();
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } catch (e) { /* optional */ }
  }

  /* --------------------------- MUSIC (song.mp3) -------------------------- */
  var musicOn = false;

  function syncMusicUI() {
    var btns = [el.musicBtn, el.musicBtnMenu];
    for (var i = 0; i < btns.length; i++) {
      if (!btns[i]) continue;
      btns[i].classList.toggle('active', musicOn);
      btns[i].setAttribute('aria-pressed', musicOn ? 'true' : 'false');
    }
  }

  // On  -> always rewinds to 0:00 and plays. Off -> stops and resets to 0:00.
  function setMusic(on) {
    var a = audio.song;
    musicOn = !!on;
    if (a) {
      try { a.pause(); } catch (e) {}
      try { a.currentTime = 0; } catch (e) {}
      a.loop = true;
      a.volume = 0.6;
      a.muted = state.muted;
      if (musicOn) {
        try {
          var p = a.play();
          if (p && typeof p.catch === 'function') {
            p.catch(function () { musicOn = false; syncMusicUI(); });
          }
        } catch (e) {
          musicOn = false;
        }
      }
    }
    syncMusicUI();
  }

  function toggleMusic() {
    setMusic(!musicOn);
  }

  function say(text, ms) {
    if (!el.subtitle) return;
    el.subtitle.textContent = text;
    el.subtitle.classList.add('show');
    clearTimeout(subtitleTimer);
    subtitleTimer = setTimeout(function () {
      el.subtitle.classList.remove('show');
    }, ms || 2700);
  }

  // Speaks Devanagari text only when the matching mp3 is missing/blocked.
  function speak(text) {
    if (!text || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'hi-IN';
      u.rate = 0.95;
      u.pitch = 1.02;
      u.volume = 1;
      var voices = window.speechSynthesis.getVoices() || [];
      for (var i = 0; i < voices.length; i++) {
        if (voices[i].lang && voices[i].lang.toLowerCase().indexOf('hi') === 0) {
          u.voice = voices[i];
          break;
        }
      }
      window.speechSynthesis.speak(u);
    } catch (e) { /* audio is always optional */ }
  }

  function playSound(key, subtitle, voiceText) {
    if (subtitle) say(subtitle);
    var a = audio[key];
    if (!a) { speak(voiceText); return; }
    if (state.muted) return;
    try {
      if (isFinite(a.duration)) a.currentTime = 0;
    } catch (e) { /* metadata not ready yet — just play */ }
    try {
      var p = a.play();
      if (p && typeof p.catch === 'function') {
        p.catch(function () { speak(voiceText); });
      }
    } catch (e) {
      speak(voiceText);
    }
  }

  function toggleMute() {
    state.muted = !state.muted;
    for (var k in audio) {
      if (audio[k]) audio[k].muted = state.muted;
    }
    if (state.muted && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
    if (el.muteBtn) el.muteBtn.innerHTML = state.muted ? '&#128263;' : '&#128266;';
    if (state.muted && el.subtitle) el.subtitle.classList.remove('show');
  }

  /* -------------------------------- HUD --------------------------------- */
  function updateHud() {
    if (!el.distance) return;
    var d = Math.floor(state.distance);
    var txt = d + ' m';
    if (el.distance.textContent !== txt) el.distance.textContent = txt;
    updateNitroUI();
  }

  function isFireReady() {
    return state.mode === 'playing' && state.distance >= state.fireReadyAt;
  }

  function updateFireUI(force) {
    if (!el.fireLabel) return;
    var ready = isFireReady();
    if (force || ready !== state.fireReadyShown) {
      state.fireReadyShown = ready;
      el.fireBtn.classList.toggle('ready', ready);
    }
    var label;
    if (state.mode === 'playing') {
      var remain = Math.max(0, Math.ceil(state.fireReadyAt - state.distance));
      label = ready ? 'FIRE [SPACE]' : 'RELOADING ' + remain + 'm';
    } else {
      label = 'FIRE [SPACE]';
    }
    if (force || label !== lastFireLabel) {
      lastFireLabel = label;
      el.fireLabel.textContent = label;
    }
  }

  /* ------------------------------ MOUSE FX ------------------------------ */
  function spawnTracer() {
    var mat = new THREE.MeshBasicMaterial({
      color: 0xffe066,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var mesh = new THREE.Mesh(G.cylinder, mat);
    mesh.scale.set(0.07, 3.2, 0.07);
    var wp = new THREE.Vector3();
    muzzle.getWorldPosition(wp);
    mesh.position.copy(wp);
    scene.add(mesh);
    tracers.push({ mesh: mesh, life: 0.8, speed: 58 });
  }

  function clearTracers() {
    for (var i = tracers.length - 1; i >= 0; i--) {
      scene.remove(tracers[i].mesh);
      tracers[i].mesh.material.dispose();
    }
    tracers.length = 0;
  }

  function updateMuzzle(dt) {
    // barrel recoil + elevation kick
    state.gunRecoil = Math.max(0, state.gunRecoil - dt * 4.6);
    var rk = state.gunRecoil;
    gunBarrel.position.z = 0.02 + rk * 0.34;
    gunBarrel.rotation.x = -0.14 - rk * 0.26;

    if (state.flashTimer > 0) {
      state.flashTimer = Math.max(0, state.flashTimer - dt);
      var k = clamp(state.flashTimer / 0.22, 0, 1);
      var sc = 3.6 * (0.55 + k * 0.75);
      flashSprite.visible = true;
      flashSprite.scale.set(sc, sc, 1);
      flashSprite.material.opacity = k;
      flashSprite.material.rotation = Math.random() * 6.28;

      glowSprite.visible = true;
      var gs = sc * 2.15;
      glowSprite.scale.set(gs, gs, 1);
      glowSprite.material.opacity = k * 0.5;

      muzzleLight.intensity = k * k * 18;
    } else if (flashSprite.visible) {
      flashSprite.visible = false;
      glowSprite.visible = false;
      muzzleLight.intensity = 0;
    }

    updateShotFx(dt);
  }

  function updateTracers(dt) {
    for (var i = tracers.length - 1; i >= 0; i--) {
      var t = tracers[i];
      t.mesh.position.y += t.speed * dt;
      t.life -= dt;
      t.mesh.material.opacity = Math.max(0, t.life / 0.8);
      t.mesh.scale.y = 3.2 * (0.5 + t.life);
      if (t.life <= 0) {
        scene.remove(t.mesh);
        t.mesh.material.dispose();
        tracers.splice(i, 1);
      }
    }
  }

  /* -------------------------- CAR EXPLOSIONS ---------------------------- */
  var explosions = [];
  var blastDebris = [];
  var blastLights = [];
  var beams = [];
  var pendingHits = [];
  var DUST_COLORS = [0x2f2a26, 0xb09a72, 0x8a4a30, 0x3a3a38];

  // Bullet goes straight down the player's lane: nearest car within ~50 m.
  function findTargetCar() {
    var px = playerRig.position.x;
    var best = null;
    var bestZ = -Infinity;
    for (var i = 0; i < obstacles.length; i++) {
      var o = obstacles[i];
      var u = o.userData;
      if (u.type !== 'car' || u.dying) continue;
      if (Math.abs(o.position.x - px) > 2.35) continue;
      if (o.position.z > 2 || o.position.z < -52) continue;
      if (o.position.z > bestZ) {
        bestZ = o.position.z;
        best = o;
      }
    }
    return best;
  }

  function fireBeamAt(target) {
    var from = new THREE.Vector3();
    muzzle.getWorldPosition(from);
    var to = new THREE.Vector3(target.position.x, target.position.y + 1.05, target.position.z);
    var dir = new THREE.Vector3().subVectors(to, from);
    var dist = Math.max(0.5, dir.length());

    var mat = new THREE.MeshBasicMaterial({
      color: 0xfff0a8,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    var beam = new THREE.Mesh(G.cylinder, mat);
    beam.scale.set(0.085, dist, 0.085);
    beam.position.copy(from).add(to).multiplyScalar(0.5);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    scene.add(beam);
    beams.push({ m: beam, life: 0.14, life0: 0.14 });

    // travel time -> hit lands when the bullet gets there
    pendingHits.push({ target: target, t: clamp(dist / 170, 0.05, 0.42) });
  }

  function spawnBlastSmoke(pos, color, count, spread, rise, scale) {
    for (var i = 0; i < count; i++) {
      var sm = new THREE.SpriteMaterial({
        map: ASSETS.flashTex,
        color: color,
        transparent: true,
        opacity: 0.5,
        depthWrite: false
      });
      var sp = new THREE.Sprite(sm);
      var sc = rand(scale * 0.6, scale);
      sp.scale.set(sc, sc, 1);
      sp.position.set(
        pos.x + rand(-spread, spread),
        pos.y + rand(0.3, spread * 1.7),
        pos.z + rand(-spread, spread)
      );
      scene.add(sp);
      var life = rand(1.0, 2.2);
      smokes.push({
        s: sp, life: life, life0: life,
        vx: rand(-1.5, 1.5), vy: rand(rise * 0.5, rise), vz: rand(-1.5, 1.5),
        sc: sc
      });
    }
  }

  function spawnExplosion(pos) {
    var i;

    // fireballs
    for (i = 0; i < 8; i++) {
      var heat = i < 3 ? 0xffe6a0 : (i < 6 ? 0xff8a1f : 0xff5a10);
      var fm = new THREE.MeshBasicMaterial({
        color: heat,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      var f = new THREE.Mesh(G.ico, fm);
      var base = rand(0.55, 1.5);
      f.scale.setScalar(base);
      f.position.set(pos.x + rand(-1, 1), pos.y + rand(0.5, 2.0), pos.z + rand(-1, 1));
      scene.add(f);
      explosions.push({
        m: f, base: base, life: rand(0.35, 0.8), life0: 0.8,
        vx: rand(-3.4, 3.4), vy: rand(0.8, 4.4), vz: rand(-3.4, 3.4),
        grow: rand(2.2, 4.4), spin: rand(-4, 4)
      });
    }

    // metal / spark debris
    for (i = 0; i < 12; i++) {
      var dm = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? 0xffd166 : (i % 3 === 1 ? 0xff7a1a : 0x3a3a38),
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      var d = new THREE.Mesh(G.box, dm);
      var ds = rand(0.07, 0.18);
      d.scale.set(ds, ds, ds * rand(1.4, 3.2));
      d.position.set(pos.x, pos.y + 1.1, pos.z);
      scene.add(d);
      blastDebris.push({
        m: d, life: rand(0.9, 1.8),
        vx: rand(-10, 10), vy: rand(4, 13), vz: rand(-10, 5),
        spin: rand(-15, 15)
      });
    }

    spawnBlastSmoke(pos, 0x2b2b2b, 10, 1.4, 3.0, 2.2);
    spawnBlastSmoke(pos, 0xff9a3c, 3, 0.7, 4.0, 1.3);

    var light = new THREE.PointLight(0xff9433, 24, 46, 2);
    light.position.set(pos.x, pos.y + 1.3, pos.z);
    scene.add(light);
    blastLights.push({ l: light, life: 0.6, life0: 0.6 });
  }

  function explodeCar(o) {
    var u = o.userData;
    if (!u || u.type !== 'car' || u.dying) return;

    u.dying = true;
    u.dieT = 0;
    u.landed = false;
    u.speed = 0;
    u.drift = 0;
    u.passed = true;
    u.vy = rand(8.5, 12.5);
    var side = o.position.x > 0.6 ? 1 : (o.position.x < -0.6 ? -1 : (Math.random() < 0.5 ? 1 : -1));
    u.vx = side * rand(7.5, 10.5);
    u.side = side;
    u.spinX = rand(-5, 5);
    u.spinZ = rand(-7, 7);

    spawnExplosion(o.position);
    state.shake = Math.max(state.shake, 0.9);
    playFx('blast', 1);

    say('Arre dekh, gaadi hawa mein ud gayi!', 2600);
    if (state.blastVoiceCool <= 0) {
      state.blastVoiceCool = 7;
      setTimeout(function () {
        playSound('carblast', null, 'अरे देख, गाड़ी हवा में उड़ गई');
      }, 520);
    }
  }

  function updateBeams(dt) {
    for (var i = beams.length - 1; i >= 0; i--) {
      var b = beams[i];
      b.life -= dt;
      b.m.material.opacity = Math.max(0, b.life / b.life0) * 0.95;
      b.m.scale.x = b.m.scale.z = 0.085 * (0.4 + b.life / b.life0);
      if (b.life <= 0) {
        scene.remove(b.m);
        b.m.material.dispose();
        beams.splice(i, 1);
      }
    }
  }

  function updatePendingHits(dt) {
    for (var i = pendingHits.length - 1; i >= 0; i--) {
      var h = pendingHits[i];
      h.t -= dt;
      if (h.t > 0) continue;
      pendingHits.splice(i, 1);
      if (h.target && h.target.parent && !h.target.userData.dying) {
        explodeCar(h.target);
      }
    }
  }

  function updateExplosions(dt) {
    var i;
    for (i = explosions.length - 1; i >= 0; i--) {
      var e = explosions[i];
      e.life -= dt;
      var age = 1 - Math.max(0, e.life) / e.life0;
      e.m.position.x += e.vx * dt;
      e.m.position.y += e.vy * dt;
      e.m.position.z += e.vz * dt;
      e.vy += 2.2 * dt;
      e.m.rotation.x += e.spin * 0.6 * dt;
      e.m.rotation.y += e.spin * dt;
      e.m.scale.setScalar(e.base * (1 + age * e.grow));
      e.m.material.opacity = Math.max(0, 1 - age);
      if (e.life <= 0) {
        scene.remove(e.m);
        e.m.material.dispose();
        explosions.splice(i, 1);
      }
    }

    for (i = blastDebris.length - 1; i >= 0; i--) {
      var d = blastDebris[i];
      d.life -= dt;
      d.m.position.x += d.vx * dt;
      d.m.position.y += d.vy * dt;
      d.m.position.z += d.vz * dt;
      d.vy -= 17 * dt;
      d.vx *= Math.max(0, 1 - 0.7 * dt);
      d.m.rotation.x += d.spin * dt;
      d.m.rotation.z += d.spin * 0.55 * dt;
      d.m.material.opacity = Math.max(0, Math.min(1, d.life / 0.8));
      if (d.life <= 0 || d.m.position.y < -0.6) {
        scene.remove(d.m);
        d.m.material.dispose();
        blastDebris.splice(i, 1);
      }
    }

    for (i = blastLights.length - 1; i >= 0; i--) {
      var L = blastLights[i];
      L.life -= dt;
      var k = Math.max(0, L.life / L.life0);
      L.l.intensity = 24 * k * k;
      if (L.life <= 0) {
        scene.remove(L.l);
        blastLights.splice(i, 1);
      }
    }
  }

  function clearCombatFx() {
    var i;
    pendingHits.length = 0;
    for (i = beams.length - 1; i >= 0; i--) {
      scene.remove(beams[i].m);
      beams[i].m.material.dispose();
    }
    beams.length = 0;
    for (i = explosions.length - 1; i >= 0; i--) {
      scene.remove(explosions[i].m);
      explosions[i].m.material.dispose();
    }
    explosions.length = 0;
    for (i = blastDebris.length - 1; i >= 0; i--) {
      scene.remove(blastDebris[i].m);
      blastDebris[i].m.material.dispose();
    }
    blastDebris.length = 0;
    for (i = blastLights.length - 1; i >= 0; i--) scene.remove(blastLights[i].l);
    blastLights.length = 0;
  }

  /* ------------------------------- ACTIONS ----------------------------- */
  function moveLane(dir) {
    if (state.mode !== 'playing') return;
    state.lane = clamp(state.lane + dir, 0, 2);
  }

  function flashScreen() {
    if (!el.flash) return;
    el.flash.classList.remove('on');
    void el.flash.offsetWidth; // restart the animation
    el.flash.classList.add('on');
  }

  function tryFire() {
    if (!isFireReady()) return;
    state.fireReadyAt = state.distance + CONFIG.fireEveryMeters;
    state.flashTimer = 0.22;
    state.gunRecoil = 1;
    state.shake = Math.max(state.shake, 0.45);

    spawnTracer();
    spawnSmoke();
    spawnCasing();
    flashScreen();

    // Artillery round flies down the lane; a car in the way is a goner.
    var target = findTargetCar();
    if (target) fireBeamAt(target);

    // real live-fire recording: crack + cannon thump layered together
    playFx('gun', 1);
    playFx('boom', 0.95);

    say('Goli chalgi tere yaar ke!', 2600);
    // dialogue lands a beat after the shot so the blast doesn't eat it
    setTimeout(function () {
      playSound('goli', null, 'गोली चलगी तेरे यार के');
    }, 320);

    updateFireUI(true);
  }

  function clearObstacles() {
    for (var i = obstacles.length - 1; i >= 0; i--) {
      scene.remove(obstacles[i]);
    }
    obstacles.length = 0;
  }

  function resetRun() {
    clearObstacles();
    clearNitroPickups();
    clearTracers();
    clearCombatFx();

    state.distance = 0;
    state.speed = CONFIG.startSpeed;
    state.lane = 1;
    state.fireReadyAt = CONFIG.fireStartAt;
    state.nextSpawnAt = 25;
    state.nitroCharge = 25;
    state.nitroHeld = false;
    state.nitroActive = false;
    state.nextNitroAt = 18;
    state.shake = 0;
    state.crashTimer = 0;
    state.crashSpin = 0;
    state.flashTimer = 0;
    state.gunRecoil = 0;
    state.time = 0;
    state.overMessage = '';
    state.blastVoiceCool = 0;

    playerRig.position.set(0, 0, 0);
    playerRig.rotation.set(0, 0, 0);
    playerVisual.position.y = 0;
    playerVisual.rotation.set(0, 0, 0);

    flashSprite.visible = false;
    flashSprite.scale.set(0.01, 0.01, 1);
    glowSprite.visible = false;
    glowSprite.scale.set(0.01, 0.01, 1);
    muzzleLight.intensity = 0;
    gunBarrel.position.z = 0.02;
    gunBarrel.rotation.x = -0.14;
    clearShotFx();

    camBase.set(CONFIG.camX, CONFIG.camY, CONFIG.camZ);
    camera.position.copy(camBase);
    camera.lookAt(0, 1.55, -15);

    updateHud();
    updateFireUI(true);
  }

  function startGame() {
    resetRun();
    state.mode = 'playing';
    el.startScreen.classList.add('hidden');
    el.gameOverScreen.classList.add('hidden');
    el.pauseScreen.classList.add('hidden');
    el.hud.classList.remove('hidden');
    playSound('ramram', 'Ram Ram Bhai Sareya Ne!', 'राम राम भाई सारेयां ने');
    updateFireUI(true);
  }

  function crash(type) {
    if (state.mode !== 'playing') return;
    state.mode = 'crash';
    state.nitroHeld = false;
    state.nitroActive = false;
    state.crashTimer = 1.3;
    state.crashSpin = rand(-0.85, 0.85);
    state.shake = 0.75;

    var msg = type === 'cow'
      ? 'Gaay Bilkul Safe Hai, Teri Thar Thuk Gayi!'
      : 'Tera to game baj gaya!';
    var voice = type === 'cow'
      ? 'गाय बिल्कुल सेफ है, तेरी थार ठुक गई'
      : 'तेरा तो गेम बज गया';

    state.overMessage = msg;

    // Freeze the traffic/cow in world space: the cow stays standing exactly
    // where it is while the Thar slides to a stop. Cow is never removed.
    for (var i = 0; i < obstacles.length; i++) {
      obstacles[i].userData.speed = 0;
      obstacles[i].userData.drift = 0;
    }

    playSound('gameover', msg, voice);
  }

  function showGameOver() {
    state.mode = 'over';
    var d = Math.floor(state.distance);
    if (d > state.best) {
      state.best = d;
      try { window.localStorage.setItem('jatSwagBest', String(state.best)); } catch (e) {}
    }
    el.finalDistance.textContent = d + ' m';
    el.bestDistance.textContent = state.best + ' m';
    el.goMessage.textContent = state.overMessage || 'Tera to game baj gaya!';
    el.hud.classList.add('hidden');
    el.gameOverScreen.classList.remove('hidden');
  }

  function togglePause() {
    if (state.mode === 'playing') {
      state.mode = 'paused';
      el.pauseScreen.classList.remove('hidden');
    } else if (state.mode === 'paused') {
      state.mode = 'playing';
      el.pauseScreen.classList.add('hidden');
    }
  }

  /* ------------------------------- INPUT ------------------------------- */
  function onKeyDown(e) {
    var code = e.code;
    if (code === 'ArrowLeft' || code === 'KeyA') {
      e.preventDefault();
      moveLane(-1);
    } else if (code === 'ArrowRight' || code === 'KeyD') {
      e.preventDefault();
      moveLane(1);
    } else if (code === 'Space') {
      e.preventDefault();
      if (!e.repeat) tryFire();
    } else if (code === 'Escape' || code === 'KeyP') {
      e.preventDefault();
      togglePause();
    } else if (code === 'KeyM') {
      e.preventDefault();
      toggleMusic();
    } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
      e.preventDefault();
      state.nitroHeld = true;
    }
  }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', function (e) {
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') state.nitroHeld = false;
  });

  function bind(el2, evt, fn) {
    if (el2) el2.addEventListener(evt, fn);
  }

  bind(el.startBtn, 'click', startGame);
  bind(el.restartBtn, 'click', startGame);
  bind(el.resumeBtn, 'click', togglePause);
  bind(el.muteBtn, 'click', toggleMute);
  bind(el.pauseBtn, 'click', togglePause);
  bind(el.musicBtn, 'click', function (e) { e.preventDefault(); toggleMusic(); });
  bind(el.musicBtnMenu, 'click', function (e) { e.preventDefault(); toggleMusic(); });
  bind(el.fireBtn, 'click', function (e) { e.preventDefault(); tryFire(); });
  bind(el.touchLeft, 'click', function () { moveLane(-1); });
  bind(el.touchRight, 'click', function () { moveLane(1); });
  if (el.nitroBtn) {
    var nitroOn = function (e) { e.preventDefault(); state.nitroHeld = true; };
    var nitroOff = function () { state.nitroHeld = false; };
    el.nitroBtn.addEventListener('touchstart', nitroOn, { passive: false });
    el.nitroBtn.addEventListener('touchend', nitroOff);
    el.nitroBtn.addEventListener('touchcancel', nitroOff);
    el.nitroBtn.addEventListener('mousedown', nitroOn);
    el.nitroBtn.addEventListener('mouseup', nitroOff);
    el.nitroBtn.addEventListener('mouseleave', nitroOff);
  }

  var touchStartX = 0, touchStartY = 0, touchActive = false;
  if (el.canvas) {
    el.canvas.addEventListener('touchstart', function (e) {
      if (e.touches.length === 1) {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        touchActive = true;
      }
    }, { passive: true });

    el.canvas.addEventListener('touchend', function (e) {
      if (!touchActive) return;
      touchActive = false;
      var t = e.changedTouches[0];
      var dx = t.clientX - touchStartX;
      var dy = t.clientY - touchStartY;
      if (Math.abs(dx) > 34 && Math.abs(dx) > Math.abs(dy)) {
        moveLane(dx < 0 ? -1 : 1);
      }
    }, { passive: true });
  }

  /* ------------------------------ SPAWNING ----------------------------- */
  function laneBlocked(lane) {
    for (var i = 0; i < obstacles.length; i++) {
      if (obstacles[i].userData.dying) continue;
      if (obstacles[i].userData.lane === lane && obstacles[i].position.z < -80) return true;
    }
    return false;
  }

  function updateSpawning() {
    if (state.distance < state.nextSpawnAt) return;
    state.nextSpawnAt = state.distance + rand(42, 64);

    var lanes = shuffle([0, 1, 2]);
    var count = 1;
    var twoChance = clamp(0.25 + (state.speed - CONFIG.startSpeed) * 0.01, 0.25, 0.6);
    if (Math.random() < twoChance) count = 2;

    for (var i = 0; i < count; i++) {
      var lane = lanes[i];
      if (laneBlocked(lane)) continue;
      var type = Math.random() < 0.34 ? 'cow' : 'car';
      spawnObstacle(type, lane, -90 - rand(0, 40));
    }
  }

  /* ------------------------------ OBSTACLES ---------------------------- */
  function updateObstacles(dt) {
    var px = playerRig.position.x;

    for (var i = obstacles.length - 1; i >= 0; i--) {
      var o = obstacles[i];
      var u = o.userData;

      // Shot car: ballistic arc, spin, then a dusty roadside landing.
      if (u.dying) {
        u.dieT += dt;
        o.position.z += state.speed * 0.62 * dt;

        if (!u.landed) {
          u.vy -= 24 * dt;
          o.position.x += u.vx * dt;
          o.position.y = Math.max(0, o.position.y + u.vy * dt);
          o.rotation.x += u.spinX * dt;
          o.rotation.z += u.spinZ * dt;
          if (o.position.y <= 0.02 && u.vy < 0) {
            o.position.y = 0.02;
            u.landed = true;
            u.vy = 0;
            o.rotation.x = 0;
            o.rotation.z = (u.vx >= 0 ? -1 : 1) * Math.PI / 2;
            spawnBlastSmoke(o.position, 0xb09a72, 5, 1.0, 1.6, 1.5);
          }
        } else {
          o.position.x += u.vx * dt * 0.3;
          u.vx *= Math.max(0, 1 - 2.4 * dt);
          // make sure the wreck ends up fully on the dirt, not on the asphalt
          if (Math.abs(o.position.x) < 6.4) o.position.x += u.side * 2.6 * dt;
        }

        if (o.position.z > 30 || u.dieT > 5.5) {
          scene.remove(o);
          obstacles.splice(i, 1);
        }
        continue;
      }

      var rel = state.speed - u.speed;
      o.position.z += rel * dt;

      if (u.drift) {
        o.position.x += u.drift * dt;
        if (o.position.x > 4.3) {
          o.position.x = 4.3;
          u.drift *= -1;
          o.rotation.y = Math.PI / 2;
        } else if (o.position.x < -4.3) {
          o.position.x = -4.3;
          u.drift *= -1;
          o.rotation.y = -Math.PI / 2;
        }
      }

      if (u.type === 'cow') {
        o.position.y = Math.sin(state.time * 2.2 + u.bob) * 0.035;
      } else if (u.wheels) {
        for (var w = 0; w < u.wheels.length; w++) {
          var wheel = u.wheels[w];
          if (wheel && wheel.userData && wheel.userData.spinner) {
            wheel.userData.spinner.rotation.y -= rel * dt * 1.8;
          }
        }
      }

      if (state.mode === 'playing') {
        var halfZ = u.type === 'cow' ? 3.0 : 4.05;
        var halfX = u.type === 'cow' ? 1.6 : 1.9;
        if (Math.abs(o.position.z) < halfZ && Math.abs(o.position.x - px) < halfX) {
          crash(u.type);
          continue;
        }

        if (!u.passed && o.position.z > 5) {
          u.passed = true;
        }
      }

      if (o.position.z > 30) {
        scene.remove(o);
        obstacles.splice(i, 1);
      }
    }
  }

  /* ------------------------------- PLAYER ------------------------------ */
  function updatePlayer(dt) {
    var targetX = CONFIG.laneX[state.lane];
    var prevX = playerRig.position.x;

    playerRig.position.x = damp(playerRig.position.x, targetX, 10, dt);

    var vx = (playerRig.position.x - prevX) / Math.max(dt, 0.0001);
    var targetRoll = clamp(vx * 0.012, -0.12, 0.12);
    playerRig.rotation.z = damp(playerRig.rotation.z, targetRoll, 9, dt);
    playerRig.rotation.y = damp(playerRig.rotation.y, -targetRoll * 0.45, 9, dt);

    playerVisual.position.y = Math.sin(state.distance * 2.1) * 0.012 + 0.005;
  }

  function updatePlayerIdle(dt) {
    playerRig.rotation.z = damp(playerRig.rotation.z, Math.sin(state.time * 1.4) * 0.004, 4, dt);
    playerRig.rotation.y = damp(playerRig.rotation.y, 0, 4, dt);
    playerVisual.position.y = Math.sin(state.time * 2.4) * 0.006;
  }

  /* ------------------------------- CAMERA ------------------------------ */
  function updateCamera(dt) {
    camBase.x = damp(camBase.x, playerRig.position.x * 0.55, 7, dt);
    var nitroDrop = state.nitroActive ? 0.35 : 0;
    camBase.y = damp(camBase.y, CONFIG.camY - nitroDrop + Math.sin(state.distance * 0.35) * 0.02, 7, dt);
    camBase.z = damp(camBase.z, CONFIG.camZ - (state.nitroActive ? 0.7 : 0), 7, dt);

    // racing FOV kick: widens with speed, punches wider on nitro
    var speedRatio = clamp(state.speed / CONFIG.maxSpeed, 0, 1.3);
    var targetFov = 62 + speedRatio * 7 + (state.nitroActive ? 9 : 0);
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = damp(camera.fov, targetFov, 6, dt);
      camera.updateProjectionMatrix();
    }

    var sx = 0, sy = 0;
    if (state.shake > 0.001) {
      var amp = state.shake;
      sx = (Math.random() - 0.5) * amp * 1.8;
      sy = (Math.random() - 0.5) * amp * 1.2;
      state.shake = Math.max(0, state.shake - dt * 2.4);
    }

    camera.position.set(camBase.x + sx, camBase.y + sy, camBase.z);
    camera.lookAt(playerRig.position.x * 0.4 + sx * 0.4, 1.55 + sy * 0.3, -15);
  }

  function updateMenuCamera() {
    var t = state.time;
    camera.position.set(3.6 + Math.sin(t * 0.15) * 1.4, 2.3 + Math.sin(t * 0.27) * 0.12, 8.4);
    camera.lookAt(0, 1.3, 0.6);
  }

  /* ------------------------------- WORLD ------------------------------- */
  function updateHukka(dt) {
    for (var i = 0; i < segments.length; i++) {
      var specials = segments[i].userData.slots.specials;
      for (var j = 0; j < specials.length; j++) {
        var sp = specials[j];
        if (!sp.visible || !sp.userData.hukka) continue;
        var puffs = sp.userData.hukka.puffs;
        for (var k = 0; k < puffs.length; k++) {
          var p = puffs[k];
          p.t += dt * p.speed;
          if (p.t > 1) p.t -= 1;
          var t = p.t;
          p.s.position.set(
            p.x0 + Math.sin(t * 7 + p.phase) * 0.16,
            p.y0 + t * 1.55,
            -0.12
          );
          p.s.material.opacity = Math.sin(t * Math.PI) * 0.42;
          var sc = p.sc * (0.45 + t * 1.9);
          p.s.scale.set(sc, sc, 1);
        }
      }
    }
  }

  /* ------------------------------ DUST -------------------------------- */
  var dustPuffs = [];
  var dustTimer = 0;

  function updateDust(dt) {
    if (state.mode === 'playing' && state.speed > 10) {
      dustTimer -= dt;
      if (dustTimer <= 0) {
        dustTimer = state.nitroActive ? 0.028 : 0.055;
        for (var s = -1; s <= 1; s += 2) {
          var mat = new THREE.SpriteMaterial({
            map: ASSETS.flashTex,
            color: 0xc9b58f,
            transparent: true,
            opacity: 0.26,
            depthWrite: false
          });
          var sp = new THREE.Sprite(mat);
          sp.position.set(
            playerRig.position.x + s * 0.9 + rand(-0.12, 0.12),
            0.16,
            playerRig.position.z + 2.3
          );
          sp.scale.set(0.55, 0.55, 1);
          scene.add(sp);
          dustPuffs.push({
            s: sp,
            life: 0.9,
            life0: 0.9,
            vx: rand(-0.45, 0.45) + s * 0.35,
            vy: rand(0.35, 0.85),
            vz: rand(1.6, 3.1),
            sc: rand(0.9, 1.35)
          });
        }
      }
    }

    for (var i = dustPuffs.length - 1; i >= 0; i--) {
      var p = dustPuffs[i];
      p.life -= dt;
      if (p.life <= 0) {
        scene.remove(p.s);
        p.s.material.dispose();
        dustPuffs.splice(i, 1);
        continue;
      }
      var k = p.life / p.life0;
      p.s.position.x += p.vx * dt;
      p.s.position.y += p.vy * dt;
      p.s.position.z += p.vz * dt;
      p.vy *= Math.max(0, 1 - 0.8 * dt);
      var sc = (0.5 + (1 - k) * 1.8) * p.sc;
      p.s.scale.set(sc, sc, 1);
      p.s.material.opacity = k * 0.26;
    }
  }

  function scrollWorld(dt, speed) {    scrollOffset += speed * dt;
    ASSETS.roadTex.offset.y = (scrollOffset / 16) % 1;
    ASSETS.dirtTex.offset.y = (scrollOffset / 8) % 1;
    if (ASSETS.roadNormal) ASSETS.roadNormal.offset.y = ASSETS.roadTex.offset.y;

    for (var i = 0; i < segments.length; i++) {
      var seg = segments[i];
      seg.position.z += speed * dt;
      if (seg.position.z > 70) {
        seg.position.z -= CONFIG.segmentCount * CONFIG.segmentLength;
        randomizeSegment(seg);
      }
    }

    for (var c = 0; c < clouds.length; c++) {
      clouds[c].position.x += dt * 0.5;
      if (clouds[c].position.x > 210) clouds[c].position.x = -210;
    }
  }

  /* -------------------------------- LOOP ------------------------------- */
  function update(dt) {
    state.time += dt;

    if (state.mode === 'menu') {
      scrollWorld(dt, 9);
      updateMenuCamera();
      updatePlayerIdle(dt);
    } else if (state.mode === 'playing') {
      var baseSpeed = Math.min(CONFIG.maxSpeed, CONFIG.startSpeed + state.distance * CONFIG.speedPerMeter);
      state.nitroActive = state.nitroHeld && state.nitroCharge > 0;
      if (state.nitroActive) {
        state.nitroCharge = Math.max(0, state.nitroCharge - CONFIG.nitroDrainPerSec * dt);
        if (state.nitroCharge <= 0) state.nitroActive = false;
      }
      var targetSpeed = baseSpeed + (state.nitroActive ? CONFIG.nitroBoostSpeed : 0);
      state.speed = damp(state.speed, targetSpeed, state.nitroActive ? 3.2 : 5, dt);
      state.distance += state.speed * dt;
      scrollWorld(dt, state.speed);
      updatePlayer(dt);
      updateObstacles(dt);
      updateNitroPickups(dt);
      updateSpawning();
      updateCamera(dt);
      updateHud();
    } else if (state.mode === 'crash') {
      state.speed = Math.max(0, state.speed - 52 * dt);
      scrollWorld(dt, state.speed);
      updateObstacles(dt);
      updateNitroPickups(dt);
      playerRig.rotation.y += state.crashSpin * dt;
      playerRig.rotation.z = damp(playerRig.rotation.z, 0.05, 3, dt);
      updateCamera(dt);
      state.crashTimer -= dt;
      if (state.crashTimer <= 0) showGameOver();
    } else if (state.mode === 'over') {
      updateObstacles(dt);
      updateCamera(dt);
    }

    updateMuzzle(dt);
    updateTracers(dt);
    updatePendingHits(dt);
    updateBeams(dt);
    updateExplosions(dt);
    updateHukka(dt);
    updateDust(dt);
    updateNitroFlames();
    if (state.blastVoiceCool > 0) state.blastVoiceCool = Math.max(0, state.blastVoiceCool - dt);
    updateFireUI();
  }

  var lastTime = performance.now();

  function tick(now) {
    window.requestAnimationFrame(tick);
    var dt = (now - lastTime) / 1000;
    lastTime = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, 0.05);
    update(dt);
    renderer.render(scene, camera);
  }

  /* ------------------------------- RESIZE ------------------------------ */
  window.addEventListener('resize', function () {
    var w = window.innerWidth;
    var h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(w, h, false);
  });

  /* -------------------------------- INIT ------------------------------- */
  resetRun();
  state.mode = 'menu';
  updateFireUI(true);
  updateHud();
  syncMusicUI();
  window.requestAnimationFrame(tick);

  // Small debug handle (safe to keep; handy for tuning in the console).
  window.JAT_SWAG = {
    scene: scene, camera: camera, renderer: renderer, state: state,
    obstacles: obstacles, startGame: startGame, crash: crash, tryFire: tryFire,
    setMusic: setMusic, toggleMusic: toggleMusic, audio: audio,
    isMusicOn: function () { return musicOn; },
    artillery: artillery, gunBarrel: gunBarrel,
    spawnObstacle: spawnObstacle, findTargetCar: findTargetCar, explodeCar: explodeCar,
    updateObstacles: updateObstacles, segments: segments,
    models: MODELS, refreshModelSlots: refreshModelSlots,
    nitroPickups: nitroPickups, spawnNitroCan: spawnNitroCan,
    updateNitroPickups: updateNitroPickups
  };
})();
