// What happens to the picture after the scene is drawn: soft shade where things meet, blur from a moving camera,
// a soft background in close-ups, glow around bright lights, and color.
import * as THREE from "three";

const quad = "varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const pass = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])), vertexShader: quad, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });
// Turns a stored depth into yards from the camera. `range` is the camera's near and far.
const DEPTH = `uniform sampler2D depth; uniform vec2 range; varying vec2 at;
  float far(vec2 p) { float z = texture2D(depth, p).r; return range.x * range.y / (range.y - z * (range.y - range.x)); }`;

export class Lens {
  constructor(renderer) {
    this.renderer = renderer; this.on = true; this.size = new THREE.Vector2();
    // What the stage asks for: `shade`, `shutter` and `soften` are switches; `bokeh` is how blurred the background is, past `focus` yards.
    this.shade = true; this.shutter = true; this.soften = true; this.bokeh = 0; this.focus = 12; this.still = true; this.clock = 0;
    this.scene = new THREE.Scene(); this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.card = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.card.frustumCulled = false; this.scene.add(this.card);
    const half = { type: THREE.HalfFloatType, depthBuffer: false };
    this.full = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.joined = new THREE.WebGLRenderTarget(4, 4, half); this.soft = new THREE.WebGLRenderTarget(4, 4, half);
    this.dim = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }));
    this.steps = [0, 1, 2, 3].map(() => [new THREE.WebGLRenderTarget(4, 4, half), new THREE.WebGLRenderTarget(4, 4, half)]);
    const depth = this.full.depthTexture, range = new THREE.Vector2(), spotless = () => new THREE.Vector2();
    // How boxed in each spot is, from the depths around it. This is what grounds feet and fills in a pile.
    this.nook = pass({ depth, range, lens: spotless(), px: spotless() }, `${DEPTH} uniform vec2 lens, px;
      vec3 spot(vec2 p) { float d = far(p); return vec3((p * 2.0 - 1.0) * lens * d, -d); }
      void main() {
        vec3 p = spot(at); if (-p.z > 75.0) { gl_FragColor = vec4(1.0); return; }
        vec3 r = spot(at + vec2(px.x, 0.0)) - p, l = p - spot(at - vec2(px.x, 0.0)), u = spot(at + vec2(0.0, px.y)) - p, b = p - spot(at - vec2(0.0, px.y));
        vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b));
        float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2832, wide = clamp(0.85 / (-p.z * lens.y * 2.0), 4.0 * px.y, 0.16), sum = 0.0;
        for (int i = 0; i < 12; i++) {
          float k = (float(i) + 0.5) / 12.0, a = turn + float(i) * 2.399963; vec2 o = vec2(cos(a) * px.x / px.y, sin(a)) * k * wide;
          vec3 v = spot(at + o) - p; float m = length(v); sum += max(0.0, dot(n, v) / (m + 0.02) - 0.12) * smoothstep(1.0, 0.25, m);
        }
        gl_FragColor = vec4(vec3(clamp(1.0 - sum * 0.2, 0.0, 1.0)), 1.0);
      }`);
    this.even = pass({ depth, range, map: null, px: spotless() }, `${DEPTH} uniform sampler2D map; uniform vec2 px;
      void main() {
        float d = far(at), sum = 0.0, all = 0.0;
        for (int x = -2; x < 2; x++) for (int y = -2; y < 2; y++) { vec2 p = at + (vec2(float(x), float(y)) + 0.5) * px; float w = max(0.001, 1.0 - abs(far(p) - d) * 2.5); sum += texture2D(map, p).r * w; all += w; }
        gl_FragColor = vec4(vec3(sum / all), 1.0);
      }`);
    // Everything past the focus melts into small discs. Sharp things in front never smear into it.
    const COC = "uniform float bokeh, focus; float loose(float d) { return clamp((d - focus) / (d + 6.0) * 1.5, 0.0, 1.0) * bokeh; }";
    this.melt = pass({ depth, range, map: null, bokeh: 0, focus: 10, tall: 1 }, `${DEPTH} ${COC} uniform sampler2D map; uniform float tall;
      void main() {
        float mine = loose(far(at)), all = 0.0; vec3 sum = vec3(0.0);
        for (int i = 0; i < 28; i++) {
          float k = sqrt((float(i) + 0.5) / 28.0), a = float(i) * 2.399963; vec2 p = at + vec2(cos(a) * tall, sin(a)) * k * 0.0125 * max(mine, 0.25);
          float w = smoothstep(0.0, 0.25, loose(far(p))) + 0.0001; vec3 c = min(texture2D(map, p).rgb, vec3(9.0)); w *= 1.0 + max(c.r, max(c.g, c.b)) * 0.25; sum += c * w; all += w;
        }
        gl_FragColor = vec4(sum / all, 1.0);
      }`);
    this.join = pass({ depth, range, map: null, dim: null, soft: null, bokeh: 0, focus: 10, back: new THREE.Matrix4(), before: new THREE.Matrix4(), shutter: 0 }, `${DEPTH} ${COC} uniform sampler2D map, dim, soft; uniform mat4 back, before; uniform float shutter;
      void main() {
        float d = far(at); vec3 c = texture2D(map, at).rgb;
        if (shutter > 0.0) {
          vec4 w = back * vec4(at * 2.0 - 1.0, texture2D(depth, at).r * 2.0 - 1.0, 1.0); w /= w.w; vec4 q = before * w;
          vec2 go = (at - (q.xy / q.w * 0.5 + 0.5)) * shutter; float len = length(go); go *= min(1.0, 0.013 / max(len, 0.0001));
          // The camera follows the players, so they stay sharp while the field and stands streak.
          if (w.y > 0.07 && w.y < 3.0 && abs(w.x) < 34.0 && abs(w.z) < 66.0) go *= 0.0;
          if (len > 0.0006) { float all = 1.0; for (int i = 0; i < 8; i++) { vec2 p = at + go * ((float(i) + 0.5) / 8.0 - 0.5); float ok = step(d - 1.2, far(p)); c += texture2D(map, p).rgb * ok; all += ok; } c /= all; }
        }
        c *= mix(vec3(0.05, 0.06, 0.08), vec3(1.0), texture2D(dim, at).r);
        if (bokeh > 0.01) c = mix(c, texture2D(soft, at).rgb, smoothstep(0.06, 0.4, loose(d)));
        gl_FragColor = vec4(c, 1.0);
      }`);
    // Keeps only what is brighter than white, and averages four spots so small lamps don't flicker.
    this.pick = pass({ map: null, px: spotless(), from: 1 }, `uniform sampler2D map; uniform vec2 px; uniform float from; varying vec2 at;
      vec3 see(vec2 o) { vec3 c = min(texture2D(map, at + o * px).rgb, vec3(24.0)); float l = max(c.r, max(c.g, c.b)); return c * smoothstep(from, from * 2.2, l) / (1.0 + l * 0.06); }
      void main() { gl_FragColor = vec4((see(vec2(-1.0, -1.0)) + see(vec2(1.0, -1.0)) + see(vec2(-1.0, 1.0)) + see(vec2(1.0, 1.0))) * 0.25, 1.0); }`);
    this.blur = pass({ map: null, px: spotless() }, `uniform sampler2D map; uniform vec2 px; varying vec2 at;
      void main() { vec3 c = texture2D(map, at).rgb * 0.227; c += (texture2D(map, at + px * 1.385).rgb + texture2D(map, at - px * 1.385).rgb) * 0.316; c += (texture2D(map, at + px * 3.23).rgb + texture2D(map, at - px * 3.23).rgb) * 0.07; gl_FragColor = vec4(c, 1.0); }`);
    this.last = pass({ map: null, g0: null, g1: null, g2: null, g3: null, glow: 0.2, low: new THREE.Color(), high: new THREE.Color(), contrast: 1.05, color: 1.05, time: 0, edge: 0.2 }, `
      uniform sampler2D map, g0, g1, g2, g3; uniform float glow, contrast, color, time, edge; uniform vec3 low, high; varying vec2 at;
      void main() {
        gl_FragColor = vec4(texture2D(map, at).rgb, 1.0);
        gl_FragColor.rgb += (texture2D(g0, at).rgb * 0.5 + texture2D(g1, at).rgb * 0.45 + texture2D(g2, at).rgb * 0.4 + texture2D(g3, at).rgb * 0.35) * glow;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // The dark parts take one color and the bright parts another, the way film does.
        vec3 c = gl_FragColor.rgb; float l = dot(c, vec3(0.3, 0.59, 0.11)); c *= mix(low, high, smoothstep(0.05, 0.75, l));
        // Dull colors gain more than bright ones, so grass and uniforms come up without skin turning orange.
        float s = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); l = dot(c, vec3(0.3, 0.59, 0.11)); c = max(vec3(0.0), mix(vec3(l), c, color * (1.0 + 0.16 * (1.0 - s))));
        c = mix(c, c * c * (3.0 - 2.0 * c), contrast - 1.0 + 0.1);
        vec2 o = at - 0.5; c *= 1.0 - edge * smoothstep(0.2, 0.62, dot(o, o) * 1.25);
        c += (fract(sin(dot(gl_FragCoord.xy + time, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
        gl_FragColor = vec4(c, 1.0);
      }`);
    this.last.toneMapped = true;
    this.back = new THREE.Matrix4(); this.before = new THREE.Matrix4(); this.now = new THREE.Matrix4();
  }

  suit(air) { const u = this.last.uniforms; u.glow.value = air.bloom; u.low.value.set(air.tint[0]).convertLinearToSRGB(); u.high.value.set(air.tint[1]).convertLinearToSRGB(); u.contrast.value = air.tint[2]; u.color.value = air.tint[3]; }

  draw(material, target) { this.card.material = material; this.renderer.setRenderTarget(target); this.renderer.render(this.scene, this.camera); }

  /** Forget where the camera was, after a jump, so nothing streaks. */
  jump() { this.still = true; }

  fit(x, y) {
    if (this.full.width === x && this.full.height === y) return;
    const hx = Math.max(2, x >> 1), hy = Math.max(2, y >> 1);
    this.full.setSize(x, y); this.joined.setSize(x, y); this.soft.setSize(hx, hy); for (const t of this.dim) t.setSize(hx, hy);
    this.steps.forEach((s, i) => { for (const t of s) t.setSize(Math.max(2, x >> (i + 2)), Math.max(2, y >> (i + 2))); });
  }

  render(scene, camera, time) {
    const r = this.renderer;
    if (!this.on) { r.setRenderTarget(null); r.render(scene, camera); return; }
    const { x, y } = r.getDrawingBufferSize(this.size); this.fit(x, y);
    r.setRenderTarget(this.full); r.render(scene, camera);
    let picture = this.full; const blurred = this.soften && this.bokeh > 0.01;
    this.now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (this.shade || this.shutter || blurred) {
      const e = camera.projectionMatrix.elements, hx = this.soft.width, hy = this.soft.height;
      for (const m of [this.nook, this.even, this.melt, this.join]) m.uniforms.range.value.set(camera.near, camera.far);
      if (this.shade) {
        this.nook.uniforms.lens.value.set(1 / e[0], 1 / e[5]); this.nook.uniforms.px.value.set(1 / hx, 1 / hy); this.draw(this.nook, this.dim[0]);
        this.even.uniforms.map.value = this.dim[0].texture; this.even.uniforms.px.value.set(1 / hx, 1 / hy); this.draw(this.even, this.dim[1]);
      } else if (!this.bright) { this.bright = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.bright.needsUpdate = true; }
      const j = this.join.uniforms, m = this.melt.uniforms;
      if (blurred) { m.map.value = this.full.texture; m.bokeh.value = this.bokeh; m.focus.value = this.focus; m.tall.value = y / x; this.draw(this.melt, this.soft); }
      j.map.value = this.full.texture; j.dim.value = this.shade ? this.dim[1].texture : this.bright; j.soft.value = this.soft.texture; j.bokeh.value = blurred ? this.bokeh : 0; j.focus.value = this.focus;
      j.back.value.copy(this.back.copy(this.now).invert()); j.before.value.copy(this.before); j.shutter.value = this.shutter && !this.still && time > this.clock ? Math.min(0.6, 0.0092 / (time - this.clock)) : 0; // open for a hundredth of a second, however long a frame takes
      this.draw(this.join, this.joined); picture = this.joined;
    }
    this.before.copy(this.now); this.still = false; this.clock = time;
    let from = picture;
    this.steps.forEach(([a, b], i) => {
      this.pick.uniforms.map.value = from.texture; this.pick.uniforms.px.value.set(1 / from.width, 1 / from.height); this.pick.uniforms.from.value = i ? 0.0001 : 1.0; this.draw(this.pick, a);
      this.blur.uniforms.map.value = a.texture; this.blur.uniforms.px.value.set(1 / a.width, 0); this.draw(this.blur, b);
      this.blur.uniforms.map.value = b.texture; this.blur.uniforms.px.value.set(0, 1 / a.height); this.draw(this.blur, a); from = a;
    });
    const u = this.last.uniforms; u.map.value = picture.texture; this.steps.forEach(([a], i) => { u["g" + i].value = a.texture; }); u.time.value = (time * 60) % 61; this.draw(this.last, null);
  }
}
