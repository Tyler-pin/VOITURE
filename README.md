# VoitureSim — Simulateur de conduite photoréaliste (UE 5.4)

Prototype jouable de simulateur de conduite automobile en **vue première personne (cockpit)**,
ciblant le **photoréalisme absolu** avec Unreal Engine 5.4 (Lumen, Nanite, Path Tracing, physique Chaos).

## Architecture

```
VoitureSim/
├── VoitureSim.uproject
├── Config/                        # Réglages moteur (Lumen, Nanite, TSR, audio, input)
│   ├── DefaultEngine.ini
│   ├── DefaultGame.ini
│   └── DefaultInput.ini
├── Docs/
│   ├── 01_SETUP_SCENE.md          # Configuration de la scène pas à pas
│   ├── 02_MATERIALS_PBR.md        # Matériaux PBR (cuir, carbone, alu brossé, pare-brise, asphalte…)
│   └── 03_POST_PROCESS.md         # Exposition, DoF, color grading, lens flare, motion blur
└── Source/VoitureSim/
    ├── Vehicle/
    │   ├── VoitureVehiclePawn            # Pawn véhicule : montage cockpit, input, câblage des sous-systèmes
    │   ├── VoitureVehicleMovementComponent # Courbe de couple, boîte manuelle/auto, ABS, adhérence par surface
    │   └── VoitureSurfaceDetectionComponent # Raycast roues → matériau physique (asphalte sec/mouillé, gravier)
    ├── Camera/
    │   └── CockpitCameraComponent        # Caméra yeux conducteur : inertie, forces G, vibrations châssis
    ├── Cockpit/
    │   ├── DashboardComponent            # Tableau de bord animé (vitesse, RPM, rapport, voyants) via MID
    │   ├── DriverHandsComponent          # Mains sur le volant : rotation braquage + passage des vitesses
    │   └── MirrorComponent               # Rétroviseurs temps réel (Planar Reflection) + qualité dynamique
    ├── Lighting/
    │   └── GoldenHourLightingManager     # Heure dorée : soleil, sky light, brouillard, exposition
    └── Audio/
        └── EngineAudioComponent          # Audio dynamique : moteur (RPM/charge), pneus, vent, roulement,
                                           # atténuation habitacle (filtre passe-bas)
```

## Principes techniques

- **Véhicule** : `AWheeledVehiclePawn` + `UChaosWheeledVehicleMovementComponent` (physique Chaos),
  courbe de couple réaliste, boîte 6 rapports manuelle ou automatique, ABS et transfert de masse natifs,
  adhérence multipliée par le matériau de surface détecté sous chaque roue.
- **Caméra** : `UCameraComponent` pilotée par les forces G (pitch/roll/offset longitudinal), vibrations
  procédurales (bruit indexé sur régime moteur + revêtement), FOV dynamique, restitution d'inertie amortie.
- **Tableau de bord** : paramètres de Material Instance Dynamic (aiguilles en rotation, écrans numériques,
  voyants ABS/huile/freins) mis à jour chaque frame depuis l'état du mouvement.
- **Audio** : couches (admission, échappement, roulement, crissement, vent) mixées selon RPM, charge,
  vitesse et surface, avec passe-bas d'habitacle.

## Compilation

1. Ouvrir `VoitureSim.uproject` (Unreal Engine 5.4+).
2. Générer les fichiers projet : clic droit sur `.uproject` → *Generate Visual Studio project files*
   (ou `Build/VoitureSim` via Live Coding).
3. Lire `Docs/01_SETUP_SCENE.md` pour assembler la scène (route, végétation, rétroviseurs, éclairage).

## Prototype Web jouable (Three.js)

Un prototype **jouable immédiatement dans le navigateur** (Bugatti Chiron : W16 1 500 ch,
DSG7 avec passage du rapport sur la touche « ù », aileron actif, cockpit complet, audio W16
synthétisé) se trouve dans [`web/`](web/README.md) :

```bash
cd web && python3 -m http.server 8000   # puis http://localhost:8000
```

## Statut

Code C++ de référence complet ; les assets binaires (`Content/`) sont à créer dans l'éditeur en suivant
les guides de `Docs/`.
