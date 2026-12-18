// Textures et matériaux PBR procéduraux (aucun asset externe requis) :
// cuir pleine fleur surpiqué, Alcantara, fibre de carbone tressée vernie,
// aluminium brossé, peinture métallisée biton à vernis (clearcoat), verre.

import * as THREE from 'three';

/** Bruit fin répété sur un canvas (base commune des matériaux). */
function grain(g, size, amount, alpha = 1) {
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * amount;
    img.data[i] = Math.max(0, Math.min(255, img.data[i] + n));
    img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + n));
    img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + n));
    img.data[i + 3] = 255 * alpha;
  }
  g.putImageData(img, 0, 0);
}

function tex(canvas, repeat = 1) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Cuir pleine fleur : grain irrégulier + rides, map couleur + roughness + bump. */
export function makeLeather(base = '#191c22', size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  // Pores et rides : petites cellules irrégulières.
  for (let i = 0; i < 2600; i++) {
    const r = Math.random() * 2.2 + 0.6;
    g.fillStyle = `rgba(${Math.random() > 0.5 ? '255,255,255' : '0,0,0'}, ${Math.random() * 0.06 + 0.02})`;
    g.beginPath();
    g.ellipse(Math.random() * size, Math.random() * size, r, r * (0.6 + Math.random() * 0.8), Math.random() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  // Grandes rides de tension.
  g.strokeStyle = 'rgba(0,0,0,0.10)';
  for (let i = 0; i < 12; i++) {
    g.lineWidth = Math.random() * 1.5 + 0.4;
    g.beginPath();
    let x = Math.random() * size, y = Math.random() * size;
    g.moveTo(x, y);
    for (let s = 0; s < 6; s++) { x += (Math.random() - 0.5) * 60; y += (Math.random() - 0.5) * 60; g.lineTo(x, y); }
    g.stroke();
  }
  grain(g, size, 18);

  // Roughness map : le grain poli brille un peu plus (creux plus mats).
  const rc = document.createElement('canvas');
  rc.width = rc.height = size;
  const rg = rc.getContext('2d');
  rg.drawImage(c, 0, 0);
  const rimg = rg.getImageData(0, 0, size, size);
  for (let i = 0; i < rimg.data.length; i += 4) {
    const v = 150 + (rimg.data[i] / 255) * 60; // 0.59 → 0.82 de roughness
    rimg.data[i] = rimg.data[i + 1] = rimg.data[i + 2] = v;
  }
  rg.putImageData(rimg, 0, 0);

  const map = tex(c, 2);
  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 2);
  return new THREE.MeshStandardMaterial({
    map, roughnessMap, bumpMap: map, bumpScale: 0.6,
    color: 0xffffff, roughness: 1.0, metalness: 0.0,
  });
}

/** Alcantara : velours micro-fibre mat, toucher pêche, très diffuse. */
export function makeAlcantara(base = '#232a33', size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
    g.fillRect(Math.random() * size, Math.random() * size, 1, 1 + Math.random() * 2);
    g.fillStyle = `rgba(0,0,0,${Math.random() * 0.05})`;
    g.fillRect(Math.random() * size, Math.random() * size, 1, 1 + Math.random() * 2);
  }
  return new THREE.MeshStandardMaterial({
    map: tex(c, 3), roughness: 0.98, metalness: 0.0,
    bumpMap: tex(c, 3), bumpScale: 0.25,
  });
}

/** Fibre de carbone tressée (twill 2×2) vernie : MeshPhysicalMaterial + clearcoat. */
export function makeCarbon(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const cell = size / 8;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const horiz = (x + y) % 2 === 0;
      const grad = g.createLinearGradient(
        x * cell, y * cell,
        horiz ? (x + 1) * cell : x * cell,
        horiz ? y * cell : (y + 1) * cell
      );
      grad.addColorStop(0, '#0d0f13');
      grad.addColorStop(0.5, '#2e343e');
      grad.addColorStop(1, '#0d0f13');
      g.fillStyle = grad;
      g.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  grain(g, size, 8);
  return new THREE.MeshPhysicalMaterial({
    map: tex(c, 4), roughness: 0.32, metalness: 0.25,
    clearcoat: 0.9, clearcoatRoughness: 0.12,
    bumpMap: tex(c, 4), bumpScale: 0.15,
  });
}

/** Aluminium brossé : stries linéaires directionnelles, metalness 1. */
export function makeBrushedAluminum(size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#aeb4bc';
  g.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    const shade = 165 + (Math.random() - 0.5) * 46;
    g.fillStyle = `rgb(${shade},${shade + 4},${shade + 9})`;
    g.fillRect(0, y, size, 1);
  }
  const rough = document.createElement('canvas');
  rough.width = rough.height = size;
  const rg = rough.getContext('2d');
  for (let y = 0; y < size; y++) {
    const v = 96 + (Math.random() - 0.5) * 50;
    rg.fillStyle = `rgb(${v},${v},${v})`;
    rg.fillRect(0, y, size, 1);
  }
  const roughnessMap = new THREE.CanvasTexture(rough);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({
    map: tex(c, 1), roughnessMap, roughness: 1.0, metalness: 1.0,
  });
}

/** Peinture métallisée biton + vernis : MeshPhysicalMaterial à clearcoat. */
export function makeBodyPaint(primary = 0x10264e, secondary = 0x0b1220) {
  return {
    primary: new THREE.MeshPhysicalMaterial({
      color: primary, metalness: 0.72, roughness: 0.34,
      clearcoat: 1.0, clearcoatRoughness: 0.06,
      envMapIntensity: 1.1,
    }),
    secondary: new THREE.MeshPhysicalMaterial({
      color: secondary, metalness: 0.55, roughness: 0.42,
      clearcoat: 1.0, clearcoatRoughness: 0.1,
      envMapIntensity: 1.0,
    }),
  };
}

/** Pare-brise : verre physique fin (reflets d'environnement, légère teinte). */
export function makeWindshieldGlass() {
  return new THREE.MeshPhysicalMaterial({
    color: 0x88a0b4, metalness: 0.0, roughness: 0.04,
    transparent: true, opacity: 0.16, side: THREE.DoubleSide,
    clearcoat: 1.0, clearcoatRoughness: 0.03,
    envMapIntensity: 1.6,
    depthWrite: false,
  });
}

/** Vitres teintées de la Chiron : sombres, très réfléchissantes (env. PMREM). */
export function makeTintedGlass() {
  return new THREE.MeshPhysicalMaterial({
    color: 0x0a1016, metalness: 0.0, roughness: 0.05,
    transparent: true, opacity: 0.72, side: THREE.DoubleSide,
    clearcoat: 1.0, clearcoatRoughness: 0.04,
    envMapIntensity: 1.8,
    depthWrite: false,
  });
}
