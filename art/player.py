"""Models, rigs and animates the football player.

Run with Blender's Python: python art/player.py
Writes art/player.blend to open in Blender, art/out/player.glb for the game, and
art/out/player_folds.jpg, the fine wrinkles, seams and muscles baked from a much denser sculpt.
Meters, Z up, facing -Y, so his left is +X.
"""
import math
import os
import sys

import bpy
import bmesh  # only after bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shapes import ball, bake, clean, copy, drape, export, fuse, join, limb, link, loft, melt, modify, only, shade, smooth, swell, thin, tube  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ARM = Vector((0.66, 0.0, -0.75)).normalized()
SHOULDER = Vector((0.205, 0.0, 1.46))
ELBOW = SHOULDER + ARM * 0.29
WRIST = ELBOW + ARM * 0.265
HAND = WRIST + ARM * 0.17
HIP, KNEE, ANKLE, TOE = Vector((0.105, 0, 0.94)), Vector((0.115, -0.008, 0.52)), Vector((0.12, 0.012, 0.1)), Vector((0.125, -0.17, 0.03))
SINK = Vector((0, 0.004, -0.026))  # the head sits down between the pads

BONES = {  # name: (head, tail, parent)
    "hips": ((0, 0, 0.97), (0, 0, 1.07), None),
    "spine": ((0, 0, 1.07), (0, 0, 1.22), "hips"),
    "chest": ((0, 0, 1.22), (0, 0, 1.51), "spine"),
    "neck": ((0, 0.005, 1.51), (0, 0, 1.585), "chest"),
    "head": ((0, 0, 1.585), (0, 0, 1.835), "neck"),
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

# The picture every player wears is 512 by 424. web/figures.js paints it with the same layout.
SHEET = (512, 424)
FRONT, BACK, SLEEVE, HELMET = (0, 0, 170, 170), (170, 0, 170, 170), (340, 0, 172, 84), (340, 86, 172, 84)
PANTS, SOCK, ARM_L, ARM_R = (0, 172, 190, 112), (192, 172, 90, 60), (284, 172, 112, 112), (398, 172, 112, 112)
FACE, SHOE = (0, 286, 124, 124), (126, 286, 110, 70)
# Plain colors, one square each. From "visor" on, each is a piece of gear a man may or may not wear.
CELLS = ["skin", "sole", "stud", "glove", "palm", "mask", "strap", "eye", "white", "belt", "band", "dark", "bumper",
         "visor", "towel", "elbow", "knee", "hair", "cage", "card"]


def cell(name):
    i = CELLS.index(name)
    return (240 + (i % 13) * 20 + 10, 288 + (i // 13) * 20 + 10)


GEAR = {cell(name) for name in CELLS[CELLS.index("visor"):]}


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
        w = dict(sorted(w.items(), key=lambda x: -x[1])[:4])  # four bones to a corner is all the game's graphics allow
        total = sum(w.values())
        for b, x in w.items():
            groups[b].add([v.index], x / total, "REPLACE")
    return ob


def side(co):
    return "L" if co.x > 0 else "R"


def trunk(co):
    a, b = smooth(1.02, 1.12, co.z), smooth(1.16, 1.3, co.z)
    return {"hips": 1 - a, "spine": a * (1 - b), "chest": a * b}


def down_arm(co):
    return (Vector((abs(co.x), co.y, co.z)) - SHOULDER).dot(ARM)


def arm_rule(co):
    s = side(co)
    t = down_arm(co)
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
    return out


def jersey_rule(co):
    up = smooth(-0.02, 0.12, down_arm(co)) * smooth(0.12, 0.23, abs(co.x))
    return {b: w * (1 - up) for b, w in trunk(co).items()} | {"arm." + side(co): up}


X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
parts = []  # the finished pieces, each with its dense twin to bake from, if it has one, and whether it is optional gear


def add(ob, where, rule, dense=None):
    parts.append((rig(paint(ob, where), rule), dense, isinstance(where, tuple) and where in GEAR))
    return ob


def sculpt(dense, tris, where, rule):
    """Adds a light copy of a dense sculpt, which keeps the shape while the picture keeps the detail."""
    return add(thin(copy(dense, dense.name + "_light"), tris), where, rule, dense)


def cover(dense, name, span, lo, hi, off, tris, inside=None):
    """A band of padding cut from the shape underneath, so it fits like a sleeve. `span` measures a point along the limb, and its axis."""
    far, axis = span
    ob = copy(dense, name)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not lo < far(v.co) < hi or (inside and not inside(v.co))], context="VERTS")
    for v in bm.verts:  # cut it straight
        if v.is_boundary:
            v.co += axis * ((lo if far(v.co) < (lo + hi) / 2 else hi) - far(v.co))
    bm.to_mesh(ob.data)
    bm.free()
    swell(ob, off)
    thin(ob, tris)
    # Turn the open edges in, so it has some thickness.
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    rim = [e for e in bm.edges if e.is_boundary]
    normals = {v: v.normal.copy() for e in rim for v in e.verts}
    made = bmesh.ops.extrude_edge_only(bm, edges=rim)["geom"]
    old = {tuple(round(x, 6) for x in v.co): n for v, n in normals.items()}
    for v in made:
        if isinstance(v, bmesh.types.BMVert):
            v.co -= old.get(tuple(round(x, 6) for x in v.co), Vector()) * off * 1.3
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def jersey():
    # What's underneath: a lean trunk with shoulder pads strapped on.
    under = [loft("torso", [((0, 0.0, 0.98), 0.146, 0.1, X, Y, 2.3), ((0, 0.0, 1.06), 0.145, 0.102, X, Y, 2.3), ((0, 0, 1.15), 0.154, 0.107, X, Y, 2.3), ((0, -0.004, 1.25), 0.176, 0.12, X, Y, 2.4),
                            ((0, -0.004, 1.34), 0.198, 0.132, X, Y, 2.5), ((0, 0, 1.43), 0.2, 0.132, X, Y, 2.4), ((0, 0.006, 1.5), 0.14, 0.112), ((0, 0.01, 1.545), 0.09, 0.09)], 28)]
    for f in (1, -1):
        turn = Matrix.Rotation(f * 0.3, 3, "Y")
        under.append(ball("arch", (f * 0.13, 0.0, 1.492), (0.15, 0.128, 0.05), turn=turn))
        under.append(ball("cap", (f * 0.216, 0, 1.476), (0.096, 0.118, 0.049), turn=Matrix.Rotation(f * 0.42, 3, "Y")))
        under.append(ball("epaulet", (f * 0.26, 0, 1.432), (0.043, 0.1, 0.08), turn=Matrix.Rotation(f * 0.36, 3, "Y")))
        a, b = SHOULDER * Vector((f, 1, 1)), ELBOW * Vector((f, 1, 1))
        under.append(limb("sleeve", a, b, [(-0.1, 0.06, 0.075), (0.2, 0.074, 0.08), (0.45, 0.069, 0.075), (0.63, 0.064, 0.069)], 16))
    for y, z in ((-0.05, 1.4), (0.052, 1.405)):  # the breastplate and the back plate, flat with rounded corners
        under.append(loft("plate", [((0, y * 0.9, z - 0.135), 0.14, 0.066, X, Y, 3.4), ((0, y, z - 0.12), 0.165, 0.076, X, Y, 3.4), ((0, y, z - 0.03), 0.192, 0.088, X, Y, 3.2), ((0, y, z + 0.05), 0.196, 0.082, X, Y, 3), ((0, y * 0.8, z + 0.095), 0.17, 0.07, X, Y, 2.6)], 32))
    under = melt("under", under, 0.006, 5)
    cloth = copy(under, "jersey")
    swell(cloth, 0.004)

    def hold(co):
        t = down_arm(co)
        sleeve = smooth(0.135, 0.165, t) if abs(co.x) > 0.24 else 0
        return max(smooth(1.02, 0.995, co.z), smooth(1.515, 1.54, co.z), sleeve)

    drape(cloth, under, 0.07, hold, 34, stiff=9, bend=0.25)
    modify(cloth, "SMOOTH", factor=0.4, iterations=1)
    bpy.data.objects.remove(under)

    def where(co, p):
        t = down_arm(co)
        c = p.center
        if down_arm(c) > 0.055 and abs(c.x) > 0.2:
            x0, y0, w, h = SLEEVE
            return x0 + 4 + (w - 8) * (0.5 + co.y * math.copysign(1, c.x) / 0.24), y0 + 4 + (h - 8) * min(1, max(0, (t - 0.03) / 0.165))
        x0, y0, w, h = FRONT if c.y < 0 else BACK
        u = co.x / 0.52 * (1 if c.y < 0 else -1)
        return x0 + w * min(0.98, max(0.02, 0.5 + u)), y0 + h * min(0.98, max(0.02, (1.555 - co.z) / 0.58))

    sculpt(cloth, 3400, where, jersey_rule)
    chest = lambda co: {"chest": 1}  # noqa: E731
    # A ribbed collar with a dip at the throat.
    dip = lambda z, r, d: [(math.sin(a) * r[0], 0.008 - math.cos(a) * r[1], z - d * max(0, math.cos(a)) ** 3) for a in (2 * math.pi * i / 24 for i in range(25))]  # noqa: E731
    add(tube("collar", dip(1.543, (0.094, 0.095), 0.03), 0.012, 6, (False, False)), cell("band"), chest)


def pants():
    legs = [loft("seat", [((0, 0.004, 1.03), 0.15, 0.106, X, Y, 2.3), ((0, 0.01, 0.97), 0.165, 0.122, X, Y, 2.3), ((0, 0.014, 0.9), 0.172, 0.128, X, Y, 2.3), ((0, 0.01, 0.84), 0.125, 0.095)], 24)]
    for f in (1, -1):
        m = Vector((f, 1, 1))
        legs.append(ball("glute", (f * 0.082, 0.075, 0.91), (0.088, 0.088, 0.1)))
        legs.append(limb("thigh", HIP * m, KNEE * m, [(-0.02, 0.085, 0.1), (0.15, 0.09, 0.104), (0.4, 0.082, 0.094, -0.004), (0.7, 0.066, 0.074), (0.9, 0.056, 0.063), (1.0, 0.056, 0.06), (1.14, 0.053, 0.056), (1.2, 0.052, 0.055)], 18))
        legs.append(ball("outer quad", (f * 0.152, -0.03, 0.74), (0.048, 0.06, 0.15)))
        legs.append(ball("front quad", (f * 0.112, -0.058, 0.76), (0.048, 0.045, 0.15)))
        legs.append(ball("teardrop", (f * 0.083, -0.04, 0.615), (0.036, 0.04, 0.062)))
        legs.append(ball("hamstring", (f * 0.115, 0.055, 0.74), (0.058, 0.045, 0.14)))
        # The edges of the thigh and knee pads show through.
        legs.append(loft("pad", [((f * 0.12, -0.09, 0.69), 0.032, 0.012, X, Y, 2.6), ((f * 0.12, -0.093, 0.715), 0.048, 0.018, X, Y, 2.6), ((f * 0.119, -0.095, 0.78), 0.054, 0.02, X, Y, 2.6), ((f * 0.117, -0.097, 0.84), 0.048, 0.018, X, Y, 2.6), ((f * 0.117, -0.092, 0.865), 0.032, 0.012, X, Y, 2.6)], 16))
        legs.append(ball("kneepad", (f * 0.115, -0.047, 0.525), (0.04, 0.022, 0.052)))
    under = melt("bare", legs, 0.006, 3)
    cloth = copy(under, "pants")
    swell(cloth, 0.003)

    def hold(co):
        return max(smooth(1.0, 1.02, co.z), smooth(0.475, 0.455, co.z), 0.02 * smooth(0.6, 0.9, co.z))

    drape(cloth, under, 0.035, hold, 30, stiff=14, bend=0.3)
    modify(cloth, "SMOOTH", factor=0.4, iterations=1)
    bpy.data.objects.remove(under)

    def where(co, p):
        x0, y0, w, h = PANTS
        c = p.center
        def around(q):  # zero at the outside seam, where the stripe runs
            return math.atan2(q.y, q.x * math.copysign(1, c.x) - 0.115 + 0.06 * smooth(0.78, 0.98, q.z))
        a, middle = around(co), around(c)
        a += 2 * math.pi * round((middle - a) / (2 * math.pi))  # keep each face on one side of the inseam
        a = max(-math.pi, min(math.pi, a))
        return x0 + w * (0.5 + 0.48 * a / math.pi), y0 + 3 + (h - 6) * min(1, max(0, (1.03 - co.z) / 0.58))

    sculpt(cloth, 2500, where, leg_rule)
    # A lineman's knee brace: a sleeve over the pants, with a hinge on the outside.
    for f in (1, -1):
        m = Vector((f, 1, 1))
        brace = [cover(cloth, "brace", (lambda co: co.z, Vector((0, 0, 1))), 0.45, 0.605, 0.006, 360, lambda co: co.x * f > 0),
                 ball("hinge", (f * 0.181, 0, 0.525), (0.012, 0.024, 0.024), 10, 6), tube("bar", [(f * 0.184, 0, 0.6), (f * 0.183, 0, 0.525), (f * 0.176, 0, 0.45)], 0.008, 5)]
        add(join("brace", brace), cell("knee"), leg_rule)
    add(loft("belt", [((0, 0.003, 0.994), 0.152, 0.109, X, Y, 2.3), ((0, 0.003, 0.999), 0.159, 0.116, X, Y, 2.3), ((0, 0.003, 1.029), 0.156, 0.113, X, Y, 2.3), ((0, 0.003, 1.034), 0.146, 0.103, X, Y, 2.3)], 28, (False, False)), cell("belt"), trunk)
    add(loft("buckle", [((0, -0.113, 1.0), 0.02, 0.004, X, Y, 4), ((0, -0.116, 1.004), 0.022, 0.006, X, Y, 4), ((0, -0.115, 1.026), 0.022, 0.006, X, Y, 4), ((0, -0.112, 1.03), 0.02, 0.004, X, Y, 4)], 8), cell("mask"), trunk)
    # A towel tucked into the front of the belt.
    rows = []
    for i in range(7):
        z, sway = 1.012 - i * 0.043, 0.006 * math.sin(i * 1.3)
        rows.append(((0.062 + sway, -0.12 - 0.012 * smooth(0, 3, i) + 0.004 * math.cos(i), z), 0.026 + 0.022 * smooth(0, 5, i), 0.006 + 0.003 * math.sin(i * 1.9), (1, 0.12 * math.sin(i * 0.9), 0), Y, 3))
    add(loft("towel", rows, 10), cell("towel"), lambda co: {"hips": smooth(0.78, 1.0, co.z), "seat.L": 1 - smooth(0.78, 1.0, co.z)})


def arm(f):
    m = Vector((f, 1, 1))
    a, c, s = SHOULDER * m, WRIST * m, "L" if f > 0 else "R"
    axis, fw = (c - a).normalized(), Vector((0, -1, 0))
    out = fw.cross(axis) * f
    if out.x * f < 0:
        out = -out
    turn = Matrix((out, fw, axis)).transposed()

    def muscle(t, o, y, r):
        return ball("muscle", a + axis * t + out * o + fw * y, r, 16, 12, turn)

    bulk = [limb("bone", a, c, [(0.08, 0.04, 0.044), (0.3, 0.041, 0.045), (0.5, 0.037, 0.04), (0.55, 0.036, 0.039), (0.7, 0.037, 0.036), (0.86, 0.03, 0.028), (0.96, 0.0285, 0.0235), (1.06, 0.03, 0.024)], 16),
            muscle(0.075, 0.018, 0.0, (0.05, 0.062, 0.085)),    # deltoid
            muscle(0.175, 0.002, 0.026, (0.035, 0.034, 0.078)),  # biceps
            muscle(0.145, -0.004, -0.03, (0.037, 0.034, 0.09)),  # triceps, long head
            muscle(0.16, 0.026, -0.018, (0.026, 0.032, 0.07)),   # triceps, outer head
            muscle(0.285, 0.004, -0.03, (0.02, 0.016, 0.026)),   # point of the elbow
            muscle(0.345, 0.016, 0.014, (0.028, 0.03, 0.085)),   # top of the forearm
            muscle(0.36, -0.016, 0.002, (0.03, 0.034, 0.09)),    # inside of the forearm
            muscle(0.37, 0.006, -0.02, (0.026, 0.022, 0.09))]
    dense = melt("arm" + s, bulk, 0.0042, 4)
    x0, y0, w, h = ARM_L if f > 0 else ARM_R

    def where(co, p):
        def around(q):
            r = q - a - axis * (q - a).dot(axis)
            return math.atan2(r.dot(out), r.dot(fw))  # zero in front, a quarter turn at the outside
        u, middle = around(co), around(p.center)
        u += 2 * math.pi * round((middle - u) / (2 * math.pi))
        return x0 + w * (0.5 + 0.47 * max(-1, min(1, u / math.pi))), y0 + 3 + (h - 6) * min(1, max(0, ((co - a).dot(axis) - 0.08) / 0.48))

    sculpt(dense, 760, where, arm_rule)
    along = (lambda co: (co - a).dot(axis), axis)
    add(cover(dense, "wristband", along, 0.49, 0.545, 0.004, 120), cell("band"), arm_rule)
    add(cover(dense, "elbow pad", along, 0.235, 0.355, 0.004, 300), cell("elbow"), arm_rule)
    if f > 0:
        add(cover(dense, "play card", along, 0.4, 0.5, 0.0065, 160), cell("card"), arm_rule)

    # Hand: a palm, four fingers a little curled toward the palm, and a thumb. The palm faces his leg.
    back = (Vector((f * 0.75, 0, 0.66))).normalized()
    hand = [loft("palm", [(c - axis * 0.045, 0.033, 0.0285, fw, back), (c - axis * 0.01, 0.0315, 0.0265, fw, back), (c + axis * 0.03, 0.036, 0.021, fw, back), (c + axis * 0.07, 0.044, 0.0185, fw, back, 2.6), (c + axis * 0.1, 0.043, 0.015, fw, back, 2.6)], 14),
            ball("heel", c + axis * 0.045 + fw * 0.022 - back * 0.008, (0.022, 0.022, 0.028)), tube("cuff", [c - axis * 0.046, c - axis * 0.04], 0.0335, 16)]
    for i in range(4):
        o = c + axis * 0.088 + fw * (0.0335 - i * 0.0225)
        n = [1, 1.1, 1.03, 0.82][i]
        p1 = o + axis * 0.037 * n - back * 0.006
        p2 = p1 + axis * 0.026 * n - back * 0.013
        p3 = p2 + axis * 0.017 * n - back * 0.017
        hand.append(tube("finger", [o - axis * 0.02, o, p1, p2, p3], 0.0105, 8))
        for q in (o, p1, p3):
            hand.append(ball("knuckle", q + back * 0.001, (0.0113, 0.0113, 0.0113), 8, 6))
    th = c + axis * 0.03 + fw * 0.03
    hand.append(tube("thumb", [th, th + axis * 0.026 + fw * 0.024 - back * 0.008, th + axis * 0.058 + fw * 0.032 - back * 0.018], 0.0122, 8))
    hand.append(ball("thumb tip", th + axis * 0.06 + fw * 0.0325 - back * 0.0185, (0.0122, 0.0122, 0.0122), 8, 6))
    dense = melt("hand" + s, hand, 0.0026, 3)

    def hand_rule(co):
        k = smooth(-0.02, 0.03, (co - c).dot(axis))
        return {"fore." + s: 1 - k, "hand." + s: k}
    sculpt(dense, 520, lambda co, p: cell("palm" if p.normal.dot(back) < -0.25 and (p.center - c).dot(axis) > 0.012 else "glove"), hand_rule)


def leg(f):
    m, s = Vector((f, 1, 1)), "L" if f > 0 else "R"
    k, n = KNEE * m, ANKLE * m
    calf = [limb("shin", k, n, [(-0.02, 0.046, 0.05), (0.16, 0.046, 0.05, 0.004), (0.4, 0.043, 0.048, 0.006), (0.72, 0.034, 0.038, 0.002), (0.9, 0.031, 0.036), (1.02, 0.034, 0.042), (1.12, 0.036, 0.046)], 18),
            ball("calf in", (f * 0.099, 0.036, 0.405), (0.031, 0.036, 0.085)), ball("calf out", (f * 0.137, 0.034, 0.415), (0.03, 0.034, 0.08)), ball("shin front", (f * 0.126, -0.022, 0.38), (0.026, 0.024, 0.11))]
    dense = melt("sock" + s, calf, 0.0045, 4)
    # Where a sock is folded over and where it bunches at the ankle.
    swell(dense, lambda co: 0.0028 * smooth(0.012, 0.004, abs(co.z - 0.235 + 0.004 * math.sin(math.atan2(co.y, co.x - f * 0.12) * 3))) + 0.0018 * smooth(0.21, 0.15, co.z) * math.sin(co.z * 420 + 2 * math.sin(math.atan2(co.y, co.x - f * 0.12) * 2)))

    def sock_uv(co, p):
        x0, y0, w, h = SOCK
        return x0 + w * (0.5 + 0.9 * (co.x - f * 0.12) / 0.13), y0 + 2 + (h - 4) * min(1, max(0, (0.54 - co.z) / 0.47))
    sculpt(dense, 420, sock_uv, leg_rule)

    # The shoe is a last with a padded collar, a tongue and a stiff toe.
    fx, foot = f * 0.122, {"foot." + s: 1}
    last = [loft("last", [((fx, 0.084, 0.056), 0.02, 0.03, X, Z), ((fx, 0.066, 0.062), 0.034, 0.044, X, Z, 2.5), ((fx, 0.02, 0.068), 0.0385, 0.055, X, Z, 2.4), ((fx - f * 0.002, -0.03, 0.062), 0.0395, 0.05, X, Z, 2.4),
                            ((fx + f * 0.003, -0.09, 0.05), 0.048, 0.036, X, Z, 2.6), ((fx + f * 0.003, -0.14, 0.042), 0.047, 0.027, X, Z, 2.6), ((fx - f * 0.002, -0.176, 0.037), 0.036, 0.02, X, Z, 2.3), ((fx - f * 0.004, -0.193, 0.034), 0.016, 0.01, X, Z)], 20),
            loft("collar", [((fx, 0.026, 0.09), 0.039, 0.05), ((fx, 0.022, 0.125), 0.041, 0.051), ((fx, 0.02, 0.137), 0.038, 0.048)], 18),
            tube("tongue", [(fx, -0.062, 0.088), (fx, -0.04, 0.115), (fx, -0.028, 0.15)], 0.02, 10)]
    for i in range(4):
        y = -0.05 - i * 0.019
        last.append(tube("lace", [(fx - 0.022, y, 0.093 - i * 0.0062), (fx, y - 0.004, 0.1 - i * 0.0066), (fx + 0.022, y, 0.093 - i * 0.0062)], 0.0035, 6))
    dense = melt("shoe" + s, last, 0.0033, 2)

    def shoe_uv(co, p):
        x0, y0, w, h = SHOE
        return x0 + 3 + (w - 6) * min(1, max(0, (0.1 - co.y) / 0.3)), y0 + 3 + (h - 6) * min(1, max(0, (0.16 - co.z) / 0.15))
    sculpt(dense, 620, shoe_uv, lambda co: foot if co.z < 0.11 else leg_rule(co))
    add(loft("sole", [((fx, 0.09, 0.024), 0.022, 0.01, X, Z, 3), ((fx, 0.02, 0.022), 0.0385, 0.011, X, Z, 3), ((fx, -0.03, 0.021), 0.037, 0.009, X, Z, 3), ((fx + f * 0.003, -0.1, 0.022), 0.049, 0.011, X, Z, 3), ((fx, -0.17, 0.026), 0.034, 0.01, X, Z, 3), ((fx - f * 0.004, -0.197, 0.032), 0.013, 0.006, X, Z, 3)], 12), cell("sole"), lambda co: foot)
    studs = [limb("stud", (fx + x, y, 0.018), (fx + x, y, 0.001), [(0, 0.008, 0.008), (1, 0.005, 0.005)], 6) for x, y in ((0.022, 0.062), (-0.022, 0.062), (0.03, -0.07), (-0.03, -0.07), (0.03, -0.12), (-0.028, -0.12), (0, -0.16))]
    add(join("studs", studs), cell("stud"), lambda co: foot)


def head():
    skull = lambda co: {"head": 1}  # noqa: E731
    nape = lambda co: {"chest": 1 - smooth(1.485, 1.545, co.z), "neck": smooth(1.485, 1.545, co.z) * (1 - smooth(1.56, 1.62, co.z)), "head": smooth(1.56, 1.62, co.z)}  # noqa: E731
    place = lambda p: Vector(p) + SINK  # noqa: E731
    neck = [loft("neck", [((0, 0.016, 1.47), 0.082, 0.078), ((0, 0.012, 1.52), 0.066, 0.068), ((0, 0.004, 1.57), 0.06, 0.063), ((0, -0.004, 1.64), 0.06, 0.066)], 18)]
    for f in (1, -1):
        neck.append(tube("cord", [(f * 0.02, -0.052, 1.49), (f * 0.042, -0.03, 1.56), (f * 0.058, 0.0, 1.63)], 0.014, 8))
        neck.append(tube("trap", [(f * 0.11, 0.03, 1.485), (f * 0.055, 0.04, 1.54), (f * 0.035, 0.04, 1.6)], 0.03, 8))
    neck = melt("neck", neck, 0.0045, 4)
    sculpt(neck, 360, cell("skin"), nape)

    face = [ball("skull", place((0, 0.004, 1.735)), (0.077, 0.097, 0.108), 24, 18), ball("jaw", place((0, -0.036, 1.655)), (0.058, 0.06, 0.05), 20, 14), ball("muzzle", place((0, -0.074, 1.668)), (0.034, 0.03, 0.034)),
            ball("chin", place((0, -0.082, 1.626)), (0.024, 0.02, 0.018)), ball("brow", place((0, -0.077, 1.75)), (0.058, 0.026, 0.014)),
            tube("bridge", [place((0, -0.088, 1.748)), place((0, -0.103, 1.722)), place((0, -0.112, 1.702))], 0.0095, 8), ball("tip", place((0, -0.112, 1.697)), (0.0125, 0.012, 0.0105)),
            tube("upper lip", [place((-0.024, -0.086, 1.664)), place((-0.009, -0.104, 1.67)), place((0.009, -0.104, 1.67)), place((0.024, -0.086, 1.664))], 0.0062, 8),
            tube("lower lip", [place((-0.02, -0.088, 1.659)), place((0, -0.102, 1.654)), place((0.02, -0.088, 1.659))], 0.0072, 8)]
    for f in (1, -1):
        face += [ball("cheek", place((f * 0.043, -0.056, 1.7)), (0.026, 0.024, 0.02)), ball("nostril", place((f * 0.0115, -0.1, 1.694)), (0.0095, 0.011, 0.0085)), ball("hinge", place((f * 0.056, -0.01, 1.66)), (0.018, 0.034, 0.034))]
    face = melt("face", face, 0.0028, 11)
    for v in face.data.vertices:  # press in the eye sockets
        d = math.hypot((abs(v.co.x) - 0.031) / 0.019, (v.co.z - place((0, 0, 1.727)).z) / 0.0125)
        if v.co.y < -0.03 and d < 1:
            v.co.y += 0.012 * smooth(1, 0.2, d)
    modify(face, "SMOOTH", factor=0.5, iterations=2)

    def face_uv(co, p):
        x0, y0, w, h = FACE
        if p.normal.y > 0.35:
            return cell("skin")
        return x0 + w * min(0.98, max(0.02, 0.5 + co.x / 0.19)), y0 + h * min(0.98, max(0.02, (1.84 - co.z) / 0.25))
    sculpt(face, 1100, face_uv, skull)
    for f in (1, -1):
        eye = ball("eye", place((f * 0.031, -0.0735, 1.727)), (0.0118, 0.0108, 0.0108), 14, 10)
        middle = place((f * 0.031, -0.0735, 1.727))
        add(eye, lambda co, p, c=middle: cell("eye" if math.hypot(p.center.x - c.x, p.center.z - c.z) < 0.0058 and p.center.y < c.y else "white"), skull)
        lid = ball("lid", place((f * 0.031, -0.0732, 1.7278)), (0.0132, 0.0122, 0.0118), 12, 8)
        for v in lid.data.vertices:  # half closed, from above
            v.co.z = max(v.co.z, place((0, 0, 1.7288)).z)
        add(lid, cell("skin"), skull)

    # Helmet: a shell whose lower edge is the brow in front and the jaw at the sides, with a raised crown and a ridge over each ear.
    mid, rad = place((0, 0.01, 1.737)), Vector((0.127, 0.158, 0.143))
    rows, cols, verts, faces = 13, 52, [], []

    def shell(a, el, lift=0.0):
        front = abs((a + math.pi) % (2 * math.pi) - math.pi)
        r = 1 + 0.05 * smooth(-0.2, -0.9, el) * smooth(0.8, 1.0, front) + lift
        ce = max(0.0, math.cos(el)) ** 0.92
        p = Vector((math.sin(a) * ce * rad.x * r, -math.cos(a) * ce * rad.y * r, math.sin(el) * rad.z * (1 + lift)))
        crown = smooth(0.046, 0.034, abs(p.x)) * smooth(-0.1, 0.25, el)
        ridge = math.exp(-((el - 0.42 - 0.22 * math.cos(front)) / 0.1) ** 2) * smooth(0.5, 0.9, front) * smooth(2.9, 2.3, front)
        return mid + p + p.normalized() * (0.0032 * crown + 0.0045 * ridge)

    def edge(front):
        e = math.radians(14) if front < 0.78 else math.radians(14 + (-64 - 14) * smooth(0.78, 1.1, front))
        return math.radians(-64 + 19 * smooth(1.6, 2.4, front)) if front > 1.6 else e

    for i in range(rows + 1):
        for j in range(cols):
            a = 2 * math.pi * j / cols  # zero at the front
            front = abs((a + math.pi) % (2 * math.pi) - math.pi)
            el = math.pi / 2 + (edge(front) - math.pi / 2) * (i / rows if i else 0.015)
            verts.append(shell(a, el))
    for i in range(rows):
        for j in range(cols):
            k = (j + 1) % cols
            faces.append((i * cols + j, (i + 1) * cols + j, (i + 1) * cols + k, i * cols + k))
    faces.append(tuple(range(cols)))
    me = bpy.data.meshes.new("helmet")
    me.from_pydata(verts, [], faces)
    helmet = link("helmet", me)
    modify(helmet, "SOLIDIFY", thickness=0.013, offset=-1)

    def helmet_uv(co, p):
        x0, y0, w, h = HELMET
        q = co - mid
        if p.normal.dot(p.center - mid) < 0:
            return cell("dark")
        rise = math.hypot(max(0.0, q.z / rad.z + 0.25), 1.7 * max(0.0, abs(q.y / rad.y) - 0.4))
        a = math.atan2(q.x / rad.x, rise)  # around the crown, stripe at zero
        return x0 + w * (0.5 + 0.49 * max(-1, min(1, a / 1.9))), y0 + 3 + (h - 6) * min(1, max(0, 0.5 + q.y / 0.33))
    add(helmet, helmet_uv, skull)

    def patch(name, a0, a1, e0, e1, lift, na, ne, thick=0.004):
        """A piece of trim that follows the shell."""
        vs = [shell(a0 + (a1 - a0) * i / na, e0 + (e1 - e0) * j / ne, lift) for j in range(ne + 1) for i in range(na + 1)]
        fs = [(j * (na + 1) + i, j * (na + 1) + i + 1, (j + 1) * (na + 1) + i + 1, (j + 1) * (na + 1) + i) for j in range(ne) for i in range(na)]
        me = bpy.data.meshes.new(name)
        me.from_pydata(vs, [], fs)
        ob = link(name, me)
        modify(ob, "SOLIDIFY", thickness=thick, offset=0)
        return ob
    add(patch("front bumper", -0.42, 0.42, math.radians(13), math.radians(25), 0.012, 10, 2), cell("bumper"), skull)
    add(patch("rear bumper", math.pi - 0.5, math.pi + 0.5, math.radians(-47), math.radians(-30), 0.012, 10, 2), cell("bumper"), skull)
    holes = []
    for f in (1, -1):
        holes += [patch("vent", f * 0.64, f * 0.8, math.radians(61), math.radians(64), 0.0005, 3, 1, 0.002), patch("vent", f * 1.8, f * 2.08, math.radians(51), math.radians(53.5), 0.0005, 3, 1, 0.002), patch("vent", f * 2.45, f * 2.66, math.radians(13), math.radians(16), 0.0005, 3, 1, 0.002)]
        holes.append(ball("earhole", shell(f * 1.63, math.radians(-15)), (0.003, 0.013, 0.015), 10, 8))
    add(join("holes", holes), cell("dark"), skull)

    # Face mask. Every man has the two main bars; a lineman's cage adds more.
    def bow(z, reach, wide, sag=0.012, span=80, n=12):
        return [place((math.sin(a) * wide, -math.cos(a) ** 0.8 * reach - 0.004, z - sag * math.cos(a))) for a in (math.radians(-span + 2 * span * i / n) for i in range(n + 1))]
    r = 0.0056
    bars = [tube("bar", bow(1.7, 0.2, 0.128), r, 6), tube("bar", bow(1.66, 0.206, 0.127), r, 6), tube("bar", bow(1.618, 0.192, 0.112, 0.016, 84), r, 6)]
    for f in (1, -1):
        bars.append(tube("bar", [place(p) for p in ((f * 0.03, -0.196, 1.692), (f * 0.032, -0.205, 1.66), (f * 0.03, -0.2, 1.63), (f * 0.028, -0.187, 1.606))], r, 6))
        bars.append(tube("bar", [shell(f * 0.66, math.radians(21), 0.01), shell(f * 0.7, math.radians(15), 0.05)] + [place(p) for p in ((f * 0.113, -0.12, 1.735), (f * 0.121, -0.1, 1.7), (f * 0.122, -0.084, 1.66), (f * 0.112, -0.068, 1.622))], r, 6))
        bars.append(patch("clip", f * 0.66 - 0.07, f * 0.66 + 0.07, math.radians(18), math.radians(25), 0.014, 2, 1))
        bars.append(ball("clip", place((f * 0.124, -0.045, 1.692)), (0.007, 0.012, 0.009), 8, 6))
    add(join("mask", bars), cell("mask"), skull)
    cage = [tube("bar", bow(1.742, 0.187, 0.124, 0.004, 62), r, 6), tube("bar", [place(p) for p in ((0, -0.166, 1.79), (0, -0.19, 1.74), (0, -0.206, 1.69), (0, -0.21, 1.65), (0, -0.19, 1.603))], r, 6)]
    for f in (1, -1):
        cage.append(tube("bar", [place(p) for p in ((f * 0.066, -0.17, 1.69), (f * 0.068, -0.176, 1.655), (f * 0.062, -0.166, 1.61))], r, 6))
    add(join("cage", cage), cell("cage"), skull)
    # Chin strap: a cup and four straps that snap to the shell.
    strap = [ball("cup", place((0, -0.094, 1.622)), (0.029, 0.017, 0.02), 14, 10)]
    for f in (1, -1):
        for z, y, x in ((1.7, -0.035, 0.122), (1.648, -0.03, 0.117)):
            strap.append(limb("strap", place((f * 0.022, -0.098, 1.624)), place((f * x, y, z)), [(0, 0.002, 0.007), (0.4, 0.002, 0.007, 0.0), (1, 0.002, 0.007)], 6, side=Z))
            strap.append(ball("snap", place((f * (x + 0.004), y, z)), (0.004, 0.007, 0.007), 8, 6))
    add(join("strap", strap), cell("strap"), skull)
    # A visor that fills the gap between the brow and the top bar.
    vs, fs, n = [], [], 16
    for j in range(5):
        for i in range(n + 1):
            a, z = math.radians(-66 + 132 * i / n), 1.785 - j * 0.0195
            vs.append(place((math.sin(a) * 0.121, -math.cos(a) ** 0.85 * (0.158 + 0.022 * smooth(0, 3, j)) - 0.004, z)))
    for j in range(4):
        for i in range(n):
            o = j * (n + 1) + i
            fs.append((o, o + n + 1, o + n + 2, o + 1))
    me = bpy.data.meshes.new("visor")
    me.from_pydata(vs, [], fs)
    add(link("visor", me), cell("visor"), skull)
    # Long hair out of the back of the helmet.
    locks = []
    for i in range(13):
        x = (i - 6) * 0.0135
        far, long = 0.1 - abs(x) * 0.35, 0.17 + 0.05 * math.sin(i * 2.4)
        locks.append(tube("lock", [place((x, far - 0.02, 1.66)), place((x * 1.15, far + 0.012, 1.61)), place((x * 1.4, far + 0.028 + 0.006 * math.sin(i * 1.7), 1.61 - long * 0.45)), place((x * 1.55 + 0.006 * math.sin(i * 3.1), far + 0.034, 1.61 - long))], 0.0088, 5))
    add(join("hair", locks), cell("hair"), lambda co: {"head": smooth(1.5, 1.64, co.z), "chest": 1 - smooth(1.5, 1.64, co.z)})


def model():
    jersey()
    pants()
    for f in (1, -1):
        arm(f)
        leg(f)
    head()
    obs = [p[0] for p in parts]
    for i, (ob, _, _) in enumerate(parts):  # remember which piece each face came from, and give each piece room in the second picture
        tag = ob.data.attributes.new("piece", "INT", "FACE")
        tag.data.foreach_set("value", [i] * len(ob.data.polygons))
    man = join("player", obs)
    man.data.name = "player"
    man.data.validate()
    modify(man, "TRIANGULATE")
    me = man.data
    bake(man, [d for _, d, _ in parts], HERE + "/out/player_folds.jpg", 2048)
    for _, dense, _ in parts:
        if dense:
            bpy.data.objects.remove(dense)
    # Shade the creases once, here, so the game doesn't have to.
    # Gear he might not be wearing mustn't leave its shadow behind.
    piece, extra = me.attributes["piece"].data, {i for i, (_, _, gear) in enumerate(parts) if gear}
    shade(man, 0.25, block=lambda p: piece[p.index].value not in extra)

    # A second body for linemen: thicker everywhere, with a belly.
    man.shape_key_add(name="Basis")
    big = man.shape_key_add(name="heavy")
    axis = lambda a, b, p: a + (b - a) * min(1, max(0, (p - a).dot(b - a) / (b - a).length_squared))  # noqa: E731
    for v in me.vertices:
        c = v.co
        f = Vector((1 if c.x > 0 else -1, 1, 1))
        t = down_arm(c)
        if c.z > 1.55:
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


def bystander(man):
    """A light, still copy of the player for the men along the sideline."""
    bpy.context.view_layer.update()
    still = link("bench", bpy.data.meshes.new_from_object(man.evaluated_get(bpy.context.evaluated_depsgraph_get())))
    bm = bmesh.new()
    bm.from_mesh(still.data)
    sheet = bm.loops.layers.uv["UVMap"]
    first = cell("visor")
    loose = [f for f in bm.faces if (lambda x, y: y > 288 and x > 236 and (y > 308 or x > first[0] - 10))(f.loops[0][sheet].uv.x * SHEET[0], (1 - f.loops[0][sheet].uv.y) * SHEET[1])]
    bmesh.ops.delete(bm, geom=loose, context="FACES")
    bm.to_mesh(still.data)
    bm.free()
    still.data.materials.clear()
    return thin(still, 2600)


if __name__ == "__main__":
    if "--moves" in sys.argv:  # keep the sculpt that's already there and only redo how he moves
        bpy.ops.wm.open_mainfile(filepath=HERE + "/player.blend")
        man, bones = bpy.data.objects["player"], bpy.data.objects["rig"]
        for act in list(bpy.data.actions):
            bpy.data.actions.remove(act)
        if "bench" in bpy.data.objects:
            bpy.data.objects.remove(bpy.data.objects["bench"])
    else:
        clean()
        man = model()
        bones = skeleton()
        man.parent = bones
        man.modifiers.new("rig", "ARMATURE").object = bones
        man.data.materials.clear()
        man.data.materials.append(bpy.data.materials.new("player"))
    from moves import animate  # noqa: E402
    animate(bones, BONES)
    bench = bystander(man)
    from collections import Counter
    count = Counter(d.value for d in man.data.attributes["piece"].data)
    print({i: n for i, n in sorted(count.items())})
    print("triangles", len(man.data.polygons), "vertices", len(man.data.vertices))
    os.makedirs(HERE + "/out", exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=HERE + "/player.blend", compress=True)
    export(HERE + "/out/player.glb", [bones, man], export_animation_mode="ACTIONS", export_morph_normal=False, export_vertex_color="ACTIVE", export_force_sampling=True, export_frame_step=1, export_optimize_animation_size=False)
    export(HERE + "/out/bench.glb", [bench], export_animations=False, export_vertex_color="ACTIVE", export_all_vertex_colors=False)
