# Prototype Web jouable — Bugatti Chiron (Three.js / WebGL)

Prototype **jouable immédiatement dans un navigateur**, sans installation : rendu WebGL
(Three.js), physique W16/DSG7 à pas fixe 120 Hz, audio 100 % synthétisé (WebAudio).

## Lancer

Les modules ES ne se chargent pas en `file://` — servir le dossier via HTTP :

```bash
cd web
python3 -m http.server 8000
# puis ouvrir http://localhost:8000
# (ou : npx serve .)
```

Cliquer sur l'écran de démarrage (débloque l'audio) : le W16 démarre avec son rush de régime.

## Contrôles

| Touche | Action |
|---|---|
| `Z` / `↑` | Accélérateur progressif (doser les 1 500 ch) |
| `S` / `↓` | Frein carbone-céramique (maintenu ~0,5 s à l'arrêt → **marche arrière**) |
| `Q` / `D` (ou `←` `→`) | Direction, assistance variable (souple à l'arrêt, très ferme à 350+) |
| `A` / `E` | Regarder à gauche / à droite dans l'habitacle |
| `V` | Regarder en arrière |
| `C` | Caméra : cockpit (défaut) → capot → externe |
| `ù` (code `Quote`, AZERTY) | **Passage du rapport supérieur** — DSG séquentielle 1→7 |
| `m` (code `Semicolon` AZERTY, `KeyM` QWERTY) | Rétrograder (auto au freinage également) |
| `K` | **Speed Key** : débridage 380 → 420 km/h |
| `Espace` | Frein à main (+ démarrage du jeu) |
| `R` | Remettre la voiture sur la route |

## Ce qui est simulé

- **W16 8.0 L quadriturbo** : plateau de couple 1 600 Nm de 2 000 à 6 000 tr/min,
  1 103 kW (1 500 ch) à ~6 700 tr/min, rupteur 6 900, coupure de couple DSG de 90 ms ;
- **Performances mesurées dans la sim** : 0–100 en ~2,7 s, 0–200 en ~6,5 s,
  **0–300 en 13,1 s** (constructeur : 13,1 s), Vmax 380/420 km/h ;
- **Aérodynamique active** : aileron hydraulique (déploiement auto > 180 km/h,
  **aérofrein 49°** au freinage d'urgence), appui qui augmente l'adhérence à haute vitesse ;
- **AWD** + transfert de masse, ABS pulsé, adhérence dégradée hors piste, gravité exacte 9,81 m/s² ;
- **Cockpit Chiron** : compteur analogique central 0-500 km/h (aiguille 3D), deux écrans TFT
  (RPM/rapport/vitesse + puissance instantanée en ch + températures pneus), console en "C"
  lumineuse avec 4 cadrans rotatifs, bouton de démarrage bleu, mains sur le volant qui
  partent sur le levier à chaque rapport ;
- **Rétroviseurs** intérieur + latéraux : rendu temps réel (render targets, alternés) ;
- **Audio W16** : fondamentale grave suivant le régime, sifflement des 4 turbos selon la
  pression, **blow-off (claquement sec) à chaque rapport "ù"**, vent en v² (> 300 km/h),
  étouffement habitacle par passe-bas.

## Architecture du code

```
web/src/
├── main.js               # Bootstrap rendu + boucle à pas fixe (120 Hz)
├── input.js              # Clavier exact (ù = code "Quote", m = "Semicolon"/"KeyM")
├── camera.js             # Tête conducteur : ressort amorti, forces G, vibrations, FOV
├── sim/
│   ├── chiron.js         # Données constructeur + courbe de couple W16
│   └── vehicle.js        # Physique : longitudinal, bicycle latéral, aéro active, ABS
├── world/world.js        # Circuit (2 lignes droites + sweepers), asphalte procédural,
│                         # forêt instanciée, glissières, heure dorée + ombres
├── cockpit/
│   ├── cockpit.js        # Habitacle 3D, rétroviseurs RTT, roues, aileron, mains
│   └── gauges.js         # Compteur 500 km/h (canvas + aiguille 3D), écrans TFT
└── audio/w16audio.js     # Moteur/turbos/blow-off/vent synthétisés + filtre habitacle
```

Le rendu "photoréaliste" navigateur s'appuie sur : tone mapping **ACES Filmic** + sortie
sRGB, **carte d'environnement PMREM générée depuis le ciel** (reflets naturels sur la
peinture vernie, le pare-brise et l'alu), **shadow maps 4096²** (ombres des montants dans
le cockpit et des arbres), brouillard exponentiel chaud, ciel de fin d'après-midi
(shader gradient + disque solaire), et matériaux **PBR procéduraux** (cuir pleine fleur,
Alcantara, carbone tressé verni, aluminium brossé, peinture métallisée biton à clearcoat).

Un **HUD compteur 0-500 km/h** (bas droite, canvas) double la jauge du tableau de bord :
vitesse réelle issue du vecteur de vélocité, rapport, style Chiron.
Les guides PBR/post-process UE5 (`../Docs/`) restent la référence qualité pour la version moteur.
