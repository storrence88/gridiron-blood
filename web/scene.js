// The stadium, the lights and the camera. Sim x runs up the screen (-z here), sim y runs right (+x).
import * as THREE from "three";
import { Figure, kit, makeBall } from "./figures.js";
import { S, HEAD, MAN, MID, WIDTH, NONE, Phase, Kind, Flow, Job } from "./sim.js";

export const at = (x, y, h = 0, v = new THREE.Vector3()) => v.set(y - MID, h, 60 - x);

function fieldTexture(home, away) {
  const k = 16, W = 60 * k, H = 128 * k; // 60 yards across, 128 long, so the borders fit
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"), X = (y) => (y + (60 - WIDTH) / 2) * k, Y = (x) => (124 - x) * k;
  g.fillStyle = "#2c5f33"; g.fillRect(0, 0, W, H);
  for (let x = 10; x < 110; x += 5) { g.fillStyle = (x / 5) % 2 ? "#3a7340" : "#427d46"; g.fillRect(X(0), Y(x + 5), WIDTH * k, 5 * k); }
  const end = (from, club, flip) => {
    g.fillStyle = club.main; g.fillRect(X(0), Y(from + 10), WIDTH * k, 10 * k);
    g.save(); g.translate(X(MID), Y(from + 5)); if (flip) g.rotate(Math.PI);
    g.font = `900 ${6.6 * k}px 'Big Shoulders Display', Impact, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = club.trim; g.fillText(club.name.toUpperCase(), 0, 0.4 * k, 48 * k); g.restore();
  };
  end(0, home, false); end(110, away, false);
  // Grain, so the grass isn't flat color.
  for (let i = 0; i < 26000; i++) { g.fillStyle = i % 2 ? "rgba(255,255,255,.035)" : "rgba(0,0,0,.05)"; g.fillRect(Math.random() * W, Math.random() * H, 2, 5); }
  g.fillStyle = "#f3f5ef";
  g.fillRect(X(-2), Y(122), (WIDTH + 4) * k, 2 * k); g.fillRect(X(-2), Y(0), (WIDTH + 4) * k, 2 * k);
  g.fillRect(X(-2), Y(122), 2 * k, 124 * k); g.fillRect(X(WIDTH), Y(122), 2 * k, 124 * k);
  for (let x = 10; x <= 110; x += 5) g.fillRect(X(0), Y(x) - (x % 100 === 10 ? 3 : 1.5), WIDTH * k, x % 100 === 10 ? 6 : 3);
  for (let x = 11; x < 110; x++) for (const y of [0.4, 23.2, 29.45, WIDTH - 1.1]) g.fillRect(X(y), Y(x) - 1, 0.7 * k, 2);
  g.font = `800 ${3.6 * k}px 'Big Shoulders Display', Impact, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  for (let x = 20; x <= 100; x += 10) {
    const n = String(x <= 60 ? x - 10 : 110 - x);
    for (const [y, turn] of [[9, Math.PI / 2], [WIDTH - 9, -Math.PI / 2]]) { g.save(); g.translate(X(y), Y(x)); g.rotate(turn); g.fillText(n[0], -1.5 * k, 0); g.fillText(n[1], 1.5 * k, 0); g.restore(); }
  }
  g.save(); g.translate(X(MID), Y(60)); g.globalAlpha = 0.9; g.fillStyle = home.main; g.beginPath(); g.arc(0, 0, 5.4 * k, 0, 7); g.fill();
  g.lineWidth = 0.5 * k; g.strokeStyle = home.trim; g.stroke(); g.fillStyle = home.trim; g.font = `900 ${5 * k}px 'Big Shoulders Display', Impact, sans-serif`; g.fillText(home.tag, 0, 0.3 * k); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function stadium(scene, home, away) {
  const group = new THREE.Group(); scene.add(group);
  const field = new THREE.Mesh(new THREE.PlaneGeometry(60, 128), new THREE.MeshStandardMaterial({ map: fieldTexture(home, away), roughness: 0.95 }));
  field.rotation.x = -Math.PI / 2; field.receiveShadow = true; group.add(field);
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: "#5d6b58", roughness: 1 }));
  apron.rotation.x = -Math.PI / 2; apron.position.y = -0.06; apron.receiveShadow = true; group.add(apron);
  // Two decks around the field, and a crowd sitting in them.
  const steel = new THREE.MeshStandardMaterial({ color: "#8b9299", roughness: 0.9 }), wall = new THREE.MeshStandardMaterial({ color: home.main, roughness: 0.8 });
  const seats = [], rows = 15;
  const side = (len, off, turn, gap) => {
    const s = new THREE.Group(); s.rotation.y = turn; group.add(s);
    const board = new THREE.Mesh(new THREE.BoxGeometry(len, 1.5, 0.4), wall); board.position.set(0, 0.75, -off); s.add(board);
    for (const [deck, base, back] of [[0, 1.4, 0], [1, 13.5, 13]]) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(len + deck * 14, 0.5, 19), steel);
      slab.position.set(0, base + 4.6, -off - 8.6 - back); slab.rotation.x = Math.atan2(9.8, 15.5); s.add(slab);
      for (let r = 0; r < rows; r++) for (let x = -len / 2 + 1; x < len / 2 - 1; x += 1.15) {
        if (Math.random() < 0.13 || Math.abs((x + 200) % gap) < 1.1) continue;
        const p = new THREE.Vector3(x + Math.random() * 0.3, base + 0.75 + r * 0.66, -off - 1.4 - back - r * 1.04).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
        seats.push(p);
      }
    }
  };
  side(118, 40, Math.PI / 2, 17); side(118, 40, -Math.PI / 2, 17); side(66, 76, 0, 15); side(66, 76, Math.PI, 15);
  const crowd = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.95, 0.5), new THREE.MeshLambertMaterial(), seats.length);
  const m = new THREE.Matrix4(), col = new THREE.Color(), coats = [home.main, home.main, home.trim, home.main, "#e8e4da", "#3a4250", "#b8bcc0", away.main, "#93583c"];
  seats.forEach((p, i) => { crowd.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)); crowd.setColorAt(i, col.set(coats[Math.floor(Math.random() * coats.length)]).multiplyScalar(0.75 + Math.random() * 0.4)); });
  group.add(crowd);
  // Uprights at each end.
  const gold = new THREE.MeshStandardMaterial({ color: "#f2c230", roughness: 0.4 });
  for (const x of [0, 120]) {
    const g = new THREE.Group(), bar = (r, h, px, py, pz, rz = 0, rx = 0) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), gold); o.position.set(px, py, pz); o.rotation.set(rx, 0, rz); o.castShadow = true; g.add(o); };
    const out = x ? -1 : 1;
    bar(0.17, 3.4, 0, 1.7, out * 2); bar(0.13, 2.1, 0, 3.36, out, 0, Math.PI / 2); bar(0.12, 6.16, 0, 3.33, 0, Math.PI / 2); bar(0.09, 10, -3.08, 8.33, 0); bar(0.09, 10, 3.08, 8.33, 0);
    at(x, MID, 0, g.position); group.add(g);
    for (const y of [0, WIDTH]) for (const px of [x, x ? 110 : 10]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.2, 0.22), new THREE.MeshStandardMaterial({ color: "#f07b22" })); at(px, y, 0.6, p.position); p.castShadow = true; group.add(p); }
  }
  return { group, crowd, seats };
}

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
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.12;
    const scene = (this.scene = new THREE.Scene()); scene.background = new THREE.Color("#a9c9dd"); scene.fog = new THREE.Fog("#b9d0dc", 120, 260);
    this.camera = new THREE.PerspectiveCamera(46, 1, 0.5, 420);
    scene.add(new THREE.HemisphereLight("#dcebf5", "#5c7045", 1.5));
    const sun = (this.sun = new THREE.DirectionalLight("#ffe3b8", 3.1)); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 10, far: 150 }); scene.add(sun, sun.target);
    this.figures = Array.from({ length: 22 }, () => { const f = new Figure(); scene.add(f.root); return f; });
    this.ball = makeBall(); scene.add(this.ball);
    const strip = (color, w, y) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, w), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = y; scene.add(m); return m; };
    this.losLine = strip("#2d6cdf", 0.22, 0.02); this.firstLine = strip("#ffcf2e", 0.26, 0.025);
    const ring = (color, a, b) => { const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 36), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.04; scene.add(m); return m; };
    this.me = ring("#ffffff", 0.66, 0.9); this.spot = ring("#ffcf2e", 0.75, 1.05);
    this.tags = THROW_KEYS.map(([key, slot]) => { const s = badge(key, "#fffdf4", "#14181d"); s.slot = slot; scene.add(s); return s; });
    this.routes = new THREE.Group(); scene.add(this.routes);
    this.aimLine = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 26), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.55, depthWrite: false })); this.aimLine.geometry.translate(0, 13, 0); this.aimLine.rotation.order = "YXZ"; scene.add(this.aimLine);
    this.focus = new THREE.Vector3(); this.eye = new THREE.Vector3(0, 30, 40); this.look = new THREE.Vector3(); this.high = false; this.cheer = 0; this.time = 0;
    this.p = new THREE.Vector3(); this.q = new THREE.Vector3();
  }

  setClubs(home, away, rosters) {
    if (this.place) { this.scene.remove(this.place.group); this.place.group.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); }); }
    this.place = stadium(this.scene, home, away);
    this.kits = [kit(home, true), kit(away, false)]; this.rosters = rosters;
    for (const f of this.figures) f.key = null;
  }

  resize(w, h) { this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.fov = w / h < 1 ? 62 : 46; this.camera.updateProjectionMatrix(); }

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

  render(dt, was, v, mix) {
    this.time += dt;
    const lerp = (i) => was[i] + (v[i] - was[i]) * mix, phase = v[S.phase], live = phase === Phase.Live, flow = v[S.flow], human = v[S.human];
    const holder = v[S.holder], poss = v[S.poss], jumped = Math.abs(v[HEAD] - was[HEAD]) > 3 || Math.abs(v[HEAD + 40] - was[HEAD + 40]) > 3;
    if (jumped) mix = 1;
    for (let i = 0; i < 22; i++) {
      const b = HEAD + i * MAN, f = this.figures[i], side = i < 11 ? 0 : 1, slot = i % 11, offense = side === poss;
      f.dress(this.kits[side], this.rosters[side][offense ? "offense" : "defense"][slot], slot, offense);
      at(lerp(b), lerp(b + 1), 0, f.root.position);
      let turn = -v[b + 2]; const now = f.root.rotation.y; let d = (turn - now) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
      f.root.rotation.y = jumped ? turn : now + d * Math.min(1, dt * 12);
      const set = phase === Phase.PreSnap && v[b + 3] < 0.6 && v[S.kind] !== Kind.Kickoff, near = Math.hypot(v[b] - v[S.tx], v[b + 1] - v[S.ty]) < 3.2;
      f.update(dt, {
        speed: v[b + 3], down: v[b + 4] > 0 && phase !== Phase.PreSnap, lock: v[b + 5] > 0, dive: v[b + 6] > 0 && live && false, ball: holder === i && !(slot === 0 && flow === Flow.Pocket),
        crouch: set && (offense ? slot > 5 : slot < 4), reach: live && (flow === Flow.Air || flow === Flow.Kicked) && near && v[S.bz] < 5 && v[S.bvz] < 0, cock: live && slot === 0 && offense && holder === i && flow === Flow.Pocket && v[S.offCall] > 5 && v[S.offCall] < 13,
      });
    }
    // Ball: point it where it's going, and spin a pass.
    const ball = this.ball; at(lerp(S.bx), lerp(S.by), Math.max(0.16, lerp(S.bz)), ball.position);
    if (holder !== NONE && live) { const f = this.figures[holder]; ball.position.x += Math.cos(f.root.rotation.y) * 0.3; ball.position.z -= Math.sin(f.root.rotation.y) * 0.3; }
    if (live && holder === NONE) {
      ball.lookAt(this.p.copy(ball.position).add(this.q.set(v[S.bvy], v[S.bvz], -v[S.bvx])));
      if (flow === Flow.Air) ball.spin.rotation.set(0, 0, this.time * 22); else ball.spin.rotation.set(this.time * 13, 0, 0);
    } else if (holder !== NONE) { ball.rotation.y = this.figures[holder].root.rotation.y; ball.spin.rotation.set(0.5, 0, 0); }
    const scrim = v[S.kind] !== Kind.Kickoff && phase !== Phase.Final;
    this.losLine.visible = scrim; this.firstLine.visible = scrim && !v[S.trying] && v[S.first] > 10.5 && v[S.first] < 109.5 && v[S.kind] === Kind.Scrimmage;
    this.losLine.position.z = 60 - v[S.los]; this.firstLine.position.z = 60 - v[S.first];
    const c = v[S.controlled];
    this.me.visible = c !== NONE && human !== NONE && phase !== Phase.Dead && phase !== Phase.Final;
    if (this.me.visible) { this.me.position.x = this.figures[c].root.position.x; this.me.position.z = this.figures[c].root.position.z; }
    this.spot.visible = live && holder === NONE && v[S.kind] !== Kind.FieldGoal && v[S.tx] > -4;
    if (this.spot.visible) { at(v[S.tx], v[S.ty], 0.05, this.spot.position); this.spot.scale.setScalar(1.1 + Math.sin(this.time * 12) * 0.15); }
    const passing = v[S.offCall] > 5 && v[S.offCall] < 13, choosing = human === poss && v[S.kind] === Kind.Scrimmage && passing && (phase === Phase.PreSnap || (live && flow === Flow.Pocket));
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
    this.sun.target.position.set(0, 0, this.focus.z); this.sun.position.set(-46, 62, this.focus.z + 34);
    this.cheer = Math.max(0, this.cheer - dt * 0.35);
    this.place.crowd.position.y = Math.abs(Math.sin(this.time * 9)) * 0.22 * this.cheer;
    this.renderer.render(this.scene, this.camera);
  }

  aimCamera(dt, v, live, flow, holder, human, poss) {
    const kick = v[S.kind] !== Kind.Scrimmage, fg = v[S.kind] === Kind.FieldGoal, watching = human === NONE, defending = !watching && human !== poss;
    let fx = v[S.bx], fy = v[S.by], back = 22.5, up = defending ? 16 : 14.5, ahead = defending ? 6 : 8;
    let sway = 0.82;
    // Before the snap and in the pocket, stay central and back enough to see every receiver.
    if (!kick && (!live || flow === Flow.Pocket)) { sway = 0.35; back += 3; up += 1.5; }
    if (!live && !kick) { fx = v[S.los]; fy = v[S.spotY]; }
    if (live && flow === Flow.Run) { back = 17; up = 12; ahead = 7; }
    if (live && flow === Flow.Air) { fx += 3; back += 2; up += 2; }
    if (kick && !fg && live && flow === Flow.Kicked) { back = 22; up = 15; ahead = 4; }
    if (kick && !live && !fg) { back = 17; up = 11; ahead = 14; }
    if (fg) { back = 15; up = 7.5; ahead = 22; if (poss === 1) { fx = v[S.los]; back = 26; up = 14; ahead = 6; } else fx = Math.min(fx, 104); }
    if (this.high) { up *= 1.75; back *= 1.15; ahead -= 2; }
    if (this.camera.aspect < 1) { back *= 1.25; up *= 1.2; }
    const cut = this.cut; this.cut = false;
    this.focus.lerp(at(fx, MID + (fy - MID) * sway, 0, this.p), cut ? 1 : 1 - Math.exp(-dt * (live ? 5 : 3)));
    this.q.copy(this.focus); this.q.y = up; this.q.z = Math.min(this.q.z + back, 73); this.q.x *= 0.92;
    this.eye.lerp(this.q, cut ? 1 : 1 - Math.exp(-dt * 6));
    this.look.copy(this.focus); this.look.y = fg && live ? Math.min(v[S.bz] * 0.6, 6) : 0.8; this.look.z -= ahead;
    this.camera.position.copy(this.eye); this.camera.lookAt(this.look);
  }

  /** A slow circle around midfield, behind the menu. */
  orbit(dt, v) {
    this.time += dt; const a = this.time * 0.06 + 0.7;
    this.focus.set(0, 0, 0); this.eye.set(Math.sin(a) * 30, 12, Math.cos(a) * 44);
    this.camera.position.copy(this.eye); this.camera.lookAt(0, 2, 0);
    this.sun.target.position.set(0, 0, 0); this.sun.position.set(-46, 62, 34);
    for (const o of [this.me, this.spot, this.aimLine, this.losLine, this.firstLine, ...this.tags]) o.visible = false;
    this.renderer.render(this.scene, this.camera);
  }
}
