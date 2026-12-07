// The castle doors opening: warm light pours through the widening gap, then, as you walk through,
// a golden flare floods the screen with sparks flying outward and mist rolling away (scroll-driven,
// so it plays forwards and backwards with the camera; small time-based shimmer keeps it alive at rest).
import * as THREE from 'three';

const DOOR = { x0: -23.0, x1: -18.0, y0: 70.05, y1: 78.75, z: 29.4 };   // the opening behind CS_Gate_Leaf_L/R
const OPEN0 = 507, OPEN1 = 559;        // the leaves swing open over these castle frames
const BURST = 652, BURST_W = 30;       // the flare peaks as the camera reaches the threshold
const FX0 = 495, FX1 = 735;            // nothing is drawn outside this frame range

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - Math.pow(1 - clamp01(t), 3);

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const gauss = (r) => { const u = Math.max(1e-6, r()), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

const SPARK_COLS = ['255,244,214', '255,218,150', '255,190,105', '255,160,70', '255,236,190'];

export class DoorLight {
  constructor(canvas, castle) {
    this.c = canvas;
    this.g = canvas.getContext('2d');
    this.castle = castle;
    this.on = false;
    const r = rng(1337);
    this.sparks = Array.from({ length: 280 }, () => {
      const side = r() < 0.5 ? 0 : Math.PI;
      return {
        a: side + gauss(r) * 0.42,                 // mostly sideways, like the reference flare
        v: 0.25 + Math.pow(r(), 0.7) * 1.1,
        d: r() * 0.35,                              // launch delay within the burst
        s: 0.6 + r() * 2.2,
        col: SPARK_COLS[(r() * SPARK_COLS.length) | 0],
        ph: r() * 10,
        lift: (r() - 0.6) * 0.35,
      };
    });
    this.motes = Array.from({ length: 70 }, () => ({ x: r(), y: r(), s: 0.6 + r() * 1.6, sp: 0.02 + r() * 0.05, ph: r() * 10 }));
    this.mist = Array.from({ length: 16 }, () => ({ a: r() * Math.PI * 2, r: 0.12 + r() * 0.3, R: 0.25 + r() * 0.3, warm: r() < 0.55, ph: r() * 6 }));
    this._v = new THREE.Vector3();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const k = Math.min(window.devicePixelRatio || 1, 1.5);
    this.k = k;
    this.W = window.innerWidth; this.H = window.innerHeight;
    this.c.width = Math.round(this.W * k); this.c.height = Math.round(this.H * k);
  }

  project(x, y, z) {
    const p = this._v.set(x, y, z).project(this.castle.camera);
    return { x: (p.x * 0.5 + 0.5) * this.W, y: (-p.y * 0.5 + 0.5) * this.H, behind: p.z > 1 };
  }

  clear() {
    if (!this.on) return;
    this.g.setTransform(1, 0, 0, 1, 0, 0);
    this.g.clearRect(0, 0, this.c.width, this.c.height);
    this.c.style.opacity = '0';
    this.on = false;
  }

  draw(F, D = F) {
    // D: where the doors' own swing is (they open on a click, ahead of the walk)
    if (!((F > FX0 || D > OPEN0) && F > 440 && F < FX1)) { this.clear(); return; }
    const g = this.g, W = this.W, H = this.H, t = performance.now() / 1000;
    if (!this.on) { this.on = true; this.c.style.opacity = '1'; }
    g.setTransform(this.k, 0, 0, this.k, 0, 0);
    g.clearRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';

    // where the doorway is on screen
    const tl = this.project(DOOR.x0, DOOR.y1, DOOR.z), br = this.project(DOOR.x1, DOOR.y0, DOOR.z);
    const vis = !tl.behind && !br.behind;
    const dx = vis ? (tl.x + br.x) / 2 : W / 2, dy = vis ? (tl.y + br.y) / 2 : H / 2;
    const dw = vis ? Math.abs(br.x - tl.x) : W * 0.3, dh = vis ? Math.abs(br.y - tl.y) : H * 0.6;

    const open = smooth(OPEN0, OPEN1, D);
    const b = Math.exp(-Math.pow((F - BURST) / BURST_W, 2));                // flare strength
    const s = clamp01((F - (BURST - 48)) / 110);                             // flare progress 0..1
    const glow = open * (1 - smooth(BURST - 20, BURST + 30, F)) * (vis ? 1 : 0);
    const flick = 0.9 + 0.06 * Math.sin(t * 7.3) + 0.04 * Math.sin(t * 13.1);

    // 1. the gap: a shaft of warm light that widens as the leaves part
    if (glow > 0.005) {
      const gw = Math.max(2, dw * 0.86 * open);
      const A = glow * flick;
      let gr = g.createRadialGradient(dx, dy, 0, dx, dy, Math.max(dw, dh) * 1.25);
      gr.addColorStop(0, `rgba(255,214,150,${0.55 * A})`);
      gr.addColorStop(0.35, `rgba(255,170,90,${0.22 * A})`);
      gr.addColorStop(1, 'rgba(255,140,60,0)');
      g.fillStyle = gr;
      g.fillRect(dx - dw * 2, dy - dh * 1.6, dw * 4, dh * 3.2);
      const lg = g.createLinearGradient(dx - gw / 2, 0, dx + gw / 2, 0);
      lg.addColorStop(0, 'rgba(255,200,120,0)');
      lg.addColorStop(0.5, `rgba(255,236,196,${0.85 * A})`);
      lg.addColorStop(1, 'rgba(255,200,120,0)');
      g.fillStyle = lg;
      g.fillRect(dx - gw / 2, dy - dh / 2, gw, dh);
      // light spilling across the floor toward you
      const fy = dy + dh / 2;
      const fg = g.createLinearGradient(0, fy, 0, Math.min(H, fy + dh * 1.4));
      fg.addColorStop(0, `rgba(255,205,135,${0.32 * A})`);
      fg.addColorStop(1, 'rgba(255,170,90,0)');
      g.fillStyle = fg;
      g.beginPath();
      g.moveTo(dx - gw / 2, fy); g.lineTo(dx + gw / 2, fy);
      g.lineTo(dx + gw * 2.6, fy + dh * 1.4); g.lineTo(dx - gw * 2.6, fy + dh * 1.4);
      g.closePath(); g.fill();
      // dust drifting in the beam
      for (const m of this.motes) {
        const yy = ((m.y - t * m.sp) % 1 + 1) % 1;
        const x = dx + (m.x - 0.5) * gw * 1.4 + Math.sin(t * 0.7 + m.ph) * 6;
        const y = dy - dh / 2 + yy * dh * 1.25;
        const a = A * 0.55 * (0.5 + 0.5 * Math.sin(t * 2 + m.ph));
        g.fillStyle = `rgba(255,232,190,${a})`;
        g.beginPath(); g.arc(x, y, m.s, 0, Math.PI * 2); g.fill();
      }
    }

    // 2. the flare: a flood of light from the doorway with a wide horizontal streak
    if (b > 0.01) {
      const R = Math.hypot(W, H) * (0.35 + 0.9 * easeOut(s));
      let gr = g.createRadialGradient(dx, dy, 0, dx, dy, R);
      gr.addColorStop(0, `rgba(255,250,235,${0.95 * b})`);
      gr.addColorStop(0.18, `rgba(255,222,160,${0.8 * b})`);
      gr.addColorStop(0.45, `rgba(255,170,85,${0.42 * b})`);
      gr.addColorStop(1, 'rgba(255,120,40,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, W, H);
      // anamorphic streak
      g.save();
      g.translate(dx, dy);
      g.scale(1, 0.14);
      const sw = W * (0.45 + 0.9 * easeOut(s));
      gr = g.createRadialGradient(0, 0, 0, 0, 0, sw);
      gr.addColorStop(0, `rgba(255,252,240,${b})`);
      gr.addColorStop(0.3, `rgba(255,214,140,${0.6 * b})`);
      gr.addColorStop(1, 'rgba(255,160,60,0)');
      g.fillStyle = gr;
      g.fillRect(-sw, -sw, sw * 2, sw * 2);
      g.restore();

      // mist rolling outward (normal blending so it softens rather than brightens)
      g.globalCompositeOperation = 'source-over';
      for (const m of this.mist) {
        const out = m.r + easeOut(s) * 0.55;
        const mx = dx + Math.cos(m.a) * out * W * 0.6 + Math.sin(t * 0.3 + m.ph) * 12;
        const my = dy + Math.sin(m.a) * out * H * 0.35;
        const mr = m.R * Math.min(W, H) * (1 + s * 0.8);
        const a = 0.22 * b * (1 - s * 0.6);
        const col = m.warm ? '255,206,150' : '200,205,220';
        const mg = g.createRadialGradient(mx, my, 0, mx, my, mr);
        mg.addColorStop(0, `rgba(${col},${a})`);
        mg.addColorStop(1, `rgba(${col},0)`);
        g.fillStyle = mg;
        g.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
      }
      g.globalCompositeOperation = 'lighter';
    }

    // 3. sparks and embers flung outward
    const sp = clamp01((F - (BURST - 40)) / 120);
    if (sp > 0 && sp < 1) {
      const reach = Math.hypot(W, H) * 0.62;
      g.lineCap = 'round';
      for (const p of this.sparks) {
        const life = clamp01((sp - p.d) / (1 - p.d));
        if (life <= 0 || life >= 1) continue;
        const e = easeOut(life);
        const dist = reach * p.v * e;
        const ca = Math.cos(p.a), sa = Math.sin(p.a) + p.lift;
        const x = dx + ca * dist + Math.sin(t * 3 + p.ph) * 2;
        const y = dy + sa * dist * 0.75 + life * life * 40;        // embers sink a little as they slow
        const vel = (1 - life) * p.v;                                // trails shorten as they slow
        const tr = 8 + 70 * vel;
        const a = Math.sin(Math.PI * life) * (0.65 + 0.35 * Math.sin(t * 18 + p.ph));
        g.strokeStyle = `rgba(${p.col},${a})`;
        g.lineWidth = p.s;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x - ca * tr, y - sa * tr * 0.75);
        g.stroke();
        if (p.s > 2) {
          g.fillStyle = `rgba(255,240,210,${a * 0.6})`;
          g.beginPath(); g.arc(x, y, p.s * 1.6, 0, Math.PI * 2); g.fill();
        }
      }
    }
    g.globalCompositeOperation = 'source-over';
  }
}
