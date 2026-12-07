// The guide owl: on the last leg of the tour (Headmaster's Study -> up the spiral stair -> Owlery) an owl
// flies a little way ahead of the camera along the walk path, as if leading you up. It lives in the castle
// scene itself (lit by the castle lamps, hidden behind walls), flaps harder on the climb, glides on the
// level, banks into the turns and, as you reach the Owlery, swoops up into the tower and away.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const LEG0 = 5035, LEG1 = 5364;     // castle frames: leaving the Study -> arriving in the Owlery
const LEAD = 34;                            // frames of path the owl flies ahead of the camera
const WING = 0.95;                          // wingspan in metres
export const ROOM = new THREE.Vector3(81.4, 91.9, -12.1);   // the Owlery: middle of the tower room, a little above eye level
const R = 2.2;                              // radius of the round it flies about you in the room
const RING_OFF = 1.6, RING_UP = 1.45;        // ring centre: this far into the room from the top step, and up
const SPEED = 3.8;                          // m/s on the round
const APPROACH = 1.6;                       // seconds to fly across the room to you
const HOVER = 1.5, HOVER_DIST = 2.1;         // it hovers this long, this far in front of you, to drop the scroll
const MIN_DIST = 2.0;                       // never closer than this on the round
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

const _p = new THREE.Vector3(), _p2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _d = new THREE.Vector3();
const _m = new THREE.Matrix4(), _o = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _t = new THREE.Quaternion();
const _ZERO = new THREE.Vector3();

export class GuideOwl {
  constructor(castle) {
    this.castle = castle;
    this.ready = false;
    this.trackPoint = new THREE.Vector3();
    this.roll = 0;
    this.prevYaw = null;
  }

  async load() {
    const gltf = await new GLTFLoader().loadAsync('/models/owl/scene.gltf');
    const model = gltf.scene;
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    model.scale.setScalar(WING / Math.max(size.x, size.y, size.z));
    box.setFromObject(model);
    model.position.sub(box.getCenter(new THREE.Vector3()));
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      if (o.material) { o.material.side = THREE.DoubleSide; if (o.material.envMapIntensity !== undefined) o.material.envMapIntensity = 0.8; }
    });
    this.pivot = new THREE.Group();          // +Z = direction of flight
    this.bank = new THREE.Group();
    this.bank.add(model);
    this.pivot.add(this.bank);
    this.pivot.name = 'GuideOwl';
    this.castle.scene.add(this.pivot);
    this.mixer = new THREE.AnimationMixer(model);
    this.action = this.mixer.clipAction(gltf.animations[0]);
    this.action.play();
    // compile its shaders now, so it never hitches the frame it first appears
    this.pivot.visible = true;
    this.castle.renderer.compile(this.castle.scene, this.castle.camera);
    this.pivot.visible = false;
    this.ready = true;
  }

  /** where the owl is when the camera is at frame F (scroll-driven, so it works in both directions) */
  pointAt(F, out) {
    const C = this.castle;
    const g = F + LEAD;
    if (g <= LEG1) {
      C.sample(g, out, _q);
      out.y += 0.35;
      return out;
    }
    // past the Owlery threshold: carry on along the last heading and climb into the tower
    C.sample(LEG1, out, _q);
    C.sample(LEG1 - 6, _p2, _q);
    _d.subVectors(out, _p2).setY(0).normalize();
    const k = g - LEG1;
    out.addScaledVector(_d, k * 0.09);
    out.y += 0.35 + k * k * 0.0016;
    return out;
  }

  /** In the Owlery: fly into the room, make a whole round of it, then come straight to you. */
  startRound(onDrop) {
    if (!this.ready) return false;
    const start = this.pivot.visible ? this.pivot.position.clone() : this.pointAt(LEG1, new THREE.Vector3());
    // the round goes about you, where you stand in the room (a step in off the stair, see castle.js), not
    // about the room's centre post: so the post never hides the owl and your view turns the whole room round
    this.castle.sample(LEG1, _p, _q);
    _p2.set(ROOM.x - _p.x, 0, ROOM.z - _p.z).normalize();
    const ring = new THREE.Vector3(_p.x + _p2.x * RING_OFF, _p.y + RING_UP, _p.z + _p2.z * RING_OFF);
    const ang = (p) => Math.atan2(p.z - ring.z, p.x - ring.x);
    const a0 = ang(start);
    // circle the way the owl is already heading, so it enters the round without a hard turn
    const head = _d.set(0, 0, 1).applyQuaternion(this.pivot.quaternion);
    const s = (-Math.sin(a0) * head.x + Math.cos(a0) * head.z) >= 0 ? 1 : -1;
    // one whole round, then on round to the room side, from where it flies straight to you
    const far = Math.atan2(_p2.z, _p2.x);
    let extra = s * (far - a0);
    extra = ((extra % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const sweep = Math.PI * 2 + extra;
    const n = Math.ceil(sweep / (Math.PI / 7));
    const r0 = Math.hypot(start.x - ring.x, start.z - ring.z);
    const pts = [start];
    for (let i = 1; i <= n; i++) {
      const k = i / n, a = a0 + s * sweep * k;
      const r = THREE.MathUtils.lerp(r0, R, smooth(0, 0.25, k));
      pts.push(new THREE.Vector3(ring.x + Math.cos(a) * r,
        THREE.MathUtils.lerp(start.y, ring.y, smooth(0, 0.25, k)) + Math.sin(k * Math.PI * 3) * 0.3,
        ring.z + Math.sin(a) * r));
    }
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    this.round = { curve, t: 0, dur: curve.getLength() / SPEED, phase: 0, end: pts[pts.length - 1].clone(), hover: new THREE.Vector3(), k: 0, onDrop };
    this.leaveT = 0;
    this.pivot.scale.setScalar(1);
    return true;
  }

  cancelRound() { this.round = null; this.trackHold = false; }

  updateRound(dt) {
    const Rd = this.round, cam = this.castle.camera;
    if (Rd.phase === 4) { this.pivot.visible = false; return; }           // gone: the banner hangs alone
    this.pivot.visible = true;
    const t = performance.now() / 1000;
    const pos = _o, dir = _d;
    let flap = 1.25, drop = false;
    if (Rd.phase === 0) {
      // the round: arc-length uniform, easing in from the stair so the speed does not jump
      Rd.t += dt;
      const u = Math.min(1, Rd.t / Rd.dur);
      const A = 0.08;                                                    // gentle pick-up for the first few metres
      const ue = (u < A ? (u * u) / (2 * A) : u - A / 2) / (1 - A / 2);
      Rd.curve.getPointAt(Math.min(1, ue), pos);
      Rd.curve.getTangentAt(Math.min(1, ue), dir);
      pos.y += Math.sin(t * Math.PI * 2 * 1.4) * 0.04;
      if (u >= 1) { Rd.phase = 1; Rd.k = 0; Rd.end.copy(pos); }
    } else if (Rd.phase === 1) {
      // across the room toward you, to hover a little above your eyes, an arm's length or two away
      Rd.k = Math.min(1, Rd.k + dt / APPROACH);
      const e = Rd.k * Rd.k * (3 - 2 * Rd.k);
      this.hoverAt(Rd.end, Rd.hover);
      pos.lerpVectors(Rd.end, Rd.hover, e);
      dir.subVectors(Rd.hover, Rd.end).normalize().lerp(_p.subVectors(cam.position, Rd.hover).setY(0).normalize(), e * e).normalize();
      flap = 1.6;
      if (Rd.k >= 1) { Rd.phase = 2; Rd.k = 0; drop = true; }
    } else if (Rd.phase === 2) {
      // hover, wings beating, while the scroll it carried drops and unrolls below it
      Rd.k += dt;
      pos.copy(Rd.hover);
      pos.y += Math.sin(t * Math.PI * 2 * 1.8) * 0.05;
      dir.subVectors(cam.position, Rd.hover).setY(0).normalize();
      flap = 1.9;
      if (Rd.k >= HOVER) { Rd.phase = 3; Rd.k = 0; Rd.from = Rd.hover.clone(); }
    } else {
      // and away: up over the banner and off into the tower, out of sight
      Rd.k = Math.min(1, Rd.k + dt / 1.8);
      const e = Rd.k * Rd.k;
      _p.set(0, 0, -1).applyQuaternion(cam.quaternion).setY(0).normalize();
      _p2.crossVectors(_p, _up).normalize();
      pos.copy(Rd.from).addScaledVector(_up, e * 3.2).addScaledVector(_p, e * 2.4).addScaledVector(_p2, e * 1.6);
      dir.copy(_up).multiplyScalar(0.8).addScaledVector(_p, 0.7).addScaledVector(_p2, 0.45).normalize();
      flap = 2.0;
      if (Rd.k >= 1) Rd.phase = 4;
    }
    // never closer than ~2 m: an owl filling the whole view is all feathers, no room
    if (Rd.phase === 0) {
      _p.subVectors(pos, cam.position);
      const L = _p.length();
      if (L < MIN_DIST) pos.copy(cam.position).addScaledVector(_p, MIN_DIST / Math.max(L, 1e-3));
    }
    this.pose(pos, dir, dt, flap);
    this.pivot.scale.setScalar(1);
    // what your eyes follow: the owl on its round; once it comes to you, a point below it, so it hovers in
    // the top of the view with room beneath for the scroll it drops
    if (Rd.phase <= 1) {
      const low = Rd.phase === 1 ? 0.75 * Rd.k * Rd.k * (3 - 2 * Rd.k) : 0;
      this.trackPoint.copy(pos).addScaledVector(_up, -low);
    }
    this.trackW = Math.min(1, (this.trackW || 0) + dt / 1.1);
    this.trackHold = Rd.phase >= 2;                                      // from the drop on, your view stays put
    if (drop && Rd.onDrop) {
      _p.copy(Rd.hover).project(cam);
      Rd.onDrop((_p.x * 0.5 + 0.5) * innerWidth, (-_p.y * 0.5 + 0.5) * innerHeight);
    }
  }

  /** where the owl hovers to drop the scroll: toward you from where the round ended, above eye level */
  hoverAt(end, out) {
    const cam = this.castle.camera.position;
    _p.subVectors(end, cam).setY(0).normalize();
    return out.copy(cam).addScaledVector(_p, HOVER_DIST).setY(cam.y + 0.55);
  }

  /** place the owl at pos, flying along dir: turns smoothly, banks into the turn, noses up on a climb */
  pose(pos, dir, dt, flap) {
    this.pivot.position.copy(pos);
    _m.lookAt(_ZERO, _p2.copy(dir).negate(), _up);
    _t.setFromRotationMatrix(_m);
    this.pivot.quaternion.slerp(_t, Math.min(1, dt * 5 + (this.prevYaw === null ? 1 : 0)));
    const yaw = Math.atan2(dir.x, dir.z);
    let dy = this.prevYaw === null ? 0 : yaw - this.prevYaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.prevYaw = yaw;
    const rollT = THREE.MathUtils.clamp(-dy * 18, -0.7, 0.7);
    this.roll += (rollT - this.roll) * Math.min(1, dt * 4);
    this.bank.rotation.z = this.roll;
    this.bank.rotation.x = -dir.y * 0.6;
    this.action.timeScale += (flap - this.action.timeScale) * Math.min(1, dt * 3);
    this.mixer.update(dt);
  }

  update(frame, dt, hidden) {
    if (!this.ready) return;
    if (this.round && !hidden) { this.updateRound(dt); return; }
    this.trackW = Math.max(0, (this.trackW || 0) - dt * 1.5);
    // once you reach the Owlery the guide takes off up into the tower on its own (the camera barely moves
    // there, so this runs on the clock); scrolling back down brings it back
    const arrived = frame >= LEG1 - 4;
    this.leaveT = Math.max(0, Math.min(2, (this.leaveT || 0) + (arrived ? dt : -dt * 2)));
    const on = !hidden && frame > LEG0 - 5 && this.leaveT < 1.6;
    this.pivot.visible = on;
    if (!on) { this.prevYaw = null; return; }
    const t = performance.now() / 1000;
    const pos = this.pointAt(frame + this.leaveT * 30, _o);
    pos.y += this.leaveT * this.leaveT * 1.6;
    const ahead = this.pointAt(frame + this.leaveT * 30 + 4, _p);
    ahead.y += this.leaveT * this.leaveT * 1.6 + this.leaveT * 0.5;
    _d.subVectors(ahead, pos);
    if (_d.lengthSq() < 1e-6) this.castle.camera.getWorldDirection(_d);
    _d.normalize();
    // keep it in the shot on the tight turns of the stair: pull it part-way toward a point ahead of your eyes
    const cam = this.castle.camera;
    _p2.set(0, 0, -1).applyQuaternion(cam.quaternion).multiplyScalar(2.6).add(cam.position);
    _p2.y += 0.3;
    pos.lerp(_p2, 0.35);
    // hover-bob in time with the wingbeat, plus a slow figure-of-eight drift so it is alive at rest
    pos.y += Math.sin(t * Math.PI * 2 * 1.6) * 0.04 + Math.sin(t * 0.9) * 0.05;
    pos.x += Math.sin(t * 0.7) * 0.06;
    this.pivot.position.copy(pos);
    _m.lookAt(_ZERO, _p2.copy(_d).negate(), _up);
    _t.setFromRotationMatrix(_m);
    this.pivot.quaternion.slerp(_t, Math.min(1, dt * 5 + (this.prevYaw === null ? 1 : 0)));
    // bank into the turn
    const yaw = Math.atan2(_d.x, _d.z);
    let dy = this.prevYaw === null ? 0 : yaw - this.prevYaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.prevYaw = yaw;
    const rollT = THREE.MathUtils.clamp(-dy * 18, -0.7, 0.7);
    this.roll += (rollT - this.roll) * Math.min(1, dt * 4);
    this.bank.rotation.z = this.roll;
    this.bank.rotation.x = -_d.y * 0.6;                         // nose up on the climb
    // wings: hard flapping on the climb, slower when level, a glide as it leaves
    const climb = _d.y;
    const leaving = smooth(LEG1 - LEAD, LEG1, frame);
    const speed = this.leaveT > 0 ? 1.7 : (climb > 0.12 ? 1.45 : 0.95) * (1 - leaving * 0.35);   // hard wingbeats on take-off
    this.action.timeScale += (speed - this.action.timeScale) * Math.min(1, dt * 3);
    this.mixer.update(dt);
    // fade by scale as it arrives / leaves so it never pops
    const s = smooth(LEG0 - 5, LEG0 + 25, frame) * (1 - smooth(0.9, 1.55, this.leaveT));
    this.pivot.scale.setScalar(Math.max(0.001, s));
  }
}
