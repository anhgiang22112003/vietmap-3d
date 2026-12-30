// TRUE 3D WebGL animated Scooter & Car rendered natively inside MapLibre GL JS using Three.js
import * as THREE from '../vendor/three.module.min.js';

// Soft radial shadow texture generated procedurally (zero external assets)
function createShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  g.addColorStop(0, 'rgba(15, 23, 42, 0.52)');
  g.addColorStop(0.55, 'rgba(15, 23, 42, 0.24)');
  g.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

// Soft headlight ground glow cone texture
function createBeamTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(64, 240, 64, 0);
  g.addColorStop(0, 'rgba(255, 250, 210, 0.72)');
  g.addColorStop(0.45, 'rgba(255, 250, 220, 0.24)');
  g.addColorStop(1, 'rgba(255, 250, 220, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(46, 256);
  ctx.lineTo(82, 256);
  ctx.lineTo(126, 0);
  ctx.lineTo(2, 0);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

// Helper: rounded glossy box using ExtrudeGeometry for sleek vehicle bodies
function makeRoundedBox(w, h, d, radius = 0.08) {
  const r = Math.min(radius, w / 2 - 0.001, h / 2 - 0.001);
  const hw = w / 2;
  const hh = h / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: Math.min(0.05, r * 0.65),
    bevelThickness: Math.min(0.05, r * 0.65)
  });
  geo.center();
  return geo;
}

function makeWheel(radius, width, rimColor = 0xdbe4ee) {
  const group = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.85, metalness: 0.1 });
  const rimMat = new THREE.MeshStandardMaterial({ color: rimColor, roughness: 0.25, metalness: 0.82 });
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 20);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  group.add(tire);

  const rimGeo = new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.012, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  group.add(rim);

  // Subtle spoke bar so spinning is visually obvious!
  const spokeGeo = new THREE.BoxGeometry(width + 0.02, radius * 0.96, radius * 0.16);
  const spoke1 = new THREE.Mesh(spokeGeo, new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.3, metalness: 0.7 }));
  const spoke2 = spoke1.clone();
  spoke2.rotation.x = Math.PI / 2;
  group.add(spoke1, spoke2);
  return group;
}

// Build detailed Vietnamese urban scooter + 3D rider (local +Z = forward, +Y = up, +X = right)
function buildMotorbikeModel(shadowTex, beamTex) {
  const root = new THREE.Group();
  const tiltGroup = new THREE.Group(); // Leans smoothly into corners!
  root.add(tiltGroup);

  const wheels = [];
  const brakeMats = [];

  // Materials
  const bodyRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.22, metalness: 0.35 });
  const bodyWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.18 });
  const darkTrim = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.15 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.9 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.85, transparent: true, opacity: 0.78 });
  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0xff2a2a,
    emissive: 0xff1e1e,
    emissiveIntensity: 0.95,
    roughness: 0.2
  });
  brakeMats.push(brakeMat);
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff8cf,
    emissiveIntensity: 1.5,
    roughness: 0.1
  });

  // Soft ground shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 3.2),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  // Subtle navigation locator ring under scooter for high contrast
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(1.05, 1.24, 36),
    new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.36, side: THREE.DoubleSide, depthWrite: false })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.04;
  root.add(halo);

  // Headlight beam projected on ground ahead (+Z)
  const beam = new THREE.Mesh(
    new THREE.PlaneGeometry(2.1, 3.6),
    new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  beam.rotation.x = -Math.PI / 2;
  beam.position.set(0, 0.05, 2.7);
  tiltGroup.add(beam);

  // Wheels (radius 0.36m)
  const frontWheel = makeWheel(0.36, 0.16);
  frontWheel.position.set(0, 0.36, 0.86);
  const rearWheel = makeWheel(0.35, 0.18);
  rearWheel.position.set(0, 0.35, -0.78);
  wheels.push(frontWheel, rearWheel);
  tiltGroup.add(frontWheel, rearWheel);

  // Lower deck floorboard
  const deck = new THREE.Mesh(makeRoundedBox(0.56, 0.16, 1.05, 0.06), darkTrim);
  deck.position.set(0, 0.42, 0.06);
  tiltGroup.add(deck);

  // Rear sculpted scooter body panels (crimson red sporty fairing)
  const rearBody = new THREE.Mesh(makeRoundedBox(0.58, 0.48, 0.92, 0.12), bodyRed);
  rearBody.position.set(0, 0.72, -0.58);
  rearBody.rotation.x = -0.06;
  tiltGroup.add(rearBody);

  // Side pearl-white accent stripes
  const sideAccentL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.68), bodyWhite);
  sideAccentL.position.set(-0.30, 0.74, -0.56);
  const sideAccentR = sideAccentL.clone();
  sideAccentR.position.x = 0.30;
  tiltGroup.add(sideAccentL, sideAccentR);

  // Contoured black leather seat
  const seat = new THREE.Mesh(makeRoundedBox(0.46, 0.20, 0.88, 0.08), darkTrim);
  seat.position.set(0, 1.01, -0.45);
  seat.rotation.x = -0.05;
  tiltGroup.add(seat);

  // Rear silver grab rail
  const rail = new THREE.Mesh(makeRoundedBox(0.46, 0.07, 0.28, 0.03), chrome);
  rail.position.set(0, 1.02, -0.98);
  tiltGroup.add(rail);

  // Front apron shield
  const apron = new THREE.Mesh(makeRoundedBox(0.58, 0.82, 0.40, 0.12), bodyRed);
  apron.position.set(0, 0.84, 0.68);
  apron.rotation.x = -0.18;
  tiltGroup.add(apron);

  // Pearl-white inner leg shield
  const innerShield = new THREE.Mesh(makeRoundedBox(0.48, 0.70, 0.16, 0.06), bodyWhite);
  innerShield.position.set(0, 0.82, 0.46);
  innerShield.rotation.x = -0.18;
  tiltGroup.add(innerShield);

  // Front mudguard over front wheel
  const fender = new THREE.Mesh(makeRoundedBox(0.24, 0.12, 0.56, 0.06), bodyRed);
  fender.position.set(0, 0.76, 0.90);
  fender.rotation.x = 0.12;
  tiltGroup.add(fender);

  // Handlebar fairing pod + windshield
  const pod = new THREE.Mesh(makeRoundedBox(0.44, 0.22, 0.26, 0.07), bodyWhite);
  pod.position.set(0, 1.32, 0.54);
  tiltGroup.add(pod);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.04), glass);
  windshield.position.set(0, 1.50, 0.62);
  windshield.rotation.x = -0.35;
  tiltGroup.add(windshield);

  // Handlebars + grips + chrome mirrors
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.92, 10), chrome);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 1.32, 0.44);
  tiltGroup.add(bar);

  for (const side of [-1, 1]) {
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.18, 10), darkTrim);
    grip.rotation.z = Math.PI / 2;
    grip.position.set(side * 0.42, 1.32, 0.44);
    tiltGroup.add(grip);

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.28, 6), chrome);
    stem.position.set(side * 0.34, 1.48, 0.48);
    stem.rotation.z = -side * 0.32;
    tiltGroup.add(stem);

    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 0.04), chrome);
    mirror.position.set(side * 0.40, 1.60, 0.48);
    tiltGroup.add(mirror);
  }

  // Front LED headlight & Rear brake light bar
  const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.08), headMat);
  headlight.position.set(0, 1.04, 0.88);
  tiltGroup.add(headlight);

  const taillight = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.10, 0.08), brakeMat);
  taillight.position.set(0, 0.88, -1.08);
  tiltGroup.add(taillight);

  // Side silver exhaust muffler
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.72, 10), chrome);
  exhaust.rotation.x = Math.PI / 2 + 0.16;
  exhaust.position.set(0.32, 0.42, -0.68);
  tiltGroup.add(exhaust);

  // --- 3D RIDER ---
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.65, metalness: 0.08 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.78 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.18, metalness: 0.25 });

  // Torso (slightly leaning forward toward handlebars)
  const torso = new THREE.Mesh(makeRoundedBox(0.46, 0.64, 0.32, 0.12), jacketMat);
  torso.position.set(0, 1.44, -0.18);
  torso.rotation.x = 0.22;
  tiltGroup.add(torso);

  // Backpack accent (gives instant awesome readability from chase camera behind!)
  const pack = new THREE.Mesh(makeRoundedBox(0.32, 0.42, 0.16, 0.06), new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.55 }));
  pack.position.set(0, 1.46, -0.38);
  pack.rotation.x = 0.22;
  tiltGroup.add(pack);

  // Shoulders & arms reaching to handlebars
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.60, 8), jacketMat);
    arm.position.set(side * 0.29, 1.46, 0.10);
    arm.rotation.x = Math.PI / 2 - 0.32;
    arm.rotation.z = side * 0.18;
    tiltGroup.add(arm);

    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.08, 0.54, 8), pantsMat);
    leg.position.set(side * 0.24, 0.86, 0.08);
    leg.rotation.x = 0.25;
    tiltGroup.add(leg);
  }

  // Helmet + glossy dark visor
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.23, 18, 16), helmetMat);
  helmet.position.set(0, 1.94, -0.04);
  helmet.scale.set(0.96, 1.0, 1.08);
  tiltGroup.add(helmet);

  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.215, 16, 12, 0, Math.PI * 2, Math.PI * 0.34, Math.PI * 0.28), glass);
  visor.position.set(0, 1.94, 0.06);
  visor.rotation.x = 0.12;
  tiltGroup.add(visor);

  // Stripe on top of helmet for unmistakable orientation from above!
  const hStripe = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.06, 0.36), bodyRed);
  hStripe.position.set(0, 2.15, -0.04);
  tiltGroup.add(hStripe);

  return { root, tiltGroup, wheels, brakeMats, beam, halo, wheelRadius: 0.36, baseScale: 3.85 };
}

// Build sleek modern 3D SUV / Sedan (local +Z = forward, +Y = up, +X = right)
function buildCarModel(shadowTex, beamTex) {
  const root = new THREE.Group();
  const tiltGroup = new THREE.Group();
  root.add(tiltGroup);

  const wheels = [];
  const brakeMats = [];

  const bodyPaint = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.2, metalness: 0.42 });
  const accentBlue = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.28, metalness: 0.45 });
  const darkTrim = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.72, metalness: 0.2 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.92, transparent: true, opacity: 0.88 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff8d6, emissiveIntensity: 1.5, roughness: 0.1 });
  const brakeMat = new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff1111, emissiveIntensity: 1.0, roughness: 0.18 });
  brakeMats.push(brakeMat);

  // Ground shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.1, 5.6),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  // Navigation locator ring
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(2.15, 2.40, 40),
    new THREE.MeshBasicMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.04;
  root.add(halo);

  // Dual headlight beams on asphalt ahead (+Z)
  const beam = new THREE.Mesh(
    new THREE.PlaneGeometry(3.8, 5.2),
    new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  beam.rotation.x = -Math.PI / 2;
  beam.position.set(0, 0.05, 4.7);
  tiltGroup.add(beam);

  // 4 spinning wheels (radius 0.42m)
  const wheelCoords = [
    [-0.96, 0.42, 1.38],
    [0.96, 0.42, 1.38],
    [-0.96, 0.42, -1.36],
    [0.96, 0.42, -1.36]
  ];
  for (const [x, y, z] of wheelCoords) {
    const w = makeWheel(0.42, 0.28);
    w.position.set(x, y, z);
    wheels.push(w);
    tiltGroup.add(w);
  }

  // Lower chassis skirt
  const chassis = new THREE.Mesh(makeRoundedBox(1.94, 0.34, 4.46, 0.14), darkTrim);
  chassis.position.set(0, 0.46, 0);
  tiltGroup.add(chassis);

  // Main pearl-white body shell
  const lowerBody = new THREE.Mesh(makeRoundedBox(1.96, 0.66, 4.40, 0.18), bodyPaint);
  lowerBody.position.set(0, 0.84, 0);
  tiltGroup.add(lowerBody);

  // Subtle metallic blue shoulder accent stripes
  for (const side of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 3.6), accentBlue);
    stripe.position.set(side * 1.00, 0.96, 0);
    tiltGroup.add(stripe);
  }

  // Tapered dark glass cabin greenhouse
  const cabin = new THREE.Mesh(makeRoundedBox(1.66, 0.62, 2.55, 0.18), glass);
  cabin.position.set(0, 1.40, -0.18);
  tiltGroup.add(cabin);

  // Sleek white roof panel + subtle panoramic dark sunroof
  const roof = new THREE.Mesh(makeRoundedBox(1.56, 0.14, 2.08, 0.08), bodyPaint);
  roof.position.set(0, 1.72, -0.22);
  tiltGroup.add(roof);

  const sunroof = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.04, 1.24), glass);
  sunroof.position.set(0, 1.80, -0.14);
  tiltGroup.add(sunroof);

  // Rear sporty roof spoiler
  const spoiler = new THREE.Mesh(makeRoundedBox(1.52, 0.08, 0.28, 0.04), accentBlue);
  spoiler.position.set(0, 1.73, -1.36);
  tiltGroup.add(spoiler);

  // Side wing mirrors
  for (const side of [-1, 1]) {
    const mirror = new THREE.Mesh(makeRoundedBox(0.28, 0.14, 0.18, 0.05), bodyPaint);
    mirror.position.set(side * 1.06, 1.22, 0.72);
    tiltGroup.add(mirror);
  }

  // Signature front LED light bar
  const frontBar = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.10, 0.08), headMat);
  frontBar.position.set(0, 0.96, 2.22);
  tiltGroup.add(frontBar);

  // Signature rear crimson LED taillight bar
  const rearBar = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.13, 0.09), brakeMat);
  rearBar.position.set(0, 1.02, -2.22);
  tiltGroup.add(rearBar);

  // Roof rails
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 1.75), new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.3 }));
    rail.position.set(side * 0.66, 1.81, -0.26);
    tiltGroup.add(rail);
  }

  return { root, tiltGroup, wheels, brakeMats, beam, halo, wheelRadius: 0.42, baseScale: 2.55 };
}

export class Vehicle3DLayer {
  constructor() {
    this.id = 'vehicle-3d-layer';
    this.type = 'custom';
    this.renderingMode = '3d';

    this.lng = 106.7009;
    this.lat = 10.7769;
    this.bearing = 0; // degrees clockwise from North
    this.speedKmh = 0;
    this.leanAngle = 0; // radians (positive = lean right)
    this.braking = false;
    this.wheelSpin = 0;
    this.vehicleType = 'motorbike';
    this.isNight = false;
    this.bobPhase = 0;

    this.map = null;
    this.camera = null;
    this.scene = null;
    this.renderer = null;
    this.models = {};
    this.lastTime = performance.now();
  }

  onAdd(map, gl) {
    this.map = map;
    if (this.scene && this.renderer) {
      this.setVehicleType(this.vehicleType);
      return;
    }
    this.camera = new THREE.Camera();
    this.scene = new THREE.Scene();

    // Rich sunlit daylight hemisphere + key directional sun light + crisp rim fill
    const hemi = new THREE.HemisphereLight(0xffffff, 0x94a3b8, 1.35);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffaf0, 1.75);
    sun.position.set(45, 90, 55);
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0xbde0fe, 0.85);
    rim.position.set(-45, 40, -55);
    this.scene.add(rim);

    const shadowTex = createShadowTexture();
    const beamTex = createBeamTexture();

    this.models.motorbike = buildMotorbikeModel(shadowTex, beamTex);
    this.models.car = buildCarModel(shadowTex, beamTex);

    this.scene.add(this.models.motorbike.root);
    this.scene.add(this.models.car.root);
    this.setVehicleType(this.vehicleType);

    this.renderer = new THREE.WebGLRenderer({
      canvas: map.getCanvas(),
      context: gl,
      antialias: true
    });
    this.renderer.autoClear = false;
  }

  setVehicleType(type) {
    this.vehicleType = type === 'car' ? 'car' : 'motorbike';
    if (this.models.motorbike && this.models.car) {
      this.models.motorbike.root.visible = this.vehicleType === 'motorbike';
      this.models.car.root.visible = this.vehicleType === 'car';
    }
    if (this.map) this.map.triggerRepaint();
  }

  setNightMode(isNight) {
    this.isNight = Boolean(isNight);
    if (this.map) this.map.triggerRepaint();
  }

  updatePose({ lng, lat, bearing, speedKmh, leanAngle, braking }) {
    if (Number.isFinite(lng) && Number.isFinite(lat)) {
      this.lng = lng;
      this.lat = lat;
    }
    if (Number.isFinite(bearing)) this.bearing = bearing;
    if (Number.isFinite(speedKmh)) this.speedKmh = speedKmh;
    if (Number.isFinite(leanAngle)) this.leanAngle = leanAngle;
    if (typeof braking === 'boolean') this.braking = braking;
    if (this.map) this.map.triggerRepaint();
  }

  render(gl, matrix) {
    if (!this.scene || !this.renderer || !this.map) return;

    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;

    const active = this.models[this.vehicleType];
    if (!active) return;

    // Spin wheels proportionally to real forward velocity
    const speedMs = Math.max(0, this.speedKmh / 3.6);
    this.wheelSpin += (speedMs * dt) / active.wheelRadius;
    for (const w of active.wheels) {
      w.rotation.x = this.wheelSpin;
    }

    // Subtle engine/road suspension bob + dynamic cornering lean!
    this.bobPhase += dt * (speedMs > 1 ? 14 : 3.2);
    const bobAmp = this.vehicleType === 'motorbike' ? (speedMs > 1 ? 0.022 : 0.008) : speedMs > 1 ? 0.012 : 0.004;
    active.tiltGroup.position.y = Math.sin(this.bobPhase) * bobAmp;
    // Remember: +Z forward, +X right, +Y up -> leaning right uses negative rotation.z!
    const targetRoll = this.vehicleType === 'motorbike' ? -this.leanAngle : -this.leanAngle * 0.25;
    active.tiltGroup.rotation.z = targetRoll;

    // Subtle brake pitch forward when decelerating
    active.tiltGroup.rotation.x = this.braking ? 0.045 : speedMs > 4 ? -0.02 : 0;

    // Headlight beam & brake glow intensities
    active.beam.material.opacity = this.isNight ? 0.85 : 0.34;
    const brakeIntensity = this.braking ? 2.8 : this.isNight ? 1.7 : 1.05;
    for (const bm of active.brakeMats) {
      bm.emissiveIntensity = brakeIntensity;
    }

    // Gentle pulse on ground locator halo ring
    const pulse = 1 + Math.sin(now * 0.0045) * 0.07;
    active.halo.scale.set(pulse, pulse, 1);

    // Exact Mercator coordinate transform (strictly positive determinant — zero flipped normals!)
    const merc = window.maplibregl.MercatorCoordinate.fromLngLat([this.lng, this.lat], 0);
    const meterScale = merc.meterInMercatorCoordinateUnits();

    // Adaptive visual scale so vehicle stays crisp and clearly visible across zoom levels
    const zoom = this.map.getZoom();
    const zoomBoost = Math.pow(2, Math.max(0, 18.2 - zoom) * 0.68);
    const s = meterScale * active.baseScale * Math.min(10, Math.max(1.15, zoomBoost));

    const bearingRad = (this.bearing * Math.PI) / 180;

    const m = new THREE.Matrix4().fromArray(matrix);
    const l = new THREE.Matrix4()
      .makeTranslation(merc.x, merc.y, merc.z)
      .multiply(new THREE.Matrix4().makeRotationZ(bearingRad))
      .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2))
      .multiply(new THREE.Matrix4().makeScale(s, s, s));

    this.camera.projectionMatrix = m.multiply(l);

    this.renderer.resetState();
    this.renderer.clearDepth();
    this.renderer.render(this.scene, this.camera);
    this.renderer.resetState();

    // Keep animating gently (idling pulse / wheel spin)
    if (this.speedKmh > 0.2 || this.isNight) {
      this.map.triggerRepaint();
    }
  }
}
