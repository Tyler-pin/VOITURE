// Bugatti Chiron — données de reproduction fidèle (valeurs publiques constructeur).
// Toutes les unités SI sauf mention contraire (vitesses en m/s dans la physique).

// Gravité terrestre exacte (m/s²) — utilisée par toute la physique.
export const GRAVITY = 9.81;

export const CHIRON = {
  // ------------------------------------------------------------- Masse & géométrie
  mass: 1995,               // kg (à sec, constructeur)
  wheelbase: 2.711,         // m
  trackWidth: 1.70,         // m (approximative)
  cogHeight: 0.45,          // m, hauteur du centre de gravité
  staticRearLoad: 0.54,     // répartition poids avant/arrière (46/54)
  wheelRadius: 0.37,        // m — pneus Michelin Pilot Sport Cup 2 285/30 R20 arrière

  // ------------------------------------------------------------- Moteur W16 8.0 L
  engine: {
    idleRPM: 800,
    redlineRPM: 6900,
    maxPowerKW: 1103,        // 1 500 ch à ~6 700 tr/min
    // Couple : plateau de 1 600 Nm de 2 000 à 6 000 tr/min (constructeur),
    // montée progressive sous 2 000 (turbos en charge), chute après le rupteur.
    torqueCurve: [
      [800, 700], [1200, 1150], [1600, 1450], [2000, 1600],
      [6000, 1600], [6700, 1571], [6900, 1300], [7100, 900],
    ],
  },

  // ------------------------------------------------------------- Boîte DSG 7 + AWD
  gearbox: {
    // Rapports internes (ordres de grandeur réalistes pour la Chiron) ;
    // 7e × pont = 2.25 → ~420 km/h à 6 800 tr/min avec roues de 0.37 m.
    ratios: [3.64, 2.42, 1.82, 1.45, 1.18, 0.98, 0.75],
    reverseRatio: 3.40,
    finalDrive: 3.00,
    shiftTime: 0.09,         // s — double embrayage : quasi instantané, coupure de couple brève
    autoDownshiftBrake: 0.25, // niveau de frein déclenchant le rétrogradage automatique
    driveEfficiency: 0.88,   // pertes transmission AWD
    frontTorqueSplit: 0.35,  // transmission intégrale permanente (Haldex : majorité arrière)
  },

  // ------------------------------------------------------------- Aérodynamique
  aero: {
    dragCdA: 0.79,           // Cx 0.38 × surface frontale 2.07 m²
    downforceClA: 1.05,      // appui aérodynamique de base (m², coefficient global)
    spoilerDeploySpeed: 50,  // m/s (180 km/h) : aileron en mode handling
    spoilerAngle: 27,        // deg en mode déployé
    spoilerDragCdA: 0.12,    // traînée ajoutée en mode handling
    airbrakeAngle: 49,       // deg — mode aérofrein (Chiron : 49°)
    airbrakeCdA: 0.95,       // traînée ajoutée en aérofrein (décélération d'urgence)
    airbrakeTriggerBrake: 0.65,
    airbrakeTriggerSpeed: 27, // m/s (~100 km/h)
    actuatorRate: 65,        // deg/s — vérins hydrauliques
    airDensity: 1.204,
  },

  // ------------------------------------------------------------- Pneus & freins
  tires: {
    gripLong: 1.28,          // μ longitudinal sec (Michelin Pilot Sport Cup 2)
    gripLat: 1.25,           // μ latéral sec
    wetFactor: 0.62,
    offroadFactor: 0.45,
    rollingResistance: 0.014,
    // Températures simulées pour les écrans TFT (équilibre thermique en course).
    tempCold: 45, tempHot: 108, tempAmbient: 24,
  },
  brakes: {
    maxDecelForce: 24000,    // N — carbone-céramique (420 mm avant), ultra-puissant
  },

  // ------------------------------------------------------------- Limitations
  vmaxKeyOff: 380 / 3.6,     // 380 km/h sans Speed Key
  vmaxKeyOn: 420 / 3.6,      // 420 km/h avec Speed Key

  // ------------------------------------------------------------- Direction assistée
  steering: {
    maxAngleLowSpeed: 33 * Math.PI / 180,  // deg à l'arrêt
    maxAngleHighSpeed: 3.2 * Math.PI / 180, // deg à 350+ km/h — très ferme
    referenceSpeed: 97,       // m/s (~350 km/h) pour l'interpolation d'assistance
    rateLowSpeed: 3.2,        // rad/s de rampe de commande clavier à l'arrêt
    rateHighSpeed: 0.55,      // rampe à haute vitesse
  },
};

/** Couple moteur (Nm) à un régime donné : interpolation de la courbe W16. */
export function engineTorqueAt(rpm) {
  const c = CHIRON.engine.torqueCurve;
  if (rpm <= c[0][0]) return c[0][1];
  for (let i = 0; i < c.length - 1; i++) {
    const [r0, t0] = c[i], [r1, t1] = c[i + 1];
    if (rpm <= r1) return t0 + (t1 - t0) * (rpm - r0) / (r1 - r0);
  }
  return c[c.length - 1][1];
}

/** Puissance instantanée utilisée, en chevaux (affichage TFT). */
export function powerHP(torqueNm, rpm) {
  return (torqueNm * rpm * 2 * Math.PI / 60) / 745.7;
}
