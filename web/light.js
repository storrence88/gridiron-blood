// The sun, the floodlights, the haze in front of them, and the reflection in a wet field.
import * as THREE from "three";

// Two directional shadows mean one sun with two shadow pictures: a sharp one near the action and a wide one for the
// rest. With any other number, each light has its own.
const chunk = THREE.ShaderChunk, line = "directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]";
const at = chunk.lights_fragment_begin.indexOf(line); if (at < 0) throw new Error("three.js changed how it draws shadows");
const end = chunk.lights_fragment_begin.indexOf("\n", at), plain = chunk.lights_fragment_begin.slice(at, end);
const shade = (n) => `getShadow( directionalShadowMap[ ${n} ], directionalLightShadows[ ${n} ].shadowMapSize, directionalLightShadows[ ${n} ].shadowIntensity, directionalLightShadows[ ${n} ].shadowBias, directionalLightShadows[ ${n} ].shadowRadius, vDirectionalShadowCoord[ ${n} ] )`;
chunk.lights_fragment_begin = chunk.lights_fragment_begin.slice(0, at) + `#if NUM_DIR_LIGHT_SHADOWS == 2
      #if UNROLLED_LOOP_INDEX == 0
        if (receiveShadow) { vec2 rim = abs(vDirectionalShadowCoord[ 0 ].xy - 0.5); float wide = smoothstep(0.42, 0.49, max(rim.x, rim.y)); directLight.color *= mix(wide < 1.0 ? ${shade(0)} : 1.0, wide > 0.0 ? ${shade(1)} : 1.0, wide); }
      #endif
    #else
      ${plain}
    #endif` + chunk.lights_fragment_begin.slice(end);
// Twice the samples, so soft edges are smooth instead of speckled.
{ const s = chunk.shadowmap_pars_fragment, a = s.indexOf("shadow = (\n"), b = s.indexOf(") * 0.2;", a); if (a < 0 || b < 0) throw new Error("three.js changed how it softens shadows");
  chunk.shadowmap_pars_fragment = s.slice(0, a) + "shadow = 0.0; for (int k = 0; k < 10; k++) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( k, 10, phi ) * radius, shadowCoord.z ) ); shadow *= 0.1;" + s.slice(b + 8); }

const NEAR = 17, WIDE = 40, mixed = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);
const between = (a, b, t) => a + (b - a) * t;

export class Lights {
  constructor(scene) {
    this.scene = scene; this.fill = new THREE.HemisphereLight(); scene.add(this.fill);
    // The first is the sun or the brightest tower. The second only holds the sun's wide shadow. The rest are other towers.
    this.all = [0, 1, 2, 3].map(() => { const l = new THREE.DirectionalLight(); l.castShadow = true; l.shadow.normalBias = 0.022; l.shadow.bias = -0.0004; scene.add(l, l.target); return l; });
    this.late = 0; this.mode = "";
  }

  /** `towers` gives every floodlight its own shadow. `fine` is how many pixels across the best shadow picture is. */
  set(air, { towers, fine, levels }) {
    this.air = air; this.towers = towers && !!air.night; const two = !this.towers && levels > 1;
    const size = this.towers ? [fine, 2048, 2048, 2048] : [fine, fine >> 1], wide = this.towers ? [34, 34, 34, 34] : two ? [NEAR, WIDE] : [WIDE];
    this.all.forEach((l, i) => {
      l.visible = i < wide.length; if (!l.visible) return;
      const c = l.shadow.camera, w = wide[i]; Object.assign(c, { left: -w, right: w, top: w, bottom: -w, near: 10, far: 170 }); c.updateProjectionMatrix();
      if (l.shadow.mapSize.x !== size[i]) { l.shadow.mapSize.set(size[i], size[i]); l.shadow.map?.dispose(); l.shadow.map = null; }
      // Sunlight has a crisp edge. A bank of lamps throws a softer one.
      l.shadow.radius = ((air.night ? 0.055 : air.snow ? 0.22 : 0.035) * size[i]) / (2 * w);
    });
    this.hour(this.late);
  }

  /** `late` runs from 0 at kickoff to 1 at the final whistle. */
  hour(late) {
    this.late = late; const a = this.air, b = a.dusk ?? a, mix = (get) => between(get(a), get(b), late), n = this.all;
    this.way = a.sun[2].map((v, i) => between(v, b.sun[2][i], late));
    this.fill.color.copy(mixed(a.fill[0], b.fill[0], late)); this.fill.groundColor.copy(mixed(a.fill[1], b.fill[1], late)); this.fill.intensity = mix((q) => q.fill[2]);
    const sun = mixed(a.sun[0], b.sun[0], late), strength = mix((q) => q.sun[1]);
    n.forEach((l) => l.color.copy(sun)); n[0].intensity = strength * (this.towers ? 0.66 : 1);
    n[1].intensity = this.towers ? strength * 0.36 : 0; n[2].intensity = strength * 0.36; n[3].intensity = strength * 0.28;
    // With four real shadows there's less need for light from nowhere, which would only wash them out.
    if (this.towers) this.fill.intensity *= 0.4;
    this.lamps = mix((q) => q.lamps); this.exposure = mix((q) => q.exposure); this.fog = mixed(a.fog[0], b.fog[0], late); this.ambient = mix((q) => q.ambient) * (this.towers ? 0.7 : 1);
  }

  /** Keeps the shadows around the action. The main light stays over the camera's shoulder, whichever way it looks. */
  follow(focus, turn, ahead = 0) {
    const [x, y, z] = this.way, spots = this.towers ? [[x, y, z], [66, 66, 58], [-60, 66, -66], [62, 66, -70]] : [[x, y, z], [x, y, z]];
    this.all.forEach((l, i) => {
      if (!l.visible) return; const [px, py, pz] = spots[i], close = !this.towers && i === 0 && this.all[1].visible;
      // Moving in whole steps of a yard keeps the edges from crawling.
      const cx = close ? Math.round(focus.x) : 0, cz = Math.round(focus.z - (close ? ahead * turn : 0));
      l.target.position.set(cx, 0, cz); l.position.set(cx + px * turn, py, cz + pz * turn);
    });
  }
}

/** A glow around each bank of lamps, with a shaft of lit haze below it. Positions match art/stadium.py. */
export function haze(air) {
  const group = new THREE.Group(), c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d"), s = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  [[0, 1], [0.08, 0.62], [0.25, 0.2], [0.55, 0.055], [1, 0]].forEach(([p, a]) => s.addColorStop(p, `rgba(255,255,255,${a})`)); g.fillStyle = s; g.fillRect(0, 0, 128, 128);
  const map = new THREE.CanvasTexture(c), light = { value: 0 }, time = { value: 0 }, thick = air.wet ? 1.5 : air.snow ? 1.3 : 0.8, color = new THREE.Color("#dfe9ff");
  const glow = new THREE.SpriteMaterial({ map, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const beam = new THREE.ShaderMaterial({ uniforms: { light, time, color: { value: color } }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: "varying vec3 n, v; varying vec2 at; void main() { at = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); v = -p.xyz; n = normalMatrix * normal; gl_Position = projectionMatrix * p; }",
    fragmentShader: `uniform float light, time; uniform vec3 color; varying vec3 n, v; varying vec2 at;
      void main() { float face = abs(dot(normalize(n), normalize(v))), drift = 0.8 + 0.2 * sin(at.x * 25.0 + time * 0.35 + at.y * 7.0) * sin(at.y * 9.0 - time * 0.2); gl_FragColor = vec4(color * light * pow(face, 2.2) * pow(at.y, 2.4) * drift, 1.0); }` });
  const cone = new THREE.CylinderGeometry(3.6, 21, 62, 40, 1, true); cone.translate(0, -31, 0);
  const down = new THREE.Vector3(0, -1, 0), to = new THREE.Vector3();
  for (const x of [-66, 66]) for (const z of [-74, 74]) {
    const halo = new THREE.Sprite(glow); halo.position.set(x * 0.985, 44, z * 0.985); halo.scale.setScalar(44); group.add(halo);
    const shaft = new THREE.Mesh(cone, beam); shaft.position.set(x * 0.99, 44, z * 0.99); shaft.quaternion.setFromUnitVectors(down, to.set(-x * 0.72, -44, -z * 0.62).normalize()); shaft.renderOrder = 5; group.add(shaft);
  }
  // The row of lamps under each roof runs together into one long soft line.
  for (const x of [-43, 43]) for (let z = -42; z <= 42; z += 12) { const s = new THREE.Sprite(glow); s.position.set(x, 36.1, z); s.scale.set(17, 9, 1); group.add(s); }
  return { group, set(lamps, now) { const on = Math.min(1, lamps / 7); group.visible = on > 0.02; glow.opacity = 0.55 * on * Math.min(1.4, thick); light.value = 0.05 * on * thick; time.value = now; }, dispose() { map.dispose(); glow.dispose(); beam.dispose(); cone.dispose(); } };
}

/** What a flat wet field would show: the place upside down, drawn small, for the grass to blur and break up. */
export class Mirror {
  constructor() { this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.camera = new THREE.PerspectiveCamera(); this.matrix = new THREE.Matrix4(); this.look = new THREE.Vector3(); this.up = new THREE.Vector3(); }

  render(renderer, scene, camera, hidden) {
    const { x, y } = renderer.getDrawingBufferSize(new THREE.Vector2()), w = Math.max(2, x >> 2), h = Math.max(2, y >> 2), m = this.camera; if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    camera.updateMatrixWorld(); camera.getWorldDirection(this.look); this.up.setFromMatrixColumn(camera.matrixWorld, 1);
    m.position.set(camera.position.x, -camera.position.y, camera.position.z); m.up.set(-this.up.x, this.up.y, -this.up.z); this.look.y *= -1; m.lookAt(this.look.add(m.position)); m.near = camera.near; m.far = camera.far;
    m.updateMatrixWorld(); m.projectionMatrix.copy(camera.projectionMatrix); m.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    const seen = hidden.filter((o) => o.visible); for (const o of seen) o.visible = false;
    const auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(this.target); renderer.render(scene, m); renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = auto;
    for (const o of seen) o.visible = true;
  }
}
