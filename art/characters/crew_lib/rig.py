# -*- coding: utf-8 -*-
"""共享骨架 crew_rig（25 骨，1.75 m 基准）+ 程序化权重（骨段距离衰减 1/(d+ε)^4，取最近 3 根，四肢按 x 符号门控）。
不用骨骼热量法：后台模式下热量法在非流形接缝处会失败，距离法结果确定、可重复。"""
import bpy
from mathutils import Vector
from . import params as P

RIG_NAME = "crew_rig"
EPS = 0.01


def build_rig(coll):
    arm = bpy.data.armatures.new(RIG_NAME)
    ob = bpy.data.objects.new(RIG_NAME, arm)
    coll.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = {}
    for name, h, t, parent in P.BONES:
        b = arm.edit_bones.new(name)
        b.head, b.tail = Vector(h), Vector(t)
        b.roll = 0.0
        b.use_deform = True
        eb[name] = b
    for name, h, t, parent in P.BONES:
        if parent:
            eb[name].parent = eb[parent]
            eb[name].use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in ob.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    arm.display_type = 'STICK'
    return ob


def _seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
    return (p - (a + ab * t)).length


def _radius(bone):
    base = bone.split(".")[0]
    return P.BONE_RADIUS.get(base, 0.04)


def weights(ob, rules):
    """按每个顶点的 rule 属性写顶点组。rules: core.Builder.rules。"""
    me = ob.data
    segs = {n: (Vector(h), Vector(t)) for n, h, t, _ in P.BONES}
    groups = {n: ob.vertex_groups.new(name=n) for n in P.BONE_NAMES}
    ra = me.attributes["rule"]
    rvals = [0] * len(me.vertices)
    ra.data.foreach_get("value", rvals)
    for v in me.vertices:
        spec = rules[rvals[v.index]]
        p = v.co
        if spec[0] == "fixed":
            groups[spec[1]].add([v.index], 1.0, 'REPLACE')
            continue
        _, bones, gate = spec
        cand = bones
        if gate:
            if p.x > 0.02:
                cand = [b for b in bones if not b.endswith(".R")]
            elif p.x < -0.02:
                cand = [b for b in bones if not b.endswith(".L")]
        ds = []
        for b in cand:
            a, t = segs[b]
            d = max(0.0, _seg_dist(p, a, t) - _radius(b))
            ds.append((d, b))
        ds.sort()
        top = ds[:3]
        ws = [(1.0 / (d + EPS) ** 4, b) for d, b in top]
        s = sum(w for w, _ in ws)
        ws = [(w, b) for w, b in ws if w / s > 2e-3]
        s = sum(w for w, _ in ws)
        for w, b in ws:
            groups[b].add([v.index], w / s, 'REPLACE')
    return groups


def bind(ob, rig):
    ob.parent = rig
    ob.matrix_parent_inverse.identity()
    m = ob.modifiers.new("Armature", 'ARMATURE')
    m.object = rig
    m.use_vertex_groups = True
