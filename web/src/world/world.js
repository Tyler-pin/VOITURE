// Monde : circuit "route de montagne en plein jour" — longues lignes droites (400+ km/h)
// reliées par de grands virages rapides, terrain 3D vallonné (bruit fractal), montagnes
// en arrière-plan, végétation réaliste instanciée (feuillus, buissons, herbes hautes,
// rochers), asphalte procédural détaillé, glissières métalliques, panneaux de virage.
//
// Performance 60 FPS : tout est instancié (InstancedMesh), le ciel est un shader (nuages
// fBm animés), les ombres sont resserrées autour du véhicule (2048²), la construction est
// découpée en étapes asynchrones pour alimenter l'écran de chargement.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ROAD_HALF_WIDTH = 7;   // chaussée 14 m (2 voies larges)
const SHOULDER = 3;          // accotement bitumé
const FLAT_RADIUS = 13;      // sol plat autour de la route (m)
const HILL_RADIUS = 180;     // les collines prennent toute leur hauteur au-delà
const RAIL_LIMIT = ROAD_HALF_WIDTH + SHOULDER + 1.1; // limite glissières (collision)
const LAKE = { x: -1500, z: 2800, r: 380 };          // lac réfléchissant (zone nature)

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

// ---------------------------------------------------------------- Utilitaires bruit
/** Bruit de valeur 2D déterministe (hash sinusoïdal), interpolation douce. */
function valueNoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const h = (ix, iy) => {
    const s = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return h(xi, yi) * (1 - u) * (1 - v) + h(xi + 1, yi) * u * (1 - v)
       + h(xi, yi + 1) * (1 - u) * v + h(xi + 1, yi + 1) * u * v;
}

/** Bruit fractal (fBm) 4 octaves — relief naturel sans répétition visible. */
function fbm(x, y) {
  let sum = 0, amp = 0.5, freq = 1;
  for (let i = 0; i < 4; i++) {
    sum += amp * valueNoise(x * freq, y * freq);
    freq *= 2.03; amp *= 0.5;
  }
  return sum / 0.9375; // normalisé ~[0,1]
}

const smoothstep = (a, b, t) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
};
const clampByte = (v) => Math.max(0, Math.min(255, v));

// ------------------------------------------------------------- Textures procédurales
/** Asphalte : grain, fissures, raccords de goudron, marquages usés + bump. */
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
  return { map: tex, bump: tex }; // la même toile sert de bump (grain 3D de l'asphalte)
}

/** Sol naturel : mosaïque herbe/terre/gravier (multipliée par les couleurs de sommets). */
function makeGroundTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#5d6b38';
  g.fillRect(0, 0, 512, 512);
  // Plaques de terre ocre et de gravier clair.
  for (let i = 0; i < 240; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, r = Math.random() * 46 + 8;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    const dirt = Math.random() < 0.5;
    grad.addColorStop(0, dirt ? 'rgba(122,96,58,0.5)' : 'rgba(146,142,120,0.4)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  // Brins : fines touches verticales claires/sombres (texture d'herbe).
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 512, y = Math.random() * 512;
    const l = 30 + Math.random() * 40;
    g.strokeStyle = Math.random() < 0.5
      ? `rgba(${60 + l * 0.4},${86 + l},${34 + l * 0.3},0.45)`
      : `rgba(${40 + l * 0.3},${58 + l * 0.7},${24 + l * 0.2},0.45)`;
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 4, y - 4 - Math.random() * 5); g.stroke();
  }
  // Petits cailloux.
  for (let i = 0; i < 500; i++) {
    g.fillStyle = `rgba(${150 + Math.random() * 60},${145 + Math.random() * 55},${130 + Math.random() * 50},0.5)`;
    g.beginPath();
    g.arc(Math.random() * 512, Math.random() * 512, Math.random() * 2.2 + 0.5, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(140, 140);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Brins d'herbe hautes (plan croisé, alphaTest) pour les bas-côtés. */
function makeGrassBladeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 128, 128);
  for (let i = 0; i < 26; i++) {
    const x = 8 + Math.random() * 112;
    const h = 60 + Math.random() * 58;
    const bend = (Math.random() - 0.5) * 34;
    const shade = 70 + Math.random() * 70;
    g.strokeStyle = `rgba(${46 + shade * 0.35},${92 + shade * 0.7},${30 + shade * 0.25},0.95)`;
    g.lineWidth = 2 + Math.random() * 2;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x, 128);
    g.quadraticCurveTo(x + bend * 0.4, 128 - h * 0.55, x + bend, 128 - h);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Chevron de virage (panneau rouge/blanc) + panneaux de limitation. */
function makeSignTexture(type) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 192;
  const g = c.getContext('2d');
  if (type === 'chevron') {
    g.fillStyle = '#1c1e22'; g.fillRect(0, 0, 256, 192);
    g.fillStyle = '#e8e6e0'; g.fillRect(10, 10, 236, 172);
    g.fillStyle = '#c8322b';
    g.beginPath();
    g.moveTo(40, 26); g.lineTo(140, 96); g.lineTo(40, 166); g.lineTo(96, 166);
    g.lineTo(196, 96); g.lineTo(96, 26); g.closePath(); g.fill();
  } else {
    // Panneau rond de limitation (350 — route de test).
    g.clearRect(0, 0, 256, 192);
    g.fillStyle = '#e8e6e0';
    g.beginPath(); g.arc(128, 96, 88, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#c8322b'; g.lineWidth = 22;
    g.beginPath(); g.arc(128, 96, 76, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#16181c'; g.font = 'bold 74px "Segoe UI", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('350', 128, 100);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Ciel physique de plein jour : dégradé Rayleigh simplifié + soleil haut + nuages fBm. */
function makeSky() {
  const geo = new THREE.SphereGeometry(6000, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      sunDir: { value: new THREE.Vector3(-0.42, 0.78, 0.32).normalize() }, // soleil haut, ouest
    },
    vertexShader: `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 sunDir;
      uniform float uTime;
      varying vec3 vDir;

      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){
        vec2 i = floor(p), f = fract(p);
        vec2 u = f*f*(3.0-2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1.,0.)), u.x), mix(hash(i+vec2(0.,1.)), hash(i+vec2(1.,1.)), u.x), u.y);
      }
      float fbm(vec2 p){
        float s = 0.0, a = 0.5;
        for(int i=0;i<5;i++){ s += a*noise(p); p *= 2.13; a *= 0.5; }
        return s;
      }

      void main() {
        vec3 dir = normalize(vDir);
        float h = clamp(dir.y, -0.05, 1.0);
        // Dégradé atmosphérique : zénith bleu profond → horizon laiteux.
        vec3 zenith = vec3(0.16, 0.36, 0.72);
        vec3 horizon = vec3(0.78, 0.86, 0.94);
        vec3 col = mix(horizon, zenith, pow(smoothstep(0.0, 0.65, h), 0.78));
        // Halo chaud autour du soleil.
        float sunDot = max(dot(dir, sunDir), 0.0);
        col += vec3(1.0, 0.92, 0.78) * pow(sunDot, 8.0) * 0.22;
        col += vec3(1.0, 0.97, 0.9) * pow(sunDot, 350.0) * 1.6;   // disque + bloom
        col += vec3(1.0) * pow(sunDot, 2200.0) * 4.0;

        // Nuages : projection planaire du fBm, dérive lente avec le temps.
        if (dir.y > 0.015) {
          vec2 uv = dir.xz / (dir.y + 0.18) * 1.35;
          float drift = uTime * 0.006;
          float n = fbm(uv * 1.7 + vec2(drift, drift * 0.6));
          n = fbm(uv * 1.7 + n * 0.55 + vec2(drift, 0.0)); // domaine distordu = volutes
          float cover = smoothstep(0.52, 0.78, n);
          float edge = smoothstep(0.0, 0.12, dir.y);      // fondu vers l'horizon
          vec3 cloudCol = mix(vec3(0.82, 0.85, 0.9), vec3(1.0, 0.99, 0.97), smoothstep(0.5, 0.9, n));
          // Les nuages près du soleil sont embrasés.
          cloudCol += vec3(1.0, 0.85, 0.6) * pow(sunDot, 3.0) * 0.25;
          col = mix(col, cloudCol, cover * edge * 0.92);
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  return new THREE.Mesh(geo, mat);
}

export class World {
  constructor(scene, renderer) {
    this.scene = scene;
    scene.fog = new THREE.FogExp2(0xcfe0ee, 0.00072); // brume de chaleur bleutée, légère

    // ------------------------------------------------- Environnement (HDRI-like)
    // Le ciel shader sert de carte d'environnement : PMREM génère une cubemap
    // pré-filtrée qui donne des reflets naturels (peinture vernie, pare-brise,
    // aluminium) sans charger de fichier HDRI externe.
    this.sky = makeSky();
    if (renderer) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new THREE.Scene();
      envScene.add(this.sky);
      scene.environment = pmrem.fromScene(envScene, 0.03).texture;
      pmrem.dispose();
    }
    scene.add(this.sky);

    // ------------------------------------------------------------ Lumière du jour
    // Soleil haut (élévation ~51°) : lumière blanche généreuse, ombres nettes mais douces.
    this.sunDir = new THREE.Vector3(-0.42, 0.78, 0.32).normalize();
    this.sun = new THREE.DirectionalLight(0xfff3e2, 2.9);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 800;
    const s = 120;
    this.sun.shadow.camera.left = -s; this.sun.shadow.camera.right = s;
    this.sun.shadow.camera.top = s; this.sun.shadow.camera.bottom = -s;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    scene.add(this.sun, this.sun.target);
    scene.add(new THREE.HemisphereLight(0xbcd6ff, 0x5a6a44, 0.75));

    // Route (spline fermée) — la géométrie lourde est construite dans build().
    this.curve = new THREE.CatmullRomCurve3(
      CONTROL_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'catmullrom', 0.35
    );
    this.roadPoints = this.curve.getSpacedPoints(2600); // échantillons tous les ~4 m
    this._roadCoarse = this.roadPoints.filter((_, i) => i % 8 === 0); // distance rapide
    this.segLen = this.curve.getLength() / this.roadPoints.length;    // m par échantillon
    this.trafficLights = [];       // feux tricolores de la zone urbaine
    this.clock = 0;                // horloge du cycle des feux

    // Recherche du point de route le plus proche : index incrémental (le véhicule
    // ne se téléporte pas, on scanne une fenêtre autour de la dernière position).
    this._lastRoadIndex = 0;
  }

  /** Construction découpée en étapes asynchrones (progression 0→1 pour le chargement). */
  async build(onProgress = () => {}) {
    const step = async (p, label, fn) => {
      onProgress(p, label);
      await new Promise((r) => setTimeout(r, 0)); // laisse le navigateur peindre la barre
      fn();
    };

    await step(0.08, 'Revêtement de la piste', () => this.buildRoadMesh());
    await step(0.2, 'Sculpture du terrain et du lac', () => { this.buildTerrain(); this.buildLake(); });
    await step(0.3, 'Glissières et signalisation', () => { this.buildGuardrails(); this.buildSigns(); });
    await step(0.44, 'Construction de la ville', () => this.buildCity());
    await step(0.6, 'Plantation de la forêt', () => this.buildVegetation());
    await step(0.74, 'Herbes hautes et rochers', () => { this.buildGrass(); this.buildRocks(); });
    onProgress(0.8, 'Derniers réglages du circuit');
  }

  // ------------------------------------------------------------------- Terrain
  /** Altitude du sol naturel : plat au bord de la route, collines puis montagnes.
   *  Le lac (zone nature) creuse un bassin : le plan d'eau est posé à y = 0. */
  terrainHeight(x, z, distToRoad) {
    const t = smoothstep(FLAT_RADIUS, HILL_RADIUS, distToRoad);
    let h = (fbm(x * 0.0016 + 3.7, z * 0.0016 + 1.2) - 0.5) * 52 * t;     // collines
    h += (fbm(x * 0.006 + 9.1, z * 0.006 + 4.4) - 0.5) * 7 * t;           // relief moyen
    const m = smoothstep(650, 2500, distToRoad);                          // montagnes lointaines
    h += m * Math.pow(fbm(x * 0.00042 + 13.3, z * 0.00042 + 7.7), 1.5) * 620;
    const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
    if (dl < LAKE.r + 120) {
      const shore = 1 - smoothstep(LAKE.r - 20, LAKE.r + 110, dl);        // 1 au centre → 0 au-delà
      h = h * (1 - shore) + (-3.2) * shore;
    }
    return h;
  }

  /** Le point est-il dans le plan d'eau (interdit à la végétation) ? */
  inLake(x, z, margin = 15) {
    return Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + margin;
  }

  buildTerrain() {
    const SIZE = 7000, SEG = 190;
    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    // Passe 1 : altitude (distance à la route → aplatissement local).
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const d = this._coarseRoadDistance(x, z);
      pos.setY(i, this.terrainHeight(x, z, d));
    }
    geo.computeVertexNormals();

    // Passe 2 : couleurs de sommets — herbe, roche sur les pentes, neige en altitude.
    const nrm = geo.attributes.normal;
    const grass = new THREE.Color(0x66793f), grassDry = new THREE.Color(0x7d8a4c);
    const rock = new THREE.Color(0x8a8478), rockDark = new THREE.Color(0x6b665c);
    const snow = new THREE.Color(0xe9edf2);
    const sand = new THREE.Color(0xc9b98c); // rives du lac
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const n = fbm(x * 0.004 + 21, z * 0.004 + 8);
      tmp.copy(grass).lerp(grassDry, n);
      const slope = 1 - nrm.getY(i);                 // 0 plat → ~1 falaise
      if (slope > 0.24) tmp.lerp(rock, Math.min(1, (slope - 0.24) * 3.2));
      if (slope > 0.45) tmp.lerp(rockDark, Math.min(1, (slope - 0.45) * 2.5));
      if (y > 230) tmp.lerp(snow, smoothstep(230, 330, y + n * 40));
      // Sable sur les rives du lac.
      const dl = Math.hypot(x - LAKE.x, z - LAKE.z);
      if (dl < LAKE.r + 60) tmp.lerp(sand, 1 - smoothstep(LAKE.r - 15, LAKE.r + 55, dl));
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.MeshStandardMaterial({
      map: makeGroundTexture(),
      vertexColors: true,
      roughness: 0.96, metalness: 0.0,
    });
    const ground = new THREE.Mesh(geo, mat);
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  /** Distance rapide à la route (points échantillonnés tous les ~32 m). */
  _coarseRoadDistance(x, z) {
    let best = Infinity;
    const pts = this._roadCoarse;
    for (let i = 0; i < pts.length; i++) {
      const dx = pts[i].x - x, dz = pts[i].z - z;
      const d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

  // --------------------------------------------------------------------- Route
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

    const { map, bump } = makeAsphaltTexture();
    const mat = new THREE.MeshStandardMaterial({
      map,
      bumpMap: bump, bumpScale: 0.12,       // grain 3D haute définition
      roughness: 0.82, metalness: 0.0,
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

  /** Panneaux : chevrons automatiques dans les virages serrés + limitations. */
  buildSigns() {
    const pts = this.roadPoints;
    const n = pts.length;
    const up = new THREE.Vector3(0, 1, 0);
    const chevrons = [];
    let lastSign = -999;

    for (let i = 0; i < n; i += 4) {
      const p = pts[i], pA = pts[(i + 6) % n], pB = pts[(i + 12) % n];
      const t1 = pA.clone().sub(p).setY(0).normalize();
      const t2 = pB.clone().sub(pA).setY(0).normalize();
      const angle = t1.angleTo(t2);
      if (angle < 0.16 || i - lastSign < 70) continue; // virage net + espacement minimal
      const cross = t1.x * t2.z - t1.z * t2.x;
      const side = new THREE.Vector3().crossVectors(t1, up).normalize();
      const sgn = cross > 0 ? -1 : 1;                   // extérieur du virage
      lastSign = i;
      chevrons.push({
        x: p.x + side.x * sgn * (ROAD_HALF_WIDTH + SHOULDER + 2.4),
        z: p.z + side.z * sgn * (ROAD_HALF_WIDTH + SHOULDER + 2.4),
        yaw: Math.atan2(-t1.x, -t1.z),                  // face au trafic entrant
      });
      if (chevrons.length >= 40) break;
    }

    // Poteaux + panneaux chevrons instanciés.
    const poleGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.2, 8);
    poleGeo.translate(0, 1.1, 0);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x8a8f94, roughness: 0.5, metalness: 0.7 });
    const panelGeo = new THREE.BoxGeometry(1.1, 0.8, 0.06);
    panelGeo.translate(0, 2.35, 0);
    const panelMat = new THREE.MeshStandardMaterial({ map: makeSignTexture('chevron'), roughness: 0.55 });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, chevrons.length);
    const panels = new THREE.InstancedMesh(panelGeo, panelMat, chevrons.length);
    poles.castShadow = panels.castShadow = true;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    chevrons.forEach((c, i) => {
      q.setFromAxisAngle(up, c.yaw);
      m.compose(new THREE.Vector3(c.x, 0, c.z), q, one);
      poles.setMatrixAt(i, m);
      panels.setMatrixAt(i, m);
    });
    this.scene.add(poles, panels);

    // Quelques panneaux de limitation près de la ligne droite de départ.
    const limitMat = new THREE.MeshStandardMaterial({ map: makeSignTexture('limit'), roughness: 0.55, transparent: true });
    for (const i of [80, 2400]) {
      const p = pts[i], pNext = pts[i + 1];
      const tangent = pNext.clone().sub(p).normalize();
      const side = new THREE.Vector3().crossVectors(tangent, up).normalize();
      const g = new THREE.Group();
      const pole = new THREE.Mesh(poleGeo, poleMat);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.68, 0.05), limitMat);
      panel.position.y = 2.25;
      panel.castShadow = true;
      g.add(pole, panel);
      g.position.set(p.x - side.x * (ROAD_HALF_WIDTH + SHOULDER + 1.6), 0, p.z - side.z * (ROAD_HALF_WIDTH + SHOULDER + 1.6));
      g.rotation.y = Math.atan2(-tangent.x, -tangent.z);
      this.scene.add(g);
    }
  }

  // ---------------------------------------------------------------- Végétation
  /** Géométrie d'un feuillu réaliste : tronc effilé + houppier en 4 touffes déformées. */
  _makeLeafyTree() {
    const blobs = [
      [0, 4.9, 0, 2.35], [1.35, 4.0, 0.45, 1.75], [-1.25, 4.1, -0.35, 1.65], [0.15, 5.9, -0.3, 1.5],
    ];
    const parts = blobs.map(([x, y, z, r]) => {
      const g = new THREE.IcosahedronGeometry(r, 1);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const s = 1 + (Math.random() - 0.5) * 0.36;   // bordure irrégulière du feuillage
        p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s);
      }
      g.translate(x, y, z);
      g.computeVertexNormals();
      return g;
    });
    return mergeGeometries(parts);
  }

  buildVegetation() {
    const roadPts = this.roadPoints;
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.4, 3.6, 7);
    trunkGeo.translate(0, 1.8, 0);
    const canopyGeo = this._makeLeafyTree();

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.95 });
    const canopyMat = new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true });

    const COUNT = 950;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, COUNT);
    const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, COUNT);
    trunks.castShadow = canopies.castShadow = true;
    canopies.receiveShadow = true;

    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
    const col = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    let placed = 0, attempts = 0;

    while (placed < COUNT && attempts < COUNT * 16) {
      attempts++;
      const x = (Math.random() - 0.5) * 5400 + 90;
      const z = (Math.random() - 0.5) * 5400 + 1500;
      const d = this._coarseRoadDistance(x, z);
      if (d < 17 || this.inLake(x, z)) continue;    // rien sur la route ni dans le lac
      const y = this.terrainHeight(x, z, d);

      pos.set(x, y, z);
      q.setFromAxisAngle(up, Math.random() * Math.PI * 2);
      const s = 0.75 + Math.random() * 1.05;
      scl.set(s, s * (0.85 + Math.random() * 0.5), s);
      m.compose(pos, q, scl);

      trunks.setMatrixAt(placed, m);
      canopies.setMatrixAt(placed, m);
      // Feuillus : verts variés, du vert franc à l'olive (plein jour méditerranéen).
      col.setHSL(0.24 + Math.random() * 0.09, 0.38 + Math.random() * 0.22, 0.20 + Math.random() * 0.10);
      canopies.setColorAt(placed, col);
      placed++;
    }
    trunks.count = canopies.count = placed;
    this.scene.add(trunks, canopies);

    // Buissons : touffes basses au ras du sol, très nombreuses au bord de la route.
    const bushGeo = new THREE.IcosahedronGeometry(1.0, 2);
    const bp = bushGeo.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const s = 1 + (Math.random() - 0.5) * 0.45;
      bp.setXYZ(i, bp.getX(i) * s, bp.getY(i) * Math.max(0.55, s), bp.getZ(i) * s);
    }
    bushGeo.translate(0, 0.55, 0);
    bushGeo.computeVertexNormals();
    const bushMat = new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true });
    const BUSHES = 1300;
    const bushes = new THREE.InstancedMesh(bushGeo, bushMat, BUSHES);
    bushes.castShadow = true;
    let nb = 0; attempts = 0;
    while (nb < BUSHES && attempts < BUSHES * 12) {
      attempts++;
      const x = (Math.random() - 0.5) * 5400 + 90;
      const z = (Math.random() - 0.5) * 5400 + 1500;
      const d = this._coarseRoadDistance(x, z);
      if (d < 11 || this.inLake(x, z)) continue;
      pos.set(x, this.terrainHeight(x, z, d), z);
      q.setFromAxisAngle(up, Math.random() * Math.PI * 2);
      const s = 0.5 + Math.random() * 1.3;
      scl.set(s * 1.25, s, s * 1.25);
      m.compose(pos, q, scl);
      bushes.setMatrixAt(nb, m);
      col.setHSL(0.22 + Math.random() * 0.1, 0.32 + Math.random() * 0.2, 0.22 + Math.random() * 0.1);
      bushes.setColorAt(nb, col);
      nb++;
    }
    bushes.count = nb;
    this.scene.add(bushes);
  }

  /** Herbes hautes (plans croisés alphaTest) serrées le long des bas-côtés. */
  buildGrass() {
    const bladeGeoA = new THREE.PlaneGeometry(1.0, 0.8);
    bladeGeoA.translate(0, 0.4, 0);
    const bladeGeoB = bladeGeoA.clone();
    bladeGeoB.rotateY(Math.PI / 2);
    const tuftGeo = mergeGeometries([bladeGeoA, bladeGeoB]);
    const tuftMat = new THREE.MeshStandardMaterial({
      map: makeGrassBladeTexture(),
      alphaTest: 0.45, side: THREE.DoubleSide,
      roughness: 0.95, metalness: 0.0,
    });

    const COUNT = 3200;
    const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, COUNT);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
    const col = new THREE.Color();
    let placed = 0, attempts = 0;
    const pts = this.roadPoints;

    // Serrées le long de la route : on tire un échantillon de route + un offset latéral.
    while (placed < COUNT && attempts < COUNT * 6) {
      attempts++;
      const i = (Math.random() * pts.length) | 0;
      const p = pts[i], pNext = pts[(i + 1) % pts.length];
      const tangent = pNext.clone().sub(p).normalize();
      const side = new THREE.Vector3(-tangent.z, 0, tangent.x);
      const off = (Math.random() < 0.5 ? -1 : 1) * (10.5 + Math.random() * 14);
      const x = p.x + side.x * off, z = p.z + side.z * off;
      const d = this._coarseRoadDistance(x, z);
      if (d < 10.5 || this.inLake(x, z, 25)) continue;
      pos.set(x, this.terrainHeight(x, z, d), z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI * 2);
      const s = 0.7 + Math.random() * 0.9;
      scl.set(s, s * (0.8 + Math.random() * 0.7), s);
      m.compose(pos, q, scl);
      tufts.setMatrixAt(placed, m);
      col.setHSL(0.23 + Math.random() * 0.07, 0.4 + Math.random() * 0.2, 0.3 + Math.random() * 0.12);
      tufts.setColorAt(placed, col);
      placed++;
    }
    tufts.count = placed;
    this.scene.add(tufts);
  }

  /** Rochers : blocs rocheux anguleux, gros blocs en pied de falaise près de la route. */
  buildRocks() {
    const rockGeo = new THREE.IcosahedronGeometry(1, 1);
    const rp = rockGeo.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const s = 0.75 + Math.random() * 0.55;
      rp.setXYZ(i, rp.getX(i) * s, rp.getY(i) * s * 0.8, rp.getZ(i) * s);
    }
    rockGeo.computeVertexNormals();
    const rockMat = new THREE.MeshStandardMaterial({ roughness: 0.94, flatShading: true });

    const COUNT = 420;
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, COUNT);
    rocks.castShadow = rocks.receiveShadow = true;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
    const col = new THREE.Color();
    let placed = 0, attempts = 0;

    while (placed < COUNT && attempts < COUNT * 10) {
      attempts++;
      let x, z, targetDist;
      if (placed < 90) {
        // Gros blocs près des bas-côtés (pied de colline/falaise).
        const pts = this.roadPoints;
        const i = (Math.random() * pts.length) | 0;
        const p = pts[i], pNext = pts[(i + 1) % pts.length];
        const tangent = pNext.clone().sub(p).normalize();
        const side = new THREE.Vector3(-tangent.z, 0, tangent.x);
        const off = (Math.random() < 0.5 ? -1 : 1) * (13 + Math.random() * 10);
        x = p.x + side.x * off; z = p.z + side.z * off;
        targetDist = 14;
      } else {
        x = (Math.random() - 0.5) * 5400 + 90;
        z = (Math.random() - 0.5) * 5400 + 1500;
        targetDist = -1;
      }
      const d = this._coarseRoadDistance(x, z);
      if (d < 12.5 || this.inLake(x, z, 25)) continue;
      pos.set(x, this.terrainHeight(x, z, d) - 0.15 * (placed >= 90 ? 1 : 0), z);
      q.setFromEuler(new THREE.Euler(
        (Math.random() - 0.5) * 0.5, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.5
      ));
      const s = placed < 90 ? 1.6 + Math.random() * 3.2 : 0.5 + Math.random() * 2.4;
      scl.set(s, s * (0.7 + Math.random() * 0.5), s);
      m.compose(pos, q, scl);
      rocks.setMatrixAt(placed, m);
      col.setHSL(0.09, 0.06 + Math.random() * 0.06, 0.36 + Math.random() * 0.14);
      rocks.setColorAt(placed, col);
      placed++;
    }
    rocks.count = placed;
    this.scene.add(rocks);
  }

  // ----------------------------------------------------------------- Zone urbaine
  /** Textures procédurales des immeubles : façade + grille de vitres (albedo, émissif). */
  makeBuildingTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    const e = document.createElement('canvas'); // émissif : quelques bureaux allumés
    e.width = e.height = 256;
    const eg = e.getContext('2d');
    eg.fillStyle = '#000';
    eg.fillRect(0, 0, 256, 256);

    g.fillStyle = '#9aa2ac';
    g.fillRect(0, 0, 256, 256);
    // Léger bruit de béton sur la façade.
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = `rgba(${Math.random() > 0.5 ? 255 : 0},${Math.random() > 0.5 ? 255 : 0},255,0.03)`;
      g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
    }
    // Grille de fenêtres vitrées (4 étages × 5 travées par tuile).
    const cw = 256 / 5, ch = 256 / 4;
    for (let fy = 0; fy < 4; fy++) {
      for (let fx = 0; fx < 5; fx++) {
        const x = fx * cw + 7, y = fy * ch + 9, w = cw - 14, h = ch - 16;
        const shade = 30 + Math.random() * 26;
        g.fillStyle = `rgb(${shade * 0.7},${shade * 0.85},${shade + 14})`;
        g.fillRect(x, y, w, h);
        // Reflet de ciel diagonal sur le vitrage.
        g.fillStyle = 'rgba(190,215,240,0.30)';
        g.beginPath();
        g.moveTo(x, y + h); g.lineTo(x + w * 0.5, y); g.lineTo(x + w, y); g.lineTo(x + w * 0.4, y + h);
        g.closePath(); g.fill();
        if (Math.random() < 0.10) { // bureau allumé (émissif)
          eg.fillStyle = `rgba(255,${190 + Math.random() * 50},${120 + Math.random() * 60},1)`;
          eg.fillRect(x, y, w, h);
        }
      }
    }
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const emissiveMap = new THREE.CanvasTexture(e);
    emissiveMap.colorSpace = THREE.SRGBColorSpace;
    return { map, emissiveMap };
  }

  /** Trottoir : dalles de béton avec joints. */
  makeSidewalkTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#a8a49c';
    g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 700; i++) {
      g.fillStyle = `rgba(${Math.random() > 0.5 ? '255,255,255' : '40,40,40'},0.05)`;
      g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
    }
    g.strokeStyle = 'rgba(60,58,54,0.5)';
    g.lineWidth = 2;
    for (let i = 0; i <= 128; i += 32) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(128, i); g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  /** Zone urbaine le long de la grande ligne droite : immeubles vitrés, trottoirs,
   *  lampadaires, feux tricolores aux entrées de ville. */
  buildCity() {
    const pts = this.roadPoints;
    const n = pts.length;
    // La ville occupe la grande ligne droite (x ≈ 0, de z=-450 à z=1750).
    let iStart = -1, iEnd = -1;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      if (Math.abs(p.x) < 30 && p.z > -450 && p.z < 1750) {
        if (iStart < 0) iStart = i;
        iEnd = i;
      }
    }
    if (iStart < 0) return;
    this.cityRange = [iStart, iEnd];

    // ------------------------------------------------------------ Immeubles
    const { map, emissiveMap } = this.makeBuildingTexture();
    const bMat = new THREE.MeshStandardMaterial({
      map, emissiveMap, emissive: 0xffddaa, emissiveIntensity: 0.55,
      roughness: 0.4, metalness: 0.25, envMapIntensity: 1.1,
    });
    const bGeo = new THREE.BoxGeometry(1, 1, 1);
    bGeo.translate(0, 0.5, 0); // base au sol
    const slots = [];
    for (let i = iStart + 8; i < iEnd - 4; i += 7) {
      for (const sgn of [-1, 1]) {
        if (Math.random() < 0.22) continue; // trous : parcs, parkings, variété
        slots.push({ i, sgn });
      }
    }
    const buildings = new THREE.InstancedMesh(bGeo, bMat, slots.length);
    buildings.castShadow = buildings.receiveShadow = true;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();
    slots.forEach((s, k) => {
      const p = pts[s.i], pNext = pts[(s.i + 1) % n];
      const tangent = pNext.clone().sub(p).normalize();
      const side = new THREE.Vector3().crossVectors(tangent, up).normalize().multiplyScalar(s.sgn);
      const lateral = 21 + Math.random() * 14;
      const h = 9 + Math.random() * Math.random() * 34;   // 9 → 43 m, majorité basses
      const w = 8 + Math.random() * 8, d = 8 + Math.random() * 7;
      const x = p.x + side.x * lateral, z = p.z + side.z * lateral;
      q.setFromAxisAngle(up, Math.atan2(tangent.x, tangent.z) + (Math.random() - 0.5) * 0.2);
      m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(w, h, d));
      buildings.setMatrixAt(k, m);
      col.setHSL(0.07 + Math.random() * 0.08, 0.06 + Math.random() * 0.06, 0.62 + Math.random() * 0.18);
      buildings.setColorAt(k, col);
    });
    this.scene.add(buildings);

    // ------------------------------------------------------------ Trottoirs
    const swTex = this.makeSidewalkTexture();
    swTex.repeat.set(1, 6);
    const swGeo = new THREE.BoxGeometry(4.6, 0.18, 21);
    swGeo.translate(0, 0.09, 0);
    const swMat = new THREE.MeshStandardMaterial({ map: swTex, roughness: 0.9 });
    const swCount = Math.ceil((iEnd - iStart) / 5) * 2;
    const sidewalks = new THREE.InstancedMesh(swGeo, swMat, swCount);
    sidewalks.receiveShadow = true;
    let si = 0;
    for (let i = iStart; i < iEnd && si < swCount - 1; i += 5) {
      const p = pts[i], pNext = pts[(i + 1) % n];
      const tangent = pNext.clone().sub(p).normalize();
      const side = new THREE.Vector3().crossVectors(tangent, up).normalize();
      q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tangent);
      for (const sgn of [-1, 1]) {
        const off = side.clone().multiplyScalar(sgn * 14.3);
        m.compose(new THREE.Vector3(p.x + off.x, 0, p.z + off.z), q, new THREE.Vector3(1, 1, 1));
        sidewalks.setMatrixAt(si++, m);
      }
    }
    sidewalks.count = si;
    this.scene.add(sidewalks);

    // ------------------------------------------------------------ Lampadaires
    const poleGeo = new THREE.CylinderGeometry(0.07, 0.1, 6.2, 8);
    poleGeo.translate(0, 3.1, 0);
    const armGeo = new THREE.BoxGeometry(0.08, 0.08, 2.2);
    armGeo.translate(0, 6.1, -1.0);
    const lampGeo = new THREE.BoxGeometry(0.5, 0.12, 0.9);
    lampGeo.translate(0, 6.02, -2.0);
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0x2a2d31, emissive: 0xfff2cc, emissiveIntensity: 1.4, roughness: 0.5,
    });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x4a4f55, roughness: 0.6, metalness: 0.7 });
    const lampCount = Math.ceil((iEnd - iStart) / 10);
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampCount);
    const arms = new THREE.InstancedMesh(armGeo, poleMat, lampCount);
    const lamps = new THREE.InstancedMesh(lampGeo, lampMat, lampCount);
    poles.castShadow = true;
    let li = 0;
    for (let i = iStart + 3; i < iEnd && li < lampCount; i += 10, li++) {
      const p = pts[i], pNext = pts[(i + 1) % n];
      const tangent = pNext.clone().sub(p).normalize();
      const side = new THREE.Vector3().crossVectors(tangent, up).normalize();
      const sgn = li % 2 === 0 ? -1 : 1; // en quinconce
      const off = side.clone().multiplyScalar(sgn * 12.6);
      q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tangent);
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), sgn * Math.PI));
      const base = new THREE.Vector3(p.x + off.x, 0, p.z + off.z);
      m.compose(base, q, new THREE.Vector3(1, 1, 1));
      poles.setMatrixAt(li, m); arms.setMatrixAt(li, m); lamps.setMatrixAt(li, m);
    }
    poles.count = arms.count = lamps.count = li;
    this.scene.add(poles, arms, lamps);

    // ------------------------------------------------------------ Feux tricolores
    // Une intersection "d'entrée de ville" à chaque extrémité de la zone urbaine.
    this._buildTrafficLight(iStart + 26);
    this._buildTrafficLight(iEnd - 26);
  }

  /** Un feu tricolore complet : poteau, bras au-dessus de la voie, 3 lampes. */
  _buildTrafficLight(index) {
    const pts = this.roadPoints;
    const n = pts.length;
    const p = pts[index], pNext = pts[(index + 1) % n];
    const tangent = pNext.clone().sub(p).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const side = new THREE.Vector3().crossVectors(tangent, up).normalize(); // droite
    const yaw = Math.atan2(tangent.x, tangent.z);

    const g = new THREE.Group();
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3c4147, roughness: 0.55, metalness: 0.7 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 5.6, 8), poleMat);
    pole.position.y = 2.8;
    pole.castShadow = true;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 7.5), poleMat);
    arm.position.set(0, 5.5, -3.4); // s'étend au-dessus de la voie
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.4, 0.35), poleMat);
    housing.position.set(0, 5.0, -6.4);
    g.add(pole, arm, housing);

    // 3 lampes (rouge, orange, vert) visibles depuis la route.
    const mkLamp = (color, y) => {
      const mat = new THREE.MeshStandardMaterial({
        color, emissive: color, emissiveIntensity: 0.0, roughness: 0.3,
      });
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.14, 14), mat);
      lamp.position.set(0, y, -6.585); // face au trafic entrant
      lamp.rotation.y = Math.PI;
      g.add(lamp);
      return mat;
    };
    const red = mkLamp(0xff2a1a, 5.42), amber = mkLamp(0xffa41a, 5.0), green = mkLamp(0x2aff5a, 4.58);
    this.trafficLights.push({ index, red, amber, green, offset: (index % 2) * 6 });

    g.position.set(p.x + side.x * 11.8, 0, p.z + side.z * 11.8);
    g.rotation.y = yaw;
    this.scene.add(g);
  }

  /** État du feu à l'instant courant (cycle : 6 s vert, 1,2 s orange, 4,8 s rouge). */
  lightIsRed(light) {
    const t = (this.clock + light.offset) % 12;
    return t >= 7.2; // rouge après le vert + orange
  }

  /** Lac réfléchissant (zone nature) : plan d'eau physique, reflets d'environnement. */
  buildLake() {
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(LAKE.r, 48),
      new THREE.MeshPhysicalMaterial({
        color: 0x14405c, metalness: 0.82, roughness: 0.10,
        envMapIntensity: 1.35, transparent: true, opacity: 0.94,
        clearcoat: 0.6, clearcoatRoughness: 0.08,
      })
    );
    water.rotation.x = -Math.PI / 2;
    water.position.set(LAKE.x, 0.0, LAKE.z);
    water.receiveShadow = true;
    this.scene.add(water);
  }

  /** Cap du point de route index (orientation de la tangente). */
  roadYaw(index) {
    const pts = this.roadPoints, n = pts.length;
    const p = pts[((index % n) + n) % n], pNext = pts[(((index + 1) % n) + n) % n];
    return Math.atan2(pNext.x - p.x, pNext.z - p.z);
  }

  /** Collision glissante contre les glissières : la voiture ne se bloque jamais
   *  et ne s'envole pas — repos sur la limite + absorption de la vitesse latérale. */
  constrainToRoad(sim) {
    let { dist, index } = this.distanceToRoad(sim.x, sim.z, this._lastRoadIndex);
    if (dist > 200) ({ dist, index } = this.distanceToRoad(sim.x, sim.z, -1));
    this._lastRoadIndex = index;
    if (dist <= RAIL_LIMIT) return false;
    const p = this.roadPoints[index];
    let nx = sim.x - p.x, nz = sim.z - p.z;
    const d = Math.hypot(nx, nz) || 1;
    nx /= d; nz /= d;
    sim.x = p.x + nx * RAIL_LIMIT;   // repos contre la glissière
    sim.z = p.z + nz * RAIL_LIMIT;
    // Glisse le long du rail : vitesse latérale absorbée, vitesse longitudinale
    // conservée (la voiture frotte et ralentit mais ne se bloque jamais).
    sim.v *= -0.15;
    sim.r *= 0.4;
    sim.u *= 0.997;
    return true;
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
    let { dist, index } = this.distanceToRoad(x, z, this._lastRoadIndex);
    // Garde-fou : si le véhicule a été téléporté loin (reset, spawn), la fenêtre
    // incrémentale peut rater la route → recherche exhaustive.
    if (dist > 200) ({ dist, index } = this.distanceToRoad(x, z, -1));
    this._lastRoadIndex = index;
    if (dist < ROAD_HALF_WIDTH + 1.0) return 1.0;          // chaussée
    if (dist < ROAD_HALF_WIDTH + SHOULDER) return 0.85;    // accotement bitumé
    if (dist < ROAD_HALF_WIDTH + SHOULDER + 1.5) return 0.6; // bord de herbe
    return 0.45;                                           // pleine herbe / forêt
  }

  /** Suit la voiture : frustum d'ombre resserré + dérive des nuages + feux. */
  update(x, z, dt) {
    this.clock += dt;
    this.sky.material.uniforms.uTime.value += dt;
    this.sun.position.set(
      x + this.sunDir.x * 350,
      this.sunDir.y * 350,
      z + this.sunDir.z * 350
    );
    this.sun.target.position.set(x, 0, z);

    // Cycle des feux tricolores : vert → orange → rouge (lampes émissives).
    for (const light of this.trafficLights) {
      const t = (this.clock + light.offset) % 12;
      const red = t >= 7.2, amber = t >= 6.0 && t < 7.2;
      light.red.emissiveIntensity = red ? 3.5 : 0.06;
      light.amber.emissiveIntensity = amber ? 3.5 : 0.06;
      light.green.emissiveIntensity = !red && !amber ? 3.0 : 0.06;
    }
  }
}
