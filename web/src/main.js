// Point d'entrée : assembleur du simulateur Chiron — vue 3ème personne façon GTA.
//
// Séquence : écran de chargement (progression réelle de la construction du monde)
// → menu principal (Espace) → boucle de jeu (physique 120 Hz + rendu post-traité).
// Chaîne de rendu : scène HDR (MSAA 4×) → bloom subtil → ACES filmique + sRGB.
//
// Architecture : sim (physique) · world (décor + ville + trafic-lights) · traffic
// (IA de circulation) · car (modèle Chiron + feux) · camera (poursuite GTA) ·
// effects (fumée + gomme) · audio · hud · post.

import * as THREE from 'three';
import { ChironVehicle } from './sim/vehicle.js';
import { InputManager } from './input.js';
import { World } from './world/world.js';
import { ChironModel } from './car/chiron.js';
import { ChaseCamera } from './camera.js';
import { W16Audio } from './audio/w16audio.js';
import { SpeedHud } from './hud/hud.js';
import { createPost } from './post.js';
import { SmokePool, SkidPool } from './effects/smoke.js';
import { Traffic } from './traffic/traffic.js';

const PHYSICS_DT = 1 / 120;
const $ = (id) => document.getElementById(id);

async function init() {
  // ------------------------------------------------------- Écran de chargement
  const loadFill = $('load-fill'), loadLabel = $('load-label'), loadPct = $('load-pct');
  const report = (p, label) => {
    const pct = Math.round(Math.min(1, Math.max(0, p)) * 100);
    loadFill.style.width = pct + '%';
    loadPct.textContent = pct + ' %';
    if (label) loadLabel.textContent = label;
  };
  report(0.02, 'Initialisation du moteur…');
  await new Promise((r) => setTimeout(r, 30));

  // ------------------------------------------------------------------- Rendu
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; // appliqué par OutputPass
  renderer.toneMappingExposure = 1.02;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 9000);

  // ------------------------------------------------------- Monde + véhicule
  report(0.05, 'Génération du monde ouvert…');
  const world = new World(scene, renderer); // renderer → HDRI procédural (reflets)
  await world.build((p, label) => report(0.05 + p * 0.72, label));

  report(0.8, 'Assemblage de la Bugatti Chiron…');
  await new Promise((r) => setTimeout(r, 30));
  const sim = new ChironVehicle();
  const car = new ChironModel(scene);

  // Caméra poursuite GTA : verrouillée derrière la voiture, jamais sous le sol.
  const chase = new ChaseCamera(camera, car.body, (x, z) => world.terrainHeight(x, z, 20));

  // Post-traitement : bloom subtil (phares LED, feu stop, reflets) + ACES.
  const post = createPost(renderer, scene, camera);

  // Effets pneus + trafic.
  const smoke = new SmokePool(scene, 28);
  const skid = new SkidPool(scene, 140);
  report(0.88, 'Mise en route du trafic…');
  await new Promise((r) => setTimeout(r, 30));
  const traffic = new Traffic(scene, world);

  const audio = new W16Audio();
  const hud = new SpeedHud(); // combiné Chiron 0-500 km/h en bas à droite
  hud.hide();
  document.body.appendChild(hud.el);

  // Placer la voiture sur la ligne droite de départ, orientée selon la route.
  resetCar(sim, world);
  report(0.97, 'Prêt.');

  // -------------------------------------------------------------- Entrées
  const input = new InputManager();
  input.onUpshift = () => sim.upshift();          // touche ù (Quote)
  input.onDownshift = () => sim.downshift();      // touche m
  input.onSpeedKey = () => {
    sim.speedKey = !sim.speedKey;
    $('speedkey').style.display = sim.speedKey ? 'block' : 'none';
  };
  input.onReset = () => {                          // touche R
    resetCar(sim, world, true);
    if (paused) setPaused(false);
  };
  input.onPause = () => {                          // touche Échap
    if (!started) return;
    setPaused(!paused);
  };
  sim.onGearShift = () => audio.blowOff();         // claquement de la soupape de décharge

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    post.setSize(window.innerWidth, window.innerHeight);
  });

  // ---------------------------------------------------------- Boucle principale
  let last = performance.now();
  let accumulator = 0;
  let started = false;
  let paused = false;
  let smokeTimer = 0;
  const fpsEl = $('fps');
  let fpsCount = 0, fpsTime = 0;

  function setPaused(value) {
    paused = value;
    $('pause').classList.toggle('hidden', !paused);
    try { audio.setPaused && audio.setPaused(paused); } catch (e) { /* l'audio ne bloque jamais le jeu */ }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;

    if (!paused) {
      // Commandes → rampe progressive (doser les 1 500 ch au clavier).
      sim.setInputs({
        throttleHeld: input.throttleHeld,
        brakeHeld: input.brakeHeld,
        steerTarget: input.steerTarget,
        handbrake: input.handbrake,
      });

      // Physique à pas fixe.
      accumulator += dt;
      let steps = 0;
      while (accumulator >= PHYSICS_DT && steps < 6) {
        const grip = world.surfaceGripAt(sim.x, sim.z);
        sim.update(PHYSICS_DT, grip);
        accumulator -= PHYSICS_DT;
        steps++;
      }

      // Collision glissante contre les glissières (jamais bloquée, jamais éjectée).
      world.constrainToRoad(sim);

      // Pose du châssis dans le monde.
      car.body.position.set(sim.x, 0, sim.z);
      car.body.rotation.y = sim.yaw;
      // Assiette de caisse (tangage/roulis visuel léger ; la dynamique est dans la sim).
      car.body.rotation.x = THREE.MathUtils.degToRad(sim.ax * 0.35);
      car.body.rotation.z = THREE.MathUtils.degToRad(-sim.ay * 0.25);

      // Trafic urbain (IA) — avant la caméra : peut repousser la Chiron en douceur.
      traffic.update(dt, sim);

      // Effets pneus : fumée + traces de gomme au dérapage / frein à main.
      smokeTimer -= dt;
      const slipping = sim.wheelSlip > 0.25 || (input.handbrake && Math.abs(sim.u) > 4);
      if (slipping && smokeTimer <= 0) {
        smokeTimer = 0.07;
        for (const wx of [-0.9, 0.9]) {
          const p = car.body.localToWorld(new THREE.Vector3(wx, 0.25, -1.4));
          smoke.spawn(p, new THREE.Vector3((Math.random() - 0.5) * 1.6, 0.6 + Math.random(), (Math.random() - 0.5) * 1.6),
            0.9 + Math.random() * 0.5, 2.0 + Math.random(), 0.34);
          skid.spawn(p.x, 0, p.z, sim.yaw);
        }
      }
      smoke.update(dt);

      // Caméra poursuite + modèles + monde + audio + HUD.
      car.update(sim, dt);
      chase.update(sim, dt);
      world.update(sim.x, sim.z, dt);
      audio.update(sim, dt);
      hud.update(sim, now); // compteur 0-500 km/h (bas droite)
    }

    post.composer.render();

    // Compteur FPS.
    fpsCount++; fpsTime += dt;
    if (fpsTime >= 0.5) {
      fpsEl.textContent = `${Math.round(fpsCount / fpsTime)} fps — ${Math.round(Math.abs(sim.speedKMH))} km/h`;
      fpsCount = 0; fpsTime = 0;
    }
  }

  // ------------------------------------------------------ Écrans de démarrage
  // Chargement terminé → menu principal. Espace démarre (le geste utilisateur
  // débloque l'AudioContext, indispensable au son) ; le clic reste accepté.
  const loadingEl = $('loading'), menuEl = $('menu');
  loadingEl.classList.add('hidden');
  menuEl.classList.remove('hidden');

  function startGame() {
    if (started) return;
    started = true;
    menuEl.classList.add('hidden');
    hud.show();
    // Le son ne doit jamais empêcher le jeu de se lancer.
    try { audio.start(); } catch (e) { console.warn('Audio indisponible :', e); }
    requestAnimationFrame((t) => { last = t; frame(t); });
  }

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      if (!started) startGame();
      else if (paused) setPaused(false); // Espace reprend aussi depuis la pause
    }
  });
  menuEl.addEventListener('click', startGame, { once: true });

  report(1, 'Prêt.');
  // Signal pour l'auto-diagnostic de index.html : le moteur est prêt, Espace fonctionne.
  window.__CHIRON_READY = true;
}

/** Replace la voiture sur la route (départ ou récupération avec R). */
function resetCar(sim, world, keepState = false) {
  const pts = world.roadPoints;
  let idx = 0;
  if (keepState) {
    ({ index: idx } = world.distanceToRoad(sim.x, sim.z, world._lastRoadIndex));
  }
  const p = pts[idx];
  const pNext = pts[(idx + 4) % pts.length];
  sim.x = p.x; sim.z = p.z;
  sim.yaw = Math.atan2(pNext.x - p.x, pNext.z - p.z);
  if (!keepState) {
    sim.u = sim.v = sim.r = 0;
    sim.gear = 1;
    sim.rpm = 800;
    sim.throttle = sim.brake = sim.steer = 0;
    sim.spoilerAngle = 0;
  } else {
    sim.u = 0; sim.r = 0; sim.v = 0;
  }
}

init();
