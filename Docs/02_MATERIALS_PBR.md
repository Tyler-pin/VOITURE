# 02 — Matériaux PBR (rendu indiscernable du réel)

Pipeline : **Unreal 5.4, Lumen, Virtual Shadow Maps, TSR**. Tous les matériaux ci-dessous sont
`Lit`, `Shading Model Default` sauf mentions contraires. Aucune map custom sans besoin — le
photoréalisme vient du **calibrage des valeurs** et des **détails de micro-surface**.

Règles globales :
- Albedo : jamais de noir pur (< 0.02) ni de blanc saturé (> 0.95) ;
- Roughness : étalonner en sponges réelles — cuir 0.55-0.75, alu brossé 0.25-0.45, carbone 0.15-0.30 ;
- **Metallic** binaire (0 ou 1) sauf finitions ;
- Toujours ajouter une **micro-variation** de roughness (noise 512², amplitude ±0.06) : la surface
  parfaitement propre lit "CG", jamais réel.

---

## 1. Cuir du volant (avec grain et coutures)

- **Base Color** : texture photo-scannée 4K (pores visibles), sRGB ON, valeur ~0.05-0.08 (cuir noir).
- **Roughness** : 0.62 base + grain (même map albedo en canal roughness, amplitude 0.55-0.72).
  Les creux de grain brillent légèrement plus (cuir entretenu) : `Roughness = Base - Grain × 0.08`.
- **Normal** : bump grain 2-3 px (intensité 0.4 — un grain trop fort lit "caoutchouc").
- **Fuzz / Sheen** : Shading Model `Subsurface` (scatter 0.25, couleur 0.6,0.4,0.3) pour les tranches
  éclairées en contre-jour par le soleil bas : le cuir fin "rouge" sur les arêtes.
- **Coutures** : ajoutées en **mesh** (geometry la plus fidèle) + matériau fil (roughness 0.45,
  base 0.04) légèrement en relief ; l'usure du cuir (polissage des zones de contact) se peint dans
  une map "WearMask" qui **baisse** roughness de 0.62 → 0.42 sur le haut du volant et le côté conducteur.

## 2. Fibre de carbone (planches de bord)

- **Tissage** : texture 2K twill 2×2 (satin), tuilage 20×20 cm.
- **Base Color** : gris très sombre 0.03 avec le motif de tissage en variation ±0.01.
- **Metallic 0, Roughness 0.18-0.22 + vernis** : la vraie pièce intérieure est vernie —
  ajouter une couche claire : `Clear Coat 1.0`, `Clear Coat Roughness 0.08`, avec micro-rayures
  sur le clear coat (voir §6) pour briser les reflets parfaits.
- **Normal** : relief tissage très léger (0.15) — la laque gomme le relief réel.

## 3. Aluminium brossé (aérateurs, inserts)

- **Metallic 1.0**, **Base Color** 0.62-0.68 (alu anodisé sombre : 0.15).
- **Roughness anisotrope** : Unreal ne supporte pas l'anisotropie native en 5.4 → tricher :
  normal map de **stries linéaires** (broassage) très étirées (tuilage 1×64) intensité 0.08 +
  roughness 0.35 le long des stries. Le reflet "fumé" directionnel du soleil bas fait le rendu.
- Micro-rayures d'usage sur les zones de manipulation (levier, boutons) : mask + roughness -0.1.

## 4. Plastiques moussés (haut de planche, boutons)

- **Shading Model Subsurface** (scatter 0.1) : le PP moussé laisse passer la lumière rasante.
- **Base Color** 0.04 (noir mat), **Roughness 0.85-0.95**, texture "orange peel" en normal (0.2).
- Anti-reflet : aucun specular boost ; `Specular 0.35` (le PP absorbe).
- Grain très fin (noise 1-2 px) pour la peinture granulée, usure brillante sur boutons très utilisés.

## 5. Pare-brise (le matériau le plus important)

Shading Model `Thin Translucency` (ou surface transparente pour prototype rapide) :
- **Refraction** : IOR 1.52, épaisseur 0.4 cm.
- **Base Color** quasi noir 0.02, **Roughness 0.05** de base.
- **Salissures réalistes** (ce qui vend le verre) :
  1. **Micro-rayures** : normal map de stries aléatoires (essuie-glaces) concentrées dans la zone
     de balayage, intensité 0.05-0.1, visibles seulement en specular du soleil bas ;
  2. **Film de graisse** : roughness map avec zones "gaze" au-dessus du tableau de bord (0.08)
     contre 0.04 ailleurs — le halot du soleil sur la zone graisseuse est le vrai effet photoréaliste ;
  3. **Points d'impact** : 3-5 impacts de gravillons (masque, base color 0.15, roughness 0.3) ;
  4. **Bord habillage** : bande frittée (points) sur les 4 cm périphériques (base color 0.35,
     roughness 0.9, masque) ;
  5. **Reflet intérieur** : le tableau de bord doit rebondir sur la vitre — Lumen le fait si le
     pare-brise est `Translucency Reflections = Lumen/Ray Tracing` (`r.Lumen.TranslucencyReflections.FrontLayer`).
- **Lens flare du soleil** : PostProcess (guide 03), jamais dans le matériau.

## 6. Micro-rayures universelles (mask partagé)

Un seul masque "MicroScratches" (2K, noise + stries) est partagé et appliqué par paramètre :
- intensité par matériau (verre 0.1, laque 0.05, alu 0.08, cuir 0.0) ;
- roughness shift : `Roughness = Base × (1 - Mask × Intensity)` + micro-normal.

## 7. Asphalte (route)

- **Base Color** : photo-scannage 4K (pas de substance générée : les asphaltes générés lisent "prog"),
  tuilage 4×8 m par segment SplineMesh + **variation de teinte par instance** (vertex color
  aléatoire ±5 %) pour casser la répétition.
- **Roughness 0.75-0.95**, plus lisse dans les ornières de roulement (deux bandes sombres/brillantes
  le long de la voie : roughness -0.15 en masque linéaire).
- **Détails d'usure** (le cœur du réalisme) :
  - **fissures** : décalcomanies (Decal Actor) de fissures le long des accotements ;
  - **raccords de goudron** : décals "tar snakes" noirs brillants (roughness 0.3) ;
  - **marquages** : intégrés par masque dans le matériau route, base color 0.75 (blanc usé, jamais 1.0),
    roughness 0.65, **usure** : opacité 40-80 % aléatoire par segment + zones roues effacées ;
  - **plaques d'égout**, nids-de-poule légers : meshes Nanite enfouis.
- **Normal** : 0.6 intensité, granulométrie 2-4 mm visible en gros plan (raccord parallaxe si besoin
  en vue très proche via Parallax Occlusion Mapping sur la bande de 20 m devant le véhicule).

## 8. Végétation

- Arbres : Nanite sur troncs, feuillage en cartes orientées (LOD auto) avec
  `Subsurface = Foliage Mask` (Shading Model `Subsurface`, ou `Two Sided Foliage`).
- Base color feuillage **désaturé** (0.25,0.32,0.18) — le vert saturé lit "jeu vidéo" ;
  l'heure dorée réchauffe tout via le GI Lumen.
- **Wind** : World Position Offset léger (amplitude 2 cm à 3 m de haut, plus fort au sommet des arbres).
- Herbe haute : cartes 3 plans croisés, `Dithered LOD` transition, roughness 0.7.

## 9. Tableau de bord (jauges animées)

Un seul matériau maître "M_Dashboard_Gauges" avec paramètres pilotés par `UDashboardComponent` :
- **Aiguille RPM** : `Rotator` (Material Function `MakeMaterialAttribute_Rotator`) sur l'UV de
  l'aiguille, angle = `RPM01 × 270°` ;
- **Écran numérique** : Unlit (Shading Model `Unlit`) émissif 4×, texte "vitesse" en SDF texture
  (rendu hors ligne de la police dans un atlas) ou Material `Text Render` UV ;
- **Voyants** : émissif (ABS orange 1.0, huile rouge 1.0, feux de position vert) dont l'émissif est
  multiplié par `bABSActive`, `bOilWarning`, etc. ;
- **Rétroéclairage** : l'écran s'éclaire toujours (veilleuse) — jamais de tableau noir la nuit dorée.

## 10. Checklist "ça sent le faux"

| Symptôme | Correctif |
|---|---|
| Reflets parfaits partout | Ajouter micro-variation de roughness ±0.06 partout |
| Cuir lisse "vinyle" | Grain en normal + Sheen/SSS sur arêtes |
| Vitres "verre d'aquarium" | Film graisse + micro-rayures + reflets intérieurs Lumen |
| Route qui "tile" | Rotation/offset aléatoire par segment + decals d'usure |
| Végétation saturée | Désaturer albedo, laisser le soleil doré colorer |
| Plastiques brillants | Roughness 0.85+, Specular 0.35 |
