// Project scrolls in the Apprentice's Chamber: vintage map-paper scrolls (the old-map model's parchment) hung
// on cords between the pillars of the north wall. Each waits rolled up under its wooden rod with a small
// "click to unfold" tag; a click lets it drop and unroll like a curtain, the roll turning as it falls, to show
// a preview of the website on the parchment. A click on the unrolled preview opens a card with the story and
// a button to visit the live site. Scrolls without a site yet stay sealed with red wax.
import * as THREE from 'three';
import { PROJECTS } from './content.js';

// the chamber's four walls (inner faces: north z -2.00, south z -21.50, west x -61.50, east x -41.00), each with
// the point a scroll hangs from and the turn that faces its parchment into the room
const WALLS = {
  N: { pos: (u) => [u, -2.09], rotY: Math.PI },
  S: { pos: (u) => [u, -21.41], rotY: 0 },
  W: { pos: (u) => [-61.41, u], rotY: Math.PI / 2 },
  E: { pos: (u) => [-41.09, u], rotY: -Math.PI / 2 },
};
const TOP = 79.6;              // the rod's height (the floor is at 76.0, eyes at 77.75)
const W = 1.6, H = 2.3;        // the unrolled sheet
const R0 = 0.09, R1 = 0.045;   // radius of the paper roll: full, and once unrolled down to its dowel
const UNROLL = 1.9;            // seconds to unroll
const NEAR = { f0: 1900, f1: 2420 };   // tour frames around the Apprentice's Chamber
const CW = 1024, CH = Math.round(CW * H / W);

const loadImg = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

export class ProjectScrolls {
  constructor(castle, uiRoot, audio) {
    this.castle = castle;
    this.audio = audio;
    this.group = new THREE.Group();
    this.group.name = 'ProjectScrolls';
    castle.scene.add(this.group);
    this.items = [];
    this.ray = new THREE.Raycaster();
    this._v = new THREE.Vector3();
    this._n = new THREE.Vector2();
    // self-lit colours: the chamber's lamps are so bright that lit materials wash out to the wall's beige
    const B = (color, o = {}) => new THREE.MeshBasicMaterial({ color, fog: false, ...o });
    const wood = B(0x24130a), brass = B(0xc99a3e), cordM = B(0x6e5230), wax = B(0x8c1510);
    this.ribbonMat = B(0x4a0c0c);
    this.mats = { wood, brass, cordM, wax };
    // the scroll's own paper (the old map), for the roll and the sheet's back
    const paper = new THREE.TextureLoader().load('/img/projects/old-map.jpg');
    paper.colorSpace = THREE.SRGBColorSpace;
    paper.wrapS = paper.wrapT = THREE.RepeatWrapping;
    this.paper = paper;
    const rollTex = paper.clone();
    rollTex.repeat.set(1, 0.35);
    rollTex.needsUpdate = true;
    this.rollMat = new THREE.MeshBasicMaterial({ map: rollTex, color: 0xb9a888, fog: false });
    // a soft shadow on the wall behind each scroll, so it stands off the bright stone
    const sc = document.createElement('canvas');
    sc.width = 128; sc.height = 128;
    const sg = sc.getContext('2d'), gr = sg.createRadialGradient(64, 64, 8, 64, 64, 64);
    gr.addColorStop(0, 'rgba(0,0,0,0.75)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = gr; sg.fillRect(0, 0, 128, 128);
    this.shadowMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false, fog: false });

    this.clearBays(castle.root, PROJECTS.map((p) => WALLS[p.wall].pos(p.at)));
    PROJECTS.forEach((p, i) => this.items.push(this.build(p, i)));
    this.group.updateMatrixWorld(true);
    this.buildUi(uiRoot);
  }

  /** every bay of the long walls has a candle sconce at its centre: take it down where a scroll hangs instead */
  clearBays(root, spots) {
    const a = new THREE.Vector3();
    root.traverse((m) => {
      if (!m.isMesh || !/^CS_Alchemy_Laboratory001_[34]$/.test(m.name) || !m.geometry.index) return;
      const pos = m.geometry.attributes.position, ix = m.geometry.index, keep = [];
      for (let i = 0; i < ix.count; i += 3) {
        let x = 0, y = 0, z = 0;
        for (let k = 0; k < 3; k++) { a.fromBufferAttribute(pos, ix.getX(i + k)).applyMatrix4(m.matrixWorld); x += a.x / 3; y += a.y / 3; z += a.z / 3; }
        const inBay = y > 77.9 && y < 80.2 && spots.some(([sx, sz]) => Math.abs(x - sx) < 0.5 && Math.abs(z - sz) < 0.7);
        if (!inBay) keep.push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2));
      }
      if (keep.length < ix.count) m.geometry.setIndex(keep);
    });
  }

  build(p, i) {
    const { wood, brass, cordM, wax } = this.mats;
    const g = new THREE.Group();
    const wl = WALLS[p.wall], [wx, wz] = wl.pos(p.at);
    g.position.set(wx, TOP, wz);
    g.rotation.y = wl.rotY;                 // local +z (the parchment's face) looks into the room
    this.group.add(g);
    // the rod with brass finials, hung by a cord from a nail
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, W + 0.14, 14).rotateZ(Math.PI / 2), wood);
    rod.position.set(0, 0, 0.04);
    const fin = (x) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 10), brass); m.position.set(x, 0, 0.04); return m; };
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.8, H + 0.9).translate(0, -(H + 0.9) / 2 + 0.3, 0), this.shadowMat);
    shadow.position.z = 0.006;
    shadow.renderOrder = -1;
    const nail = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), brass);
    nail.position.set(0, 0.34, -0.03);
    const cord = (x) => {
      const a = new THREE.Vector3(x, 0.01, 0.02), b = new THREE.Vector3(0, 0.34, -0.02);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, a.distanceTo(b), 6), cordM);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      return m;
    };
    g.add(shadow, rod, fin(-(W / 2 + 0.07)), fin(W / 2 + 0.07), nail, cord(-W * 0.42), cord(W * 0.42));
    // the paper roll with its dowel; it travels down as the sheet unrolls
    const roll = new THREE.Group();
    const paperRoll = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, W, 28, 1, false).rotateZ(Math.PI / 2), this.rollMat);
    const dowel = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, W + 0.12, 10).rotateZ(Math.PI / 2), wood);
    roll.add(paperRoll, dowel, fin(-(W / 2 + 0.06)), fin(W / 2 + 0.06));
    roll.children[2].scale.setScalar(0.7); roll.children[3].scale.setScalar(0.7);
    g.add(roll);
    const it = { p, i, g, rod, roll, paperRoll, shadow, t: 0, target: 0, sealed: !p.url, spin: 0, wobble: 0,
      n: new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), wl.rotY) };
    if (it.sealed) {
      // red wax seal across the roll
      const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.07, 0.02, 20).rotateX(Math.PI / 2), wax);
      const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.05, R0 * 2.3, R0 * 2.3), this.ribbonMat);
      it.seal = new THREE.Group();
      it.seal.add(ribbon, seal);
      seal.position.z = R0 + 0.008;
      roll.add(it.seal);
    } else {
      // a gilt ribbon tie that slips off as it unrolls
      const tie = new THREE.Mesh(new THREE.TorusGeometry(R0 + 0.004, 0.009, 8, 24).rotateY(Math.PI / 2), brass);
      it.tie = tie;
      roll.add(tie);
      // the parchment: a gently rippled sheet hanging from the rod, revealed from the top as the roll drops
      const geo = new THREE.PlaneGeometry(W, H, 36, 1);
      geo.translate(0, -H / 2, 0);
      const pos = geo.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        const x = pos.getX(k);
        pos.setZ(k, 0.014 * Math.sin(x * 7.5 + i) + 0.01 * Math.sin(x * 15.0) + 0.03 * Math.pow(Math.abs(x) / (W / 2), 3));
      }
      geo.computeVertexNormals();
      const tex = new THREE.CanvasTexture(document.createElement('canvas'));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0x9d937f, side: THREE.DoubleSide, fog: false });
      const sheet = new THREE.Mesh(geo, mat);
      sheet.position.set(0, -0.02, 0.012);
      sheet.scale.y = 0.0001;
      sheet.visible = false;
      g.add(sheet);
      it.sheet = sheet;
      it.tex = tex;
      this.paint(it);
    }
    this.pose(it);
    return it;
  }

  /** draw the parchment: map paper, title, the site's preview in an inked frame, a few lines about it */
  async paint(it) {
    const p = it.p;
    const [map, shot] = await Promise.all([loadImg('/img/projects/old-map.jpg'), loadImg(p.preview)]);
    await document.fonts?.load('700 60px Cinzel').catch(() => {});
    await document.fonts?.load('italic 400 34px "Cormorant Garamond"').catch(() => {});
    const c = document.createElement('canvas');
    c.width = CW; c.height = CH;
    const g = c.getContext('2d');
    // paper: a portrait crop of the old map, washed lighter so ink reads on it, burnt toward the edges
    if (map) {
      const sw = map.height * (CW / CH);
      g.drawImage(map, (map.width - sw) / 2, 0, sw, map.height, 0, 0, CW, CH);
    } else { g.fillStyle = '#d8c39a'; g.fillRect(0, 0, CW, CH); }
    g.fillStyle = 'rgba(238, 222, 184, 0.5)';
    g.fillRect(0, 0, CW, CH);
    const vg = g.createRadialGradient(CW / 2, CH / 2, CW * 0.32, CW / 2, CH / 2, CH * 0.72);
    vg.addColorStop(0, 'rgba(90,55,20,0)'); vg.addColorStop(1, 'rgba(70,38,10,0.6)');
    g.fillStyle = vg; g.fillRect(0, 0, CW, CH);
    const ink = '#2b1606', inkSoft = 'rgba(43,22,6,0.78)';
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    // eyebrow and title
    g.fillStyle = inkSoft;
    g.font = '700 26px Cinzel, Georgia, serif';
    spaced(g, (p.eyebrow || '').toUpperCase(), CW / 2, 92, 5);
    g.fillStyle = ink;
    g.font = '700 84px Cinzel, Georgia, serif';
    g.fillText(p.title.toUpperCase(), CW / 2, 182);
    // a little flourish
    g.strokeStyle = inkSoft; g.lineWidth = 2;
    g.beginPath(); g.moveTo(CW / 2 - 210, 216); g.lineTo(CW / 2 - 18, 216); g.moveTo(CW / 2 + 18, 216); g.lineTo(CW / 2 + 210, 216); g.stroke();
    g.save(); g.translate(CW / 2, 216); g.rotate(Math.PI / 4); g.fillStyle = ink; g.fillRect(-7, -7, 14, 14); g.restore();
    // the preview, inked into the parchment: nearly the full width of the sheet
    const fx = 46, fy = 262, fw = CW - 92, fh = Math.round(fw * 0.625);
    g.fillStyle = '#2b1606'; g.fillRect(fx - 12, fy - 12, fw + 24, fh + 24);
    g.strokeStyle = '#c9a14a'; g.lineWidth = 3; g.strokeRect(fx - 6, fy - 6, fw + 12, fh + 12);
    if (shot) {
      const sr = shot.width / shot.height, fr = fw / fh;
      const sw = sr > fr ? shot.height * fr : shot.width, sh = sr > fr ? shot.height : shot.width / fr;
      g.drawImage(shot, 0, 0, sw, sh, fx, fy, fw, fh);
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = 'rgba(226, 196, 140, 0.4)';             // a sepia tint so it sits in the old paper
      g.fillRect(fx, fy, fw, fh);
      g.globalCompositeOperation = 'source-over';
    }
    // corner brackets
    g.strokeStyle = '#c9a14a'; g.lineWidth = 4;
    for (const [x, y, sx, sy] of [[fx - 20, fy - 20, 1, 1], [fx + fw + 20, fy - 20, -1, 1], [fx - 20, fy + fh + 20, 1, -1], [fx + fw + 20, fy + fh + 20, -1, -1]]) {
      g.beginPath(); g.moveTo(x, y + sy * 38); g.lineTo(x, y); g.lineTo(x + sx * 38, y); g.stroke();
    }
    // the story
    g.fillStyle = ink;
    g.font = 'italic 400 38px "Cormorant Garamond", Georgia, serif';
    let y = fy + fh + 92;
    for (const line of wrap(g, p.blurb || '', fw - 40)) { g.fillText(line, CW / 2, y); y += 47; }
    g.fillStyle = inkSoft;
    g.font = '700 24px Cinzel, Georgia, serif';
    spaced(g, (p.tags || []).join('  ·  ').toUpperCase(), CW / 2, y + 36, 3);
    g.font = '400 34px "Cormorant Garamond", Georgia, serif';
    g.fillStyle = ink;
    if (p.url) g.fillText(p.url.replace(/^https?:\/\//, '').replace(/\/$/, ''), CW / 2, CH - 70);
    it.tex.image = c;
    it.tex.needsUpdate = true;
  }

  /** the sheet shows its top `t` part; the roll sits on its lower edge, turning as it goes */
  pose(it, e = it.t) {
    const len = e * H;
    const r = R0 + (R1 - R0) * e;
    it.paperRoll.scale.set(1, r, r);
    it.roll.position.set(0, -0.03 - len - r * 0.8, 0.04 + r * 0.6);
    it.roll.rotation.x = -len / ((R0 + R1) / 2) + it.wobble;
    if (it.sheet) {
      it.sheet.visible = e > 0.002;
      it.sheet.scale.y = Math.max(0.0001, e);
      it.tex.repeat.set(1, Math.max(0.0001, e));
      it.tex.offset.set(0, 1 - e);
    }
    it.shadow.scale.y = 0.16 + 0.84 * e;
    if (it.tie) { it.tie.visible = e < 0.06; it.tie.scale.setScalar(Math.max(0.01, 1 - e * 12)); }
  }

  /** a tap at ndc (nx, ny): unroll a rolled scroll, open the card of an unrolled one */
  tap(nx, ny) {
    const hit = this.pick(nx, ny);
    if (!hit) return false;
    const it = hit.it;
    if (it.sealed) { it.wobble = 0.0001; it.wob = 1; this.say(it, 'sealed'); this.audio && this.audio.paper(); return true; }
    if (it.target === 0) { this.unroll(it); return true; }
    if (it.t > 0.98) { this.openCard(it); return true; }
    return true;
  }

  unroll(it) {
    it.target = 1;
    this.audio && (this.audio.paper(), this.audio.magic(0.55));
    this.say(it, 'unrolling');
  }

  pick(nx, ny) {
    if (!this.group.visible) return null;
    this.ray.setFromCamera(this._n.set(nx, ny), this.castle.camera);
    const objs = [];
    this.items.forEach((it) => { objs.push(it.roll, it.rod); if (it.sheet && it.sheet.visible) objs.push(it.sheet); });
    const h = this.ray.intersectObjects(objs, true)[0];
    if (!h || h.distance > 16) return null;
    let o = h.object;
    while (o && !this.items.some((x) => x.g === o)) o = o.parent;
    const it = o && this.items.find((x) => x.g === o);
    return it ? { it } : null;
  }

  // ------------------------------------------------------------------ DOM: tags under the scrolls, and the card
  buildUi(root) {
    const box = (this.ui = document.createElement('div'));
    box.className = 'scroll-tags';
    root.appendChild(box);
    this.items.forEach((it) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'scroll-tag' + (it.sealed ? ' sealed' : '');
      b.innerHTML = it.sealed
        ? `<b>${it.p.title}</b><span>Sealed · ${it.p.eyebrow || 'coming soon'}</span>`
        : `<b>${it.p.title}</b><span>✦ Click to unfold</span>`;
      b.addEventListener('click', () => {
        if (it.sealed) { it.wob = 1; this.say(it, 'sealed'); this.audio && this.audio.paper(); }
        else if (it.target === 0) this.unroll(it);
        else if (it.t > 0.98) this.openCard(it);
      });
      box.appendChild(b);
      it.tag = b;
    });
    // the card a preview opens into
    const card = (this.card = document.createElement('div'));
    card.className = 'scroll-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.innerHTML = `<div class="sc-sheet"><button type="button" class="sc-close" aria-label="Close">×</button>
      <p class="sc-eyebrow"></p><h3 class="sc-title"></h3><div class="sc-shot"><img alt="" /></div>
      <p class="sc-blurb"></p><p class="sc-tags"></p>
      <div class="sc-actions"><a class="sc-visit" target="_blank" rel="noopener">VISIT THE LIVE SITE <span aria-hidden="true">↗</span></a><a class="sc-code" target="_blank" rel="noopener">VIEW THE CODE</a></div></div>`;
    root.appendChild(card);
    const close = () => this.closeCard();
    card.querySelector('.sc-close').addEventListener('click', close);
    card.addEventListener('click', (e) => { if (e.target === card) close(); });
    card.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.cardOpen) { close(); e.stopImmediatePropagation(); } });
  }

  say(it, state) {
    const s = it.tag.querySelector('span');
    if (state === 'sealed') {
      s.textContent = 'Still sealed · this scroll is being written';
      clearTimeout(it.sayT);
      it.sayT = setTimeout(() => { s.textContent = `Sealed · ${it.p.eyebrow || 'coming soon'}`; }, 2600);
    } else if (state === 'unrolling') s.textContent = 'Unrolling…';
    else if (state === 'open') s.textContent = '✦ Click the preview to open it';
  }

  openCard(it) {
    const c = this.card, p = it.p;
    c.querySelector('.sc-eyebrow').textContent = p.eyebrow || '';
    c.querySelector('.sc-title').textContent = p.title;
    c.querySelector('.sc-shot img').src = p.preview;
    c.querySelector('.sc-shot img').alt = `${p.title} — preview of the live site`;
    c.querySelector('.sc-blurb').textContent = p.blurb || '';
    c.querySelector('.sc-tags').textContent = (p.tags || []).join('  ·  ');
    const v = c.querySelector('.sc-visit'), code = c.querySelector('.sc-code');
    v.href = p.url;
    code.hidden = !p.code;
    if (p.code) code.href = p.code;
    c.classList.add('on');
    this.cardOpen = true;
    this.audio && this.audio.paper();
    setTimeout(() => v.focus({ preventScroll: true }), 50);
  }

  closeCard() {
    this.card.classList.remove('on');
    this.cardOpen = false;
  }

  /** per frame: animate the scrolls, keep the tags under them, light the one under the cursor */
  update(dt, frame, intro) {
    const C = this.castle, cam = C.camera;
    const near = !intro && frame > NEAR.f0 && frame < NEAR.f1;
    this.group.visible = cam.position.distanceTo(_mid.set(-50, 78, -8)) < 30;
    let hot = null;
    if (near && C.pointerOnScene && !this.cardOpen) hot = this.pick(C.pointer.x, -C.pointer.y)?.it || null;
    C.renderer.domElement.classList.toggle('over-scroll', !!hot);
    // tags hide where the room's info card covers them, and for scrolls seen nearly edge-on
    const cardEl = near ? document.querySelector('#cards .tcard.on') : null;
    const cr = cardEl ? cardEl.getBoundingClientRect() : null;
    for (const it of this.items) {
      if (it.t !== it.target) {
        it.t = Math.min(it.target, it.t + dt / UNROLL);
        if (it.t >= 1) { it.t = 1; this.say(it, 'open'); }
      }
      if (it.wob) { it.wob = Math.max(0, it.wob - dt * 1.4); it.wobble = Math.sin(it.wob * 22) * 0.25 * it.wob; }
      it.eased = easeInOut(it.t);
      this.pose(it, it.eased);
      // the tag: just under the roll
      const show = near && !this.cardOpen;
      if (show) {
        this._v.set(0, -0.02 - it.eased * H - R0 * 2.2 - 0.08, 0.05);
        it.g.localToWorld(this._v);
        const d = cam.position.distanceTo(this._v);
        _d.copy(cam.position).sub(it.g.position); _d.y = 0;
        const facing = _d.normalize().dot(it.n) > 0.42;
        this._v.project(cam);
        const sx = (this._v.x * 0.5 + 0.5) * innerWidth, sy = (-this._v.y * 0.5 + 0.5) * innerHeight;
        const underCard = cr && sx > cr.left - 60 && sx < cr.right + 60 && sy > cr.top - 10 && sy < cr.bottom + 40;
        const on = facing && !underCard && d < 19 && this._v.z < 1 && Math.abs(this._v.x) < 0.95 && this._v.y > -0.95 && this._v.y < 0.9;
        it.tag.classList.toggle('on', on);
        it.tag.classList.toggle('hot', hot === it);
        if (on) {
          const s = Math.max(0.72, Math.min(1.1, 5.5 / d));
          it.tag.style.transform = `translate3d(${(this._v.x * 0.5 + 0.5) * innerWidth}px, ${(-this._v.y * 0.5 + 0.5) * innerHeight}px, 0) translate(-50%, 0) scale(${s})`;
        }
      } else it.tag.classList.remove('on');
      // the hovered scroll glows a touch
      if (it.sheet) it.sheet.material.color.setHex(hot === it ? 0xc2b8a3 : 0x9d937f);
      this.rollMat.color.setHex(0xb9a888);
    }
  }

  reset() {
    this.closeCard();
    this.items.forEach((it) => { it.t = it.target = 0; it.eased = 0; this.pose(it, 0); if (!it.sealed) it.tag.querySelector('span').textContent = '✦ Click to unfold'; });
  }
}

const _mid = new THREE.Vector3(), _d = new THREE.Vector3();
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function wrap(g, text, maxW) {
  const words = text.split(/\s+/), lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (g.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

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
