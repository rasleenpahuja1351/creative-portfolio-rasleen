// Moonlit clouds drawn by a small WebGL shader on a transparent canvas (used behind the one-page site and
// over the 3D tour). Two motions mix: a sheet of cloud that drifts and rises as you scroll (`flow`), and a
// rush of cloud pouring out of one point toward you (`burst`, the castle doors opening).
// Drawn at half resolution: clouds are soft, so the upscale is invisible and the cost is small.
const FRAG = `
precision mediump float;
uniform vec2 uRes, uC;
uniform float uT, uFlow, uAmt, uBurst, uBAmt, uLow;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0., a = .5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = m * p; a *= .5; }
  return v;
}
// domain-warped fbm: billowy, slowly churning cloud
float cloud(vec2 p, float t) {
  vec2 q = vec2(fbm(p + vec2(0., t * .05)), fbm(p + vec2(5.2, 1.3) - t * .04));
  return fbm(p + 1.7 * q);
}
vec4 shade(float d, float lo, float amt, float lift) {
  float c = smoothstep(lo, lo + .28, d);
  vec3 col = mix(vec3(.10, .18, .38), vec3(.50, .66, .98), smoothstep(lo + .05, lo + .4, d));
  col += vec3(.30, .40, .55) * pow(smoothstep(lo + .2, lo + .45, d), 2.);   // moonlit crowns
  col += lift * vec3(.22, .32, .55);   // lit from within (the doorway rush glows instead of darkening the light)
  float a = c * amt;
  return vec4(col * a, a);
}
void main() {
  vec2 uv = gl_FragCoord.xy / uRes.y;
  float asp = uRes.x / uRes.y;
  vec4 o = vec4(0.);
  if (uAmt > .001) {
    // the sheet: rises as the page scrolls down (a slow waterfall in reverse) and drifts sideways on its own
    vec2 p = uv * 1.5 + vec2(uT * .015, -uFlow);
    float d = cloud(p, uT);
    // heavier toward the bottom of the screen when uLow is set (mist lying low around the castle)
    float low = mix(1., 1. - smoothstep(.1, .95, gl_FragCoord.y / uRes.y), uLow);
    o = shade(d, .40 - .06 * uLow, uAmt * low, 0.);
  }
  if (uBAmt > .001) {
    // the burst: zooming coordinates centred on the doorway, so the clouds rush outward past the camera
    vec2 c = (uv - uC * vec2(asp, 1.));
    float r = length(c);
    float z = 3.2 / (1. + 2.6 * uBurst);
    float d = cloud(c * z + vec2(0., uT * .02), uT * 2.);
    float reach = .25 + 1.6 * uBurst;
    float m = 1. - smoothstep(reach * .25, reach, r);
    vec4 b = shade(d, .36, uBAmt * m, 1.);
    o = b + o * (1. - b.a);
  }
  gl_FragColor = o;
}`;
const VERT = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }';

export function makeClouds(canvas, res = 0.5) {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
  if (!gl) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const U = {};
  for (const n of ['uRes', 'uC', 'uT', 'uFlow', 'uAmt', 'uBurst', 'uBAmt', 'uLow']) U[n] = gl.getUniformLocation(pr, n);
  let shown = true;
  return {
    /** t seconds; flow = how far the sheet has risen; amt/low = sheet strength and how low it lies;
     *  burst 0..1 = how far the doorway rush has come, bAmt its strength, cx/cy its centre (0..1, y up) */
    draw({ t = 0, flow = 0, amt = 0, low = 0, burst = 0, bAmt = 0, cx = 0.5, cy = 0.5 }) {
      const vis = amt > 0.001 || bAmt > 0.001;
      if (vis !== shown) { shown = vis; canvas.style.opacity = vis ? '' : '0'; }
      if (!vis) return;
      const w = Math.max(1, Math.round(canvas.clientWidth * res)), h = Math.max(1, Math.round(canvas.clientHeight * res));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
      gl.uniform2f(U.uRes, w, h); gl.uniform2f(U.uC, cx, cy);
      gl.uniform1f(U.uT, t); gl.uniform1f(U.uFlow, flow); gl.uniform1f(U.uAmt, amt); gl.uniform1f(U.uLow, low);
      gl.uniform1f(U.uBurst, burst); gl.uniform1f(U.uBAmt, bAmt);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
