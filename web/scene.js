// The stadium, the lights and the camera. Sim x runs up the screen (-z here), sim y runs right (+x).
import * as THREE from "three";
import { Figure } from "./figures.js";
import { kit, strip } from "./uniform.js";
import { at, shape, stadium } from "./stadium.js";
import { Lens } from "./lens.js";
import { AIRS, falling, sky } from "./weather.js";
import { passes } from "./clubs.js";
import { S, HEAD, MAN, MID, WIDTH, NONE, OUTCOMES, Phase, Kind, Flow, Job } from "./sim.js";

function badge(text, fill, ink) {
  const c = document.createElement("canvas"); c.width = c.height = 96; const g = c.getContext("2d");
  g.fillStyle = fill; g.beginPath(); g.roundRect(10, 10, 76, 76, 18); g.fill(); g.lineWidth = 6; g.strokeStyle = ink; g.stroke();
  g.fillStyle = ink; g.font = "800 58px 'Barlow', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, 48, 52);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false })); s.scale.setScalar(1.55); s.renderOrder = 9; return s;
}

/** Which key throws to each receiver slot, 1 to 5. The page's controls use the same table. */
export const THROW_KEYS = [["5", 1], ["1", 2], ["4", 3], ["2", 4], ["3", 5]];

export class Stage {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, powerPreference: "high-performance" }); this.lens = new Lens(this.renderer);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; 
    const scene = (this.scene = new THREE.Scene()); scene.fog = new THREE.Fog("#c9d6d4", 140, 420);
    this.camera = new THREE.PerspectiveCamera(46, 1, 0.5, 420);
    this.fill = new THREE.HemisphereLight(); scene.add(this.fill);
    const sun = (this.sun = new THREE.DirectionalLight()); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025; sun.shadow.radius = 2;
    Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 10, far: 150 }); scene.add(sun, sun.target);
    // Soft dark spots where a man meets the ground, and at night the faint shadows the other light towers throw.
    const soft = document.createElement("canvas"); soft.width = soft.height = 64; const sg = soft.getContext("2d"), fade = sg.createRadialGradient(32, 32, 0, 32, 32, 32); [[0, 1], [0.35, 0.62], [0.7, 0.17], [1, 0]].forEach(([p, a]) => fade.addColorStop(p, `rgba(0,0,0,${a})`)); sg.fillStyle = fade; sg.fillRect(0, 0, 64, 64);
    const smudge = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), smudges = (n, opacity) => { const m = new THREE.InstancedMesh(smudge, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(soft), color: "#000", transparent: true, opacity, depthWrite: false }), n); m.frustumCulled = false; m.renderOrder = 1; scene.add(m); return m; };
    this.under = smudges(23, 0.62); this.cross = smudges(66, 0.3);
    this.figures = Array.from({ length: 22 }, () => { const f = new Figure(); scene.add(f.root); return f; });
    this.ball = new THREE.Group(); this.spin = new THREE.Mesh(shape("ball"), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 })); this.spin.castShadow = true; this.ball.add(this.spin); scene.add(this.ball);
    const strip = (color, w, y) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, w), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = y; scene.add(m); return m; };
    this.losLine = strip("#2d6cdf", 0.22, 0.02); this.firstLine = strip("#ffcf2e", 0.26, 0.025);
    const ring = (color, a, b) => { const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 36), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.04; scene.add(m); return m; };
    this.me = ring("#ffffff", 0.66, 0.9); this.spot = ring("#ffcf2e", 0.75, 1.05);
    // A bright arrow over the person's man, so they never lose him in a crowd.
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.62, 4), new THREE.MeshBasicMaterial({ color: "#ffe23d", depthTest: false, transparent: true, toneMapped: false })); this.arrow.rotation.x = Math.PI; this.arrow.renderOrder = 8; scene.add(this.arrow);
    this.tags = THROW_KEYS.map(([key, slot]) => { const s = badge(key, "#fffdf4", "#14181d"); s.slot = slot; scene.add(s); return s; });
    this.routes = new THREE.Group(); scene.add(this.routes);
    this.aimLine = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 26), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.55, depthWrite: false })); this.aimLine.geometry.translate(0, 13, 0); this.aimLine.rotation.order = "YXZ"; scene.add(this.aimLine);
    this.focus = new THREE.Vector3(); this.eye = new THREE.Vector3(0, 30, 40); this.look = new THREE.Vector3(); this.tilt = new THREE.Vector3(); this.high = false; this.turn = 1; this.cheer = 0; this.time = 0;
    this.p = new THREE.Vector3(); this.q = new THREE.Vector3();
  }

  /** `air` picks the hour and the weather from AIRS. */
  setClubs(home, away, rosters, air = 0) {
    const a = (this.air = AIRS[air] ?? AIRS[0]);
    if (this.place) { this.scene.remove(this.place.group); this.place.dispose(); this.kits.forEach(strip); }
    this.place = stadium(home, away, a); this.scene.add(this.place.group);
    if (this.weather) { this.scene.remove(this.weather); this.weather.geometry.dispose(); this.weather.material.dispose(); }
    this.weather = falling(a); if (this.weather) this.scene.add(this.weather);
    this.sun.color.set(a.sun[0]); this.sun.intensity = a.sun[1]; this.fill.color.set(a.fill[0]); this.fill.groundColor.set(a.fill[1]); this.fill.intensity = a.fill[2];
    this.scene.fog.color.set(a.fog[0]); this.scene.fog.near = a.fog[1]; this.scene.fog.far = a.fog[2]; this.renderer.toneMappingExposure = a.exposure; this.lens.suit(a); this.cross.visible = !!a.night;
    this.scene.background?.dispose(); this.scene.background = sky(a); this.reflect(a);
    this.kits = [kit(home, true), kit(away, false)]; this.rosters = rosters;
    for (const f of this.figures) f.key = null;
  }

  /** Photographs the empty stadium from midfield, so helmets and visors reflect the real place. */
  reflect(air) {
    const things = this.scene.children.filter((o) => o !== this.place.group && !o.isLight && o.visible); for (const o of things) o.visible = false;
    this.scene.environment = null; this.shot?.dispose(); this.sun.castShadow = false; const pm = new THREE.PMREMGenerator(this.renderer);
    this.shot = pm.fromScene(this.scene, 0, 0.5, 500, { position: new THREE.Vector3(0, 2, 0) }); pm.dispose(); this.scene.environment = this.shot.texture; this.scene.environmentIntensity = air.ambient;
    this.sun.castShadow = true; for (const o of things) o.visible = true;
  }

  /** Lays the soft spots under everybody. */
  ground() {
    const m = (this.spotAt ??= new THREE.Matrix4()), q = (this.spotTurn ??= new THREE.Quaternion()), up = (this.up ??= new THREE.Vector3(0, 1, 0)), size = this.q;
    this.figures.forEach((f, i) => {
      const p = f.root.position, flat = f.wasDown || f.lying;
      this.under.setMatrixAt(i, m.compose(this.p.set(p.x, 0.022, p.z), q.setFromAxisAngle(up, f.root.rotation.y), size.set(flat ? 1.5 : 1.15, 1, flat ? 2.3 : 1.15)));
      if (this.air.night) [[1, -1], [-1, 1], [1, 1]].forEach(([sx, sz], k) => {
        // The towers stand past the corners, so each shadow points straight away from one.
        const dx = p.x - sx * 66 * this.turn, dz = p.z - sz * 74 * this.turn, n = Math.hypot(dx, dz), long = flat ? 1.6 : 1.1 + n * 0.028;
        this.cross.setMatrixAt(i * 3 + k, m.compose(this.p.set(p.x + (dx / n) * long * 0.42, 0.018 + k * 0.001, p.z + (dz / n) * long * 0.42), q.setFromAxisAngle(up, Math.atan2(dx, dz)), size.set(0.95, 1, long)));
      });
    });
    const b = this.ball.position; this.under.setMatrixAt(22, m.compose(this.p.set(b.x, 0.024, b.z), q.identity(), size.setScalar(0.5 + Math.min(1, b.y * 0.1))));
    this.under.instanceMatrix.needsUpdate = this.cross.instanceMatrix.needsUpdate = true;
  }

  /** Puts the finished picture on the screen. */
  draw() { this.weather?.move(this.time, this.camera, this.renderer.domElement.height); this.ground(); this.lens.render(this.scene, this.camera, this.time); }

  resize(w, h) { this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.fov = w / h < 1 ? 62 : 48; this.camera.updateProjectionMatrix(); }

  /** Draws a play's routes on the grass before the snap. */
  showRoutes(diagram, v) {
    this.routes.traverse((o) => { o.geometry?.dispose(); }); this.routes.clear();
    if (!diagram) return;
    const mat = (this.routeMat ??= new THREE.MeshBasicMaterial({ color: "#fff6d8", transparent: true, opacity: 0.8, depthWrite: false }));
    const seg = (a, b) => {
      const n = a.distanceTo(b); if (n < 0.3) return;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.2, n), mat); m.position.copy(a).lerp(b, 0.5); m.position.y = 0.05;
      m.rotation.set(-Math.PI / 2, 0, Math.atan2(-(b.x - a.x), -(b.z - a.z))); this.routes.add(m);
    };
    for (const d of diagram.men) if (d.job === Job.Route) {
      const pt = (u, r) => at(Math.min(119, v[S.los] + u), Math.max(1, Math.min(WIDTH - 1, v[S.spotY] + r)), 0.05);
      const a = pt(d.up, d.right), b = pt(...d.a), c = pt(...d.b); if (b.distanceTo(c) > 24) c.sub(b).setLength(24).add(b);
      seg(a, b); seg(b, c);
      const tip = new THREE.Mesh(new THREE.CircleGeometry(0.4, 14), mat); tip.rotation.x = -Math.PI / 2; tip.position.copy(c); this.routes.add(tip);
    }
  }

  snapCamera() { this.cut = true; }

  /** Between plays: if the men are walking back, the camera glides back with them. If they're somewhere new, the picture dissolves. */
  regroup(was, v) {
    let far = 0; for (let i = 0; i < 22; i++) { const b = HEAD + i * MAN; far = Math.max(far, Math.abs(v[b] - was[b]), Math.abs(v[b + 1] - was[b + 1])); }
    if (far < 3) return;
    this.dissolve(); this.snapCamera(); for (const f of this.figures) { f.stop(); f.fresh = true; f.lying = false; }
  }

  /** Lays the last picture over the view and fades it out. */
  dissolve() {
    const from = this.renderer.domElement, veil = this.veil ??= document.getElementById("veil"); this.draw();
    veil.width = from.width; veil.height = from.height; veil.getContext("2d").drawImage(from, 0, 0);
    veil.getAnimations().forEach((a) => a.cancel()); veil.hidden = false;
    veil.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 650, easing: "ease-in-out" }).onfinish = () => { veil.hidden = true; };
  }

  render(dt, was, v, mix) {
    this.time += dt;
    const lerp = (i) => was[i] + (v[i] - was[i]) * mix, phase = v[S.phase], live = phase === Phase.Live, flow = v[S.flow], human = v[S.human];
    const holder = v[S.holder], poss = v[S.poss], jumped = Math.abs(v[HEAD] - was[HEAD]) > 3 || Math.abs(v[HEAD + 40] - was[HEAD + 40]) > 3;
    if (jumped) mix = 1;
    if (jumped) for (const f of this.figures) { f.stop(); f.fresh = true; f.lying = false; }
    for (let i = 0; i < 22; i++) {
      const b = HEAD + i * MAN, f = this.figures[i], side = i < 11 ? 0 : 1, slot = i % 11;
      f.dress(this.kits[side], this.rosters[side][side === poss ? "offense" : "defense"][slot], slot, side === poss);
      at(lerp(b), lerp(b + 1), 0, f.root.position);
    }
    this.moments(was, v, live);
    for (let i = 0; i < 22; i++) this.act(i, dt, was, v, jumped);
    this.placeBall(lerp, v, live, flow, holder);
    const scrim = v[S.kind] !== Kind.Kickoff && phase !== Phase.Final;
    this.losLine.visible = scrim; this.firstLine.visible = scrim && !v[S.trying] && v[S.first] > 10.5 && v[S.first] < 109.5 && v[S.kind] === Kind.Scrimmage;
    this.losLine.position.z = 60 - v[S.los]; this.firstLine.position.z = 60 - v[S.first];
    const c = v[S.controlled];
    this.me.visible = c !== NONE && human !== NONE && phase !== Phase.Dead && phase !== Phase.Final;
    if (this.me.visible) { this.me.position.x = this.figures[c].root.position.x; this.me.position.z = this.figures[c].root.position.z; this.arrow.position.copy(this.me.position); this.arrow.position.y = 2.95 + Math.sin(this.time * 5) * 0.09; this.arrow.scale.setScalar(this.turn < 0 ? 1.25 : 0.9); }
    this.arrow.visible = this.me.visible && !(human === poss && phase === Phase.PreSnap);
    this.spot.visible = live && holder === NONE && v[S.kind] !== Kind.FieldGoal && v[S.tx] > -4;
    if (this.spot.visible) { at(v[S.tx], v[S.ty], 0.05, this.spot.position); this.spot.scale.setScalar(1.1 + Math.sin(this.time * 12) * 0.15); }
    const passing = passes(v[S.offCall]), choosing = human === poss && v[S.kind] === Kind.Scrimmage && passing && (phase === Phase.PreSnap || (live && flow === Flow.Pocket));
    for (const t of this.tags) {
      const i = poss * 11 + t.slot; t.visible = choosing && (phase === Phase.PreSnap ? true : v[HEAD + i * MAN + 7] === Job.Route);
      if (t.visible) { t.position.copy(this.figures[i].root.position); t.position.y = 3.5; }
    }
    this.routes.visible = phase === Phase.PreSnap;
    const kicking = phase === Phase.PreSnap && v[S.kind] !== Kind.Scrimmage && human === poss;
    this.aimLine.visible = kicking;
    if (kicking) {
      const fg = v[S.kind] === Kind.FieldGoal, x = v[S.los] - (fg ? 7 : v[S.kind] === Kind.Punt ? 14 : 0);
      at(x, v[S.spotY], 0.06, this.aimLine.position);
      this.aimLine.rotation.set(-Math.PI / 2, -(v[S.aim] + (fg ? Math.atan2(MID - v[S.spotY], 120 - x) : 0)), 0);
    }
    this.aimCamera(dt, v, live, flow, holder, human, poss);
    // The sun stays over the camera's shoulder, whichever way it looks.
    this.sun.target.position.set(0, 0, this.focus.z); this.sun.position.set(this.air.sun[2][0] * this.turn, this.air.sun[2][1], this.focus.z + this.air.sun[2][2] * this.turn);
    this.cheer = Math.max(0, this.cheer - dt * 0.28);
    this.place.joy(this.time, Math.min(1, this.cheer * 1.6));
    const left = Math.max(0, Math.ceil(v[S.clock])); this.place.score(v[S.score0], v[S.score1], `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`, ["1ST", "2ND", "3RD", "4TH"][v[S.quarter] - 1] ?? "OT");
    this.draw();
  }

  /** Watches for things that happen in an instant, and starts the move that shows each one. */
  moments(was, v, live) {
    const flow = v[S.flow], poss = v[S.poss], old = this.old ?? { flow, phase: v[S.phase], holder: NONE }, now = { flow, phase: v[S.phase], holder: v[S.holder] };
    this.old = now;
    if (now.phase < Phase.Live) {
      // Whoever is still on the ground gets up before he walks back.
      this.carrier = NONE;
      this.figures.forEach((f, i) => { const down = v[HEAD + i * MAN + 4] > 0; if (f.fresh) { f.stop(); f.lying = false; } else if (!down && f.lying) { f.play(f.lying); f.lying = false; } else if (old.phase >= Phase.Live && !f.lying && f.act?.hold) f.stop(); f.wasDown = down; f.burst = f.feat = 0; });
      return;
    }
    if (now.holder !== NONE) this.carrier = now.holder;
    if (live && flow === Flow.Air && old.flow === Flow.Pocket) this.figures[poss * 11].play("throw", { mask: v[HEAD + poss * 11 * MAN + 3] > 3 ? "upper" : "all" });
    if (live && flow === Flow.Kicked && old.flow !== Flow.Kicked) {
      let best = 0, near = 99; for (let i = poss * 11; i < poss * 11 + 11; i++) { const d = Math.hypot(v[HEAD + i * MAN] - v[S.bx], v[HEAD + i * MAN + 1] - v[S.by]); if (d < near) { near = d; best = i; } }
      this.figures[best].play("kick");
    }
    for (let i = 0; i < 22; i++) {
      const b = HEAD + i * MAN, f = this.figures[i], down = v[b + 4] > 0, burst = v[b + 6];
      if (burst < 0 && !(f.burst < 0)) { f.play("dive", { hold: true }); f.lying = "rise"; }
      if (burst > 0 && !(f.burst > 0)) f.play("juke");
      f.burst = burst;
      const feat = v[b + 9];
      if (feat && feat !== f.feat && feat < 3) f.play((feat === 1 ? "swim" : "rip") + (f.aside > 0 ? "R" : "L"), { mask: f.pace > 1.5 ? "upper" : "all" });
      if (feat === 4 && f.feat !== 4) f.play("shrug", { mask: "upper" });
      if (feat === 5 && f.feat !== 5 && !down && !(burst < 0)) f.play("whiff");
      f.feat = feat;
      if (down && !f.wasDown && feat === 3) { f.play("flattened", { hold: true }); f.lying = "situp"; }
      else if (down && !f.wasDown && f.act?.name !== "dive") {
        const carried = i === this.carrier, front = carried && (f.pace < 2 || this.hitFrom(i, v) > 0.2);
        const blown = feat === 6; f.play(blown ? "blown" : front ? "knocked" : carried ? "fall" : "tackle", { hold: true }); f.lying = front || blown ? "situp" : "rise";
      }
      if (!down && f.lying && !(burst < 0) && (f.wasDown || f.act?.name !== "dive")) { f.play(f.lying); f.lying = false; }
      f.wasDown = down;
    }
  }

  /** How squarely the nearest tackler met the man from in front: 1 is head on, -1 is from behind. */
  hitFrom(i, v) {
    const b = HEAD + i * MAN; let best = 0, near = 3;
    for (let j = i < 11 ? 11 : 0, end = j + 11; j < end; j++) { const c = HEAD + j * MAN, x = v[c] - v[b], y = v[c + 1] - v[b + 1], d = Math.hypot(x, y); if (d < near && d > 0.01) { near = d; best = (x * Math.cos(v[b + 2]) + y * Math.sin(v[b + 2])) / d; } }
    return best;
  }

  /** Turns and poses one man. */
  act(i, dt, was, v, jumped) {
    const b = HEAD + i * MAN, f = this.figures[i], side = i < 11 ? 0 : 1, slot = i % 11, poss = v[S.poss], offense = side === poss, phase = v[S.phase], live = phase === Phase.Live, flow = v[S.flow], job = v[b + 7];
    const vx = jumped ? 0 : (v[b] - was[b]) * 60, vy = jumped ? 0 : (v[b + 1] - was[b + 1]) * 60, speed = Math.hypot(vx, vy), up = poss ? Math.PI : 0, foe = v[b + 5] - 1, reach = foe < 0 ? 9 : Math.hypot(v[HEAD + foe * MAN] - v[b], v[HEAD + foe * MAN + 1] - v[b + 1]), locked = live && reach < 1.9 && !(v[b + 4] > 0), holds = v[S.holder] === i, prey = live ? v[b + 10] - 1 : -1;
    let hunters = 0; if (holds && live) for (let j = 0; j < 22; j++) if (v[HEAD + j * MAN + 10] === i + 1) hunters++;
    const line = offense ? slot > 5 : slot < 4, fg = v[S.kind] === Kind.FieldGoal, holding = fg && offense && slot === 1 && phase !== Phase.Dead;
    const guard = live && offense && job === Job.Block && (slot > 4 || slot === 1) && !locked && speed < 4.5 && ((flow === Flow.Pocket && passes(v[S.offCall]) && !fg && v[S.t] > 0.12) || fg);
    // He looks where he's going, unless his job says otherwise.
    let face = v[b + 2];
    const passer = live && holds && offense && slot === 0 && flow === Flow.Pocket;
    if (passer && (speed < 5.2 || vx * (poss ? -1 : 1) < -1)) face = up;
    else if (prey >= 0) { const c = HEAD + prey * MAN; face = Math.atan2(v[c + 1] - v[b + 1], v[c] - v[b]); }
    else if (locked) {
      const c = HEAD + foe * MAN; face = Math.atan2(v[c + 1] - v[b + 1], v[c] - v[b]);
      // The man being blocked keeps a shoulder turned toward the ball.
      if (side !== poss) { let to = Math.atan2(v[S.by] - v[b + 1], v[S.bx] - v[b]) - face; to = Math.atan2(Math.sin(to), Math.cos(to)); face += Math.max(-0.4, Math.min(0.4, to * 0.4)); }
    } else if (live && !offense && (flow === Flow.Pocket || flow === Flow.Air) && (job === Job.Zone || job === Job.Man) && speed < 5 && v[S.t] < 5) face = Math.atan2(v[S.by] - v[b + 1], v[S.bx] - v[b]);
    else if (guard) { const w = foe >= 0 ? foe : this.rusher(i, v), c = HEAD + w * MAN; face = w < 0 ? up : Math.atan2(v[c + 1] - v[b + 1], v[c] - v[b]); if (Math.cos(face - up) < 0.3) face = up; }
    else if (holding) face = Math.atan2(v[S.spotY] - v[b + 1], 0.001);
    let d = (-face - f.root.rotation.y) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
    if (!f.lying) f.root.rotation.y += jumped ? d : d * Math.min(1, dt * (prey >= 0 ? 18 : hunters ? 4 : 10));
    const turn = -f.root.rotation.y, cos = Math.cos(turn), sin = Math.sin(turn); f.pace = speed;
    const scrim = v[S.kind] !== Kind.Kickoff, joyful = phase === Phase.Dead && this.joyful(v) === side;
    const near = Math.hypot(v[b] - v[S.tx], v[b + 1] - v[S.ty]) < 2.6;
    let stand = "idle";
    if (holding) stand = "holder"; else if (guard) stand = "passset"; else
if (phase === Phase.PreSnap && scrim) stand = offense ? (slot === 8 ? "center" : slot > 5 ? "stance" : slot === 0 ? "await" : "ready") : slot < 4 ? "stance" : "ready";
    else if (live) stand = "ready"; else if (joyful && (i === v[S.star] || (slot + v[S.star]) % 3 !== 1)) stand = "celebrate";
    // How hard he's speeding up or cutting, as an angle to lean.
    const ax = jumped ? 0 : vx - (f.vx ?? vx), ay = jumped ? 0 : vy - (f.vy ?? vy); f.vx = vx; f.vy = vy;
    const bend = f.lying || locked || dt <= 0 ? 0 : 0.035 / Math.max(dt, 1 / 60), small = (q, most) => Math.max(-most, Math.min(most, q * bend));
    // Linemen come out of their stance low.
    const low = live && line && !guard && v[S.kind] === Kind.Scrimmage && !f.lying ? 0.42 * Math.max(0, 1 - v[S.t] / 0.7) : 0;
    f.aside = vx * sin - vy * cos;
    f.update(dt, {
      guard, hang: prey >= 0 && !f.act, wrapped: hunters > 0 && !f.act, drive: v[b + 8], gain: small(ax * cos + ay * sin, 0.2) + (locked ? 0 : low), cut: small(ax * sin - ay * cos, 0.34),
      ahead: vx * cos + vy * sin, aside: vx * sin - vy * cos, stand, block: locked && !f.act, pocket: passer, tuck: holds && live && !passer,
      reach: live && (flow === Flow.Air || flow === Flow.Kicked) && near && v[S.bz] < 5.5 && v[S.bvz] < 0 && !f.act,
    });
  }

  /** Which side has something to celebrate, if either does. */
  joyful(v) {
    const what = OUTCOMES[v[S.outcome]];
    if (what === "Touchdown" || what === "Interception" || what === "Fumble") return v[S.star] === NONE ? NONE : v[S.star] < 11 ? 0 : 1;
    if (what === "FieldGoalGood" || what === "TryGood") return v[S.poss];
    if (what === "Sack" || what === "Safety") return 1 - v[S.poss];
    return NONE;
  }

  placeBall(lerp, v, live, flow, holder) {
    const ball = this.ball, spin = this.spin; at(lerp(S.bx), lerp(S.by), Math.max(0.16, lerp(S.bz)), ball.position);
    const held = holder !== NONE && v[S.phase] >= Phase.Live;
    if (v[S.phase] === Phase.PreSnap) {
      // A field goal is already on the ground under the holder's hand, and a punter has the ball.
      if (v[S.kind] === Kind.FieldGoal) at(v[S.los] - (v[S.poss] ? -7 : 7), v[S.spotY], 0.2, ball.position);
      if (v[S.kind] === Kind.Punt) this.figures[v[S.poss] * 11].grip(true, ball.position);
    }
    // Bigger in the air, so it's easy to follow.
    const size = spin.scale.x + ((held ? 1 : live ? 1.4 : 1.1) - spin.scale.x) * 0.15; spin.scale.setScalar(size);
    if (held) {
      const f = this.figures[holder], both = live && flow === Flow.Pocket && holder % 11 === 0; f.grip(both, ball.position); ball.position.y = Math.max(0.16, ball.position.y);
      ball.rotation.set(both ? 0.5 : -0.25, f.root.rotation.y + (both ? 0.9 : 0.25), 0, "YXZ"); spin.rotation.set(0, 0, 0);
    } else if (live) {
      ball.lookAt(this.p.copy(ball.position).add(this.q.set(v[S.bvy], v[S.bvz], -v[S.bvx])));
      if (flow === Flow.Air) spin.rotation.set(0, 0, this.time * 34); else spin.rotation.set(this.time * 13, 0, 0);
    } else { ball.rotation.set(v[S.phase] === Phase.PreSnap && (v[S.kind] === Kind.FieldGoal || v[S.kind] === Kind.Kickoff) ? Math.PI / 2 : 0, 0, 0); spin.rotation.set(0, 0, 0); }
  }

  /** The nearest rusher nobody else has, for a blocker who is still waiting for one. */
  rusher(i, v) {
    const b = HEAD + i * MAN; let best = -1, near = 5;
    for (let j = i < 11 ? 11 : 0, end = j + 11; j < end; j++) { const c = HEAD + j * MAN, d = Math.hypot(v[c] - v[b], (v[c + 1] - v[b + 1]) * 1.4); if (v[c + 7] === Job.Rush && !v[c + 5] && d < near) { near = d; best = j; } }
    return best;
  }

  /** Stands behind the offense, whoever has the ball. On a kickoff or a punt it looks up the field from the person's end. */
  aimCamera(dt, v, live, flow, holder, human, poss) {
    const kind = v[S.kind], kick = kind !== Kind.Scrimmage, fg = kind === Kind.FieldGoal, phase = v[S.phase];
    // It only changes ends between plays, never while one is going on.
    if (phase < Phase.Live) { const turn = poss === 1 && (!kick || fg) ? -1 : 1; if (turn !== this.turn) { if (!this.cut) this.dissolve(); this.turn = turn; this.cut = true; } }
    const turn = this.turn, defending = human !== NONE && human !== poss;
    let fx = v[S.bx], fy = v[S.by], back = 21, up = 11, ahead = 9;
    let sway = 0.82;
    // Before the snap and in the pocket, stay central and back enough to see every receiver.
    if (!kick && (!live || flow === Flow.Pocket)) { sway = 0.42; back += 5; up += 1.4; }
    if (!live && !kick) { fx = v[S.los]; fy = v[S.spotY]; }
    if (live && flow === Flow.Run) { back = 11.6; up = 6.7; ahead = 6; }
    if (live && flow === Flow.Air) { fx += 3 * turn; back += 2; up += 2; }
    // On defense, a little higher and wider, so the person can see their man behind the line.
    if (defending && !kick) { up += 2; back += 2; ahead += 2; }
    if (kick && !fg && live && flow === Flow.Kicked) { back = 22; up = 15; ahead = 4; }
    if (kick && !live && !fg) { back = 14; up = 7; ahead = 14; }
    if (fg) { back = live ? 16 : 21; up = live ? 7.5 : 9; ahead = 22; }
    // When the ball is coming at the camera, back off and look nearer, so he doesn't run out of the picture.
    const running = (live && flow === Flow.Run) || phase === Phase.Dead, side = holder === NONE ? poss : holder > 10 ? 1 : 0;
    if (running && !fg && (side ? -1 : 1) !== turn) { back = 18; up = 11; ahead = 1; }
    // After the whistle, move in for a closer look.
    if (phase === Phase.Dead) { fx = v[S.bx]; if (!fg && !kick) { back = 11.5; up = 5; ahead = 2.5; } }
    if (fg) fx = turn > 0 ? Math.min(fx, 100) : Math.max(fx, 20);
    // Keep the person's man in the picture while he chases the play.
    const me = v[S.controlled];
    if (live && defending && me !== NONE && !fg && flow !== Flow.Kicked) {
      const b = HEAD + me * MAN, dx = Math.max(-9, Math.min(9, v[b] - fx)), dy = Math.max(-12, Math.min(12, v[b + 1] - fy));
      fx += dx * 0.3; fy += dy * 0.35; back += Math.min(5, Math.hypot(dx, dy) * 0.4); up += Math.min(2.5, Math.hypot(dx, dy) * 0.2);
    }
    if (this.high) { up *= 2.1; back *= 1.25; ahead -= 3; }
    if (this.camera.aspect < 1) { back *= 1.25; up *= 1.2; }
    const cut = this.cut; this.cut = false;
    // Springs, so it eases into a move as well as out of one. Slower between plays.
    const calm = phase === Phase.Dead ? 0.34 : live ? 0.2 : 0.7;
    this.calm = cut ? calm : (this.calm ?? calm) + (calm - (this.calm ?? calm)) * Math.min(1, dt * 4);
    this.ease(this.focus, at(fx, MID + (fy - MID) * sway, 0, this.p), "focus", this.calm, dt, cut);
    this.q.copy(this.focus); this.q.y = up; this.q.z = Math.max(-75, Math.min(75, this.q.z + back * turn)); this.q.x *= 0.92;
    this.ease(this.eye, this.q, "eye", this.calm * 0.85, dt, cut);
    // Where it looks, measured from the focus: how far past it, and how high.
    this.p.set(0, fg && live ? Math.min(v[S.bz] * 0.6, 6) : 0.8, -ahead * turn);
    this.ease(this.tilt, this.p, "tilt", this.calm * 1.1, dt, cut); this.look.copy(this.focus).add(this.tilt);
    this.camera.position.copy(this.eye); this.camera.lookAt(this.look);
    this.place.near.visible = this.eye.z < 59; this.place.far.visible = this.eye.z > -59;
  }

  /** Moves `point` toward `goal` on a critically damped spring that takes about `time` seconds. */
  ease(point, goal, name, time, dt, cut) {
    const speed = (this.speeds ??= {})[name] ??= new THREE.Vector3();
    if (cut) { point.copy(goal); speed.set(0, 0, 0); return; }
    const w = 2 / time, x = w * dt, k = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    for (const a of ["x", "y", "z"]) { const off = point[a] - goal[a], t = (speed[a] + w * off) * dt; speed[a] = (speed[a] - w * t) * k; point[a] = goal[a] + (off + t) * k; }
  }

  /** Draws fewer pixels on a computer that can't keep up, and never goes back and forth about it. */
  pace(dt) {
    if (dt <= 0) return;
    this.lag = (this.lag ?? 0.016) * 0.98 + dt * 0.02; this.since = (this.since ?? 0) + dt;
    if (this.since < 3 || this.lag < 0.024) return;
    const now = this.renderer.getPixelRatio(); this.since = 0; this.lag = 0.016;
    if (now > 1) this.renderer.setPixelRatio(Math.max(1, now * 0.8));
    else if (this.sun.shadow.mapSize.x > 2048) { this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    else if (this.lens.on) this.lens.on = false;
    else if (now > 0.75) this.renderer.setPixelRatio(0.75);
    // Once is enough: a slow machine still gets a crowd.
    else if (!this.place.thinned) { this.place.thinned = true; this.place.thin(); }
  }

  /** A slow circle around midfield, behind the menu. */
  orbit(dt, v) {
    this.time += dt; const a = this.time * 0.06 + 0.7; this.place.near.visible = this.place.far.visible = true;
    this.focus.set(0, 0, 0); this.eye.set(Math.sin(a) * 30, 12, Math.cos(a) * 44);
    this.camera.position.copy(this.eye); this.camera.lookAt(0, 2, 0);
    this.sun.target.position.set(0, 0, 0); this.sun.position.fromArray(this.air.sun[2]); this.place.joy(this.time, 0);
    for (const o of [this.me, this.arrow, this.spot, this.aimLine, this.losLine, this.firstLine, ...this.tags]) o.visible = false;
    this.draw();
  }
}
