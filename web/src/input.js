// Entrées clavier — clavier français AZERTY, sans souris (codes physiques) :
//   Z / ArrowUp    : accélérateur (progressif)
//   S / ArrowDown  : frein (maintenu à l'arrêt → marche arrière)
//   Q / ArrowLeft  : tourner à gauche
//   D / ArrowRight : tourner à droite
//   Espace         : frein à main
//   ù (Quote)      : passage du rapport supérieur (DSG 1→7)
//   m (Semicolon/KeyM) : rétrograder (auto au freinage également)
//   A / E          : regarder à gauche / à droite dans l'habitacle
//   V              : regarder en arrière
//   C              : changer de caméra (cockpit → capot → externe)
//   R              : réinitialiser la voiture sur la route
//   K              : Speed Key (débridage 380 → 420 km/h)

export class InputManager {
  constructor() {
    this.keys = new Set();
    this.onUpshift = null;
    this.onDownshift = null;
    this.onSpeedKey = null;
    this.onCameraToggle = null;
    this.onReset = null;
    this.onPause = null; // touche Échap : menu pause

    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => this.keys.clear());
  }

  onKey(e, down) {
    // Empêche le défilement de la page avec les flèches et Espace.
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();

    if (down && !this.keys.has(e.code)) {
      if (e.code === 'Quote' || e.code === 'KeyU') this.onUpshift && this.onUpshift();        // ù
      if (e.code === 'Semicolon' || e.code === 'KeyM') this.onDownshift && this.onDownshift(); // m
      if (e.code === 'KeyK') this.onSpeedKey && this.onSpeedKey();
      if (e.code === 'KeyC') this.onCameraToggle && this.onCameraToggle();
      if (e.code === 'KeyR') this.onReset && this.onReset();
      if (e.code === 'Escape') this.onPause && this.onPause();
    }
    if (down) this.keys.add(e.code); else this.keys.delete(e.code);
  }

  get throttleHeld() { return this.keys.has('KeyZ') || this.keys.has('ArrowUp'); }
  get brakeHeld() { return this.keys.has('KeyS') || this.keys.has('ArrowDown'); }
  get handbrake() { return this.keys.has('Space'); }
  get steerTarget() {
    let s = 0;
    if (this.keys.has('KeyQ') || this.keys.has('ArrowLeft')) s -= 1;   // gauche
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) s += 1;  // droite
    return s;
  }
  get lookLeft() { return this.keys.has('KeyA'); }   // regarder à gauche
  get lookRight() { return this.keys.has('KeyE'); }  // regarder à droite
  get lookBack() { return this.keys.has('KeyV'); }   // regarder en arrière
}
