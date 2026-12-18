// Audio immersif du W16, entièrement synthétisé (WebAudio) — aucun fichier requis :
//  - moteur : 3 oscillateurs (fondamentale + harmoniques) dont la fréquence suit le régime
//    (dominante ≈ régime/60 × 4 temps × 8 cylindres/2 … étalonnée pour sonner "W16 grave"),
//    volume selon la charge, filtre passe-bas qui s'ouvre avec les gaz ;
//  - turbos : bruit filtré en bande passante dont la fréquence glisse avec la pression
//    de suralimentation (sifflement des 4 turbos à l'accélération) ;
//  - blow-off : décharge brève (claquement sec de la soupape) à chaque changement de rapport ;
//  - vent : bruit large dont le gain suit v² (intense au-delà de 300 km/h) ;
//  - habitacle : bus maître passe-bas (~5 kHz) qui étouffe tout, réaliste derrière le verre.

export class W16Audio {
  constructor() {
    this.ctx = null;
    this.started = false;
  }

  /** À appeler sur un geste utilisateur (clic de démarrage) : politique autoplay. */
  start() {
    if (this.started) return;
    this.started = true;
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();

    // Bus maître : filtre habitacle + limiteur de confort.
    this.cabinFilter = ctx.createBiquadFilter();
    this.cabinFilter.type = 'lowpass';
    this.cabinFilter.frequency.value = 5200;
    this.cabinFilter.Q.value = 0.4;
    this.master = ctx.createGain();
    this.master.gain.value = 0.7;
    this.cabinFilter.connect(this.master).connect(ctx.destination);

    // ---------------------------------------------- Moteur : 3 couches d'oscillateurs
    this.engineGain = ctx.createGain();
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 900;
    this.engineGain.gain.value = 0.0;
    this.engineFilter.connect(this.engineGain).connect(this.cabinFilter);

    this.oscs = [];
    const layers = [
      { type: 'sawtooth', ratio: 1.0, gain: 0.55 },   // fondamentale grave (cœurs du W16)
      { type: 'square', ratio: 0.5, gain: 0.30 },     // sous-harmonique (ronflement)
      { type: 'sawtooth', ratio: 2.0, gain: 0.22 },   // harmonique 2 (morsure)
    ];
    for (const l of layers) {
      const osc = ctx.createOscillator();
      osc.type = l.type;
      osc.frequency.value = 60;
      const g = ctx.createGain();
      g.gain.value = l.gain;
      osc.connect(g).connect(this.engineFilter);
      osc.start();
      this.oscs.push({ osc, ratio: l.ratio });
    }

    // Bruit blanc partagé (turbos, vent, blow-off).
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const mkNoise = () => {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;
      src.start();
      return src;
    };

    // ------------------------------------------------------------------ Turbos
    this.turboFilter = ctx.createBiquadFilter();
    this.turboFilter.type = 'bandpass';
    this.turboFilter.frequency.value = 2200;
    this.turboFilter.Q.value = 6;
    this.turboGain = ctx.createGain();
    this.turboGain.gain.value = 0;
    mkNoise().connect(this.turboFilter).connect(this.turboGain).connect(this.cabinFilter);

    // --------------------------------------------------------------------- Vent
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 400;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    mkNoise().connect(this.windFilter).connect(this.windGain).connect(this.cabinFilter);

    // ----------------------------------------------------------------- Blow-off
    this.blowoffFilter = ctx.createBiquadFilter();
    this.blowoffFilter.type = 'bandpass';
    this.blowoffFilter.Q.value = 2;
    this.blowoffGain = ctx.createGain();
    this.blowoffGain.gain.value = 0;
    mkNoise().connect(this.blowoffFilter).connect(this.blowoffGain).connect(this.cabinFilter);

    // Démarrage : petit rush de régime moteur (signature du W16 au lancement).
    this.startRPMRush = 1.2;
  }

  /** Évènement blow-off (changement de rapport avec "ù" ou rétrogradage). */
  blowOff() {
    if (!this.started) return;
    const t = this.ctx.currentTime;
    this.blowoffGain.gain.cancelScheduledValues(t);
    this.blowoffGain.gain.setValueAtTime(0.55, t);
    this.blowoffGain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    this.blowoffFilter.frequency.setValueAtTime(4200, t);
    this.blowoffFilter.frequency.exponentialRampToValueAtTime(1100, t + 0.2);
  }

  /** Pause/reprise : coupe le bus maître en douceur (menu Échap). */
  setPaused(paused) {
    if (!this.started || !this.master) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(paused ? 0.0 : 0.7, t, 0.08);
  }

  /** Mise à jour par frame depuis l'état du simulateur. */
  update(sim, dt) {
    if (!this.started) return;
    const now = this.ctx.currentTime;

    // Fréquence moteur : dominante ~ rpm/60 × 4 (son grave caractéristique des 16 cylindres).
    const f0 = Math.max(sim.rpm / 60 * 4, 30);
    for (const l of this.oscs) l.osc.frequency.setTargetAtTime(f0 * l.ratio, now, 0.03);

    // Volume/filtre : charge (throttle) et régime ; coupure brève pendant le shift DSG.
    const load = sim.throttle;
    const shiftCut = sim.shiftTimer > 0 ? 0.25 : 1.0;
    const engineVol = (0.18 + 0.52 * load) * (0.45 + 0.55 * Math.min(sim.rpm / 6500, 1)) * shiftCut;
    this.engineGain.gain.setTargetAtTime(engineVol * 0.5, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(600 + load * 3200 + sim.rpm * 0.18, now, 0.06);

    // Turbos : sifflement qui monte avec la pression (turboBoost) et le régime.
    this.turboGain.gain.setTargetAtTime(sim.turboBoost * 0.16 * shiftCut, now, 0.08);
    this.turboFilter.frequency.setTargetAtTime(1600 + sim.turboBoost * 4200 + sim.rpm * 0.22, now, 0.06);

    // Vent : ∝ v², intense au-delà de 300 km/h, filtre qui s'ouvre.
    const v = Math.abs(sim.speedKMH) / 3.6;
    const windT = Math.min((v / 116) ** 2, 1.4); // 116 m/s = 420 km/h
    this.windGain.gain.setTargetAtTime(windT * 0.5, now, 0.15);
    this.windFilter.frequency.setTargetAtTime(250 + windT * 2100, now, 0.15);

    // Habitacle : à haute vitesse le flux d'air "ouvre" un peu le son.
    const openness = Math.min(v / 60, 1);
    this.cabinFilter.frequency.setTargetAtTime(5200 - openness * 2200, now, 0.2);

    // Rush de démarrage (montée à 2000 tr/min puis retombe au ralenti).
    if (this.startRPMRush > 0) {
      this.startRPMRush -= dt;
      const rush = Math.sin(Math.min(this.startRPMRush / 1.2, 1) * Math.PI);
      this.engineGain.gain.setTargetAtTime(0.35 * rush + engineVol * 0.5, now, 0.05);
    }
  }
}
