// Bugatti Chiron — modélisation haute précision (3ème personne, façon GTA/Forza) :
//  - carrosserie biton : Bleu Bugatti métallisée à vernis (clearcoat) + carbone tressé ;
//  - calandre en fer à cheval emblématique, ligne latérale en « C » (C-line) en alu ;
//  - phares avant LED à 4 projecteurs (allumés, brillent via le bloom) ;
//  - bandeau lumineux arrière rouge qui s'embrase au freinage ;
//  - aileron actif (déploiement haute vitesse + aérofrein) ;
//  - jantes alliage détaillées qui tournent, étriers de frein visibles ;
//  - vitres teintées réfléchissantes (verre physique + environnement PMREM).

import * as THREE from 'three';
import {
  makeBodyPaint, makeCarbon, makeBrushedAluminum, makeTintedGlass,
} from '../scene/textures.js';

const DEG = Math.PI / 180;

function buildMaterials() {
  const paint = makeBodyPaint(0x10264e, 0x0b1220); // Bleu Bugatti + carbone apparent
  return {
    paint: paint.primary,
    paintDark: paint.secondary,
    carbon: makeCarbon(),
    alu: makeBrushedAluminum(),
    glass: makeTintedGlass(),
    blackTrim: new THREE.MeshStandardMaterial({ color: 0x0d0f13, roughness: 0.6, metalness: 0.2 }),
    grille: new THREE.MeshStandardMaterial({ color: 0x101216, roughness: 0.35, metalness: 0.7 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.12, metalness: 1.0 }),
    headlight: new THREE.MeshStandardMaterial({
      color: 0xdfeaff, emissive: 0xcfe4ff, emissiveIntensity: 3.2, roughness: 0.2,
    }),
    taillight: new THREE.MeshStandardMaterial({
      color: 0x30060a, emissive: 0xff1a1a, emissiveIntensity: 0.7, roughness: 0.3,
    }),
    tire: new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.92 }),
    rim: new THREE.MeshStandardMaterial({ color: 0xb9bec5, roughness: 0.28, metalness: 0.95 }),
    caliper: new THREE.MeshStandardMaterial({ color: 0x1a3f8f, roughness: 0.4, metalness: 0.4 }),
  };
}

/** Une roue complète : pneu, jante à branches, étrier fixe. */
function buildWheel(M) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.34, 28), M.tire);
  tire.rotation.z = Math.PI / 2;

  const rim = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.30, 24), M.rim);
  disc.rotation.z = Math.PI / 2;
  rim.add(disc);
  // 5 branches traversantes (≈ 10 rayons) dans le plan de la jante.
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 0.055), M.rim);
    spoke.rotation.x = (i / 5) * Math.PI;
    rim.add(spoke);
  }
  // Étrier fixe (ne tourne pas avec la jante) — bleu Bugatti, visible dans la jante.
  const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.1), M.caliper);
  caliper.position.set(0.05, 0.16, 0.12);

  g.add(tire, rim, caliper);
  g.userData.spin = [tire, rim]; // parties qui tournent
  return g;
}

export class ChironModel {
  constructor(scene) {
    const M = this.M = buildMaterials();
    const body = this.body = new THREE.Group();

    // ---------------------------------------------------------- Coque principale
    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.55, 4.55), M.paint);
    lower.position.y = 0.62;
    body.add(lower);

    // Capot plongeant avec ses nervures caractéristiques + écopes d'air.
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.06, 1.6), M.paint);
    hood.position.set(0, 0.92, 1.45);
    hood.rotation.x = 2.2 * DEG;
    body.add(hood);
    for (const x of [-0.52, 0, 0.52]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.55), M.paintDark);
      rib.position.set(x, 0.955, 1.45);
      rib.rotation.x = 2.2 * DEG;
      body.add(rib);
    }
    for (const x of [-0.62, 0.62]) {
      const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.5), M.carbon);
      scoop.position.set(x, 0.945, 1.05);
      scoop.rotation.x = 8 * DEG;
      body.add(scoop);
    }

    // ------------------------------------------------------------ Avant
    // Museau plongeant + calandre en fer à cheval (signature Bugatti).
    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.3, 0.55), M.paint);
    nose.position.set(0, 0.6, 2.42);
    nose.rotation.x = -6 * DEG;
    body.add(nose);
    const horseshoe = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.045, 12, 28), M.chrome);
    horseshoe.position.set(0, 0.58, 2.7);
    horseshoe.scale.set(1, 1.25, 1);
    body.add(horseshoe);
    const grilleMesh = new THREE.Mesh(new THREE.CircleGeometry(0.24, 24), M.grille);
    grilleMesh.position.set(0, 0.57, 2.705);
    grilleMesh.scale.set(1, 1.25, 1);
    body.add(grilleMesh);
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.08, 0.5), M.carbon);
    splitter.position.set(0, 0.28, 2.35);
    body.add(splitter);

    // Phares avant LED : 4 projecteurs par optique (signature Chiron).
    this.headlights = [];
    for (const sx of [-1, 1]) {
      for (const [dx, dy] of [[-0.09, 0.05], [0.09, 0.05], [-0.09, -0.07], [0.09, -0.07]]) {
        const led = new THREE.Mesh(new THREE.CircleGeometry(0.045, 12), M.headlight);
        led.position.set(sx * (0.66 + dx * 0.8), 0.78 + dy, 2.695);
        led.rotation.x = -6 * DEG;
        body.add(led);
        this.headlights.push(led);
      }
    }
    // Clignants DRL fins sous les optiques.
    for (const sx of [-1, 1]) {
      const drl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.025, 0.02), M.chrome);
      drl.position.set(sx * 0.68, 0.66, 2.7);
      body.add(drl);
    }

    // ------------------------------------------------------------ Habitacle
    // Canopy carbone + vitres teintées réfléchissantes (pare-brise, latérales, arrière).
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.5, 2.1), M.carbon);
    cabin.position.set(0, 1.12, -0.25);
    body.add(cabin);
    const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.9), M.glass);
    windshield.position.set(0, 1.16, 0.79);
    windshield.rotation.x = -28 * DEG;
    body.add(windshield);
    const rearWindow = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.6), M.glass);
    rearWindow.position.set(0, 1.2, -1.28);
    rearWindow.rotation.x = 32 * DEG;
    body.add(rearWindow);
    for (const sx of [-1, 1]) {
      const sideGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.42), M.glass);
      sideGlass.position.set(sx * 0.775, 1.22, -0.25);
      sideGlass.rotation.y = sx * 90 * DEG;
      body.add(sideGlass);
    }

    // Ligne latérale en « C » (C-line Bugatti) : arc en aluminium fraisé de chaque côté.
    for (const sx of [-1, 1]) {
      const cLine = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.035, 10, 32, Math.PI * 0.85), M.alu);
      cLine.position.set(sx * 1.0, 0.82, 0.1);
      cLine.rotation.y = sx * 90 * DEG;
      cLine.rotation.z = Math.PI * 0.075;
      body.add(cLine);
      // Entrée d'air latérale de la C-line.
      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.55), M.blackTrim);
      intake.position.set(sx * 1.0, 0.78, -0.35);
      body.add(intake);
    }

    // Rétroviseurs extérieurs (sur pieds fins).
    for (const sx of [-1, 1]) {
      const stem = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.02), M.blackTrim);
      stem.position.set(sx * 0.86, 1.18, 0.55);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.09, 0.05), M.paint);
      head.position.set(sx * 0.98, 1.2, 0.55);
      body.add(stem, head);
    }

    // ------------------------------------------------------------ Arrière
    const rear = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.72, 1.0), M.carbon);
    rear.position.set(0, 0.92, -2.0);
    body.add(rear);
    // Bandeau lumineux arrière pleine largeur (s'embrase au freinage).
    this.tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.055, 0.04), M.taillight.clone());
    this.tailBar.position.set(0, 0.98, -2.51);
    body.add(this.tailBar);
    // Diffuseur + double échappement central.
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.22, 0.3), M.blackTrim);
    diffuser.position.set(0, 0.36, -2.42);
    body.add(diffuser);
    for (const dx of [-0.07, 0.07]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.14, 12), M.chrome);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(dx, 0.52, -2.52);
      body.add(pipe);
    }

    // Aileron actif (pivote : mode handling / aérofrein — câblé au simulateur).
    this.wing = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.05, 0.34), M.carbon);
    this.wing.position.set(0, 1.22, -2.35);
    body.add(this.wing);

    // ------------------------------------------------------------ Roues
    this.wheels = [];
    for (const [x, z, front] of [[-0.85, 1.35, true], [0.85, 1.35, true], [-0.9, -1.4, false], [0.9, -1.4, false]]) {
      const w = buildWheel(M);
      w.position.set(x, 0.37, z);
      w.userData.front = front;
      body.add(w);
      this.wheels.push(w);
    }

    body.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        if (o.material === M.headlight || o.material === M.taillight) o.castShadow = false;
      }
    });
    scene.add(body);
  }

  /** Mise à jour par frame : roues, aileron, feux, feux stop. */
  update(sim, dt) {
    // Roues : rotation selon la vitesse, braquage des avants.
    const spin = (sim.u / 0.37) * dt;
    for (const w of this.wheels) {
      for (const part of w.userData.spin) part.rotation.x += spin;
      if (w.userData.front) w.rotation.y = -sim.steer * 30 * DEG;
    }

    // Aileron actif : suit l'angle hydraulique du simulateur (déploiement/aérofrein).
    this.wing.rotation.x = THREE.MathUtils.degToRad(-sim.spoilerAngle);

    // Bandeau arrière : intensité selon le frein (0.7 au repos → 6 au gros freinage).
    this.tailBar.material.emissiveIntensity = 0.7 + sim.brake * 5.3;
    // Phares LED toujours allumés (jour : signature lumineuse, visible dans le bloom).
    for (const h of this.headlights) h.material.emissiveIntensity = 3.2;
  }
}
