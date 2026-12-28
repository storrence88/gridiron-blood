"""Small modeling helpers shared by the Blender scripts."""
import bmesh
import bpy
import math
import os
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


def clean():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def link(name, mesh):
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def smooth(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def loft(name, rings, n=12, caps=(True, True)):
    """Skins a tube through rings of (center, radius x, radius y, x axis, y axis, squareness)."""
    bm = bmesh.new()
    rows = []
    for r in rings:
        c, rx, ry = Vector(r[0]), r[1], r[2]
        ax = Vector(r[3]) if len(r) > 3 else Vector((1, 0, 0))
        ay = Vector(r[4]) if len(r) > 4 else Vector((0, 1, 0))
        p = r[5] if len(r) > 5 else 2.0
        row = []
        for i in range(n):
            a = 2 * math.pi * (i + 0.5) / n
            ca, sa = math.cos(a), math.sin(a)
            x = math.copysign(abs(ca) ** (2 / p), ca) * rx
            y = math.copysign(abs(sa) ** (2 / p), sa) * ry
            row.append(bm.verts.new(c + ax * x + ay * y))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    for end, row in ((0, rows[0]), (1, rows[-1])):
        if caps[end]:
            mid = bm.verts.new(sum((v.co for v in row), Vector()) / n)
            for i in range(n):
                bm.faces.new((row[(i + 1) % n], row[i], mid) if end == 0 else (row[i], row[(i + 1) % n], mid))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return link(name, me)


def limb(name, a, b, profile, n=10, side=(0, 1, 0), caps=(True, True)):
    """A tube from a to b. The profile lists (how far along, radius, depth radius, sideways shift)."""
    a, b = Vector(a), Vector(b)
    d = (b - a)
    ay = Vector(side)
    ay = (ay - d.normalized() * ay.dot(d.normalized())).normalized()
    ax = ay.cross(d.normalized())
    return loft(name, [(a + d * p[0] + ay * (p[3] if len(p) > 3 else 0), p[1], p[2], ax, ay) for p in profile], n, caps)


def ball(name, c, r, u=16, v=10, turn=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1)
    m = Matrix.Translation(c) @ (turn or Matrix()).to_4x4() @ Matrix.Diagonal((*r, 1))
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return link(name, me)


def box(name, c, size, turn=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    m = Matrix.Translation(c) @ (turn or Matrix()).to_4x4() @ Matrix.Diagonal((*size, 1))
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return link(name, me)


def tube(name, points, r, n=6, caps=(True, True)):
    """A bar bent through points."""
    pts = [Vector(p) for p in points]
    rings, up = [], None
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        if up is None:
            up = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((0, 1, 0))
        up = (up - d * up.dot(d)).normalized()
        rings.append((p, r, r, up.cross(d), up))
    return loft(name, rings, n, caps)


def only(obs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]


def join(name, obs):
    only(obs)
    if len(obs) > 1:
        bpy.ops.object.join()
    obs[0].name = name
    return obs[0]


def modify(ob, kind, **settings):
    only([ob])
    m = ob.modifiers.new(kind, kind)
    for k, v in settings.items():
        setattr(m, k, v)
    bpy.ops.object.modifier_apply(modifier=m.name)


def melt(name, obs, voxel, passes=6):
    """Melts overlapping shapes into one smooth, finely divided skin."""
    ob = join(name, obs)
    modify(ob, "REMESH", mode="VOXEL", voxel_size=voxel)
    if passes:
        modify(ob, "SMOOTH", factor=0.5, iterations=passes)
    return ob


def copy(ob, name):
    new = link(name, ob.data.copy())
    new.data.name = name
    return new


def thin(ob, tris):
    """Cuts a skin down to about `tris` triangles."""
    ob.data.calc_loop_triangles()
    modify(ob, "DECIMATE", ratio=min(1.0, tris / len(ob.data.loop_triangles)))
    return ob


def fuse(name, obs, voxel, tris, passes=6):
    return thin(melt(name, obs, voxel, passes), tris)


def swell(ob, much):
    """Moves every point out along its normal. `much` is a distance or a function of the point."""
    normals = [v.normal.copy() for v in ob.data.vertices]
    for v, n in zip(ob.data.vertices, normals):
        v.co += n * (much(v.co) if callable(much) else much)
    ob.data.update()


def drape(ob, body, grow, hold, frames=36, stiff=12.0, bend=0.4):
    """Lets a skin settle over `body` as cloth cut `grow` too big, so it wrinkles the way cloth does.

    `hold(point)` is 1 where the cloth is sewn down and 0 where it is free.
    """
    pins = ob.vertex_groups.new(name="pins")
    for v in ob.data.vertices:
        pins.add([v.index], min(1.0, max(0.0, hold(v.co))), "REPLACE")
    only([body])
    body.modifiers.new("solid", "COLLISION")
    body.collision.thickness_outer = 0.002
    body.collision.cloth_friction = 25
    only([ob])
    m = ob.modifiers.new("cloth", "CLOTH")
    c = m.settings
    c.quality, c.mass, c.air_damping = 5, 0.15, 6
    c.tension_stiffness = c.compression_stiffness = c.shear_stiffness = stiff
    c.bending_stiffness = bend
    c.vertex_group_mass = "pins"
    c.shrink_min = c.shrink_max = -grow
    m.collision_settings.distance_min = 0.002
    m.collision_settings.collision_quality = 2
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    scene = bpy.context.scene
    for f in range(1, frames + 1):
        scene.frame_set(f)
    only([ob])
    bpy.ops.object.modifier_apply(modifier=m.name)
    ob.vertex_groups.clear()
    body.modifiers.clear()
    scene.frame_set(1)
    return ob


def shade(ob, reach, strength=1.15, floor=0.35, rays=48, tint=None, block=None):
    """Darkens creases and covered places, once, into the vertex colors. `tint` gives each vertex a base color, and `block` says which faces cast shade."""
    me = ob.data
    tree = BVHTree.FromPolygons([v.co.copy() for v in me.vertices], [tuple(p.vertices) for p in me.polygons if not block or block(p)])
    dirs = []
    for i in range(rays):
        z, a = 1 - (i + 0.5) / rays, i * 2.399963
        dirs.append(Vector((math.cos(a) * math.sqrt(1 - z * z), math.sin(a) * math.sqrt(1 - z * z), z)))
    color = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    for v in me.vertices:
        q, hit = v.normal.to_track_quat("Z", "Y"), 0.0
        for d in dirs:
            h = tree.ray_cast(v.co + v.normal * reach * 0.016, q @ d, reach)[3]
            if h is not None:
                hit += 1 - h / reach
        s = max(floor, 1 - strength * hit / rays) ** 1.1
        r, g, b = tint(v) if tint else (1, 1, 1)
        color.data[v.index].color = (s * r, s * g, s * b, 1)


def bake(ob, dense, path, size):
    """Records how each dense sculpt differs from its light copy: bumps in red and green, creases in blue.

    `ob` has a face attribute "piece" that indexes `dense`. It gets a second set of picture coordinates, "Folds".
    """
    import numpy as np
    from PIL import Image
    me = ob.data
    piece = [d.value for d in me.attributes["piece"].data]
    uv = me.uv_layers.new(name="Folds")
    me.uv_layers.active = uv
    only([ob])
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_mode(type="FACE")
    bpy.ops.mesh.select_all(action="DESELECT")
    bpy.ops.object.mode_set(mode="OBJECT")
    for p in me.polygons:
        p.select = dense[piece[p.index]] is not None
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.003, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    for p in me.polygons:  # pieces with nothing to bake all look at one flat corner
        if dense[piece[p.index]] is None:
            for li in p.loop_indices:
                me.uv_layers["Folds"].data[li].uv = (0.0005, 0.0005)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.render.bake.use_selected_to_active = True
    scene.render.bake.margin = 6
    scene.render.bake.use_clear = False
    pictures = {}
    for kind, samples, fill in (("NORMAL", 4, (0.5, 0.5, 1, 1)), ("AO", 24, (1, 1, 1, 1))):
        img = bpy.data.images.new(kind, size, size, float_buffer=True, is_data=True)
        img.generated_color = fill
        scene.cycles.samples = samples
        mat = bpy.data.materials.new(kind)
        mat.use_nodes = True
        node = mat.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = img
        mat.node_tree.nodes.active = node
        for i, high in enumerate(dense):
            if high is None:
                continue
            for other in bpy.data.objects:
                other.hide_render = True
            bm = bmesh.new()
            bm.from_mesh(me)
            layer = bm.faces.layers.int["piece"]
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[layer] != i], context="FACES")
            low = bpy.data.meshes.new("low")
            bm.to_mesh(low)
            bm.free()
            low = link("low", low)
            low.data.materials.clear()
            low.data.materials.append(mat)
            low.data.uv_layers.active = low.data.uv_layers["Folds"]
            for p in high.data.polygons:
                p.use_smooth = True
            low.hide_render = high.hide_render = False
            only([low, high])
            bpy.context.view_layer.objects.active = low
            scene.render.bake.cage_extrusion = 0.012
            scene.render.bake.max_ray_distance = 0.03
            bpy.ops.object.bake(type=kind)
            bpy.data.objects.remove(low)
        px = np.empty(size * size * 4, dtype=np.float32)
        img.pixels.foreach_get(px)
        pictures[kind] = px.reshape(size, size, 4)[::-1]
    out = np.dstack([pictures["NORMAL"][..., 0], pictures["NORMAL"][..., 1], pictures["AO"][..., 0]])
    os.makedirs(os.path.dirname(path), exist_ok=True)
    Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)).save(path, quality=88, subsampling=0)
    me.uv_layers.active = me.uv_layers["UVMap"]


def export(path, obs, **more):
    only(obs)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_materials="PLACEHOLDER" if more.pop("plain", False) else "EXPORT", export_yup=True, **more)
