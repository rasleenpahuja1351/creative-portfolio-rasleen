// The fly-through backdrop behind the one-page portfolio (#flow, styled in style.css).
// Each section has a room of the castle. Around the border between two sections the next room approaches
// (zooms in from 1.25x) while the current one pushes past (zooms on toward the viewer and fades), so scrolling
// feels like walking from room to room. Gold dust drifts in front at three depths: nearer motes are bigger,
// brighter and slide faster with the scroll.
const ROOMS = {
  about: '/img/rooms/great-hall.jpg',
  skills: '/img/rooms/skills-hall.jpg',
  projects: '/img/rooms/library.jpg',
  designs: '/img/rooms/portrait-wall.jpg',
  experience: '/img/rooms/library-candles.jpg',
  contact: '/img/castle_hero.jpg',
};
import { makeClouds } from './clouds.js';
const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

export function initFlow() {
  const flow = document.getElementById('flow');
  const rooms = Object.keys(ROOMS).map((id) => document.getElementById(id)).filter(Boolean);
  if (!flow || !rooms.length) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cv = flow.querySelector('.flow-dust'), ctx = cv.getContext('2d');
  let layers = null, motes = null, sprite = null, clouds = null, W = 0, H = 0, raf = 0;

  function build() {   // only once the visitor scrolls past the hero, so the front page loads nothing extra
    layers = rooms.map((sec) => {
      const el = document.createElement('div');
      el.className = 'flow-room';
      el.style.backgroundImage = `url(${ROOMS[sec.id]})`;
      flow.insertBefore(el, cv);
      return { sec, el };
    });
    const cc = document.createElement('canvas');
    cc.className = 'flow-cloud';
    flow.insertBefore(cc, cv);
    clouds = makeClouds(cc);
    sprite = document.createElement('canvas'); sprite.width = sprite.height = 32;
    const s = sprite.getContext('2d'), g = s.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255, 228, 170, 1)'); g.addColorStop(.25, 'rgba(255, 200, 120, .55)'); g.addColorStop(1, 'rgba(255, 190, 110, 0)');
    s.fillStyle = g; s.fillRect(0, 0, 32, 32);
    motes = Array.from({ length: innerWidth < 700 ? 38 : 70 }, (_, i) => ({
      x: Math.random(), y: Math.random(), z: [0.35, 0.65, 1][i % 3], ph: Math.random() * 6.28, sp: .5 + Math.random(),
    }));
    resize();
  }
  function resize() {
    const d = Math.min(devicePixelRatio || 1, 1.5);
    W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0);
  }

  function frame(now) {
    raf = 0;
    const vh = innerHeight, c = vh / 2, T = vh * 0.45, t = now / 1000;
    const on = rooms[0].getBoundingClientRect().top < vh * 0.95 && !document.body.classList.contains('mode-tour');
    flow.classList.toggle('on', on);
    if (!on) return;   // the scroll listener wakes us again
    if (!layers) build();
    let burst = 0, bAmt = 0;
    layers.forEach(({ sec, el }, i) => {
      const r = sec.getBoundingClientRect();
      const next = layers[i + 1] && layers[i + 1].sec.getBoundingClientRect().top;
      const inK = i ? smooth(-T, T, c - r.top) : 1;
      const outK = next === undefined ? 0 : smooth(-T, T, c - next);
      const op = inK * (1 - outK);
      if (4 * outK * (1 - outK) > bAmt) { bAmt = 4 * outK * (1 - outK); burst = outK; }   // a rush of cloud through each doorway
      el.style.opacity = op.toFixed(3);
      if (op < 0.002) return;
      if (still) { el.style.transform = 'none'; return; }
      const prog = Math.min(1, Math.max(0, (c - r.top) / r.height));
      const scale = (1.25 - 0.25 * inK) * (1 + 0.05 * prog) * (1 + 0.6 * outK);
      const dx = Math.sin(t * 0.05 + i) * 0.6, dy = (0.5 - prog) * 2.5 + Math.cos(t * 0.04 + i) * 0.5;
      el.style.transform = `translate3d(${dx.toFixed(2)}%, ${dy.toFixed(2)}%, 0) scale(${scale.toFixed(4)})`;
    });
    // clouds rise past as you scroll down (a third of a screen per screen) and churn slowly on their own
    clouds && clouds.draw(still ? { amt: 0.5 } : { t, flow: scrollY / vh * 0.5, amt: 0.5, low: 0.25, burst, bAmt: bAmt * 0.6 });
    ctx.clearRect(0, 0, W, H);
    if (!still) {
      const sy = scrollY;
      for (const m of motes) {
        const span = H + 60;
        const y = ((m.y * span - sy * m.z * 0.35 - t * 8 * m.sp * m.z) % span + span) % span - 30;
        const x = m.x * W + Math.sin(t * 0.3 * m.sp + m.ph) * 14 * m.z;
        const size = 3 + 9 * m.z * m.z;
        ctx.globalAlpha = (0.25 + 0.55 * m.z) * (0.6 + 0.4 * Math.sin(t * 1.3 * m.sp + m.ph));
        ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size);
      }
      ctx.globalAlpha = 1;
      if (!document.hidden) raf = requestAnimationFrame(frame);   // dust keeps drifting while the rooms are on screen
    }
  }
  const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', () => { if (layers) resize(); wake(); });
  document.addEventListener('visibilitychange', wake);
  new MutationObserver(wake).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  wake();
}
