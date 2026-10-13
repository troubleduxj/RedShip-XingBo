# -*- coding: utf-8 -*-
"""场景重置、集合、颜色、bmesh 构建器（顶点权重规则 + 面颜色索引）、三角面统计。"""
import math
import bmesh
import bpy
from mathutils import Matrix, Vector

CREW_COLL = "CREW"
COLOR_ATTR = "Col"
MAT_NAME = "M_crew"


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps = 30
    sc.frame_start, sc.frame_end = 0, 180


def coll(name, parent=None):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
        (parent or bpy.context.scene.collection).children.link(c)
    return c


def hex_srgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))


def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_lin(h):
    return tuple(srgb_to_lin(c) for c in hex_srgb(h))


def material():
    """唯一材质 M_crew：Principled BSDF 的 Base Color 接 Color Attribute（COLOR_0）。"""
    m = bpy.data.materials.get(MAT_NAME)
    if m:
        return m
    m = bpy.data.materials.new(MAT_NAME)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = COLOR_ATTR
    nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.72
    bsdf.inputs["Metallic"].default_value = 0.05
    return m


def ell_point(c, r, d):
    """椭球 (中心 c, 半轴 r) 上沿方向 d 的表面点。"""
    d = Vector(d).normalized()
    k = 1.0 / math.sqrt((d.x / r[0]) ** 2 + (d.y / r[1]) ** 2 + (d.z / r[2]) ** 2)
    return Vector(c) + d * k


def frame_from_axis(axis, ref=(0, -1, 0)):
    """以 axis 为局部 Z 的正交基（局部 Y 尽量朝 ref），返回 3x3 矩阵。"""
    z = Vector(axis).normalized()
    y = Vector(ref)
    y = (y - z * y.dot(z))
    if y.length < 1e-6:
        y = Vector((1, 0, 0)) - z * z.x
    y.normalize()
    x = y.cross(z)
    return Matrix((x, y, z)).transposed()


class Builder:
    """一个角色的合并网格：顶点 int 层 rule（权重规则索引）+ 面 int 层 col（颜色名索引）。"""

    def __init__(self, crew, palette):
        self.crew = crew
        self.palette = palette           # 颜色名 -> hex
        self.colnames = list(palette.keys())
        self.rules = []                  # ('dist', bones tuple, gate) | ('fixed', bone)
        self.bm = None

    def start_from_mesh(self, me, rule, col):
        self.bm = bmesh.new()
        self.bm.from_mesh(me)
        self._layers()
        self.tag(self.bm.verts, rule, col)

    def _layers(self):
        bm = self.bm
        self.L_rule = bm.verts.layers.int.get("rule") or bm.verts.layers.int.new("rule")
        self.L_col = bm.faces.layers.int.get("col") or bm.faces.layers.int.new("col")

    def rule(self, spec):
        if spec not in self.rules:
            self.rules.append(spec)
        return self.rules.index(spec)

    def cidx(self, name):
        return self.colnames.index(name)

    def tag(self, verts, rule, col):
        ri = self.rule(rule)
        ci = self.cidx(col) if col is not None else None
        faces = set()
        for v in verts:
            v[self.L_rule] = ri
            faces.update(v.link_faces)
        if ci is not None:
            for f in faces:
                f[self.L_col] = ci
        return faces

    def color_faces(self, faces, col):
        ci = self.cidx(col)
        for f in faces:
            f[self.L_col] = ci

    # ---- 原语（全部带变换矩阵；返回新顶点列表）----
    def sphere(self, c, r, rule, col, seg=10, rings=6, rot=None):
        """UV 椭球（自己建顶点和面：bmesh.ops.create_uvsphere 的面顺序每次运行不同，导出不可重复）。"""
        m = Matrix.Translation(Vector(c)) @ (rot.to_4x4() if rot is not None else Matrix.Identity(4)) @ Matrix.Diagonal((r[0], r[1], r[2], 1))
        bm = self.bm
        top = bm.verts.new(m @ Vector((0, 0, 1)))
        grid = []
        for i in range(1, rings):
            th = math.pi * i / rings
            grid.append([bm.verts.new(m @ Vector((math.sin(th) * math.cos(2 * math.pi * k / seg),
                                                  math.sin(th) * math.sin(2 * math.pi * k / seg), math.cos(th))))
                         for k in range(seg)])
        bot = bm.verts.new(m @ Vector((0, 0, -1)))
        faces = []
        for k in range(seg):
            kk = (k + 1) % seg
            faces.append(bm.faces.new((top, grid[0][k], grid[0][kk])))
            for i in range(len(grid) - 1):
                faces.append(bm.faces.new((grid[i][k], grid[i + 1][k], grid[i + 1][kk], grid[i][kk])))
            faces.append(bm.faces.new((bot, grid[-1][kk], grid[-1][k])))
        self._orient(faces, m.translation)
        vs = [top] + [v for row in grid for v in row] + [bot]
        self.tag(vs, rule, col)
        return vs

    def box(self, c, size, rule, col, rot=None):
        m = Matrix.Translation(Vector(c)) @ (rot.to_4x4() if rot is not None else Matrix.Identity(4)) @ Matrix.Diagonal((size[0], size[1], size[2], 1))
        bm = self.bm
        vs = [bm.verts.new(m @ Vector((x, y, z))) for z in (-0.5, 0.5) for y in (-0.5, 0.5) for x in (-0.5, 0.5)]
        quads = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
        faces = [bm.faces.new([vs[i] for i in q]) for q in quads]
        self._orient(faces, m.translation)
        self.tag(vs, rule, col)
        return vs

    def cyl(self, c, r, depth, rule, col, seg=8, rot=None, r2=None):
        """圆柱 / 圆台（轴 = 局部 Z，两端 n 边形封口；同样自建以保证顺序固定）。"""
        m = Matrix.Translation(Vector(c)) @ (rot.to_4x4() if rot is not None else Matrix.Identity(4))
        bm = self.bm
        r2 = r if r2 is None else r2
        lo = [bm.verts.new(m @ Vector((r * math.cos(2 * math.pi * k / seg), r * math.sin(2 * math.pi * k / seg), -depth / 2)))
              for k in range(seg)]
        hi = [bm.verts.new(m @ Vector((r2 * math.cos(2 * math.pi * k / seg), r2 * math.sin(2 * math.pi * k / seg), depth / 2)))
              for k in range(seg)]
        faces = [bm.faces.new((lo[k], lo[(k + 1) % seg], hi[(k + 1) % seg], hi[k])) for k in range(seg)]
        faces.append(bm.faces.new(list(reversed(lo))))
        faces.append(bm.faces.new(hi))
        self._orient(faces, m.translation)
        vs = lo + hi
        self.tag(vs, rule, col)
        return vs

    def ring_band(self, pts, normals, axis, width, rule, col, lip=0.004):
        """闭合环带：pts/normals 为环上表面点与外法线；带宽 width 沿 axis；外表面 + 上下唇边。"""
        bm, n = self.bm, len(pts)
        ax = Vector(axis).normalized() * (width / 2)
        outer_t, outer_b, inner_t, inner_b = [], [], [], []
        for p, nn in zip(pts, normals):
            o = p + nn * lip
            outer_t.append(bm.verts.new(o + ax))
            outer_b.append(bm.verts.new(o - ax))
            inner_t.append(bm.verts.new(p - nn * 0.002 + ax))
            inner_b.append(bm.verts.new(p - nn * 0.002 - ax))
        faces = []
        for i in range(n):
            j = (i + 1) % n
            for quad in ((outer_b[i], outer_b[j], outer_t[j], outer_t[i]),
                         (outer_t[i], outer_t[j], inner_t[j], inner_t[i]),
                         (inner_b[i], inner_b[j], outer_b[j], outer_b[i])):
                try:
                    faces.append(bm.faces.new(quad))
                except ValueError:
                    pass
        vs = outer_t + outer_b + inner_t + inner_b
        self.tag(vs, rule, col)
        self._orient(faces, sum((p for p in pts), Vector()) / n)
        return vs

    def ribbon(self, pts, normals, width, rule, col, lift=0.003):
        """沿表面的细条（滚边、背带）：两侧顶点 + 单层四边形，法线朝外。"""
        bm, n = self.bm, len(pts)
        left, right = [], []
        for i in range(n):
            t = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
            s = t.cross(normals[i]).normalized() * (width / 2)
            o = pts[i] + normals[i] * lift
            left.append(bm.verts.new(o + s))
            right.append(bm.verts.new(o - s))
        faces = []
        for i in range(n - 1):
            faces.append(bm.faces.new((left[i], right[i], right[i + 1], left[i + 1])))
        for i, f in enumerate(faces):
            f.normal_update()
            if f.normal.dot(normals[i]) < 0:
                f.normal_flip()
        vs = left + right
        self.tag(vs, rule, col)
        return vs

    def tube(self, pts, radius, rule, col, sides=4):
        """沿折线的细管（链子、听诊器管、眼镜绳）。"""
        bm = self.bm
        rings = []
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            fr = frame_from_axis(t, (0, 0, 1) if abs(t.z) < 0.9 else (0, -1, 0))
            ring = []
            for k in range(sides):
                a = 2 * math.pi * k / sides
                ring.append(bm.verts.new(p + fr @ Vector((math.cos(a) * radius, math.sin(a) * radius, 0))))
            rings.append(ring)
        faces = []
        for i in range(len(rings) - 1):
            for k in range(sides):
                kk = (k + 1) % sides
                faces.append(bm.faces.new((rings[i][k], rings[i][kk], rings[i + 1][kk], rings[i + 1][k])))
        for i in (0, len(rings) - 1):
            faces.append(bm.faces.new(rings[i] if i else list(reversed(rings[i]))))
        bm.normal_update()
        for f in faces:          # 管面法线朝外（远离折线）
            c = f.calc_center_median()
            idx = min(range(len(pts)), key=lambda j: (pts[j] - c).length)
            if f.normal.dot(c - pts[idx]) < 0 and len(f.verts) == 4:
                f.normal_flip()
        vs = [v for r in rings for v in r]
        self.tag(vs, rule, col)
        return vs

    def _orient(self, faces, center):
        for f in faces:
            f.normal_update()
            if f.normal.dot(f.calc_center_median() - center) < 0:
                f.normal_flip()

    def finish(self, name, mat):
        """写出网格：rule / col 变为属性，col -> 角点颜色属性 Col（sRGB 字节色）。"""
        bm = self.bm
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        self.bm = None
        ca = me.color_attributes.new(COLOR_ATTR, 'BYTE_COLOR', 'CORNER')
        me.color_attributes.active_color = ca
        me.color_attributes.render_color_index = me.color_attributes.find(COLOR_ATTR)
        cols = [hex_srgb(self.palette[n]) + (1.0,) for n in self.colnames]
        fcol = [0] * len(me.polygons)
        me.attributes["col"].data.foreach_get("value", fcol)
        flat = []
        for poly in me.polygons:
            c = cols[fcol[poly.index]]
            for _ in range(poly.loop_total):
                flat.extend(c)
        ca.data.foreach_set("color_srgb", flat)
        me.materials.append(mat)
        return me


def mesh_digest(ob):
    """网格内容摘要（顶点、面、顶点组权重、颜色）：用于确认两次构建结果一致。"""
    import hashlib
    me = ob.data
    h = hashlib.sha1()
    for v in me.vertices:
        h.update(("%.6f,%.6f,%.6f;" % tuple(v.co)).encode())
        for g in v.groups:
            h.update(("%d:%.6f;" % (g.group, g.weight)).encode())
    for p in me.polygons:
        h.update((",".join(str(i) for i in p.vertices) + "|").encode())
    ca = me.color_attributes.get(COLOR_ATTR)
    if ca:
        for d in ca.data:
            h.update(("%.4f%.4f%.4f" % tuple(d.color_srgb[:3])).encode())
    h.update(("%d" % sum(1 for e in me.edges if e.use_edge_sharp)).encode())
    return h.hexdigest()[:16]


def tri_count(me):
    me.calc_loop_triangles()
    return len(me.loop_triangles)


def evaluated_verts(ob):
    """当前帧（含骨骼形变）的世界坐标顶点列表。"""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    mw = ob.matrix_world
    out = [mw @ v.co for v in me.vertices]
    ev.to_mesh_clear()
    return out
