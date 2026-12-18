// Caméra de poursuite façon GTA : 3ème personne, verrouillée derrière et
// légèrement au-dessus de la Chiron — SANS retard élastique ni tremblement.
//
//  - Position = transformation exacte de l'offset local par le châssis chaque
//    frame (la caméra "colle" à l'axe de la voiture, comme dans GTA V) ;
//  - Anti-clipping : jamais sous le sol (clamp sur l'altitude du terrain) ;
//  - FOV dynamique : légère ouverture avec la vitesse et l'accélération pour
//    accentuer la sensation de vitesse, sans coup brutal.
//
// Repère véhicule : avant = +z, gauche conducteur = +x, haut = +y.

import * as THREE from 'three';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Offset local caméra : derrière (-z), en surplomb (+y). Angle plongeant GTA.
const CHASE_OFFSET = new THREE.Vector3(0, 2.45, -6.9);
// Point visé : devant la voiture, au niveau de la caisse.
const LOOK_OFFSET = new THREE.Vector3(0, 1.1, 8.0);

export class ChaseCamera {
  constructor(camera, carBody, groundHeightAt) {
    this.camera = camera;
    this.carBody = carBody;
    this.groundHeightAt = groundHeightAt; // (x, z) → altitude du sol (anti-clipping)

    this._tmp = new THREE.Vector3();
    this._look = new THREE.Vector3();

    camera.position.set(0, 2.45, -6.9);
    camera.fov = 62;
    camera.updateProjectionMatrix();
  }

  update(sim, dt) {
    const body = this.carBody;
    body.updateMatrixWorld();

    // Position : verrouillée proprement derrière l'axe de la voiture (aucun délai).
    this.camera.position.copy(body.localToWorld(this._tmp.copy(CHASE_OFFSET)));

    // La caméra ne passe jamais à travers le sol.
    if (this.groundHeightAt) {
      const minY = this.groundHeightAt(this.camera.position.x, this.camera.position.z) + 1.15;
      if (this.camera.position.y < minY) this.camera.position.y = minY;
    }

    // Regarde un point devant la voiture (léger surplomb classique GTA).
    this._look.copy(body.localToWorld(this._tmp.copy(LOOK_OFFSET)));
    this.camera.lookAt(this._look);

    // FOV : 62° de base, +10° à 420 km/h, +4° à pleine accélération (W16 qui pousse).
    const speedT = clamp(Math.abs(sim.speedKMH) / 420, 0, 1);
    const accelT = clamp(sim.ax / 9.81, 0, 1.5);
    const targetFov = 62 + speedT * 10 + accelT * 4;
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(dt * 5, 1);
    this.camera.updateProjectionMatrix();
  }
}
