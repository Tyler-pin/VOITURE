// Physique de la Bugatti Chiron : longitudinal (W16 + DSG7 + AWD), latéral (modèle
// bicycle avec limite d'adhérence), aérodynamique active, freins ABS, limitation.
//
// Modèle volontairement "ingénieur" : intégration à pas fixe (120 Hz), charges par essieu
// avec transfert de masse, clamp d'adhérence pneu (Pacejka simplifié en tanh), glisse
// latérale au-delà de la limite. Assez fidèle pour sentir la Chiron, assez simple pour
// tourner à 60 FPS sur n'importe quel navigateur.

import { CHIRON as C, engineTorqueAt, GRAVITY } from './chiron.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
// Limiteur de pente (pédales, aileron : vitesse de variation bornée).
const damp = (current, target, rate, dt) => current + clamp(target - current, -rate * dt, rate * dt);
// Lissage exponentiel (régime, lacet, turbo : convergence physique en ~1/rate s).
const expDamp = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt));

export class ChironVehicle {
  constructor() {
    // État longitudinal/lateral en repère véhicule : u = vitesse avant (m/s),
    // v = dérive latérale, r = taux de lacet (rad/s).
    this.x = 0; this.z = 0; this.yaw = 0;
    this.u = 0; this.v = 0; this.r = 0;
    this.ax = 0; this.ay = 0;            // accélérations du châssis (m/s², repère véhicule)

    this.gear = 1;                        // -1 = R, 0 = N, 1..7
    this.rpm = C.engine.idleRPM;
    this.throttle = 0;                    // rampe progressive (doser les 1 500 ch au clavier)
    this.brake = 0;
    this.steer = 0;                       // -1..1 normalisé
    this.handbrake = false;

    this.shiftTimer = 0;                  // coupure de couple DSG en cours
    this.reverseHoldTimer = 0;            // ArrowDown maintenu à l'arrêt → marche arrière
    this.speedKey = false;                // débridage 380 → 420

    this.spoilerAngle = 0;                // deg, 0 = rentré
    this.airbrake = false;

    // Sorties pour l'audio, les jauges, la caméra.
    this.onGearShift = null;              // (newGear, oldGear, blowoff:bool)
    this.torqueOut = 0;                   // couple roues instantané (audio charge)
    this.turboBoost = 0;                  // 0..1 pour le sifflement des turbos
    this.absActive = false;
    this.offroad = false;
    this.wheelSlip = 0;                   // 0..1 crissement
    this.tireTemps = { fl: C.tires.tempCold, fr: C.tires.tempCold, rl: C.tires.tempCold, rr: C.tires.tempCold };
    this.distance = 0;
    this.dt = 1 / 120;
  }

  get speedKMH() { return this.u * 3.6; }
  get vmax() { return this.speedKey ? C.vmaxKeyOn : C.vmaxKeyOff; }
  get gearRatio() {
    return this.gear === -1 ? C.gearbox.reverseRatio : C.gearbox.ratios[this.gear - 1];
  }

  // ---------------------------------------------------------------- Entrées
  setInputs({ throttleHeld, brakeHeld, steerTarget, handbrake }) {
    // Accélérateur progressif : montée lente, relâchement rapide (lever de pied).
    // Progressif mais réactif : pleine charge en ~0,3 s (launch control-like au clavier).
    this.throttle = damp(this.throttle, throttleHeld ? 1 : 0,
      throttleHeld ? 5.0 : 5.0, this.dt);
    this.brake = damp(this.brake, brakeHeld ? 1 : 0, 6.0, this.dt);
    // Direction : assistance variable — souple à l'arrêt, très ferme à 350+ km/h.
    const t = clamp(Math.abs(this.u) / C.steering.referenceSpeed, 0, 1);
    const rate = lerp(C.steering.rateLowSpeed, C.steering.rateHighSpeed, t);
    this.steer = damp(this.steer, clamp(steerTarget, -1, 1), rate, this.dt);
    this.handbrake = handbrake;
  }

  upshift() {
    if (this.gear >= 1 && this.gear < 7 && this.shiftTimer <= 0) this.requestShift(this.gear + 1);
  }
  downshift() {
    if (this.gear > 1 && this.shiftTimer <= 0) this.requestShift(this.gear - 1);
  }
  requestShift(newGear) {
    const old = this.gear;
    this.gear = newGear;
    this.shiftTimer = C.gearbox.shiftTime;
    if (this.onGearShift) this.onGearShift(newGear, old, true); // blow-off au passage "ù"
  }

  // ------------------------------------------------------------- Physique
  update(dt, surfaceGrip = 1.0) {
    this.dt = dt;
    const g = GRAVITY; // 9.81 m/s² exactement

    // ---- 0) Environnement (hors route = moins d'adhérence, plus de résistance)
    this.offroad = surfaceGrip < 0.8;
    const muLong = C.tires.gripLong * surfaceGrip;
    const muLat = C.tires.gripLat * surfaceGrip;

    // ---- 1) Aérodynamique active (vérins hydrauliques de l'aileron)
    const speed = Math.abs(this.u);
    let targetSpoiler = speed > C.aero.spoilerDeploySpeed ? C.aero.spoilerAngle : 0;
    this.airbrake = this.brake > C.aero.airbrakeTriggerBrake && speed > C.aero.airbrakeTriggerSpeed;
    if (this.airbrake) targetSpoiler = C.aero.airbrakeAngle;
    this.spoilerAngle = damp(this.spoilerAngle, targetSpoiler, C.aero.actuatorRate, dt);

    const q = 0.5 * C.aero.airDensity * speed * speed;              // pression dynamique
    const downforce = C.aero.downforceClA * q * (1 + this.spoilerAngle / 60);
    let dragCdA = C.aero.dragCdA;
    if (this.spoilerAngle > 5) dragCdA += C.aero.spoilerDragCdA * (this.spoilerAngle / C.aero.spoilerAngle);
    if (this.airbrake) dragCdA += C.aero.airbrakeCdA;
    const dragForce = dragCdA * q * Math.sign(this.u);
    const downforceAccel = downforce / C.mass;                       // "g" supplémentaire

    // ---- 2) Transfert de masse (charges par essieu, accélération du pas précédent)
    const staticFront = C.mass * g * (1 - C.staticRearLoad);
    const staticRear = C.mass * g * C.staticRearLoad;
    const transfer = C.mass * this.ax * C.cogHeight / C.wheelbase;   // >0 = accél. → arrière
    const loadFront = Math.max(200, staticFront - transfer) + downforce / 2;
    const loadRear = Math.max(200, staticRear + transfer) + downforce / 2;
    const loadTotal = loadFront + loadRear;

    // ---- 3) Moteur W16 : régime suivi des roues (embrayage DSG verrouillé)
    const totalRatio = this.gearRatio * C.gearbox.finalDrive;
    const wheelRPS = speed / (2 * Math.PI * C.wheelRadius);
    let rpmTarget = wheelRPS * totalRatio * 60;
    // Décollage : à l'arrêt en 1re/R, les turbos spoolent avec la pédale (glissement d'embrayage).
    if (Math.abs(this.gear) === 1 && speed < 12) rpmTarget = Math.max(rpmTarget, C.engine.idleRPM + this.throttle * 2600);
    this.rpm = expDamp(this.rpm, clamp(rpmTarget, C.engine.idleRPM, C.engine.redlineRPM), 18, dt);

    // Couple moteur → forces de traction. En marche arrière, ArrowDown devient l'accélérateur.
    const effectiveThrottle = this.gear === -1 ? this.brake : this.throttle;
    const effectiveBrake = this.gear === -1 ? this.throttle : this.brake;
    const shifting = this.shiftTimer > 0;
    if (shifting) this.shiftTimer -= dt;
    const limiterCut = this.rpm >= C.engine.redlineRPM;
    const limited = speed >= this.vmax || (this.gear === -1 && speed > 13.9); // bridage + marche arrière limitée ~50 km/h
    let engineTorque = (shifting || limiterCut || limited) ? 0 : engineTorqueAt(this.rpm) * effectiveThrottle;

    // Turbo : la pression monte avec la charge et le régime (sifflement audio).
    const boostTarget = (effectiveThrottle > 0.05 && !shifting) ? clamp((this.rpm - 1800) / 4200, 0, 1) * effectiveThrottle : 0;
    this.turboBoost = expDamp(this.turboBoost, boostTarget, 2.2, dt);

    let tractionForce = 0;
    if (this.gear !== 0) {
      tractionForce = engineTorque * totalRatio * C.gearbox.driveEfficiency / C.wheelRadius;
      // Limite d'adhérence pneus : en AWD, les 4 pneus transmettent (charge totale +
      // appui aéro) — c'est ce qui permet les 2,4 s de 0 à 100 km/h.
      const gripCap = muLong * loadTotal;
      const slip = clamp(Math.abs(tractionForce) / gripCap, 0, 2);
      this.wheelSlip = Math.max(0, slip - 1);                        // patinage au-delà de la limite
      tractionForce = gripCap * Math.tanh(slip);
      if (this.gear === -1) tractionForce = -Math.abs(tractionForce);
    }
    this.torqueOut = engineTorque;

    // ---- 5) Freins carbone-céramique + ABS + frein moteur
    let brakeForce = effectiveBrake * C.brakes.maxDecelForce * (this.u > 0 ? 1 : -1);
    if (this.handbrake) brakeForce += 8000 * Math.sign(this.u || 1);
    // ABS : jamais au-delà de l'adhérence totale ; pulsation quand on tape la limite.
    const absCap = muLong * loadTotal * 0.98;
    this.absActive = Math.abs(brakeForce) > absCap && speed > 2;
    if (this.absActive) {
      brakeForce = Math.sign(brakeForce) * absCap * (0.82 + 0.16 * Math.abs(Math.sin(performance.now() * 0.04)));
    }
    // Frein moteur + résistance au roulement (hors route : 5×).
    const engineBrake = (effectiveThrottle < 0.05 && this.gear > 0) ? Math.min(2500, this.rpm * 0.35) * Math.sign(this.u) : 0;
    const rolling = C.tires.rollingResistance * (this.offroad ? 5 : 1) * loadTotal * Math.sign(this.u || 1);

    // ---- 6) Intégration longitudinale
    const F = tractionForce - brakeForce - dragForce - engineBrake - rolling;
    this.ax = F / C.mass;
    this.u += this.ax * dt;
    if ((this.u <= 0 && F < 0 && Math.abs(this.u) < 0.15) || (this.u >= 0 && F > 0 && this.u < 0.15)) {
      this.u = Math.abs(this.u) < 0.15 && Math.abs(tractionForce) < 100 ? 0 : this.u;
    }
    this.distance += Math.abs(this.u) * dt;

    // ---- 7) Latéral : modèle bicycle + limite d'adhérence (sous-virage au-delà)
    const maxAngle = lerp(C.steering.maxAngleLowSpeed, C.steering.maxAngleHighSpeed,
      clamp(Math.abs(this.u) / C.steering.referenceSpeed, 0, 1));
    const steerAngle = this.steer * maxAngle;
    let rTarget = Math.abs(this.u) > 0.5 ? -(this.u / C.wheelbase) * Math.tan(steerAngle) : 0;
    const ayMax = muLat * (g + downforceAccel);
    const rMax = Math.abs(this.u) > 0.5 ? ayMax / Math.abs(this.u) : 50;
    // Au-delà de la limite : la voiture refuse de tourner plus (sous-virage) et dérive.
    this.r = expDamp(this.r, clamp(rTarget, -rMax, rMax), 6, dt);
    this.ay = this.r * this.u;
    this.wheelSlip = Math.max(this.wheelSlip, clamp(Math.abs(this.ay) / ayMax - 0.92, 0, 1));

    this.yaw += this.r * dt;
    const cos = Math.cos(this.yaw), sin = Math.sin(this.yaw);
    this.x += (this.u * sin - this.v * cos) * dt;
    this.z += (this.u * cos + this.v * sin) * dt;

    // ---- 8) Boîte : rétrogradage automatique au freinage / sous-régime
    if (this.gear > 1 && this.shiftTimer <= 0) {
      const rpmAfterDown = this.rpm * (C.gearbox.ratios[this.gear - 2] / C.gearbox.ratios[this.gear - 1]);
      const wantsDown = (this.brake > C.gearbox.autoDownshiftBrake) ||
        (this.throttle < 0.05 && this.rpm < 2100) ||
        (this.throttle > 0.7 && this.rpm < 2600 && rpmAfterDown < C.engine.redlineRPM - 400);
      if (wantsDown) this.requestShift(this.gear - 1); // blow-off également en rétrogradage auto
    }
    // ---- 9) Marche arrière : ArrowDown maintenu à l'arrêt ; retour en N avec ArrowUp
    if (this.u === 0 && this.gear >= 0) {
      this.reverseHoldTimer = brakeHeldCheck(this) ? this.reverseHoldTimer + dt : 0;
      if (this.reverseHoldTimer > 0.45) {
        const oldGear = this.gear;
        this.gear = -1;
        this.reverseHoldTimer = 0;
        if (this.onGearShift) this.onGearShift(-1, oldGear, false);
      }
    } else if (this.gear === -1 && this.u >= -0.05 && this.throttle > 0.1) {
      this.gear = 0; if (this.onGearShift) this.onGearShift(0, -1, false);
    }

    // ---- 10) Températures pneus (écrans TFT) : montent avec le travail, refroidissent
    const heat = (Math.abs(this.ay) / 12 + this.wheelSlip * 1.4 + this.brake * 0.25) * dt * 9;
    const cool = (C.tires.tempAmbient - 1) * dt * 0.012;
    for (const k of ['fl', 'fr', 'rl', 'rr']) {
      this.tireTemps[k] = clamp(this.tireTemps[k] + heat - cool, C.tires.tempAmbient, C.tires.tempHot + 15);
    }
  }
}

// Petit utilitaire : le frein est-il maintenu (pour la marche arrière) ?
function brakeHeldCheck(vehicle) {
  return vehicle.brake > 0.5 && Math.abs(vehicle.u) < 0.5;
}
