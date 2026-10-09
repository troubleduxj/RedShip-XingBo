# -*- coding: utf-8 -*-
"""Math helpers + MeshBuilder that accumulates geometry and emits one object."""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, noise

SHIP_COLL = "XINGBO_SHIP"
STAGE_COLL = "XINGBO_STAGE"
MATS = {}            # name -> bpy material (filled by mats.py)
FX_SPOTS = []        # (center Vector, radius, (burn, frost, soot))


def clamp(v, a=0.0, b=1.0):
    return a if v < a else b if v > b else v


def lerp(a, b, t):
    return a + (b - a) * t


def sstep(t):
    t = clamp(t)
    return t * t * (3 - 2 * t)


def spow(c, e):
    return math.copysign(abs(c) ** e, c)


def V(*a):
    return Vector(a if len(a) == 3 else a[0])


def frame(origin, z, xhint=(1, 0, 0)):
    """Matrix whose local Z = z (normal), local X ~ xhint projected."""
    z = Vector(z).normalized()
    x = Vector(xhint)
    x = (x - z * x.dot(z))
    if x.length < 1e-6:
        x = Vector((0, 1, 0)) - z * z.y
    x.normalize()
    y = z.cross(x)
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = Vector(origin)
    return m


def T(x=0.0, y=0.0, z=0.0):
    return Matrix.Translation((x, y, z))


def R(deg, axis):
    return Matrix.Rotation(math.radians(deg), 4, axis)


def S(sx, sy=None, sz=None):
    sy = sx if sy is None else sy
    sz = sx if sz is None else sz
    return Matrix.Diagonal((sx, sy, sz, 1.0))


def fx_at(p):
    """Per-vertex FX colour: R burn, G frost, B soot."""
    b = f = s = 0.0
    for c, r, (kb, kf, ks) in FX_SPOTS:
        d = (p - c).length
        n = noise.noise(p * 0.9) * 0.35
        w = clamp(1.0 - d / r + n) ** 1.3
        b, f, s = max(b, w * kb), max(f, w * kf), max(s, w * ks)
    s = max(s, clamp((2.5 - p.x) / 5.0) * 0.7)       # exhaust soot at stern
    return (b, f, s, 1.0)


def coll(name):
    c = bpy.data.collections.get(name)
    if c is None:
        c = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(c)
    return c


class MB:
    """Mesh builder: verts/faces with per-face material and smooth flag."""

    def __init__(self, name):
        self.name = name
        self.v, self.f, self.fm, self.fs = [], [], [], []
        self.mats = []
        self.glow = {}       # vertex index -> GLOW value (emission falloff), default 1.0
        self.nrm = {}        # vertex index -> custom normal (fillet edge rows)

    def set_glow(self, o, fn):
        """Assign GLOW = fn(vertex) to every vertex appended since index o (fn gets the local-space point)."""
        for k in range(o, len(self.v)):
            self.glow[k] = fn(self.v[k])

    def mi(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def add(self, verts, faces, mat, smooth=False, M=None, fmats=None, recalc=False, out=None):
        o = len(self.v)
        if M is not None:
            verts = [M @ Vector(p) for p in verts]
        else:
            verts = [Vector(p) for p in verts]
        if recalc:
            faces = self._recalc(verts, faces)
        if out is not None:   # per-face orientation toward out(center) direction
            nf = []
            for fc in faces:
                c = sum((verts[i] for i in fc), Vector()) / len(fc)
                nrm = Vector()
                for a in range(len(fc)):
                    p, q = verts[fc[a]], verts[fc[(a + 1) % len(fc)]]
                    nrm += Vector(((p.y - q.y) * (p.z + q.z), (p.z - q.z) * (p.x + q.x), (p.x - q.x) * (p.y + q.y)))
                nf.append(tuple(reversed(fc)) if nrm.dot(out(c)) < 0 else fc)
            faces = nf
        self.v.extend(verts)
        base = self.mi(mat)
        for k, fc in enumerate(faces):
            self.f.append([o + i for i in fc])
            self.fm.append(self.mi(fmats[k]) if fmats else base)
            self.fs.append(smooth)
        return o

    @staticmethod
    def _recalc(verts, faces):
        bm = bmesh.new()
        bv = [bm.verts.new(p) for p in verts]
        bf = []
        for fc in faces:
            try:
                bf.append(bm.faces.new([bv[i] for i in fc]))
            except ValueError:
                bf.append(None)
        bm.verts.index_update()
        bmesh.ops.recalc_face_normals(bm, faces=[x for x in bf if x])
        out = [[v.index for v in x.verts] if x else fc for x, fc in zip(bf, faces)]
        bm.free()
        return out

    def build(self, collection=SHIP_COLL, fx=True, mods=()):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata([tuple(p) for p in self.v], [], self.f)
        me.polygons.foreach_set("material_index", self.fm)
        me.polygons.foreach_set("use_smooth", self.fs)
        for m in self.mats:
            me.materials.append(MATS[m] if isinstance(m, str) else m)
        if fx and self.v:
            a = me.color_attributes.new("FX", 'FLOAT_COLOR', 'POINT')
            flat = []
            for p in self.v:
                flat.extend(fx_at(p))
            a.data.foreach_set("color", flat)
        if self.glow and self.v:
            a = me.color_attributes.new("GLOW", 'FLOAT_COLOR', 'POINT')
            flat = []
            for k in range(len(self.v)):
                g = self.glow.get(k, 1.0)
                flat.extend((g, g, g, 1.0))
            a.data.foreach_set("color", flat)
        me.validate(clean_customdata=False)
        me.update()
        if self.nrm and len(me.vertices) == len(self.v):
            ns = [tuple(self.nrm[k]) if k in self.nrm else tuple(me.vertices[k].normal) for k in range(len(self.v))]
            me.normals_split_custom_set_from_vertices(ns)
        ob = bpy.data.objects.new(self.name, me)
        coll(collection).objects.link(ob)
        for kind, kw in mods:
            m = ob.modifiers.new(kind, kind)
            for k, val in kw.items():
                setattr(m, k, val)
        return ob
