import '@fontsource/cinzel/400.css';
import '@fontsource/cinzel/700.css';
import '@fontsource/cormorant-garamond/400.css';
import '@fontsource/cormorant-garamond/400-italic.css';
import '@fontsource/cormorant-garamond/600.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/700.css';
import '@fontsource/pinyon-script/400.css';
import './style.css';

import { Castle } from './castle.js';
import { Owl } from './owl.js';
import { Tour } from './tour.js';
import { Ambience } from './audio.js';
import { EMAIL, DESIGNS } from './content.js';
import { prep, play, watch } from './motion.js';
import { initFlow } from './flow.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const audio = new Ambience();
const castle = new Castle($('#castle-canvas'));
const owl = new Owl($('#owl-canvas'));
let tour = null;
let mode = 'site';
let castleProgress = 0;
let castlePromise = null;

// ------------------------------------------------------------------ loading the castle in the background
function loadCastle() {
  if (castlePromise) return castlePromise;
  const status = $('[data-castle-status]');
  castlePromise = castle.load((p) => {
    castleProgress = p;
    $('.cur-bar i').style.width = `${Math.round(p * 100)}%`;
    if (status && p < 1) status.textContent = `Summoning the castle · ${Math.round(p * 100)}%`;
  }).then(() => {
    tour = new Tour({ castle, owl, root: $('#tour'), onExit: exitTour, audio });
    tour.init(castle.data);
    if (status) status.textContent = 'The castle awaits';
    return castle;
  }).catch((e) => {
    console.error(e);
    if (status) status.textContent = 'The castle could not be loaded in this browser (WebGL needed).';
    castlePromise = null;
    throw e;
  });
  return castlePromise;
}
owl.load().catch((e) => console.warn('owl', e));
// the 3D castle is heavy (~25 MB): it starts loading only when a visitor shows they want it (pointing at,
// focusing or tapping an "Enter the castle" control, or pressing Enter), never for someone just reading the page
const intent = (e) => { if (e.target.closest && e.target.closest('[data-enter]')) loadCastle(); };
['pointerover', 'focusin', 'touchstart'].forEach((t) => document.addEventListener(t, intent, { passive: true }));

// ------------------------------------------------------------------ curtain transitions
const curtain = $('#curtain');
async function closeCurtain(text) {
  $('[data-curtain-text]').textContent = text;
  curtain.classList.add('closed');
  await wait(1150);
}
async function openCurtain() {
  curtain.classList.remove('closed');
  await wait(900);
}

let busy = false;
const flash = $('#flash');
async function enterCastle(stop) {
  if (busy || mode === 'tour') return;
  if (pre.isConnected && !pre.classList.contains('open')) return;     // still on the preloader
  busy = true;
  audio.ensure();
  const ready = castleProgress >= 1 && !!tour;
  if (ready) {
    // the painted castle on the front page rushes towards you, a warm burst of light, and you are outside
    // the real castle, in 3D (the same move as a camera pushing through a window in a film)
    if (window.scrollY > 40) { smoothTo(0); await wait(500); }
    document.body.classList.add('portal');
    await wait(720);
    flash.classList.add('on');
    await wait(460);
  } else {
    await closeCurtain('Summoning the castle…');
    try {
      await loadCastle();
    } catch {
      await openCurtain();
      busy = false;
      return;
    }
  }
  mode = 'tour';
  document.body.classList.replace('mode-site', 'mode-tour');
  $('#tour').setAttribute('aria-hidden', 'false');
  castle.resize();
  tour.enter(stop === undefined ? { fromStart: true } : { fromStart: false, stop });
  history.replaceState(null, '', '#tour');
  if (ready) {
    await wait(120);
    flash.classList.remove('on');
    document.body.classList.remove('portal');
    await wait(900);
  } else {
    await wait(250);
    await openCurtain();
  }
  busy = false;
}

async function exitTour(section = 'about') {
  if (busy || mode !== 'tour') return;
  busy = true;
  await closeCurtain('Returning to the archive…');
  tour.leave();
  mode = 'site';
  document.body.classList.replace('mode-tour', 'mode-site');
  $('#tour').setAttribute('aria-hidden', 'true');
  audio.setInside(0);
  const map = { works: 'projects', journey: 'experience' };
  if (section === 'home') {
    window.scrollTo(0, 0);                                         // the main home page: back to the top
    history.replaceState(null, '', location.pathname);
  } else {
    const el = document.getElementById(map[section] || section) || $('#about');
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 64);
    history.replaceState(null, '', '#' + (map[section] || section));
  }
  revealNow();
  await wait(200);
  await openCurtain();
  busy = false;
}

// ------------------------------------------------------------------ entry: button or the Enter key
$$('[data-enter]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); enterCastle(); }));
window.addEventListener('keydown', (e) => {
  if (mode !== 'site' || e.key !== 'Enter' || e.repeat) return;
  // Enter on the front page starts the tour, even if a button or link was last clicked (that leaves focus on
  // it); only typing in a field, an open dialog, or a control reached with the keyboard (Tab) keeps its own Enter
  const a = document.activeElement;
  if (a && a !== document.body) {
    if (a.matches('input, textarea, select, [contenteditable]') || a.closest('[role=dialog], dialog')) return;
    if (a.matches('button, a') && a.matches(':focus-visible')) return;
    a.blur();
  }
  e.preventDefault();
  enterCastle();
});

// ------------------------------------------------------------------ site navigation
$$('[data-nav]').forEach((a) => a.addEventListener('click', (e) => {
  const id = a.dataset.nav;
  if (id === 'tour') { e.preventDefault(); enterCastle(); return; }
  const el = document.getElementById(id);
  if (!el) return;
  e.preventDefault();
  smoothTo(id === 'home' ? 0 : el.getBoundingClientRect().top + window.scrollY - 64);
  history.replaceState(null, '', '#' + id);
}));

function smoothTo(y) {
  const y0 = window.scrollY, d = y - y0, dur = Math.min(1600, 500 + Math.abs(d) * 0.25);
  const t0 = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - t0) / dur);
    const k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    window.scrollTo(0, y0 + d * k);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// sticky nav + active section
const siteNav = $('.site-nav');
const sections = ['about', 'skills', 'projects', 'designs', 'experience', 'contact'].map((id) => document.getElementById(id));
function onScroll() {
  const y = window.scrollY;
  siteNav.classList.toggle('show', y > $('#home').offsetHeight * 0.7);
  let cur = null;
  sections.forEach((s) => { if (s.getBoundingClientRect().top < window.innerHeight * 0.4) cur = s.id; });
  $$('.sn-links a').forEach((a) => a.classList.toggle('on', a.dataset.nav === cur));
  heroMotion();
}
// the castle on the front page: it leans away from the mouse in depth (painting far, title near) and,
// as you scroll, the camera pushes in toward the castle
const heroEl = $('#home'), hCastle = $('.hero-castle'), hImg = $('.hero-castle img'), hSpire = $('.hero-spire');
const hCopy = $('.hero-copy'), hScript = $('.hero-script'), hStars = $('.hero-stars');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
let heroRaf = 0;
if (!still) addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  mouse.tx = e.clientX / innerWidth * 2 - 1; mouse.ty = e.clientY / innerHeight * 2 - 1;
  heroMotion();
}, { passive: true });
function heroMotion() { if (!heroRaf) heroRaf = requestAnimationFrame(heroFrame); }
function heroFrame() {
  heroRaf = 0;
  const y = scrollY, H = heroEl.offsetHeight;
  if (y > H * 1.2) return;
  mouse.x += (mouse.tx - mouse.x) * 0.08; mouse.y += (mouse.ty - mouse.y) * 0.08;
  const mx = mouse.x, my = mouse.y, wide = innerWidth > 820;
  const push = still ? 1 : 1 + 0.32 * Math.min(1, y / H) ** 1.3;     // dolly in toward the castle
  hCastle.style.transform = `translateY(${y * 0.25}px)`;
  // the painting and its spire cut-out move as one (same pivot, see .hero-spire)
  hImg.style.translate = `${-mx * 18}px ${-my * 10}px`; hImg.style.scale = push;
  hSpire.style.translate = `${-mx * 18}px ${y * 0.25 - my * 10}px`; hSpire.style.scale = push;
  hStars.style.translate = `${-mx * 8}px ${-my * 5}px`;
  hCopy.style.transform = wide ? `perspective(1100px) translateY(${y * -0.08}px) rotateY(${mx * 4}deg) rotateX(${-my * 3}deg) translate(${mx * 10}px, ${my * 6}px)` : '';
  hScript.style.transform = `translate(${mx * 24}px, ${y * 0.12 + my * 12}px)`;
  const fade = String(1 - Math.min(0.6, y / 1400));
  hImg.style.opacity = fade; hSpire.style.opacity = fade;
  if (Math.abs(mouse.tx - mx) + Math.abs(mouse.ty - my) > 0.002) heroMotion();   // still easing toward the mouse
}
window.addEventListener('scroll', onScroll, { passive: true });
initFlow();
onScroll();

// reveal on scroll + counters; blocks fade up when they arrive and fade back out when they leave,
// so scrolling back plays them again (as on synchronized.studio)
const io = new IntersectionObserver((ents) => {
  ents.forEach((en) => {
    if (!en.isIntersecting) { en.target.classList.remove('in'); return; }
    en.target.classList.add('in');
    $$('[data-count]', en.target).forEach(countUp);
  });
}, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });

// section headings: eyebrow lines slide in, the title rises word by word, the subtitle follows
$$('.ch-head').forEach((h) => {
  h.classList.remove('reveal');
  const items = [];
  h.querySelectorAll('.eyebrow').forEach((e, i) => items.push(prep(e, 'lines', i * 0.25)));
  h.querySelectorAll('h2').forEach((e) => items.push(prep(e, 'rise', 0.12)));
  h.querySelectorAll('.ch-sub, .ch-quote').forEach((e) => items.push(prep(e, 'lines', 0.45)));
  watch(items);
});
// body copy: line by line
watch($$('.about-copy h3, .about-copy > p, .ow-left > h3, .ow-left > p, .journey h3').map((e, i) => prep(e, 'lines', e.matches('p') ? 0.2 : 0)));
$$('.reveal').forEach((el, i) => { el.style.transitionDelay = `${(i % 4) * 0.08}s`; io.observe(el); });
function revealNow() {
  $$('.reveal').forEach((el) => { const r = el.getBoundingClientRect(); if (r.top < window.innerHeight) { el.classList.add('in'); $$('[data-count]', el).forEach(countUp); } });
}
function countUp(el) {
  if (el.dataset.done) return;
  el.dataset.done = 1;
  const n = +el.dataset.count, t0 = performance.now();
  const step = (now) => { const t = Math.min(1, (now - t0) / 1200); el.textContent = Math.round(n * (1 - Math.pow(1 - t, 3))); if (t < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

// ------------------------------------------------------------------ first load: the preloader, then the front page
// A counter runs while the castle painting loads in a small window; at 100 the window opens out to fill the
// screen (the entry starts from the castle) and the front page's text slides in line by line.
const heroMo = [
  [$('.hero-brand'), 'up', 0], [$('.hero-sub'), 'lines', 0.08], [$('.hero-tagline p'), 'lines', 0.12],
  [$('.hero-nav'), 'up', 0.2], [$('.hero-script .script'), 'scale', 0.25], [$('.hero-script .edition'), 'lines', 0.55],
  [$('.chip'), 'up', 0.3], [$('.name-first'), 'clip', 0.4], [$('.name-second'), 'rise', 0.62],
  ...$$('.roles span').map((e, i) => [e, 'lines', 0.8 + i * 0.12]), [$('.roles img'), 'up', 0.85],
  [$('.hero-quote'), 'lines', 0.95], [$('.hero-cta'), 'up', 1.15], [$('.enter-hint'), 'up', 1.3],
].filter(([e]) => e).map(([e, k, d]) => prep(e, k, d));

const pre = $('#preloader');
async function runPreloader() {
  const img = new Image();
  img.src = '/img/castle_hero.jpg';
  let real = false;
  Promise.all([img.decode().catch(() => {}), document.fonts ? document.fonts.ready : null]).then(() => { real = true; });
  const t0 = performance.now(), DUR = 2.1;
  const count = pre.querySelector('.pl-count b');
  // wall-clock driven (a slow tab never stretches it); waits at 90% until the image and fonts are in
  await new Promise((res) => {
    const step = () => {
      const t = (performance.now() - t0) / 1000;
      const k = Math.min(real ? 1 : 0.9, 1 - Math.pow(1 - Math.min(1, t / DUR), 2.2));
      pre.style.setProperty('--pl', k.toFixed(4));
      pre.style.setProperty('--pl-y', `${38 - k * 12}%`);
      pre.style.setProperty('--pl-x', `${41 - k * 13}%`);
      count.textContent = String(Math.round(k * 100));
      if (k >= 1) return res();
      setTimeout(step, 30);
    };
    step();
  });
  await wait(250);
  pre.classList.add('open');
  await wait(900);
  heroMo.forEach((e) => play(e, true));
  pre.classList.add('done');
  await wait(1400);
  pre.remove();
}
const preloaded = (location.hash && location.hash !== '#home') ? Promise.resolve(pre.remove()).then(() => heroMo.forEach((e) => play(e, true))) : runPreloader();

// twinkling stars over the hero sky
(function heroStars() {
  const cv = $('.hero-stars');
  const g = cv.getContext('2d');
  let stars = [];
  const size = () => {
    cv.width = cv.clientWidth; cv.height = cv.clientHeight;
    stars = Array.from({ length: Math.round(cv.width * cv.height / 9000) }, () => ({ x: Math.random() * cv.width, y: Math.random() * cv.height * 0.7, r: Math.random() * 1.1 + 0.2, p: Math.random() * 6 }));
  };
  size();
  window.addEventListener('resize', size);
  const draw = (t) => {
    if (mode === 'site' && window.scrollY < window.innerHeight) {
      g.clearRect(0, 0, cv.width, cv.height);
      for (const s of stars) {
        g.globalAlpha = 0.25 + 0.75 * Math.abs(Math.sin(t / 900 + s.p));
        g.fillStyle = '#dfe8ff';
        g.beginPath(); g.arc(s.x, s.y, s.r, 0, Math.PI * 2); g.fill();
      }
    }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
})();

// ------------------------------------------------------------------ portfolio interactions
// the design gallery: the same works that hang in the castle's upper gallery
const gal = $('[data-gallery]');
gal.innerHTML = DESIGNS.map((d) => `<figure class="work reveal">
  <a href="${d.src}" target="_blank" rel="noopener" aria-label="${d.title}, open full size">
    ${d.video ? `<video src="${d.src}" muted loop playsinline preload="none" width="${d.w}" height="${d.h}" aria-label="${d.title}"></video>` : `<img src="${d.src}" alt="${d.title}" loading="lazy" width="${d.w}" height="${d.h}" />`}
  </a>
  <figcaption><b>${d.title}</b><span>${d.kind}</span></figcaption>
</figure>`).join('');
// the animated poster plays only while it is on screen (and not at all for reduced motion)
const vio = new IntersectionObserver((ents) => ents.forEach((en) => {
  if (en.isIntersecting && !matchMedia('(prefers-reduced-motion: reduce)').matches) en.target.play().catch(() => {}); else en.target.pause();
}), { threshold: 0.25 });
$$('video', gal).forEach((v) => vio.observe(v));
$$('.reveal', gal).forEach((el, i) => { el.style.transitionDelay = `${(i % 3) * 0.08}s`; io.observe(el); });

// copy the email address (for visitors whose browser has no mail app set up)
$$('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; }
  catch { b.textContent = 'Press Ctrl+C'; getSelection().selectAllChildren(b.previousElementSibling); }
  setTimeout(() => { b.textContent = 'Copy'; }, 2200);
}));

$$('.filters button').forEach((b) => b.addEventListener('click', () => {
  $$('.filters button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', String(x === b)); });
  const f = b.dataset.filter;
  $$('.tome').forEach((t) => t.classList.toggle('hidden', f !== 'all' && !t.dataset.tags.split(' ').includes(f)));
}));

// ambience on/off: the button on the front page and the one in the tour's top bar stay in step
const ambBtns = document.querySelectorAll('[data-ambience]');
const paintAmb = () => ambBtns.forEach((b) => { b.setAttribute('aria-pressed', String(audio.on)); b.querySelector('b').textContent = audio.on ? 'ON' : 'OFF'; });
paintAmb();
ambBtns.forEach((b) => b.addEventListener('click', () => { audio.toggle(); paintAmb(); }));
audio.autostart();

$('[data-dispatch]').addEventListener('click', (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  owl.dispatch(r.left + r.width / 2, r.bottom);
  audio.ensure(); audio.whoosh();
  setTimeout(() => smoothTo($('#contact').getBoundingClientRect().top + window.scrollY - 64), 500);
});

const form = $('#owl-form');
form.addEventListener('submit', (e) => {
  e.preventDefault();
  let ok = true;
  $$('input, textarea', form).forEach((f) => { const bad = !f.value.trim() || (f.type === 'email' && !/^\S+@\S+\.\S+$/.test(f.value)); f.classList.toggle('invalid', bad); if (bad) ok = false; });
  const note = $('[data-form-note]');
  if (!ok) { note.textContent = 'An owl needs a name, an address and a message.'; return; }
  const d = Object.fromEntries(new FormData(form));
  const btn = $('button[type="submit"]', form).getBoundingClientRect();
  owl.dispatch(btn.left + btn.width / 2, btn.top);
  audio.ensure(); audio.whoosh();
  note.textContent = `Opening your mail app… If nothing opens, write to ${EMAIL}`;
  const body = `${d.message}\n\n— ${d.name} (${d.email})`;
  setTimeout(() => { window.location.href = `mailto:${EMAIL}?subject=${encodeURIComponent(`${d.subject} · from ${d.name}`)}&body=${encodeURIComponent(body)}`; }, 1500);
});

// the résumé link: tell the visitor if the file has not been added yet
document.addEventListener('click', async (e) => {
  const a = e.target.closest('[data-resume]');
  if (!a || a.dataset.checked) return;
  e.preventDefault();
  try {
    const r = await fetch(a.getAttribute('href'), { method: 'HEAD' });
    if (r.ok && (r.headers.get('content-type') || '').includes('pdf')) {
      a.dataset.checked = '1';
      a.click();
      delete a.dataset.checked;
      return;
    }
  } catch { /* fall through */ }
  alert('The résumé will be available here soon.');
}, true);

// deep links
if (location.hash === '#tour') preloaded.then(() => setTimeout(() => enterCastle(), 300));

if (import.meta.env.DEV) {
  window.__app = { castle, owl, get tour() { return tour; } };
  // dev only: jump the tour camera to a castle animation frame
  window.__goF = (F) => {
    const T = tour; let lo = 0, hi = T.total;
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (T.frameAt(m) < F) lo = m; else hi = m; }
    T.p = T.target = hi; T.intro = null; T.locked = false; T.tick(0.016);
    return hi;
  };
}
