// What happens to the picture after the scene is drawn: glow around bright lights, color and a soft edge.
import * as THREE from "three";

const quad = "varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const pass = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ uniforms, vertexShader: quad, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });

export class Lens {
  constructor(renderer) {
    this.renderer = renderer; this.on = true; this.size = new THREE.Vector2();
    this.scene = new THREE.Scene(); this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.card = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.card.frustumCulled = false; this.scene.add(this.card);
    const half = { type: THREE.HalfFloatType, depthBuffer: false };
    this.full = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.steps = [0, 1, 2, 3].map(() => [new THREE.WebGLRenderTarget(4, 4, half), new THREE.WebGLRenderTarget(4, 4, half)]);
    // Keeps only what is brighter than white, and averages four spots so small lamps don't flicker.
    this.pick = pass({ map: { value: null }, dot: { value: new THREE.Vector2() }, from: { value: 1 } }, `uniform sampler2D map; uniform vec2 dot; uniform float from; varying vec2 at;
      vec3 see(vec2 o) { vec3 c = min(texture2D(map, at + o * dot).rgb, vec3(24.0)); float l = max(c.r, max(c.g, c.b)); return c * smoothstep(from, from * 2.2, l) / (1.0 + l * 0.06); }
      void main() { gl_FragColor = vec4((see(vec2(-1.0, -1.0)) + see(vec2(1.0, -1.0)) + see(vec2(-1.0, 1.0)) + see(vec2(1.0, 1.0))) * 0.25, 1.0); }`);
    this.blur = pass({ map: { value: null }, dot: { value: new THREE.Vector2() } }, `uniform sampler2D map; uniform vec2 dot; varying vec2 at;
      void main() { vec3 c = texture2D(map, at).rgb * 0.227; c += (texture2D(map, at + dot * 1.385).rgb + texture2D(map, at - dot * 1.385).rgb) * 0.316; c += (texture2D(map, at + dot * 3.23).rgb + texture2D(map, at - dot * 3.23).rgb) * 0.07; gl_FragColor = vec4(c, 1.0); }`);
    this.last = pass({ map: { value: null }, g0: { value: null }, g1: { value: null }, g2: { value: null }, g3: { value: null }, glow: { value: 0.2 }, tint: { value: new THREE.Color("#fff") }, contrast: { value: 1.05 }, color: { value: 1.05 }, time: { value: 0 }, edge: { value: 0.2 } }, `
      uniform sampler2D map, g0, g1, g2, g3; uniform float glow, contrast, color, time, edge; uniform vec3 tint; varying vec2 at;
      void main() {
        gl_FragColor = vec4(texture2D(map, at).rgb, 1.0);
        gl_FragColor.rgb += (texture2D(g0, at).rgb * 0.5 + texture2D(g1, at).rgb * 0.45 + texture2D(g2, at).rgb * 0.4 + texture2D(g3, at).rgb * 0.35) * glow;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        vec3 c = gl_FragColor.rgb * tint; float l = dot(c, vec3(0.3, 0.59, 0.11));
        c = mix(vec3(l), c, color); c = mix(c, c * c * (3.0 - 2.0 * c), contrast - 1.0 + 0.1);
        vec2 o = at - 0.5; c *= 1.0 - edge * smoothstep(0.2, 0.62, dot(o, o) * 1.25);
        c += (fract(sin(dot(gl_FragCoord.xy + time, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
        gl_FragColor = vec4(c, 1.0);
      }`);
    this.last.toneMapped = true;
  }

  suit(air) { const u = this.last.uniforms; u.glow.value = air.bloom; u.tint.value.set(air.tint[0]).convertLinearToSRGB(); u.contrast.value = air.tint[1]; u.color.value = air.tint[2]; }

  draw(material, target) { this.card.material = material; this.renderer.setRenderTarget(target); this.renderer.render(this.scene, this.camera); }

  render(scene, camera, time) {
    const r = this.renderer;
    if (!this.on) { r.setRenderTarget(null); r.render(scene, camera); return; }
    const { x, y } = r.getDrawingBufferSize(this.size);
    if (this.full.width !== x || this.full.height !== y) { this.full.setSize(x, y); this.steps.forEach((s, i) => { for (const t of s) t.setSize(Math.max(2, x >> (i + 2)), Math.max(2, y >> (i + 2))); }); }
    r.setRenderTarget(this.full); r.render(scene, camera);
    let from = this.full;
    this.steps.forEach(([a, b], i) => {
      this.pick.uniforms.map.value = from.texture; this.pick.uniforms.dot.value.set(1 / from.width, 1 / from.height); this.pick.uniforms.from.value = i ? 0.0001 : 1.0; this.draw(this.pick, a);
      this.blur.uniforms.map.value = a.texture; this.blur.uniforms.dot.value.set(1 / a.width, 0); this.draw(this.blur, b);
      this.blur.uniforms.map.value = b.texture; this.blur.uniforms.dot.value.set(0, 1 / a.height); this.draw(this.blur, a); from = a;
    });
    const u = this.last.uniforms; u.map.value = this.full.texture; this.steps.forEach(([a], i) => { u["g" + i].value = a.texture; }); u.time.value = (time * 60) % 61; this.draw(this.last, null);
  }
}
