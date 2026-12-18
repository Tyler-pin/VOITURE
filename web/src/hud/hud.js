// HUD (superposition écran) : combiné d'instruments inspiré de la Bugatti Chiron,
// affiché en bas à droite — jauge analogique graduée jusqu'à 500 km/h + vitesse
// numérique + rapport + barre de régime. La vitesse est calculée depuis le vecteur
// de vélocité du véhicule (sim.u = norme de la vitesse longitudinale en m/s → km/h).
// Le fond du cadran est pré-rendu une seule fois ; seule l'aiguille est redessinée.
// Style : panneau "verre dépoli" (glassmorphism) raccord avec la nouvelle interface.

const DEG = Math.PI / 180;
const SIZE = 280;

export class SpeedHud {
  constructor() {
    // Panneau verre dépoli qui englobe le cadran canvas.
    this.el = document.createElement('div');
    Object.assign(this.el.style, {
      position: 'fixed', right: '18px', bottom: '18px', zIndex: 5,
      width: (SIZE + 26) + 'px', height: (SIZE + 26) + 'px',
      pointerEvents: 'none', display: 'none',
      borderRadius: '50%',
      background: 'radial-gradient(circle at 32% 24%, rgba(70, 105, 150, 0.28), rgba(9, 13, 20, 0.72) 62%)',
      backdropFilter: 'blur(14px) saturate(1.3)',
      WebkitBackdropFilter: 'blur(14px) saturate(1.3)',
      border: '1px solid rgba(159, 196, 232, 0.18)',
      boxShadow: '0 18px 50px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.08)',
    });
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = SIZE;
    Object.assign(this.canvas.style, {
      position: 'absolute', left: '13px', top: '13px',
    });
    this.el.appendChild(this.canvas);
    this.g = this.canvas.getContext('2d');

    // Fond du cadran pré-rendu (graduations 0-500, chiffres, textes).
    this.bg = document.createElement('canvas');
    this.bg.width = this.bg.height = SIZE;
    this.drawDialFace(this.bg.getContext('2d'));

    this._last = 0;
  }

  show() { this.el.style.display = 'block'; }
  hide() { this.el.style.display = 'none'; }

  /** Cadran style Chiron : arc 250°, graduations 10 km/h, chiffres 100. */
  drawDialFace(g) {
    const cx = SIZE / 2, cy = SIZE / 2, R = SIZE / 2 - 10;
    g.clearRect(0, 0, SIZE, SIZE);
    g.fillStyle = 'rgba(8, 11, 16, 0.66)';
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(120, 150, 190, 0.30)';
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

  /** Mise à jour par frame (aiguille + chiffres + barre de régime). */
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

    // Aiguille (espace canvas : y vers le bas) — rouge au-delà de 380 (Speed Key).
    const a = a0 + (a1 - a0) * t;
    g.strokeStyle = kmh > 380 ? '#ff6a4a' : '#f2f2f2';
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

    // Barre de régime (RPM) : fin arc intérieur, passage au rouge près du rupteur.
    const rpmT = Math.min(Math.max(sim.rpm / 6900, 0), 1);
    const rRpm = R * 0.30;
    g.lineWidth = 5;
    g.lineCap = 'butt';
    g.strokeStyle = 'rgba(255,255,255,0.09)';
    g.beginPath(); g.arc(cx, cy + R * 0.16, rRpm, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
    g.strokeStyle = sim.rpm > 6300 ? '#ff6a4a' : '#4a8fd4';
    g.beginPath();
    g.arc(cx, cy + R * 0.16, rRpm, Math.PI * 1.15, Math.PI * 1.15 + Math.PI * 0.7 * rpmT);
    g.stroke();
    g.fillStyle = '#8b98a6';
    g.font = `${Math.round(SIZE * 0.042)}px "Segoe UI", sans-serif`;
    g.fillText(`${Math.round(sim.rpm)} tr/min`, cx, cy + R * 0.16);
  }
}
