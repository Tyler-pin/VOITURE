# 01 — Configuration de la scène

Ce guide assemble le niveau jouable : route, décor, véhicule, habitacle, rétroviseurs et éclairage.
Unreal Engine **5.4.x**, projet `VoitureSim.uproject`.

---

## 1. Niveau et base monde

1. `File > New Level > Basic` (ou template Open World si vous visez le relief montagneux).
2. `Settings > World Settings` :
   - **GameMode Override** : `VoitureGameModeBase` (pawn = `AVoitureVehiclePawn`).
   - **Default Base Building Level / World Partition** : activer World Partition pour les grands terrains
     (`Window > World Partition > Build`), Runtime Hash grid 512 m.
3. Ajouter un **PostProcessVolume** couvrant tout le niveau (Infinite Extent) — réglages au guide `03_POST_PROCESS.md`.

## 2. Terrain et route

### Relief
- `Landscape` 1009×1009 quads, scale 100/100/100 (1 unité = 1 cm), import d'un heightmap
  (ou sculpt à la main) pour un **col de montagne** : vallée centrale encaissée, pentes 15-35°.
- Material Landscape : 3 couches (asphalte/n'accueille pas la végétation, terre, herbe) blendées par pente + masque route.

### Route (spline)
1. Créer une **Blueprint Actor "BP_Road"** contenant une **Spline** et des **Spline Mesh Components** asphalte.
   - Tangentes lissées (`SetTangent` auto, rayon de virage > 35 m pour rester crédible).
   - Spline Mesh : `Forward Axis = X`, `Collision` : `Use Complex as Simple` OFF, remplacer par un
     **convex simple** par segment (les tracés complexes détruisent la stabilité de la physique Chaos).
2. Largeur chaussée 700 cm + accotements 150 cm, épaule bitumée avant le talus.
3. Sur le matériau asphalte : tiler en 4×8 m par SplineMesh, rotations aléatoires ±3° par segment
   (casse la répétition), décalage UV aléatoire.
4. Marquages : décalés ou intégrés au matériau (mask) avec usure (voir `02_MATERIALS_PBR.md`).

### Glissières et mobilier
- Instanced Static Mesh (ISM) de poteaux tous les 400 cm côté ravin, glissière W-beam par SplineMesh.
- Nanite ON pour tous les meshes de mobilier statiques.

## 3. Végétation sans répétition visible

1. `Foliage > Foliage Type` par espèce (chêne, pin, buisson, herbe haute, rocher).
   - **Density** : arbres 6/100 m² hors route, herbe 220/100 m² près de la chaussée.
   - **Procedural exclusion** : masque route (peindre le masque "no foliage" sur le Landscape).
   - **Scale** : X/Y/Z min-max larges (0.7-1.4) + `Random rotation Yaw` + inclinaison Z ±2°.
   - **Nanite** activé sur les troncs ; feuillage en cartes (billboards) hiérarchiques pour le LOD 3+.
2. Pour l'herbe temps réel : `Landscape Grass Type` (Grass Density 150, culling distance 40 m).
3. Rochers : meshes sculptés (pas de tiling) placés en ISM le long des virages serrés.
4. Génération éditoriale : `Utility Blueprint` qui échantillonne la spline route et sème
   arbres/rochers avec `EditorUtilityLibrary` — garder les instances cuites dans la map (pas de runtime spawn).

## 4. Véhicule (chaos)

1. Créer un Blueprint `BP_SportCar` héritant de `AVoitureVehiclePawn`.
2. **Mesh (châssis)** : importer la carrosserie fbx (échelle cm, pivot au sol, axe X avant).
   - Collision : `Vehicle` — utiliser le preset **Chaos Vehicle Body** (box simple + roues raycast).
   - Physique : masse 1 380 kg, centre de masse abaissé (Z -25 cm), inertie auto.
3. **WheelSetups** (dans le composant `VoitureMovement`) : 4 roues
   - Rayon 34 cm, largeur 24 cm, suspension :
     - `Suspension Force Offset` 35 cm, `Natural Frequency` 1.6 Hz (avant) / 1.9 Hz (arrière),
     - `Damping Ratio` 0.75 (avant) / 0.85 (arrière) — amorti mais vivant,
     - débattement 14 cm.
   - Pneus : `Friction Multiplier` 1.0 (l'adhérence vient des PhysicalMaterials du sol).
4. **Moteur** : la courbe `EngineTorqueCurve` du composant est déjà calibrée (350 Nm à 4 700 tr/min).
   Boîte : ratios 3.6 / 2.4 / 1.8 / 1.4 / 1.15 / 0.95, differentiel 3.7, `Transmission Shift Time` 0.35 s.
5. **PhysicalMaterials du sol** (crucial pour l'adhérence réaliste) :
   - `PM_AsphaltDry` : friction 0.95, `SurfaceType` = SurfaceType1 ;
   - `PM_AsphaltWet` : friction 0.62, `SurfaceType` = SurfaceType2 ;
   - `PM_Gravel` : friction 0.55, `SurfaceType` = SurfaceType3 ;
   - les assigner aux matériaux de route/accotement, puis mapper dans
     `VoitureSurfaceDetectionComponent > MaterialToSurface` (SurfaceType1 → AsphaltDry, etc.).
6. **CockpitMesh** (`DashboardMesh`) : maillage habitacle avec sockets obligatoires :
   `EyeSocket` (hauteur yeux, ~70 cm au-dessus de l'assise), `SteeringWheelPivot`, `GearLever`,
   `MirrorInner`, `MirrorLeft`, `MirrorRight`.

## 5. Mains et AnimBP conducteur

1. Importer un squelette de conducteur (mains/avant-bras suffisent pour un prototype 1er personne).
2. AnimBP : état **Idle→Shift** ;
   - **Idle** : Two Bone IK main gauche vers `LeftHandIKTarget`, main droite vers `RightHandIKTarget`
     (les cibles sont créées par `UDriverHandsComponent` et suivent le volant) ;
   - **Shift** : déclenché quand `RightHandTarget` s'écarte de la jante (le composant l'anime déjà) :
     la main droite suit la cible vers `GearLever`.
3. Rendre le conducteur **invisible dans les rétroviseurs intérieurs** si le corps bas n'existe pas
   (sinon des mains flottantes apparaissent derrière la vitre : acceptable, voire souhaité).

## 6. Rétroviseurs (3 reflexions planaires)

1. Pour chaque miroir : `Add Component > Planar Reflection` sous le CockpitMesh, orienter la face
   réfléchissante **vers l'arrière du véhicule** (la normale plan doit pointer vers la vitre du miroir).
2. Position/rotation : intérieur derrière le pare-brise (il capte naturellement ce que le conducteur voit),
   latéraux sur les portes, plans inclinés de ~12° vers la chaussée.
3. Dans `BP_SportCar > Mirrors (MirrorComponent)` : `DesiredResolution 256`, `ScreenPercentage 75`,
   cacher de la réflexion : `CockpitCamera`, cibles IK.
4. Matériau du verre de miroir : `Reflection=1`, roughness 0.08, léger tint gris-bleu, micro-poussières
   sur les bords (voir `02_MATERIALS_PBR.md`).
5. **Coût** : 3 planar reflections = 3 passes scène. La régulation du `MirrorComponent` dégrade
   automatiquement si le FPS passe sous 40.

## 7. Éclairage (heure dorée)

1. Placer dans la map :
   - `DirectionalLight` (mobile) → référence dans `GoldenHourLightingManager.Sun`,
   - `SkyLight` (HDRI ciel méditerranéen fin d'après-midi, Real Time Capture ON) → `.Sky`,
   - `ExponentialHeightFog` → `.Fog`,
   - `VolumetricCloud` → `.Clouds`,
   - `SkyAtmosphere` (jamais touché par le gestionnaire, il suit le soleil automatiquement).
2. `GoldenHourLightingManager` : `StartSunElevationDeg 12`, `SunAzimuthDeg 235` (ouest),
   `SunIntensityLux 15000`, dérive optionnelle vers 4° d'élévation sur 10 minutes.
3. Lumen : `r.DynamicGlobalIlluminationMethod=1` est déjà fixé dans `DefaultEngine.ini`.
   Pour la fenêtre de tuning éditeur : `Console r.Lumen.Scene.FinalGatherQuality 1.0`.

## 8. Audio (5 couches)

1. Créer les boucles MetaSound (aucune tempo, départ/fin seamless) :
   `MS_EngineLow`, `MS_EngineHigh`, `MS_Exhaust`, `MS_TireRolling`, `MS_TireSqueal`, `MS_Wind`
   — exposer **aucun** paramètre : le `EngineAudioComponent` pilote volume/pitch/filtre côté jeu.
2. Créer l'asset `VoitureAudioLibrary` (PrimaryDataAsset) et y assigner les 6 sons.
3. Le `EngineAudioComponent` du pawn crée et mixe les couches ; l'atténuation habitacle
   (passe-bas 4,5 kHz) est appliquée automatiquement.

## 9. Contrôles par défaut

| Action | Touche |
|---|---|
| Accélérateur / frein | W / S (Z AZERTY, ↑ / ↓) |
| Braquage | A / D (← / →) |
| Frein à main | Espace |
| Monter / descendre rapport | E / Q |
| Marche arrière | R |
| Boîte manuelle ↔ auto | G |
| Clignotants | , / . |

Les mappings sont créés en code dans `AVoitureVehiclePawn::BuildInputAssets` — remplacer par des
assets IA/IMC éditables dans le menu options en production.
