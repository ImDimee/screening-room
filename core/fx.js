// Full-frame effects on the GPU: the built-in "fx" clip (zoom, shake, chromatic aberration, bloom, grain, …)
// An effect processes everything drawn below it and puts the result back.
import { av, noise1 } from './ease.js';

const VERT = `#version 300 es
in vec2 a_pos;
void main(){ gl_Position = vec4(a_pos, 0.0, 1.0); }`;

const HEADER = `#version 300 es
precision highp float;
uniform sampler2D iChannel0;
uniform sampler2D iChannel1;
uniform sampler2D iChannel2;
uniform sampler2D iChannel3;
uniform vec3 iResolution;
uniform float iTime;
uniform float iGlobalTime;
uniform float iProgress;
uniform float iDuration;
uniform int iFrame;
out vec4 sr_out;
`;

const BUILTIN = HEADER + `
uniform sampler2D u_bloomTex;
uniform float u_zoom, u_rot, u_ca, u_vig, u_grain, u_flash, u_expo, u_contrast, u_sat, u_temp, u_fade, u_glitch, u_pixel, u_bloom, u_scan, u_seed;
uniform vec2 u_shift;
// A number from 0 to 1 that looks like chance: the bits of both values are mixed by multiplying and folding them over.
float hash(vec2 p){
  uvec2 b = floatBitsToUint(p + 0.5);
  uint h = b.x * 2654435769u ^ (b.y + 77u) * 805306457u;
  h = (h ^ (h >> 15)) * 2654435769u;
  h = (h ^ (h >> 13)) * 805306457u;
  return float((h ^ (h >> 16)) >> 8) / 16777216.0;
}
vec3 samp(vec2 uv){ return texture(iChannel0, uv).rgb; }
void main(){
  vec2 res = iResolution.xy;
  vec2 uv = gl_FragCoord.xy / res;
  // glitch: horizontal slices jump sideways
  if (u_glitch > 0.0) {
    float band = floor(uv.y * mix(8.0, 40.0, hash(vec2(float(iFrame), 3.1))));
    float r = hash(vec2(band, float(iFrame) * 1.7 + u_seed));
    if (r < u_glitch * 0.6) uv.x += (hash(vec2(band, float(iFrame) + 9.0)) - 0.5) * 0.25 * u_glitch;
  }
  // zoom / rotate / shift about the centre (aspect-correct)
  vec2 c = (uv - 0.5) * res;
  float cs = cos(u_rot), sn = sin(u_rot);
  c = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs) / max(u_zoom, 0.0001);
  c -= u_shift;
  uv = c / res + 0.5;
  if (u_pixel > 1.0) { vec2 g = res / u_pixel; uv = (floor(uv * g) + 0.5) / g; }
  vec3 col;
  if (u_ca > 0.0) {
    vec2 d = (uv - 0.5) * (u_ca / res.x) * 2.0;      // u_ca = pixels of colour split at the frame edge
    col = vec3(samp(uv + d).r, samp(uv).g, samp(uv - d).b);
  } else col = samp(uv);
  if (u_glitch > 0.0) {
    float r2 = hash(vec2(floor(uv.y * 24.0), float(iFrame) * 2.3));
    if (r2 < u_glitch * 0.25) col.rb = vec2(samp(uv + vec2(0.012 * u_glitch, 0.0)).r, samp(uv - vec2(0.012 * u_glitch, 0.0)).b);
  }
  if (u_bloom > 0.0) col += texture(u_bloomTex, uv).rgb * u_bloom;
  col *= u_expo;
  col = (col - 0.5) * u_contrast + 0.5;
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, u_sat);
  col *= vec3(1.0 + 0.12 * u_temp, 1.0, 1.0 - 0.12 * u_temp);
  if (u_scan > 0.0) col *= 1.0 - u_scan * 0.5 * (0.5 + 0.5 * sin(gl_FragCoord.y * 3.14159));
  col += u_flash;
  if (u_vig > 0.0) { vec2 q = gl_FragCoord.xy / res - 0.5; col *= 1.0 - u_vig * smoothstep(0.25, 0.85, length(q) * 1.25); }
  if (u_grain > 0.0) col += (hash(gl_FragCoord.xy + vec2(float(iFrame) * 17.0, u_seed * 3.0)) - 0.5) * u_grain;
  col *= 1.0 - clamp(u_fade, 0.0, 1.0);
  sr_out = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

const BRIGHT = HEADER + `
uniform float u_th;
void main(){
  vec2 uv = gl_FragCoord.xy / iResolution.xy;
  vec2 px = 1.0 / vec2(textureSize(iChannel0, 0));
  vec3 c = (texture(iChannel0, uv + px * vec2(-1.0, -1.0)).rgb + texture(iChannel0, uv + px * vec2(1.0, -1.0)).rgb +
            texture(iChannel0, uv + px * vec2(-1.0, 1.0)).rgb + texture(iChannel0, uv + px * vec2(1.0, 1.0)).rgb) * 0.25;
  float l = max(c.r, max(c.g, c.b));
  float k = smoothstep(u_th - 0.12, u_th + 0.12, l);
  sr_out = vec4(c * k, 1.0);
}`;

const BLUR = HEADER + `
uniform vec2 u_dir;
void main(){
  vec2 uv = gl_FragCoord.xy / iResolution.xy;
  vec2 d = u_dir / iResolution.xy;
  vec3 c = texture(iChannel0, uv).rgb * 0.227027;
  c += (texture(iChannel0, uv + d * 1.3846).rgb + texture(iChannel0, uv - d * 1.3846).rgb) * 0.316216;
  c += (texture(iChannel0, uv + d * 3.2308).rgb + texture(iChannel0, uv - d * 3.2308).rgb) * 0.070270;
  sr_out = vec4(c, 1.0);
}`;

export class Fx {
  constructor() { this.W = 0; this.H = 0; this.gl = null; this.canvas = null; this.cache = new Map(); this.errors = new Map(); }

  ensure(W, H) {
    if (this.gl && this.gl.isContextLost()) { this.gl = null; this.cache.clear(); }
    if (!this.gl) {
      this.canvas = document.createElement('canvas');
      this.canvas.width = W; this.canvas.height = H;
      const gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
      if (!gl) return false;
      this.gl = gl; this.W = W; this.H = H;
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      this.src = this.makeTex(gl.MIRRORED_REPEAT);
      this.buildTargets();
    } else if (this.W !== W || this.H !== H) {
      this.canvas.width = W; this.canvas.height = H; this.W = W; this.H = H;
      this.buildTargets();
    }
    return true;
  }

  makeTex(wrap) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  }

  buildTargets() {
    const gl = this.gl;
    for (const t of this.targets || []) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
    const w = Math.max(2, Math.round(this.W / 4)), h = Math.max(2, Math.round(this.H / 4));
    this.targets = [0, 1].map(() => {
      const tex = this.makeTex(gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, fbo, w, h };
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  program(key, fragSource) {
    if (this.cache.has(key)) return this.cache.get(key);
    const gl = this.gl;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s) || 'compile error'; gl.deleteShader(s); throw new Error(log); }
      return s;
    };
    let prog = null;
    try {
      const vs = compile(gl.VERTEX_SHADER, VERT), fs = compile(gl.FRAGMENT_SHADER, fragSource);
      prog = gl.createProgram();
      gl.attachShader(prog, vs); gl.attachShader(prog, fs);
      gl.bindAttribLocation(prog, 0, 'a_pos');
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'link error');
      const entry = { prog, loc: new Map() };
      this.cache.set(key, entry);
      return entry;
    } catch (e) {
      this.cache.set(key, { error: String(e.message || e) });
      return this.cache.get(key);
    }
  }

  u(entry, name) {
    if (!entry.loc.has(name)) entry.loc.set(name, this.gl.getUniformLocation(entry.prog, name));
    return entry.loc.get(name);
  }

  upload(canvas2d) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.src);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas2d);
  }

  common(entry, env, lt, dur, w, h) {
    const gl = this.gl;
    gl.useProgram(entry.prog);
    gl.uniform1i(this.u(entry, 'iChannel0'), 0);
    gl.uniform3f(this.u(entry, 'iResolution'), w, h, 1);
    gl.uniform1f(this.u(entry, 'iTime'), lt);
    gl.uniform1f(this.u(entry, 'iGlobalTime'), env.T);
    gl.uniform1f(this.u(entry, 'iProgress'), dur > 0 ? Math.min(1, Math.max(0, lt / dur)) : 0);
    gl.uniform1f(this.u(entry, 'iDuration'), dur);
    gl.uniform1i(this.u(entry, 'iFrame'), env.frame);
  }

  pass(target, w, h) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  putBack(ctx, alpha, replace) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.filter = 'none';
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = replace && alpha >= 0.999 ? 'copy' : 'source-over';
    ctx.drawImage(this.canvas, 0, 0);
    ctx.restore();
  }

  /** Built-in fx clip. */
  applyBuiltin(ctx, canvas2d, clip, lt, env, alpha) {
    const { W, H } = env;
    if (!this.ensure(W, H)) return 'WebGL is not available, so "fx" clips are skipped';
    const gl = this.gl, f = clip.fx;
    const v = (k, d) => (f[k] == null ? d : av(f[k], lt, d));
    const px = env.scale || 1;         // pixel-sized settings follow a scaled-down preview
    this.upload(canvas2d);
    const bloom = v('bloom', 0);
    if (bloom > 0) {
      const [a, b] = this.targets;
      const bright = this.program('#bright', BRIGHT), blur = this.program('#blur', BLUR);
      this.common(bright, env, lt, clip.dur, a.w, a.h);
      gl.uniform1f(this.u(bright, 'u_th'), v('bloomThreshold', 0.72));
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.src);
      this.pass(a, a.w, a.h);
      for (let i = 0; i < 2; i++) {
        const spread = 1 + i * 1.6;
        this.common(blur, env, lt, clip.dur, a.w, a.h);
        gl.uniform2f(this.u(blur, 'u_dir'), spread, 0);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a.tex);
        this.pass(b, b.w, b.h);
        gl.uniform2f(this.u(blur, 'u_dir'), 0, spread);
        gl.bindTexture(gl.TEXTURE_2D, b.tex);
        this.pass(a, a.w, a.h);
      }
    }
    const p = this.program('#builtin', BUILTIN);
    if (p.error) return 'fx shader failed: ' + p.error;
    this.common(p, env, lt, clip.dur, W, H);
    const shake = v('shake', 0), freq = v('shakeFreq', 22);
    const sx = shake ? noise1(env.T * freq, clip.seed * 11 + 1) * shake : 0;
    const sy = shake ? noise1(env.T * freq, clip.seed * 11 + 2) * shake * 0.75 : 0;
    gl.uniform1f(this.u(p, 'u_zoom'), v('zoom', 1));
    gl.uniform1f(this.u(p, 'u_rot'), (v('rotate', 0) * Math.PI) / 180);
    gl.uniform2f(this.u(p, 'u_shift'), (v('x', 0) + sx) * px, -(v('y', 0) + sy) * px);
    gl.uniform1f(this.u(p, 'u_ca'), v('ca', 0) * px);
    gl.uniform1f(this.u(p, 'u_vig'), v('vignette', 0));
    gl.uniform1f(this.u(p, 'u_grain'), v('grain', 0));
    gl.uniform1f(this.u(p, 'u_flash'), v('flash', 0));
    gl.uniform1f(this.u(p, 'u_expo'), v('exposure', 1));
    gl.uniform1f(this.u(p, 'u_contrast'), v('contrast', 1));
    gl.uniform1f(this.u(p, 'u_sat'), v('saturate', 1));
    gl.uniform1f(this.u(p, 'u_temp'), v('temperature', 0));
    gl.uniform1f(this.u(p, 'u_fade'), v('fade', 0));
    gl.uniform1f(this.u(p, 'u_glitch'), v('glitch', 0));
    gl.uniform1f(this.u(p, 'u_pixel'), v('pixelate', 0) * px);
    gl.uniform1f(this.u(p, 'u_scan'), v('scanlines', 0));
    gl.uniform1f(this.u(p, 'u_bloom'), bloom);
    gl.uniform1f(this.u(p, 'u_seed'), clip.seed || 1);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.targets[0].tex);
    gl.uniform1i(this.u(p, 'u_bloomTex'), 1);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.src);
    this.pass(null, W, H);
    this.putBack(ctx, alpha, true);
    const blur = v('blur', 0) * px;
    if (blur > 0.2) {
      // A whole-frame gaussian blur is done by the 2D canvas itself.
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.filter = `blur(${blur.toFixed(1)}px)`; ctx.globalCompositeOperation = 'copy';
      ctx.drawImage(this.canvas, 0, 0); ctx.restore();
    }
    return null;
  }
}

let shared = null;
export function sharedFx() { if (!shared) shared = new Fx(); return shared; }
