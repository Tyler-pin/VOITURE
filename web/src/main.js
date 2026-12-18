// Point d'entrée : assembleur du simulateur Chiron.
// Boucle à pas de physique fixe (120 Hz) + rendu WebGL (tone mapping ACES filmique,
// ombres PCF douces) — le socle du rendu "indiscernable du réel" en navigateur.

import * as THREE from 'three';
import { ChironVehicle } from './sim/vehicle.js';
import { InputManager } from './input.js';
import { World } from './world/world.js';
import { Cockpit } from './cockpit/cockpit.js';
import { HeadCamera } from './camera.js';
import { W16Audio } from './audio/w16audio.js';
import { SpeedHud } from './hud/hud.js';

const PHYSICS_DT = 1 / 120;

function init() {
  // ------------------------------------------------------------------- Rendu
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; // tonemapper "photo" (cf. Docs/03 UE)
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();

  // ------------------------------------------------------- Monde + véhicule
  const world = new World(scene, renderer); // renderer → HDRI procédural (reflets)
  const sim = new ChironVehicle();
  const cockpit = new Cockpit(scene, renderer);
  const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 6000);
  const head = new HeadCamera(camera, cockpit.body);
  const audio = new W16Audio();
  const hud = new SpeedHud(); // combiné Chiron 0-500 km/h en bas à droite
  document.body.appendChild(hud.el);

  // Placer la voiture sur la ligne droite de départ, orientée selon la route.
  resetCar(sim, world);

  // -------------------------------------------------------------- Entrées
  const input = new InputManager();
  input.onUpshift = () => sim.upshift();          // touche ù (Quote)
  input.onDownshift = () => sim.downshift();      // touche m
  input.onSpeedKey = () => {
    sim.speedKey = !sim.speedKey;
    document.getElementById('speedkey').style.display = sim.speedKey ? 'block' : 'none';
  };
  input.onCameraToggle = () => head.toggleMode();  // touche C : cockpit/capot/externe
  input.onReset = () => resetCar(sim, world, true); // touche R
  sim.onGearShift = () => {
    cockpit.notifyShift();                        // main droite vers le levier
    audio.blowOff();                              // claquement de la soupape de décharge
  };

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // ---------------------------------------------------------- Boucle principale
  let last = performance.now();
  let accumulator = 0;
  const fpsEl = document.getElementById('fps');
  let fpsCount = 0, fpsTime = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    let dt = Math.min((now - last) / 1000, 0.1);
    last = now;

    // Regards dans l'habitacle (A/E/V) → caméra tête.
    head.camInput.lookLeft = input.lookLeft;
    head.camInput.lookRight = input.lookRight;
    head.camInput.lookBack = input.lookBack;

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

    // Pose du châssis dans le monde.
    cockpit.body.position.set(sim.x, 0, sim.z);
    cockpit.body.rotation.y = sim.yaw;
    // Assiette de caisse (tangage/roulis visuel léger ; la vraie dynamique est dans la sim).
    cockpit.body.rotation.x = THREE.MathUtils.degToRad(sim.ax * 0.35);
    cockpit.body.rotation.z = THREE.MathUtils.degToRad(-sim.ay * 0.25);

    // Caméra tête + jauges + miroirs + audio.
    head.update(sim, dt);
    cockpit.update(sim, dt, now);
    cockpit.renderMirrors(scene);
    world.updateShadow(sim.x, sim.z);
    audio.update(sim, dt);
    hud.update(sim, now); // compteur 0-500 km/h (bas droite)

    renderer.render(scene, camera);

    // Compteur FPS.
    fpsCount++; fpsTime += dt;
    if (fpsTime >= 0.5) {
      fpsEl.textContent = `${Math.round(fpsCount / fpsTime)} fps — ${Math.round(Math.abs(sim.speedKMH))} km/h`;
      fpsCount = 0; fpsTime = 0;
    }
  }

  // ------------------------------------------------------ Écran de démarrage
  // Démarrage à la touche ESPACE (le clic reste accepté en secours) :
  // le geste utilisateur débloque l'AudioContext, indispensable au son.
  const overlay = document.getElementById('start-overlay');
  let started = false;
  function startGame() {
    if (started) return;
    started = true;
    overlay.style.display = 'none';
    // Le son ne doit jamais empêcher le jeu de se lancer.
    try { audio.start(); } catch (e) { console.warn('Audio indisponible :', e); }
    requestAnimationFrame((t) => { last = t; frame(t); });
  }
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      startGame();
    }
  });
  overlay.addEventListener('click', startGame, { once: true });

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
