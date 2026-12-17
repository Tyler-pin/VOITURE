// Entrées clavier exactes demandées :
//   ArrowUp/Down : accélérateur / frein (+ marche arrière à l'arrêt)
//   ArrowLeft/Right : direction
//   "ù" : event.code === "Quote" (position physique de ù sur AZERTY) — passage supérieur
//   "m" : event.code === "Semicolon" sur AZERTY (M), "KeyM" sur QWERTY — rétrogradage
//   K : Speed Key (débridage 420), Espace : frein à main

export class InputManager {
  constructor() {
    this.keys = new Set();
    this.steerTarget = 0;
    this.onUpshift = null;
    this.onDownshift = null;
    this.onSpeedKey = null;

    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => this.keys.clear());
  }

  onKey(e, down) {
    // Empêche le défilement de la page avec les flèches et Espace.
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();

    if (down && !this.keys.has(e.code)) {
      if (e.code === 'Quote' || e.code === 'KeyU') this.onUpshift && this.onUpshift();      // ù
      if (e.code === 'Semicolon' || e.code === 'KeyM') this.onDownshift && this.onDownshift(); // m
      if (e.code === 'KeyK') this.onSpeedKey && this.onSpeedKey();
    }
    if (down) this.keys.add(e.code); else this.keys.delete(e.code);
  }

  get throttleHeld() { return this.keys.has('ArrowUp'); }
  get brakeHeld() { return this.keys.has('ArrowDown'); }
  get handbrake() { return this.keys.has('Space'); }
  get steerTarget() {
    let s = 0;
    if (this.keys.has('ArrowLeft')) s -= 1;
    if (this.keys.has('ArrowRight')) s += 1;
    return s;
  }
}
