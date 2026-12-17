// Jauges du cockpit Chiron.
//  - Compteur de vitesse analogique central gradué jusqu'à 500 km/h (signature Chiron) :
//    cadran peint une fois sur canvas, aiguille = mesh 3D fin (pas de redraw par frame).
//  - Deux écrans TFT (canvas textures, rafraîchis à 10 Hz) : RPM/rapport à gauche du
//    compteur, puissance instantanée (ch) et températures pneus à droite.

import * as THREE from 'three';

const DEG = Math.PI / 180;

export class Speedometer {
  constructor() {
    // Cadran (dessiné une seule fois).
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = 512;
    this.drawFace();
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;

    // Aiguille : fine lame blanche pivotant autour du centre.
    const needleGeo = new THREE.BoxGeometry(0.008, 0.17, 0.002);
    needleGeo.translate(0, 0.075, 0); // pivot à la base
    this.needle = new THREE.Mesh(
      needleGeo,
      new THREE.MeshBasicMaterial({ color: 0xf2f2f2 })
    );
    this.group = new THREE.Group();

    const face = new THREE.Mesh(
      new THREE.CircleGeometry(0.155, 48),
      new THREE.MeshBasicMaterial({ map: this.texture })
    );
    face.position.z = 0.001;
    this.group.add(face, this.needle);
    this.needle.position.z = 0.004;
  }

  /** Cadran 0-500 km/h : graduations 10 km/h, chiffres 100, style Chiron (fond carbone). */
  drawFace() {
    const g = this.canvas.getContext('2d');
    const R = 250, cx = 256, cy = 256;
    g.fillStyle = '#101318';
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();

    const a0 = -215 * DEG, a1 = 35 * DEG; // balayage 250° pour 0 → 500
    for (let v = 0; v <= 500; v += 10) {
      const a = a0 + (a1 - a0) * (v / 500);
      const major = v % 50 === 0, huge = v % 100 === 0;
      const r1 = R - (huge ? 34 : major ? 22 : 12);
      g.strokeStyle = huge ? '#e8e6e0' : '#8a8f96';
      g.lineWidth = huge ? 5 : major ? 3 : 1.5;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      g.lineTo(cx + Math.cos(a) * (R - 6), cy + Math.sin(a) * (R - 6));
      g.stroke();
      if (huge) {
        g.fillStyle = '#e8e6e0';
        g.font = 'bold 34px "Segoe UI", sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(String(v), cx + Math.cos(a) * (R - 68), cy + Math.sin(a) * (R - 68));
      }
    }
    g.fillStyle = '#8a8f96';
    g.font = '20px "Segoe UI", sans-serif';
    g.textAlign = 'center';
    g.fillText('km/h', cx, cy + 66);
    g.fillText('BUGATTI', cx, cy - 70);
    g.fillStyle = '#4a8fd4';
    g.font = 'bold 17px "Segoe UI", sans-serif';
    g.fillText('CHIRON', cx, cy + 96);
  }

  /** Met à jour l'aiguille (0-500 km/h). Le cadran est dessiné en espace canvas
   *  (y vers le bas) : l'angle 3D de l'aiguille = -angle canvas - 90°. */
  setSpeed(kmh) {
    const t = Math.min(Math.max(kmh, 0), 500) / 500;
    const a0 = -215 * DEG, a1 = 35 * DEG;
    const canvasAngle = a0 + (a1 - a0) * t;
    this.needle.rotation.z = -canvasAngle - Math.PI / 2;
  }
}

/** Écran TFT générique (canvas texture redessinée à intervalle régulier). */
export class TftScreen {
  constructor(width = 512, height = 256) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width; this.canvas.height = height;
    this.g = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.30, 0.15),
      new THREE.MeshBasicMaterial({ map: this.texture })
    );
    this._last = 0;
  }

  maybeUpdate(now, intervalMs, drawFn) {
    if (now - this._last < intervalMs) return;
    this._last = now;
    drawFn(this.g, this.canvas.width, this.canvas.height);
    this.texture.needsUpdate = true;
  }
}

/** Écran gauche : compte-tours (barre + chiffres), rapport, vitesse numérique. */
export function drawLeftTft(g, w, h, sim) {
  g.fillStyle = '#05070c';
  g.fillRect(0, 0, w, h);

  // Barre de régime.
  const t = Math.min((sim.rpm - 700) / (6900 - 700), 1);
  g.fillStyle = '#12203a';
  g.fillRect(30, 36, w - 60, 26);
  g.fillStyle = t > 0.88 ? '#e0433a' : '#4a8fd4';
  g.fillRect(30, 36, (w - 60) * t, 26);
  g.strokeStyle = '#2c3c55'; g.strokeRect(30, 36, w - 60, 26);

  g.fillStyle = '#dfe6ee';
  g.font = 'bold 64px "Segoe UI", sans-serif';
  g.textAlign = 'left';
  g.fillText(String(Math.round(sim.rpm / 10) * 10), 30, 130);
  g.font = '20px "Segoe UI", sans-serif';
  g.fillStyle = '#7d8896';
  g.fillText('RPM', 34, 156);

  // Rapport engagé (R, N, 1-7) au centre.
  g.textAlign = 'center';
  g.fillStyle = '#4a8fd4';
  g.font = '20px "Segoe UI", sans-serif';
  g.fillText('RAPPORT', w / 2, 156);
  g.fillStyle = '#ffffff';
  g.font = 'bold 84px "Segoe UI", sans-serif';
  g.fillText(sim.gear === -1 ? 'R' : sim.gear === 0 ? 'N' : String(sim.gear), w / 2, 120);

  // Vitesse numérique (petite, en bas à droite).
  g.textAlign = 'right';
  g.fillStyle = '#dfe6ee';
  g.font = 'bold 40px "Segoe UI", sans-serif';
  g.fillText(String(Math.round(Math.abs(sim.speedKMH))), w - 30, 130);
  g.fillStyle = '#7d8896';
  g.font = '18px "Segoe UI", sans-serif';
  g.fillText('km/h', w - 30, 156);
}

/** Écran droit : puissance instantanée (ch) + températures des 4 pneus. */
export function drawRightTft(g, w, h, sim, hpNow) {
  g.fillStyle = '#05070c';
  g.fillRect(0, 0, w, h);

  // Puissance utilisée en temps réel (jauge 0 → 1500 ch).
  const pt = Math.min(hpNow / 1500, 1);
  g.textAlign = 'left';
  g.fillStyle = '#7d8896';
  g.font = '20px "Segoe UI", sans-serif';
  g.fillText('PUISSANCE', 30, 34);
  g.fillStyle = '#dfe6ee';
  g.font = 'bold 44px "Segoe UI", sans-serif';
  g.fillText(`${Math.round(hpNow)} ch`, 30, 78);
  g.fillStyle = '#12203a';
  g.fillRect(30, 94, w - 60, 14);
  g.fillStyle = pt > 0.8 ? '#e0913a' : '#4a8fd4';
  g.fillRect(30, 94, (w - 60) * pt, 14);

  // Températures pneus (FL FR / RL RR), du bleu froid au rouge chaud.
  g.fillStyle = '#7d8896';
  g.font = '18px "Segoe UI", sans-serif';
  g.fillText('PNEUS °C', 30, 140);
  const names = ['AVG', 'AVD', 'ARG', 'ARD'];
  const keys = ['fl', 'fr', 'rl', 'rr'];
  names.forEach((nm, i) => {
    const temp = sim.tireTemps[keys[i]];
    const heat = Math.min(Math.max((temp - 45) / 70, 0), 1);
    const r = Math.round(70 + heat * 185), gr = Math.round(160 - heat * 110), b = Math.round(230 - heat * 200);
    g.fillStyle = `rgb(${r},${gr},${b})`;
    g.font = 'bold 26px "Segoe UI", sans-serif';
    g.fillText(`${Math.round(temp)}`, 150 + (i % 2) * 110, 170 + Math.floor(i / 2) * 40);
    g.fillStyle = '#5a6472';
    g.font = '15px "Segoe UI", sans-serif';
    g.fillText(nm, 92 + (i % 2) * 110, 170 + Math.floor(i / 2) * 40);
  });
}
