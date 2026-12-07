// Floating candles for the Great Hall: hundreds of slim candles hanging in the air at every height, thinning
// out up into the enchanted night sky, each with a small bright flame and a soft warm halo; they drift and
// bob gently, and the flames flicker. Also gives the hall's own (modelled) candle flames the same halo.
import * as THREE from 'three';

const HALL = { x0: -80.5, x1: -39.5, z0: 7.6, z1: 22.4, y0: 83.5 };
const COUNT = 400;
const roofY = (z) => 99.2 + 8.6 * Math.max(0, 1 - Math.abs(z - 15) / 9);   // underside of the gabled vault

function rand(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function haloTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,236,190,1)');
  r.addColorStop(0.18, 'rgba(255,196,110,0.55)');
  r.addColorStop(0.5, 'rgba(255,150,60,0.12)');
  r.addColorStop(1, 'rgba(255,140,50,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class HallCandles {
  constructor(scene, flameMeshes = []) {
    const rnd = rand(1337);
    this.group = new THREE.Group();
    this.group.name = 'HallFloatingCandles';
    // where every candle hangs: dense in the lower air, thinning (and smaller on screen) toward the sky;
    // the banners hang along both side walls up to ~y 88.5, so the low candles keep to the middle
    this.c = [];
    for (let i = 0; i < COUNT; i++) {
      const h = Math.pow(rnd(), 0.62);
      let z = HALL.z0 + rnd() * (HALL.z1 - HALL.z0);
      const top = roofY(z) - 1.3;
      const y = HALL.y0 + h * (top - HALL.y0);
      if (y < 89.2) z = 10.2 + rnd() * 9.6;
      const x = HALL.x0 + rnd() * (HALL.x1 - HALL.x0);
      this.c.push({ x, y: Math.min(y, roofY(z) - 1.3), z, len: 0.28 + rnd() * 0.34, ph: rnd() * 100, sp: 0.35 + rnd() * 0.5, amp: 0.06 + rnd() * 0.12 });
    }
    // wax: a slim cylinder, dim at the foot and warmly lit toward the flame (vertex colours, no lights)
    const wax = new THREE.CylinderGeometry(0.042, 0.046, 1, 10, 4, false);
    wax.translate(0, -0.5, 0);                                        // origin at the top (the wick)
    const col = [], p = wax.attributes.position, cA = new THREE.Color(0x2a1c10), cB = new THREE.Color(0xf0d6a2);
    for (let i = 0; i < p.count; i++) {
      const k = Math.pow(1 + p.getY(i), 2.4);                           // 0 at the foot -> 1 at the top
      const cc = cA.clone().lerp(cB, k);
      col.push(cc.r, cc.g, cc.b);
    }
    wax.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.wax = new THREE.InstancedMesh(wax, new THREE.MeshBasicMaterial({ vertexColors: true }), COUNT);
    // flame: a small bright teardrop, over the bloom threshold so it glows
    const fg = new THREE.SphereGeometry(0.03, 8, 6);
    fg.scale(1, 2.3, 1);
    fg.translate(0, 0.06, 0);
    const fm = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.1, 0.9), fog: false });
    this.flame = new THREE.InstancedMesh(fg, fm, COUNT);
    for (const m of [this.wax, this.flame]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
    // halos: one soft additive sprite per flame (the new candles first, then the hall's modelled ones)
    const fixed = this.flameCentres(flameMeshes);
    this.nFixed = fixed.length;
    const hp = new Float32Array((COUNT + fixed.length) * 3);
    fixed.forEach((v, i) => v.toArray(hp, (COUNT + i) * 3));
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.BufferAttribute(hp, 3).setUsage(THREE.DynamicDrawUsage));
    this.halo = new THREE.Points(hg, new THREE.PointsMaterial({
      map: haloTexture(), size: 0.75, sizeAttenuation: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, color: new THREE.Color(1.0, 0.82, 0.55), fog: true,
    }));
    this.halo.frustumCulled = false;
    this.group.add(this.wax, this.flame, this.halo);
    scene.add(this.group);
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3();
    this._e = new THREE.Euler();
    this.update(0, true);
  }

  /** centres of the separate flames in the hall's merged candle-flame meshes (vertices bucketed in 25 cm cells) */
  flameCentres(meshes) {
    const out = [], v = new THREE.Vector3();
    for (const mesh of meshes) {
      mesh.updateMatrixWorld(true);
      const pos = mesh.geometry.attributes.position, cells = new Map();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        const key = `${Math.round(v.x / 0.25)},${Math.round(v.y / 0.25)},${Math.round(v.z / 0.25)}`;
        const c = cells.get(key) || cells.set(key, { x: 0, y: 0, z: 0, n: 0 }).get(key);
        c.x += v.x; c.y += v.y; c.z += v.z; c.n++;
      }
      for (const c of cells.values()) out.push(new THREE.Vector3(c.x / c.n, c.y / c.n + 0.03, c.z / c.n));
    }
    // merge any that land in neighbouring cells of the same flame
    const merged = [];
    for (const p of out) if (!merged.some((q) => q.distanceToSquared(p) < 0.04)) merged.push(p);
    return merged;
  }

  /** t in seconds; only animates while the hall can be seen */
  update(t, force = false, camPos = null) {
    const inHall = !camPos || (camPos.x < -30 && camPos.x > -90 && camPos.z > 0 && camPos.z < 30 && camPos.y > 70 && camPos.y < 115);
    this.group.visible = inHall;
    if (!inHall && !force) return;
    const hp = this.halo.geometry.attributes.position.array;
    for (let i = 0; i < COUNT; i++) {
      const c = this.c[i];
      const by = Math.sin(t * c.sp + c.ph) * c.amp;
      const bx = Math.sin(t * c.sp * 0.6 + c.ph * 1.7) * 0.05;
      const tilt = Math.sin(t * c.sp * 0.8 + c.ph) * 0.05;
      this._p.set(c.x + bx, c.y + by, c.z);
      this._q.setFromEuler(this._e.set(tilt, 0, tilt * 0.6));
      this._m.compose(this._p, this._q, this._s.set(1, c.len, 1));
      this.wax.setMatrixAt(i, this._m);
      const fl = 0.85 + 0.12 * Math.sin(t * 9 + c.ph) + 0.07 * Math.sin(t * 23 + c.ph * 3);
      this._m.compose(this._p, this._q, this._s.set(fl, fl * (0.9 + 0.2 * Math.sin(t * 13 + c.ph)), fl));
      this.flame.setMatrixAt(i, this._m);
      hp[i * 3] = this._p.x; hp[i * 3 + 1] = this._p.y + 0.06; hp[i * 3 + 2] = this._p.z;
    }
    this.wax.instanceMatrix.needsUpdate = true;
    this.flame.instanceMatrix.needsUpdate = true;
    this.halo.geometry.attributes.position.needsUpdate = true;
  }
}
