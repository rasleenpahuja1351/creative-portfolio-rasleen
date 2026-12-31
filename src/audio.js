// Ambience: a looping magical-school music track (public/audio/ambience.mp3) under soft synthesised
// wind outside and fire crackle inside, a shimmering "magic" chime as you enter each room, and wing
// whooshes and paper rustles for the owl.
export class Ambience {
  constructor() {
    // off until the visitor switches it on (their choice holds for the rest of their visit in this tab)
    this.on = sessionStorage.getItem('ambience') === 'on';
    this.ctx = null;
    this.inside = 0;
  }

  ensure() {
    if (this.ctx || !this.on) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);

    const noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const ch = noise.getChannelData(0);
    let b = 0;
    for (let i = 0; i < ch.length; i++) { const w = Math.random() * 2 - 1; b = (b + 0.02 * w) / 1.02; ch[i] = b * 3.5; }   // brown noise
    this.noise = noise;

    // wind
    const wind = ctx.createBufferSource(); wind.buffer = noise; wind.loop = true;
    const wf = ctx.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 520; wf.Q.value = 0.8;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0.25;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
    const lfoG = ctx.createGain(); lfoG.gain.value = 260;
    lfo.connect(lfoG).connect(wf.frequency);
    wind.connect(wf).connect(this.windGain).connect(this.master);
    wind.start(); lfo.start();

    // the music: streamed from a looping <audio> element into the mix
    this.music = new Audio('/audio/ambience.mp3');
    this.music.loop = true;
    this.music.preload = 'auto';
    this.musicGain = ctx.createGain(); this.musicGain.gain.value = 0.9;
    try { ctx.createMediaElementSource(this.music).connect(this.musicGain).connect(this.master); }
    catch { this.music.volume = 0.3; }
    this.music.play().catch(() => {});
    this.droneGain = this.musicGain;      // setInside() lifts the music a little indoors

    // crackle
    this.crackGain = ctx.createGain(); this.crackGain.gain.value = 0;
    this.crackGain.connect(this.master);
    const crackle = () => {
      if (!this.ctx) return;
      if (this.on && this.inside > 0.5) this.burst(this.crackGain, 0.02 + Math.random() * 0.05, 1800 + Math.random() * 2500, 0.4 + Math.random() * 0.6);
      setTimeout(crackle, 60 + Math.random() * 380);
    };
    crackle();
    this.master.gain.linearRampToValueAtTime(0.32, ctx.currentTime + 2.5);
  }

  burst(dest, dur, freq, gain) {
    const ctx = this.ctx;
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.2;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t, Math.random() * 3, dur + 0.05);
  }

  setInside(v) {
    this.inside = v;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(v ? 0.06 : 0.25, t, 1.2);
    this.droneGain.gain.setTargetAtTime(v ? 1.0 : 0.8, t, 1.5);
    this.crackGain.gain.setTargetAtTime(v ? 0.18 : 0, t, 1);
  }

  whoosh() {
    if (!this.ctx || !this.on) return;
    for (let i = 0; i < 4; i++) setTimeout(() => this.burst(this.master, 0.35, 380 + i * 60, 0.5), 1400 + i * 420);
  }

  /** "magic happens": a rising shimmer of bell tones with a sparkling noise sweep, as you enter a room */
  magic(level = 1) {
    if (!this.ctx || !this.on) return;
    const ctx = this.ctx, t0 = ctx.currentTime + 0.02;
    const out = ctx.createGain(); out.gain.value = 0.22 * level;
    const verb = ctx.createDelay(1.0); verb.delayTime.value = 0.23;
    const fb = ctx.createGain(); fb.gain.value = 0.42;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
    out.connect(this.master); out.connect(verb); verb.connect(lp).connect(fb).connect(verb); lp.connect(this.master);
    const notes = [987.77, 1174.66, 1318.51, 1567.98, 1975.53, 2349.32, 2637.02];   // B5 D6 E6 G6 B6 D7 E7 (E minor pentatonic)
    notes.forEach((f, i) => {
      const t = t0 + i * 0.075 + Math.random() * 0.02;
      for (const [mul, amp] of [[1, 1], [2.76, 0.25], [5.4, 0.08]]) {             // bell-like partials
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * mul;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.16 * amp, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6 - i * 0.08);
        o.connect(g).connect(out); o.start(t); o.stop(t + 1.7);
      }
    });
    // the sparkle: high band-passed noise sweeping upward
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 6;
    bp.frequency.setValueAtTime(2500, t0); bp.frequency.exponentialRampToValueAtTime(9000, t0 + 0.9);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.5, t0 + 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.3);
    s.connect(bp).connect(g).connect(out); s.start(t0, Math.random() * 2, 1.4);
    setTimeout(() => out.disconnect(), 4000);
  }

  paper() {
    if (!this.ctx || !this.on) return;
    for (let i = 0; i < 5; i++) setTimeout(() => this.burst(this.master, 0.06, 3200 + Math.random() * 2400, 0.35), i * 45);
  }

  /**
   * Start the ambience as the site opens. Browsers only let sound start after the visitor's first touch, key
   * or click on the page, so it is tried at once and again on that first gesture (whichever comes first).
   */
  autostart() {
    if (!this.on) return;
    this.ensure();
    const kick = () => { if (!this.on || !this.ctx) return; this.ctx.resume().catch(() => {}); if (this.music && this.music.paused) this.music.play().catch(() => {}); };
    kick();
    const evs = ['pointerdown', 'keydown', 'touchstart'];
    const unlock = (e) => {
      if (e.target && e.target.closest && e.target.closest('[data-ambience]')) return;   // that click is the toggle itself
      kick();
      if (this.ctx && this.ctx.state === 'running') evs.forEach((t) => window.removeEventListener(t, unlock, true));
    };
    evs.forEach((t) => window.addEventListener(t, unlock, true));
  }

  toggle() {
    this.on = !this.on;
    sessionStorage.setItem('ambience', this.on ? 'on' : 'off');
    if (this.on) { this.ensure(); this.ctx && this.ctx.resume(); this.music && this.music.play().catch(() => {}); this.ctx && this.master.gain.setTargetAtTime(0.32, this.ctx.currentTime, 0.5); }
    else if (this.ctx) { this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3); const m = this.music; setTimeout(() => { if (!this.on && m) m.pause(); }, 900); }
    return this.on;
  }
}
