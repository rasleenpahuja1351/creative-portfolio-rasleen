// The Arcane Library's first floor: a side route the tour takes after the Library stop. From the walk on
// the ground floor it climbs the curving stair, walks a whole round of the gallery (between the shelves and
// the rail, eyes turned a little toward the room so you see across the library), comes back down the stair
// and rejoins the Blender walk exactly where it left it.
import * as THREE from 'three';

const EYE = 1.65;
const FLOOR1 = 83.5;                                   // the gallery's walkway level
const ROOM = new THREE.Vector3(21.0, 81.5, -22.0);     // middle of the library, a little below the gallery
// centreline of the stair treads, foot to top (measured from the model)
const STAIR = [[25.2, 76.0, -23.0], [25.7, 76.5, -23.5], [26.4, 77.0, -24.1], [26.9, 77.5, -24.9], [27.2, 78.0, -25.7],
  [27.2, 78.5, -26.5], [27.2, 79.0, -27.4], [26.9, 79.5, -28.3], [26.4, 80.0, -29.1], [25.8, 80.5, -29.7], [25.1, 81.0, -30.2],
  [24.2, 81.5, -30.5], [23.3, 82.0, -30.6], [22.4, 82.5, -30.6], [21.9, 83.0, -30.5], [21.4, 83.5, -30.3]];
// the gallery walkway: a ring round the room, its centreline measured from the model every 15 degrees
// (lightly smoothed); one whole round, from the back where the stair comes up, by the left wall and home
const GALLERY = [
  [21.00, -32.84], [18.15, -32.65], [15.19, -32.06], [12.56, -30.44], [10.42, -28.11],
  [8.99, -25.22], [8.50, -22.00], [8.99, -18.78], [10.36, -15.86], [12.47, -13.47],
  [15.06, -11.72], [17.98, -10.74], [21.00, -10.47], [23.97, -10.92], [26.58, -12.34],
  [28.69, -14.31], [30.31, -16.62], [31.44, -19.20], [31.94, -22.00], [31.44, -24.80],
  [30.31, -27.38], [28.65, -29.65], [26.52, -31.55], [23.89, -32.78], [21.00, -32.84]];

export class LibraryDetour {
  constructor(castle, frame) {
    this.castle = castle;
    this.frame = frame;
    this.u = null;
    const p0 = new THREE.Vector3(), q0 = new THREE.Quaternion();
    castle.sample(frame, p0, q0);
    this.p0 = p0.clone();
    this.q0 = q0.clone();
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const up = STAIR.map(([x, y, z]) => V(x, y + EYE + 0.15, z));
    const pts = [p0.clone(), V(23.6, p0.y, -21.0), ...up,
      ...GALLERY.map(([x, z]) => V(x, FLOOR1 + EYE, z)),
      ...up.slice().reverse(), V(23.6, p0.y, -21.0), p0.clone()];
    this.curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    this.len = this.curve.getLength();
    // where along the route the gallery round starts / ends (for turning your eyes toward the room)
    const lens = this.curve.getLengths(pts.length * 40);
    const nAll = pts.length - 1;
    const segU = (i) => lens[Math.round((i / nAll) * (lens.length - 1))] / this.len;
    this.g0 = segU(2 + STAIR.length - 1);
    this.g1 = segU(2 + STAIR.length + GALLERY.length);
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._t = new THREE.Vector3();
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion();
  }

  /** u in [0,1] along the route */
  pose(u, outP, outQ) {
    const c = this.curve;
    u = THREE.MathUtils.clamp(u, 0, 1);
    c.getPointAt(u, outP);
    // look ahead along the route; on the gallery turn the head toward the room
    c.getPointAt(Math.min(1, u + 0.012), this._a);
    const look = this._t.subVectors(this._a, outP);
    if (look.lengthSq() < 1e-8) look.set(0, 0, -1);
    look.normalize();
    const g = THREE.MathUtils.smoothstep(u, this.g0 - 0.01, this.g0 + 0.04) * (1 - THREE.MathUtils.smoothstep(u, this.g1 - 0.04, this.g1 + 0.01));
    // toward the room's middle, but only a little downward, so the shelves (and the design scrolls on them) stay in view
    this._b.subVectors(ROOM, outP);
    this._b.y = Math.max(this._b.y, -1.6 * g - (1 - g) * 99);
    this._b.normalize();
    look.lerp(this._b, 0.42 * g).normalize();
    look.y = THREE.MathUtils.clamp(look.y, -0.35, 0.35) - 0.06 * g;
    this._a.copy(outP).add(look);
    this._m.lookAt(outP, this._a, this.castle.camera.up);
    this._q.setFromRotationMatrix(this._m);
    // ease in from (and back out to) the Blender camera's own pose at the junction
    const e = Math.min(THREE.MathUtils.smoothstep(u, 0, 0.035), 1 - THREE.MathUtils.smoothstep(u, 0.965, 1));
    outQ.copy(this.q0).slerp(this._q, e);
  }
}
