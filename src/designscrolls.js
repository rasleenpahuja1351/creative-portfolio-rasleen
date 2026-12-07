// Graphic designs in the Arcane Library's upper gallery: roll-up scrolls like the Owlery's banner (a gilt rod,
// navy cloth, a gilt weight along the hem) hung on the bookshelves round the walkway. Each waits rolled up with a
// small tag under it; a click lets the cloth drop and unroll to show the design woven into it, and then the
// design opens large in a banner that unrolls the same way (a looping video for the animated poster).
import * as THREE from 'three';
import { DESIGNS } from './content.js';

const CENTRE = new THREE.Vector3(20.22, 0, -21.65);   // middle of the library's round room
const TOP = 85.8;             // the rod's height (the gallery floor is at 83.5, eyes at 85.15)
const W = 1.0, H = 1.42;      // the unrolled cloth
const R0 = 0.075, R1 = 0.04;  // radius of the cloth roll: full, and once unrolled down to its weight rod
const UNROLL = 1.7;           // seconds to unroll
const CW = 640, CH = Math.round(CW * H / W);
const X_SVG = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8"/></svg>';

const loadImg = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

export class DesignScrolls {
  constructor(castle, uiRoot, audio) {
    this.castle = castle;
    this.audio = audio;
    this.group = new THREE.Group();
    this.group.name = 'DesignScrolls';
    castle.scene.add(this.group);
    this.items = [];
    this.ray = new THREE.Raycaster();
    this._v = new THREE.Vector3();
    this._n = new THREE.Vector2();
    this.inGallery = false;
    this.viewOpen = false;
    // self-lit colours, so the scrolls read in the candle-lit gallery
    const B = (color, o = {}) => new THREE.MeshBasicMaterial({ color, fog: false, ...o });
    this.mats = { gold: B(0xd4a24c), goldDeep: B(0x8a6428), cord: B(0xb08a48), cloth: B(0x16223c) };
    const sc = document.createElement('canvas');
    sc.width = sc.height = 128;
    const sg = sc.getContext('2d'), gr = sg.createRadialGradient(64, 64, 8, 64, 64, 64);
    gr.addColorStop(0, 'rgba(0,0,0,0.8)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = gr; sg.fillRect(0, 0, 128, 128);
    this.shadowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false, fog: false });
    DESIGNS.forEach((d, i) => this.items.push(this.build(d, i)));
    this.group.updateMatrixWorld(true);
    this.buildUi(uiRoot);
  }

  build(d, i) {
    const { gold, goldDeep, cord: cordM, cloth } = this.mats;
    const g = new THREE.Group();
    const th = (d.face * Math.PI) / 180, n = new THREE.Vector3(Math.cos(th), 0, Math.sin(th));   // the shelf's face, toward the room
    g.position.copy(CENTRE).addScaledVector(n, -(d.r - 0.09)).setY(TOP);
    g.rotation.y = Math.atan2(n.x, n.z);                  // local +z (the cloth's face) looks out over the walkway
    this.group.add(g);
    // the gilt rod with round finials, hung on two cords from a nail in the shelf
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, W + 0.1, 14).rotateZ(Math.PI / 2), gold);
    rod.position.set(0, 0, 0.035);
    const fin = (x, s = 1) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.042 * s, 14, 10), gold); m.position.set(x, 0, 0.035); return m; };
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.6, H + 0.6).translate(0, -(H + 0.6) / 2 + 0.25, 0), this.shadowMat);
    shadow.position.z = 0.004;
    shadow.renderOrder = -1;
    const nail = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), gold);
    nail.position.set(0, 0.3, -0.02);
    const cord = (x) => {
      const a = new THREE.Vector3(x, 0.01, 0.03), b = new THREE.Vector3(0, 0.3, -0.01);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, a.distanceTo(b), 6), cordM);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      return m;
    };
    g.add(shadow, rod, fin(-(W / 2 + 0.06)), fin(W / 2 + 0.06), nail, cord(-W * 0.4), cord(W * 0.4));
    // the rolled cloth round its gilt weight rod; it travels down as the cloth unrolls
    const roll = new THREE.Group();
    const clothRoll = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, W, 28, 1, false).rotateZ(Math.PI / 2), cloth);
    const weight = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, W + 0.08, 10).rotateZ(Math.PI / 2), goldDeep);
    const tie = new THREE.Mesh(new THREE.TorusGeometry(R0 + 0.004, 0.007, 8, 24).rotateY(Math.PI / 2), gold);
    roll.add(clothRoll, weight, fin(-(W / 2 + 0.05), 0.75), fin(W / 2 + 0.05, 0.75), tie);
    g.add(roll);
    // the cloth: a gently rippled sheet hanging from the rod, revealed from the top as the roll drops
    const geo = new THREE.PlaneGeometry(W, H, 28, 1);
    geo.translate(0, -H / 2, 0);
    const pos = geo.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k);
      pos.setZ(k, 0.01 * Math.sin(x * 8 + i) + 0.02 * Math.pow(Math.abs(x) / (W / 2), 3));
    }
    geo.computeVertexNormals();
    const canvas = document.createElement('canvas');
    canvas.width = CW; canvas.height = CH;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const sheet = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, color: 0xcfcfcf, side: THREE.DoubleSide, fog: false }));
    sheet.position.set(0, -0.02, 0.02);
    sheet.visible = false;
    g.add(sheet);
    const it = { d, i, g, n, rod, roll, clothRoll, tie, sheet, tex, canvas, shadow, t: 0, target: 0, eased: 0 };
    if (d.video) {
      const v = document.createElement('video');
      Object.assign(v, { src: d.src, muted: true, loop: true, playsInline: true, preload: 'auto' });
      v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
      it.video = v;
    }
    this.paint(it);
    this.pose(it, 0);
    return it;
  }

  /** the cloth: navy weave, a gilt frame, the design inside it, its name stitched along the hem */
  async paint(it) {
    const d = it.d;
    const art = d.video ? null : await loadImg(d.src);
    await document.fonts?.load('700 30px Cinzel').catch(() => {});
    const c = document.createElement('canvas');
    c.width = CW; c.height = CH;
    const g = c.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 0, CH);
    bg.addColorStop(0, '#15213b'); bg.addColorStop(1, '#0a1222');
    g.fillStyle = bg; g.fillRect(0, 0, CW, CH);
    g.globalAlpha = 0.05; g.fillStyle = '#fff';
    for (let y = 0; y < CH; y += 4) g.fillRect(0, y, CW, 1);           // a faint weave
    g.globalAlpha = 1;
    // gilt borders
    g.strokeStyle = '#d4a24c'; g.lineWidth = 4; g.strokeRect(14, 14, CW - 28, CH - 28);
    g.strokeStyle = 'rgba(212,162,76,0.5)'; g.lineWidth = 1.5; g.strokeRect(24, 24, CW - 48, CH - 48);
    // the design's window
    const box = { x: 44, y: 44, w: CW - 88, h: CH - 44 - 112 };
    const r = Math.min(box.w / d.w, box.h / d.h);
    const aw = Math.round(d.w * r), ah = Math.round(d.h * r);
    it.art = { x: box.x + (box.w - aw) / 2, y: box.y + (box.h - ah) / 2, w: aw, h: ah };
    const A = it.art;
    g.fillStyle = '#05080f'; g.fillRect(A.x - 6, A.y - 6, A.w + 12, A.h + 12);
    g.strokeStyle = '#d4a24c'; g.lineWidth = 2; g.strokeRect(A.x - 6, A.y - 6, A.w + 12, A.h + 12);
    if (art) g.drawImage(art, A.x, A.y, A.w, A.h);
    // the name along the hem, with a little diamond on each side
    g.fillStyle = '#e8c477'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '700 30px Cinzel, Georgia, serif';
    const ty = CH - 66;
    spaced(g, d.title.toUpperCase(), CW / 2, ty, 4);
    g.font = '400 15px Cinzel, Georgia, serif'; g.fillStyle = 'rgba(232,196,119,0.75)';
    spaced(g, d.kind.toUpperCase(), CW / 2, ty + 32, 3);
    it.base = c;
    this.draw(it);
  }

  /** copy the painted cloth (plus the video's current frame) into the sheet's texture */
  draw(it) {
    if (!it.base) return;
    const g = it.canvas.getContext('2d');
    g.drawImage(it.base, 0, 0);
    if (it.video && it.video.readyState >= 2) { const A = it.art; g.drawImage(it.video, A.x, A.y, A.w, A.h); }
    it.tex.needsUpdate = true;
  }

  /** the sheet shows its top `e` part; the roll sits on its lower edge, turning as it goes */
  pose(it, e) {
    const len = e * H, r = R0 + (R1 - R0) * e;
    it.clothRoll.scale.set(1, r, r);
    it.roll.position.set(0, -0.03 - len - r * 0.8, 0.035 + r * 0.6);
    it.roll.rotation.x = -len / ((R0 + R1) / 2);
    it.sheet.visible = e > 0.002;
    it.sheet.scale.y = Math.max(0.0001, e);
    it.tex.repeat.set(1, Math.max(0.0001, e));
    it.tex.offset.set(0, 1 - e);
    it.shadow.scale.y = 0.18 + 0.82 * e;
    it.tie.visible = e < 0.06;
    it.tie.scale.setScalar(Math.max(0.01, 1 - e * 12));
  }

  /** a tap at ndc (nx, ny): unroll a rolled scroll (its banner opens once it is down), open an unrolled one */
  tap(nx, ny) {
    const it = this.pick(nx, ny);
    if (!it) return false;
    this.use(it);
    return true;
  }
  use(it) {
    if (it.target === 0) this.unroll(it, true);
    else if (it.t > 0.98) this.openView(it.i);
    else it.autoOpen = true;
  }
  unroll(it, open) {
    if (it.target === 1) return;
    it.target = 1;
    it.autoOpen = !!open;
    it.tag.querySelector('span').textContent = 'Unrolling…';
    this.audio && (this.audio.paper(), this.audio.magic(0.55));
  }

  pick(nx, ny) {
    if (!this.group.visible || !this.inGallery) return null;
    this.ray.setFromCamera(this._n.set(nx, ny), this.castle.camera);
    const objs = [];
    this.items.forEach((it) => { objs.push(it.roll, it.rod); if (it.sheet.visible) objs.push(it.sheet); });
    const h = this.ray.intersectObjects(objs, true)[0];
    if (!h || h.distance > 18) return null;
    // the scroll must be in plain view (not behind the rail or round the bend of the shelves)
    if (this.castle.blocked(this.ray.ray.origin.clone(), h.point)) return null;
    let o = h.object;
    while (o && !this.items.some((x) => x.g === o)) o = o.parent;
    return (o && this.items.find((x) => x.g === o)) || null;
  }

  // ------------------------------------------------------------------ DOM: tags under the scrolls, the banner
  buildUi(root) {
    const box = (this.ui = document.createElement('div'));
    box.className = 'scroll-tags';
    root.appendChild(box);
    this.items.forEach((it) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'scroll-tag design-tag';
      b.innerHTML = `<b>${it.d.title}</b><span>✦ Click to unroll</span>`;
      b.addEventListener('click', () => { this.onUse && this.onUse(it); this.use(it); });
      box.appendChild(b);
      it.tag = b;
    });
    // the banner: a gilt rod, the navy cloth that unrolls with the design on it, and the weight along its hem
    const v = (this.view = document.createElement('div'));
    v.className = 'design-view';
    v.setAttribute('role', 'dialog');
    v.setAttribute('aria-modal', 'true');
    v.setAttribute('aria-labelledby', 'dv-title');
    v.innerHTML = `<div class="dv-move"><div class="ob-rod"><i></i></div>
      <div class="dv-cloth">
        <button type="button" class="dv-close" aria-label="Close the design" title="Close">${X_SVG}</button>
        <figure class="dv-art"><img alt="" /><video muted loop playsinline preload="none"></video></figure>
        <div class="dv-body">
          <span class="dv-eyebrow"></span>
          <h3 id="dv-title"></h3>
          <p class="dv-text"></p>
          <div class="dv-nav">
            <button type="button" class="dv-prev" aria-label="Previous design">‹</button>
            <span class="dv-count"></span>
            <button type="button" class="dv-next" aria-label="Next design">›</button>
          </div>
          <span class="dv-foot">The Upper Gallery · scroll or press space to walk on</span>
        </div>
      </div>
      <div class="ob-weight"></div></div>`;
    root.appendChild(v);
    v.querySelector('.dv-close').addEventListener('click', () => this.closeView());
    v.querySelector('.dv-prev').addEventListener('click', () => this.openView((this.cur + DESIGNS.length - 1) % DESIGNS.length));
    v.querySelector('.dv-next').addEventListener('click', () => this.openView((this.cur + 1) % DESIGNS.length));
    v.addEventListener('click', (e) => { if (e.target === v) this.closeView(); });
    v.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    v.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.stopPropagation(); this.openView((this.cur + 1) % DESIGNS.length); }
      else if (e.key === 'ArrowLeft') { e.stopPropagation(); this.openView((this.cur + DESIGNS.length - 1) % DESIGNS.length); }
    });
  }

  /** the large banner for design i: drops and unrolls from its rod */
  openView(i) {
    const d = DESIGNS[i], V = this.view, img = V.querySelector('.dv-art img'), vid = V.querySelector('.dv-art video');
    this.cur = i;
    // the scroll on the shelf comes down too, if it was still rolled
    const it = this.items[i];
    if (it.target === 0) { it.target = 1; it.autoOpen = false; }
    V.querySelector('.dv-art').style.aspectRatio = `${d.w} / ${d.h}`;
    if (d.video) {
      img.hidden = true; img.removeAttribute('src');
      vid.hidden = false;
      if (vid.getAttribute('src') !== d.src) vid.src = d.src;
      vid.play().catch(() => {});
    } else {
      vid.pause(); vid.hidden = true; vid.removeAttribute('src'); vid.load();
      img.hidden = false; img.src = d.src;
      img.alt = `${d.title}: ${d.kind.toLowerCase()} by Rasleen Pahuja`;
    }
    vid.setAttribute('aria-label', `${d.title}: ${d.kind.toLowerCase()} by Rasleen Pahuja`);
    V.querySelector('.dv-eyebrow').textContent = d.kind;
    V.querySelector('#dv-title').textContent = d.title;
    V.querySelector('.dv-text').textContent = d.text;
    V.querySelector('.dv-count').textContent = `${i + 1} / ${DESIGNS.length}`;
    // replay the drop: rolled up, then down it comes
    V.classList.remove('drop', 'settled');
    V.classList.add('on');
    clearTimeout(this._dropT); clearTimeout(this._setT);
    void V.offsetWidth;
    const cloth = V.querySelector('.dv-cloth');
    V.style.setProperty('--dv-h', `${cloth.offsetHeight}px`);
    this._dropT = setTimeout(() => V.classList.add('drop'), 30);
    this._setT = setTimeout(() => V.classList.add('settled'), 1500);
    if (!this.viewOpen) setTimeout(() => V.querySelector('.dv-close').focus({ preventScroll: true }), 60);
    this.viewOpen = true;
    this.audio && (this.audio.paper(), this.audio.magic(0.45));
  }

  closeView() {
    if (!this.viewOpen) return;
    const V = this.view;
    V.classList.remove('on', 'drop', 'settled');
    V.querySelector('.dv-art video').pause();
    this.viewOpen = false;
  }

  /** per frame: unroll, keep the tags under the scrolls, light the one under the cursor, play the video cloth */
  update(dt, inGallery) {
    const C = this.castle, cam = C.camera;
    this.inGallery = inGallery;
    this.group.visible = cam.position.distanceTo(_mid.set(CENTRE.x, 84, CENTRE.z)) < 26;
    let hot = null;
    if (inGallery && C.pointerOnScene && !this.viewOpen) hot = this.pick(C.pointer.x, -C.pointer.y);
    if (!!hot !== this._hot) { this._hot = !!hot; C.renderer.domElement.classList.toggle('over-design', !!hot); }
    for (const it of this.items) {
      if (it.t !== it.target) {
        it.t = Math.min(it.target, it.t + dt / UNROLL);
        if (it.t >= 1) {
          it.t = 1;
          it.tag.querySelector('span').textContent = '✦ Click to view the design';
          if (it.autoOpen && inGallery) { it.autoOpen = false; this.openView(it.i); }
        }
      }
      it.eased = easeInOut(it.t);
      this.pose(it, it.eased);
      // the animated poster plays on its cloth while it hangs open and in sight
      if (it.video) {
        const play = this.group.visible && it.t > 0.05;
        if (play && it.video.paused) it.video.play().catch(() => {});
        else if (!play && !it.video.paused) it.video.pause();
        if (play && (it.vt = (it.vt || 0) + dt) > 1 / 24) { it.vt = 0; this.draw(it); }
      }
      // the tag: just under the roll, when the scroll faces you and is near
      let on = false;
      if (inGallery && !this.viewOpen) {
        this._v.set(0, -0.03 - it.eased * H - R0 * 2.2 - 0.06, 0.05);
        it.g.localToWorld(this._v);
        const d = cam.position.distanceTo(this._v);
        _d.copy(cam.position).sub(it.g.position); _d.y = 0;
        const facing = _d.normalize().dot(it.n) > 0.25;
        this._v.project(cam);
        on = facing && d < 12 && this._v.z < 1 && Math.abs(this._v.x) < 0.92 && this._v.y > -0.9 && this._v.y < 0.85;
        if (on) {
          const s = Math.max(0.72, Math.min(1.05, 4.5 / d));
          it.tag.style.transform = `translate3d(${(this._v.x * 0.5 + 0.5) * innerWidth}px, ${(-this._v.y * 0.5 + 0.5) * innerHeight}px, 0) translate(-50%, 0) scale(${s})`;
        }
      }
      if (on !== it.tagOn) { it.tagOn = on; it.tag.classList.toggle('on', on); }
      it.tag.classList.toggle('hot', hot === it);
      it.sheet.material.color.setHex(hot === it ? 0xffffff : 0xcfcfcf);
    }
  }

  hide() {
    this.closeView();
    this.items.forEach((it) => { it.tagOn = false; it.tag.classList.remove('on'); });
  }
}

const _mid = new THREE.Vector3(), _d = new THREE.Vector3();
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function spaced(g, text, x, y, sp) {
  // letter-spaced centred text
  const chars = [...text], ws = chars.map((ch) => g.measureText(ch).width);
  const total = ws.reduce((a, b) => a + b, 0) + sp * (chars.length - 1);
  let cx = x - total / 2;
  const al = g.textAlign;
  g.textAlign = 'left';
  chars.forEach((ch, i) => { g.fillText(ch, cx, y); cx += ws[i] + sp; });
  g.textAlign = al;
}
