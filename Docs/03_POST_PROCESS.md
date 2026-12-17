# 03 — Post-traitement : exposition, DoF, grading

Tous les réglages se font dans un **PostProcessVolume** infini (Settings > World Settings) et,
pour la vue cockpit, dans les paramètres de `CockpitCamera` (priorité 1).

Objectif : une fin d'après-midi **méditerranéenne** — soleil chaud, ombres bleutées froides,
noirs profondément noirs (intérieur), blancs qui tiennent (route).

---

## 1. Exposition (le réglage n°1)

- **Metering Mode** : `Manual` — l'auto-exposition "pompe" en conduite (les tunnels, l'ombre des arbres).
- **Exposure Compensation** : `+1.2` (un œil adapté après 10 min de route voit "plus clair" que le
  photomètre).
- **Exposure Compensation Curve** : légère bosse à +0.3 dans les 0.3-0.7 EV pour remonter les
  demi-teintes (rendu "œil humain" plutôt que "capteur").
- **Min/Max EV** : 9.0 / 13.5 — verrouiller la plage : l'habitacle doit rester sombre mais lisible
  (voyants émissifs ressortent), l'extérieur chaud mais jamais cramé.
- Vérification : le pare-brise côté soleil doit clipper (255) **uniquement** dans le reflet du soleil
  lui-même ; la route ensoleillée reste sous 230.

## 2. Lens & bloom

- **Bloom Intensity** : 0.12 (subtil, jamais de glow arcade), Threshold 1.0.
- **Convolution Bloom** : OFF (trop "cinéma" en conduite continue).
- **Lens Flare** : via le PostProcess `Lens Flare Intensity 0.3` + l'asset `LensFlare` de l'éditeur
  placé **sur le soleil** (`LensFlareSource` sur le DirectionalLight) : flare fantôme discret
  (1-2 artefacts hexagonaux légers), **jamais** visible hors ligne de vue soleil.
- **Chromatic Aberration** : 0.02 aux bords uniquement (Start Edge 0.8) — les verres de visière
  d'objectif, pas un filtre Instagram.
- **Vignette** : 0.25, adoucie (le pare-brise lui-même cadre déjà).

## 3. Profondeur de champ (Cinematic DoF)

En vue cockpit, le DoF vend l'échelle : le volant proche **flotte** quand l'œil regarde la route.
- **Depth of Field Fstop** : 2.8 (œil humain détendu ≈ f/2.4-4).
- **Focus Distance** : pilote par `CockpitCamera` (Blueprint `SetManualFocusDistance`) —
  2 000 cm (la route) au repos ; accroche au tableau de bord (90 cm) au freinage fort via
  l'état de la caméra (gpitch) : la vision "s'accroche" à ce qu'on surveille.
- **Focal region / near transition** : 300 cm near, far infini.
- **Film Slope/Toe/Shoulder** : assombrir les transitions (voir grading) plutôt que de pousser le blur.

Attention : DoF coûteux — garder `bMobileHQGaussian = false`, Full Range, Quality 2.

## 4. Motion blur (crucial en cockpit)

- **Motion Blur Amount** : 0.5, **Max** 4.
- Les mains et le volant proche doivent garder un très léger flou en braquage rapide — c'est
  physiquement ce que fait l'œil. 0 = arcade sterile, > 0.8 = nausée.
- **Target FPS** : 60 ; au-dessus de 90 FPS, réduire Amount à 0.35.

## 5. Color grading (ASC CDL + tonemapper)

- **Film Tonemapper** : `FilmSlope 0.72`, `FilmToe 0.18`, `FilmShoulder 0.22`, `FilmBlackClip 0.0`,
  `FilmWhiteClip 0.08` — rendu "photographique", hautes lumières qui roulent (pas de clip brutal).
- **White Balance (Temp/Tint)** : 6 200 K / +4 (légèrement chaud global ; le soleil doré fait déjà le
  travail spectral).
- **Global Saturation** : 0.94 (retirer 6 % : les textures scannées sont déjà saturées).
- **Shadows** : teinte **froide** (R 0.96, G 0.98, B 1.06) — les ombres ciel bleu sont froides,
  c'est la signature de l'heure dorée réelle.
- **Midtones** : +0.02 sur R (chaud discret).
- **Highlights** : neutres, jamais orangés (le halot des hautes lumières doit rester blanc).
- **LUT optionnelle** : cuire une LUT 32×32 (DaVinci) après calibration sur 3 références photo
  (route océan fin d'après-midi) et l'assigner au volume.

## 6. Panneau de réglage recommandé (copier dans le volume)

| Paramètre | Valeur |
|---|---|
| Metering Mode | Manual |
| Exposure Compensation | 1.2 |
| Min/Max EV100 | 9.0 / 13.5 |
| Bloom Intensity | 0.12 |
| Lens Flare Intensity | 0.3 |
| Vignette Intensity | 0.25 |
| DoF FStop | 2.8 (Cinematic) |
| Motion Blur Amount | 0.5 |
| Film Slope / Toe / Shoulder | 0.72 / 0.18 / 0.22 |
| Temp / Tint | 6200 / +4 |
| Global Saturation | 0.94 |
| Shadows Color | (0.96, 0.98, 1.06) |
| Local Exposure | ON (Contrast 0.25, Blur 0.6) — sauve les détails de l'habitacle en contre-jour |
| Screen Space Reflections | Lumen (pas SSR legacy) |
| Ambient Occlusion | Lumen AO (Intensity 0.6) |

## 7. Path Tracing (vérification qualité / captures)

`r.PathTracing=1` est déjà activé : en éditeur, `View Mode > Path Tracing` compare la convergence
au rendu Lumen. Tout écart visible majeur (couleur de GI, réflexion des rétroviseurs) signale un
réglage Lumen à retoucher. Le Path Tracing n'est pas le rendu temps réel du prototype — c'est
**l'étalon de mesure**.

## 8. Checklist de validation "indiscernable du réel"

1. Aucune surface avec roughness parfaitement uniforme.
2. L'habitacle en contre-jour : le Local Exposure révèle le tableau de bord sans écraser le dehors.
3. Le reflet du tableau de bord existe sur le pare-brise (Lumen translucency).
4. Les ombres des arbres sont bleutées-froides, les zones soleil chaudes.
5. Motion blur présent sur la route à 100 km/h, absent sur le volant immobile.
6. En Path Tracing, l'écart de GI est < 10 %.
7. Le son "suit" la vue : filtre habitacle quand la caméra est dedans (réglé côté C++).
