# -*- coding: utf-8 -*-
"""发型：寸头（老周）/ 低束发（林知晚）/ 波波头（苏砚）/ 短乱发 + 头巾（阿荔）/ 梳整短发 + 两鬓灰（陈默）/ 平头（陆野）。
做法：比头大一圈的椭球壳，按发际线函数删掉脸部和颈部的顶点；全部权重给 head。"""
import math
import random
import bmesh
from mathutils import Vector
from . import params as P
from .body import R_HEAD


def _lerp(a, b, t):
    return a + (b - a) * t


def _cap(B, hc, r, thick, keep, col, seg=16, rings=10, jitter=0.0, rng=None, inner=False):
    rr = (r[0] + thick, r[1] + thick, r[2] + thick)
    vs = B.sphere(hc, rr, R_HEAD, col, seg=seg, rings=rings)
    kill = []
    for v in vs:
        d = Vector(((v.co.x - hc.x) / rr[0], (v.co.y - hc.y) / rr[1], (v.co.z - hc.z) / rr[2]))
        if not keep(d):
            kill.append(v)
    bmesh.ops.delete(B.bm, geom=kill, context='VERTS')
    left = [v for v in vs if v.is_valid]
    if jitter and rng:
        for v in sorted(left, key=lambda v: (round(v.co.x, 5), round(v.co.y, 5), round(v.co.z, 5))):
            off = (v.co - hc)
            v.co = hc + off * (1 + rng.random() * jitter / off.length)
    if inner:
        _inner(B, left, hc, col)
    return left


def _inner(B, verts, hc, col):
    """发壳内层（法线反向、略向内收），让发片从里侧看也不透。"""
    B.bm.faces.index_update()
    faces = sorted({f for v in verts for f in v.link_faces}, key=lambda f: f.index)   # 固定顺序（集合按地址排序不可重复）
    res = bmesh.ops.duplicate(B.bm, geom=faces)
    nv = [g for g in res["geom"] if isinstance(g, bmesh.types.BMVert)]
    nf = [g for g in res["geom"] if isinstance(g, bmesh.types.BMFace)]
    for v in nv:
        off = v.co - hc
        v.co = hc + off * (1 - 0.006 / max(off.length, 1e-4))
    bmesh.ops.reverse_faces(B.bm, faces=nf)
    B.tag(nv, R_HEAD, col)


def _front(d):
    """0 = 后脑，1 = 前额。"""
    return max(0.0, min(1.0, (1 - d.y) / 2))


def build(B, c, hc, r):
    style = c["hair"]
    rng = random.Random(P.SEED + P.CREW_IDS.index(c["id"]))
    if style == "crew":            # 灰白寸头、发际后退
        def keep(d):
            hl = _lerp(-0.30, 0.62, _front(d) ** 1.4)
            if abs(d.x) > 0.45 and d.y < -0.25:
                hl = max(hl, 0.50)       # 两额角后退
            return d.z > hl
        _cap(B, hc, r, 0.008, keep, "hair")
    elif style == "flat":          # 平头
        def keep(d):
            return d.z > _lerp(-0.38, 0.40, _front(d) ** 1.3)
        vs = _cap(B, hc, r, 0.011, keep, "hair")
        top = hc.z + r[2] + 0.004              # 压平头顶（仍高于头皮，不穿模）
        for v in vs:
            v.co.z = min(v.co.z, top)
    elif style == "side_part":     # 梳整短发、两鬓灰
        def keep(d):
            return d.z > _lerp(-0.42, 0.36, _front(d) ** 1.3)
        vs = _cap(B, hc, r, 0.015, keep, "hair")
        for v in vs:
            d = (v.co - hc)
            if v.co.x > 0.01 and d.z > 0:
                v.co += d.normalized() * 0.004       # 左侧分缝处略蓬
        grey = B.cidx("hair2")
        for v in vs:
            dz = (v.co.z - hc.z) / r[2]
            if abs(v.co.x - hc.x) / r[0] > 0.62 and dz < 0.5:
                for f in v.link_faces:
                    f[B.L_col] = grey
    elif style == "low_tie":       # 黑色齐肩低束发
        def keep(d):
            return d.z > _lerp(-0.70, 0.30, _front(d) ** 1.2)
        _cap(B, hc, r, 0.014, keep, "hair")
        by = hc.y + r[1] + 0.012
        B.sphere((0, by, hc.z - 0.085), (0.036, 0.032, 0.05), R_HEAD, "hair", 8, 5)
        B.sphere((0, by + 0.006, hc.z - 0.16), (0.03, 0.026, 0.065), R_HEAD, "hair", 8, 5)
    elif style == "bob":           # 黑色齐肩波波头 + 齐刘海
        def keep(d):
            if d.z < -0.86:
                return False
            if d.y < -0.42:
                return d.z > 0.30
            return True
        vs = _cap(B, hc, r, 0.013, keep, "hair", seg=18, rings=11)
        for v in vs:
            dz = (v.co.z - hc.z) / r[2]
            if dz < 0:
                k = 1 + 0.16 * (-dz)
                v.co.x = hc.x + (v.co.x - hc.x) * k
                v.co.y = hc.y + (v.co.y - hc.y) * (1 + 0.10 * (-dz))
        _inner(B, vs, hc, "hair")
    elif style == "messy":         # 短乱发 + 绿头巾
        def keep(d):
            return d.z > _lerp(-0.48, 0.22, _front(d) ** 1.2)
        _cap(B, hc, r, 0.014, keep, "hair", jitter=0.012, rng=rng)

        def band(d):              # 头巾：绕头一圈的宽带（球壳 16 环，保留 2 排面）
            return 0.15 < d.z < 0.60
        _cap(B, hc, r, 0.032, band, "hair2", seg=16, rings=16)
        by = hc.y + r[1] + 0.022
        B.sphere((0, by, hc.z + 0.03), (0.022, 0.016, 0.02), R_HEAD, "hair2", 6, 4)
        B.sphere((0.012, by + 0.012, hc.z - 0.02), (0.012, 0.008, 0.035), R_HEAD, "hair2", 6, 4)
        B.sphere((-0.014, by + 0.010, hc.z - 0.015), (0.012, 0.008, 0.03), R_HEAD, "hair2", 6, 4)
    else:
        raise ValueError(style)
