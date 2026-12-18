// Trafic urbain vivant : voitures civiles variées (berlines, SUV, citadines) qui
// circulent sur la voie de droite de la boucle routière.
//
// IA simple et fiable :
//  - suit la route (spline échantillonnée), dépose sur la voie de droite ;
//  - respecte une distance de sécurité avec le véhicule qui précède ;
//  - ralentit / s'arrête aux feux rouges et orange ;
//  - s'arrête IMMÉDIATEMENT si la Bugatti Chiron leur coupe la route
//    (détection de proximité dans un cône avant) ;
//  - jamais de blocage : si contact avec la Chiron, elle la repousse doucement.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const LANE_OFFSET = 3.4;      // voie de droite (m du centre de la chaussée)
const COUNT = 24;

const BODY_COLORS = [
  0xb8bcc2, 0x2a2d33, 0x8a1f1f, 0x1f3f7a, 0xd8d5cc, 0x4a5d3a,
  0x7a4a1f, 0x3a3f47, 0xcfc06a, 0x5a2a5f,
];

/** Géométries de carrosseries civiles : citadine, berline, SUV (boîtes fusionnées). */
function makeBodyGeometry(type) {
  const parts = [];
  const add = (w, h, d, x, y, z) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    parts.push(g);
  };
  if (type === 0) {          // citadine
    add(1.72, 0.5, 3.6, 0, 0.55, 0);
    add(1.6, 0.42, 1.9, 0, 1.0, -0.15);
  } else if (type === 1) {   // berline
    add(1.78, 0.52, 4.5, 0, 0.55, 0);
    add(1.66, 0.46, 2.3, 0, 1.02, -0.25);
    add(1.7, 0.18, 0.9, 0, 0.85, 1.7);
  } else {                   // SUV
    add(1.86, 0.72, 4.4, 0, 0.68, 0);
    add(1.76, 0.6, 2.7, 0, 1.32, -0.3);
  }
  return mergeGeometries(parts);
}

function makeGlassGeometry(type) {
  const w = type === 2 ? 1.68 : 1.58;
  const h = type === 2 ? 0.5 : 0.36;
  const d = type === 0 ? 1.7 : type === 1 ? 2.1 : 2.5;
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, type === 2 ? 1.36 : (type === 1 ? 1.05 : 1.02), type === 2 ? -0.3 : (type === 1 ? -0.25 : -0.15));
  return g;
}

function makeWheelsGeometry() {
  const parts = [];
  const geo = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 14);
  geo.rotateZ(Math.PI / 2);
  for (const [x, z] of [[-0.8, 1.25], [0.8, 1.25], [-0.82, -1.25], [0.82, -1.25]]) {
    const g = geo.clone();
    g.translate(x, 0.33, z);
    parts.push(g);
  }
  return mergeGeometries(parts);
}

export class Traffic {
  constructor(scene, world) {
    this.world = world;
    this.cars = [];

    const wheelGeo = makeWheelsGeometry();
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x10151c, roughness: 0.08, metalness: 0.4, envMapIntensity: 1.4,
    });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9 });
    const tailMat = new THREE.MeshStandardMaterial({ color: 0x2a0508, emissive: 0xbb1111, emissiveIntensity: 1.6 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xd8e4f2, emissive: 0xcfe0ff, emissiveIntensity: 1.8 });

    for (let i = 0; i < COUNT; i++) {
      const type = i % 3;
      const colorMat = new THREE.MeshPhysicalMaterial({
        color: BODY_COLORS[(i * 7 + 3) % BODY_COLORS.length],
        metalness: 0.65, roughness: 0.34,
        clearcoat: 0.8, clearcoatRoughness: 0.15, envMapIntensity: 1.0,
      });
      const g = new THREE.Group();
      const bodyMesh = new THREE.Mesh(makeBodyGeometry(type), colorMat);
      bodyMesh.castShadow = true;
      const glass = new THREE.Mesh(makeGlassGeometry(type), glassMat);
      const wheels = new THREE.Mesh(wheelGeo, wheelMat);
      // Feux : fins bandeaux avant/arrière (visibles, pas de vraies lumières — plein jour).
      const tail = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.07, 0.03), tailMat);
      tail.position.set(0, type === 2 ? 0.85 : 0.72, type === 0 ? -1.82 : type === 1 ? -2.27 : -2.22);
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.03), headMat);
      head.position.set(0, type === 2 ? 0.82 : 0.7, type === 0 ? 1.81 : type === 1 ? 2.26 : 2.21);
      g.add(bodyMesh, glass, wheels, tail, head);
      scene.add(g);

      // Répartition initiale régulière sur la boucle, vitesses variées.
      this.cars.push({
        group: g,
        s: (world.roadPoints.length * i) / COUNT + Math.random() * 8,
        speed: 0,
        cruise: 11 + Math.random() * 6, // 40–60 km/h
        yaw: 0,
      });
    }
    this._v = new THREE.Vector3();
  }

  /** Mise à jour : IA de circulation + pose des meshes. */
  update(dt, sim) {
    const world = this.world;
    const pts = world.roadPoints;
    const n = pts.length;
    const segLen = world.segLen;

    // Tri par position sur la boucle pour trouver le leader de chacun.
    const order = this.cars.slice().sort((a, b) => a.s - b.s);

    for (let k = 0; k < order.length; k++) {
      const car = order[k];
      const next = order[(k + 1) % order.length];
      let gap = ((next.s - car.s + n) % n) * segLen;
      if (order.length === 1) gap = Infinity;

      // Cadre routier local (position voie de droite + tangente).
      const i0 = Math.floor(car.s) % n;
      const p = pts[i0], pNext = pts[(i0 + 1) % n];
      const tx = pNext.x - p.x, tz = pNext.z - p.z;
      const tl = Math.hypot(tx, tz) || 1;
      const fx = tx / tl, fz = tz / tl;         // avant
      const rx = -fz, rz = fx;                  // droite (voie de droite)
      car.yaw = Math.atan2(fx, fz);

      // ---- Décision de vitesse (IAM : suivre, feux, Chiron).
      let desired = car.cruise;

      // Véhicule de devant : distance de sécurité.
      if (gap < 16) desired = Math.min(desired, Math.max(0, (gap - 7) * 1.3));

      // Feux tricolores : arrêt au rouge/orange à l'approche.
      for (const light of world.trafficLights) {
        const distLight = ((light.index - car.s + n) % n) * segLen;
        if (distLight > 0 && distLight < 28 && world.lightIsRed(light)) {
          desired = Math.min(desired, Math.max(0, (distLight - 6) * 0.9));
        }
      }

      // La Chiron coupe la route → arrêt immédiat (cône de détection devant).
      const dx = sim.x - p.x, dz = sim.z - p.z;
      const aheadDist = dx * fx + dz * fz;
      const lateral = dx * rx + dz * rz;
      if (aheadDist > 0 && aheadDist < 24 && Math.abs(lateral) < 3.6) {
        desired = 0;
      }

      // Intégration douce : freine plus fort qu'elle n'accélère (réaliste).
      car.speed += THREE.MathUtils.clamp(desired - car.speed, -7.5 * dt, 2.4 * dt);
      if (car.speed < 0.01) car.speed = 0;
      car.s = (car.s + (car.speed * dt) / segLen) % n;

      // ---- Pose sur la voie de droite.
      const laneX = p.x + rx * LANE_OFFSET;
      const laneZ = p.z + rz * LANE_OFFSET;
      car.group.position.set(laneX, 0, laneZ);
      car.group.rotation.y = car.yaw;

      // ---- Contact avec la Chiron : jamais de blocage, on la repousse doucement.
      const cdx = sim.x - laneX, cdz = sim.z - laneZ;
      const cd = Math.hypot(cdx, cdz);
      if (cd < 2.8 && cd > 0.001) {
        const push = (2.8 - cd);
        sim.x += (cdx / cd) * push;
        sim.z += (cdz / cd) * push;
        sim.u *= 0.6;
        sim.r *= 0.4;
      }
    }
  }
}
