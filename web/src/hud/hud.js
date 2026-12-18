// HUD (superposition écran) : combiné d'instruments inspiré de la Bugatti Chiron,
// affiché en bas à droite — jauge analogique graduée jusqu'à 500 km/h + vitesse
// numérique + rapport. La vitesse est calculée depuis le vecteur de vélocité du
// véhicule (sim.u = norme de la vitesse longitudinale en m/s → km/h).
// Le fond du cadran est pré-rendu une seule fois ; seule l'aiguille est redessinée.

const DEG = Math.PI / 180;
const SIZE = 280;

export class SpeedHud {
  constructor() {
    this.el = document.createElement('div');
    Object.assign(this.el.style, {
      position: 'fixed', right: '18px', bottom: '18px', zIndex: 5,
      width: SIZE + 'px', height: SIZE + 'px', pointerEvents: 'none',
    });
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = SIZE;
    this.el.appendChild(this.canvas);
    this.g = this.canvas.getContext('2d');

    // Fond du cadran pré-rendu (graduations 0-500, chiffres, textes).
    this.bg = document.createElement('canvas');
    this.bg.width = this.bg.height = SIZE;
    this.drawDialFace(this.bg.getContext('2d'));

    this._last = 0;
  }

  /** Cadran style Chiron : arc 250°, graduations 10 km/h, chiffres 100. */
  drawDialFace(g) {
    const cx = SIZE / 2, cy = SIZE / 2, R = SIZE / 2 - 10;
    g.clearRect(0, 0, SIZE, SIZE);
    g.fillStyle = 'rgba(8, 11, 16, 0.82)';
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(120, 150, 190, 0.35)';
    g.lineWidth = 2;
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();

    const a0 = -215 * DEG, a1 = 35 * DEG;
    for (let v = 0; v <= 500; v += 10) {
      const a = a0 + (a1 - a0) * (v / 500);
      const major = v % 50 === 0, huge = v % 100 === 0;
      const r1 = R - (huge ? 30 : major ? 20 : 11);
      g.strokeStyle = huge ? '#e8e6e0' : '#7d8896';
      g.lineWidth = huge ? 4 : major ? 2.5 : 1.2;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      g.lineTo(cx + Math.cos(a) * (R - 6), cy + Math.sin(a) * (R - 6));
      g.stroke();
      if (huge) {
        g.fillStyle = '#cfd6de';
        g.font = `bold ${Math.round(SIZE * 0.068)}px "Segoe UI", sans-serif`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(String(v), cx + Math.cos(a) * (R - 52), cy + Math.sin(a) * (R - 52));
      }
    }
    g.fillStyle = '#7d8896';
    g.font = `${Math.round(SIZE * 0.05)}px "Segoe UI", sans-serif`;
    g.textAlign = 'center';
    g.fillText('km/h', cx, cy + R * 0.42);
    g.fillStyle = '#4a8fd4';
    g.font = `bold ${Math.round(SIZE * 0.045)}px "Segoe UI", sans-serif`;
    g.fillText('CHIRON', cx, cy - R * 0.35);
  }

  /** Mise à jour par frame (aiguille + chiffres). */
  update(sim, now) {
    // Redessine à ~30 Hz : largement suffisant pour l'œil, divise le coût canvas par 2.
    if (now - this._last < 33) return;
    this._last = now;

    const g = this.g, cx = SIZE / 2, cy = SIZE / 2, R = SIZE / 2 - 10;
    g.clearRect(0, 0, SIZE, SIZE);
    g.drawImage(this.bg, 0, 0);

    const kmh = Math.abs(sim.speedKMH);          // vitesse réelle = |vecteur vélocité|
    const a0 = -215 * DEG, a1 = 35 * DEG;
    const t = Math.min(Math.max(kmh, 0), 500) / 500;

    // Aiguille (espace canvas : y vers le bas).
    const a = a0 + (a1 - a0) * t;
    g.strokeStyle = '#f2f2f2';
    g.lineWidth = 4;
    g.lineCap = 'round';
    g.shadowColor = 'rgba(0,0,0,0.6)';
    g.shadowBlur = 4;
    g.beginPath();
    g.moveTo(cx - Math.cos(a) * 14, cy - Math.sin(a) * 14);
    g.lineTo(cx + Math.cos(a) * (R - 26), cy + Math.sin(a) * (R - 26));
    g.stroke();
    g.shadowBlur = 0;
    g.fillStyle = '#dfe4ea';
    g.beginPath(); g.arc(cx, cy, 7, 0, Math.PI * 2); g.fill();

    // Vitesse numérique + rapport.
    g.fillStyle = '#ffffff';
    g.font = `bold ${Math.round(SIZE * 0.13)}px "Segoe UI", sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(Math.round(kmh)), cx, cy + R * 0.18);
    g.fillStyle = '#4a8fd4';
    g.font = `bold ${Math.round(SIZE * 0.075)}px "Segoe UI", sans-serif`;
    g.fillText(sim.gear === -1 ? 'R' : sim.gear === 0 ? 'N' : String(sim.gear), cx, cy - R * 0.15);
  }
}
