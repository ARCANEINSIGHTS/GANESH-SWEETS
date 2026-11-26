import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function phase(t, start, end) {
  return smoothstep(start, end, t);
}

export function initLoginBakery3D(containerId = "bakery-3d-bg") {
  const container = document.getElementById(containerId);
  if (!container) return;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#F0F0FA");
  scene.fog = new THREE.Fog("#F0F0FA", 14, 34);

  const camera = new THREE.PerspectiveCamera(
    42,
    window.innerWidth / window.innerHeight,
    0.1,
    100
  );
  camera.position.set(0, 3.1, 8.8);
  camera.lookAt(0, 1.15, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.innerHTML = "";
  container.appendChild(renderer.domElement);

  // Soft bakery lighting
  const ambientLight = new THREE.AmbientLight("#FFFFFF", 1.15);
  scene.add(ambientLight);

  const keyLight = new THREE.DirectionalLight("#FFF8EE", 1.35);
  keyLight.position.set(5, 9, 6);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.width = 1024;
  keyLight.shadow.mapSize.height = 1024;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight("#7779D1", 0.55);
  rimLight.position.set(-6, 5, -4);
  scene.add(rimLight);

  const ovenGlowLight = new THREE.PointLight("#FF9E44", 0, 7);
  ovenGlowLight.position.set(3.2, 1.35, 0.4);
  scene.add(ovenGlowLight);

  // Clay material helper
  const clayMat = (color, roughness = 0.72, metalness = 0.04) =>
    new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      flatShading: false,
    });

  // ==========================================================================
  // 1. 3D BAKERY ENVIRONMENT
  // ==========================================================================
  const bakeryGroup = new THREE.Group();
  scene.add(bakeryGroup);

  // Back wall & side accent wall
  const backWall = new THREE.Mesh(
    new THREE.BoxGeometry(28, 12, 0.4),
    clayMat("#E6E7F8", 0.9)
  );
  backWall.position.set(0, 4, -4.2);
  backWall.receiveShadow = true;
  bakeryGroup.add(backWall);

  // Wainscoting / lower wall band
  const lowerWall = new THREE.Mesh(
    new THREE.BoxGeometry(28, 3.2, 0.5),
    clayMat("#D6D8EE", 0.85)
  );
  lowerWall.position.set(0, 0.2, -4.05);
  lowerWall.receiveShadow = true;
  bakeryGroup.add(lowerWall);

  // Main wooden bakery counter
  const counterTop = new THREE.Mesh(
    new THREE.BoxGeometry(11.5, 0.34, 4.4),
    clayMat("#DFB992", 0.65)
  );
  counterTop.position.set(0, 0.15, 0.2);
  counterTop.receiveShadow = true;
  counterTop.castShadow = true;
  bakeryGroup.add(counterTop);

  const counterBody = new THREE.Mesh(
    new THREE.BoxGeometry(11.1, 3.6, 4.0),
    clayMat("#373B75", 0.78)
  );
  counterBody.position.set(0, -1.8, 0.15);
  counterBody.receiveShadow = true;
  bakeryGroup.add(counterBody);

  // Counter trim strip
  const counterTrim = new THREE.Mesh(
    new THREE.BoxGeometry(11.25, 0.14, 4.12),
    clayMat("#7779D1", 0.65)
  );
  counterTrim.position.set(0, -0.05, 0.18);
  bakeryGroup.add(counterTrim);

  // Bakery shelves on back wall
  for (const shelfY of [3.3, 4.7]) {
    const shelf = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 0.16, 1.1),
      clayMat("#D5AD84", 0.7)
    );
    shelf.position.set(-1.5, shelfY, -3.55);
    shelf.castShadow = true;
    bakeryGroup.add(shelf);
  }

  // Decorative jars & loaves on shelves
  const jarColors = ["#7779D1", "#E89A64", "#F4C97E", "#373B75"];
  jarColors.forEach((col, idx) => {
    const jar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.34, 0.75, 20),
      clayMat(col, 0.45)
    );
    jar.position.set(-3.8 + idx * 1.15, 3.84, -3.55);
    jar.castShadow = true;
    bakeryGroup.add(jar);

    const lid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.35, 0.14, 20),
      clayMat("#FFFFFF", 0.5)
    );
    lid.position.set(-3.8 + idx * 1.15, 4.26, -3.55);
    bakeryGroup.add(lid);
  });

  // 3D Bakery Oven on right side of counter
  const ovenGroup = new THREE.Group();
  ovenGroup.position.set(3.45, 0.32, -0.45);
  bakeryGroup.add(ovenGroup);

  const ovenBody = new THREE.Mesh(
    new THREE.BoxGeometry(2.5, 2.1, 2.1),
    clayMat("#FFFFFF", 0.6)
  );
  ovenBody.castShadow = true;
  ovenBody.receiveShadow = true;
  ovenGroup.add(ovenBody.translate(0, 1.05, 0));

  const ovenDoorFrame = new THREE.Mesh(
    new THREE.BoxGeometry(1.95, 1.35, 0.14),
    clayMat("#373B75", 0.55)
  );
  ovenDoorFrame.position.set(0, 1.0, 1.06);
  ovenGroup.add(ovenDoorFrame);

  const ovenWindowMat = new THREE.MeshStandardMaterial({
    color: "#FFB35C",
    emissive: "#FF7A1A",
    emissiveIntensity: 0.2,
    roughness: 0.3,
  });
  const ovenWindow = new THREE.Mesh(
    new THREE.BoxGeometry(1.55, 0.92, 0.08),
    ovenWindowMat
  );
  ovenWindow.position.set(0, 1.02, 1.11);
  ovenGroup.add(ovenWindow);

  // Cute doodle-clay accents floating gently in the background
  const doodleAccents = [];
  const accentGeo = new THREE.TorusGeometry(0.22, 0.075, 14, 28);
  const accentPalette = ["#7779D1", "#F2A65A", "#373B75", "#E07A5F"];
  const accentPositions = [
    [-4.8, 2.5, -1.8],
    [4.9, 3.2, -2.0],
    [-3.6, 5.3, -2.6],
    [2.1, 5.0, -2.5],
  ];
  accentPositions.forEach((pos, i) => {
    const mesh = new THREE.Mesh(accentGeo, clayMat(accentPalette[i % accentPalette.length], 0.55));
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.userData.baseY = pos[1];
    mesh.userData.phase = i * 1.4;
    bakeryGroup.add(mesh);
    doodleAccents.push(mesh);
  });

  // ==========================================================================
  // 2. BREAD STATION (Knead -> Roll -> Bake -> Fresh Golden Bread)
  // ==========================================================================
  const breadStation = new THREE.Group();
  breadStation.position.set(-1.35, 0.32, 0.45);
  bakeryGroup.add(breadStation);

  // Pastry board
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.1, 2.2),
    clayMat("#EED5B7", 0.78)
  );
  board.position.set(0, 0.05, 0);
  board.receiveShadow = true;
  board.castShadow = true;
  breadStation.add(board);

  // Clay dough piece
  const doughMat = clayMat("#F6E4C4", 0.82);
  const doughMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.62, 32, 24),
    doughMat
  );
  doughMesh.position.set(0, 0.55, 0);
  doughMesh.castShadow = true;
  breadStation.add(doughMesh);

  // Clay rolling pin
  const rollerGroup = new THREE.Group();
  rollerGroup.position.set(0, 1.3, 0.45);
  breadStation.add(rollerGroup);

  const rollerCylinder = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 1.35, 24),
    clayMat("#C98A5B", 0.6)
  );
  rollerCylinder.rotation.z = Math.PI / 2;
  rollerCylinder.castShadow = true;
  rollerGroup.add(rollerCylinder);

  const handleGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.36, 16);
  const handleMat = clayMat("#373B75", 0.5);
  const leftHandle = new THREE.Mesh(handleGeo, handleMat);
  leftHandle.rotation.z = Math.PI / 2;
  leftHandle.position.set(-0.85, 0, 0);
  const rightHandle = new THREE.Mesh(handleGeo, handleMat);
  rightHandle.rotation.z = Math.PI / 2;
  rightHandle.position.set(0.85, 0, 0);
  rollerGroup.add(leftHandle, rightHandle);

  // Fresh baked golden bread loaf
  const bakedBreadGroup = new THREE.Group();
  bakedBreadGroup.position.set(0, 0.46, 0);
  bakedBreadGroup.scale.setScalar(0.001);
  breadStation.add(bakedBreadGroup);

  const loafBody = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.44, 0.95, 16, 24),
    clayMat("#C87428", 0.68)
  );
  loafBody.rotation.z = Math.PI / 2;
  loafBody.castShadow = true;
  bakedBreadGroup.add(loafBody);

  // Cute scored top ridges on bread
  for (let i = -1; i <= 1; i++) {
    const ridge = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.06, 0.42, 8, 12),
      clayMat("#E59A4C", 0.65)
    );
    ridge.rotation.x = Math.PI / 2;
    ridge.position.set(i * 0.34, 0.38, 0);
    bakedBreadGroup.add(ridge);
  }

  // ==========================================================================
  // 3. CAKE STATION (Base -> Frosting -> Sprinkles)
  // ==========================================================================
  const cakeStation = new THREE.Group();
  cakeStation.position.set(-1.35, 0.32, 0.45);
  cakeStation.visible = false;
  bakeryGroup.add(cakeStation);

  // Cake stand plate
  const cakePlate = new THREE.Mesh(
    new THREE.CylinderGeometry(1.18, 1.28, 0.14, 32),
    clayMat("#FFFFFF", 0.45)
  );
  cakePlate.position.set(0, 0.07, 0);
  cakePlate.receiveShadow = true;
  cakePlate.castShadow = true;
  cakeStation.add(cakePlate);

  // Cake sponge base
  const cakeBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.92, 0.95, 0.68, 32),
    clayMat("#DDA15E", 0.78)
  );
  cakeBase.position.set(0, 0.48, 0);
  cakeBase.castShadow = true;
  cakeBase.scale.set(1, 0.001, 1);
  cakeStation.add(cakeBase);

  // Frosting layer (smooth clay icing)
  const frosting = new THREE.Mesh(
    new THREE.CylinderGeometry(0.96, 0.98, 0.74, 32),
    clayMat("#F7D6E0", 0.55)
  );
  frosting.position.set(0, 0.51, 0);
  frosting.castShadow = true;
  frosting.scale.set(1, 0.001, 1);
  cakeStation.add(frosting);

  // Cute top swirl / cherry
  const cherry = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 20, 16),
    clayMat("#D64550", 0.35)
  );
  cherry.position.set(0, 1.02, 0);
  cherry.castShadow = true;
  cherry.scale.setScalar(0.001);
  cakeStation.add(cherry);

  // Clay sprinkles around top of cake
  const sprinkles = [];
  const sprinkleColors = ["#373B75", "#7779D1", "#F4A261", "#FFFFFF", "#52B788"];
  const sprinkleGeo = new THREE.CapsuleGeometry(0.032, 0.11, 6, 10);

  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * Math.PI * 2 + (i % 3) * 0.18;
    const radius = 0.24 + (i % 4) * 0.16;
    const sp = new THREE.Mesh(
      sprinkleGeo,
      clayMat(sprinkleColors[i % sprinkleColors.length], 0.45)
    );
    sp.position.set(Math.cos(angle) * radius, 0.91, Math.sin(angle) * radius);
    sp.rotation.set(Math.PI / 2, angle, (i % 5) * 0.4);
    sp.castShadow = true;
    sp.scale.setScalar(0.001);
    cakeStation.add(sp);
    sprinkles.push(sp);
  }

  // ==========================================================================
  // 4. SMOOTH LOOP TIMELINE (16s total: 0..8s Bread, 8..16s Cake)
  // ==========================================================================
  const LOOP_DURATION = 16.0;
  const clock = new THREE.Clock();

  let pointerX = 0;
  let pointerY = 0;

  window.addEventListener("pointermove", (e) => {
    pointerX = (e.clientX / window.innerWidth) * 2 - 1;
    pointerY = (e.clientY / window.innerHeight) * 2 - 1;
  });

  function updateAnimation(elapsed) {
    const t = (elapsed % LOOP_DURATION) / LOOP_DURATION; // 0.0 -> 1.0

    // Gentle floating doodle accents
    doodleAccents.forEach((m) => {
      m.position.y = m.userData.baseY + Math.sin(elapsed * 1.6 + m.userData.phase) * 0.14;
      m.rotation.y = elapsed * 0.5 + m.userData.phase;
    });

    // Bread half: t in [0.00, 0.50]
    // Cake half:  t in [0.46, 1.00] (cross-fades smoothly around 0.46 - 0.52)
    const breadFadeOut = 1 - phase(t, 0.45, 0.51);
    const cakeFadeIn = phase(t, 0.46, 0.52);
    const cakeFadeOut = 1 - phase(t, 0.94, 1.0);

    breadStation.visible = t < 0.52;
    cakeStation.visible = t >= 0.45;

    // --- BREAD SEQUENCE ---
    // 0.00 - 0.14: Dough kneads & rises
    // 0.14 - 0.26: Rolling pin rolls & flattens dough
    // 0.26 - 0.36: Dough moves into oven & oven glows warm
    // 0.36 - 0.46: Fresh baked bread emerges onto board
    const knead = phase(t, 0.0, 0.14);
    const roll = phase(t, 0.14, 0.26);
    const toOven = phase(t, 0.26, 0.35);
    const fromOven = phase(t, 0.36, 0.46);

    const kneadPulse = Math.sin(elapsed * 7) * 0.07 * (1 - roll);
    const doughScaleX = (0.85 + knead * 0.25 + roll * 0.55 + kneadPulse) * (1 - toOven * 0.85);
    const doughScaleY = (0.7 + knead * 0.35 - roll * 0.42 - kneadPulse * 0.6) * (1 - toOven * 0.85);
    const doughScaleZ = (0.85 + knead * 0.2 + roll * 0.35) * (1 - toOven * 0.85);

    doughMesh.scale.set(
      Math.max(0.01, doughScaleX),
      Math.max(0.01, doughScaleY),
      Math.max(0.01, doughScaleZ)
    );
    doughMesh.position.x = THREE.MathUtils.lerp(0, 4.3, toOven);
    doughMesh.position.y = 0.14 + Math.max(0.04, doughMesh.scale.y * 0.55);

    // Rolling pin glides over dough during roll phase
    const rollActive = roll * (1 - toOven);
    rollerGroup.visible = rollActive > 0.02;
    rollerGroup.position.x = Math.sin(elapsed * 6) * 0.42;
    rollerGroup.position.y = THREE.MathUtils.lerp(1.5, 0.58, rollActive);
    rollerGroup.rotation.z = Math.sin(elapsed * 10) * 0.25 * rollActive;

    // Oven glow when baking (0.28 -> 0.42)
    const bakeGlow = Math.sin(clamp01((t - 0.27) / 0.15) * Math.PI);
    ovenGlowLight.intensity = Math.max(0, bakeGlow * 3.2);
    ovenWindowMat.emissiveIntensity = 0.2 + Math.max(0, bakeGlow * 1.4);

    // Baked bread appears smoothly after baking
    const breadScale = fromOven * breadFadeOut;
    bakedBreadGroup.scale.setScalar(Math.max(0.001, breadScale));
    bakedBreadGroup.position.x = THREE.MathUtils.lerp(3.8, 0, fromOven);
    bakedBreadGroup.position.y = 0.44 + Math.abs(Math.sin(elapsed * 4)) * 0.03 * fromOven;

    // --- CAKE SEQUENCE ---
    // 0.46 - 0.62: Cake base rises smoothly
    // 0.62 - 0.78: Frosting coats cake base
    // 0.78 - 0.94: Sprinkles & cherry settle onto cake
    const baseRise = phase(t, 0.46, 0.62) * cakeFadeOut;
    const frostRise = phase(t, 0.62, 0.78) * cakeFadeOut;
    const decorPop = phase(t, 0.78, 0.92) * cakeFadeOut;

    cakeStation.position.x = THREE.MathUtils.lerp(-2.2, -1.35, cakeFadeIn);

    const safeBase = Math.max(0.001, baseRise);
    cakeBase.scale.set(1, safeBase, 1);
    cakeBase.position.y = 0.14 + safeBase * 0.34;

    const safeFrost = Math.max(0.001, frostRise);
    frosting.scale.set(1, safeFrost, 1);
    frosting.position.y = 0.16 + safeFrost * 0.37;

    cherry.scale.setScalar(Math.max(0.001, decorPop));
    cherry.position.y = 0.98 + Math.sin(elapsed * 3) * 0.02 * decorPop;

    sprinkles.forEach((sp, idx) => {
      const staggerStart = 0.78 + (idx / sprinkles.length) * 0.12;
      const p = phase(t, staggerStart, staggerStart + 0.05) * cakeFadeOut;
      const s = Math.max(0.001, p);
      sp.scale.setScalar(s);
      sp.position.y = 0.91 + (1 - p) * 0.45;
    });

    // Subtle camera drift + pointer parallax
    const targetCamX = Math.sin(elapsed * 0.35) * 0.45 + pointerX * 0.55;
    const targetCamY = 3.1 + Math.cos(elapsed * 0.28) * 0.18 - pointerY * 0.25;
    camera.position.x += (targetCamX - camera.position.x) * 0.04;
    camera.position.y += (targetCamY - camera.position.y) * 0.04;
    camera.lookAt(0, 1.15, 0);
  }

  function animate() {
    requestAnimationFrame(animate);
    updateAnimation(clock.getElapsedTime());
    renderer.render(scene, camera);
  }

  animate();

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  });
}