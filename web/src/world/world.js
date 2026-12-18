// Monde : circuit "autoroute allemande en forêt" — longues lignes droites (400+ km/h)
// reliées par de grands virages rapides. Asphalte procédural (grain, fissures, marquages
// usés), glissières métalliques, forêt instanciée sans répétition visible, heure dorée.

import * as THREE from 'three';

const ROAD_HALF_WIDTH = 7;   // chaussée 14 m (2 voies larges)
const SHOULDER = 3;          // accotement bitumé

// Points de contrôle du circuit (boucle fermée, ~11 km) : 2 longues lignes droites,
// de grands sweepers à haute vitesse et un enchaînement d'esses en forêt.
const CONTROL_POINTS = [
  [0, -600], [0, 600], [0, 1800],           // ligne droite principale ~2.4 km
  [30, 2600], [130, 3150], [300, 3480],     // entrée du grand virage
  [560, 3560], [820, 3430], [1010, 3230],
  [1105, 2950], [1125, 2600],               // sortie
  [1060, 2320], [920, 2130], [720, 2060],   // esses rapides
  [520, 2150], [360, 2340], [210, 2460],
  [-90, 2510], [-400, 2460], [-690, 2320],  // grande courbe gauche rapide
  [-895, 2080], [-955, 1720],
  [-910, 1330], [-810, 1030],
  [-620, 830], [-330, 720], [-110, 540], [-60, 220], [-35, -180], [-15, -520],
];

/** Asphalte procédural : grain, fissures, raccords de goudron, marquages usés. */
function makeAsphaltTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512; // x = à travers la route (14 m), y = le long (tuile 18 m)
  const g = c.getContext('2d');

  g.fillStyle = '#3c3c40';
  g.fillRect(0, 0, 256, 512);
  // Grain : bruit de densité variable.
  const img = g.getImageData(0, 0, 256, 512);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 26;
    img.data[i] = clampByte(img.data[i] + n);
    img.data[i + 1] = clampByte(img.data[i + 1] + n);
    img.data[i + 2] = clampByte(img.data[i + 2] + n);
  }
  g.putImageData(img, 0, 0);
  // Fissures et raccords de goudron (traversantes, sombres).
  g.strokeStyle = 'rgba(25,25,28,0.55)';
  for (let i = 0; i < 5; i++) {
    g.lineWidth = Math.random() * 1.6 + 0.4;
    g.beginPath();
    let x = Math.random() * 256, y = Math.random() * 512;
    g.moveTo(x, y);
    for (let s = 0; s < 14; s++) { x += (Math.random() - 0.5) * 30; y += Math.random() * 40; g.lineTo(x, y); }
    g.stroke();
  }
  // Bandes de roulement légèrement plus lisses/brillantes (roughness basse dans le matériau).
  g.fillStyle = 'rgba(255,255,255,0.05)';
  g.fillRect(52, 0, 40, 512);
  g.fillRect(164, 0, 40, 512);
  // Marquages : lignes de rive continues + ligne axiale discontinue, usés (opacité < 1).
  g.fillStyle = 'rgba(216,214,200,0.62)';
  g.fillRect(7, 0, 4, 512);
  g.fillRect(245, 0, 4, 512);
  g.fillStyle = 'rgba(222,218,196,0.55)';
  g.fillRect(124, 20, 7, 250); // tiret ~9 m / 9 m de vide
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const clampByte = (v) => Math.max(0, Math.min(255, v));

/** Herbe/forêt au sol : variations de teinte pour éviter le tapis uniforme. */
function makeGroundTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#4a5a2c';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const shade = 30 + Math.random() * 45;
    g.fillStyle = `rgba(${40 + shade * 0.4}, ${60 + shade}, ${25 + shade * 0.3}, 0.25)`;
    g.beginPath();
    g.arc(Math.random() * 256, Math.random() * 256, Math.random() * 9 + 2, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(60, 60);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Ciel de fin d'après-midi : dégradé chaud + disque solaire bas à l'ouest. */
function makeSky() {
  const geo = new THREE.SphereGeometry(6000, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x5b7db8) },
      midColor: { value: new THREE.Color(0xd8a86a) },
      botColor: { value: new THREE.Color(0xe8c896) },
      sunDir: { value: new THREE.Vector3(-0.93, 0.19, 0.31).normalize() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 topColor, midColor, botColor, sunDir;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y * 2.2 + 0.12, 0.0, 1.0);
        vec3 col = mix(botColor, midColor, smoothstep(0.0, 0.28, h));
        col = mix(col, topColor, smoothstep(0.25, 0.85, h));
        float sun = pow(max(dot(normalize(vDir), sunDir), 0.0), 900.0);
        float halo = pow(max(dot(normalize(vDir), sunDir), 0.0), 24.0);
        col += vec3(1.0, 0.82, 0.55) * sun * 3.2 + vec3(1.0, 0.65, 0.35) * halo * 0.35;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  return new THREE.Mesh(geo, mat);
}

export class World {
  constructor(scene, renderer) {
    this.scene = scene;
    scene.fog = new THREE.FogExp2(0xd9b08c, 0.00135);

    // ------------------------------------------------- Environnement (HDRI-like)
    // Le ciel shader sert de carte d'environnement : PMREM génère une cubemap
    // pré-filtrée qui donne des reflets naturels (peinture vernie, pare-brise,
    // aluminium) sans charger de fichier HDRI externe.
    const sky = makeSky();
    if (renderer) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new THREE.Scene();
      envScene.add(sky);
      scene.environment = pmrem.fromScene(envScene, 0.04).texture;
      pmrem.dispose();
    }
    scene.add(sky);

    // ------------------------------------------------------------ Lumière dorée
    // Soleil bas à l'ouest (élévation ~11°) : ombres longues, chaudes, contrastées.
    this.sun = new THREE.DirectionalLight(0xffb877, 3.0);
    this.sun.castShadow = true;
    // Shadow maps haute résolution : les montants du pare-brise projettent des
    // ombres nettes à l'intérieur du cockpit, et les arbres à l'extérieur.
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 700;
    const s = 90;
    this.sun.shadow.camera.left = -s; this.sun.shadow.camera.right = s;
    this.sun.shadow.camera.top = s; this.sun.shadow.camera.bottom = -s;
    this.sun.shadow.bias = -0.0004;
    scene.add(this.sun, this.sun.target);
    scene.add(new THREE.HemisphereLight(0x8fa3d0, 0x54422a, 0.55));

    // ------------------------------------------------------------------- Sol
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(9000, 9000),
      new THREE.MeshStandardMaterial({ map: makeGroundTexture(), roughness: 1.0, metalness: 0.0 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // ------------------------------------------------------- Route (spline fermée)
    this.curve = new THREE.CatmullRomCurve3(
      CONTROL_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'catmullrom', 0.35
    );
    this.roadPoints = this.curve.getSpacedPoints(2600); // échantillons tous les ~4 m
    this.buildRoadMesh();
    this.buildGuardrails();
    this.buildForest();

    // Recherche du point de route le plus proche : index incrémental (le véhicule
    // ne se téléporte pas, on scanne une fenêtre autour de la dernière position).
    this._lastRoadIndex = 0;
  }

  buildRoadMesh() {
    const pts = this.roadPoints;
    const n = pts.length;
    const positions = new Float32Array(n * 2 * 3);
    const uvs = new Float32Array(n * 2 * 2);
    const indices = [];
    const up = new THREE.Vector3(0, 1, 0);

    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const pNext = pts[(i + 1) % n];
      const tangent = pNext.clone().sub(p).normalize();
      const side = new THREE.Vector3().crossVectors(tangent, up).normalize();
      const w = ROAD_HALF_WIDTH + SHOULDER;

      positions.set([p.x - side.x * w, 0.02, p.z - side.z * w], i * 6);
      positions.set([p.x + side.x * w, 0.02, p.z + side.z * w], i * 6 + 3);
      uvs.set([0, i * 0.018], i * 4);        // tuile asphalte ~18 m le long
      uvs.set([1, i * 0.018], i * 4 + 2);
      indices.push(i * 2, i * 2 + 1, ((i + 1) % n) * 2, i * 2 + 1, ((i + 1) % n) * 2 + 1, ((i + 1) % n) * 2);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: makeAsphaltTexture(),
      roughness: 0.82,          // les bandes de roulement du texte paraissent plus lisses
      metalness: 0.0,
    });
    const road = new THREE.Mesh(geo, mat);
    road.receiveShadow = true;
    this.scene.add(road);
  }

  buildGuardrails() {
    // Glissières métalliques : poteaux + lames, instanciés des deux côtés.
    const pts = this.roadPoints;
    const n = pts.length;
    const step = 6; // un élément tous les ~24 m de samples (4 m) → tous les 6 samples
    const mats = [];

    const postGeo = new THREE.BoxGeometry(0.14, 0.75, 0.14);
    const railGeo = new THREE.BoxGeometry(0.06, 0.32, 24.2);
    const railMat = new THREE.MeshStandardMaterial({ color: 0x9aa2ab, roughness: 0.45, metalness: 0.85 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x6a6f75, roughness: 0.7, metalness: 0.6 });

    const posts = new THREE.InstancedMesh(postGeo, postMat, Math.ceil(n / step) * 2);
    const rails = new THREE.InstancedMesh(railGeo, railMat, Math.ceil(n / step) * 2);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    let idx = 0;

    for (let i = 0; i < n; i += step) {
      const p = pts[i], pNext = pts[(i + 1) % n];
      const tangent = pNext.clone().sub(p).normalize();
      const side = new THREE.Vector3().crossVectors(tangent, up).normalize();
      q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tangent);
      for (const sgn of [-1, 1]) {
        const off = side.clone().multiplyScalar(sgn * (ROAD_HALF_WIDTH + SHOULDER + 1.2));
        const base = new THREE.Vector3(p.x + off.x, 0, p.z + off.z);
        m.compose(new THREE.Vector3(base.x, 0.38, base.z), q, new THREE.Vector3(1, 1, 1));
        posts.setMatrixAt(idx, m);
        m.compose(new THREE.Vector3(base.x, 0.72, base.z), q, new THREE.Vector3(1, 1, 1));
        rails.setMatrixAt(idx, m);
        idx++;
      }
    }
    posts.count = rails.count = idx;
    this.scene.add(posts, rails);
  }

  buildForest() {
    // Forêt dense : sapins (tronc + cône) et feuillus (tronc + sphère aplatie),
    // instanciés, rejetés à moins de 17 m de la route, teintes variées par instance.
    const roadPts = this.roadPoints;
    const trunkGeoA = new THREE.CylinderGeometry(0.28, 0.42, 5, 6);
    trunkGeoA.translate(0, 2.5, 0);
    const coneGeo = new THREE.ConeGeometry(2.6, 11, 7);
    coneGeo.translate(0, 9.5, 0);
    const sphereGeo = new THREE.SphereGeometry(3.4, 8, 6);
    sphereGeo.scale(1, 1.25, 1);
    sphereGeo.translate(0, 7.5, 0);
    const trunkGeoB = new THREE.CylinderGeometry(0.35, 0.55, 4, 6);
    trunkGeoB.translate(0, 2, 0);

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3826, roughness: 0.95 });
    const firMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });

    const COUNT = 2400;
    const trunksA = new THREE.InstancedMesh(trunkGeoA, trunkMat, COUNT);
    const firs = new THREE.InstancedMesh(coneGeo, firMat, COUNT);
    const trunksB = new THREE.InstancedMesh(trunkGeoB, trunkMat, COUNT);
    const leaves = new THREE.InstancedMesh(sphereGeo, leafMat, COUNT);
    trunksA.castShadow = firs.castShadow = trunksB.castShadow = leaves.castShadow = true;

    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
    const col = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    let nA = 0, nB = 0;
    let attempts = 0;

    while (nA + nB < COUNT && attempts < COUNT * 14) {
      attempts++;
      const x = (Math.random() - 0.5) * 5200;
      const z = (Math.random() - 0.5) * 5200 + 1200;
      if (this.distanceToRoad(x, z, -1) < 17) continue; // rien sur/à côté de la chaussée

      pos.set(x, 0, z);
      q.setFromAxisAngle(up, Math.random() * Math.PI * 2);
      const s = 0.7 + Math.random() * 0.9;
      scl.set(s, s * (0.85 + Math.random() * 0.4), s);
      m.compose(pos, q, scl);

      if (Math.random() < 0.6 && nA < COUNT) {
        // Sapin : vert sombre varié.
        trunksA.setMatrixAt(nA, m);
        firs.setMatrixAt(nA, m);
        col.setHSL(0.30 + Math.random() * 0.05, 0.35 + Math.random() * 0.2, 0.10 + Math.random() * 0.08);
        firs.setColorAt(nA, col);
        nA++;
      } else if (nB < COUNT) {
        // Feuillus : verts plus chauds (l'heure dorée les embrase).
        trunksB.setMatrixAt(nB, m);
        leaves.setMatrixAt(nB, m);
        col.setHSL(0.22 + Math.random() * 0.10, 0.42 + Math.random() * 0.2, 0.16 + Math.random() * 0.10);
        leaves.setColorAt(nB, col);
        nB++;
      }
    }
    trunksA.count = nA; firs.count = nA; trunksB.count = nB; leaves.count = nB;
    this.scene.add(trunksA, firs, trunksB, leaves);
  }

  /** Distance à la route (recherche incrémentale ou exhaustive si last=-1). */
  distanceToRoad(x, z, lastIndex) {
    const pts = this.roadPoints;
    const n = pts.length;
    let best = Infinity, bestIdx = 0;
    if (lastIndex < 0) {
      for (let i = 0; i < n; i += 3) {
        const d = (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2;
        if (d < best) { best = d; bestIdx = i; }
      }
    } else {
      for (let k = -60; k <= 60; k++) {
        const i = (lastIndex + k + n) % n;
        const d = (pts[i].x - x) ** 2 + (pts[i].z - z) ** 2;
        if (d < best) { best = d; bestIdx = i; }
      }
    }
    return { dist: Math.sqrt(best), index: bestIdx };
  }

  /** Adhérence du sol sous le véhicule : 1 sur la route, dégradé sur l'accotement, herbe au-delà. */
  surfaceGripAt(x, z) {
    const { dist, index } = this.distanceToRoad(x, z, this._lastRoadIndex);
    this._lastRoadIndex = index;
    if (dist < ROAD_HALF_WIDTH + 1.0) return 1.0;          // chaussée
    if (dist < ROAD_HALF_WIDTH + SHOULDER) return 0.85;    // accotement bitumé
    if (dist < ROAD_HALF_WIDTH + SHOULDER + 1.5) return 0.6; // bord de herbe
    return 0.45;                                           // pleine herbe / forêt
  }

  /** Suit la voiture : le frustum d'ombre reste resserré autour du véhicule (qualité). */
  updateShadow(x, z) {
    this.sun.position.set(x - 550, 130, z + 180);
    this.sun.target.position.set(x, 0, z);
  }
}
