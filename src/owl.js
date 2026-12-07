// The owl: its own transparent canvas above the castle and the page.
// Flies a spline, banks into turns, flaps faster when climbing or hovering, glides when diving,
// carries a parcel and lets it drop.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class Owl {
  constructor(canvas) {
    this.canvas = canvas;
    this.ready = false;
    this.active = false;
    this.flights = [];
  }

  async load() {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.1;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 200);
    this.camera.position.set(0, 0, 14);
    this.scene.add(new THREE.HemisphereLight(0xc8d6ff, 0x3a2410, 1.4));
    const key = new THREE.DirectionalLight(0xffd2a0, 2.6);
    key.position.set(-4, 6, 8);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fb8ff, 2.2);
    rim.position.set(5, 3, -6);
    this.scene.add(rim);

    const gltf = await new GLTFLoader().loadAsync('/models/owl/scene.gltf');
    const model = gltf.scene;
    // normalise: ~2.2 units wing span, centred
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const s = 2.2 / Math.max(size.x, size.z, size.y);
    model.scale.setScalar(s);
    box.setFromObject(model);
    const c = box.getCenter(new THREE.Vector3());
    model.position.sub(c);
    model.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; if (o.material) o.material.side = THREE.DoubleSide; } });

    // orient: the clip's forward axis is found from the skeleton (head vs tail) once the pose is applied
    this.pivot = new THREE.Group();   // flight direction frame (+Z forward after lookAt)
    this.bank = new THREE.Group();    // roll / pitch
    this.fix = new THREE.Group();     // model axis fix
    this.fix.add(model);
    this.bank.add(this.fix);
    this.pivot.add(this.bank);
    this.scene.add(this.pivot);
    this.pivot.visible = false;

    this.mixer = new THREE.AnimationMixer(model);
    this.action = this.mixer.clipAction(gltf.animations[0]);
    this.action.play();
    this.mixer.update(0.01);
    this.fix.rotation.set(0, OWL_YAW, 0);

    this.parcel = makeParcel();
    this.setSize(1, 1);
    this.parcel.visible = false;
    this.scene.add(this.parcel);

    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.ready = true;
  }

  resize() {
    if (!this.renderer) return;
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.halfW = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.position.z * this.camera.aspect;
    this.halfH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.position.z;
  }

  /** screen-space point (px) -> world point on the z = 0 plane */
  toWorld(x, y, z = 0) {
    const nx = (x / window.innerWidth) * 2 - 1, ny = -(y / window.innerHeight) * 2 + 1;
    const d = this.camera.position.z - z;
    const hh = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * d;
    return new THREE.Vector3(nx * hh * this.camera.aspect, ny * hh, z);
  }

  /**
   * Fly a path. pts: Vector3 control points; dur seconds; opts.dropAt (0-1) releases the parcel,
   * opts.carry shows the parcel in the talons; opts.onDrop(landing screen point), opts.onDone.
   */
  fly(pts, dur, opts = {}) {
    if (!this.ready) return;
    this.cancel();
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    this.flight = { curve, dur, t: 0, opts, dropped: false, prevTan: curve.getTangentAt(0) };
    this.pivot.visible = true;
    this.parcel.visible = !!opts.carry;
    this.parcel.userData.falling = false;
    this.start();
  }

  cancel() {
    this.flight = null;
    if (this.pivot) this.pivot.visible = false;
    if (this.parcel) { this.parcel.visible = false; this.parcel.userData.falling = false; }
  }

  start() {
    if (this.active) return;
    this.active = true;
    this.last = performance.now();
    const loop = () => {
      if (!this.active) return;
      requestAnimationFrame(loop);
      const now = performance.now();
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.tick(dt);
    };
    requestAnimationFrame(loop);
  }

  tick(dt) {
    const f = this.flight;
    if (f) {
      f.start = f.start || performance.now();
      f.t = (performance.now() - f.start) / 1000 / f.dur;          // wall clock, so a slow frame never stretches the flight
      const u = Math.min(1, f.t);
      const k = f.opts.easing ? f.opts.easing(u) : u;
      const p = f.curve.getPointAt(k);
      const tan = f.curve.getTangentAt(Math.min(0.999, k + 0.001));
      this.pivot.position.copy(p);
      _m.lookAt(_o.set(0, 0, 0), _t.copy(tan).negate(), _up.set(0, 1, 0));
      _q.setFromRotationMatrix(_m);
      this.pivot.quaternion.slerp(_q, Math.min(1, dt * 6));
      // bank into the turn, pitch with the climb
      const turn = f.prevTan.clone().cross(tan).y;
      const roll = THREE.MathUtils.clamp(-turn * 60, -0.9, 0.9);
      this.bank.rotation.z += (roll - this.bank.rotation.z) * Math.min(1, dt * 4);
      f.prevTan.copy(tan);
      // wings: climbing or hovering = fast flaps, diving = slow glide
      const climb = tan.y;
      const hover = f.opts.hoverAt && Math.abs(u - f.opts.hoverAt) < 0.12;
      const speed = hover ? 1.6 : climb > 0.15 ? 1.35 : climb < -0.25 ? 0.35 : 0.85;
      this.action.timeScale += (speed - this.action.timeScale) * Math.min(1, dt * 3);
      // a little bob in time with the flaps
      this.bank.position.y = Math.sin(performance.now() / 1000 * Math.PI * 2 * 1.75 * this.action.timeScale) * 0.05;

      if (this.parcel.visible && !this.parcel.userData.falling) {
        this.parcel.position.copy(p).add(_t.set(0, -this.hang, 0));
        this.parcel.rotation.set(0, this.pivot.rotation.y, Math.sin(performance.now() / 260) * 0.15);
      }
      if (f.opts.dropAt !== undefined && !f.dropped && u >= f.opts.dropAt) {
        f.dropped = true;
        this.parcel.userData.falling = true;
        this.parcel.userData.v = new THREE.Vector3(tan.x * 1.2, -0.4, tan.z * 1.2);
        this.parcel.userData.spin = new THREE.Vector3(1.6, 2.2, 0.8);
        this.parcel.userData.floor = f.opts.dropFloor ?? -1.2;
        this.parcel.userData.bounced = 0;
      }
      if (u >= 1) {
        this.flight = null;
        this.pivot.visible = false;
        // a parcel still in the talons leaves with the owl (it must not hang on in the sky)
        if (!this.parcel.userData.falling) this.parcel.visible = false;
        f.opts.onDone && f.opts.onDone();
      }
    }
    // parcel physics
    const pc = this.parcel;
    if (pc.visible && pc.userData.falling) {
      const ud = pc.userData;
      ud.v.y -= 9.8 * dt * 0.8;
      pc.position.addScaledVector(ud.v, dt);
      pc.rotation.x += ud.spin.x * dt; pc.rotation.y += ud.spin.y * dt; pc.rotation.z += ud.spin.z * dt;
      if (pc.position.y < ud.floor) {
        pc.position.y = ud.floor;
        if (ud.bounced < 1) {
          ud.v.y = -ud.v.y * 0.32; ud.v.x *= 0.5; ud.v.z *= 0.5; ud.spin.multiplyScalar(0.3); ud.bounced++;
        } else {
          ud.falling = false;
          const scr = pc.position.clone().project(this.camera);
          const sx = (scr.x * 0.5 + 0.5) * window.innerWidth, sy = (-scr.y * 0.5 + 0.5) * window.innerHeight;
          this.onParcelLand && this.onParcelLand(sx, sy);
          // the parcel bursts open into the letter: shrink away
          const t0 = performance.now();
          const shrink = () => {
            const k = Math.min(1, (performance.now() - t0) / 450);
            pc.scale.setScalar(this.parcelK * (1 - ease(k)));
            if (k < 1) requestAnimationFrame(shrink); else { pc.visible = false; pc.scale.setScalar(this.parcelK); }
          };
          shrink();
        }
      }
    }
    this.mixer.update(dt);
    this.renderer.render(this.scene, this.camera);
    if (!this.flight && !pc.visible) {
      this.active = false;
      this.renderer.clear();
    }
  }

  /** owl scale (1 = 2.2 units) and parcel scale; the parcel hangs just under the talons */
  setSize(k, pk) {
    this.pivot.scale.setScalar(k);
    this.parcelK = pk;
    this.parcel.scale.setScalar(pk);
    this.hang = 0.44 * k + 0.18 * pk;
  }

  // ---------------------------------------------------------------- choreography
  /**
   * Owlery: the owl flies up out of the spiral stairwell (below the banister, bottom right), wheels one
   * round deep through the tower, comes forward to hover, drops the parcel (it opens into the contact
   * letter) and leaves through the far side.
   */
  deliver({ onLand } = {}) {
    const tanH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)), A = this.camera.aspect, cz = this.camera.position.z;
    // a point given in screen terms (-1..1 across, -1..1 up) at depth z
    const P = (nx, ny, z) => { const hh = tanH * (cz - z); return new THREE.Vector3(nx * hh * A, ny * hh, z); };
    const HOVER = 9;
    const pts = [
      P(0.62, -1.7, -3),          // down in the stairwell, out of sight
      P(0.55, -0.75, -6),         // up past the banister
      P(0.3, 0.2, -12),           // climbing into the tower
      P(-0.45, 0.5, -22),         // the round: left and away...
      P(-0.55, 0.45, -36),
      P(0.05, 0.6, -46),          // ...across the far side of the tower...
      P(0.6, 0.45, -36),
      P(0.65, 0.25, -22),         // ...and back round on the right
      P(0.3, 0.12, -15),
      P(0.0, 0.1, -12),           // HOVER over the drop point
      P(-0.2, 0.22, -14),
      P(-0.75, 0.55, -26),
      P(-1.6, 0.85, -40),
    ];
    // arc-length position of the hover point, then an easing that slows the owl right there
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    const L = curve.getLengths(600);
    const uh = L[Math.round((HOVER / (pts.length - 1)) * 600)] / L[600];
    const easing = slowAround([[uh, 0.045, 0.82], [0.0, 0.09, 0.6]]);   // hover, and a laboured climb out of the stairwell
    this.onParcelLand = (x, y) => onLand && onLand(x, y);
    const fit = Math.min(1, A / 1.25);              // narrow (phone) screens get a smaller bird so it still fits
    this.setSize(OWLERY_OWL * fit, OWLERY_PARCEL * fit);
    const drop = P(0, -0.12, -12).y;                // the parcel lands a little below screen centre
    const th = easingInv(easing, uh);               // dropAt / hoverAt are measured in flight time
    this.fly(pts, 11, { carry: true, dropAt: th + 0.01, hoverAt: th, dropFloor: drop, easing });
  }

  /** Dispatch: an owl crosses the screen (from the page's DISPATCH OWL / SEND THE OWL buttons). */
  dispatch(fromX = window.innerWidth * 0.5, fromY = window.innerHeight * 0.6) {
    const W = this.halfW, H = this.halfH;
    const a = this.toWorld(fromX, fromY, 1);
    const pts = [
      a.clone().add(new THREE.Vector3(0, -0.2, 2)),
      a.clone().add(new THREE.Vector3(W * 0.3, H * 0.25, 0)),
      new THREE.Vector3(W * 0.6, H * 0.5, -4),
      new THREE.Vector3(W * 1.0, H * 0.9, -14),
      new THREE.Vector3(W * 1.8, H * 1.4, -28),
    ];
    this.onParcelLand = null;
    this.setSize(1.25, 1.3);
    this.fly(pts, 3.6, { carry: true, hoverAt: 0.05, easing: (u) => u * u * (1.6 - 0.6 * u) });
  }
}

// The source clip already faces +Z (three.js lookAt forward); keep a hook in case the asset is swapped.
// (Checked visually in the browser; adjust if the asset is swapped.)
export let OWL_YAW = 0;
const OWLERY_OWL = 5.1;      // 3× the earlier Owlery owl (≈11 units of wingspan); it flies deep in the tower to fit
const OWLERY_PARCEL = 4.2;   // the parcel grows with it so it still reads as carried

/**
 * Time -> arc-length easing whose speed drops by `dip` (0-1) in a band of half-width `w` around each u = c,
 * so the owl visibly slows there and flies at an even pace elsewhere. dips: [[c, w, dip], ...]
 */
function slowAround(dips) {
  const N = 400, T = new Float32Array(N + 1);
  for (let i = 1; i <= N; i++) {
    const u = (i - 0.5) / N;
    let s = 1;
    for (const [c, w, dip] of dips) s *= 1 - dip * Math.exp(-(((u - c) / w) ** 2));
    T[i] = T[i - 1] + 1 / N / s;                    // time spent per arc-length slice
  }
  for (let i = 0; i <= N; i++) T[i] /= T[N];
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let lo = 0, hi = N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] < t) lo = m; else hi = m; }
    return (lo + (t - T[lo]) / (T[hi] - T[lo])) / N;
  };
}
/** the time at which an easing reaches arc-length u */
function easingInv(f, u) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (f(m) < u) lo = m; else hi = m; }
  return hi;
}
export function setOwlYaw(v) { OWL_YAW = v; }

function makeParcel() {
  const g = new THREE.Group();
  const paper = new THREE.MeshStandardMaterial({ color: 0xb88a55, roughness: 0.85 });
  const twine = new THREE.MeshStandardMaterial({ color: 0xe8d9b4, roughness: 0.7 });
  const wax = new THREE.MeshStandardMaterial({ color: 0x9c2219, roughness: 0.35, metalness: 0.1, emissive: 0x2a0503 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.36, 0.44), paper);
  g.add(box);
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.38, 0.04), twine);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.38, 0.46), twine);
  g.add(b1, b2);
  const bow = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.016, 6, 16), twine);
  bow.position.set(0, 0.2, 0);
  bow.rotation.x = Math.PI / 2;
  g.add(bow);
  const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 20), wax);
  seal.position.set(0.12, 0.19, 0.1);
  g.add(seal);
  return g;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _o = new THREE.Vector3();
const _t = new THREE.Vector3();
const _up = new THREE.Vector3();
