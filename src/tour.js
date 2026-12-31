// Scroll-driven walk through the castle: virtual scroll -> camera frame, room cards, cinematic titles,
// progress rail, traced minimap, and the Owlery delivery (owl -> parcel -> unfolding letter).
// The walk starts outside, on a wide shot of the castle front (a web-only prologue, frames <= 0),
// pauses at the gate, then follows the Blender walk-through camera room by room.
import { STOPS, LETTER, SCENES, GATE_BEAT, GALLERY_MEMORIES } from './content.js';
import { PROLOGUE } from './castle.js';
import { prep, play } from './motion.js';
import { DoorLight } from './doorfx.js';
import { LibraryDetour } from './libdetour.js';
import { ProjectScrolls } from './scrolls.js';
import { DesignScrolls } from './designscrolls.js';
import { Vector3, Raycaster, Quaternion } from 'three';
const _bv = new Vector3(), _ray = new Raycaster(), _rq = new Quaternion();

const DWELL = 1.0;        // scroll units spent at each stop (card visible, camera nearly still)
const BEAT_DWELL = 0.8;   // the pause at the gate
const FLIGHT = 2.6;       // scroll units for the flight from the castle front to the gate
const END_PAD = 0.9;      // extra scroll past the Owlery that leads on to the portfolio
const STUDY_F = 5017;     // the Headmaster's Study stop frame (the résumé board's button shows around it)
const EASE = 1.0;         // how quickly the camera follows the scroll (lower = gentler)
const MAX_PACE = 0.132;   // scroll units per second at most: the walking pace (a slow, unhurried stroll)
const SLOW_STAIR = 0.42;  // walking-pace factor from the entrance stair into the Great Hall (0.75 x 0.7, then 20% slower)
const SLOW_LIB = 0.75;    // ...and all through the Arcane Library
const SLOW_GAL = 0.4;     // ...and a slow wander through the Portrait Gallery (time to stop and click the portraits)
const SLOW_ROOM = 0.45;   // ...the Apprentice's Chamber (the website scrolls) and the Library's upper gallery (the designs)
const APPRENTICE_F = [1900, 2420];   // the walk's frames inside the Apprentice's Chamber
const ROOM_HINTS = {
  gal: 'Every portrait keeps a memory · click one to hear its story',
  up: 'Magical designs hang on these shelves · click a scroll to unroll one, or click anywhere to stroll there',
  app: 'Each scroll holds a website · click one to unfold it, or click anywhere to stroll there',
};
const GALLERY_F = [4560, 4890];   // the walk's frames inside the Portrait Gallery (the door in, up the stair to the study)
const RUSH_SECS = 7.5;    // a jump (the rail, the nav, a click on the map) glides there in about this long
const START_AT = 0.22;    // after Enter, the walk opens this far into the flight in ("A Castle Wrapped in Moonlight")
const GATE_F = 496;       // the walk waits here, before the great doors, until you click them open
const GATE_OPEN = [499, 559], GATE_SECS = 2.6;   // the doors' own swing (Blender frames) and how long a click takes to play it
const WALK_KEY = 0.192;   // scroll units per second while W / S is held
const TURN_KEY = 1.5;     // radians per second while A / D is held
const EDGE = 0.68;        // cursor beyond this (of the half-width) turns your head...
const EDGE_TURN = 2.2;    // ...at up to this many radians per second at the very edge
const smooth = (t) => t * t * (3 - 2 * t);
const easeIO = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOut3 = (t) => 1 - Math.pow(1 - t, 3);
const clamp01 = (t) => Math.max(0, Math.min(1, t));

export class Tour {
  constructor({ castle, owl, root, onExit, audio }) {
    this.castle = castle;
    this.owl = owl;
    this.root = root;
    this.onExit = onExit;
    this.audio = audio;
    this.p = 0;
    this.target = 0;
    this.active = false;
    this.locked = false;
    this.stop = -1;
    this.owlState = 'idle';
    this.keys = {};
    this.rush = 0;
    this.gate = { open: true, u: 1 };
    this.mapOn = false;   // the rail shows the way; the map opens from the top bar
  }

  init(data) {
    this.data = data;
    const byName = Object.fromEntries(data.stops.map((s) => [s.name, s.frame]));
    // nodes: the stops (with cards) and the gate beat (a pause with a cinematic title, no card).
    // fIn = the frame the camera arrives on, fOut = the frame it leaves from (the prologue ends at frame 0,
    // which is the same camera pose as the Blender gate marker, so the jump 0 -> gate frame is seamless).
    const nodes = [];
    STOPS.forEach((st, i) => {
      const f = st.front ? this.castle.frontFrame : (st.frame ?? byName[st.marker]);
      nodes.push({ stop: i, fIn: f, fOut: f, dwell: DWELL });
      if (st.front) nodes.push({ stop: -1, beat: GATE_BEAT, fIn: 0, fOut: byName[st.marker], dwell: BEAT_DWELL });
      // a side route after this stop (the Library's first-floor gallery): the Blender walk holds still at
      // st.detour.frame while the route's own camera runs, then carries on from the same pose
      if (st.detour) {
        this.libDetour = new LibraryDetour(this.castle, st.detour.frame);
        this.castle.detour = this.libDetour;
        nodes.push({ stop: -1, detour: true, beat: st.detour.beat, fIn: st.detour.frame, fOut: st.detour.frame, dwell: st.detour.len });
      }
    });
    let s = 0;
    this.knots = nodes.map((n, j) => {
      const k = { ...n, s0: s, s1: s + n.dwell, creep: 0, travel: 0 };
      s += n.dwell;
      if (j < nodes.length - 1) {
        const gap = nodes[j + 1].fIn - n.fOut;
        k.creep = n.detour ? 0 : Math.min(18, gap * 0.05);
        k.travel = n.fOut < 0 ? FLIGHT : Math.max(1.3, gap / 240);
        s += k.travel;
      }
      return k;
    });
    this.sk = this.knots.filter((k) => k.stop >= 0);     // one knot per stop
    this.F = this.sk.map((k) => k.fOut);
    this.total = s + END_PAD;
    this.buildDom();
    this.bindInput();
  }

  // ------------------------------------------------------------------ DOM
  buildDom() {
    const cards = this.root.querySelector('#cards');
    const X = '<button class="tc-close" type="button" aria-label="Close this card" title="Close"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8"/></svg></button>';
    cards.innerHTML = STOPS.map((st, i) => (st.html ? `<article class="tcard${st.gate ? ' gate' : ''}" data-i="${i}">${st.gate ? '' : X}${st.html}</article>` : '')).join('');
    this.cards = [...cards.querySelectorAll('.tcard')].reduce((o, el) => ((o[+el.dataset.i] = el), o), {});
    Object.values(this.cards).forEach((c) => this.prepCard(c));
    this.cine = this.root.querySelector('.cine');
    this.doorFx = new DoorLight(this.root.querySelector('.doorfx'), this.castle);

    const ol = this.root.querySelector('.rail-stops');
    const last = this.sk[this.sk.length - 1].s0;
    ol.innerHTML = STOPS.map((st, i) => `<li style="top:${(this.sk[i].s0 / last) * 100}%" data-i="${i}"><span>${st.label}</span></li>`).join('');
    this.railDots = [...ol.children];
    this.railFill = this.root.querySelector('.rail-fill');
    this.railCount = this.root.querySelector('.rail-count b');
    // the Portrait Gallery: a small note inviting a click, and the pop-up that tells a portrait's memory
    const gh = (this.galHint = document.createElement('div'));
    gh.className = 'gal-hint';
    gh.setAttribute('role', 'status');
    gh.innerHTML = '<i aria-hidden="true">✦</i> Every portrait keeps a memory · click one to hear its story';
    const mem = (this.memory = document.createElement('div'));
    mem.className = 'memory';
    mem.setAttribute('role', 'dialog');
    mem.setAttribute('aria-labelledby', 'memory-label');
    mem.innerHTML = `<button class="mem-close" type="button" aria-label="Close this memory" title="Close"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8"/></svg></button>
      <figure class="mem-photo"><img alt="" /></figure>
      <div class="mem-body"><span class="mem-eyebrow" id="memory-label"></span><p class="mem-text"></p><span class="mem-foot">Scroll or press space to walk on · click another portrait</span></div>`;
    this.root.append(gh, mem);
    this.hint = this.root.querySelector('.scroll-hint');
    this.hintText = this.hint.querySelector('.sh-text');
    this.navLinks = [...this.root.querySelectorAll('.tn-links a')];
    this.mapEl = this.root.querySelector('.minimap');
    this.mapEl.classList.toggle('on', this.mapOn);
    this.root.querySelector('[data-map]').setAttribute('aria-pressed', String(this.mapOn));
    this.mapCanvas = this.mapEl.querySelector('canvas');
    this.mapCtx = this.mapCanvas.getContext('2d');
    // a click on the map's route walks you there (quickly)
    this.mapCanvas.addEventListener('click', (e) => this.mapClick(e));
    this.mapImg = new Image();
    this.mapImg.src = '/img/castle_map.png';
    this.prepMap();

    // letter: three folded panels that each show a third of the card, plus the live card
    const letter = (this.letter = this.root.querySelector('#letter'));
    const panel = (i) => `<div class="lp lp-${i}"><div class="face"><div class="sheet">${LETTER}</div><div class="curtain"><i></i><i></i></div><div class="shade"></div></div><div class="back"></div></div>`;
    letter.innerHTML = panel(0) + panel(1) + panel(2) + `<div class="live-card">${LETTER}</div>`;
    letter.querySelectorAll('.sheet a, .sheet button').forEach((a) => a.setAttribute('tabindex', '-1'));
    // the project scrolls on the walls of the Apprentice's Chamber
    this.scrolls = new ProjectScrolls(this.castle, this.root, this.audio);
    // the design scrolls on the shelves of the Library's upper gallery (a tag's click holds you there too)
    this.designs = new DesignScrolls(this.castle, this.root, this.audio);
    this.designs.onUse = () => this.setHold(true);
    // a tap on the scene: the résumé board's brass plate saves the PDF; a scroll unrolls or opens its card
    this.castle.onTap = (x, y) => {
      if (this.intro) return;
      const nx = (x / innerWidth) * 2 - 1, ny = -((y / innerHeight) * 2 - 1);
      if (this.atGate() && this.hitGate(nx, ny)) { this.setHold(false); this.openGate(true); }
      else if (Math.abs(this.castle.frame - STUDY_F) <= 160 && this.hitBoard(nx, ny)) this.downloadResume();
      else if (this.designs.tap(nx, ny)) {
        // a design scroll in the upper gallery: stay here, turn to it, and let it unroll
        this.setHold(true);
        this.castle.faceScreenPoint(nx, ny);
      }
      else if (!this.scrolls.tap(nx, ny)) {
        const hit = this.castle.pick(nx, ny);
        // a portrait in the gallery: stay here, turn to it, and tell its memory
        if (hit && hit.object.userData.photo != null) {
          this.setHold(true);
          this.castle.faceScreenPoint(nx, ny);
          this.openMemory(hit.object.userData.photo);
          return;
        }
        // a doorway, a far wall, the floor further on: walk there along the route (skipping what lies between)
        const to = hit && this.routeNear(hit.point);
        if (to != null) {
          this.closeMemory();
          this.designs.closeView();
          this.glide(to, true);
          return;
        }
        // anything close by: stop right there, and turn to face the spot you clicked
        this.setHold(true);
        this.castle.faceScreenPoint(nx, ny);
      }
    };
    // the contact banner the guide owl drops in the Owlery
    const B = (this.banner = this.root.querySelector('#owl-banner'));
    B.innerHTML = `<div class="ob-move"><div class="ob-rod"><i></i></div><div class="ob-cloth"><div class="ob-card">${LETTER}</div></div><div class="ob-weight"></div></div>`;
    let d = 0.05;
    [...B.querySelector('.letter-content').children].forEach((ch) => {
      if (ch.matches('h2')) prep(ch, 'rise', d);
      else if (ch.matches('.tc-contact')) [...ch.children].forEach((a, n) => prep(a, 'up', d + n * 0.07));
      else prep(ch, 'up', d);
      d += 0.08;
    });
  }

  // every card's text gets the line / rise / fade-up motions, staggered top to bottom
  prepCard(card) {
    let d = 0.1;
    [...card.children].forEach((ch) => {
      if (ch.matches('.tc-close')) return;
      if (ch.matches('h2')) prep(ch, 'rise', d);
      else if (ch.matches('.eyebrow, .tc-sub, p')) prep(ch, 'lines', d);
      else if (ch.matches('ul, dl')) [...ch.children].forEach((li, n) => prep(li, 'up', d + n * 0.06));
      else prep(ch, 'up', d);
      d += 0.09;
    });
  }

  showCard(card, on) {
    card.classList.toggle('on', on);
    if (on) { card.scrollTop = 0; void card.offsetWidth; }
    card.querySelectorAll('.mo').forEach((e) => play(e, on));
  }

  // big centred scene titles: the old one rises away as the new one rises in
  setTitle(info) {
    const key = info ? info.key : null;
    if (key === this.titleKey) return;
    this.titleKey = key;
    if (this.titleEl) {
      const old = this.titleEl;
      old.classList.remove('on');
      old.querySelectorAll('.mo').forEach((e) => { e.classList.add('out'); play(e, false); });
      setTimeout(() => old.remove(), 1500);
      this.titleEl = null;
    }
    if (!info) return;
    const el = document.createElement('div');
    el.className = 'cine-item';
    el.innerHTML = `<h3>${info.title}</h3>${info.sub ? `<p>${info.sub}</p>` : ''}`;
    this.cine.appendChild(el);
    prep(el.querySelector('h3'), 'rise');
    const p = el.querySelector('p');
    if (p) prep(p, 'lines', 0.45);
    void el.offsetWidth;
    el.classList.add('on');
    el.querySelectorAll('.mo').forEach((e) => play(e, true));
    this.titleEl = el;
  }

  titleAt(p) {
    const K = this.knots;
    for (let j = 0; j < K.length; j++) {
      const k = K[j];
      const hi = k.detour ? k.s0 + k.dwell * 0.22 : j === 1 && !this.gate.open ? this.gateP() + 0.02 : k.s1 + 0.1;
      if (k.beat && p >= k.s0 - 0.08 && p <= hi) return { key: `beat${j}`, ...k.beat };
      if (k.detour && p >= k.s0 && p <= k.s1) return null;
      if (j < K.length - 1 && p > k.s1 && p < k.s1 + k.travel) {
        const t = (p - k.s1) / k.travel;
        const list = SCENES[j] || [];
        const n = list.findIndex((x) => t >= x.from && t <= x.to);
        return n >= 0 ? { key: `s${j}-${n}`, ...list[n] } : null;
      }
    }
    return null;
  }

  prepMap() {
    const d = this.data;
    const pts = [];
    for (let i = 0; i < d.path2d.length; i += 2) pts.push([d.path2d[i], d.path2d[i + 1]]);
    this.path = pts;
    const [x0, x1, y0, y1] = d.map_view || d.map_bounds;
    this.mapView = { x0, x1, y0, y1 };
  }

  bindInput() {
    const wheel = (e) => {
      if (!this.active) return;
      // a pinch on the trackpad (the browser sends it as ctrl + wheel) zooms into the part under the cursor
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        if (!this.locked) this.castle.zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.01)), e.clientX, e.clientY);
        return;
      }
      if (this.locked) return;
      e.preventDefault();
      const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
      this.push((e.deltaY * k) / (window.innerHeight * 1.25));
    };
    window.addEventListener('wheel', wheel, { passive: false });
    let ty = null;
    window.addEventListener('touchstart', (e) => { if (this.active) ty = e.touches[0].clientY; }, { passive: true });
    window.addEventListener('touchmove', (e) => {
      if (!this.active || this.locked || ty === null) return;
      if (this.held) { ty = e.touches[0].clientY; return; }
      const y = e.touches[0].clientY;
      this.push(((ty - y) / window.innerHeight) * 1.6);
      ty = y;
    }, { passive: true });
    window.addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (e.target.closest && e.target.closest('input, textarea, select')) return;
      const k = e.key;
      if (k === 'Escape' && (this.root.classList.contains('menu-on') || this.root.classList.contains('help-on'))) { this.setMenu(false); this.setHelp(false); return; }
      if (k === 'Escape' && this.memOpen != null) { this.closeMemory(); return; }
      if (k === 'Escape' && this.designs.viewOpen) { this.designs.closeView(); return; }
      if (k === 'Escape' && this.scrolls.cardOpen) return;           // the scroll's own card closes itself
      if (k === 'Escape') { this.onExit('about'); return; }   // always allowed, even during the intro flight
      if (this.locked) return;
      // zoom like a laptop zoom, into the part under the cursor: ctrl/cmd + plus / minus, and 0 to reset
      if ((e.ctrlKey || e.metaKey) && ['=', '+', '-', '_', '0'].includes(k)) {
        e.preventDefault();
        const C = this.castle, x = (C.pointer.x * 0.5 + 0.5) * innerWidth, y = (C.pointer.y * 0.5 + 0.5) * innerHeight;
        if (k === '0') C.zoomReset(); else C.zoomAt(k === '-' || k === '_' ? 1 / 1.35 : 1.35, x, y);
        return;
      }
      // space: stop right where you are, and stay until space is pressed again
      if (k === ' ') { e.preventDefault(); if (!e.repeat) this.setHold(!this.held); return; }
      const kk = { w: 'w', W: 'w', s: 's', S: 's', a: 'a', A: 'a', d: 'd', D: 'd', ArrowLeft: 'a', ArrowRight: 'd' }[k];
      if (kk) { e.preventDefault(); this.keys[kk] = true; return; }
      if (k === 'Enter' && this.atGate()) { e.preventDefault(); this.openGate(true); return; }
      if (k === 'ArrowDown' || k === 'PageDown') { e.preventDefault(); this.next(); }
      else if (k === 'ArrowUp' || k === 'PageUp') { e.preventDefault(); this.prev(); }
      else if (k === 'Escape') this.onExit('about');
      else if (k === 'm' || k === 'M') this.toggleMap();
      else if (k === 'Home') this.goto(0);
      else if (k === 'End') this.goto(STOPS.length - 1);
    });
    window.addEventListener('keyup', (e) => {
      const kk = { w: 'w', W: 'w', s: 's', S: 's', a: 'a', A: 'a', d: 'd', D: 'd', ArrowLeft: 'a', ArrowRight: 'd' }[e.key];
      if (kk) this.keys[kk] = false;
    });
    window.addEventListener('blur', () => { this.keys = {}; });
    this.root.addEventListener('click', (e) => {
      if (e.target.closest('.mem-close')) { this.closeMemory(); return; }
      const x = e.target.closest('.tc-close');
      if (x) { const c = x.closest('.tcard'); this.closedStop = +c.dataset.i; this.showCard(c, false); this.audio && this.audio.paper(); return; }
      const t = e.target.closest('[data-goto],[data-next],[data-skip],[data-exit],[data-map],[data-send-owl],[data-menu],[data-help],.rail-stops li');
      if (!e.target.closest('[data-menu]')) this.setMenu(false);
      if (!t) return;
      if (t.matches('[data-menu]')) this.setMenu(t.getAttribute('aria-expanded') !== 'true');
      else if (t.matches('[data-help]')) this.setHelp(!this.root.classList.contains('help-on'));
      else if (t.matches('[data-goto]')) { e.preventDefault(); this.goto(+t.dataset.goto); }
      else if (t.matches('.rail-stops li')) this.goto(+t.dataset.i);
      else if (t.matches('[data-next]')) this.next();
      else if (t.matches('[data-skip]')) this.onExit('about');
      else if (t.matches('[data-exit]')) { e.preventDefault(); this.onExit(t.dataset.exit); }
      else if (t.matches('[data-map]')) this.toggleMap();
      else if (t.matches('[data-send-owl]')) this.sendOwl(t);
    });
  }

  /** the Rooms menu in the top bar (the room links fold into it) */
  setMenu(on) {
    const b = this.root.querySelector('[data-menu]');
    b.setAttribute('aria-expanded', String(on));
    this.root.classList.toggle('menu-on', on);
  }

  /** the controls panel under the "?" button */
  setHelp(on) {
    clearTimeout(this.helpTimer);
    this.root.querySelector('[data-help]').setAttribute('aria-expanded', String(on));
    this.root.classList.toggle('help-on', on);
  }

  toggleMap() {
    this.mapOn = !this.mapOn;
    this.mapEl.classList.toggle('on', this.mapOn);
    this.root.querySelector('[data-map]').setAttribute('aria-pressed', String(this.mapOn));
  }

  push(du) {
    if (this.held) { this.nudgeHold(); return; }              // held: nothing moves until space is pressed again
    const own = this.knots[this.knots.length - 1];
    let max = this.total;
    this.rush = 0;
    this.castle.zoomReset();
    if (this.owlState !== 'live') max = Math.min(max, own.s1);     // finish the delivery before leaving
    if (!this.gate.open) max = Math.min(max, this.gateP());        // the great doors open only with a click
    this.target = Math.max(0, Math.min(max, this.target + du));
    if (this.target >= this.total - 0.02 && this.owlState === 'live') this.onExit('home');
  }

  // waypoints = every knot (stops and the gate beat); the rail and the nav links jump to stops
  posOf(k) { return k.detour ? k.s1 : k.s0 + k.dwell * 0.4; }
  stopPos(i) { return this.posOf(this.sk[i]); }
  goto(i) { this.glide(this.stopPos(Math.max(0, Math.min(STOPS.length - 1, i))), true); }
  // space / page keys: on to the next point the Blender walk stops at (a room, the gate), and stop there;
  // with the doors still shut, the walk waits in front of them
  next() {
    const j = this.nearestKnot();
    if (j >= this.knots.length - 1) { if (this.owlState === 'live') this.onExit('home'); return; }
    let to = this.posOf(this.knots[this.p < this.knots[j].s0 - 0.02 ? j : j + 1]);
    if (to <= this.p + 0.02 && j + 1 < this.knots.length) to = this.posOf(this.knots[j + 1]);
    this.glide(to, false);
  }
  prev() {
    const j = this.nearestKnot();
    let to = this.posOf(this.knots[Math.max(0, this.p > this.knots[j].s1 + 0.02 ? j : j - 1)]);
    if (to >= this.p - 0.02 && j > 0) to = this.posOf(this.knots[j - 1]);
    this.glide(to, false);
  }
  /** move quickly along the path to p; `force` opens the great doors on the way (a jump from the rail or map) */
  glide(p, force) {
    this.setHold(false);                                        // a jump you asked for lets go of a hold
    this.castle.zoomReset();
    if (!this.gate.open && p > this.gateP()) {
      if (force) this.openGate(false); else p = Math.min(p, this.gateP());
    }
    this.target = Math.max(0, Math.min(this.total, p));
    this.rush = Math.max(MAX_PACE * 3, Math.abs(this.target - this.p) / RUSH_SECS);
  }
  /** hold: stop exactly where you are (space, or a click on the scene) until space is pressed again */
  setHold(on) {
    if (!!on === !!this.held) return;
    if (on) { this.held = { target: this.target }; this.target = this.p; this.rush = 0; }
    else { const h = this.held; this.held = null; if (h && h.target > this.target && !this.intro) this.target = this.gate.open ? h.target : Math.min(h.target, this.gateP()); }
    this.root.classList.toggle('held', !!on);
    this.audio && this.audio.paper();
  }
  nudgeHold() {
    // scrolling while held: remind where the walk is (the hint pulses)
    this.hint.classList.remove('nudge'); void this.hint.offsetWidth; this.hint.classList.add('nudge');
  }

  /** a portrait's memory pops up (n: the photo's file number) */
  openMemory(n) {
    const m = GALLERY_MEMORIES.find((x) => x.photo === n) || { no: n, text: '' };
    const M = this.memory;
    M.querySelector('img').src = `/img/gallery/photo_${String(n).padStart(2, '0')}.jpg`;
    M.querySelector('img').alt = `Portrait ${m.no}`;
    M.querySelector('.mem-eyebrow').textContent = `Portrait ${String(m.no).padStart(2, '0')} · The Portrait Gallery`;
    M.querySelector('.mem-text').textContent = m.text;
    M.classList.remove('on'); void M.offsetWidth; M.classList.add('on');
    this.memOpen = n;
    this.audio && this.audio.magic(0.5);
  }
  closeMemory() {
    if (this.memOpen == null) return;
    this.memory.classList.remove('on');
    this.memOpen = null;
  }

  /**
   * where a click on the castle leads: the place on the walk passing closest to the spot clicked (as a scroll
   * position), when that spot is further off (a doorway, the far end of a room, a shelf across the upper gallery)
   * and the route there can be seen from it; else null. The Library's upper gallery is a side route of its own.
   */
  routeNear(P) {
    const C = this.castle, cam = C.camera.position;
    if (P.distanceTo(cam) < 4.5) return null;            // something close by: that is a "hold here" click
    const D = this.libDetour, dk = D && this.knots.find((x) => x.detour);
    const up = this.inUpper();
    // from the upper gallery, the floor down below is a "hold here and look" click, not a walk back downstairs
    if (up && P.y < 83) return null;
    const lastF = this.F[this.F.length - 1], cur = C.frame, cand = [];
    const add = (v, f, u) => {
      const dy = Math.max(0, Math.abs(v.y - P.y) - 2.2);
      const d = Math.hypot(v.x - P.x, v.z - P.z, dy);
      if (d < 3.6) cand.push({ f, u, d, p: v.clone() });
    };
    for (let f = GATE_OPEN[1]; f <= lastF; f += 3) { C.sample(f, _bv, _rq); add(_bv, f, null); }
    if (D) for (let u = 0.01; u < 0.99; u += 0.004) { D.curve.getPointAt(u, _bv); add(_bv, null, u); }
    cand.sort((a, b) => a.d - b.d);
    let tried = 0;
    for (const c of cand) {
      // the nearest bit of the route is where you stand
      if (c.u != null ? D.u != null && Math.abs(c.u - D.u) < 0.04 : D && D.u != null ? Math.abs(c.f - D.frame) < 60 : Math.abs(c.f - cur) < 60) return null;
      if (tried++ > 8) break;
      if (C.blocked(c.p, P)) continue;                    // round the other side of a wall
      if (c.u != null) return dk.s0 + c.u * dk.dwell;
      const near = this.F.findIndex((sf) => Math.abs(sf - c.f) < 30);
      return near >= 0 ? this.stopPos(near) : this.pAt(c.f);
    }
    return null;
  }
  /** walking the round of the Library's upper gallery (where the design scrolls hang)? */
  inUpper() {
    const D = this.libDetour;
    return !!D && !this.intro && D.u != null && D.u > D.g0 - 0.02 && D.u < D.g1 + 0.02;
  }

  /** the scroll position where frameAt reaches frame f (the walk's frames only ever increase) */
  pAt(f) {
    let a = 0, b = this.total;
    for (let i = 0; i < 50; i++) { const m = (a + b) / 2; if (this.frameAt(m) < f) a = m; else b = m; }
    return b;
  }
  gateP() { return this._gateP ?? (this._gateP = this.pAt(GATE_F)); }
  atGate() { return !this.gate.open && this.p > this.knots[1].s0 - 0.3 && this.p <= this.gateP() + 0.01; }
  /** the great doors swing open (a click on them, Enter at the gate, or a jump past them) */
  openGate(walkIn) {
    if (this.gate.open) return;
    this.gate = { open: true, u: 0, t0: performance.now(), walkIn };
    this.audio && (this.audio.whoosh(), this.audio.magic(0.8));
    this.castle.renderer.domElement.classList.remove('over-gate');
  }
  hitGate(nx, ny) {
    const leaves = this.castle.doors.filter((d) => /Gate_Leaf/.test(d.node.name)).map((d) => d.node);
    _ray.setFromCamera(_bv.set(nx, ny, 0), this.castle.camera);
    return _ray.intersectObjects(leaves, true).length > 0;
  }
  nearestKnot() {
    let best = 0, bd = 1e9;
    this.knots.forEach((k, j) => { const d = Math.abs(this.p - (k.s0 + k.s1) / 2); if (d < bd) { bd = d; best = j; } });
    return best;
  }

  // a slower stroll down the entrance stair into the Great Hall, and all through the Arcane Library
  // (from the Apprentice's Chamber, past the reading stands and up round its first-floor gallery)
  paceAt(p) {
    if (!this.slowSpans) {
      const K = this.knots, at = (m) => K.findIndex((k) => k.stop >= 0 && STOPS[k.stop].marker === m);
      const e = at('Entrance hall'), a = at('Apprentice Chamber'), d = K.findIndex((k) => k.detour);
      this.slowSpans = [];
      if (e >= 0) this.slowSpans.push([K[e].s1, K[e + 1].s0, SLOW_STAIR]);
      // first match wins: the two rooms with scrolls to click come before the Library's own slower pace
      this.slowSpans.push([this.pAt(APPRENTICE_F[0]), this.pAt(APPRENTICE_F[1]), SLOW_ROOM]);
      if (d >= 0) { const D = this.libDetour; this.slowSpans.push([K[d].s0 + (D.g0 - 0.02) * K[d].dwell, K[d].s0 + (D.g1 + 0.02) * K[d].dwell, SLOW_ROOM]); }
      if (a >= 0 && d >= 0) this.slowSpans.push([K[a].s1, K[d].s1 + K[d].travel * 0.5, SLOW_LIB]);
      this.slowSpans.push([this.pAt(GALLERY_F[0]), this.pAt(GALLERY_F[1]), SLOW_GAL]);
    }
    for (const [a, b, f] of this.slowSpans) if (p > a - 0.05 && p < b + 0.05) return f;
    return 1;
  }

  frameAt(p) {
    const K = this.knots;
    for (let j = 0; j < K.length; j++) {
      const k = K[j];
      if (p <= k.s1 && (p >= k.s0 || j === 0)) return k.fOut + k.creep * smooth(clamp01((p - k.s0) / k.dwell));
      if (j < K.length - 1 && p < k.s1 + k.travel) {
        const a = k.fOut + k.creep;
        return a + (K[j + 1].fIn - a) * easeIO((p - k.s1) / k.travel);
      }
    }
    const last = K[K.length - 1];
    return last.fOut + last.creep;
  }

  // ------------------------------------------------------------------ lifecycle
  enter({ fromStart = true, stop = 0 } = {}) {
    this.active = true;
    this.rush = 0;
    this.held = null;
    this.root.classList.remove('held');
    this.castle.zoomReset(true);
    // the great doors start shut on a walk from the front (you click them open); open if you join further in
    this.gate = fromStart || stop === 0 ? { open: false, u: 0 } : { open: true, u: 1 };
    this.resetOwlery();
    this.setTitle(null);
    // the controls show once per visit, for a few seconds; after that they live under the "?" button
    if (!sessionStorage.getItem('help-seen')) {
      sessionStorage.setItem('help-seen', '1');
      this.setHelp(true);
      this.helpTimer = setTimeout(() => this.setHelp(false), 9000);
    }
    if (fromStart) {
      // establishing shot: drift in from far out to the castle front, then the scroll takes over
      const k0 = this.knots[0];
      this.p = this.target = k0.s1 + k0.travel * START_AT;
      this.locked = true;
      this.intro = { t: 0, dur: 6.0, f0: PROLOGUE, f1: this.frameAt(this.p) };
      this.castle.frame = PROLOGUE;
    } else {
      this.p = this.target = this.stopPos(stop);
      this.intro = null;
      this.locked = false;
    }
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

  leave() {
    this.active = false;
    this.held = null;
    this.root.classList.remove('held');
    this.castle.zoomReset(true);
    this.closeMemory();
    this.resetOwlery();               // the delivered letter must not stay over the site
    Object.values(this.cards).forEach((c) => this.showCard(c, false));
    this.stop = -1;
    this.setTitle(null);
    this.doorFx.clear();
    if (this.scrolls) { this.scrolls.closeCard(); this.scrolls.items.forEach((it) => it.tag.classList.remove('on')); }
    this.designs && this.designs.hide();
  }

  tick(dt) {
    let frame;
    if (this.intro) {
      const it = this.intro;
      it.start = it.start || performance.now();
      it.t = (performance.now() - it.start) / 1000 / it.dur;       // wall clock: never slowed by dropped frames
      const u = Math.min(1, it.t);
      frame = it.f0 + (it.f1 - it.f0) * easeOut3(u);
      if (u >= 1) { this.intro = null; this.locked = false; }
    } else {
      // game-style walking: W / S walk on and back, A / D (or the left / right arrows) turn your head
      const K = this.keys;
      if (!this.locked && !this.held && (K.w || K.s)) this.push((K.w ? 1 : -1) * WALK_KEY * this.paceAt(this.p) * dt);
      if (K.a || K.d) this.castle.look.tYaw += (K.d ? 1 : -1) * TURN_KEY * dt;
      // the cursor steers your head: rest it near the left or right edge of the scene and you keep turning
      // that way (all the way round, as in a game); the nearer the edge, the faster
      const C = this.castle, px = C.pointer.x;
      const edge = C.pointerOnScene && !this.locked && !C.zoomed() ? Math.max(0, (Math.abs(px) - EDGE) / (1 - EDGE)) : 0;
      if (edge > 0) C.look.tYaw += Math.sign(px) * edge * edge * EDGE_TURN * dt;   // +yaw turns right
      // a steady walking pace: the camera eases after your scroll, never faster than a slow stroll, so every
      // room can be taken in as you pass through it
      const prev = this.p;
      // the pace: a slow stroll for a little scrolling; scroll on a long way and the walk speeds up to catch
      // up (up to 3x); a jump (space, rail, nav, map) glides there at its own quick pace
      const m = this.paceAt(this.p), far = Math.abs(this.target - this.p);
      const pace = this.rush || MAX_PACE * m * Math.min(3, Math.max(1, 1 + (far - 0.8) * 1.2));
      let step = (this.target - this.p) * (1 - Math.exp(-dt * (this.rush ? 2.4 : EASE * m)));
      step = Math.max(-pace * dt, Math.min(pace * dt, step));
      this.p += step;
      if (Math.abs(this.target - this.p) < 1e-4) { this.p = this.target; this.rush = 0; }
      // the great doors: swing open after a click, then you walk on into the Entrance Hall
      const G = this.gate;
      if (G.open && G.u < 1) {
        G.u = Math.min(1, (performance.now() - G.t0) / 1000 / GATE_SECS);
        if (G.walkIn && G.u > 0.6) { G.walkIn = false; this.target = Math.max(this.target, this.stopPos(1)); }
      }
      // while you walk, the view drifts back to the path ahead; standing still, it stays where you looked
      if (Math.abs(this.p - prev) > dt * 0.05 && !edge) {
        const L = this.castle.look, f = Math.exp(-dt * 1.1);
        L.tYaw *= f; L.tPitch *= f;
      }
      frame = this.frameAt(this.p);
    }
    if (this.libDetour) {
      const k = this.knots.find((x) => x.detour);
      this.libDetour.u = this.p > k.s0 && this.p < k.s1 ? (this.p - k.s0) / k.dwell : null;
    }
    this.castle.frame = frame;
    const G = this.gate, gu = smooth(clamp01(G.u));
    this.castle.gateFrame = G.open ? Math.max(frame, GATE_OPEN[0] + (GATE_OPEN[1] - GATE_OPEN[0]) * gu) : Math.min(frame, GATE_OPEN[0] - 1);
    this.castle.render(dt);
    this.scrolls && this.scrolls.update(dt, frame, this.intro);
    this.designs && this.designs.update(dt, this.inUpper());
    this.audio && this.audio.setInside(frame > 690 ? 1 : 0);
    this.updateUi(frame);
  }

  updateUi(frame) {
    // which stop are we at?
    let at = -1;
    if (this.intro) at = -1;                                   // the walk opens on the moonlit title, not a card
    else this.sk.forEach((k, i) => { if (this.p >= k.s0 - 0.12 && this.p <= k.s1 + 0.12) at = i; });
    if (at !== this.stop) {
      this.closedStop = null;
      // stepping into a room: a shimmer of magic (once per arrival, not when leaving)
      if (at >= 1 && !this.intro) this.audio && this.audio.magic(at === STOPS.length - 1 ? 1.2 : 1);
      // in the Apprentice's Chamber, turn your head toward the project scrolls on the right-hand wall
      if (at >= 0 && STOPS[at].marker === 'Apprentice Chamber' && !this.intro) { this.castle.look.tYaw = 1.6; this.castle.look.tPitch = -0.1; }
      this.stop = at;
      Object.entries(this.cards).forEach(([i, c]) => {
        const on = +i === at && at !== this.closedStop;
        if (on !== c.classList.contains('on')) this.showCard(c, on);
      });
      const shown = at >= 0 ? at : this.nearestPassed();
      this.railCount.textContent = String(shown + 1).padStart(2, '0');
      const st = STOPS[shown];
      this.navLinks.forEach((a) => a.classList.toggle('on', a.dataset.key === st.nav));
      if (at === STOPS.length - 1) this.startOwlery();
    }
    // the entry screen (castle front, before the gate) is kept clean: no map, as in the Figma frame
    const entry = this.p < this.knots[1].s1 + 0.2;
    this.root.classList.toggle('at-entry', entry);
    const beat = this.knots[1];
    const hint = this.held ? 'HELD HERE · PRESS SPACE TO WALK ON' : this.atGate() ? 'CLICK THE GREAT DOORS TO OPEN THEM' : at >= 0 ? STOPS[at].hint : null;
    // the doors show a hand cursor while they wait to be opened
    const C = this.castle, inGal = !this.intro && frame > GALLERY_F[0] + 15 && frame < GALLERY_F[1] - 10;
    const gh = C.pointerOnScene && ((this.atGate() && this.hitGate(C.pointer.x, -C.pointer.y)) || (inGal && C.overPhoto(C.pointer.x, -C.pointer.y)));
    if (gh !== this.gateHot) { this.gateHot = gh; C.renderer.domElement.classList.toggle('over-gate', gh); }
    // an invitation to click, in the rooms where there are things to click (hidden while a pop-up is open);
    // leaving the room closes its pop-up
    const up = this.inUpper(), inApp = !this.intro && !up && frame > APPRENTICE_F[0] && frame < APPRENTICE_F[1];
    const room = inGal ? (this.memOpen == null ? 'gal' : null) : up ? (this.designs.viewOpen ? null : 'up') : inApp ? (this.scrolls.cardOpen ? null : 'app') : null;
    if (room !== this.galShown) {
      this.galShown = room;
      if (room) this.galHint.innerHTML = '<i aria-hidden="true">✦</i> ' + ROOM_HINTS[room];
    }
    this.galHint.classList.toggle('on', !!room && !this.titleEl);   // waits until a room title has faded
    if (!inGal && this.memOpen != null && !this.held) this.closeMemory();
    if (!up && this.designs.viewOpen && !this.held) this.designs.closeView();
    const ht = hint || 'SCROLL TO WALK ON';
    if (this.hintText.textContent !== ht) this.hintText.textContent = ht;
    // cinematic titles + the light pouring through the castle doors as they open and you walk in
    this.setTitle(this.intro && this.intro.t < 0.62 ? null : this.titleAt(this.p));
    this.doorFx.draw(frame, this.castle.gateFrame);
    this.placeBoardButton(frame);

    if (this.stop !== STOPS.length - 1 && this.p < this.sk[STOPS.length - 1].s0 - 0.35 && this.owlState !== 'idle') this.resetOwlery();
    const lastS = this.sk[this.sk.length - 1].s0;
    this.railFill.style.height = `${Math.min(100, (this.p / lastS) * 100)}%`;
    this.railDots.forEach((d, i) => {
      d.classList.toggle('done', this.p >= this.sk[i].s0 - 0.12);
      d.classList.toggle('on', i === this.stop);
    });
    this.hint.classList.toggle('hide', !!this.intro || (this.stop === STOPS.length - 1 && this.owlState !== 'live'));
    if (this.mapOn && !entry) this.drawMap(frame);
  }

  /** the brass plate on the résumé board in the Headmaster's Study: glows under the cursor, a tap downloads */
  placeBoardButton(frame) {
    const C = this.castle, btn = C.resumeBtn;
    if (!btn) return;
    const near = !this.intro && Math.abs(frame - STUDY_F) < 160;
    if (near !== this.boardNear) { this.boardNear = near; this.root.classList.toggle('board-on', near); }
    let hot = false;
    if (near && C.pointerOnScene) hot = this.hitBoard(C.pointer.x, -C.pointer.y);
    if (hot !== this.boardHot) {
      this.boardHot = hot;
      C.renderer.domElement.classList.toggle('over-btn', hot);
    }
    const t = performance.now() / 1000;
    const k = hot ? 1.35 : near ? 1.0 + 0.12 * Math.sin(t * 2.6) : 1.0;
    btn.material.color.setScalar(k);
  }

  /** ndc point on the board's download plate? */
  hitBoard(nx, ny) {
    const C = this.castle;
    if (!C.resumeBtn) return false;
    _ray.setFromCamera(_bv.set(nx, ny, 0), C.camera);
    return _ray.intersectObject(C.resumeBtn, false).length > 0;
  }

  downloadResume() {
    const a = document.createElement('a');
    a.href = '/resume.pdf';
    a.download = 'Rasleen_Pahuja_Resume.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
    this.audio && this.audio.magic(0.5);
  }

  nearestPassed() {
    let n = 0;
    this.sk.forEach((k, i) => { if (this.p >= k.s0 - 0.12) n = i; });
    return n;
  }

  // ------------------------------------------------------------------ minimap: the path traced so far
  mapClick(e) {
    if (this.intro || this.locked) return;
    const cv = this.mapCanvas, r = cv.getBoundingClientRect();
    const mx = (e.clientX - r.left) * (cv.width / r.width), my = (e.clientY - r.top) * (cv.height / r.height);
    const W = cv.width, H = cv.height, v = this.mapView;
    const sc = Math.min(W / (v.x1 - v.x0), H / (v.y1 - v.y0)) * 0.82;
    const cx = (v.x0 + v.x1) / 2, cy = (v.y0 + v.y1) / 2;
    const n = this.path.length, lastF = this.F[this.F.length - 1];
    const end = Math.min(n - 1, Math.ceil((lastF - this.data.frame_start) / this.data.step));
    let best = -1, bd = 1e9;
    for (let i = 0; i <= end; i++) {
      const [x, y] = this.path[i];
      const d = Math.hypot(W / 2 + (x - cx) * sc - mx, H / 2 - (y - cy) * sc - my);
      if (d < bd) { bd = d; best = i; }
    }
    if (best < 0 || bd > W * 0.08) return;          // not on (or near) the route
    // on (or close to) a room's dot: stop where that room's card shows; elsewhere: that point of the route
    const f = this.data.frame_start + best * this.data.step;
    const near = this.F.findIndex((sf) => Math.abs(sf - f) < 30);
    this.glide(near >= 0 ? this.stopPos(near) : this.pAt(f), true);
  }

  drawMap(frame) {
    const c = this.mapCtx, W = this.mapCanvas.width, H = this.mapCanvas.height;
    const v = this.mapView;
    const sc = Math.min(W / (v.x1 - v.x0), H / (v.y1 - v.y0)) * 0.82;
    const cx = (v.x0 + v.x1) / 2, cy = (v.y0 + v.y1) / 2;
    const X = (x) => W / 2 + (x - cx) * sc, Y = (y) => H / 2 - (y - cy) * sc;
    c.clearRect(0, 0, W, H);
    if (this.mapImg.complete && this.mapImg.naturalWidth) {
      const ib = this.data.map_img_bounds;
      if (ib) { c.globalAlpha = 0.85; c.drawImage(this.mapImg, X(ib[0]), Y(ib[3]), (ib[1] - ib[0]) * sc, (ib[3] - ib[2]) * sc); c.globalAlpha = 1; }
    }
    const n = this.path.length;
    const cur = Math.max(0, Math.min(n - 1, (frame - this.data.frame_start) / this.data.step));
    const lastF = this.F[this.F.length - 1];
    const end = Math.min(n - 1, Math.ceil((lastF - this.data.frame_start) / this.data.step));
    // full route, faint and dashed
    c.setLineDash([3, 5]);
    c.strokeStyle = 'rgba(154,168,190,0.35)';
    c.lineWidth = 1.5;
    c.beginPath();
    for (let i = 0; i <= end; i += 2) { const [x, y] = this.path[i]; i ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y)); }
    c.stroke();
    // traced part, glowing gold
    c.setLineDash([]);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (const [w, col] of [[7, 'rgba(226,178,97,0.18)'], [2.4, 'rgba(244,212,147,0.95)']]) {
      c.strokeStyle = col; c.lineWidth = w; c.beginPath();
      for (let i = 0; i <= cur; i += 1) { const [x, y] = this.path[i]; i ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y)); }
      c.stroke();
    }
    // stops
    this.F.forEach((f, i) => {
      const j = Math.max(0, Math.min(n - 1, Math.round((f - this.data.frame_start) / this.data.step)));
      const [x, y] = this.path[j];
      const passed = cur >= j - 1;
      c.fillStyle = passed ? '#e2b261' : '#0a1222';
      c.strokeStyle = passed ? '#f4d493' : 'rgba(154,168,190,0.7)';
      c.lineWidth = 1.5;
      c.beginPath(); c.arc(X(x), Y(y), i === this.stop ? 7 : 5, 0, Math.PI * 2); c.fill(); c.stroke();
    });
    // the walker + view direction
    const i0 = Math.floor(cur), t = cur - i0, i1 = Math.min(n - 1, i0 + 1);
    const px = this.path[i0][0] + (this.path[i1][0] - this.path[i0][0]) * t;
    const py = this.path[i0][1] + (this.path[i1][1] - this.path[i0][1]) * t;
    const q = this.castle.camera.quaternion;
    // camera forward (-Z) in three -> Blender XY: x = fx, y = -fz
    const fx = -2 * (q.x * q.z + q.w * q.y), fz = -(1 - 2 * (q.x * q.x + q.y * q.y));
    const ang = Math.atan2(fz, fx);   // screen space: Blender y up = canvas -y; three -z = Blender +y
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 300);
    c.save();
    c.translate(X(px), Y(py));
    c.rotate(ang);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 46);
    g.addColorStop(0, 'rgba(244,212,147,0.45)');
    g.addColorStop(1, 'rgba(244,212,147,0)');
    c.fillStyle = g;
    c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 46, -0.55, 0.55); c.closePath(); c.fill();
    c.restore();
    c.fillStyle = '#fff3d0';
    c.shadowColor = '#e2b261'; c.shadowBlur = 12 + pulse * 10;
    c.beginPath(); c.arc(X(px), Y(py), 5.5, 0, Math.PI * 2); c.fill();
    c.shadowBlur = 0;
  }

  // ------------------------------------------------------------------ the Owlery delivery
  startOwlery() {
    if (this.owlState !== 'idle') return;
    this.owlState = 'flying';
    // the guide owl that led you up flies into the Owlery, makes a whole round of the room, comes to you
    // and, hovering, drops the contact page: a scroll that unrolls down like a hanging banner
    const g = this.castle.guide;
    this.timers = [];
    if (g && g.ready && g.startRound((x, y) => this.dropBanner(x, y))) { this.audio && this.audio.whoosh(); return; }
    // fallback (guide owl not loaded): the letter delivery
    const L = this.letter;
    L.className = 'letter';
    L.style.transform = '';
    this.timers = [];
    const later = (ms, fn) => this.timers.push(setTimeout(fn, ms));
    this.audio && this.audio.whoosh();
    this.owl.deliver({
      onLand: (x, y) => {
        if (this.owlState !== 'flying') return;
        this.owlState = 'unfolding';
        // the folded letter starts where the parcel landed and grows to the centre
        const r = L.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        L.style.transition = 'none';
        L.style.transform = `translate3d(${x - cx}px, ${y - cy}px, 0) scale(.12) rotateX(35deg) rotateZ(-8deg)`;
        L.style.opacity = '1';
        void L.offsetWidth;
        L.style.transition = '';
        L.style.transform = '';
        L.style.opacity = '';
        L.classList.add('landed');
        this.audio && this.audio.paper();
        later(1000, () => { L.classList.add('open-1'); this.audio && this.audio.paper(); });
        later(1900, () => { L.classList.add('open-2'); this.audio && this.audio.paper(); });
        later(2900, () => L.classList.add('reveal-c'));
        later(4000, () => {
          L.classList.add('live');
          this.owlState = 'live';
          this.hint.classList.remove('hide');
          this.root.querySelector('.letter-stage').style.pointerEvents = 'none';
        });
      },
    });
  }

  /** the contact page, dropped by the owl: the rod flies from the owl's talons to the top of the view,
   *  the cloth unrolls down behind a weighted bottom bar, sways once and settles */
  dropBanner(x, y) {
    if (!this.active || this.owlState !== 'flying') return;
    this.owlState = 'unfolding';
    const B = this.banner, mv = B.querySelector('.ob-move');
    const later = (ms, fn) => this.timers.push(setTimeout(fn, ms));
    B.className = 'owl-banner';
    const r = mv.getBoundingClientRect();
    mv.style.transition = 'none';
    mv.style.transform = `translate3d(${x - (r.left + r.width / 2)}px, ${y - r.top}px, 0) scale(.16)`;
    B.classList.add('on');
    void mv.offsetWidth;
    mv.style.transition = '';
    mv.style.transform = '';
    this.audio && this.audio.paper();
    later(750, () => {
      B.style.setProperty('--ob-h', `${B.querySelector('.ob-cloth').offsetHeight}px`);
      B.classList.add('drop');
      this.audio && this.audio.magic(0.8);
      for (let i = 0; i < 4; i++) later(120 + i * 260, () => this.audio && this.audio.paper());
    });
    later(750 + 1700, () => {
      B.classList.add('settled');
      B.querySelectorAll('.mo').forEach((e) => play(e, true));
      this.owlState = 'live';
      this.hint.classList.remove('hide');
    });
  }

  resetOwlery() {
    (this.timers || []).forEach(clearTimeout);
    this.timers = [];
    if (this.banner) { this.banner.className = 'owl-banner'; this.banner.querySelectorAll('.mo').forEach((e) => play(e, false)); }
    this.owlState = 'idle';
    this.owl.cancel();
    this.castle.guide && this.castle.guide.cancelRound();
    if (this.letter) { this.letter.className = 'letter'; this.letter.style.transform = ''; }
  }

  sendOwl(btn) {
    const r = btn.getBoundingClientRect();
    this.owl.dispatch(r.left + r.width / 2, r.top);
    const note = btn.closest('.live-card, .ob-card')?.querySelector('[data-owl-sent]');
    if (note) note.textContent = 'AN OWL IS ON ITS WAY · TO THE CONTACT PAGE…';
    // the owl takes off, then the tour hands over to the site's contact form
    setTimeout(() => { if (this.active) this.onExit('contact'); }, 900);
  }
}
