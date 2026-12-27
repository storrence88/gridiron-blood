"""Models, rigs and animates the football player.

Run with Blender's Python: python art/player.py
Writes art/player.blend to open in Blender and art/out/player.glb for the game.
Meters, Z up, facing -Y, so his left is +X.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shapes import ball, clean, export, fuse, join, limb, link, loft, modify, only, shade, smooth, tube  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ARM = Vector((0.66, 0.0, -0.75)).normalized()
SHOULDER = Vector((0.205, 0.0, 1.46))
ELBOW = SHOULDER + ARM * 0.29
WRIST = ELBOW + ARM * 0.265
HAND = WRIST + ARM * 0.17
HIP, KNEE, ANKLE, TOE = Vector((0.105, 0, 0.94)), Vector((0.115, -0.008, 0.52)), Vector((0.12, 0.012, 0.1)), Vector((0.125, -0.17, 0.03))

BONES = {  # name: (head, tail, parent)
    "hips": ((0, 0, 0.97), (0, 0, 1.07), None),
    "spine": ((0, 0, 1.07), (0, 0, 1.22), "hips"),
    "chest": ((0, 0, 1.22), (0, 0, 1.53), "spine"),
    "neck": ((0, 0.005, 1.53), (0, 0, 1.61), "chest"),
    "head": ((0, 0, 1.61), (0, 0, 1.86), "neck"),
}
for s, x in (("L", 1), ("R", -1)):
    f = Vector((x, 1, 1))
    BONES["arm." + s] = (SHOULDER * f, ELBOW * f, "chest")
    BONES["fore." + s] = (ELBOW * f, WRIST * f, "arm." + s)
    BONES["hand." + s] = (WRIST * f, HAND * f, "fore." + s)
    BONES["seat." + s] = (HIP * f, (HIP + Vector((0, 0.09, -0.04))) * f, "hips")  # turns half as far as the thigh, to keep the hip round
    BONES["thigh." + s] = (HIP * f, KNEE * f, "hips")
    BONES["shin." + s] = (KNEE * f, ANKLE * f, "thigh." + s)
    BONES["foot." + s] = (ANKLE * f, TOE * f, "shin." + s)

# The picture every player wears is 512 by 256. web/figures.js paints it with the same layout.
SHEET = (512, 256)
FRONT, BACK, SLEEVE, HELMET, PANTS, SOCK = (0, 0, 160, 160), (160, 0, 160, 160), (320, 0, 96, 80), (320, 84, 192, 76), (0, 164, 128, 92), (136, 206, 96, 50)
CELLS = ["skin", "shoe", "sole", "glove", "mask", "strap", "eye", "belt", "band", "dark", "sleeve", "lip"]


def cell(name):
    return (136 + CELLS.index(name) * 28 + 13, 164 + 16)


def paint(ob, where):
    """Sets where each face corner looks on the sheet. `where` maps (position, normal) to pixels."""
    uv = ob.data.uv_layers.get("UVMap") or ob.data.uv_layers.new(name="UVMap")
    for p in ob.data.polygons:
        p.use_smooth = True
        for li in p.loop_indices:
            co = ob.data.vertices[ob.data.loops[li].vertex_index].co
            x, y = where(co, p) if callable(where) else where
            uv.data[li].uv = (x / SHEET[0], 1 - y / SHEET[1])
    return ob


def rig(ob, rule):
    """Binds each vertex with weights from `rule(position) -> {bone: weight}`."""
    groups = {b: ob.vertex_groups.new(name=b) for b in BONES}
    for v in ob.data.vertices:
        w = {b: x for b, x in rule(v.co).items() if x > 0.002}
        total = sum(w.values())
        for b, x in w.items():
            groups[b].add([v.index], x / total, "REPLACE")
    return ob


def side(co):
    return "L" if co.x > 0 else "R"


def trunk(co):
    a, b = smooth(1.02, 1.12, co.z), smooth(1.16, 1.3, co.z)
    return {"hips": 1 - a, "spine": a * (1 - b), "chest": a * b}


def arm_rule(co):
    s = side(co)
    t = (Vector((abs(co.x), co.y, co.z)) - SHOULDER).dot(ARM)
    up, low, hand = smooth(-0.045, 0.085, t), smooth(0.245, 0.335, t), smooth(0.525, 0.585, t)
    out = {b: w * (1 - up) for b, w in trunk(co).items()}
    out |= {"arm." + s: up * (1 - low), "fore." + s: up * low * (1 - hand), "hand." + s: up * low * hand}
    return out


def leg_rule(co):
    s, o = side(co), "R" if co.x > 0 else "L"
    down = 1 - smooth(0.8 - 0.05 * smooth(-0.06, 0.07, co.y), 1.01, co.z)
    seat, thigh = 1 - abs(2 * down - 1), max(0, 2 * down - 1)
    knee, ankle = 1 - smooth(0.465, 0.575, co.z), 1 - smooth(0.075, 0.14, co.z)
    share = 0.5 + 0.5 * smooth(0, 0.045, abs(co.x))
    out = {"hips": max(0, 1 - 2 * down), "shin." + s: thigh * knee * (1 - ankle), "foot." + s: thigh * knee * ankle}
    for leg, part in ((s, share), (o, 1 - share)):
        out |= {"seat." + leg: seat * part, "thigh." + leg: thigh * (1 - knee) * part}
    # Four bones to a corner is all the game's graphics allow.
    return dict(sorted(out.items(), key=lambda x: -x[1])[:4])


def model():
    parts = []

    def add(ob, where, rule):
        parts.append(rig(paint(ob, where), rule))

    # Jersey over shoulder pads.
    y, d = (1, 0, 0), (0, 1, 0)
    cloth = [loft("torso", [((0, 0.0, 1.0), 0.15, 0.104, y, d, 2.3), ((0, 0.0, 1.06), 0.153, 0.108, y, d, 2.3), ((0, 0, 1.15), 0.162, 0.112, y, d, 2.3), ((0, -0.004, 1.26), 0.183, 0.128, y, d, 2.4),
                            ((0, -0.004, 1.36), 0.205, 0.142, y, d, 2.5), ((0, 0, 1.44), 0.2, 0.138, y, d, 2.4), ((0, 0.006, 1.51), 0.135, 0.108), ((0, 0.01, 1.555), 0.084, 0.084)], 24)]
    cloth.append(ball("plate", (0, -0.055, 1.4), (0.2, 0.1, 0.1)))
    cloth.append(ball("blade", (0, 0.06, 1.41), (0.205, 0.095, 0.11)))
    cloth.append(ball("yoke", (0, 0.004, 1.472), (0.245, 0.118, 0.062)))
    for f in (1, -1):
        turn = Matrix.Rotation(f * 0.36, 3, "Y")
        cloth.append(ball("cap", (f * 0.195, 0, 1.478), (0.13, 0.128, 0.06), turn=turn))
        cloth.append(ball("epaulet", (f * 0.258, 0, 1.435), (0.058, 0.102, 0.075), turn=turn))
        a, b = SHOULDER * Vector((f, 1, 1)), ELBOW * Vector((f, 1, 1))
        cloth.append(limb("sleeve", a, b, [(-0.1, 0.07, 0.085), (0.2, 0.08, 0.09), (0.45, 0.073, 0.08), (0.64, 0.068, 0.074)], 14))
    jersey = fuse("jersey", cloth, 0.0085, 2100, 9)

    def jersey_uv(co, p):
        t = (Vector((abs(co.x), co.y, co.z)) - SHOULDER).dot(ARM)
        c = p.center
        if (Vector((abs(c.x), c.y, c.z)) - SHOULDER).dot(ARM) > 0.055 and abs(c.x) > 0.2:
            x0, y0, w, h = SLEEVE
            return x0 + 4 + (w - 8) * (0.5 + co.y / 0.24), y0 + 4 + (h - 8) * min(1, max(0, (t - 0.03) / 0.165))
        x0, y0, w, h = FRONT if c.y < 0 else BACK
        u = co.x / 0.52 * (1 if c.y < 0 else -1)
        return x0 + w * min(0.98, max(0.02, 0.5 + u)), y0 + h * min(0.98, max(0.02, (1.555 - co.z) / 0.58))

    def jersey_rule(co):
        t = (Vector((abs(co.x), co.y, co.z)) - SHOULDER).dot(ARM)
        up = smooth(-0.02, 0.12, t) * smooth(0.12, 0.23, abs(co.x))
        return {b: w * (1 - up) for b, w in trunk(co).items()} | {"arm." + side(co): up}

    add(jersey, jersey_uv, jersey_rule)
    add(loft("collar", [((0, 0.006, 1.53), 0.088, 0.09), ((0, 0.004, 1.556), 0.082, 0.082), ((0, 0.004, 1.55), 0.066, 0.068)], 16, (False, False)), cell("band"), lambda co: {"chest": 1})

    # Pants with thigh and knee pads.
    legs = [loft("seat", [((0, 0.004, 1.025), 0.156, 0.112, y, d, 2.3), ((0, 0.01, 0.97), 0.17, 0.128, y, d, 2.3), ((0, 0.014, 0.9), 0.178, 0.135, y, d, 2.3), ((0, 0.01, 0.84), 0.13, 0.1)], 20)]
    for f in (1, -1):
        m = Vector((f, 1, 1))
        legs.append(ball("glute", (f * 0.078, 0.07, 0.915), (0.088, 0.085, 0.1)))
        legs.append(limb("thigh", HIP * m, KNEE * m, [(-0.02, 0.09, 0.105), (0.15, 0.097, 0.112), (0.4, 0.09, 0.102, -0.006), (0.7, 0.073, 0.082), (0.9, 0.062, 0.07), (1.08, 0.06, 0.064), (1.18, 0.057, 0.06)], 16))
        legs.append(ball("pad", (f * 0.115, -0.078, 0.77), (0.056, 0.035, 0.092)))
        legs.append(ball("kneepad", (f * 0.115, -0.055, 0.52), (0.046, 0.03, 0.056)))
    pants = fuse("pants", legs, 0.0085, 1500, 5)

    def pants_uv(co, p):
        x0, y0, w, h = PANTS
        c = p.center
        def around(q):  # zero at the outside seam, where the stripe runs
            return math.atan2(q.y, q.x * math.copysign(1, c.x) - 0.115 + 0.06 * smooth(0.78, 0.98, q.z))
        a, middle = around(co), around(c)
        a += 2 * math.pi * round((middle - a) / (2 * math.pi))  # keep each face on one side of the inseam
        a = max(-math.pi, min(math.pi, a))
        return x0 + w * (0.5 + 0.48 * a / math.pi), y0 + 3 + (h - 6) * min(1, max(0, (1.03 - co.z) / 0.58))

    add(pants, pants_uv, leg_rule)
    add(loft("belt", [((0, 0.003, 1.0), 0.166, 0.12, y, d, 2.3), ((0, 0.003, 1.034), 0.163, 0.117, y, d, 2.3)], 24, (False, False)), cell("belt"), trunk)

    for f in (1, -1):
        m = Vector((f, 1, 1))
        a, b, c, e = SHOULDER * m, ELBOW * m, WRIST * m, HAND * m
        along = (c - a).length
        # Arm: biceps, elbow, forearm, wrist.
        add(limb("arm", a, c, [(0.2, 0.05, 0.056), (0.3, 0.054, 0.06, -0.004), (0.42, 0.049, 0.053, -0.002), (0.5, 0.042, 0.045), (0.55, 0.043, 0.046, 0.003), (0.66, 0.047, 0.047), (0.8, 0.039, 0.038), (0.93, 0.03, 0.028), (1.02, 0.028, 0.026)], 12), cell("skin"), arm_rule)
        add(limb("wristband", a, c, [(0.885, 0.036, 0.034), (0.895, 0.039, 0.037), (0.965, 0.036, 0.034), (0.975, 0.03, 0.03)], 12, caps=(False, False)), cell("band"), arm_rule)
        # Hand: a palm, four fingers a little curled toward the palm, and a thumb. The palm faces his leg.
        fw, back = Vector((0, -1, 0)), (Vector((f * 0.75, 0, 0.66))).normalized()
        axis = (e - c).normalized()
        hand = [loft("palm", [(c - axis * 0.04, 0.034, 0.034, fw, back), (c + axis * 0.0, 0.031, 0.029, fw, back), (c + axis * 0.03, 0.036, 0.022, fw, back), (c + axis * 0.07, 0.045, 0.02, fw, back, 2.6), (c + axis * 0.1, 0.044, 0.016, fw, back, 2.6)], 10)]
        for i in range(4):
            o = c + axis * 0.092 + fw * (0.033 - i * 0.022)
            n = [1, 1.1, 1.03, 0.82][i]
            p1 = o + axis * 0.035 * n - back * 0.006
            p2 = p1 + axis * 0.026 * n - back * 0.014
            p3 = p2 + axis * 0.014 * n - back * 0.018
            hand.append(tube("finger", [o, p1, p2, p3], 0.0112, 6))
        th = c + axis * 0.03 + fw * 0.034
        hand.append(tube("thumb", [th, th + axis * 0.026 + fw * 0.024 - back * 0.008, th + axis * 0.056 + fw * 0.03 - back * 0.018], 0.0125, 6))
        add(join("hand", hand), cell("glove"), lambda co, s="L" if f > 0 else "R", c=c, axis=axis: {"fore." + s: 1 - smooth(-0.02, 0.03, (co - c).dot(axis)), "hand." + s: smooth(-0.02, 0.03, (co - c).dot(axis))})

        # Sock over the calf, then the shoe.
        k, n = KNEE * m, ANKLE * m

        def sock_uv(co, p):
            x0, y0, w, h = SOCK
            return x0 + w / 2, y0 + 2 + (h - 4) * min(1, max(0, (0.5 - co.z) / 0.42))

        add(limb("sock", k, n, [(0.0, 0.05, 0.052), (0.16, 0.053, 0.056, 0.008), (0.32, 0.056, 0.062, 0.018), (0.5, 0.05, 0.054, 0.014), (0.72, 0.038, 0.042, 0.004), (0.9, 0.034, 0.038), (1.05, 0.036, 0.044)], 14), sock_uv, leg_rule)
        x, up = (1, 0, 0), (0, 0, 1)
        fx = f * 0.122
        add(loft("shoe", [((fx, 0.078, 0.062), 0.022, 0.034, x, up), ((fx, 0.06, 0.066), 0.036, 0.048, x, up, 2.5), ((fx, 0.02, 0.074), 0.041, 0.062, x, up, 2.4), ((fx, -0.03, 0.066), 0.043, 0.052, x, up, 2.5),
                          ((fx + f * 0.004, -0.09, 0.05), 0.05, 0.036, x, up, 2.7), ((fx + f * 0.004, -0.145, 0.042), 0.047, 0.027, x, up, 2.6), ((fx, -0.182, 0.036), 0.03, 0.017, x, up)], 12), cell("shoe"), lambda co, s="L" if f > 0 else "R": {"foot." + s: 1})
        add(loft("sole", [((fx, 0.084, 0.02), 0.022, 0.01, x, up, 3), ((fx, 0.02, 0.02), 0.039, 0.012, x, up, 3), ((fx, -0.03, 0.02), 0.038, 0.01, x, up, 3), ((fx + f * 0.004, -0.1, 0.02), 0.046, 0.01, x, up, 3), ((fx, -0.176, 0.024), 0.026, 0.009, x, up, 3)], 10), cell("sole"), lambda co, s="L" if f > 0 else "R": {"foot." + s: 1})

    # Neck and face.
    head = lambda co: {"head": 1}  # noqa: E731
    add(loft("neck", [((0, 0.012, 1.5), 0.066, 0.068), ((0, 0.006, 1.57), 0.06, 0.064), ((0, -0.004, 1.65), 0.06, 0.066)], 12), cell("skin"), lambda co: {"chest": 1 - smooth(1.5, 1.57, co.z), "neck": smooth(1.5, 1.57, co.z)})
    face = [ball("skull", (0, -0.006, 1.725), (0.078, 0.098, 0.108), 16, 12), ball("jaw", (0, -0.045, 1.652), (0.055, 0.058, 0.048), 12, 8), tube("nose", [(0, -0.098, 1.722), (0, -0.112, 1.7), (0, -0.117, 1.685)], 0.0125, 6), ball("brow", (0, -0.078, 1.742), (0.06, 0.028, 0.018), 10, 6)]
    add(join("face", face), cell("skin"), head)
    for f in (1, -1):
        add(ball("eye", (f * 0.03, -0.097, 1.722), (0.012, 0.007, 0.006), 8, 5), cell("eye"), head)
    add(ball("mouth", (0, -0.099, 1.655), (0.02, 0.006, 0.0045), 8, 5), cell("lip"), head)

    # Helmet: a shell whose lower edge is the brow in front and the jaw at the sides.
    mid, rad = Vector((0, 0.008, 1.735)), Vector((0.126, 0.156, 0.142))
    rows, cols, verts, faces = 11, 36, [], []
    for i in range(rows + 1):
        for j in range(cols):
            a = 2 * math.pi * j / cols  # zero at the front
            front = abs((a + math.pi) % (2 * math.pi) - math.pi)
            edge = math.radians(14) if front < 0.8 else math.radians(14 + (-62 - 14) * smooth(0.8, 1.12, front))
            if front > 1.7:
                edge = math.radians(-62 + 17 * smooth(1.7, 2.4, front))
            el = math.pi / 2 + (edge - math.pi / 2) * (i / rows if i else 0.02)
            r = 1 + 0.05 * smooth(-0.2, -0.9, el) * (front > 0.8)
            ce = math.cos(el) ** 0.94
            verts.append(mid + Vector((math.sin(a) * ce * rad.x * r, -math.cos(a) * ce * rad.y * r, math.sin(el) * rad.z)))
    for i in range(rows):
        for j in range(cols):
            k = (j + 1) % cols
            faces.append((i * cols + j, (i + 1) * cols + j, (i + 1) * cols + k, i * cols + k))
    faces.append(tuple(range(cols)))
    me = bpy.data.meshes.new("helmet")
    me.from_pydata(verts, [], faces)
    helmet = link("helmet", me)
    modify(helmet, "SOLIDIFY", thickness=0.012, offset=-1)

    def helmet_uv(co, p):
        x0, y0, w, h = HELMET
        q = co - mid
        inside = p.normal.dot(p.center - mid) < 0
        if inside:
            return cell("dark")
        rise = math.hypot(max(0.0, q.z / rad.z + 0.25), 1.7 * max(0.0, abs(q.y / rad.y) - 0.4))
        a = math.atan2(q.x / rad.x, rise)  # around the crown, stripe at zero
        return x0 + w * (0.5 + 0.49 * max(-1, min(1, a / 1.9))), y0 + 3 + (h - 6) * min(1, max(0, 0.5 + q.y / 0.33))

    add(helmet, helmet_uv, head)
    for f in (1, -1):
        add(ball("earhole", (f * 0.1295, 0.012, 1.7), (0.004, 0.013, 0.015), 8, 6), cell("dark"), head)
    # Face mask.
    bars = []
    for z, reach, wide in ((1.7, 0.2, 0.118), (1.662, 0.207, 0.118), (1.622, 0.195, 0.108)):
        pts = []
        for i in range(9):
            a = math.radians(-78 + 156 * i / 8)
            pts.append((math.sin(a) * wide * 1.02, -math.cos(a) * reach * 0.98 - 0.006, z - 0.012 * math.cos(a)))
        bars.append(tube("bar", pts, 0.0062, 5))
    for f in (1, -1):
        bars.append(tube("bar", [(f * 0.036, -0.152, 1.775), (f * 0.038, -0.19, 1.735), (f * 0.038, -0.202, 1.69), (f * 0.036, -0.202, 1.65), (f * 0.034, -0.186, 1.612)], 0.0062, 5))
        bars.append(tube("bar", [(f * 0.113, -0.058, 1.712), (f * 0.117, -0.045, 1.66), (f * 0.106, -0.045, 1.614)], 0.0062, 5))
    add(join("mask", bars), cell("mask"), head)
    strap = [ball("cup", (0, -0.092, 1.616), (0.03, 0.02, 0.02), 10, 6)]
    for f in (1, -1):
        strap.append(tube("strap", [(f * 0.024, -0.094, 1.617), (f * 0.075, -0.06, 1.632), (f * 0.112, -0.012, 1.655)], 0.0065, 4))
    add(join("strap", strap), cell("strap"), head)

    # Shade the creases once, here, so the game doesn't have to.
    man = join("player", parts)
    man.data.name = "player"
    man.data.validate()
    modify(man, "TRIANGULATE")
    me = man.data
    shade(man, 0.25)

    # A second body for linemen: thicker everywhere, with a belly.
    man.shape_key_add(name="Basis")
    big = man.shape_key_add(name="heavy")
    axis = lambda a, b, p: a + (b - a) * min(1, max(0, (p - a).dot(b - a) / (b - a).length_squared))  # noqa: E731
    for v in me.vertices:
        c = v.co
        f = Vector((1 if c.x > 0 else -1, 1, 1))
        t = (Vector((abs(c.x), c.y, c.z)) - SHOULDER).dot(ARM)
        if c.z > 1.58:
            move = Vector((0, 0, 0))
        elif abs(c.x) > 0.2 and t > 0.02 and c.z > 0.7 and t < 0.56:
            move = (c - axis(SHOULDER * f, WRIST * f, c)) * 0.27 + Vector((f.x * 0.028, 0, 0))
        elif abs(c.x) > 0.3 and c.z > 0.7:
            move = Vector((f.x * 0.028, 0, 0))
        elif c.z > 0.97:
            belly = smooth(1.42, 1.16, c.z) * smooth(0.9, 1.05, c.z)
            move = Vector((c.x * (0.14 + 0.16 * belly), c.y * (0.12 + 0.2 * belly) - (0.05 * belly if c.y < 0 else 0), 0))
        elif c.z > 0.13:
            fade = smooth(0.84, 0.97, c.z)
            around = c - axis(HIP * f, KNEE * f, c) if c.z > KNEE.z else c - axis(KNEE * f, ANKLE * f, c)
            move = Vector((around.x, around.y, 0)) * 0.2 * (1 - fade) + Vector((c.x * 0.2, c.y * 0.2 - (0.02 if c.y < 0 else 0), 0)) * fade
        else:
            move = Vector((0, 0, 0))
        big.data[v.index].co = c + move
    return man


def skeleton():
    data = bpy.data.armatures.new("rig")
    ob = link("rig", data)
    only([ob])
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (head, tail, parent) in BONES.items():
        b = data.edit_bones.new(name)
        b.head, b.tail = head, tail
        b.roll = 0
        if parent:
            b.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return ob


if __name__ == "__main__":
    clean()
    man = model()
    bones = skeleton()
    man.parent = bones
    man.modifiers.new("rig", "ARMATURE").object = bones
    mat = bpy.data.materials.new("player")
    man.data.materials.clear()
    man.data.materials.append(mat)
    from moves import animate  # noqa: E402
    animate(bones, BONES)
    print("triangles", len(man.data.polygons), "vertices", len(man.data.vertices))
    os.makedirs(HERE + "/out", exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=HERE + "/player.blend", compress=True)
    export(HERE + "/out/player.glb", [bones, man], export_animation_mode="ACTIONS", export_morph_normal=False, export_vertex_color="ACTIVE", export_force_sampling=True, export_frame_step=1, export_optimize_animation_size=False)
