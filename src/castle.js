// The castle in WebGL: Blender export (castle.glb + tour.json) driven along the walk-through camera path.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { HallCandles } from './hallcandles.js';
import { GuideOwl, LEG0, LEG1, ROOM as OWLERY_ROOM } from './guideowl.js';
const OWLERY_STEP_IN = 1.0, OWLERY_LIFT = 1.25;   // metres: where you stand to watch the guide owl's round

const POOL = 10;                 // real-time point lights, re-assigned to the nearest Blender lamps
const W_TO_CD = 0.16;            // Blender watts -> three.js candela (tuned by eye; Cycles is 1/4pi plus GI)
const EXTERIOR_UNTIL = 690;      // frames before the camera is inside the entrance hall
// Frames <= 0 are not in Blender: they are a web-only prologue, a flight from a wide shot of the castle
// front down to the gate, ending exactly on the Blender camera at the gate marker.
export const PROLOGUE = -600;
// The gothic corridor's wall lanterns are swapped for the "Manor Torch" model (RomarovArt, CC-BY-4.0).
const HALL_LOOKUP = 0.38;         // radians of extra upward gaze in the Great Hall (shows the enchanted sky)
const TORCH_S = 0.0105;         // model units -> metres (≈0.93 m from shaft foot to flame tip)
const TORCH_TILT = 0.27;         // radians the torch leans out from the wall
const LANTERN_MATS = /^(CS_)?(GothicLanternGlass|GothicStatueBronze|Iron|CandleWax1|FlameCore)$/;

const GLSL_NOISE = /* glsl */`
varying vec3 vWPos;
float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec3 p){
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
#ifdef CASTLE_BRICK
uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uMortar;
uniform vec4 uBrick;   // width, row height, mortar size, bias
uniform vec4 uBrick2;  // offset, offset freq, squash, squash freq
uniform float uFloor;
vec3 brickCol(vec2 p, out float mortar){
  float bw = uBrick.x, rh = uBrick.y;
  float row = floor(p.y / rh);
  float off = 0.0;
  if (uBrick2.y > 0.5 && uBrick2.w > 0.5) {
    bw *= (mod(row, uBrick2.w) != 0.0) ? 1.0 : uBrick2.z;
    off = (mod(row, uBrick2.y) != 0.0) ? 0.0 : bw * uBrick2.x;
  }
  float bn = floor((p.x + off) / bw);
  float x = (p.x + off) - bw * bn; float y = p.y - rh * row;
  float tint = clamp(h21(vec2(row, bn)) + uBrick.w, 0.0, 1.0);
  float md = min(min(x, y), min(bw - x, rh - y));
  mortar = 1.0 - smoothstep(uBrick.z * 0.55, uBrick.z * 1.1, md);
  return mix(mix(uC1, uC2, tint), uMortar, mortar);
}
#endif
`;

function patchMaterial(mat, brick, uniforms) {
  if (mat.userData.patched) return;
  mat.userData.patched = true;
  if (brick) {
    mat.defines = { ...(mat.defines || {}), CASTLE_BRICK: '' };
    const lin = (c) => new THREE.Vector3(c[0], c[1], c[2]);
    Object.assign(uniforms, {
      uC1: { value: lin(brick.c1) }, uC2: { value: lin(brick.c2) }, uMortar: { value: lin(brick.mortar) },
      uBrick: { value: new THREE.Vector4(brick.bw / brick.scale, brick.rh / brick.scale, brick.mortar_size, brick.bias) },
      uBrick2: { value: new THREE.Vector4(brick.offset, brick.offset_freq, brick.squash, brick.squash_freq) },
      uFloor: { value: brick.mapping === 'floor' ? 1 : 0 },
    });
  }
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GLSL_NOISE)
      .replace('#include <map_fragment>', `#include <map_fragment>
#ifdef CASTLE_BRICK
  float mortar;
  // Blender maps walls on (x + y, z) and floors on (y, x); three.js is Y-up: x = X, y = -Z, z = Y
  vec2 bp = (uFloor > 0.5) ? vec2(-vWPos.z, vWPos.x) : vec2(vWPos.x - vWPos.z, vWPos.y);
  vec3 bc = brickCol(bp, mortar);
  float stain = mix(0.7, 1.2, fbm(vWPos * 0.22));
  float streak = mix(0.82, 1.06, vnoise(vec3(vWPos.x * 1.6, vWPos.y * 0.16, vWPos.z * 1.6)));
  float grain = mix(0.86, 1.1, vnoise(vWPos * 26.0));
  diffuseColor.rgb = bc * stain * streak * grain;
#else
  float mortar = 0.0;
  diffuseColor.rgb *= mix(0.84, 1.12, fbm(vWPos * 0.9));
#endif`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = clamp(mix(roughnessFactor, 1.0, mortar * 0.6) + (vnoise(vWPos * 3.0) - 0.5) * 0.12, 0.03, 1.0);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
#ifdef CASTLE_BRICK
  // relief: sunken mortar joints and pitted stone faces, so the light rakes across real detail
  // (a bump from the pattern itself; it fades out with distance, where it would only shimmer)
  {
    float relief = smoothstep(26.0, 5.0, length(vViewPosition));
    float hgt = ((1.0 - mortar) * 0.03 + (vnoise(vWPos * 6.0) - 0.5) * 0.012 + (vnoise(vWPos * 23.0) - 0.5) * 0.004) * relief;
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
    vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
    float det = dot(sx, r1) * faceDirection;
    vec3 grad = sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2);
    normal = normalize(abs(det) * normal - grad);
  }
#endif`);
  };
  mat.customProgramCacheKey = () => (brick ? 'castle-brick' : 'castle-std');
}

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,240,210,1)');
  gr.addColorStop(0.18, 'rgba(255,190,110,0.55)');
  gr.addColorStop(0.5, 'rgba(255,140,60,0.12)');
  gr.addColorStop(1, 'rgba(255,120,40,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Portrait Gallery canvases (measured from the model's oil-paint layer: wall axis, wall plane, extent along the
// wall, height) and the photo each one shows (public/img/gallery/photo_NN.jpg), shapes matched to frames
const GALLERY_PHOTOS = [
  ['x', 61.13, -3.16, -1.75, 76.61, 78.41, 3],
  ['x', 61.17, -6.2, -5.18, 81.08, 82.6, 13],
  ['z', -15.84, 62.41, 63.29, 85.19, 86.52, 5],
  ['x', 73.65, -6.22, -5.0, 83.96, 86.78, 2],
  ['x', 73.82, -9.85, -9.18, 85.63, 86.74, 1],
  ['x', 73.93, -7.28, -6.34, 81.65, 83.03, 4],
  ['x', 61.1, -1.05, -0.31, 77.57, 78.63, 7],
  ['z', -15.75, 64.57, 65.36, 82.83, 84.09, 9],
  ['x', 73.91, -8.83, -8.27, 81.45, 82.18, 11],
  ['z', -15.82, 71.41, 72.53, 84.72, 85.56, 0],
  ['z', -15.81, 65.86, 67.27, 82.98, 83.87, 17],
  ['x', 61.15, -4.73, -3.64, 82.09, 82.79, 12],
  ['x', 73.86, -8.68, -6.81, 79.08, 80.44, 8],
  ['x', 73.88, -8.14, -5.69, 76.84, 78.08, 18],
  ['x', 61.16, -2.1, -0.27, 85.99, 87.36, 15],
  ['x', 61.11, -3.81, -2.68, 86.69, 87.56, 10],
  ['x', 73.88, -10.39, -9.42, 87.76, 88.75, 16],
];

// the Pensieve's 11 memory orbs, in model order (00-01 violet, 02-05 gold, 06 coral, 07-08 blue, 09-10 white)
const ORB_TOOLS = ['Figma', 'Illustrator', 'Canva', 'Photoshop', 'DaVinci Resolve', 'Blender', 'Vercel', 'Git', 'GitHub', 'Python', 'React'];

function orbTag(text, ink, paper) {
  const H = 112, PAD = 34, F = 64;
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = `700 ${F}px Cinzel, Georgia, serif`;
  g.font = font;
  const tw = Math.ceil(g.measureText(text.toUpperCase()).width);
  c.width = tw + PAD * 2; c.height = H;
  const css = (col, a = 1) => `rgba(${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)},${a})`;
  const r = H / 2 - 6;
  g.beginPath();
  g.roundRect(4, 6, c.width - 8, H - 12, r);
  g.fillStyle = css(paper, 0.93);
  g.fill();
  g.lineWidth = 4;
  g.strokeStyle = css(ink, 0.85);
  g.stroke();
  g.font = font;
  g.fillStyle = css(ink);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text.toUpperCase(), c.width / 2, H / 2 + 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, toneMapped: false, color: 0xb4b4b4 }));
  const h = 0.1;
  s.scale.set(h * c.width / H, h, 1);
  s.renderOrder = 5;
  return s;
}

function envTexture(renderer) {
  // a small night "room": dark blue dome with warm candle blobs, for reflections on polished stone
  const s = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying vec3 p; void main(){ float h = normalize(p).y; gl_FragColor = vec4(mix(vec3(0.03,0.025,0.02), vec3(0.05,0.07,0.12), smoothstep(-0.2,0.8,h)), 1.0); }',
  }));
  s.add(dome);
  const warm = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.4, 1.1) });
  for (let i = 0; i < 9; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), warm);
    const a = (i / 9) * Math.PI * 2;
    m.position.set(Math.cos(a) * 6, 1.5 + (i % 3), Math.sin(a) * 6);
    s.add(m);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.04);
  pm.dispose();
  return rt.texture;
}

export class Castle {
  constructor(canvas) {
    this.canvas = canvas;
    this.ready = false;
    this.frame = 1;
    this.pointer = new THREE.Vector2();
    this.pointerS = new THREE.Vector2();
    this.look = { yaw: 0, pitch: 0, tYaw: 0, tPitch: 0 };   // free look (drag / keys), on top of the path
    this.flicker = [];
    this.running = false;
  }

  async load(onProgress = () => {}) {
    const [data] = await Promise.all([fetch('/data/tour.json').then((r) => r.json())]);
    this.data = data;
    this.nSamples = data.cam_p.length / 3;
    this.planTorches();           // moves those lamps to the torch flames before the light pool / halos read them

    const r = (this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(2, (window.devicePixelRatio || 1) * 1.25));   // supersampled for crisp edges; adapt() trims it on slow GPUs
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.95;
    r.outputColorSpace = THREE.SRGBColorSpace;

    const scene = (this.scene = new THREE.Scene());
    scene.background = new THREE.Color(0x060b17);
    scene.fog = new THREE.FogExp2(0x0b1424, 0.0036);   // thin enough that far walls keep their detail
    scene.environment = envTexture(r);
    scene.environmentIntensity = 0.35;

    this.camera = new THREE.PerspectiveCamera(48, 16 / 9, data.clip[0], data.clip[1]);

    // ambient: cool moon from above, warm bounce from below
    this.hemi = new THREE.HemisphereLight(0x8fa6d8, 0x5a3a1c, 0.55);
    scene.add(this.hemi);
    const moon = data.lights.find((l) => l.n.startsWith('Moonlight'));
    this.moon = new THREE.DirectionalLight(0xb8c8ff, 1.2);
    if (moon && moon.d) this.moon.position.set(-moon.d[0], -moon.d[1], -moon.d[2]).multiplyScalar(100);
    else this.moon.position.set(-40, 80, 60);
    scene.add(this.moon);

    // light pool
    this.lamps = data.lights.filter((l) => l.t !== 'S' || l.a).filter((l) => !l.n.startsWith('GateFX'))
      .map((l, i) => ({ id: i, p: new THREE.Vector3(...l.p), c: new THREE.Color(l.c[0], l.c[1], l.c[2]), e: Math.min(l.e, l.t === 'S' ? 260 : 900) * (l.t === 'S' ? 0.55 : 1), n: l.n }));
    this.pool = [];
    for (let i = 0; i < POOL; i++) {
      const L = new THREE.PointLight(0xffffff, 0, 26, 2);
      L.userData = { id: -1, cur: 0, target: 0, base: 0 };
      scene.add(L);
      this.pool.push(L);
    }

    // stars + halos + motes
    this.buildPrologue();
    this.addSkyDome();
    this.addMist();
    this.addSky();
    this.addHalos();
    this.addMotes();

    // composer
    const size = new THREE.Vector2();
    r.getSize(size);
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(r, rt);
    this.composer.addPass(new RenderPass(scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.5, 0.95);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    // a light contrast-adaptive sharpen on the finished frame: crisper edges, brick joints and text in the scene
    this.sharpen = new ShaderPass(SHARPEN);
    this.composer.addPass(this.sharpen);
    this.resize();

    // model
    const draco = new DRACOLoader().setDecoderPath('/draco/');
    const loader = new GLTFLoader().setDRACOLoader(draco);
    const torchP = this.torches.length ? loader.loadAsync('/models/torch/manor_torch.glb').catch(() => null) : null;
    const gltf = await new Promise((res, rej) => loader.load('/models/castle.glb', res,
      (e) => onProgress(e.total ? e.loaded / e.total : Math.min(0.95, e.loaded / 16e6)), rej));
    const root = gltf.scene;
    const torchGltf = torchP ? await torchP : null;
    const mats = new Set();
    root.traverse((o) => {
      if (o.isMesh) {
        o.frustumCulled = true;
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m));
      }
    });
    const minfo = data.materials;
    const aniso = r.capabilities.getMaxAnisotropy();
    mats.forEach((m) => {
      // crisp textures on floors and walls seen at grazing angles
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'bumpMap']) {
        const tx = m[k];
        if (tx && tx.anisotropy !== aniso) { tx.anisotropy = aniso; tx.needsUpdate = true; }
      }
      const info = minfo[m.name] || minfo['CS_' + m.name] || {};
      const brick = data.bricks[m.name];
      const em = Math.max(...(info.emit || [0]));
      if (em > 0 && m.emissive) {
        // tame Cycles-strength emission for a real-time bloom pipeline
        m.emissiveIntensity = Math.min(3.2, 0.5 + Math.sqrt(em) * 0.6);
        if (/Flame|Fire|Candle|Torch|Lantern|Glow|Ember/i.test(m.name)) this.flicker.push({ m, base: m.emissiveIntensity, ph: Math.random() * 10 });
      }
      if (m.transparent) { m.depthWrite = false; }
      if (m.envMapIntensity !== undefined) m.envMapIntensity = /Floor|Flag|Parquet/i.test(m.name) ? 1.4 : 0.6;
      if (em < 0.5) patchMaterial(m, brick, {});
    });
    scene.add(root);
    this.root = root;
    // the Portrait Gallery doorway off the Long Corridor (Blender PG_FDOOR, x = PG_O.x + 2.2): the castle's
    // outer shell has one big face across it, so cut a pointed-arch opening through that face
    this.openArch(root, 'CS_Castle_w', { x: 69.7, y: 75.9, z: 1.4, w: 2.36, h: 4.4, spring: 2.9 });
    // the Headmaster's Study résumé easel: swap the small painted board for a large one carrying the real résumé
    const boardSpec = this.takeResumeBoard(root);
    // the Great Hall: an enchanted night sky overhead instead of a flat dark-blue vault
    this.enchantCeiling(root);
    // the doorway into the Headmaster's Study at the top of the portrait stair: bricked up in the model (with
    // the stair's balustrade running across it); open it into a clean passage like the other rooms' doorways
    this.openStudyDoor(root);
    // ...and behind that arch the study tower's own wall left only a narrow 1 m slot: open it to the arch's shape
    this.widenStudyDoor(root);
    // the Apprentice's Chamber: a lone pilaster stood in the middle of the north doorway into the corridor
    this.stripTris(root, /^CS_Alchemy_Laboratory001/, (a, b, c) => [a, b, c].every((v) => v.x > -44.67 && v.x < -44.25 && v.z > -2.43 && v.z < -1.97 && v.y > 75.9 && v.y < 80.8));
    // the Branding Chamber is only a passage now (Great Hall -> Apprentice's Chamber): take its boards down
    const boards = [];
    root.traverse((o) => { if (/^CS_Branding_Board/.test(o.name)) boards.push(o); });
    boards.forEach((o) => o.parent && o.parent.remove(o));
    // the Pensieve's memory orbs: swap the tiny baked-in 3D captions for big readable tool-name tags
    await this.retagOrbs(root);
    // the Portrait Gallery: the user's own photographs in the frames best seen from the stair
    this.hangPhotos();

    // doors
    this.doors = [];
    for (const [name, d] of Object.entries(data.doors)) {
      const node = root.getObjectByName(name);
      if (node) this.doors.push({ node, d });
    }
    root.updateMatrixWorld(true);
    root.traverse((o) => { o.matrixAutoUpdate = false; });
    // distance culling: anything whose bounds are far from the camera is skipped (fog hides it anyway)
    this.cullables = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.computeBoundingSphere();
      const s = o.geometry.boundingSphere.clone().applyMatrix4(o.matrixWorld);
      if (s.radius < 300) this.cullables.push({ o, c: s.center, r: s.radius });
    });
    this.doors.forEach(({ node }) => { node.matrixAutoUpdate = true; });
    if (torchGltf) { this.stripLanterns(root); this.addTorches(torchGltf, mats); }
    // the open gate into the Portrait Gallery (corridor-side opening measured at x 68.71..70.71, apex 80.08)
    this.addArchFrame({ x: 69.71, y: 76.0, w: 2.0, h: 4.08, spring: 3.1, band: 0.22, depth: 0.12, z: 1.71 }, mats);
    // ...and frame the Study doorway in dark oak, a pointed wooden arch on both faces with a lining through the wall
    this.addArchFrame({ ...STUDY_DOOR, x: STUDY_DOOR.zc, z: -73.98, rotY: Math.PI / 2, band: 0.24, depth: 0.14, lining: 0.62, name: 'StudyGate_frame' }, mats);
    this.addArchFrame({ ...STUDY_DOOR, x: -STUDY_DOOR.zc, z: 74.63, rotY: -Math.PI / 2, band: 0.24, depth: 0.14, name: 'StudyGate_frame_in' }, mats);
    if (boardSpec) await this.addResumeBoard(boardSpec, mats, r);

    // compile shaders up front (avoids hitches when a new room comes into view)
    this.setFrame(1);
    await r.compileAsync(scene, this.camera);
    onProgress(1);
    this.ready = true;
    // the owl that leads you up from the Study to the Owlery (loads in the background)
    this.guide = new GuideOwl(this);
    this.guide.load().catch((e) => { console.warn('guide owl', e); this.guide = null; });
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('pointermove', (e) => {
      this.pointer.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
    });
    // look around like in a game: drag anywhere on the scene to turn your head (all the way round, and up and
    // down); the view stays where you leave it while you stand, and drifts back to the path as you walk on
    const cv = this.renderer.domElement;
    let drag = null;
    cv.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
      cv.setPointerCapture(e.pointerId);
      cv.classList.add('looking');
    });
    cv.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const k = (3.4 / Math.max(600, window.innerWidth)) * (this.zoomV ? this.zoomV.w : 1);
      this.look.tYaw -= (e.clientX - drag.x) * k * 1.6;              // grab-and-turn, like a street-view panorama
      this.look.tPitch = THREE.MathUtils.clamp(this.look.tPitch - (e.clientY - drag.y) * k, -1.05, 1.05);
      drag.x = e.clientX; drag.y = e.clientY;
    });
    const end = () => { drag = null; cv.classList.remove('looking'); };
    // a press that hardly moved is a tap: something in the scene may want it (the résumé board's button)
    cv.addEventListener('pointerdown', (e) => { this._tap = { x: e.clientX, y: e.clientY }; });
    cv.addEventListener('pointerup', (e) => {
      const t = this._tap;
      this._tap = null;
      if (t && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 6 && this.onTap) this.onTap(e.clientX, e.clientY);
    });
    window.addEventListener('pointermove', (e) => { this.pointerOnScene = e.target === cv; });
    cv.addEventListener('pointerleave', () => { this.pointerOnScene = false; });
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
  }

  // ------------------------------------------------------------------ prologue: castle front -> gate
  buildPrologue() {
    const d = this.data;
    const gateF = (d.stops.find((s) => s.name === 'Castle gate') || { frame: 473 }).frame;
    const P = new THREE.Vector3(), Q = new THREE.Quaternion();
    this.sample(gateF, P, Q);
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(Q);
    const back = (k) => P.clone().addScaledVector(f, -k);
    // far establishing shot -> the castle front (moon behind the great tower) -> over the outer wall -> the gate
    const FRONT = 2;                                   // index of the front shot in pts
    const pts = [
      new THREE.Vector3(62, 150, 540), new THREE.Vector3(53, 126, 390), new THREE.Vector3(46, 108, 250),
      back(90), back(30), P.clone(),
    ];
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    curve.arcLengthDivisions = 800;
    const L = curve.getLengths(800);
    const frontU = L[Math.round((800 * FRONT) / (pts.length - 1))] / L[800];
    this.pro = {
      curve, gateF, gateQ: Q.clone(), u: 1, frontU,
      center: new THREE.Vector3(38, 100, 40),      // the keep, seen from the front
      ahead: P.clone().addScaledVector(f, 60),       // where the gate camera looks
    };
    this.frontFrame = PROLOGUE * (1 - frontU);      // the frame of the "castle front" stop
  }

  prologuePose(frame) {
    const pr = this.pro;
    const u = THREE.MathUtils.clamp((frame - PROLOGUE) / -PROLOGUE, 0, 1);
    pr.u = u;
    pr.curve.getPointAt(u, this.camera.position);
    _v.lerpVectors(pr.center, pr.ahead, THREE.MathUtils.smoothstep(u, pr.frontU, 0.94));
    _m.lookAt(this.camera.position, _v, _up);
    this.camera.quaternion.setFromRotationMatrix(_m);
    const k = THREE.MathUtils.smoothstep(u, 0.86, 1);
    if (k > 0) this.camera.quaternion.slerp(pr.gateQ, k);
  }

  addSkyDome() {
    // night sky: horizon matched to the fog so the far hills melt into it, a moon behind the towers
    const moonDir = new THREE.Vector3(-0.34, 0.3, -1).normalize();
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(3200, 48, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        uHorizon: { value: this.scene.fog.color }, uZenith: { value: new THREE.Color(0x02050d) },
        uMoon: { value: moonDir }, uOut: { value: 1 },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); }`,
      fragmentShader: `uniform vec3 uHorizon; uniform vec3 uZenith; uniform vec3 uMoon; uniform float uOut; varying vec3 vDir;
        float hs(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(hs(i), hs(i+vec2(1,0)), f.x), mix(hs(i+vec2(0,1)), hs(i+vec2(1,1)), f.x), f.y); }
        void main(){
          vec3 d = normalize(vDir);
          vec3 col = mix(uHorizon * 1.25, uZenith, smoothstep(-0.02, 0.5, d.y));
          float m = max(dot(d, uMoon), 0.0);
          // moon: a mottled disc, a tight halo and a wide cold glow across the clouds
          vec3 t1 = normalize(cross(uMoon, vec3(0.0, 1.0, 0.0))); vec3 t2 = cross(t1, uMoon);
          vec2 mp = vec2(dot(d, t1), dot(d, t2)) / 0.042;
          float disc = smoothstep(1.0, 0.94, length(mp));
          float mott = 0.78 + 0.22 * vn(mp * 3.0 + 4.0) - 0.12 * vn(mp * 7.0);
          col += vec3(0.55, 0.66, 0.95) * (pow(m, 900.0) * 0.9 + pow(m, 60.0) * 0.22 + pow(m, 8.0) * 0.07) * uOut;
          col = mix(col, vec3(2.4, 2.35, 2.2) * mott, disc * uOut);
          gl_FragColor = vec4(col, 1.0);
        }`,
    }));
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -2;
    this.scene.add(this.sky);
    this.scene.background = null;
  }

  addMist() {
    // banks of moonlit mist around the base of the castle (outside only)
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const g = c.getContext('2d');
    for (let i = 0; i < 46; i++) {
      const x = 30 + Math.random() * 196, y = 40 + Math.random() * 48, r = 18 + Math.random() * 34;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.mist = [];
    const rnd = (a, b) => a + Math.random() * (b - a);
    const add = (x, y, z, w, h, o, fog = true) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0x9fb2d6, transparent: true, depthWrite: false, opacity: o, fog }));
      s.position.set(x, y, z); s.scale.set(w, h, 1);
      s.userData = { x, o, ph: Math.random() * 10, sp: rnd(0.4, 1) };
      this.scene.add(s); this.mist.push(s);
    };
    for (let i = 0; i < 16; i++) {
      const a = rnd(-1.35, 1.35), r = rnd(110, 260);
      add(38 + Math.sin(a) * r, rnd(30, 72), 60 + Math.cos(a) * r, rnd(220, 380), rnd(60, 110), rnd(0.12, 0.22));
    }
    // cloud wisps across the moon
    const md = new THREE.Vector3(-0.34, 0.3, -1).normalize();
    for (let i = 0; i < 7; i++) {
      const p = md.clone().multiplyScalar(2600).add(new THREE.Vector3(rnd(-700, 700), rnd(-260, 260), rnd(-200, 200)));
      add(p.x, p.y, p.z, rnd(900, 1600), rnd(220, 380), rnd(0.25, 0.45), false);
    }
  }

  addSky() {
    const n = 2400;
    const pos = new Float32Array(n * 3);
    const sz = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const u = Math.random(), v = Math.random() * 0.48 + 0.02;
      const th = u * Math.PI * 2, ph = Math.acos(1 - v);
      pos.set([Math.sin(ph) * Math.cos(th) * 1800, Math.cos(ph) * 1800, Math.sin(ph) * Math.sin(th) * 1800], i * 3);
      sz[i] = Math.random() ** 3 * 3 + 0.6;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('size', new THREE.BufferAttribute(sz, 1));
    this.stars = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 } },
      vertexShader: `attribute float size; uniform float uTime; varying float vA;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
          vA = 0.55 + 0.45 * sin(uTime * 1.7 + position.x * 0.013 + position.z * 0.021); gl_PointSize = size; }`,
      fragmentShader: `uniform float uOpacity; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard;
        gl_FragColor = vec4(vec3(0.9, 0.93, 1.0) * 1.6, (1.0 - d * 2.0) * vA * uOpacity); }`,
      transparent: true, depthWrite: false, fog: false,
    }));
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -1;
    this.scene.add(this.stars);
  }

  /**
   * Cut a pointed-arch hole into `nodeName` where its faces lie in the plane z = o.z (x centre o.x, sill o.y,
   * width o.w, apex height o.h, arcs springing at o.spring). The coplanar faces that overlap the opening are
   * merged (convex hull: wall faces are rectangles) and re-triangulated around the hole.
   */
  openArch(root, nodeName, o) {
    const node = root.getObjectByName(nodeName);
    if (!node) return;
    root.updateMatrixWorld(true);
    // o.rotY: the wall is turned (e.g. PI/2 for a wall in a plane x = const: local x = world z, local z = -world x)
    const W2L = new THREE.Matrix4().makeRotationY(o.rotY || 0);
    const hole = archPts(o.x, o.y, o.w, o.h, o.spring);
    const hb = new THREE.Box2().setFromPoints(hole);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nr = new THREE.Vector3();
    node.traverse((m) => {
      if (!m.isMesh) return;
      const g = m.geometry, pos = g.attributes.position, uv = g.attributes.uv, idx = g.index;
      const cnt = idx ? idx.count : pos.count, keep = [], cut = [];
      for (let i = 0; i < cnt; i += 3) {
        const ii = [idx ? idx.getX(i) : i, idx ? idx.getX(i + 1) : i + 1, idx ? idx.getX(i + 2) : i + 2];
        a.fromBufferAttribute(pos, ii[0]).applyMatrix4(m.matrixWorld).applyMatrix4(W2L);
        b.fromBufferAttribute(pos, ii[1]).applyMatrix4(m.matrixWorld).applyMatrix4(W2L);
        c.fromBufferAttribute(pos, ii[2]).applyMatrix4(m.matrixWorld).applyMatrix4(W2L);
        nr.subVectors(b, a).cross(_v.subVectors(c, a)).normalize();
        const tb = new THREE.Box2().setFromPoints([new THREE.Vector2(a.x, a.y), new THREE.Vector2(b.x, b.y), new THREE.Vector2(c.x, c.y)]);
        if (Math.abs(nr.z) > 0.995 && Math.abs(a.z - o.z) < 0.15 && tb.intersectsBox(hb))
          cut.push({ ii, p: [a.clone(), b.clone(), c.clone()], up: nr.z > 0 });
        else keep.push(...ii);
      }
      if (!cut.length) return;
      g.setIndex(keep);
      const z = cut[0].p[0].z, up = cut[0].up;
      const hull = convexHull(cut.flatMap((t) => t.p.map((q) => new THREE.Vector2(q.x, q.y))));
      const sh = new THREE.Shape(hull);
      sh.holes.push(new THREE.Path([...hole].reverse()));
      const sg = new THREE.ShapeGeometry(sh);
      const sp = sg.attributes.position, si = sg.index;
      // affine uv map from the first cut triangle (wall uvs are planar)
      let uvAt = null;
      if (uv) {
        const t = cut[0], U = t.ii.map((k) => new THREE.Vector2().fromBufferAttribute(uv, k));
        const [p0, p1, p2] = t.p, d = (p1.x - p0.x) * (p2.y - p0.y) - (p2.x - p0.x) * (p1.y - p0.y);
        uvAt = (x, y) => {
          const l1 = ((x - p0.x) * (p2.y - p0.y) - (p2.x - p0.x) * (y - p0.y)) / d;
          const l2 = ((p1.x - p0.x) * (y - p0.y) - (x - p0.x) * (p1.y - p0.y)) / d;
          return [U[0].x + (U[1].x - U[0].x) * l1 + (U[2].x - U[0].x) * l2, U[0].y + (U[1].y - U[0].y) * l1 + (U[2].y - U[0].y) * l2];
        };
      }
      const P = [], N = [], UV = [];
      for (let k = 0; k < si.count; k += 3) {
        const ids = up ? [si.getX(k), si.getX(k + 1), si.getX(k + 2)] : [si.getX(k), si.getX(k + 2), si.getX(k + 1)];
        for (const id of ids) {
          const x = sp.getX(id), y = sp.getY(id);
          P.push(x, y, z); N.push(0, 0, up ? 1 : -1);
          if (uvAt) UV.push(...uvAt(x, y));
        }
      }
      sg.dispose();
      const ng = new THREE.BufferGeometry();
      ng.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      ng.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      if (UV.length) ng.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
      const patch = new THREE.Mesh(ng, m.material);
      patch.name = nodeName + '_arch';
      patch.rotation.y = -(o.rotY || 0);
      patch.updateMatrix();
      root.add(patch);
      patch.updateMatrixWorld(true);
      this.archCut = (this.archCut || 0) + cut.length;
    });
  }

  /** drop the triangles of the meshes under root whose name matches re, where drop(a, b, c) holds (world space) */
  stripTris(root, re, drop) {
    root.updateMatrixWorld(true);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    let k = 0;
    root.traverse((m) => {
      if (!m.isMesh || !re.test(m.name)) return;
      const g = m.geometry, pos = g.attributes.position, idx = g.index;
      if (!idx) return;
      const keep = [];
      let n = 0;
      for (let i = 0; i < idx.count; i += 3) {
        a.fromBufferAttribute(pos, idx.getX(i)).applyMatrix4(m.matrixWorld);
        b.fromBufferAttribute(pos, idx.getX(i + 1)).applyMatrix4(m.matrixWorld);
        c.fromBufferAttribute(pos, idx.getX(i + 2)).applyMatrix4(m.matrixWorld);
        if (drop(a, b, c)) n++; else keep.push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
      }
      if (n) { g.setIndex(keep); k += n; }
    });
    return k;
  }

  /**
   * The study tower's wall (x ≈ 75.2..75.4, two faces angled a little either side of the door) only had a
   * 1 m slot behind the 2.5 m arch, so two slabs of stone stood inside the doorway. Re-cut both faces so the
   * opening follows the arch all the way through.
   */
  widenStudyDoor(root) {
    const D = STUDY_DOOR, node = root.getObjectByName('CS_Castle001');
    if (!node || !node.isMesh) return;
    root.updateMatrixWorld(true);
    const g = node.geometry, pos = g.attributes.position, uv = g.attributes.uv, idx = g.index;
    if (!idx) return;
    const hole = archPts(D.zc, D.y, D.w + 0.04, D.h + 0.03, D.spring);    // (z, y)
    const A = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], nr = new THREE.Vector3();
    const sides = { L: [], R: [] }, keep = [];
    for (let i = 0; i < idx.count; i += 3) {
      const ii = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
      ii.forEach((k, j) => A[j].fromBufferAttribute(pos, k).applyMatrix4(node.matrixWorld));
      nr.subVectors(A[1], A[0]).cross(_v.subVectors(A[2], A[0])).normalize();
      const inPanel = A.every((v) => v.x > 75.1 && v.x < 75.5 && v.z > -13.6 && v.z < -10.6) && nr.x < -0.9 && Math.max(...A.map((v) => v.y)) > 85
        && (A.every((v) => v.z < D.zc - 0.4) || A.every((v) => v.z > D.zc + 0.4));   // not the lintel over the old slot
      if (!inPanel) { keep.push(...ii); continue; }
      const side = A.reduce((s, v) => s + v.z, 0) / 3 < D.zc ? 'L' : 'R';
      sides[side].push({ p: A.map((v) => v.clone()), n: nr.clone(), uv: uv ? ii.map((k) => new THREE.Vector2().fromBufferAttribute(uv, k)) : null });
    }
    if (!sides.L.length && !sides.R.length) return;
    g.setIndex(keep);
    const P = [], N = [], UV = [];
    for (const key of ['L', 'R']) {
      const T = sides[key];
      if (!T.length) continue;
      const pts = T.flatMap((t) => t.p);
      const zs = pts.map((v) => v.z), zo = key === 'L' ? Math.min(...zs) : Math.max(...zs), zi = key === 'L' ? Math.max(...zs) : Math.min(...zs);
      const at = (z) => pts.filter((v) => Math.abs(v.z - z) < 1e-3);
      const xo = at(zo)[0].x, xi = at(zi)[0].x;
      const yoB = Math.min(...at(zo).map((v) => v.y)), yoT = Math.max(...at(zo).map((v) => v.y));
      const yiB = Math.min(...at(zi).map((v) => v.y)), yiT = Math.max(...at(zi).map((v) => v.y));
      // the arch clipped to this face's side of its inner edge (z = zi)
      const inside = (q) => (key === 'L' ? q.x <= zi : q.x >= zi);
      const clip = [];
      for (let i = 0; i < hole.length; i++) {
        const p0 = hole[i], p1 = hole[(i + 1) % hole.length];
        if (inside(p0)) clip.push(p0);
        if (inside(p0) !== inside(p1)) { const t = (zi - p0.x) / (p1.x - p0.x); clip.push(new THREE.Vector2(zi, p0.y + (p1.y - p0.y) * t)); }
      }
      const onEdge = clip.filter((q) => Math.abs(q.x - zi) < 1e-6), path = clip.filter((q) => Math.abs(q.x - zi) >= 1e-6);
      if (onEdge.length < 2 || !path.length) continue;
      const ySill = Math.min(...onEdge.map((q) => q.y)), yTop = Math.max(...onEdge.map((q) => q.y));
      // the arch path, from the sill up to where it crosses the inner edge
      const up = path[0].y <= path[path.length - 1].y ? path : path.slice().reverse();
      const V = (z, y) => new THREE.Vector2(z, y);
      const poly = [V(zo, yoB), V(zi, yiB), V(zi, ySill), ...up, V(zi, yTop), V(zi, yiT), V(zo, yoT)];
      const sg = new THREE.ShapeGeometry(new THREE.Shape(poly));
      const sp = sg.attributes.position, si = sg.index;
      const xAt = (z) => xo + ((z - zo) * (xi - xo)) / (zi - zo);
      // planar uvs: affine in (z, y) from the first original triangle
      const t0 = T[0], [q0, q1, q2] = t0.p, d = (q1.z - q0.z) * (q2.y - q0.y) - (q2.z - q0.z) * (q1.y - q0.y);
      const uvAt = (z, y) => {
        const l1 = ((z - q0.z) * (q2.y - q0.y) - (q2.z - q0.z) * (y - q0.y)) / d, l2 = ((q1.z - q0.z) * (y - q0.y) - (z - q0.z) * (q1.y - q0.y)) / d;
        const U = t0.uv;
        return [U[0].x + (U[1].x - U[0].x) * l1 + (U[2].x - U[0].x) * l2, U[0].y + (U[1].y - U[0].y) * l1 + (U[2].y - U[0].y) * l2];
      };
      const w = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      for (let k = 0; k < si.count; k += 3) {
        const ids = [si.getX(k), si.getX(k + 1), si.getX(k + 2)];
        ids.forEach((id, j) => { const z = sp.getX(id), y = sp.getY(id); w[j].set(xAt(z), y, z); });
        nr.subVectors(w[1], w[0]).cross(_v.subVectors(w[2], w[0]));
        const order = nr.dot(t0.n) < 0 ? [0, 2, 1] : [0, 1, 2];
        for (const j of order) {
          P.push(w[j].x, w[j].y, w[j].z); N.push(t0.n.x, t0.n.y, t0.n.z);
          if (t0.uv) UV.push(...uvAt(w[j].z, w[j].y));
        }
      }
      sg.dispose();
    }
    const ng = new THREE.BufferGeometry();
    ng.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    ng.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    if (UV.length) ng.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
    const m = new THREE.Mesh(ng, node.material);
    m.name = 'CS_Castle001_studyDoor';
    m.receiveShadow = node.receiveShadow; m.castShadow = node.castShadow;
    this.root.add(m);
    this.studyWide = P.length / 9;
  }

  /** Unbrick the Study doorway (wall plane x 73.7..74.6) and take away the balustrade that crossed it. */
  hangPhotos() {
    const loader = new THREE.TextureLoader();
    const geo = new THREE.PlaneGeometry(1, 1);
    for (const [ax, pc, u0, u1, y0, y1, n] of GALLERY_PHOTOS) {
      const w = u1 - u0, h = y1 - y0, F = w / h;
      const nrm = ax === 'x' ? new THREE.Vector3(pc < 67 ? 1 : -1, 0, 0) : new THREE.Vector3(0, 0, pc > -7 ? -1 : 1);
      const mat = new THREE.MeshBasicMaterial({ color: 0xd9d2c6, fog: false });
      const m = new THREE.Mesh(geo, mat);
      m.scale.set(w, h, 1);
      const c = new THREE.Vector3((u0 + u1) / 2, (y0 + y1) / 2, (u0 + u1) / 2);
      if (ax === 'x') c.x = pc; else c.z = pc;
      c.addScaledVector(nrm, 0.03);
      m.position.copy(c);
      m.lookAt(c.clone().add(nrm));
      m.name = `GalleryPhoto_${n}`;
      m.userData.photo = n;
      (this.photos || (this.photos = [])).push(m);
      this.scene.add(m);
      loader.load(`/img/gallery/photo_${String(n).padStart(2, '0')}.jpg`, (t) => {
        // cover the frame: crop the photo's longer side to the canvas's shape, centred
        const I = t.image.width / t.image.height;
        if (I > F) { t.repeat.set(F / I, 1); t.offset.set((1 - F / I) / 2, 0); } else { t.repeat.set(1, I / F); t.offset.set(0, (1 - I / F) / 2); }
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8;
        mat.map = t;
        mat.needsUpdate = true;
      });
    }
  }

  async retagOrbs(root) {
    await document.fonts?.load('700 60px Cinzel').catch(() => {});
    root.updateMatrixWorld(true);
    const p = new THREE.Vector3();
    for (let i = 0; i < ORB_TOOLS.length; i++) {
      const id = String(i).padStart(2, '0');
      const label = root.getObjectByName(`CS_MemoryLabel_${id}_mesh_w`);
      const orb = root.getObjectByName(`CS_MemoryOrb_${id}001`);
      if (!orb) continue;
      if (label) label.removeFromParent();
      orb.geometry.computeBoundingSphere();
      p.copy(orb.geometry.boundingSphere.center).applyMatrix4(orb.matrixWorld);
      // the ink is the orb's own glow pushed most of the way to black; the tag behind it is the glow, paled
      const glow = orb.material.emissive ? orb.material.emissive.clone() : new THREE.Color(0xffffff);
      const ink = glow.clone().multiplyScalar(0.2);
      const paper = glow.clone().lerp(new THREE.Color(1, 1, 1), 0.4);
      const s = orbTag(ORB_TOOLS[i], ink, paper);
      s.position.set(p.x, p.y + (ORB_TOOLS[i] === 'Blender' ? -0.17 : 0.17), p.z);   // Blender's sits under its orb, clear of DaVinci's
      s.name = `OrbTag_${id}`;
      this.scene.add(s);
    }
  }

  openStudyDoor(root) {
    const D = STUDY_DOOR;
    root.updateMatrixWorld(true);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    const inDoor = (v) => v.z > D.zc - D.w / 2 - 0.12 && v.z < D.zc + D.w / 2 + 0.12 && v.y > D.y - 0.05 && v.y < D.y + D.h + 0.12;
    const strip = (m, drop) => {
      const g = m.geometry, pos = g.attributes.position, idx = g.index;
      if (!idx) return 0;
      const keep = [];
      let k = 0;
      for (let i = 0; i < idx.count; i += 3) {
        a.fromBufferAttribute(pos, idx.getX(i)).applyMatrix4(m.matrixWorld);
        b.fromBufferAttribute(pos, idx.getX(i + 1)).applyMatrix4(m.matrixWorld);
        c.fromBufferAttribute(pos, idx.getX(i + 2)).applyMatrix4(m.matrixWorld);
        n.subVectors(b, a).cross(_v.subVectors(c, a)).normalize();
        if (drop(a, b, c, n)) k++; else keep.push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
      }
      if (k) g.setIndex(keep);
      return k;
    };
    let cut = 0;
    // the brick infill: a slab standing in the opening between x 73.7 and 74.02 (the wall's own stair-side face
    // at x 74.01, facing -x, stays)
    root.traverse((m) => {
      if (!m.isMesh || !/^CS_Portrait_Room/.test(m.name)) return;
      cut += strip(m, (a, b, c, n) => [a, b, c].every((v) => v.x > 73.68 && v.x < 74.03 && inDoor(v)) && !(n.x < -0.99 && a.x > 73.9));
    });
    // the balustrade across the top of the stair, right in the doorway (rails, balusters, newels and urns)
    root.traverse((m) => {
      if (!m.isMesh || !/^CS_Portrait_Stair/.test(m.name)) return;
      cut += strip(m, (a, b, c) => {
        const x = (a.x + b.x + c.x) / 3, y = (a.y + b.y + c.y) / 3, z = (a.z + b.z + c.z) / 3;
        return x > 73.15 && x < 74.1 && z > -13.6 && z < -10.6 && y > 81.38 && y < 83.6;
      });
    });
    // the castle's outer shell has one big face through the middle of the wall: cut the arch through it
    this.openArch(root, 'CS_Castle001', { x: D.zc, y: D.y, w: D.w + 0.04, h: D.h + 0.03, spring: D.spring, z: -74.31, rotY: Math.PI / 2 });
    this.studyCut = cut;
  }

  /** Dark-oak pointed frame around a doorway, standing proud of the wall (plane z = o.z, facing +z). */
  addArchFrame(o, mats) {
    const wood = [...mats].find((m) => /^(CS_)?LibWoodDark$/.test(m.name)) || new THREE.MeshStandardMaterial({ color: 0x2a170c, roughness: 0.6 });
    const inner = archPts(o.x, o.y, o.w, o.h, o.spring), outer = archPts(o.x, o.y, o.w + 2 * o.band, o.h + o.band, o.spring);
    const sh = new THREE.Shape([...outer, ...inner.slice().reverse()]);
    const g = new THREE.ExtrudeGeometry(sh, { depth: o.depth, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1, curveSegments: 4 });
    g.translate(0, 0, o.z);
    const m = new THREE.Mesh(g, wood);
    m.name = o.name || 'PortraitGate_frame';
    // a slimmer inner moulding in iron, like the strap work on the castle doors
    const ib = archPts(o.x, o.y, o.w + 0.05, o.h + 0.03, o.spring), ii = archPts(o.x, o.y, o.w - 0.02, o.h - 0.02, o.spring);
    const g2 = new THREE.ExtrudeGeometry(new THREE.Shape([...ib, ...ii.slice().reverse()]), { depth: o.depth + 0.04, bevelEnabled: false });
    g2.translate(0, 0, o.z);
    const iron = [...mats].find((mm) => /^(CS_)?Iron$/.test(mm.name)) || wood;
    const m2 = new THREE.Mesh(g2, iron);
    const out = [m, m2];
    // a doorway casing lines the whole depth of the opening (o.lining: wall thickness), like a wooden door frame
    if (o.lining) {
      const li = archPts(o.x, o.y, o.w + 0.1, o.h + 0.06, o.spring), lo = archPts(o.x, o.y, o.w, o.h, o.spring);
      const g3 = new THREE.ExtrudeGeometry(new THREE.Shape([...li, ...lo.slice().reverse()]), { depth: o.lining, bevelEnabled: false, curveSegments: 4 });
      g3.translate(0, 0, o.z - o.lining);
      out.push(new THREE.Mesh(g3, wood));
    }
    for (const x of out) {
      x.rotation.y = -(o.rotY || 0);
      x.castShadow = false; x.receiveShadow = true;
      this.root.add(x);
    }
  }

  /**
   * Great Hall ceiling -> an enchanted sky: deep blue with slow drifting clouds and twinkling stars
   * (procedural, from world position, so the untextured gabled vault needs no UVs). The roof trusses
   * that crossed it go, so the sky reads clearly; the banners and lanterns stay, floating under it.
   */
  enchantCeiling(root) {
    const ceil = root.getObjectByName('CS_GreatHall_Shell001_8');
    if (ceil) {
      this.skyCeil = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uBright: { value: 1 } },
        side: THREE.DoubleSide, fog: false,
        vertexShader: /* glsl */`
          varying vec3 vW;
          void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: /* glsl */`
          uniform float uTime, uBright; varying vec3 vW;
          float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
          float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
          float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a * n2(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
          void main(){
            // a deep night sky: near-black navy, heavy slow storm clouds lit blue at their edges by a hidden
            // moon, and many small stars in the clear patches between them
            vec2 p = vW.xz * 0.05;
            float t = uTime * 0.014;
            float n = fbm(p + vec2(t, t * 0.35));
            float m = fbm(p * 2.4 + vec2(-t * 1.3, t * 0.25) + n * 1.6);
            float c2 = fbm(p * 5.0 + vec2(t * 2.0, -t) + m);
            float cloud = smoothstep(0.42, 0.85, 0.5 * n + 0.5 * m);
            float body = cloud * (0.55 + 0.45 * c2);                            // billowy, lumpy cloud mass
            vec3 night = vec3(0.0015, 0.004, 0.016), deep = vec3(0.006, 0.016, 0.055);
            vec3 cl = vec3(0.03, 0.07, 0.2), rim = vec3(0.16, 0.3, 0.68);
            vec3 col = mix(night, deep, smoothstep(0.2, 0.8, n));
            col = mix(col, cl, body);
            float edge = smoothstep(0.35, 0.75, body) * (1.0 - smoothstep(0.75, 1.0, body));
            col += rim * edge * (0.35 + 0.65 * c2) * 0.8;                      // moonlit rims of the clouds
            col += vec3(0.05, 0.1, 0.26) * pow(1.0 - abs(vW.z - 15.0) / 9.0, 3.0) * 0.12;   // faint glow along the ridge
            // stars: two layers (many faint, a few bright), hidden behind the cloud
            float clear = 1.0 - smoothstep(0.08, 0.5, body);
            for (int L = 0; L < 2; L++) {
              float sc = L == 0 ? 2.6 : 1.1;
              vec2 g = vW.xz * sc, id = floor(g), f = fract(g) - 0.5;
              float hs = h21(id + float(L) * 31.0);
              vec2 o = vec2(h21(id + 3.1), h21(id + 7.7)) - 0.5;
              float d = length(f - o * 0.7);
              float tw = 0.5 + 0.5 * sin(uTime * (1.0 + hs * 3.5) + hs * 40.0);
              float star = step(L == 0 ? 0.72 : 0.9, hs) * smoothstep(L == 0 ? 0.06 : 0.09, 0.0, d) * tw;
              col += vec3(0.8, 0.88, 1.0) * star * (L == 0 ? 0.9 : 2.6) * clear;
            }
            gl_FragColor = vec4(col * uBright, 1.0);
          }`,
      });
      ceil.material = this.skyCeil;
    }
    const truss = root.getObjectByName('CS_Hall_RoofBannersLanterns001');
    if (truss && /RoofTimber/.test(truss.material.name)) truss.parent.remove(truss);
    // the hall's modelled candles: the wax no longer glows like a light-stick (only the flames do), and
    // hundreds more candles float up into the sky, every flame with a soft warm halo
    const WAX = { CS_CandleWax0: 0.12, CS_CandleWax1: 0.22, CS_CandleWax2: 0.4 };
    for (const f of this.flicker) if (WAX[f.m.name] !== undefined) { f.base *= WAX[f.m.name]; f.m.emissiveIntensity = f.base; }
    const flames = [];
    root.traverse((o) => { if (o.isMesh && /^CS_Hall_Candles_/.test(o.name) && /Flame/.test(o.material.name)) flames.push(o); });
    this.hallCandles = new HallCandles(this.scene, flames);
    // the great end window: deep night-blue stained glass under the sky, not a bright cyan panel
    const glass = root.getObjectByName('CS_GreatHall_Shell001_7');
    if (glass && glass.material.name === 'CS_HallGlassEnd') { glass.material.emissive.setHex(0x23488f); glass.material.emissiveIntensity = 0.42; }
  }

  /** Pull the old study board (gold frame + painted panel + bronze title) out of the scene; return where it stood. */
  takeResumeBoard(root) {
    const grp = root.getObjectByName('CS_Study_Resume_w');
    const paint = root.getObjectByName('CS_Study_Resume001_1');
    if (!grp || !paint) return null;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(grp), pb = new THREE.Box3().setFromObject(paint);
    // facing: normal of the panel's largest triangle, pointed toward the study (the side the tour views it from)
    const p = paint.geometry.attributes.position, idx = paint.geometry.index;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    let best = 0;
    const nT = (idx ? idx.count : p.count) / 3;
    for (let i = 0; i < nT; i++) {
      const g = (k) => (idx ? idx.getX(3 * i + k) : 3 * i + k);
      a.fromBufferAttribute(p, g(0)).applyMatrix4(paint.matrixWorld);
      b.fromBufferAttribute(p, g(1)).applyMatrix4(paint.matrixWorld);
      c.fromBufferAttribute(p, g(2)).applyMatrix4(paint.matrixWorld);
      const cr = b.clone().sub(a).cross(c.clone().sub(a));
      if (cr.length() > best) { best = cr.length(); n.copy(cr).normalize(); }
    }
    n.y = 0; n.normalize();
    const centre = pb.getCenter(new THREE.Vector3());
    const toRoom = new THREE.Vector3(79.2 - centre.x, 0, -12.6 - centre.z);   // tour camera while it faces the board
    if (n.dot(toRoom) < 0) n.negate();
    for (const name of ['CS_Study_Resume_w', 'CS_Study_ResumeTitle_mesh_w']) {
      const o = root.getObjectByName(name);
      if (o) o.parent.remove(o);
    }
    // the small easel's three legs are merged into the study woodwork: drop the triangles inside its footprint
    const ew = root.getObjectByName('CS_Study_Owlery001_4');
    if (ew && ew.geometry.index) {
      const pos = ew.geometry.attributes.position, ix = ew.geometry.index, keep = [], v = new THREE.Vector3();
      for (let i = 0; i < ix.count; i += 3) {
        let inside = true;
        for (let k = 0; k < 3; k++) {
          v.fromBufferAttribute(pos, ix.getX(i + k)).applyMatrix4(ew.matrixWorld);
          if (Math.hypot(v.x - centre.x, v.z - centre.z) > 1.0 || v.y > box.max.y + 0.9) { inside = false; break; }
        }
        if (!inside) keep.push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2));
      }
      ew.geometry.setIndex(keep);
    }
    const gold = paint.parent.children.find((o) => o.isMesh && o !== paint)?.material;
    return { x: centre.x, z: centre.z, y0: box.min.y, n, gold };
  }

  /** A large easel board: oak backing, gold frame and the résumé page itself (readable, lightly self-lit). */
  async addResumeBoard(s, mats, renderer) {
    const PW = 1.5, PH = PW * (2000 / 1414), B = 0.08, FLOOR = 81.41;
    const wood = [...mats].find((m) => /^(CS_)?LibWoodDark$/.test(m.name)) || new THREE.MeshStandardMaterial({ color: 0x2a170c, roughness: 0.6 });
    const gold = new THREE.MeshStandardMaterial({ color: 0xc9a14a, metalness: 0.55, roughness: 0.38, emissive: 0x2a1c06, emissiveIntensity: 1 });
    const tex = await new THREE.TextureLoader().loadAsync('/img/resume.png').catch(() => null);
    const g = new THREE.Group();
    g.name = 'Study_ResumeBoard';
    const yBot = s.y0, cy = yBot + B + PH / 2;
    // backing panel
    const back = new THREE.Mesh(new THREE.BoxGeometry(PW + 2 * B, PH + 2 * B, 0.05), wood);
    back.position.set(0, cy, -0.03);
    // gold frame: four bars standing proud of the page
    const bar = (w, h, x, y) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.06), gold); m.position.set(x, y, 0.02); return m; };
    g.add(back,
      bar(PW + 2 * B, B, 0, cy + PH / 2 + B / 2), bar(PW + 2 * B, B, 0, cy - PH / 2 - B / 2),
      bar(B, PH, -PW / 2 - B / 2, cy), bar(B, PH, PW / 2 + B / 2, cy));
    // the page
    if (tex) {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const paper = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH),
        new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.1, roughness: 0.9, metalness: 0 }));
      paper.position.set(0, cy, 0.006);
      paper.name = 'Study_ResumePage';
      g.add(paper);
    }
    // easel: two front legs and a back leg, plus the ledge the board rests on
    const top = cy + PH / 2 + B + 0.25, legLen = top - FLOOR;
    const leg = (x, zTop, zBot) => {
      const len = Math.hypot(legLen, zTop - zBot);
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.07, len, 0.05), wood);
      m.position.set(x, FLOOR + legLen / 2, (zTop + zBot) / 2);
      m.rotation.x = Math.atan2(zTop - zBot, legLen);
      return m;
    };
    const ledge = new THREE.Mesh(new THREE.BoxGeometry(PW + 2 * B + 0.2, 0.06, 0.18), wood);
    ledge.position.set(0, yBot - 0.03, 0.04);
    const sx = PW / 2 + B + 0.045;                       // front legs just outside the frame, behind the page
    g.add(leg(-sx, -0.07, -0.02), leg(sx, -0.07, -0.02), leg(0, -0.1, -0.85), ledge);
    g.children.forEach((m) => { if (m.isMesh) { m.castShadow = false; m.receiveShadow = true; } });
    g.position.set(s.x, 0, s.z);
    g.rotation.y = Math.atan2(s.n.x, s.n.z);   // local +z (page front) -> the room
    this.root.add(g);
    g.updateMatrixWorld(true);
    this.resumeBoard = g;
    this.resumeNormal = new THREE.Vector3(0, 0, 1).transformDirection(g.matrixWorld);
    // the download button is part of the board: a brass plate fixed to the front of the ledge, engraved
    // "DOWNLOAD RÉSUMÉ"; it glows softly, brighter under the cursor, and a tap on it saves the PDF
    await document.fonts?.load('700 40px Cinzel').catch(() => {});
    const btn = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.17), new THREE.MeshBasicMaterial({ map: plateTexture(), transparent: true, toneMapped: false }));
    btn.position.set(0, yBot - 0.035, 0.136);
    btn.name = 'Study_ResumeDownload';
    g.add(btn);
    btn.updateMatrixWorld(true);
    this.resumeBtn = btn;
  }

  /** Wall lanterns of the gothic corridor (Blender hex_lantern on the piers + the two by the far door). */
  planTorches() {
    const ls = this.data.lights.filter((l) => /^PassageTorch/.test(l.n) && (Math.abs(l.e - 38.5) < 0.5 || Math.abs(l.e - 44) < 0.5));
    this.torches = [];
    if (!ls.length) return;
    const side = ls.filter((l) => l.e < 40);
    const zc = side.reduce((s, l) => s + l.p[2], 0) / Math.max(1, side.length);   // corridor runs along x
    const xc = ls.reduce((s, l) => s + l.p[0], 0) / ls.length;
    for (const l of ls) {
      const end = l.e > 40;
      const L = new THREE.Vector3(...l.p);
      const n = end ? new THREE.Vector3(Math.sign(xc - L.x), 0, 0) : new THREE.Vector3(0, 0, Math.sign(zc - L.z) || 1);
      const off = end ? 0.34 : 0.52;                                   // lantern centre -> wall
      const wall = L.clone().addScaledVector(n, -off);
      const base = wall.clone().addScaledVector(n, end ? 0.16 : 0.42);
      base.y = L.y - (end ? 1.841 : 1.671) + 1.28;                     // floor + 1.28 m
      const axis = _up.clone().multiplyScalar(Math.cos(TORCH_TILT)).addScaledVector(n, Math.sin(TORCH_TILT));
      this.torches.push({ L, n, off, end, wall, base, axis, armD: end ? 0.01 : 0.36 });
      l.p = base.clone().addScaledVector(axis, 0.72).toArray();         // lamp + halo now sit in the flame
    }
  }

  /** Cut the lantern, its candle and sconce out of the merged corridor meshes. */
  stripLanterns(root) {
    const T = this.torches, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), v = new THREE.Vector3();
    const box = new THREE.Box3(), side = new THREE.Vector3();
    const inLantern = (t, p) => {
      v.subVectors(p, t.wall);
      const dn = v.dot(t.n), along = Math.abs(v.dot(side.crossVectors(t.n, _up))), dy = p.y - t.L.y;
      return along < 0.2 && dn > (t.end ? -0.06 : 0.24) && dn < t.off + 0.2 && dy > -0.26 && dy < 0.37;
    };
    let cut = 0;
    root.traverse((o) => {
      if (!o.isMesh || !LANTERN_MATS.test(o.material.name)) return;
      const g = o.geometry;
      g.computeBoundingBox();
      box.copy(g.boundingBox).applyMatrix4(o.matrixWorld);
      const near = T.filter((t) => box.distanceToPoint(t.L) < 1.2);
      if (!near.length) return;
      const pos = g.attributes.position, idx = g.index, n = idx ? idx.count : pos.count, keep = [];
      for (let i = 0; i < n; i += 3) {
        const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
        a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
        a.add(b).add(c).multiplyScalar(1 / 3).applyMatrix4(o.matrixWorld);
        if (near.some((t) => inLantern(t, a))) { cut++; continue; }
        keep.push(i0, i1, i2);
      }
      if (keep.length < n) g.setIndex(keep);
    });
    this.lanternTrisCut = cut;
  }

  /** Instanced manor torches (shaft, cage, flame cards, embers) on small iron brackets. */
  addTorches(gl, mats) {
    const T = this.torches, n = T.length;
    gl.scene.updateMatrixWorld(true);
    const parts = [], bb = new THREE.Box3();
    gl.scene.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
      g.computeBoundingBox();
      bb.union(g.boundingBox);
      parts.push({ g, m: o.material });
    });
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), k = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1), Z = new THREE.Vector3(0, 0, 1), p = new THREE.Vector3(), s = new THREE.Vector3();
    const orient = (t) => {
      qy.setFromUnitVectors(Z, t.n);
      k.crossVectors(_up, t.n).normalize();
      return q.setFromAxisAngle(k, TORCH_TILT).multiply(qy);
    };
    const group = (this.torchGroup = new THREE.Group());
    for (const { g, m } of parts) {
      g.translate(0, -bb.min.y, 0).scale(TORCH_S, TORCH_S, TORCH_S);
      const glow = !!m.emissiveMap;
      if (glow) {                                    // flame cards + embers: keep the artist's textures, just glow + flicker
        m.depthWrite = false;
        m.emissiveIntensity = 2.6;
        this.flicker.push({ m, base: m.emissiveIntensity, ph: Math.random() * 10 });
      } else m.envMapIntensity = 0.7;
      const im = new THREE.InstancedMesh(g, m, n);
      T.forEach((t, i) => im.setMatrixAt(i, m4.compose(t.base, orient(t), one)));
      im.computeBoundingSphere();
      im.renderOrder = glow ? 2 : 0;
      group.add(im);
    }
    // bracket: wall plate, arm, and a ring round the shaft 0.3 m up
    const iron = [...mats].find((m) => /^(CS_)?Iron$/.test(m.name)) || new THREE.MeshStandardMaterial({ color: 0x0b0b0c, metalness: 0.9, roughness: 0.5 });
    const hR = 0.3;
    const arm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.03, 1).translate(0, 0, 0.5), iron, n);
    const plate = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.17, 0.025), iron, n);
    const ring = new THREE.InstancedMesh(new THREE.TorusGeometry(0.03, 0.008, 6, 18).rotateX(Math.PI / 2), iron, n);
    T.forEach((t, i) => {
      const rc = t.base.clone().addScaledVector(t.axis, hR);
      const dR = rc.clone().sub(t.wall).dot(t.n);
      qy.setFromUnitVectors(Z, t.n);
      p.copy(t.wall).addScaledVector(t.n, t.armD); p.y = rc.y;
      arm.setMatrixAt(i, m4.compose(p, qy, s.set(1, 1, Math.max(0.02, dR - 0.03 - t.armD))));
      plate.setMatrixAt(i, m4.compose(p, qy, one));
      ring.setMatrixAt(i, m4.compose(rc, orient(t), one));
    });
    for (const im of [arm, plate, ring]) { im.computeBoundingSphere(); group.add(im); }
    this.scene.add(group);
  }

  addHalos() {
    const src = this.data.lights.filter((l) => l.t === 'P' && /Torch|Lantern|Candle|Fire|Brazier|Sconce|Lamp|Glow/i.test(l.n));
    const n = src.length + this.data.flames.length;
    const pos = new Float32Array(n * 3), sz = new Float32Array(n), ph = new Float32Array(n);
    src.forEach((l, i) => { pos.set(l.p, i * 3); sz[i] = Math.min(2.2, 0.35 + Math.sqrt(l.e) * 0.08); ph[i] = Math.random() * 100; });
    this.data.flames.forEach((f, j) => { const i = src.length + j; pos.set([f[0], f[1] + f[3] * 0.5, f[2]], i * 3); sz[i] = 2.4 + f[3]; ph[i] = Math.random() * 100; });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('size', new THREE.BufferAttribute(sz, 1));
    g.setAttribute('phase', new THREE.BufferAttribute(ph, 1));
    this.halos = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uTex: { value: makeGlowTexture() }, uScale: { value: 600 } },
      vertexShader: `attribute float size; attribute float phase; uniform float uTime; uniform float uScale; varying float vF;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
          vF = 0.78 + 0.14 * sin(uTime * 9.0 + phase) + 0.08 * sin(uTime * 23.0 + phase * 1.7);
          vF *= smoothstep(1.5, 7.0, -mv.z);            // fade glows the camera brushes past
          gl_PointSize = min(140.0, size * vF * uScale / max(0.5, -mv.z)); }`,
      fragmentShader: `uniform sampler2D uTex; varying float vF; void main(){ vec4 c = texture2D(uTex, gl_PointCoord); gl_FragColor = vec4(c.rgb * 1.15 * vF, c.a * 0.85); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    this.halos.frustumCulled = false;
    this.scene.add(this.halos);
  }

  addMotes() {
    const n = 700;
    const pos = new Float32Array(n * 3), ph = new Float32Array(n);
    for (let i = 0; i < n; i++) { pos.set([(Math.random() - 0.5) * 24, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 24], i * 3); ph[i] = Math.random() * 100; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('phase', new THREE.BufferAttribute(ph, 1));
    this.motes = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uWarm: { value: 1 } },
      vertexShader: `attribute float phase; uniform float uTime; uniform vec3 uCam; varying float vA;
        void main(){
          vec3 p = position + vec3(sin(uTime * 0.21 + phase) * 0.8, uTime * 0.12 + sin(uTime * 0.5 + phase) * 0.3, cos(uTime * 0.17 + phase) * 0.8);
          p = mod(p - uCam + vec3(12.0, 6.0, 12.0), vec3(24.0, 12.0, 24.0)) - vec3(12.0, 6.0, 12.0) + uCam;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          vA = (0.5 + 0.5 * sin(uTime * 2.0 + phase)) * smoothstep(12.0, 4.0, length(p - uCam)) * smoothstep(1.5, 3.5, -mv.z);
          gl_PointSize = min(6.0, (0.8 + fract(phase) * 1.2) * 18.0 / max(1.0, -mv.z)); }`,
      fragmentShader: `uniform float uWarm; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard;
          vec3 c = mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.8, 0.5), uWarm); gl_FragColor = vec4(c * 1.6, (1.0 - d * 2.0) * vA * 0.55); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    this.motes.frustumCulled = false;
    this.scene.add(this.motes);
  }

  resize() {
    if (!this.renderer) return;
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    const a = w / h;
    // keep the Blender camera's horizontal field of view at 16:9 and wider; crop the sides on narrow screens
    const hf = THREE.MathUtils.degToRad(this.data.hfov);
    const vf = 2 * Math.atan(Math.tan(hf / 2) / Math.max(a, 16 / 9));
    this.camera.fov = THREE.MathUtils.radToDeg(vf);
    this.camera.aspect = a;
    this.camera.updateProjectionMatrix();
    if (this.halos) this.halos.material.uniforms.uScale.value = h * 0.9;
  }

  /** float frame in Blender timeline units */
  sample(frame, outP, outQ) {
    const d = this.data;
    const s = THREE.MathUtils.clamp((frame - d.frame_start) / d.step, 0, this.nSamples - 1.0001);
    const i = Math.floor(s), t = s - i;
    const P = d.cam_p, Q = d.cam_q;
    outP.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).lerp(_v.set(P[i * 3 + 3], P[i * 3 + 4], P[i * 3 + 5]), t);
    outQ.set(Q[i * 4], Q[i * 4 + 1], Q[i * 4 + 2], Q[i * 4 + 3]).slerp(_q.set(Q[i * 4 + 4], Q[i * 4 + 5], Q[i * 4 + 6], Q[i * 4 + 7]), t);
  }

  setFrame(frame) {
    this.frame = frame;
    if (frame <= 0 && this.pro) this.prologuePose(frame);
    else {
      if (this.pro) this.pro.u = 1;
      this.sample(frame, this.camera.position, this.camera.quaternion);
      // a hand-made side route (the Library's upper gallery) takes the camera over while it runs
      if (this.detour && this.detour.u !== null) this.detour.pose(this.detour.u, this.camera.position, this.camera.quaternion);
    }
    for (const { node, d } of this.doors) {
      // the great doors follow the tour's own clock (they open on a click), the others the walk's frame
      const df = this.gateFrame != null && /Gate_Leaf/.test(node.name) ? this.gateFrame : frame;
      const s = THREE.MathUtils.clamp((Math.max(df, 1) - d.f0) / d.step, 0, d.q.length / 4 - 1.0001);
      const i = Math.floor(s), t = s - i, q = d.q;
      node.quaternion.set(q[i * 4], q[i * 4 + 1], q[i * 4 + 2], q[i * 4 + 3]).slerp(_q.set(q[i * 4 + 4], q[i * 4 + 5], q[i * 4 + 6], q[i * 4 + 7]), t);
    }
  }

  updateLights(dt) {
    const cam = this.camera.position;
    const scored = this.lamps.map((l) => ({ l, s: l.e / (l.p.distanceToSquared(cam) + 9) }));
    scored.sort((a, b) => b.s - a.s);
    const want = new Set(scored.slice(0, POOL).map((x) => x.l.id));
    const assigned = new Set();
    for (const L of this.pool) {
      const u = L.userData;
      if (u.id >= 0 && want.has(u.id)) { u.target = 1; assigned.add(u.id); } else u.target = 0;
    }
    for (const { l } of scored.slice(0, POOL)) {
      if (assigned.has(l.id)) continue;
      const free = this.pool.find((L) => L.userData.cur < 0.02 && L.userData.target === 0);
      if (!free) break;
      Object.assign(free.userData, { id: l.id, target: 1, cur: 0, base: l.e * W_TO_CD, ph: Math.random() * 10, fl: /Torch|Fire|Candle|Brazier/i.test(l.n) });
      free.position.copy(l.p);
      free.color.copy(l.c);
      assigned.add(l.id);
    }
    const t = performance.now() / 1000;
    for (const L of this.pool) {
      const u = L.userData;
      u.cur += (u.target - u.cur) * Math.min(1, dt * 3.5);
      const fl = u.fl ? 0.86 + 0.1 * Math.sin(t * 11 + u.ph) + 0.06 * Math.sin(t * 27 + u.ph * 2) : 1;
      L.intensity = u.base * u.cur * fl;   // never toggle .visible: a changing light count recompiles every shader
    }
  }

  render(dt) {
    if (!this.ready) return;
    const t = performance.now() / 1000;
    // pointer parallax + a slow breath, on top of the Blender camera
    this.pointerS.lerp(this.pointer, Math.min(1, dt * 6));       // follows the cursor closely, still without jitter
    this.setFrame(this.frame);
    // in the Great Hall the gaze lifts to the enchanted sky (eases in after the doors, out before the far turn)
    const look = HALL_LOOKUP * THREE.MathUtils.smoothstep(this.frame, 1165, 1250) * (1 - THREE.MathUtils.smoothstep(this.frame, 1560, 1640));
    // last leg (Study -> Owlery): you fly behind the guide owl, so the camera moves like one: banks into
    // the curves of the stair, bobs and nods with the wingbeat, and lifts in a long gentle swoop
    const fw = THREE.MathUtils.smoothstep(this.frame, LEG0, LEG0 + 45) * (1 - THREE.MathUtils.smoothstep(this.frame, LEG1 - 30, LEG1));
    let roll = 0, nod = 0;
    if (fw > 0.001) {
      this.sample(this.frame - 4, _fa, _fq); _fd.set(0, 0, -1).applyQuaternion(_fq);
      const y0 = Math.atan2(_fd.x, _fd.z);
      this.sample(this.frame + 4, _fa, _fq); _fd.set(0, 0, -1).applyQuaternion(_fq);
      let dy = Math.atan2(_fd.x, _fd.z) - y0;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      roll = THREE.MathUtils.clamp(dy * 0.9, -0.14, 0.14) * fw;
      const beat = t * Math.PI * 2 * 1.6;
      nod = Math.sin(beat + 0.8) * 0.007 * fw;
      this.flyBob = (Math.sin(beat) * 0.035 + Math.sin(Math.PI * (this.frame - LEG0) / (LEG1 - LEG0)) * 0.12) * fw;
    } else this.flyBob = 0;
    // where you look: the path's own view, turned by the mouse position (move the cursor toward an edge to
    // look that way, like in a game) and by any drag / A-D turning, eased so it never snaps
    const L = this.look, ke = Math.min(1, dt * 7);
    L.yaw += (L.tYaw - L.yaw) * ke;
    L.pitch += (L.tPitch - L.pitch) * ke;
    const Z = this.zoomV || (this.zoomV = { x: 0, y: 0, w: 1, tx: 0, ty: 0, tw: 1 });
    const hover = (this.lookHover === false ? 0 : 1) * Z.w;   // zoomed in, the cursor sways the view far less
    _e.set(-this.pointerS.y * 0.38 * hover - L.pitch + Math.sin(t * 0.6) * 0.004 + look + nod, -this.pointerS.x * 0.7 * hover - L.yaw, roll, 'YXZ');
    if (this.skyCeil) this.skyCeil.uniforms.uTime.value = t;
    if (this.hallCandles) this.hallCandles.update(t, false, this.camera.position);
    this.lookQ = (this.lookQ || new THREE.Quaternion()).setFromEuler(_e);
    this.camera.quaternion.multiply(_q.copy(this.lookQ));
    this.camera.position.y += Math.sin(t * 0.9) * 0.015 + this.flyBob;
    // in the Owlery you rise off the top step into the room (over the stair rail) and your eyes follow the
    // guide owl round it, a little behind, like turning your head
    const tw = this.guide ? THREE.MathUtils.smoothstep(this.guide.trackW || 0, 0, 1) : 0;
    if (tw > 0.001) {
      _fa.set(OWLERY_ROOM.x - this.camera.position.x, 0, OWLERY_ROOM.z - this.camera.position.z);
      const d = _fa.length();
      _fa.multiplyScalar(Math.min(OWLERY_STEP_IN, d * 0.5) / Math.max(d, 1e-6));
      _fa.y = OWLERY_LIFT;
      this.camera.position.addScaledVector(_fa, tw);
    }
    this.guide && this.guide.update(this.frame, dt, false);
    if (tw > 0.001) {
      _fm.lookAt(this.camera.position, this.guide.round ? this.guide.trackPoint : this.guide.pivot.position, this.camera.up);
      _fq.setFromRotationMatrix(_fm);
      if (!this.trackQ) this.trackQ = this.camera.quaternion.clone();
      if (!this.guide.trackHold) this.trackQ.slerp(_fq, Math.min(1, dt * 2.6));
      this.camera.quaternion.slerp(this.trackQ, tw);
    } else this.trackQ = null;

    const inside = THREE.MathUtils.smoothstep(this.frame, EXTERIOR_UNTIL - 80, EXTERIOR_UNTIL + 20);
    const pu = this.pro ? this.pro.u : 1;          // 0 = far front shot, 1 = at the gate and beyond
    const outFog = THREE.MathUtils.lerp(0.0011, 0.0045, THREE.MathUtils.smoothstep(pu, 0.45, 1));
    this.scene.fog.density = THREE.MathUtils.lerp(outFog, 0.0105, inside);
    this.sky.material.uniforms.uOut.value = 1 - inside;
    for (const s of this.mist) {
      const u = s.userData;
      s.position.x = u.x + Math.sin(t * 0.05 * u.sp + u.ph) * 22;
      const near = THREE.MathUtils.smoothstep(s.position.distanceTo(this.camera.position), 40, 140);
      s.material.opacity = u.o * (1 - inside) * near * (0.85 + 0.15 * Math.sin(t * 0.3 + u.ph));
      s.visible = s.material.opacity > 0.005;
    }
    this.scene.fog.color.setRGB(...lerp3([0.045, 0.07, 0.12], [0.07, 0.05, 0.035], inside));
    this.hemi.intensity = THREE.MathUtils.lerp(0.16, 0.38, inside);
    this.moon.intensity = THREE.MathUtils.lerp(0.55, 0.12, inside);
    this.stars.material.uniforms.uOpacity.value = 1 - inside;
    this.stars.material.uniforms.uTime.value = t;
    this.halos.material.uniforms.uTime.value = t;
    this.motes.material.uniforms.uTime.value = t;
    this.motes.material.uniforms.uCam.value.copy(this.camera.position);
    this.motes.material.uniforms.uWarm.value = inside;
    for (const f of this.flicker) f.m.emissiveIntensity = f.base * (0.86 + 0.1 * Math.sin(t * 10 + f.ph) + 0.05 * Math.sin(t * 25 + f.ph));
    // distance cull (inside the castle nothing beyond ~120 m can be seen)
    const R = THREE.MathUtils.lerp(900, 110, inside);
    const cp = this.camera.position;
    for (const k of this.cullables) k.o.visible = k.c.distanceTo(cp) - k.r < R;
    this.updateLights(dt);
    this.adapt(dt);
    // zoom: show just a part of the full view (the region you pinched / zoomed into), eased
    const kz = Math.min(1, dt * 8);
    Z.x += (Z.tx - Z.x) * kz; Z.y += (Z.ty - Z.y) * kz; Z.w += (Z.tw - Z.w) * kz;
    if (Z.w < 0.998) {
      const W = window.innerWidth, H = window.innerHeight;
      this.camera.setViewOffset(W, H, Z.x * W, Z.y * H, Z.w * W, Z.w * H);
    } else if (this.camera.view && this.camera.view.enabled) { Z.x = Z.y = 0; Z.w = 1; this.camera.clearViewOffset(); }
    this.composer.render(dt);
  }

  /** zoom by factor k into the point under the screen position (sx, sy) in CSS px (pinch / ctrl + / -) */
  zoomAt(k, sx, sy) {
    const Z = this.zoomV || (this.zoomV = { x: 0, y: 0, w: 1, tx: 0, ty: 0, tw: 1 });
    const fx = sx / window.innerWidth, fy = sy / window.innerHeight;
    const px = Z.tx + fx * Z.tw, py = Z.ty + fy * Z.tw;              // that point in the full view
    const w = THREE.MathUtils.clamp(Z.tw / k, 0.22, 1);             // up to about 4.5x
    Z.tw = w;
    Z.tx = THREE.MathUtils.clamp(px - fx * w, 0, 1 - w);
    Z.ty = THREE.MathUtils.clamp(py - fy * w, 0, 1 - w);
  }
  zoomReset(now = false) {
    const Z = this.zoomV;
    if (!Z) return;
    Z.tx = Z.ty = 0; Z.tw = 1;
    if (now) { Z.x = Z.y = 0; Z.w = 1; this.camera.clearViewOffset(); }
  }
  zoomed() { return !!this.zoomV && this.zoomV.tw < 0.98; }

  /** the first solid surface under the screen position (ndc nx, ny): { object, point, distance } or null */
  pick(nx, ny) {
    _ray.setFromCamera(_v2.set(nx, ny), this.camera);
    _ray.camera = this.camera;
    _ray.far = 400;
    const hit = _ray.intersectObject(this.scene, true).find((h) => solid(h.object)) || null;
    _ray.far = Infinity;
    return hit;
  }
  /** is there a solid surface between a and b (stopping just short of b)? */
  blocked(a, b) {
    const d = _fd.subVectors(b, a), len = d.length();
    _ray.set(a, d.normalize());
    _ray.camera = this.camera;
    _ray.far = Math.max(0, len - 0.35);
    const hit = _ray.intersectObject(this.scene, true).some((h) => solid(h.object));
    _ray.far = Infinity;
    return hit;
  }
  /** is the pointer over one of the gallery's photographs? (cheap: tests the photos only) */
  overPhoto(nx, ny) {
    if (!this.photos) return false;
    _ray.setFromCamera(_v2.set(nx, ny), this.camera);
    _ray.far = 14;
    const hit = _ray.intersectObjects(this.photos, false).length > 0;
    _ray.far = Infinity;
    return hit;
  }

  /** turn your head so the point under the screen position (ndc nx, ny) comes to the middle of the view */
  faceScreenPoint(nx, ny) {
    _ray.setFromCamera(_v2.set(nx, ny), this.camera);
    const d = _fa.copy(_ray.ray.direction);
    // the walk's own heading = the camera without the look turn on top
    const pathQ = _fq.copy(this.camera.quaternion).multiply(_q.copy(this.lookQ || _q.identity()).invert());
    d.applyQuaternion(pathQ.invert());
    const yaw = Math.atan2(-d.x, -d.z), pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1));
    const hover = (this.lookHover === false ? 0 : 1) * (this.zoomV ? this.zoomV.w : 1);
    const L = this.look;
    L.tYaw = -this.pointerS.x * 0.7 * hover - yaw;
    L.tPitch = THREE.MathUtils.clamp(-this.pointerS.y * 0.38 * hover - pitch, -1.05, 1.05);
    // keep the turn the short way round from where you look now
    L.tYaw = L.yaw + Math.atan2(Math.sin(L.tYaw - L.yaw), Math.cos(L.tYaw - L.yaw));
    // a zoom stays on what you clicked: re-centre it on the middle of the screen
    if (this.zoomed()) { const Z = this.zoomV; Z.tx = Z.ty = (1 - Z.tw) / 2; }
  }

  // adaptive resolution: keep the frame time near 1/50 s on slower GPUs, sharpen on fast ones
  adapt(dt) {
    if (!this.dpr) { this.dpr = this.renderer.getPixelRatio(); this.slow = 0; this.fast = 0; this.ema = 1 / 60; }
    if (dt <= 0 || dt > 0.25) return;
    this.ema += (dt - this.ema) * 0.08;
    const max = Math.min(2.25, (window.devicePixelRatio || 1) * 1.75);   // supersample up to 1.75× on fast GPUs
    if (this.ema > 1 / 38) this.slow++; else this.slow = 0;
    if (this.ema < 1 / 57) this.fast++; else this.fast = 0;
    let next = this.dpr;
    if (this.slow > 40) next = Math.max(0.55, this.dpr - 0.1);
    if (this.fast > 180) next = Math.min(max, this.dpr + 0.05);
    if (next !== this.dpr) {
      this.dpr = next; this.slow = this.fast = 0;
      this.renderer.setPixelRatio(next);
      this.resize();
    }
  }
}

// contrast-adaptive sharpening (after AMD's CAS): sharpens soft detail more than edges that are already crisp
const SHARPEN = {
  uniforms: { tDiffuse: { value: null }, amount: { value: 0.32 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float amount; varying vec2 vUv;
    void main(){
      vec2 px = 1.0 / vec2(textureSize(tDiffuse, 0));
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb, s = texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb;
      vec3 e = texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb, w = texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb;
      vec3 mn = min(c, min(min(n, s), min(e, w))), mx = max(c, max(max(n, s), max(e, w)));
      vec3 k = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, 1e-4), 0.0, 1.0));
      vec3 wgt = -k * mix(0.125, 0.2, amount);
      vec3 o = (c + (n + s + e + w) * wgt) / (1.0 + 4.0 * wgt);
      gl_FragColor = vec4(clamp(o, 0.0, 1.0), 1.0);
    }`,
};

/** pointed (two-centred) arch outline: left sill -> up -> apex -> down -> right sill */
// the Headmaster's Study doorway (wall in the plane x ≈ 74; opening centred at z, sill y, width w, apex h)
const STUDY_DOOR = { zc: -12.04, y: 81.41, w: 2.5, h: 3.18, spring: 2.05 };

function archPts(x, y0, w, h, spring, n = 14) {
  const hw = w / 2, ys = y0 + spring, rise = h - spring;
  const R = (hw * hw + rise * rise) / (2 * hw), th = Math.PI - Math.asin(Math.min(1, rise / R)), cx = x - hw + R;
  const left = [];
  for (let i = 0; i <= n; i++) { const t = Math.PI + (th - Math.PI) * (i / n); left.push(new THREE.Vector2(cx + R * Math.cos(t), ys + R * Math.sin(t))); }
  const pts = [new THREE.Vector2(x - hw, y0), ...left];
  for (let i = n - 1; i >= 0; i--) pts.push(new THREE.Vector2(2 * x - left[i].x, left[i].y));
  pts.push(new THREE.Vector2(x + hw, y0));
  return pts;
}

/** 2D convex hull (monotone chain), counter-clockwise */
function convexHull(pts) {
  const p = pts.slice().sort((u, v) => u.x - v.x || u.y - v.y);
  const cr = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo = [], hi = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 1e-9) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 1e-9) hi.pop(); hi.push(q); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _fa = new THREE.Vector3(), _fd = new THREE.Vector3(), _fq = new THREE.Quaternion();
const _fm = new THREE.Matrix4();
const _ray = new THREE.Raycaster(), _v2 = new THREE.Vector2();
// a surface a click can land on: a visible, mostly opaque mesh (not dust, halos or glows)
function solid(o) {
  if (!o.isMesh) return false;
  const m = Array.isArray(o.material) ? o.material[0] : o.material;
  if (m && m.transparent && (m.opacity < 0.5 || m.depthWrite === false)) return false;
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}
const _m = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);
const lerp3 = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);

/** the brass plate on the résumé board's ledge: a canvas texture with an engraved arrow and label */
function plateTexture() {
  const W = 688, H = 136, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const r = 26, path = (x, y, w, h, rr) => { g.beginPath(); g.moveTo(x + rr, y); g.arcTo(x + w, y, x + w, y + h, rr); g.arcTo(x + w, y + h, x, y + h, rr); g.arcTo(x, y + h, x, y, rr); g.arcTo(x, y, x + w, y, rr); g.closePath(); };
  const lg = g.createLinearGradient(0, 0, 0, H);
  lg.addColorStop(0, '#f6dc9c'); lg.addColorStop(0.45, '#e2b261'); lg.addColorStop(1, '#9c6a26');
  path(4, 4, W - 8, H - 8, r); g.fillStyle = lg; g.fill();
  g.lineWidth = 4; g.strokeStyle = 'rgba(70,42,10,.85)'; g.stroke();
  path(14, 14, W - 28, H - 28, r - 10); g.lineWidth = 2; g.strokeStyle = 'rgba(255,240,200,.7)'; g.stroke();
  // engraved: dark fill with a light lip under it
  const ink = (dy, col) => {
    g.save(); g.translate(0, dy); g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round';
    const ax = 92, ay = 34;
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax, ay + 50); g.moveTo(ax - 20, ay + 30); g.lineTo(ax, ay + 50); g.lineTo(ax + 20, ay + 30);
    g.moveTo(ax - 26, ay + 68); g.lineTo(ax + 26, ay + 68); g.stroke();
    g.font = '700 46px Cinzel, Georgia, serif'; g.textBaseline = 'middle';
    g.fillText('DOWNLOAD RÉSUMÉ', 140, H / 2 + 3);
    g.restore();
  };
  ink(2, 'rgba(255,244,214,.55)');
  ink(0, '#3a2408');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
