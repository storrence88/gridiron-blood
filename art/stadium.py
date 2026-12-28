"""Models the ball, the goalposts, the stands, the sideline and the people in the seats.

Run with Blender's Python: python art/stadium.py
Writes art/stadium.blend and art/out/stadium.glb. Yards, Z up, +Y toward the end zone the home side attacks.
The men along the sideline come from art/player.py. Each object is named for the finish the game gives it; see web/stadium.js.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shapes import ball, box, clean, export, join, limb, link, loft, shade, tube  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
WIDE, LONG, CURVE = 40.0, 76.0, 24.0  # Inside edge of the stands, measured from midfield, and its corner radius.
ROWS, TREAD, RISE = 15, 1.04, 0.66


def ring(out, first=0.0, last=1.0, step=4.0):
    """Points around a rounded rectangle `out` yards behind the front wall, from the far right corner clockwise."""
    pts = []
    x, y, r = WIDE - CURVE, LONG - CURVE, CURVE
    runs = [("line", (WIDE, y), (WIDE, -y), (1, 0)), ("arc", (x, -y), 0), ("line", (x, -LONG), (-x, -LONG), (0, -1)), ("arc", (-x, -y), -90), ("line", (-WIDE, -y), (-WIDE, y), (-1, 0)), ("arc", (-x, y), -180), ("line", (-x, LONG), (x, LONG), (0, 1)), ("arc", (x, y), -270)]
    for run in runs:
        if run[0] == "line":
            a, b, n = Vector(run[1]), Vector(run[2]), Vector(run[3])
            k = max(1, round((b - a).length / step))
            pts += [a.lerp(b, i / k) + n * out for i in range(k)]
        else:
            c = Vector(run[1])
            for i in range(8):
                t = math.radians(run[2] - 90 * i / 8)
                pts.append(c + Vector((math.cos(t), math.sin(t))) * (r + out))
    n = len(pts)
    return pts[round(first * n):round(last * n)] + ([pts[0]] if last >= 1 else [])


def sweep(name, profile, first=0.0, last=1.0):
    """Runs a cross-section of (yards back, height) around the field."""
    rows = [[Vector((p.x, p.y, z)) for p in ring(out, first, last)] for out, z in profile]
    n = len(rows[0])
    me = bpy.data.meshes.new(name)
    # Each strip keeps its own corners, so steps look cut rather than melted.
    verts, faces = [], []
    for a, b in zip(rows, rows[1:]):
        o = len(verts)
        verts += a + b
        faces += [(o + i, o + n + i, o + n + i + 1, o + i + 1) for i in range(n - 1)]
    me.from_pydata(verts, [], faces)
    me.update()
    return link(name, me)


def steps(out, base):
    p = [(out, base)]
    for r in range(ROWS):
        p += [(out + (r + 1) * TREAD, base + r * RISE), (out + (r + 1) * TREAD, base + (r + 1) * RISE)]
    return p


def stands():
    # The upper deck leaves the far end open for the scoreboard. The far end is the last quarter of the ring.
    open_end = 0.735
    concrete = [sweep("low", steps(0.6, 1.4)), sweep("high", steps(13.6, 13.5), 0, open_end),
                sweep("walk", [(16.2, 11.3), (20, 11.3), (20, 0)]), sweep("under", [(20, 11.2), (13.2, 12.2)], 0, open_end),
                sweep("back", [(29.2, 23.4), (30.4, 23.4), (30.4, 0)], 0, open_end)]
    rail = [sweep("rail", [(29.4, 24.9), (29.4, 23.4)], 0, open_end), sweep("rail", [(16.4, 12.4), (16.4, 11.3)], open_end, 1)]
    club = [sweep("wall", [(0, 0), (0, 1.5), (0.6, 1.5), (0.6, 1.3)]), sweep("ribbon", [(13.2, 12.2), (13.0, 12.2), (13.0, 14.1), (13.6, 14.1), (13.6, 13.4)], 0, open_end)]
    # A press box on the left side, where the cameras would be.
    steel = [box("press", (-73.4, 0, 27.4), (7, 46, 5.4)), box("lid", (-72.6, 0, 30.5), (10, 48, 0.6))]
    glass = [box("glass", (-69.8, 0, 27.9), (0.4, 44, 2.6))]
    steel += rail
    white, lamps = [], []
    for x in (-1, 1):
        # Canopies over the upper decks, on trusses.
        roof = loft("roof", [((x * 58, y, 34.2), 15, 0.25, (1, 0, x * -0.13), (0, 0, 1), 8) for y in (-50, -25, 0, 25, 50)], 8)
        white.append(roof)
        for y in range(-48, 49, 6):  # a row of lights along the front edge of the roof
            steel.append(box("tray", (x * 43.4, y, 36.4), (0.5, 4.6, 0.7)))
            lamps.append(box("lamp", (x * 43.15, y, 36.1), (0.3, 4.2, 0.45)))
        for y in range(-48, 49, 16):
            steel.append(tube("post", [(x * 70, y, 23), (x * 70.5, y, 32.6)], 0.22, 6))
            steel.append(tube("arm", [(x * 70, y, 28), (x * 58, y, 34)], 0.14, 5))
        for y in (-66, 66):
            px = x * 66
            steel.append(tube("tower", [(px, y * 1.12, 0), (px, y * 1.12, 42)], 0.7, 8))
            face = Matrix.Rotation(math.atan2(-px, y * 1.12), 3, "Z")
            steel.append(box("rack", (px, y * 1.12, 44), (10, 0.6, 6), face))
            for i in range(5):
                for j in range(3):
                    lamps.append(ball("lamp", Vector((px, y * 1.12, 44)) + face @ Vector(((i - 2) * 1.9, -0.5 if y > 0 else 0.5, (j - 1) * 1.8)), (0.75, 0.35, 0.75), 8, 5))
    # The scoreboard behind the open end.
    steel += [box("board", (0, 105.6, 24), (47, 2, 16)), box("leg", (-15, 106, 8), (2, 2, 17)), box("leg", (15, 106, 8), (2, 2, 17))]
    club.append(box("crown", (0, 105.4, 33.2), (47, 2.4, 2.4)))
    return {"concrete": concrete, "steel": steel, "club": club, "glass": glass, "white": white, "lamp": lamps}


def goalpost():
    """One set of uprights, standing at the origin and facing +Y into the field."""
    r = 0.11
    neck = [(0, -2.0, 0)] + [(0, -2.0, z) for z in (0.8, 1.6, 2.2)] + [(0, -2.0 + 1.13 * (1 - math.cos(a)), 2.2 + 1.13 * math.sin(a)) for a in (math.radians(20 * i) for i in range(1, 5))] + [(0, 0, 3.33)]
    gold = [tube("neck", neck, 0.16, 10), tube("bar", [(-3.12, 0, 3.33), (0, 0, 3.33), (3.12, 0, 3.33)], r, 10)]
    gold += [tube("upright", [(x, 0, 3.3), (x, 0, 8), (x, 0, 13.4)], 0.075, 8) for x in (-3.08, 3.08)]
    pad = [limb("pad", (0, -2, 0.02), (0, -2, 2.1), [(0, 0.36, 0.36), (0.04, 0.4, 0.4), (0.96, 0.4, 0.4), (1, 0.34, 0.34)], 14)]
    flag = [box("flag", (x + 0.3, 0, 13.3), (0.6, 0.02, 0.14)) for x in (-3.08, 3.08)]
    return {"gold": gold, "pad": pad, "flag": flag}


def sideline():
    """Benches and gear for one side, centered on the origin, facing +X toward the field."""
    steel, white, club = [], [], []
    for y in (-9, 0, 9):
        club += [box("seat", (0, y, 0.5), (0.5, 7, 0.09)), box("back", (-0.3, y, 0.95), (0.08, 7, 0.45))]
        steel += [box("leg", (-0.05, y + k, 0.24), (0.5, 0.1, 0.48)) for k in (-3.2, 0, 3.2)]
    for y in (-14.6, 14.6):
        white += [box("table", (0, y, 0.85), (0.9, 2.6, 0.08))]
        steel += [box("leg", (0, y + k, 0.42), (0.7, 0.08, 0.84)) for k in (-1.1, 1.1)]
        club += [limb("cooler", (0, y + k, 0.89), (0, y + k, 1.5), [(0, 0.27, 0.27), (0.9, 0.3, 0.3), (0.92, 0.32, 0.32), (1, 0.31, 0.31)], 10) for k in (-0.7, 0.2)]
    return {"steel": steel, "white": white, "club": club}


def person():
    """Someone in the seats. Few faces, because there are thousands."""
    h = 0.42
    f = Vector((0, -1, 0))
    parts = [loft("body", [((0, 0, h), 0.17, 0.12), ((0, 0.01, h + 0.42), 0.23, 0.13), ((0, 0.02, h + 0.58), 0.09, 0.08)], 6, (False, True))]
    for x in (-1, 1):
        parts.append(tube("arm", [(x * 0.24, 0, h + 0.46), (x * 0.25, -0.18, h + 0.1)], 0.06, 3, (False, True)))
    head = ball("head", (0, 0, h + 0.75), (0.115, 0.13, 0.15), 6, 4)
    legs = [loft("lap", [((0, 0, h + 0.06), 0.18, 0.1, (1, 0, 0), (0, 0, 1)), (f * 0.42 + Vector((0, 0, h + 0.04)), 0.17, 0.08, (1, 0, 0), (0, 0, 1))], 4)]
    face, hair, denim = (0.46, 0.25, 0.16), (0.16, 0.09, 0.05), (0.09, 0.12, 0.22)
    marks = [(1, 1, 1)] * sum(len(o.data.vertices) for o in parts)
    marks += [hair if v.co.z > h + 0.8 or v.co.y > 0.06 else face for v in head.data.vertices]
    marks += [denim] * sum(len(o.data.vertices) for o in legs)
    ob = join("sitter", parts + [head] + legs)
    shade(ob, 0.4, 0.8, 0.5, 24, lambda v: marks[v.index])
    return ob


def football():
    rings = []
    for i in range(13):
        a = math.pi * i / 12
        z = -math.cos(a) * 0.157
        r = 0.094 * max(0.02, math.sin(a)) ** 0.86
        rings.append(((0, z, 0), r, r, (1, 0, 0), (0, 0, 1)))
    skin = loft("skin", rings, 16)
    lace = [box("lace", (0, 0, 0.0945), (0.008, 0.1, 0.006))] + [box("lace", (0, (i - 3) * 0.0145, 0.096), (0.03, 0.005, 0.006)) for i in range(7)]
    n = len(skin.data.vertices)
    ob = join("ball", [skin] + lace)
    shade(ob, 0.05, 0.6, 0.6, 24, lambda v: (0.9, 0.88, 0.84) if v.index >= n or 0.088 < abs(v.co.y) < 0.118 else (0.29, 0.09, 0.035))
    for v in ob.data.vertices:
        v.co *= 1.25  # Yards, and a little larger than life. The game swells it more in flight.
    return ob


if __name__ == "__main__":
    clean()
    out = []

    # Shade the stands as one piece, so the upper deck darkens the seats below it.
    order = []
    for name, obs in stands().items():
        ob = join("bowl_" + name, obs)
        mat = bpy.data.materials.new("bowl_" + name)
        ob.data.materials.clear()
        ob.data.materials.append(mat)
        order.append(ob)
    bowl = join("bowl", order)
    shade(bowl, 9, 0.95, 0.4, 32)
    out.append(bowl)
    for group, made in (("post", goalpost()), ("side", sideline())):
        for name, obs in made.items():
            mat = bpy.data.materials.new(group + "_" + name)
            for o in obs:
                o.data.materials.clear()
                o.data.materials.append(mat)
        ob = join(group, [o for obs in made.values() for o in obs])
        shade(ob, 0.8, 0.9, 0.5, 24)
        out.append(ob)
    out += [person(), football()]
    for ob in out[1:]:
        for p in ob.data.polygons:
            p.use_smooth = ob.name in ("ball", "post", "sitter") and len(p.vertices) < 20
    for ob in out:
        print(ob.name, "triangles", sum(len(p.vertices) - 2 for p in ob.data.polygons))
    os.makedirs(HERE + "/out", exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=HERE + "/stadium.blend", compress=True)
    export(HERE + "/out/stadium.glb", out, export_animations=False, export_vertex_color="ACTIVE", export_all_vertex_colors=False)
