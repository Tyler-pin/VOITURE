// Caméra première personne : yeux du conducteur attachés au châssis par un "cou" à
// ressort amorti. Reproduit la physique d'une tête humaine dans une Chiron :
//  - recul violent de la tête à la pleine accélération du W16, plongée au freinage ;
//  - inclinaison latérale sous les forces G en virage ;
//  - vibrations haute vitesse (aéro + revêtement) et frémissement au ralenti ;
//  - FOV qui s'ouvre avec la vitesse (sensation de vélocité).

import * as THREE from 'three';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class HeadCamera {
  constructor(camera, carBody) {
    this.camera = camera;
    // Position des yeux : siège conducteur (gauche), regard vers l'avant (+z véhicule).
    this.eyeBase = new THREE.Vector3(-0.37, 1.18, 0.10);
    camera.position.copy(this.eyeBase);
    camera.rotation.set(0, Math.PI, 0); // regarde vers l'avant du véhicule (+z)
    camera.fov = 72;
    camera.layers.enable(1); // voit les plans de rétroviseurs (couche 1)
    carBody.add(camera);

    // État du ressort "cou" (offsets + vitesses).
    this.off = new THREE.Vector3();
    this.offVel = new THREE.Vector3();
    this.rot = new THREE.Euler();
    this.rotVel = { x: 0, y: 0, z: 0 };
    this.phase = Math.random() * 100;
    this._tmp = new THREE.Vector3();
  }

  /** Ressort amorti vers une cible (un axe). */
  spring(cur, vel, target, dt, stiffness, damping) {
    const newVel = vel + (stiffness * (target - cur) - damping * vel) * dt;
    return [cur + newVel * dt, newVel];
  }

  update(sim, dt) {
    // ---- Forces G locales (en g) : le W16 pousse ~1.2 g, le frein ~1.6 g.
    const gx = clamp(sim.ax / 9.81, -2.5, 2.5);
    const gy = clamp(sim.ay / 9.81, -2.5, 2.5);

    // Cibles : la tête "traîne" à l'opposé de l'accélération.
    const tPitch = -gx * 3.4;               // deg
    const tRoll = gy * 2.4;                 // deg
    const tZ = -gx * 2.6;                   // cm (recul à l'accélération)
    const tX = gy * 2.2;                    // cm (déport latéral en virage)

    // Cou : raideur/amortissement d'une tête humaine (≈ 2.2 Hz, sous-amorti).
    const w = 2 * Math.PI * 2.2;
    const k = w * w, c = 2 * 0.75 * w;

    let vz = this.offVel.z;
    [this.off.z, vz] = this.spring(this.off.z, vz, tZ, dt, k, c);
    this.offVel.z = vz;
    let vx = this.offVel.x;
    [this.off.x, vx] = this.spring(this.off.x, vx, tX, dt, k, c);
    this.offVel.x = vx;

    let vrx = this.rotVel.x;
    [this.rot.x, vrx] = this.spring(this.rot.x, vrx, THREE.MathUtils.degToRad(tPitch), dt, k, c);
    this.rotVel.x = vrx;
    let vrz = this.rotVel.z;
    [this.rot.z, vrz] = this.spring(this.rot.z, vrz, THREE.MathUtils.degToRad(tRoll), dt, k, c);
    this.rotVel.z = vrz;

    // ---- Vibrations : bruit multi-fréquences, amplitude selon vitesse + régime + hors route.
    this.phase += dt;
    const speed = Math.abs(sim.speedKMH);
    let amp = 0.0016 + (speed / 420) * 0.006;              // m, aéro + route
    if (sim.offroad) amp += 0.010;
    amp += (sim.rpm / 6900) * 0.0012;                      // frémissement moteur
    const p = this.phase;
    const vibX = (Math.sin(p * 61.7) * 0.5 + Math.sin(p * 23.3) * 0.35 + Math.sin(p * 97.1) * 0.15) * amp;
    const vibY = (Math.sin(p * 47.3 + 1.7) * 0.5 + Math.sin(p * 13.9) * 0.5) * amp * 0.7;
    const vibRoll = (Math.sin(p * 53.1 + 0.6)) * amp * 3.2; // deg

    // ---- FOV dynamique : 72° à l'arrêt → 82° à 420 km/h.
    const targetFov = 72 + clamp(speed / 420, 0, 1) * 10;

    this.camera.position.set(
      this.eyeBase.x + this.off.x * 0.01 + vibX,
      this.eyeBase.y + vibY,
      this.eyeBase.z + this.off.z * 0.01
    );
    // La voiture avance vers +z : yaw de base 180° (une caméra regarde -z par défaut).
    this.camera.rotation.set(
      this.rot.x + THREE.MathUtils.degToRad(vibRoll * 0.4),
      Math.PI,
      this.rot.z + THREE.MathUtils.degToRad(vibRoll)
    );
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(dt * 4, 1);
    this.camera.updateProjectionMatrix();
  }
}
