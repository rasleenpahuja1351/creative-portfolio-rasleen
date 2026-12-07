// Text motion in the spirit of synchronized.studio:
//  - "lines": text is split into words, words are grouped by the line they sit on, and each line slides in
//    from the right while fading (staggered line by line). Leaving the view plays it back in reverse.
//  - "rise":  big titles; each word rises out of a mask, staggered word by word, and leaves upwards.
//  - "up":    a block fades up from below (opacity + y).
// The states are CSS transitions (style.css, "motion"), so every animation reverses naturally.

/** Wrap every word of `el` in <span class="w"><span>word</span></span>, keeping inline markup (b, em, a…). */
export function splitWords(el) {
  if (el.dataset.split) return [...el.querySelectorAll('.w')];
  const walk = (node) => {
    [...node.childNodes].forEach((n) => {
      if (n.nodeType === 3) {
        if (!n.textContent.trim()) return;
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach((p) => {
          if (!p) return;
          if (/^\s+$/.test(p)) { frag.appendChild(document.createTextNode(' ')); return; }
          const w = document.createElement('span');
          w.className = 'w';
          const s = document.createElement('span');
          s.textContent = p;
          w.appendChild(s);
          frag.appendChild(w);
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && !n.matches('br, img, svg, canvas, input, textarea, select, .w')) walk(n);
    });
  };
  walk(el);
  el.dataset.split = '1';
  const words = [...el.querySelectorAll('.w')];
  words.forEach((w, i) => w.style.setProperty('--i', i));
  return words;
}

/** Give each word its line number (--l), so lines can be staggered. Call when the element is laid out. */
export function markLines(el) {
  const words = splitWords(el);
  let line = -1, top = null;
  for (const w of words) {
    const t = w.getBoundingClientRect().top;
    if (top === null || Math.abs(t - top) > 6) { line++; top = t; }
    w.style.setProperty('--l', line);
  }
  return line + 1;
}

/** Prepare an element for a motion: kind = 'lines' | 'rise' | 'up'. `delay` in seconds. */
export function prep(el, kind, delay = 0) {
  el.classList.add('mo', `mo-${kind}`);
  if (delay) el.style.setProperty('--d', `${delay}s`);
  if (kind === 'lines' || kind === 'rise') splitWords(el);
  return el;
}

/** Play (true) or reverse (false) an element's motion. */
export function play(el, on) {
  if (on && el.classList.contains('mo-lines')) markLines(el);
  el.classList.toggle('in', on);
}

/** Watch elements and play them whenever they scroll into view, reversing when they leave. */
export function watch(els, { once = false, threshold = 0.15 } = {}) {
  const io = new IntersectionObserver((ents) => {
    for (const en of ents) {
      if (en.isIntersecting) { play(en.target, true); if (once) io.unobserve(en.target); }
      else if (!once && (en.boundingClientRect.top > 0 || en.boundingClientRect.bottom < 0)) play(en.target, false);
    }
  }, { threshold, rootMargin: '0px 0px -4% 0px' });
  els.forEach((el) => io.observe(el));
  return io;
}
