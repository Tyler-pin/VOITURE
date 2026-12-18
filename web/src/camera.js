// Caméras du simulateur : cockpit (défaut), capot, externe — bascule avec C.
//
//  - Cockpit : yeux du conducteur (siège gauche) attachés au châssis par un "cou" à
//    ressort amorti : recul à la pleine accélération du W16, plongée au freinage,
//    inclinaison en virage, vibrations aéro + revêtement. Regards : A (gauche),
//    E (droite), V (derrière) — retour doux au centre.
//  - Capot : au-dessus du capot, dynamique réduite (vue "gran tourisme" avant).
//  - Externe : caméra de poursuite amortie en espace monde.
//
// Repère véhicule : avant = +z, gauche conducteur = +x, haut = +y.
// Une caméra three.js regarde -z par défaut → yaw de base π pour regarder +z.
// IMPORTANT : la caméra vit dans l'espace MONDE — les positions locales (yeux)
// sont transformées par la matrice du châssis à chaque frame (sinon la caméra
// resterait figée à l'origine du monde pendant que la voiture s'éloigne).

import * as THREE from 'three';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const DEG = Math.PI / 180;

// Positions locales (m) par mode : yeux conducteur / capot / (externe calculé en monde).
const EYE_COCKPIT = new THREE.Vector3(-0.37, 1.18, 0.10);
const EYE_HOOD = new THREE.Vector3(0, 1.06, 1.45);

export class HeadCamera {
  constructor(camera, carBody) {
    this.camera = camera;
    this.carBody = carBody;

    this.mode = 'cockpit';                    // 'cockpit' | 'hood' | 'external'
    this.camInput = { lookLeft: false, lookRight: false, lookBack: false }; // A / E / V

    // Décalage du regard (yaw) : cible lissée depuis les touches A/E/V.
    this.lookYaw = 0;

    // État du ressort "cou" (cockpit uniquement).
    this.off = new THREE.Vector3();
    this.offVel = new THREE.Vector3();
    this.rot = new THREE.Euler();
    this.rotVel = { x: 0, z: 0 };
    this.phase = Math.random() * 100;

    // Caméra externe : position amortie en espace monde.
    this.extPos = new THREE.Vector3(0, 2.6, -7.5);

    // Objets temporaires réutilisés (zéro allocation par frame).
    this._eyeLocal = new THREE.Vector3();
    this._euler = new THREE.Euler();
    this._quat = new THREE.Quaternion();

    camera.rotation.set(0, Math.PI, 0);
    camera.fov = 72;
    camera.layers.enable(1); // voit les plans de rétroviseurs (couche 1)
    this.applyChassisTransform(EYE_COCKPIT, 0);
  }

  /** Bascule cockpit → capot → externe → cockpit (touche C). */
  toggleMode() {
    this.mode = this.mode === 'cockpit' ? 'hood' : this.mode === 'hood' ? 'external' : 'cockpit';
    this.lookYaw = 0;
    this.camera.fov = this.mode === 'external' ? 62 : 72;
  }

  spring(cur, vel, target, dt, stiffness, damping) {
    const newVel = vel + (stiffness * (target - cur) - damping * vel) * dt;
    return [cur + newVel * dt, newVel];
  }

  update(sim, dt) {
    if (this.mode === 'external') return this.updateExternal(dt);

    const hood = this.mode === 'hood';
    const dyn = hood ? 0.35 : 1.0; // dynamique atténuée en vue capot

    // ---- Forces G locales (g) : le W16 pousse ~1.2 g, le frein ~1.6 g.
    const gx = clamp(sim.ax / 9.81, -2.5, 2.5);
    const gy = clamp(sim.ay / 9.81, -2.5, 2.5);

    // Cibles : la tête "traîne" à l'opposé de l'accélération.
    const tPitch = -gx * 3.4 * dyn;          // deg
    const tRoll = gy * 2.4 * dyn;            // deg
    const tZ = -gx * 2.6 * dyn;              // cm (recul à l'accélération)
    const tX = gy * 2.2 * dyn;               // cm (déport latéral en virage)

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

    // ---- Micro-vibrations : aéro + revêtement + frémissement moteur.
    this.phase += dt;
    const speed = Math.abs(sim.speedKMH);
    let amp = 0.0016 + (speed / 420) * 0.006;
    if (sim.offroad) amp += 0.010;
    amp += (sim.rpm / 6900) * 0.0012;
    amp *= hood ? 0.5 : 1.0;
    const p = this.phase;
    const vibX = (Math.sin(p * 61.7) * 0.5 + Math.sin(p * 23.3) * 0.35 + Math.sin(p * 97.1) * 0.15) * amp;
    const vibY = (Math.sin(p * 47.3 + 1.7) * 0.5 + Math.sin(p * 13.9) * 0.5) * amp * 0.7;
    const vibRoll = Math.sin(p * 53.1 + 0.6) * amp * 3.2; // deg

    // ---- Regard A/E/V : cible lissée (gauche = +yaw, derrière = π).
    let lookTarget = 0;
    if (this.camInput.lookBack) lookTarget = Math.PI;
    else if (this.camInput.lookLeft) lookTarget = 1.15;   // ~66° à gauche
    else if (this.camInput.lookRight) lookTarget = -1.15;
    this.lookYaw += (lookTarget - this.lookYaw) * Math.min(dt * 4.5, 1);

    // ---- FOV dynamique : 72° à l'arrêt → 82° à 420 km/h.
    const targetFov = (hood ? 70 : 72) + clamp(speed / 420, 0, 1) * 10;

    // Position locale des yeux (offsets du cou + vibrations) → espace monde.
    const eye = hood ? EYE_HOOD : EYE_COCKPIT;
    this._eyeLocal.set(
      eye.x + this.off.x * 0.01 + vibX,
      eye.y + vibY,
      eye.z + this.off.z * 0.01
    );
    this.applyChassisTransform(this._eyeLocal, this.lookYaw, this.rot, vibRoll);

    this.camera.fov += (targetFov - this.camera.fov) * Math.min(dt * 4, 1);
    this.camera.updateProjectionMatrix();
  }

  /** Place la caméra dans le repère MONDE : position transformée par le châssis,
   *  orientation = orientation du châssis × (yaw π + regard + roulis tête). */
  applyChassisTransform(eyeLocal, lookYaw, rot = null, vibRollDeg = 0) {
    const body = this.carBody;
    body.updateMatrixWorld();
    this.camera.position.copy(body.localToWorld(eyeLocal));
    this._euler.set(
      rot ? rot.x : 0,
      Math.PI + lookYaw,
      (rot ? rot.z : 0) + THREE.MathUtils.degToRad(vibRollDeg)
    );
    this._quat.setFromEuler(this._euler);
    this.camera.quaternion.copy(body.quaternion).multiply(this._quat);
  }

  /** Caméra de poursuite : amortie en espace monde, regarde la voiture. */
  updateExternal(dt) {
    const body = this.carBody;
    const desired = new THREE.Vector3(0, 2.4, -7.2).applyQuaternion(body.quaternion).add(body.position);
    this.extPos.lerp(desired, 1 - Math.exp(-3.2 * dt));
    this.camera.position.copy(this.extPos);
    this.camera.lookAt(body.position.x, body.position.y + 1.0, body.position.z);
    this.camera.fov += (62 - this.camera.fov) * Math.min(dt * 4, 1);
    this.camera.updateProjectionMatrix();
  }
}
