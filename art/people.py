"""The other people on the sideline: coaches, photographers and the crew who carry the chains.

    python art/people.py         writes art/out/people.glb

White cloth takes a color in the game. Everything else keeps the color it has here.
"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy
from mathutils import Vector
from shapes import ball, box, clean, export, fuse, join, limb, loft, shade, tube

SKIN, HAIR, DARK, KHAKI, WHITE, SHOE, METAL, PAPER = (0.42, 0.22, 0.13), (0.07, 0.045, 0.03), (0.03, 0.033, 0.04), (0.34, 0.28, 0.19), (1, 1, 1), (0.045, 0.04, 0.042), (0.25, 0.26, 0.28), (0.8, 0.79, 0.72)
V = Vector


def paint(ob, color):
    """Remembers a color for every point, so it survives the joining."""
    layer = ob.data.attributes.new("base", "FLOAT_COLOR", "POINT")
    for d in layer.data:
        d.color = (*color, 1)
    return ob


def leg(hip, knee, ankle, toe):
    cloth = fuse("leg", [limb("thigh", hip, knee, [(-0.1, 0.09, 0.1), (0.3, 0.098, 0.1), (1, 0.066, 0.07)], 10), limb("shin", knee, ankle, [(-0.04, 0.066, 0.07), (0.35, 0.07, 0.074), (1, 0.052, 0.06)], 10)], 0.02, 260, 3)
    a, t = V(ankle), V(toe)
    shoe = fuse("shoe", [limb("shoe", a + V((0, 0.05, -0.03)), t, [(0, 0.045, 0.045), (0.5, 0.05, 0.042), (0.9, 0.046, 0.03), (1, 0.03, 0.02)], 8), ball("heel", a + V((0, 0.01, -0.02)), (0.045, 0.05, 0.05), 8, 6)], 0.016, 90, 2)
    return [paint(cloth, KHAKI), paint(shoe, SHOE)]


def arm(shoulder, elbow, wrist, sleeve=WHITE):
    s, e, w = V(shoulder), V(elbow), V(wrist)
    cloth = fuse("arm", [limb("upper", s, e, [(-0.12, 0.05, 0.05), (0.1, 0.066, 0.068), (1, 0.05, 0.05)], 9), limb("fore", e, w, [(-0.05, 0.05, 0.05), (0.2, 0.052, 0.052), (0.94, 0.038, 0.038)], 9)], 0.018, 220, 3)
    d = (w - e).normalized()
    return [paint(cloth, sleeve), paint(ball("hand", w + d * 0.045, (0.036, 0.036, 0.05), 7, 5), SKIN)]


def trunk(hips, chest, wide=0.17, coat=WHITE):
    h, c = V(hips), V(chest)
    up = c - h
    return paint(fuse("trunk", [loft("trunk", [(h - up * 0.18, 0.155, 0.115), (h, 0.16, 0.12), (h + up * 0.45, wide * 0.98, 0.128), (h + up * 0.85, wide * 1.12, 0.12), (c + V((0, 0, 0.04)), wide * 0.95, 0.1), (c + V((0, 0, 0.1)), 0.075, 0.07)], 14)], 0.02, 420, 4), coat)


def head(neck, cap=True, headset=False, look=V((0, -1, 0))):
    n = V(neck)
    c = n + V((0, -0.012, 0.16))
    out = [paint(limb("neck", n - V((0, 0, 0.03)), n + V((0, 0, 0.1)), [(0, 0.056, 0.056), (1, 0.05, 0.052)], 9), SKIN),
           paint(fuse("skull", [ball("skull", c, (0.076, 0.094, 0.112), 12, 9), ball("jaw", c + V((0, -0.024, -0.062)), (0.055, 0.06, 0.055), 9, 7), ball("nose", c + V((0, -0.094, -0.014)), (0.014, 0.016, 0.022), 6, 5)], 0.014, 260, 2), SKIN)]
    if cap:
        out.append(paint(loft("cap", [(c + V((0, 0.006, 0.028)), 0.083, 0.102), (c + V((0, 0.008, 0.075)), 0.08, 0.098), (c + V((0, 0.01, 0.112)), 0.055, 0.068), (c + V((0, 0.01, 0.126)), 0.012, 0.014)], 12), WHITE))
        out.append(paint(loft("bill", [(c + V((0, -0.075, 0.032)), 0.068, 0.008, (1, 0, 0), (0, 0, 1)), (c + V((0, -0.135, 0.024)), 0.06, 0.007, (1, 0, 0), (0, 0, 1)), (c + V((0, -0.165, 0.016)), 0.03, 0.005, (1, 0, 0), (0, 0, 1))], 8), WHITE))
        out.append(paint(ball("hair", c + V((0, 0.03, -0.005)), (0.081, 0.078, 0.06), 9, 6), HAIR))
    else:
        out.append(paint(ball("hair", c + V((0, 0.02, 0.03)), (0.083, 0.094, 0.095), 10, 7), HAIR))
    if headset:
        out.append(paint(tube("band", [c + V((x * 0.092, 0.0, z)) for x, z in ((-1, 0.0), (-0.95, 0.07), (-0.55, 0.13), (0, 0.142), (0.55, 0.13), (0.95, 0.07), (1, 0.0))], 0.009, 5), DARK))
        out += [paint(ball("ear", c + V((x * 0.09, 0.002, -0.005)), (0.02, 0.036, 0.042), 8, 6), DARK) for x in (-1, 1)]
        out.append(paint(tube("mic", [c + V((0.092, -0.01, -0.03)), c + V((0.075, -0.075, -0.062)), c + V((0.03, -0.112, -0.062))], 0.006, 4), DARK))
    return out


def standing(spread=0.13):
    out = []
    for x in (-1, 1):
        out += leg((x * 0.085, 0, 0.92), (x * (spread * 0.9), -0.02, 0.5), (x * spread, 0.02, 0.1), (x * (spread + 0.03), -0.17, 0.035))
    return out


def coach():
    parts = standing() + [trunk((0, 0, 1.0), (0, -0.005, 1.44))] + head((0, -0.005, 1.53), headset=True)
    parts += arm((0.2, 0, 1.43), (0.27, -0.02, 1.15), (0.06, -0.25, 1.17)) + arm((-0.2, 0, 1.43), (-0.28, 0.0, 1.15), (-0.04, -0.24, 1.2))
    sheet = box("sheet", (0.03, -0.315, 1.2), (0.24, 0.012, 0.3))
    sheet.data.transform(sheet.matrix_world)
    parts.append(paint(sheet, PAPER))
    return parts


def watcher():
    """Hands on his hips."""
    parts = standing(0.17) + [trunk((0, 0, 1.0), (0, 0.0, 1.44), 0.18)] + head((0, 0, 1.53))
    for x in (-1, 1):
        parts += arm((x * 0.205, 0, 1.43), (x * 0.39, 0.06, 1.19), (x * 0.2, -0.05, 1.03))
    return parts


def photographer():
    """Down on one knee behind a long lens."""
    parts = leg((-0.085, 0, 0.52), (-0.13, -0.38, 0.5), (-0.13, -0.36, 0.1), (-0.13, -0.55, 0.035)) + leg((0.085, 0, 0.52), (0.12, -0.16, 0.09), (0.12, 0.28, 0.09), (0.12, 0.36, 0.05))
    parts += [trunk((0, 0, 0.6), (0, -0.08, 1.02))] + head((0, -0.11, 1.1), cap=False)
    parts += arm((-0.2, -0.08, 1.0), (-0.2, -0.32, 0.84), (-0.06, -0.52, 1.08)) + arm((0.2, -0.08, 1.0), (0.24, -0.26, 0.86), (0.08, -0.3, 1.16))
    parts += [paint(box("body", (0, -0.29, 1.25), (0.15, 0.08, 0.11)), DARK), paint(limb("lens", (0, -0.32, 1.245), (0, -0.66, 1.235), [(0, 0.036, 0.036), (0.25, 0.042, 0.042), (0.7, 0.05, 0.05), (1, 0.062, 0.062)], 10), METAL)]
    return parts


def chainman():
    """Holds a pole, which the game puts in his hand."""
    parts = standing(0.15) + [trunk((0, 0, 1.0), (0, 0, 1.44))] + head((0, 0, 1.53))
    parts += arm((0.2, 0, 1.43), (0.27, -0.12, 1.2), (0.16, -0.32, 1.22)) + arm((-0.2, 0, 1.43), (-0.26, 0.03, 1.15), (-0.23, -0.06, 0.9))
    parts.append(paint(tube("pole", [(0.15, -0.35, 0), (0.15, -0.35, 2.3)], 0.022, 7), METAL))
    return parts


if __name__ == "__main__":
    clean()
    out = []
    for name, parts in (("coach", coach()), ("watcher", watcher()), ("photographer", photographer()), ("chainman", chainman())):
        ob = join(name, parts)
        base = [tuple(d.color)[:3] for d in ob.data.attributes["base"].data]
        shade(ob, 0.5, 1.0, 0.4, 32, lambda v: base[v.index])
        ob.data.attributes.remove(ob.data.attributes["base"])
        ob.data.color_attributes.active_color_index = ob.data.color_attributes.render_color_index = 0  # the exporter takes the render one
        for p in ob.data.polygons:
            p.use_smooth = True
        out.append(ob)
        print(name, "triangles", sum(len(p.vertices) - 2 for p in ob.data.polygons))
    export(HERE + "/out/people.glb", out, export_animations=False, export_vertex_color="ACTIVE", export_all_vertex_colors=False)
