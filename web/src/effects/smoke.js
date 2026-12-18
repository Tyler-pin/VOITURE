// Effets dynamiques des pneus :
//  - fumée discrète (sprites additifs-gris) lors du dérapage / frein à main ;
//  - traces de gomme au sol (InstancedMesh de quads plats sombres, anneau
//    circulaire : les plus vieilles traces sont recyclées — 1 seul draw call).

import * as THREE from 'three';

/** Texture de fumée : puff radial doux avec grumeaux (canvas procédural). */
function makeSmokeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(235,235,238,0.85)');
  grad.addColorStop(0.55, 'rgba(210,212,216,0.38)');
  grad.addColorStop(1, 'rgba(200,202,206,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Pool de sprites de fumée : montent, grossissent, s'estompent. */
export class SmokePool {
  constructor(scene, count = 28) {
    this.items = [];
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: makeSmokeTexture(), transparent: true, opacity: 0,
        depthWrite: false, rotation: Math.random() * Math.PI * 2,
      });
      const s = new THREE.Sprite(mat);
      s.visible = false;
      s.scale.setScalar(0.5);
      scene.add(s);
      this.items.push({ sprite: s, life: 0, maxLife: 1, vel: new THREE.Vector3(), grow: 1 });
    }
    this._next = 0;
  }

  /** Émet un puff à pos (monde) : vel initiale, durée de vie, taille finale. */
  spawn(pos, vel, life = 1.1, size = 2.2, opacity = 0.4) {
    const it = this.items[this._next];
    this._next = (this._next + 1) % this.items.length;
    it.sprite.visible = true;
    it.sprite.position.copy(pos);
    it.vel.copy(vel);
    it.life = life;
    it.maxLife = life;
    it.grow = size;
    it.opacity = opacity;
  }

  update(dt) {
    for (const it of this.items) {
      if (it.life <= 0) continue;
      it.life -= dt;
      if (it.life <= 0) { it.sprite.visible = false; it.sprite.material.opacity = 0; continue; }
      const t = 1 - it.life / it.maxLife;
      it.sprite.position.addScaledVector(it.vel, dt);
      it.vel.y += 0.9 * dt;              // la fumée chaude monte
      it.vel.multiplyScalar(1 - 1.6 * dt); // freinée par l'air
      const s = 0.5 + it.grow * t;
      it.sprite.scale.setScalar(s);
      it.sprite.material.opacity = it.opacity * (1 - t) * Math.min(t * 8, 1);
    }
  }
}

/** Traces de gomme : quads plats noirs semi-transparents posés sur la route. */
export class SkidPool {
  constructor(scene, count = 140) {
    const geo = new THREE.PlaneGeometry(0.32, 1.1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x0a0a0c, transparent: true, opacity: 0.30, depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, count);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.capacity = count;
    this._next = 0;
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._up = new THREE.Vector3(0, 1, 0);
  }

  /** Pose une trace au sol à pos, orientée selon yaw du véhicule. */
  spawn(x, y, z, yaw) {
    this._q.setFromAxisAngle(this._up, yaw);
    this._m.compose(new THREE.Vector3(x, y + 0.035, z), this._q, new THREE.Vector3(1, 1, 1));
    if (this.mesh.count < this.capacity) {
      this.mesh.setMatrixAt(this.mesh.count, this._m);
      this.mesh.count++;
    } else {
      this.mesh.setMatrixAt(this._next, this._m); // anneau : recycle la plus ancienne
      this._next = (this._next + 1) % this.capacity;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
