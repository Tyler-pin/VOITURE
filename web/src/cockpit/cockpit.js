// Cockpit Bugatti Chiron en 3D procédurale :
//  - carrosserie extérieure (visible dans les rétroviseurs) + 4 roues animées ;
//  - habitacle : planche de bord cuir/carbone, volant à méplat cuir + carbone avec
//    bouton de démarrage bleu, console centrale en "C" lumineux en alu fraisé avec
//    ses 4 cadrans rotatifs, compteurs TFT encadrant le compteur analogique 500 km/h ;
//  - rétroviseur intérieur + latéraux : rendus temps réel (render targets) ;
//  - mains du conducteur sur le volant, main droite partie sur le levier au rapport.

import * as THREE from 'three';
import { Speedometer, TftScreen, drawLeftTft, drawRightTft } from './gauges.js';
import { powerHP } from '../sim/chiron.js';
import {
  makeLeather, makeAlcantara, makeCarbon, makeBrushedAluminum,
  makeBodyPaint, makeWindshieldGlass,
} from '../scene/textures.js';

const DEG = Math.PI / 180;

/** Carrosserie simplifiée mais reconnaissable : peinture métallisée biton à vernis. */
function buildBody(scene) {
  const body = new THREE.Group();
  const paint = makeBodyPaint();
  const blue = paint.primary;      // biton : bleu France + carbone apparent
  const carbon = makeCarbon();

  const lower = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.55, 4.55), blue);
  lower.position.y = 0.62;
  // Capot plongeant : plaque fuselée + nervures caractéristiques de la Chiron,
  // visibles depuis le cockpit à travers le pare-brise.
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.06, 1.6), blue);
  hood.position.set(0, 0.92, 1.45);
  hood.rotation.x = 2.2 * DEG;
  body.add(lower, hood);
  for (const x of [-0.52, 0, 0.52]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.55), paint.secondary);
    rib.position.set(x, 0.955, 1.45);
    rib.rotation.x = 2.2 * DEG;
    body.add(rib);
  }
  // Écopes d'air de capot (les "yeux" de la Chiron juste devant le pare-brise).
  for (const x of [-0.62, 0.62]) {
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.5), carbon);
    scoop.position.set(x, 0.945, 1.05);
    scoop.rotation.x = 8 * DEG;
    body.add(scoop);
  }
  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.34, 1.1), blue);
  nose.position.set(0, 0.62, 2.5);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.52, 2.1), carbon);
  cabin.position.set(0, 1.12, -0.25);
  const rear = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.75, 1.0), carbon);
  rear.position.set(0, 0.95, -2.0);
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.08, 0.5), carbon);
  splitter.position.set(0, 0.28, 2.35);
  body.add(lower, nose, cabin, rear, splitter);

  // Aileron actif (pivote : mode handling / aérofrein — câblé au simulateur).
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.05, 0.34), carbon);
  wing.position.set(0, 1.22, -2.35);
  body.add(wing);
  body.userData.wing = wing;

  // Pare-brise : verre physique (reflets d'environnement, transparence réelle).
  const glass = makeWindshieldGlass();
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.85), glass);
  windshield.position.set(0, 1.15, 0.78);
  windshield.rotation.x = -28 * DEG;
  body.add(windshield);

  // Roues (tournent selon la vitesse, les avant braquent).
  const wheels = [];
  const wheelGeo = new THREE.CylinderGeometry(0.37, 0.37, 0.34, 24);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.36, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: 0.3, metalness: 0.9 });
  for (const [x, z, front] of [[-0.85, 1.35, true], [0.85, 1.35, true], [-0.9, -1.4, false], [0.9, -1.4, false]]) {
    const w = new THREE.Group();
    const tire = new THREE.Mesh(wheelGeo, tireMat);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    w.add(tire, rim);
    w.position.set(x, 0.37, z);
    w.userData.front = front;
    body.add(w);
    wheels.push(w);
  }

  body.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(body);
  return { body, wheels, wing };
}

/** Habitacle PBR : cuir pleine fleur surpiqué, Alcantara, carbone tressé, alu brossé. */
function interiorMaterials() {
  return {
    leather: makeLeather('#191c22'),
    alcantara: makeAlcantara('#232a33'),
    leatherStitch: new THREE.MeshStandardMaterial({ color: 0x2e5a94, roughness: 0.55 }), // surpiqûres bleues
    carbon: makeCarbon(),
    alu: makeBrushedAluminum(),
    darkPlastic: new THREE.MeshStandardMaterial({ color: 0x0c0e12, roughness: 0.85 }),
    startButton: new THREE.MeshStandardMaterial({ color: 0x143a8a, emissive: 0x1a55d4, emissiveIntensity: 1.4, roughness: 0.3 }),
    cLineGlow: new THREE.MeshStandardMaterial({ color: 0x0a1420, emissive: 0x2a70c8, emissiveIntensity: 1.1, roughness: 0.4 }),
  };
}

export class Cockpit {
  constructor(scene, renderer) {
    const { body, wheels, wing } = buildBody(scene);
    this.body = body;
    this.wheels = wheels;
    this.wing = wing;
    this.mats = interiorMaterials();
    this.shiftAnim = 0; // 0 → main droite au volant, 1 → au levier

    this.buildInterior();
    this.buildMirrors(renderer);
  }

  buildInterior() {
    const M = this.mats;
    const cabin = new THREE.Group();

    // Planche de bord : capitonnage cuir + façade carbone tressé verni.
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.16, 0.55), M.leather);
    dash.position.set(0, 0.92, 0.62);
    const dashFace = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.30, 0.08), M.carbon);
    dashFace.position.set(0, 0.72, 0.86);
    dashFace.rotation.x = 18 * DEG;
    cabin.add(dash, dashFace);

    // Montants de pare-brise (A-pillars) : cadrent la vue et portent les ombres intérieures.
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.85, 0.09), M.leather);
      pillar.position.set(side * 0.74, 1.18, 0.70);
      pillar.rotation.x = -24 * DEG;
      pillar.rotation.z = side * 14 * DEG;
      pillar.castShadow = true;
      cabin.add(pillar);
    }

    // Bloc instrumentation : compteur analogique central (signature Chiron).
    this.speedo = new Speedometer();
    this.speedo.group.position.set(0, 0.98, 0.72);
    this.speedo.group.rotation.x = -12 * DEG;
    this.speedo.group.scale.setScalar(0.85);
    cabin.add(this.speedo.group);

    // Deux écrans TFT de part et d'autre.
    this.tftLeft = new TftScreen();
    this.tftRight = new TftScreen();
    this.tftLeft.mesh.position.set(-0.42, 0.95, 0.78);
    this.tftRight.mesh.position.set(0.42, 0.95, 0.78);
    this.tftLeft.mesh.rotation.x = this.tftRight.mesh.rotation.x = -10 * DEG;
    cabin.add(this.tftLeft.mesh, this.tftRight.mesh);

    // Console centrale en "C" : cadre alu fraisé + liseré lumineux + 4 cadrans rotatifs.
    const cTop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.9), M.alu);
    cTop.position.set(0, 0.98, 0.28);
    const cBottom = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.9), M.alu);
    cBottom.position.set(0, 0.55, 0.28);
    const cRear = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.03, 8, 24, Math.PI), M.alu);
    cRear.position.set(0, 0.765, -0.17);
    cRear.rotation.z = Math.PI;
    const cGlow = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.015, 0.86), M.cLineGlow);
    cGlow.position.set(0, 0.945, 0.28);
    cabin.add(cTop, cBottom, cRear, cGlow);

    this.rotaryDials = [];
    for (let i = 0; i < 4; i++) {
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.03, 0.035, 16), M.alu);
      dial.position.set(0, 0.86 - i * 0.11, 0.16);
      dial.rotation.z = Math.PI / 2;
      dial.userData.index = i;
      cabin.add(dial);
      this.rotaryDials.push(dial);
    }

    // Levier de vitesses (main droite le rejoint à chaque rapport).
    const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.14, 8), M.carbon);
    lever.position.set(-0.05, 0.72, 0.12);
    lever.rotation.x = -8 * DEG;
    cabin.add(lever);

    // Volant à méplat : jante cuir + branches carbone + bouton de démarrage bleu.
    this.steerGroup = new THREE.Group();
    this.steerGroup.position.set(-0.37, 0.93, 0.52);
    this.steerGroup.rotation.x = -24 * DEG;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.018, 12, 40), M.leather);
    // Méplat bas : petit bloc qui écrase la jante en bas.
    const flat = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.02, 0.036), M.leather);
    flat.position.set(0, -0.152, 0);
    this.steerGroup.add(rim, flat);
    for (const a of [90, -90, 0]) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(a === 0 ? 0.04 : 0.14, 0.035, 0.012), M.carbon);
      spoke.position.set(a === 90 ? -0.09 : a === -90 ? 0.09 : 0, a === 0 ? 0.06 : 0, 0);
      if (a !== 0) spoke.rotation.z = a * DEG;
      this.steerGroup.add(spoke);
    }
    const startBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 16), M.startButton);
    startBtn.rotation.x = Math.PI / 2;
    startBtn.position.set(0, -0.02, 0.014);
    this.steerGroup.add(startBtn);

    // Mains (gauche 9h, droite 3h) : palettes simples mais lues en périphérie de vision.
    // Côté conducteur : sa gauche = +x local (le véhicule avance vers +z).
    this.hands = [];
    for (const side of [1, -1]) {
      const hand = new THREE.Group();
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.075, 0.028), new THREE.MeshStandardMaterial({ color: 0xc9977a, roughness: 0.75 }));
      const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.05, 0.022), palm.material);
      fingers.position.set(0, -0.055, -0.004);
      hand.add(palm, fingers);
      hand.position.set(side * 0.165, 0, 0.01);
      hand.rotation.z = side * 20 * DEG;
      this.steerGroup.add(hand);
      this.hands.push(hand);
    }
    cabin.add(this.steerGroup);

    // Habitacle : sièges cuir, pavillon Alcantara, panneaux de porte, garnitures.
    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.85, 0.12), M.leather);
    seatBack.position.set(-0.37, 0.95, -0.45);
    seatBack.rotation.x = 12 * DEG;
    const seatBase = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.5), M.leather);
    seatBase.position.set(-0.37, 0.55, -0.15);
    const tunnel = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.45, 1.6), M.leather);
    tunnel.position.set(0.18, 0.42, 0.0);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 1.9), M.alcantara); // pavillon Alcantara
    roof.position.set(0, 1.58, -0.15);
    const rearWall = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.8, 0.06), M.alcantara);
    rearWall.position.set(0, 1.1, -1.1);
    cabin.add(seatBack, seatBase, tunnel, roof, rearWall);

    // Panneaux de porte (ferment la vue latérale) + surpiqûres décoratives.
    for (const side of [-1, 1]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.62, 1.7), M.leather);
      door.position.set(side * 0.82, 0.86, 0.05);
      cabin.add(door);
      for (const z of [-0.35, 0.1, 0.55]) {
        const stitch = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.01, 1.2), M.leatherStitch);
        stitch.position.set(side * 0.79, 1.05, z);
        cabin.add(stitch);
      }
    }

    // Surpiqûres de la planche de bord (trait bleu Chiron).
    const dashStitch = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.008, 0.012), M.leatherStitch);
    dashStitch.position.set(0, 1.005, 0.44);
    cabin.add(dashStitch);

    // Ombres intérieures : le pavillon, les montants et la planche projettent/reçoivent.
    cabin.traverse((o) => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
    // Les surpiqûres et liserés n'ont pas besoin d'ombre (coût inutile).
    cabin.traverse((o) => {
      if (o.isMesh && (o.material === M.leatherStitch || o.material === M.cLineGlow)) {
        o.castShadow = false;
      }
    });

    this.body.add(cabin);
    this.cabin = cabin;
  }

  /** Rétroviseurs : 3 caméras temps réel (intérieur + latéraux), résolution adaptée. */
  buildMirrors(renderer) {
    this.mirrors = [];
    const defs = [
      { pos: [0.15, 1.28, -0.28], size: [0.30, 0.10], rot: [8 * DEG, 180 * DEG, 0], res: 512 },   // intérieur
      { pos: [-1.02, 0.95, 0.45], size: [0.16, 0.07], rot: [0, 160 * DEG, -6 * DEG], res: 256 }, // gauche
      { pos: [1.02, 0.95, 0.45], size: [0.16, 0.07], rot: [0, 200 * DEG, 6 * DEG], res: 256 },   // droit
    ];
    for (const d of defs) {
      // Render target au même rapport d'aspect que le miroir (pas d'image déformée).
      const hRes = Math.round(d.res * d.size[1] / d.size[0]);
      const rt = new THREE.WebGLRenderTarget(d.res, hRes);
      const cam = new THREE.PerspectiveCamera(58, d.size[0] / d.size[1], 0.5, 1200);
      cam.position.set(...d.pos);
      // Vue vers l'arrière du véhicule (les miroirs reflètent ce qui suit la voiture).
      cam.rotation.set(d.rot[0], Math.PI, 0);
      cam.layers.enable(0); // ne rend pas la couche 1 (les miroirs eux-mêmes) → pas de récursion
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(d.size[0], d.size[1]),
        new THREE.MeshBasicMaterial({ map: rt.texture })
      );
      mesh.position.set(...d.pos);
      mesh.rotation.set(...d.rot);
      mesh.layers.set(1); // invisible des caméras de miroir, visible de la caméra principale
      this.body.add(cam, mesh);
      this.mirrors.push({ cam, rt, mesh });
    }
    this.renderer = renderer;
    this._mirrorFrame = 0;
  }

  /** Rend les miroirs (un tour complet tous les 2 frames pour économiser le GPU). */
  renderMirrors(scene) {
    this._mirrorFrame++;
    const which = this._mirrorFrame % 2;
    const list = which === 0 ? [this.mirrors[0]] : [this.mirrors[1], this.mirrors[2]];
    const current = this.renderer.getRenderTarget();
    for (const m of list) {
      this.renderer.setRenderTarget(m.rt);
      this.renderer.render(scene, m.cam);
    }
    this.renderer.setRenderTarget(current);
  }

  /** Appelé à chaque rapport : la main droite part sur le levier puis revient. */
  notifyShift() {
    this.shiftAnim = 1.0;
  }

  /** Mise à jour par frame : volant, aiguille, TFT, roues, aileron, cadrans. */
  update(sim, dt, now) {
    // Volant : la jante pivote en 3D proportionnellement au braquage des roues
    // (sens cohérent : braquer à droite = rotation horaire vue du conducteur).
    this.steerGroup.rotation.z = sim.steer * 120 * DEG;

    // Main droite : geste de passage de vitesse vers le levier.
    if (this.shiftAnim > 0) this.shiftAnim = Math.max(0, this.shiftAnim - dt * 1.8);
    const rightHand = this.hands[1];
    rightHand.position.set(
      THREE.MathUtils.lerp(0.165, -0.42, Math.sin(Math.min(this.shiftAnim * 2, 1) * Math.PI) * 0.9),
      THREE.MathUtils.lerp(0, -0.25, Math.sin(Math.min(this.shiftAnim * 2, 1) * Math.PI) * 0.9),
      THREE.MathUtils.lerp(0.01, 0.62, Math.sin(Math.min(this.shiftAnim * 2, 1) * Math.PI))
    );

    // Aiguille du compteur (0-500 km/h).
    this.speedo.setSpeed(Math.abs(sim.speedKMH));

    // TFT à 10 Hz.
    const hp = powerHP(sim.torqueOut, sim.rpm);
    this.tftLeft.maybeUpdate(now, 100, (g, w, h) => drawLeftTft(g, w, h, sim));
    this.tftRight.maybeUpdate(now, 100, (g, w, h) => drawRightTft(g, w, h, sim, hp));

    // Roues : rotation selon la vitesse, braquage des avants.
    const spin = (sim.u / 0.37) * dt;
    for (const w of this.wheels) {
      w.children[0].rotation.x += spin;
      w.children[1].rotation.x += spin;
      if (w.userData.front) w.rotation.y = -sim.steer * 30 * DEG;
    }

    // Aileron actif : suit l'angle hydraulique du simulateur.
    this.wing.rotation.x = THREE.MathUtils.degToRad(sim.spoilerAngle) * -1;

    // Les 4 cadrans de la console tournent doucement (clim, suspension, etc.).
    for (const d of this.rotaryDials) d.rotation.x += dt * (0.2 + d.userData.index * 0.05);
  }
}
