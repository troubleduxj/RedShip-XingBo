# -*- coding: utf-8 -*-
"""Procedural materials. Emissive materials are separate (E_*) for runtime control."""
import bpy
from .core import MATS


def lin(hexstr, a=1.0):
    h = hexstr.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    c = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return (*c, a)


class NT:
    """Tiny node-tree helper."""

    def __init__(self, mat):
        self.nt = mat.node_tree
        self.nt.nodes.clear()
        self.x = 0

    def n(self, kind, **kw):
        node = self.nt.nodes.new(kind)
        node.location = (self.x, 0)
        self.x -= 180
        for k, v in kw.items():
            if k.startswith("i_"):
                node.inputs[k[2:].replace("_", " ")].default_value = v
            else:
                setattr(node, k, v)
        return node

    def L(self, a, b):
        self.nt.links.new(a, b)

    def math(self, op, a, b=None, clamp=False):
        m = self.n("ShaderNodeMath", operation=op, use_clamp=clamp)
        for i, s in enumerate((a, b)):
            if s is None:
                continue
            if isinstance(s, (int, float)):
                m.inputs[i].default_value = s
            else:
                self.L(s, m.inputs[i])
        return m.outputs[0]

    def mrange(self, s, a, b, c=0.0, d=1.0, smooth=True):
        m = self.n("ShaderNodeMapRange", interpolation_type='SMOOTHSTEP' if smooth else 'LINEAR')
        self.L(s, m.inputs[0])
        for i, v in zip((1, 2, 3, 4), (a, b, c, d)):
            m.inputs[i].default_value = v
        return m.outputs[0]

    def mix(self, fac, a, b, blend='MIX'):
        m = self.n("ShaderNodeMix", data_type='RGBA', blend_type=blend)
        for sock, val in ((m.inputs[0], fac), (m.inputs[6], a), (m.inputs[7], b)):
            if isinstance(val, (int, float)) or isinstance(val, tuple):
                sock.default_value = val
            else:
                self.L(val, sock)
        return m.outputs[2]

    def mixf(self, fac, a, b):
        m = self.n("ShaderNodeMix", data_type='FLOAT')
        for sock, val in ((m.inputs[0], fac), (m.inputs[2], a), (m.inputs[3], b)):
            if isinstance(val, (int, float)):
                sock.default_value = val
            else:
                self.L(val, sock)
        return m.outputs[0]


def new_mat(name):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    t = NT(m)
    out = t.n("ShaderNodeOutputMaterial")
    bsdf = t.n("ShaderNodeBsdfPrincipled")
    t.L(bsdf.outputs[0], out.inputs[0])
    MATS[name] = m
    return m, t, bsdf


def coords(t):
    tc = t.n("ShaderNodeTexCoord")
    sep = t.n("ShaderNodeSeparateXYZ")
    t.L(tc.outputs["Object"], sep.inputs[0])
    return tc.outputs["Object"], sep.outputs


def fx(t):
    a = t.n("ShaderNodeAttribute", attribute_name="FX", attribute_type='GEOMETRY')
    sep = t.n("ShaderNodeSeparateColor")
    t.L(a.outputs["Color"], sep.inputs[0])
    return sep.outputs  # R burn, G frost, B soot


def apply_fx(t, pos, col, rough, strength=1.0):
    """Mix burn / frost / soot (from FX colour attribute) into colour + roughness."""
    burn, frost, soot = fx(t)
    nz = t.n("ShaderNodeTexNoise", i_Scale=1.6, i_Detail=8.0, i_Roughness=0.62)
    t.L(pos, nz.inputs["Vector"])
    nzv = t.math('SUBTRACT', nz.outputs["Fac"], 0.5)
    bm = t.mrange(t.math('ADD', burn, t.math('MULTIPLY', nzv, 0.9)), 0.22, 0.8)
    bm = t.math('MULTIPLY', bm, strength)
    ramp = t.n("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = lin("#0A0807")
    ramp.color_ramp.elements[1].color = lin("#3A2C22")
    ramp.color_ramp.elements[1].position = 0.8
    t.L(t.math('SUBTRACT', 1.0, bm), ramp.inputs[0])     # core black, edges warm-brown heat tint
    col = t.mix(bm, col, ramp.outputs[0])
    sm = t.math('MULTIPLY', t.mrange(t.math('ADD', soot, nzv), 0.1, 0.9), 0.55)
    col = t.mix(sm, col, lin("#2B2723"))
    vor = t.n("ShaderNodeTexVoronoi", i_Scale=38.0)
    t.L(pos, vor.inputs["Vector"])
    fm = t.mrange(t.math('ADD', frost, t.math('MULTIPLY', nzv, 1.1)), 0.15, 0.55)
    fcol = t.mix(vor.outputs["Distance"], lin("#F4FAFF"), lin("#A9C9E6"))
    col = t.mix(fm, col, fcol)
    rough = t.mixf(bm, rough, 0.85)
    rough = t.mixf(fm, rough, 0.7)
    return col, rough, fm
