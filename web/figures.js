// The players and the ball, built from simple shapes and posed by hand.
import * as THREE from "three";

const SKIN = ["#f0c8a4", "#d9a074", "#b97a4e", "#8f5a36", "#6b4027", "#4d2d1c"];
const geo = {};
function shapes() {
  if (geo.torso) return geo;
  geo.torso = new THREE.CylinderGeometry(0.3, 0.21, 0.66, 10);
  geo.pads = new THREE.SphereGeometry(0.33, 12, 8);
  geo.hips = new THREE.SphereGeometry(0.235, 10, 8);
  geo.helmet = new THREE.SphereGeometry(0.19, 14, 10);
  geo.stripe = new THREE.TorusGeometry(0.187, 0.022, 5, 14, Math.PI);
  geo.mask = new THREE.TorusGeometry(0.115, 0.016, 5, 10, Math.PI);
  geo.face = new THREE.SphereGeometry(0.135, 8, 6);
  geo.arm = new THREE.CapsuleGeometry(0.075, 0.25, 3, 8); geo.arm.translate(0, -0.17, 0);
  geo.fore = new THREE.CapsuleGeometry(0.062, 0.24, 3, 8); geo.fore.translate(0, -0.15, 0);
  geo.thigh = new THREE.CapsuleGeometry(0.115, 0.3, 3, 8); geo.thigh.translate(0, -0.2, 0);
  geo.shin = new THREE.CapsuleGeometry(0.08, 0.32, 3, 8); geo.shin.translate(0, -0.2, 0);
  geo.shoe = new THREE.BoxGeometry(0.13, 0.1, 0.3); geo.shoe.translate(0, -0.44, -0.06);
  geo.plate = new THREE.PlaneGeometry(0.42, 0.36);
  return geo;
}

function numberTexture(n, ink, edge) {
  const c = document.createElement("canvas"); c.width = 128; c.height = 110;
  const x = c.getContext("2d");
  x.font = "900 104px 'Big Shoulders Display', Impact, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
  x.lineWidth = 12; x.strokeStyle = edge; x.lineJoin = "round"; x.strokeText(n, 64, 60); x.fillStyle = ink; x.fillText(n, 64, 60);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** One set of cloth for a club: the home side wears its color, visitors wear white. */
export function kit(club, home) {
  const m = (color, roughness = 0.75) => new THREE.MeshStandardMaterial({ color, roughness });
  return {
    jersey: m(home ? club.main : "#eef0ee"), pants: m(home ? club.trim : club.main), trim: m(home ? club.trim : club.main),
    helmet: m(club.main, 0.25), stripe: m(club.trim, 0.4), mask: m("#c9ced2", 0.4), shoe: m("#17191c"), sock: m(club.dark),
    ink: home ? club.trim : club.main, edge: home ? club.dark : "#ffffff", plates: new Map(), skins: SKIN.map((c) => m(c, 0.85)),
  };
}

export class Figure {
  constructor() {
    const g = shapes(), mesh = (geometry, parent, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(geometry); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o;
    };
    this.root = new THREE.Group();
    this.tilt = new THREE.Group(); this.root.add(this.tilt);
    this.body = new THREE.Group(); this.body.position.y = 0.98; this.tilt.add(this.body);
    this.hips = mesh(g.hips, this.body);
    this.chest = new THREE.Group(); this.chest.position.y = 0.06; this.body.add(this.chest);
    this.torso = mesh(g.torso, this.chest, 0, 0.33, 0); this.torso.scale.z = 0.72;
    this.pads = mesh(g.pads, this.chest, 0, 0.6, 0); this.pads.scale.set(1.18, 0.52, 0.78);
    this.head = new THREE.Group(); this.head.position.set(0, 0.92, -0.03); this.chest.add(this.head);
    this.helmet = mesh(g.helmet, this.head); this.helmet.scale.set(0.95, 1, 1.12);
    this.stripe = mesh(g.stripe, this.head); this.stripe.rotation.y = Math.PI / 2; this.stripe.scale.x = 1.13; this.stripe.castShadow = false;
    this.face = mesh(g.face, this.head, 0, -0.04, -0.09); this.face.castShadow = false;
    this.mask = mesh(g.mask, this.head, 0, -0.07, -0.13); this.mask.rotation.x = -Math.PI / 2; this.mask.castShadow = false;
    this.mask2 = mesh(g.mask, this.head, 0, -0.13, -0.11); this.mask2.rotation.x = -Math.PI / 2; this.mask2.castShadow = false;
    this.back = mesh(g.plate, this.chest, 0, 0.4, 0.245); this.back.castShadow = false;
    this.front = mesh(g.plate, this.chest, 0, 0.36, -0.245); this.front.rotation.y = Math.PI; this.front.castShadow = false;
    const limb = (parent, x, y, a, b) => {
      const top = new THREE.Group(); top.position.set(x, y, 0); parent.add(top);
      const upper = mesh(a, top), low = new THREE.Group(); top.add(low);
      return { top, low, upper, lower: mesh(b, low) };
    };
    this.arms = [-1, 1].map((s) => { const l = limb(this.chest, s * 0.36, 0.6, g.arm, g.fore); l.low.position.y = -0.36; return l; });
    this.legs = [-1, 1].map((s) => { const l = limb(this.body, s * 0.13, -0.05, g.thigh, g.shin); l.low.position.y = -0.44; l.shoe = mesh(g.shoe, l.low); return l; });
    this.stride = Math.random() * 6; this.fall = 0; this.pose = { crouch: 0, reach: 0, up: 0, tuck: 0, cock: 0 };
    this.root.scale.setScalar(1.12);
  }

  dress(k, man, slot, offense) {
    const key = man.number + "/" + slot + "/" + offense;
    if (this.key === key && this.k === k) return;
    this.key = key; this.k = k;
    let plate = k.plates.get(man.number);
    if (!plate) k.plates.set(man.number, (plate = new THREE.MeshStandardMaterial({ map: numberTexture(man.number, k.ink, k.edge), transparent: true, alphaTest: 0.35, roughness: 0.8 })));
    const skin = k.skins[man.tone];
    this.hips.material = k.pants; this.torso.material = k.jersey; this.pads.material = k.jersey; this.helmet.material = k.helmet;
    this.stripe.material = k.stripe; this.mask.material = this.mask2.material = k.mask; this.face.material = skin;
    this.back.material = this.front.material = plate;
    for (const a of this.arms) { a.upper.material = k.jersey; a.lower.material = skin; }
    for (const l of this.legs) { l.upper.material = k.pants; l.lower.material = k.sock; l.shoe.material = k.shoe; }
    const line = offense ? slot > 5 : slot < 4;
    const wide = (line ? 1.3 : 1) + man.build * 0.08, tall = line ? 1.02 : 0.96 + man.build * 0.07;
    this.tilt.scale.set(wide, tall, line ? 1.22 : 1);
  }

  /** `s` says what he is doing: speed, down, lock, and the pose flags. */
  update(dt, s) {
    const ease = (v, to, rate) => v + (to - v) * Math.min(1, dt * rate), p = this.pose;
    this.stride += dt * (2.2 + s.speed * 1.45) * (s.speed > 0.4 ? 1 : 0);
    this.fall = ease(this.fall, s.down || s.dive ? 1 : 0, s.down || s.dive ? 11 : 5);
    p.crouch = ease(p.crouch, s.crouch ? 1 : 0, 8); p.reach = ease(p.reach, s.lock ? 1 : 0, 10); p.up = ease(p.up, s.reach ? 1 : 0, 10);
    p.tuck = ease(p.tuck, s.ball ? 1 : 0, 10); p.cock = ease(p.cock, s.cock ? 1 : 0, 9);
    const run = Math.min(1, s.speed / 6), w = Math.sin(this.stride), c = Math.cos(this.stride);
    this.tilt.rotation.x = -this.fall * 1.45;
    this.tilt.position.y = this.fall * 0.2;
    this.body.position.y = 0.98 - p.crouch * 0.24 - p.reach * 0.1 + Math.abs(c) * 0.05 * run;
    this.chest.rotation.x = -(0.08 + run * 0.26 + p.crouch * 0.85 + p.reach * 0.38) * (1 - this.fall * 0.7);
    this.chest.rotation.y = w * 0.16 * run;
    this.head.rotation.x = p.crouch * 0.65 + run * 0.18;
    this.legs.forEach((l, i) => {
      const a = i ? w : -w, b = i ? c : -c;
      l.top.rotation.x = a * 0.95 * run + p.crouch * 0.85 + p.reach * (i ? 0.45 : -0.25);
      l.low.rotation.x = -(Math.max(0, b) * 1.35 * run + 0.12 + p.crouch * 1.25 + p.reach * 0.35);
      l.top.rotation.z = (i ? 1 : -1) * (p.crouch * 0.18 + p.reach * 0.14);
    });
    this.arms.forEach((l, i) => {
      const a = i ? -w : w; let x = a * 0.9 * run, bend = 0.5 + run * 0.95, z = (i ? 1 : -1) * 0.12;
      x += (1.35 - x) * p.reach; bend += (0.35 - bend) * p.reach;
      x += (2.5 - x) * p.up; bend += (0.25 - bend) * p.up;
      if (p.crouch > 0.01) { x += (1.0 - x) * p.crouch; bend += (0.15 - bend) * p.crouch; }
      if (i) { x += (0.35 - x) * p.tuck; bend += (1.75 - bend) * p.tuck; x += (-0.6 - x) * p.cock; bend += (2.1 - bend) * p.cock; z += p.cock * 1.2; }
      l.top.rotation.set(x, 0, z); l.low.rotation.x = bend;
    });
  }
}

export function makeBall() {
  const g = new THREE.SphereGeometry(0.2, 14, 10); g.scale(0.72, 0.72, 1.25);
  const ball = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: "#7b3f1d", roughness: 0.6 })); ball.castShadow = true;
  const band = new THREE.MeshStandardMaterial({ color: "#f4f1ea" });
  for (const z of [-0.14, 0.14]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.012, 5, 14), band); r.position.z = z; ball.add(r); }
  const lace = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.17), band); lace.position.y = 0.142; ball.add(lace);
  const holder = new THREE.Group(); holder.add(ball); holder.spin = ball;
  return holder;
}
