// Post-traitement : chaîne EffectComposer — rendu HDR (half-float, MSAA 4×)
// → Bloom subtil (phares LED, feu stop, reflets métalliques éclatants) →
// OutputPass (tone mapping ACES filmique + encodage sRGB).
//
// Le bloom reste discret (seuil haut) : seul ce qui dépasse la luminance du
// ciel de plein jour brille — les émissifs du véhicule et le disque solaire.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export function createPost(renderer, scene, camera) {
  const size = new THREE.Vector2();
  renderer.getSize(size);
  const dpr = renderer.getPixelRatio();

  // Cible HDR avec MSAA (WebGL2) : antialiasing conservé malgré le post-traitement.
  const rt = new THREE.WebGLRenderTarget(
    Math.round(size.x * dpr), Math.round(size.y * dpr),
    { samples: 4, type: THREE.HalfFloatType }
  );
  const composer = new EffectComposer(renderer, rt);

  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(size.clone(), 0.38, 0.55, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  return {
    composer,
    bloom,
    setSize(w, h) {
      composer.setSize(w, h);
      bloom.setSize(w, h);
    },
  };
}
