"""Every way the player moves, posed by where his hips, feet and hands go.

A pose is a dict. Angles are degrees; lengths are meters.
  hip      (left, forward, up) shift of the hips from standing
  lean     (forward, left, turn left) of the hips
  waist, chest   the same, added above the hips
  look     (down, tilt left, turn left) of the head, measured against the world
  footL, footR   ankle (out, forward, up, toes down, toes out)
  handL, handR   wrist (out, forward, up), measured on an upright chest
  elbowL, elbowR which way the elbow points (out, forward, up)
  wristL, wristR how far the hand bends back
  groundL, groundR  (out, forward, up, 0 to 1): pins the hand to a spot in the world instead
"""
import math

import bpy
from mathutils import Matrix, Quaternion, Vector  # noqa: E402

FPS = 30
STAND = {
    "hip": (0, 0, -0.015), "lean": (2, 0, 0), "waist": (2, 0, 0), "chest": (2, 0, 0), "look": (2, 0, 0),
    "footL": (0.14, 0, 0.1, 0, 8), "footR": (0.14, 0, 0.1, 0, 8), "handL": (0.33, 0.06, 0.93), "handR": (0.33, 0.06, 0.93),
    "elbowL": (0.5, -1, 0), "elbowR": (0.5, -1, 0), "wristL": (0,), "wristR": (0,), "groundL": (0.2, 0.4, 0.05, 0), "groundR": (0.2, 0.4, 0.05, 0),
}


def turn(v):
    a, b, c = (math.radians(x) for x in v)
    return Matrix.Rotation(c, 3, "Z") @ Matrix.Rotation(b, 3, "Y") @ Matrix.Rotation(a, 3, "X")


def frame(along, toward):
    y = along.normalized()
    x = y.cross(toward)
    x = x.normalized() if x.length > 1e-5 else y.orthogonal().normalized()
    return Matrix((x, y, x.cross(y))).transposed()


def reach(a, b, l1, l2, pole):
    """Where the middle joint goes so two bones span from a toward b."""
    d = b - a
    n = min(max(d.length, abs(l1 - l2) + 0.02), (l1 + l2) * 0.998)
    d = d.normalized()
    side = pole - d * pole.dot(d)
    side = side.normalized() if side.length > 1e-4 else d.orthogonal().normalized()
    k = (l1 * l1 + n * n - l2 * l2) / (2 * n)
    return a + d * k + side * math.sqrt(max(0, l1 * l1 - k * k)), a + d * n


class Body:
    def __init__(self, rig, bones):
        self.rig, self.bones = rig, bones
        self.rest = {b.name: b.matrix_local.copy() for b in rig.data.bones}
        self.at = {n: (Vector(h), Vector(t)) for n, (h, t, _) in bones.items()}

    def solve(self, p):
        """Turns a pose into a turn and a place for every bone."""
        out, at = {}, self.at
        fwd = Vector((0, -1, 0))

        def put(name, r, head):
            out[name] = (r, head)

        def tip(name, point):
            r, head = out[name]
            return head + r @ (point - at[name][0])

        put("hips", turn(p["lean"]), at["hips"][0] + Vector((p["hip"][0], -p["hip"][1], p["hip"][2])))
        put("spine", out["hips"][0] @ turn(p["waist"]), tip("hips", at["spine"][0]))
        put("chest", out["spine"][0] @ turn(p["chest"]), tip("spine", at["chest"][0]))
        look = turn(p["look"])
        put("neck", out["chest"][0].to_quaternion().slerp(look.to_quaternion(), 0.5).to_matrix(), tip("chest", at["neck"][0]))
        put("head", look, tip("neck", at["head"][0]))
        for s, f in (("L", 1), ("R", -1)):
            # Legs.
            hip, knee, ankle = at["thigh." + s][0], at["shin." + s][0], at["foot." + s][0]
            o, y, z, pitch, yaw = p["foot" + s]
            start = tip("hips", hip)
            foot = turn((pitch, 0, yaw * f))
            pole = out["hips"][0] @ fwd * 0.8 + turn((0, 0, yaw * f * 1.3)) @ fwd * 0.6
            mid, end = reach(start, Vector((o * f, -y, z)), (knee - hip).length, (ankle - knee).length, pole)
            # Each part swings from the one above it without twisting, so the stripe stays on the outside of the leg.
            base = out["hips"][0]
            for name, a, b, a0, b0 in (("thigh.", start, mid, hip, knee), ("shin.", mid, end, knee, ankle)):
                base = base @ (b0 - a0).rotation_difference(base.transposed() @ (b - a)).to_matrix()
                put(name + s, base, a)
            put("seat." + s, out["hips"][0].to_quaternion().slerp(out["thigh." + s][0].to_quaternion(), 0.5).to_matrix(), start)
            put("foot." + s, foot, end)
            # Arms.
            sh, el, wr = at["arm." + s][0], at["fore." + s][0], at["hand." + s][0]
            start, rc = tip("chest", sh), out["chest"][0]
            o, y, z = p["hand" + s]
            goal = tip("chest", Vector((o * f, -y, z)))
            gx, gy, gz, w = p["ground" + s]
            goal = goal.lerp(Vector((gx * f, -gy, gz)), w)
            eo, ey, ez = p["elbow" + s]
            pole = rc @ Vector((eo * f, -ey, ez))
            mid, end = reach(start, goal, (el - sh).length, (wr - el).length, pole)
            back = Vector((0, 1, 0))
            for name, a, b, a0, b0 in (("arm.", start, mid, sh, el), ("fore.", mid, end, el, wr)):
                put(name + s, frame(b - a, pole) @ frame(b0 - a0, back).transposed(), a)
            r = out["fore." + s][0]
            hinge = r @ (wr - el).normalized().cross(back)
            put("hand." + s, Matrix.Rotation(math.radians(p["wrist" + s][0]), 3, hinge) @ r, end)
        return out

    def basis(self, solved):
        """The same thing as Blender stores it: each bone against its parent."""
        posed = {n: Matrix.Translation(h) @ (r @ self.rest[n].to_3x3()).to_4x4() for n, (r, h) in solved.items()}
        res = {}
        for n, (_, _, parent) in self.bones.items():
            local = self.rest[parent].inverted() @ self.rest[n] if parent else self.rest[n]
            res[n] = local.inverted() @ (posed[parent].inverted() if parent else Matrix()) @ posed[n]
        return res


def flow(times, values, t, period=None):
    """A smooth line through keys that never swings past them."""
    if period:
        times = [times[-1] - period] + times + [times[0] + period, times[1 % len(times)] + period]
        values = [values[-1]] + values + [values[0], values[1 % len(values)]]
    n = len(times)
    if n == 1 or t <= times[0]:
        return values[0]
    if t >= times[-1]:
        return values[-1]
    i = next(k for k in range(n - 1) if times[k] <= t <= times[k + 1])
    gap = lambda k: (values[k + 1] - values[k]) / max(1e-6, times[k + 1] - times[k])  # noqa: E731

    def slope(k):
        if k == 0 or k == n - 1:
            return 0.0
        a, b = gap(k - 1), gap(k)
        return 0.0 if a * b <= 0 else 2 * a * b / (a + b)

    h = times[i + 1] - times[i]
    u = (t - times[i]) / h
    return (2 * u**3 - 3 * u * u + 1) * values[i] + (u**3 - 2 * u * u + u) * h * slope(i) + (-2 * u**3 + 3 * u * u) * values[i + 1] + (u**3 - u * u) * h * slope(i + 1)


def keyed(keys, period=None):
    """A move through whole poses: [(seconds, changes from standing)]."""
    full = [(t, STAND | p) for t, p in keys]
    times = [t for t, _ in full]
    return lambda t: {k: tuple(flow(times, [p[k][i] for _, p in full], t, period) for i in range(len(STAND[k]))) for k in STAND}


def stride(period, path, hip, lean, twist, arms, width=0.1, chest=6, bob=0.03, side=0.0):
    """A walk or run. `path` is one foot's loop: (part of the cycle, forward, up, toes down)."""
    ts = [k[0] for k in path]

    def pose(t):
        u = t / period % 1
        p = dict(STAND)
        for s, ph in (("L", u), ("R", (u + 0.5) % 1)):
            y, z, pitch = (flow(ts, [k[i] for k in path], ph, 1.0) for i in (1, 2, 3))
            p["foot" + s] = (width + side * (1 if s == "L" else -1) * y, y * (1 - abs(side)), z, pitch, 4)
        c, d = math.cos(2 * math.pi * u), math.cos(4 * math.pi * (u - 0.14))
        p["hip"] = (0.012 * math.sin(2 * math.pi * u), 0, hip - bob * d)
        p["lean"] = (lean, 0, -twist * c)
        p["waist"], p["chest"] = (chest * 0.5, 0, twist * c), (chest * 0.5, 0, twist * 1.5 * c)
        p["look"] = (lean * 0.35, 0, 0)
        back, mid, front = arms
        for s, w in (("L", 0.5 - 0.5 * c), ("R", 0.5 + 0.5 * c)):
            p["hand" + s] = tuple((1 - w) ** 2 * a + 2 * w * (1 - w) * b + w * w * e for a, b, e in zip(back, mid, front))
            p["elbow" + s] = (0.4, -1, 0.1)
        return p
    return pose


# How the leg bends through one full cycle, starting as the foot lands: the thigh from straight down
# (forward is positive), the knee, and the ankle (toes up is positive). `ground` is how much of the
# cycle that foot spends on the grass. The shapes follow measured human walking and running.
GAITS = {
    "walk": {"seconds": 1.02, "ground": 0.62, "width": 0.09, "lean": (2, 1, 1), "twist": (5, 6), "arm": (-22, 20, 18, 30), "drop": 3,
             "thigh": [(0, 23), (0.3, 4), (0.55, -14), (0.65, -8), (0.78, 19), (0.9, 26)],
             "knee": [(0, 5), (0.14, 16), (0.36, 6), (0.5, 12), (0.62, 38), (0.73, 60), (0.85, 28), (0.96, 4)],
             "ankle": [(0, 2), (0.08, -4), (0.35, 8), (0.5, 9), (0.62, -16), (0.75, -2), (0.9, 3)]},
    "jog": {"seconds": 0.72, "ground": 0.38, "width": 0.075, "lean": (4, 3, 3), "twist": (6, 9), "arm": (-34, 24, 82, 98), "drop": 4,
            "thigh": [(0, 24), (0.18, 6), (0.38, -14), (0.45, -14), (0.58, 9), (0.72, 33), (0.84, 37), (0.94, 30)],
            "knee": [(0, 12), (0.12, 32), (0.24, 32), (0.38, 19), (0.47, 46), (0.58, 80), (0.68, 80), (0.82, 40), (0.94, 11)],
            "ankle": [(0, 6), (0.2, 20), (0.3, 8), (0.38, -14), (0.48, -16), (0.65, 0), (0.85, 6)]},
    "run": {"seconds": 0.6, "ground": 0.31, "width": 0.06, "lean": (8, 5, 5), "twist": (7, 11), "arm": (-46, 34, 84, 100), "drop": 4,
            "thigh": [(0, 28), (0.15, 8), (0.31, -18), (0.38, -20), (0.5, 0), (0.62, 31), (0.74, 49), (0.84, 51), (0.93, 38)],
            "knee": [(0, 16), (0.1, 35), (0.2, 35), (0.31, 19), (0.4, 46), (0.5, 90), (0.6, 107), (0.7, 92), (0.82, 48), (0.93, 14)],
            "ankle": [(0, 2), (0.16, 22), (0.24, 8), (0.31, -18), (0.42, -22), (0.6, -4), (0.8, 4)]},
    "sprint": {"seconds": 0.47, "ground": 0.25, "width": 0.05, "lean": (10, 6, 6), "twist": (8, 13), "arm": (-58, 42, 82, 104), "drop": 4,
               "thigh": [(0, 31), (0.125, 8), (0.25, -22), (0.32, -26), (0.42, -9), (0.55, 30), (0.68, 60), (0.78, 67), (0.9, 48)],
               "knee": [(0, 19), (0.09, 33), (0.16, 32), (0.25, 20), (0.32, 40), (0.42, 94), (0.52, 124), (0.62, 115), (0.72, 86), (0.84, 42), (0.93, 15)],
               "ankle": [(0, -2), (0.12, 20), (0.19, 6), (0.25, -20), (0.33, -28), (0.5, -8), (0.7, 4), (0.9, 0)]},
}
UPPER, LOWER = 0.42, 0.42  # thigh and shin


def gait(g):
    """Builds a gait from its joint angles, then plants the feet so they never skate or sink."""
    period, c = g["seconds"], g["ground"]
    rad = math.radians

    def curve(name, u):
        k = g[name]
        return flow([a for a, _ in k], [b for _, b in k], u % 1, 1.0)

    def leg(u):
        """Ankle ahead of and below the hip, and how far the toes point down."""
        th, kn, an = curve("thigh", u), curve("knee", u), curve("ankle", u)
        ahead = UPPER * math.sin(rad(th)) + LOWER * math.sin(rad(th - kn))
        below = UPPER * math.cos(rad(th)) + LOWER * math.cos(rad(th - kn))
        return ahead, below, kn - th - an

    def lift(pitch):
        """Height of the ankle when the foot touches the grass at this pitch."""
        a = rad(pitch)
        return 0.1 * math.cos(a) + (0.165 * math.sin(a) - 0.012 * abs(math.sin(a)) if pitch > 0 else -0.075 * math.sin(a))

    ball = lambda ahead, pitch: ahead + 0.15 * math.cos(rad(max(0, pitch)))  # noqa: E731
    first, last = leg(0), leg(c)
    b0, b1 = ball(first[0], first[2]), ball(last[0], last[2])

    def need(u):
        _, below, pitch = leg(u)
        return below + lift(pitch)

    def hips(u):
        """Hip height: whatever the planted leg says, and a free fall in between."""
        u %= 0.5
        if c > 0.5:
            other = u + 0.5
            w = smooth01(0, c - 0.5, u)
            return need(other) * (1 - w) + need(u) * w if other < c else need(u)
        if u <= c:
            return need(u)
        t, whole = (u - c) * period, (0.5 - c) * period
        h0, h1 = need(c), need(0)
        v = (h1 - h0) / whole + 4.9 * whole
        return h0 + v * t - 4.9 * t * t

    def pose(t):
        u = t / period % 1
        p, h = dict(STAND), hips(u)
        for s, ph in (("L", u), ("R", (u + 0.5) % 1)):
            ahead, below, pitch = leg(ph)
            z = h - below
            on = min(smooth01(-0.02, 0.03, ph), 1 - smooth01(c - 0.02, c + 0.03, ph)) if ph < 0.9 else smooth01(-0.02, 0.03, ph - 1)
            along = ph / c if ph < 0.9 else (ph - 1) / c
            ahead += (b0 + (b1 - b0) * along - 0.15 * math.cos(rad(max(0, pitch))) - ahead) * on
            z += (lift(pitch) - z) * on
            p["foot" + s] = (g["width"], ahead, max(z, lift(pitch)), pitch, 3)
        swing = math.cos(2 * math.pi * (u - 0.78))  # one when the left knee is highest
        pel, sh = g["twist"]
        roll = -g["drop"] * math.cos(2 * math.pi * (u - c / 2))
        a, b, d = g["lean"]
        p["hip"] = (0.012 * math.cos(2 * math.pi * (u - c / 2)), 0, h - 0.94)
        p["lean"], p["waist"], p["chest"] = (a, roll, -pel * swing), (b, -roll * 0.6, pel * swing * 0.8 + sh * swing * 0.4), (d, -roll * 0.4, sh * swing * 0.6 + pel * swing * 0.2)
        p["look"] = (2, 0, 0)
        back, front, e0, e1 = g["arm"]
        for s, k in (("L", -swing), ("R", swing)):
            w = 0.5 + 0.5 * k
            w = w * w * (3 - 2 * w) * 0.35 + w * 0.65
            up, bend = rad(back + (front - back) * w), rad(e0 + (e1 - e0) * w)
            out, cross = rad(17 - 4 * w), rad(6 + 22 * w)
            d1 = Vector((math.sin(out), math.sin(up) * math.cos(out), -math.cos(up) * math.cos(out)))
            d2 = Vector((math.sin(out) * 0.4 - math.sin(cross), math.sin(up + bend), -math.cos(up + bend))).normalized()
            shoulder = Vector((0.205, 0, 1.46))
            wrist = shoulder + d1 * 0.29 + d2 * 0.265
            p["hand" + s], p["elbow" + s] = tuple(wrist), tuple(d1 - d2 * 0.5)
        return p

    pose.speed = (b0 - b1) / (c * period)
    return pose


def smooth01(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def moves():
    loop = []
    crouch = {"hip": (0, -0.1, -0.17), "lean": (30, 0, 0), "waist": (8, 0, 0), "chest": (6, 0, 0), "look": (-4, 0, 0), "footL": (0.21, 0.02, 0.1, 0, 14), "footR": (0.21, -0.08, 0.1, 0, 14)}
    relaxed = {"handL": (0.27, 0.27, 1.02), "handR": (0.27, 0.27, 1.02), "elbowL": (0.8, -1, 0), "elbowR": (0.8, -1, 0)}
    loop.append(("idle", 3.0, keyed([(0, {}), (1.4, {"hip": (0.015, 0, -0.02), "chest": (4, 0, 2), "handL": (0.34, 0.08, 0.94), "handR": (0.34, 0.07, 0.935), "look": (3, 0, 8)}), (2.2, {"hip": (0.01, 0, -0.018), "look": (2, 0, -6)})], 3.0)))
    ready = crouch | relaxed
    loop.append(("ready", 1.6, keyed([(0, ready), (0.8, ready | {"hip": (0.012, -0.1, -0.185), "chest": (8, 0, 0)})], 1.6)))
    hands = {"hip": (0, -0.05, -0.1), "lean": (14, 0, 0), "footL": (0.2, 0.05, 0.1, 0, 10), "footR": (0.2, -0.1, 0.1, 0, 10), "handL": (0.03, 0.4, 1.2), "handR": (0.03, 0.4, 1.2), "elbowL": (0.8, -0.4, -0.6), "elbowR": (0.8, -0.4, -0.6), "look": (-1, 0, 0)}
    loop.append(("await", 1.4, keyed([(0, hands), (0.7, hands | {"hip": (0, -0.05, -0.112)})], 1.4)))
    down3 = {"hip": (0, -0.2, -0.33), "lean": (66, 0, 0), "waist": (10, 0, 0), "chest": (6, 0, 0), "look": (6, 0, 0), "footL": (0.24, 0.0, 0.1, 4, 10), "footR": (0.24, -0.24, 0.13, 25, 10), "groundR": (0.12, 0.62, 0.2, 1), "handL": (0.2, 0.34, 1.05), "elbowL": (1, -0.6, 0.2), "elbowR": (1, 0, 0), "wristR": (12,)}
    loop.append(("stance", 2.0, keyed([(0, down3), (1.0, down3 | {"hip": (0, -0.2, -0.337)})], 2.0)))
    over = down3 | {"footL": (0.27, -0.06, 0.1, 4, 12), "footR": (0.27, -0.06, 0.1, 4, 12), "groundR": (0.0, 0.5, 0.24, 1), "handL": (0.22, 0.22, 1.0)}
    loop.append(("center", 2.0, keyed([(0, over), (1.0, over | {"hip": (0, -0.2, -0.336)})], 2.0)))

    for name, g in GAITS.items():
        step = gait(g)
        print(name, "covers", round(step.speed * 1.15, 2), "yards a second")
        loop.append((name, g["seconds"], step))
    low_arms = ((0.27, 0.12, 1.08), (0.28, 0.2, 1.05), (0.24, 0.32, 1.14))
    loop.append(("backpedal", 0.5, stride(0.5, [(0, -0.4, 0.13, 22), (0.1, -0.32, 0.1, 6), (0.45, 0.16, 0.1, 0), (0.55, 0.2, 0.15, -10), (0.75, -0.08, 0.27, 25), (0.92, -0.38, 0.2, 38)], -0.17, 26, 5, low_arms, 0.15, 10, 0.012)))
    for name, sgn in (("shuffleL", 1), ("shuffleR", -1)):
        def slide(t, sgn=sgn):
            u = t / 0.5
            p = keyed([(0, ready)])(0)
            lead, trail = ("L", "R") if sgn > 0 else ("R", "L")
            for s, ph, o in ((lead, u, 0.3), (trail, (u + 0.5) % 1, 0.17)):
                a = 2 * math.pi * ph
                x = o + 0.12 * math.cos(a) * (1 if s == lead else -1)
                p["foot" + s] = (x, -0.02, 0.1 + 0.07 * max(0, math.sin(a + math.pi)), 4, 8)
            p["hip"] = (0.02 * sgn, -0.09, -0.17 + 0.012 * math.cos(4 * math.pi * u))
            return p
        loop.append((name, 0.5, slide))
    # Blocking. The two men stand about a yard apart, so each one's hands reach the other's chest.
    def grapple(name, seconds, step, body, sway=5, width=0.23, stagger=0.1, lift=0.06, toes=12):
        """Short, choppy steps under a braced body. `step` is how far each foot travels."""
        def pose(t):
            u = t / seconds
            p = STAND | body
            hx, hy, hz = p["hip"]
            for s, ph, o in (("L", u % 1, stagger), ("R", (u + 0.5) % 1, -stagger)):
                on = ph < 0.62
                k = ph / 0.62 if on else (ph - 0.62) / 0.38
                y = step * (0.5 - k) if on else step * (smooth01(0, 1, k) - 0.5)
                up = 0 if on else math.sin(math.pi * k)
                tilt = toes * (0.4 + 0.6 * k) if on else toes * (1 - 0.4 * k) + 8 * up
                p["foot" + s] = (width, o - 0.16 + y, 0.1 + 0.0024 * tilt + lift * up, tilt, 12)
            w = math.sin(2 * math.pi * u)
            p["hip"] = (hx + 0.025 * w, hy, hz - 0.014 * math.cos(4 * math.pi * u))
            lean = p["lean"]
            p["lean"], p["waist"] = (lean[0], lean[1] - 1.5 * w, lean[2] + sway * w), (p["waist"][0], p["waist"][1], p["waist"][2] - sway * 0.7 * w)
            return p
        loop.append((name, seconds, pose))
    grip = {"elbowL": (0.8, -0.4, -0.8), "elbowR": (0.8, -0.4, -0.8), "wristL": (45,), "wristR": (45,), "look": (-4, 0, 0)}
    grapple("block", 0.56, 0.13, grip | {"hip": (0, -0.14, -0.19), "lean": (27, 0, 0), "waist": (5, 0, 0), "chest": (0, 0, 0), "handL": (0.15, 0.36, 1.62), "handR": (0.13, 0.4, 1.58)})
    grapple("drive", 0.5, 0.34, grip | {"hip": (0, -0.1, -0.2), "lean": (40, 0, 0), "waist": (4, 0, 0), "chest": (-4, 0, 0), "handL": (0.13, 0.4, 1.8), "handR": (0.13, 0.42, 1.76), "look": (-8, 0, 0)}, sway=8, stagger=0.02, lift=0.09, toes=24)
    grapple("anchor", 0.44, 0.17, grip | {"hip": (0, -0.24, -0.27), "lean": (14, 0, 0), "waist": (12, 0, 0), "chest": (4, 0, 0), "handL": (0.14, 0.36, 1.56), "handR": (0.17, 0.32, 1.5), "look": (2, 0, 0)}, sway=4, width=0.28, lift=0.05, toes=2)
    # The pass set: low, hands up and ready, sliding back a step at a time.
    grapple("passset", 0.62, 0.34, {"hip": (0, -0.15, -0.21), "lean": (18, 0, 0), "waist": (4, 0, 0), "chest": (2, 0, 0), "look": (-2, 0, 0), "handL": (0.17, 0.32, 1.46), "handR": (0.17, 0.32, 1.46), "elbowL": (0.7, -0.8, -0.7), "elbowR": (0.7, -0.8, -0.7), "wristL": (35,), "wristR": (35,)}, sway=3, width=0.27, lift=0.05, toes=4)
    # Being dragged down: the runner churns on with both arms over the ball, and the tackler hangs on to him.
    grapple("wrapped", 0.62, 0.3, {"hip": (0, 0.02, -0.17), "lean": (30, 0, 0), "waist": (12, 0, 0), "chest": (10, 0, 0), "look": (2, 0, 0), "handR": (0.08, 0.26, 1.26), "handL": (-0.04, 0.31, 1.24), "elbowR": (0.8, -0.8, -0.4), "elbowL": (0.8, -0.3, -0.7), "wristR": (-20,)}, sway=11, width=0.17, stagger=0.04, lift=0.17, toes=26)
    grapple("hang", 0.7, 0.24, {"hip": (0, -0.16, -0.36), "lean": (50, 0, 0), "waist": (6, 0, 0), "chest": (2, 0, 0), "look": (8, 0, 34), "groundL": (0.1, 0.52, 1.0, 1), "groundR": (0.06, 0.56, 0.93, 1), "elbowL": (1, 0.1, 0.1), "elbowR": (1, 0.1, 0.1), "wristL": (-25,), "wristR": (-25,)}, sway=6, width=0.2, stagger=-0.12, lift=0.05, toes=40)
    joy = {"handL": (0.3, 0.1, 1.98), "handR": (0.3, 0.1, 1.98), "elbowL": (1, 0.2, 0), "elbowR": (1, 0.2, 0), "chest": (-6, 0, 0), "look": (-16, 0, 0)}
    loop.append(("celebrate", 0.8, keyed([(0, joy | {"hip": (0, 0, -0.14), "handL": (0.34, 0.16, 1.75), "handR": (0.34, 0.16, 1.75)}), (0.22, joy | {"hip": (0, 0, 0.2), "footL": (0.16, -0.08, 0.32, 40, 6), "footR": (0.14, 0.04, 0.3, 36, 6)}), (0.5, joy | {"hip": (0, 0, -0.05)})], 0.8)))

    # Poses laid over the legs.
    hold = {"lean": (3, 0, 0), "waist": (2, 0, -14), "chest": (0, 0, -16), "look": (0, 0, 0), "handR": (0.12, 0.23, 1.45), "handL": (-0.02, 0.27, 1.42), "elbowR": (1, -0.2, -0.7), "elbowL": (0.6, 0.1, -1)}
    loop.append(("pocket", 1.0, keyed([(0, hold), (0.5, hold | {"handR": (0.12, 0.23, 1.465), "handL": (-0.02, 0.27, 1.435)})], 1.0)))
    tuck = {"handR": (0.1, 0.27, 1.27), "elbowR": (0.75, -1, -0.5), "wristR": (-20,)}
    loop.append(("tuck", 1.0, keyed([(0, tuck)])))
    grab = {"chest": (-4, 0, 0), "look": (-14, 0, 0), "handL": (0.07, 0.38, 1.74), "handR": (0.07, 0.38, 1.74), "elbowL": (1, 0.1, -0.6), "elbowR": (1, 0.1, -0.6), "wristL": (15,), "wristR": (15,)}
    loop.append(("reach", 1.0, keyed([(0, grab)])))

    once = []
    set_feet = {"footL": (0.2, 0.18, 0.1, 0, 10), "footR": (0.2, -0.25, 0.1, 5, 40)}
    once.append(("throw", 0.8, keyed([
        (0, set_feet | {"lean": (-2, 0, -35), "waist": (-4, 0, -14), "chest": (-4, 0, -14), "handR": (0.3, -0.12, 1.66), "elbowR": (1, -0.4, 0.1), "handL": (0.06, 0.44, 1.45), "elbowL": (0.8, 0, -0.5), "wristR": (30,), "look": (0, 0, 0)}),
        (0.1, set_feet | {"footL": (0.17, 0.36, 0.1, 0, 5), "lean": (4, 0, 5), "waist": (4, 0, 4), "chest": (4, 0, 6), "handR": (0.17, 0.3, 1.93), "elbowR": (1, 0.3, -0.2), "handL": (0.24, 0.16, 1.2), "wristR": (0,), "look": (0, 0, 0)}),
        (0.28, {"footL": (0.17, 0.36, 0.1, 0, 5), "footR": (0.18, -0.24, 0.17, 45, 10), "hip": (0, 0.1, -0.05), "lean": (12, 0, 20), "waist": (8, 0, 8), "chest": (8, 0, 14), "handR": (-0.08, 0.42, 1.22), "elbowR": (0.8, 0.4, 0.3), "handL": (0.27, -0.02, 1.12), "look": (2, 0, 0)}),
        (0.8, {"footL": (0.17, 0.3, 0.1, 0, 5), "footR": (0.18, -0.02, 0.1, 0, 10), "hip": (0, 0.08, -0.03)})])))
    once.append(("kick", 1.0, keyed([
        (0, {"footL": (0.16, 0.02, 0.1, 0, 5), "footR": (0.06, 0.28, 0.13, 28, 10), "hip": (0, -0.04, -0.05), "lean": (-6, 6, 12), "waist": (8, 0, -14), "chest": (8, 0, -14), "handL": (0.42, 0.24, 1.44), "handR": (0.36, -0.2, 1.2), "look": (24, 0, 0)}),
        (0.2, {"footL": (0.14, 0.02, 0.15, 30, 5), "footR": (-0.02, 0.74, 1.02, -6, 5), "hip": (0, 0.06, 0.02), "lean": (-16, 4, 20), "waist": (12, 0, -10), "chest": (14, 0, -12), "handL": (0.26, 0.4, 1.36), "handR": (0.42, -0.24, 1.32), "look": (6, 0, 0)}),
        (0.5, {"footL": (0.14, 0.08, 0.1, 0, 5), "footR": (0.08, 0.46, 0.4, 10, 5), "hip": (0, 0.1, -0.03), "handL": (0.34, 0.2, 1.1), "look": (-6, 0, 0)}),
        (1.0, {"footL": (0.14, 0.05, 0.1, 0, 5), "footR": (0.14, 0.2, 0.1, 0, 5), "hip": (0, 0.1, -0.03), "look": (-8, 0, 0)})])))
    once.append(("juke", 0.45, keyed([
        (0, ready | {"lean": (16, 0, 0)}),
        (0.14, {"hip": (0.16, 0, -0.2), "lean": (16, 16, 12), "waist": (4, -10, 6), "chest": (4, -8, 6), "footL": (0.44, 0.08, 0.1, 0, 14), "footR": (0.06, -0.12, 0.18, 30, 0), "handL": (0.36, 0.2, 1.16), "handR": (0.2, 0.28, 1.2), "look": (4, 0, 0)}),
        (0.32, {"hip": (-0.12, 0.04, -0.12), "lean": (18, -14, -14), "footL": (0.12, -0.2, 0.2, 40, 0), "footR": (0.36, 0.12, 0.12, 4, 10), "handL": (0.2, 0.3, 1.3), "look": (4, 0, 0)}),
        (0.45, {"hip": (0, 0, -0.08), "lean": (16, 0, 0), "footL": (0.12, 0.2, 0.3, 10, 0), "footR": (0.12, -0.2, 0.12, 20, 0), "handR": (0.2, 0.28, 1.3)})])))

    # Breaking a tackle: a hand in the face of the man in front, then a shoulder through him.
    once.append(("shrug", 0.55, keyed([
        (0, {"lean": (16, 0, 0), "handL": (0.2, 0.3, 1.3), "handR": (0.1, 0.27, 1.27), "elbowR": (0.75, -1, -0.5)}),
        (0.12, {"hip": (0, 0, -0.1), "lean": (22, 0, -22), "waist": (4, 0, -10), "chest": (4, 0, -14), "handL": (0.12, 0.6, 1.42), "elbowL": (1, 0, 0), "wristL": (60,), "handR": (0.1, 0.24, 1.27), "elbowR": (0.75, -1, -0.5), "look": (4, 0, 0)}),
        (0.32, {"hip": (0, 0.04, -0.08), "lean": (22, 0, 24), "waist": (4, 0, 12), "chest": (4, 0, 14), "handL": (0.42, 0.12, 1.18), "handR": (0.1, 0.24, 1.27), "elbowR": (0.75, -1, -0.5), "look": (4, 0, 0)}),
        (0.55, {"lean": (16, 0, 0), "handL": (0.2, 0.3, 1.3), "handR": (0.1, 0.27, 1.27), "elbowR": (0.75, -1, -0.5)})])))
    # A tackler who grabs air: he lunges, swipes and stumbles on.
    once.append(("whiff", 0.7, keyed([
        (0, {"hip": (0, 0, -0.18), "lean": (30, 0, 0), "handL": (0.3, 0.42, 1.4), "handR": (0.3, 0.42, 1.4), "footL": (0.16, 0.2, 0.1, 0, 0), "footR": (0.16, -0.36, 0.16, 36, 0)}),
        (0.16, {"hip": (0, 0.14, -0.3), "lean": (52, 0, 16), "chest": (6, 0, 12), "handL": (0.02, 0.5, 1.42), "handR": (-0.04, 0.44, 1.32), "elbowL": (1, 0, 0), "elbowR": (1, 0, 0), "footL": (0.18, 0.34, 0.1, 0, 0), "footR": (0.16, -0.5, 0.2, 56, 0), "look": (4, 0, 20)}),
        (0.4, {"hip": (0, 0.12, -0.24), "lean": (44, 0, 6), "handL": (0.4, 0.2, 1.1), "handR": (0.4, 0.3, 1.05), "footL": (0.16, -0.3, 0.16, 40, 0), "footR": (0.18, 0.42, 0.12, 4, 0), "look": (0, 0, 24)}),
        (0.7, {"hip": (0, 0.02, -0.1), "lean": (18, 0, 0), "footL": (0.16, 0.2, 0.12, 0, 0), "footR": (0.16, -0.16, 0.1, 10, 0)})])))
    # Getting off a block: an arm over the top, or an arm ripped up from below. Each comes in both hands.
    def both(name, seconds, keys):
        def flip(p):
            q = {}
            for k, v in p.items():
                if k[-1] in "LR":
                    q[k[:-1] + ("R" if k[-1] == "L" else "L")] = v
                elif k == "hip":
                    q[k] = (-v[0], v[1], v[2])
                else:
                    q[k] = (v[0], -v[1], -v[2])
            return q
        once.append((name + "R", seconds, keyed(keys)))
        once.append((name + "L", seconds, keyed([(t, flip(p)) for t, p in keys])))
    slip = {"footL": (0.16, 0.24, 0.1, 0, 0), "footR": (0.16, -0.32, 0.16, 35, 0)}
    both("swim", 0.55, [
        (0, slip | {"hip": (0, -0.06, -0.16), "lean": (18, 0, 0), "handL": (0.12, 0.42, 1.36), "handR": (0.3, 0.3, 1.62), "elbowR": (1, 0, 0.2)}),
        (0.14, slip | {"hip": (-0.05, 0, -0.1), "lean": (8, -10, 22), "waist": (0, -6, 8), "chest": (-4, -8, 14), "handL": (0.02, 0.36, 1.24), "handR": (0.16, 0.2, 2.02), "elbowR": (1, 0.4, 0.5), "look": (4, 0, 8)}),
        (0.32, {"footL": (0.14, -0.3, 0.17, 38, 0), "footR": (0.16, 0.3, 0.12, 0, 0), "hip": (0, 0.04, -0.13), "lean": (24, 4, 30), "waist": (6, 0, 8), "chest": (6, 0, 10), "handL": (0.26, -0.1, 1.12), "handR": (0.04, 0.46, 1.2), "elbowR": (1, 0.4, 0.2), "look": (4, 0, 0)}),
        (0.55, slip | {"hip": (0, 0, -0.1), "lean": (22, 0, 0), "handL": (0.24, 0.3, 1.25), "handR": (0.24, 0, 1.12)})])
    both("rip", 0.55, [
        (0, slip | {"hip": (0, -0.06, -0.24), "lean": (28, 8, -10), "handL": (0.14, 0.4, 1.3), "handR": (0.24, 0.02, 0.98)}),
        (0.15, slip | {"hip": (0.04, 0.02, -0.28), "lean": (32, 14, 14), "waist": (4, 6, 10), "chest": (2, 4, 12), "handL": (0.2, 0.2, 1.2), "handR": (0.14, 0.38, 1.24), "elbowR": (0.6, -0.4, -1), "look": (0, 0, 4)}),
        (0.33, {"footL": (0.14, -0.32, 0.17, 38, 0), "footR": (0.16, 0.3, 0.12, 0, 0), "hip": (0, 0.06, -0.16), "lean": (24, -4, 28), "waist": (0, -4, 10), "chest": (-4, -6, 12), "handL": (0.27, -0.12, 1.1), "handR": (0.1, 0.38, 1.76), "elbowR": (0.8, 0.6, -0.6), "look": (4, 0, 0)}),
        (0.55, slip | {"hip": (0, 0, -0.1), "lean": (22, 0, 0), "handL": (0.24, 0.3, 1.25), "handR": (0.24, 0, 1.12)})])

    prone = {"hip": (0, 0, -0.81), "lean": (88, 0, 0), "waist": (-6, 0, 0), "chest": (-6, 0, 0), "look": (60, 0, 12), "footL": (0.2, -0.83, 0.12, 78, 14), "footR": (0.15, -0.8, 0.12, 82, 10), "groundL": (0.36, 0.76, 0.07, 1), "groundR": (0.3, 0.9, 0.07, 1), "elbowL": (1, -0.5, 0), "elbowR": (1, -0.5, 0)}
    once.append(("fall", 0.75, keyed([
        (0, {"hip": (0, 0, -0.1), "lean": (24, 0, 0), "footL": (0.12, 0.2, 0.14, 0, 0), "footR": (0.12, -0.35, 0.2, 45, 0), "handL": (0.26, 0.3, 1.2), "handR": (0.2, 0.25, 1.25), "look": (10, 0, 0)}),
        (0.2, {"hip": (0, 0.06, -0.42), "lean": (55, 8, 10), "footL": (0.14, -0.3, 0.14, 40, 0), "footR": (0.14, -0.62, 0.2, 75, 0), "handL": (0.3, 0.42, 1.4), "handR": (0.14, 0.27, 1.27), "look": (24, 0, 0)}),
        (0.38, prone | {"hip": (0, 0.02, -0.8), "look": (50, 0, 10), "footL": (0.2, -0.76, 0.34, 100, 14), "footR": (0.15, -0.8, 0.26, 95, 10)}),
        (0.55, prone | {"hip": (0, 0, -0.795)}), (0.75, prone)])))
    supine = {"hip": (0, 0, -0.82), "lean": (-86, 0, 0), "waist": (4, 0, 0), "chest": (4, 0, 0), "look": (-66, 0, -10), "footL": (0.2, 0.62, 0.11, -28, 12), "footR": (0.16, 0.86, 0.1, -58, 14), "groundL": (0.5, -0.5, 0.07, 1), "groundR": (0.24, -0.28, 0.32, 1), "elbowL": (1, -0.4, 0), "elbowR": (1, -0.4, 0)}
    # Hit so hard his feet leave the ground.
    once.append(("blown", 0.9, keyed([
        (0, {"hip": (0, 0, -0.08), "lean": (8, 0, 0), "handL": (0.2, 0.3, 1.3), "handR": (0.12, 0.27, 1.27)}),
        (0.12, {"hip": (0, -0.24, 0.02), "lean": (-14, 6, 10), "waist": (26, 0, 0), "chest": (22, 0, 0), "footL": (0.18, 0.44, 0.44, -10, 4), "footR": (0.16, 0.36, 0.3, 0, 4), "handL": (0.4, 0.55, 1.44), "handR": (0.2, 0.42, 1.3), "look": (26, 0, 0)}),
        (0.3, {"hip": (0, -0.5, -0.36), "lean": (-60, 6, 14), "waist": (14, 0, 0), "chest": (12, 0, 0), "footL": (0.22, 0.42, 0.86, -60, 8), "footR": (0.18, 0.4, 0.66, -50, 8), "handL": (0.55, 0.3, 1.7), "handR": (0.4, 0.3, 1.5), "look": (-20, 0, 0)}),
        (0.5, supine | {"footL": (0.24, 0.5, 0.5, -60, 12), "footR": (0.18, 0.66, 0.34, -60, 14), "look": (-46, 0, 0), "groundR": (0.3, -0.24, 0.24, 1)}),
        (0.9, supine)])))
    once.append(("knocked", 0.8, keyed([
        (0, {"hip": (0, 0, -0.06), "lean": (4, 0, 0), "handL": (0.3, 0.3, 1.25), "handR": (0.2, 0.25, 1.25)}),
        (0.18, {"hip": (0, -0.12, -0.3), "lean": (-32, -6, 0), "waist": (10, 0, 0), "chest": (12, 0, 0), "footL": (0.16, 0.42, 0.2, -20, 5), "footR": (0.16, 0.3, 0.12, -10, 5), "handL": (0.42, 0.34, 1.35), "handR": (0.16, 0.27, 1.27), "look": (4, 0, 0)}),
        (0.4, supine | {"footL": (0.2, 0.66, 0.62, -50, 12), "footR": (0.16, 0.74, 0.5, -60, 14), "look": (-40, 0, 0), "groundR": (0.24, -0.28, 0.32, 1)}),
        (0.8, supine)])))
    flat = supine | {"footL": (0.24, 0.6, 0.1, -10, 12), "footR": (0.2, 0.82, 0.1, -50, 14), "groundR": (0.52, -0.42, 0.07, 1)}
    once.append(("flattened", 0.9, keyed([
        (0, {"hip": (0, -0.12, -0.16), "lean": (2, 0, 0), "handL": (0.2, 0.42, 1.4), "handR": (0.2, 0.42, 1.4), "footL": (0.2, 0.06, 0.1, 0, 10), "footR": (0.2, -0.3, 0.1, 0, 10)}),
        (0.22, {"hip": (0, -0.26, -0.36), "lean": (-34, 6, 8), "waist": (16, 0, 0), "chest": (14, 0, 0), "footL": (0.2, 0.36, 0.2, -18, 8), "footR": (0.2, 0.12, 0.1, -5, 8), "handL": (0.46, 0.3, 1.5), "handR": (0.5, 0.2, 1.42), "look": (6, 0, 0)}),
        (0.46, flat | {"footL": (0.24, 0.62, 0.5, -40, 12), "footR": (0.2, 0.7, 0.36, -50, 14), "look": (-44, 0, 0)}),
        (0.9, flat)])))
    # The holder on a field goal: one knee down, one hand on top of the ball.
    knee = {"hip": (0, -0.05, -0.47), "lean": (34, 0, 20), "waist": (8, 0, 0), "chest": (8, 0, 0), "footL": (0.2, 0.24, 0.1, 0, 10), "footR": (0.14, -0.46, 0.14, 62, 4), "look": (24, 0, 30), "groundL": (0.1, 0.55, 0.3, 1), "groundR": (0.3, 0.36, 0.42, 1), "elbowL": (1, -0.2, 0.2), "elbowR": (1, -0.2, 0.2)}
    loop.append(("holder", 1.6, keyed([(0, knee), (0.8, knee | {"hip": (0, -0.05, -0.475)})], 1.6)))
    once.append(("tackle", 0.7, keyed([
        (0, {"hip": (0, 0, -0.2), "lean": (34, 0, 0), "footL": (0.16, 0.1, 0.12, 5, 0), "footR": (0.16, -0.4, 0.2, 40, 0), "handL": (0.3, 0.46, 1.4), "handR": (0.3, 0.46, 1.4), "elbowL": (1, 0, 0), "elbowR": (1, 0, 0), "look": (-4, 0, 14)}),
        (0.16, {"hip": (0, 0.14, -0.38), "lean": (52, 0, 0), "footL": (0.16, -0.36, 0.16, 50, 0), "footR": (0.16, -0.6, 0.2, 64, 0), "handL": (0.1, 0.44, 1.36), "handR": (0.1, 0.44, 1.32), "elbowL": (1, 0, 0), "elbowR": (1, 0, 0), "look": (12, 0, 24)}),
        (0.4, prone | {"hip": (0, 0.02, -0.79), "lean": (84, 10, 0), "groundL": (0.12, 0.92, 0.16, 1), "groundR": (0.12, 0.96, 0.12, 1), "footL": (0.2, -0.78, 0.26, 95, 14)}),
        (0.7, prone | {"groundL": (0.16, 0.9, 0.12, 1), "groundR": (0.14, 0.94, 0.09, 1)})])))
    fly = {"hip": (0, 0.05, -0.38), "lean": (76, 0, 0), "chest": (-10, 0, 0), "look": (8, 0, 0), "handL": (0.12, 0.2, 2.0), "handR": (0.12, 0.2, 2.0), "elbowL": (1, 0, 0), "elbowR": (1, 0, 0), "footL": (0.12, -0.8, 0.44, 85, 0), "footR": (0.12, -0.72, 0.62, 100, 0)}
    once.append(("dive", 0.7, keyed([(0, fly | {"hip": (0, 0, -0.22), "lean": (44, 0, 0), "footL": (0.12, -0.3, 0.16, 50, 0)}), (0.16, fly), (0.42, prone | {"groundL": (0.2, 1.05, 0.08, 1), "groundR": (0.2, 1.1, 0.08, 1), "look": (30, 0, 0)}), (0.7, prone)])))
    kneel = {"hip": (0, -0.05, -0.42), "lean": (36, 0, 0), "footL": (0.17, 0.22, 0.1, 0, 8), "footR": (0.15, -0.46, 0.14, 60, 4), "groundL": (0.22, 0.28, 0.6, 1), "groundR": (0.26, 0.4, 0.16, 0.8), "look": (6, 0, 0)}
    once.append(("rise", 0.9, keyed([(0, prone), (0.3, prone | {"hip": (0, -0.12, -0.6), "lean": (62, 0, 0), "footL": (0.17, -0.3, 0.16, 50, 8), "footR": (0.16, -0.6, 0.12, 72, 8), "groundL": (0.26, 0.5, 0.07, 1), "groundR": (0.26, 0.5, 0.07, 1), "look": (30, 0, 0)}), (0.55, kneel), (0.9, {"hip": (0, 0, -0.03)})])))
    once.append(("situp", 0.9, keyed([(0, supine), (0.3, supine | {"hip": (0, -0.05, -0.76), "lean": (-26, 0, 0), "waist": (20, 0, 0), "chest": (16, 0, 0), "look": (10, 0, 0), "footL": (0.2, 0.44, 0.1, 0, 12), "footR": (0.18, 0.36, 0.1, 0, 14), "groundL": (0.4, -0.26, 0.08, 1), "groundR": (0.4, -0.26, 0.08, 1)}), (0.6, {"hip": (0, 0.1, -0.42), "lean": (44, 0, 0), "footL": (0.2, 0.3, 0.1, 0, 10), "footR": (0.18, 0.04, 0.12, 20, 10), "groundL": (0.24, 0.3, 0.55, 1), "groundR": (0.24, 0.26, 0.55, 1)}), (0.9, {"hip": (0, 0.05, -0.03), "footL": (0.14, 0.05, 0.1, 0, 8)})])))
    return [(n, d, f, True) for n, d, f in loop] + [(n, d, f, False) for n, d, f in once]


def animate(rig, bones):
    body = Body(rig, bones)
    bpy.context.scene.render.fps = FPS
    rig.animation_data_create()
    for b in rig.pose.bones:
        b.rotation_mode = "QUATERNION"
    for name, seconds, pose, loop in moves():
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        rig.animation_data.action = act
        frames = max(2, round(seconds * FPS))
        last = {}
        for i in range(frames + 1):
            t = seconds * i / frames
            for n, m in body.basis(body.solve(pose(t % seconds if loop else t))).items():
                b, q = rig.pose.bones[n], m.to_quaternion()
                if n in last and last[n].dot(q) < 0:
                    q = -q
                last[n] = q.copy()
                b.rotation_quaternion = q
                b.keyframe_insert("rotation_quaternion", frame=i)
                if n == "hips":
                    b.location = m.to_translation()
                    b.keyframe_insert("location", frame=i)
    rig.animation_data.action = bpy.data.actions["idle"]
    for b in rig.pose.bones:
        b.location, b.rotation_quaternion = (0, 0, 0), Quaternion()
