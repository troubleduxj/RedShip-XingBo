# -*- coding: utf-8 -*-
"""Material library for XINGBO v4."""
from .mats import new_mat, lin, coords, apply_fx


def seam(t, v, period, offset, w0=0.012, w1=0.032):
    """Mask = 1 on lines v = offset + k*period."""
    a = t.math('ADD', t.math('DIVIDE', t.math('SUBTRACT', v, offset), period), 0.5)
    d = t.math('MULTIPLY', t.math('ABSOLUTE', t.math('SUBTRACT', t.math('FRACT', a), 0.5)), period)
    return t.mrange(d, w0, w1, 1.0, 0.0)


def panel_mat(name, base, rough=0.45, grime=0.35, var=0.06, px=2.6, pz=3.2, py=2.8,
              seam_dark=0.55, metallic=0.0, coat=0.15, inset=False):
    m, t, b = new_mat(name)
    pos, (x, y, z) = coords(t)
    geo = t.n("ShaderNodeNewGeometry")
    nsep = t.n("ShaderNodeSeparateXYZ")
    t.L(geo.outputs["Normal"], nsep.inputs[0])
    nz = t.math('ABSOLUTE', nsep.outputs[2])
    side = t.mrange(nz, 0.55, 0.8, 1.0, 0.0)
    topm = t.mrange(nz, 0.7, 0.9, 0.0, 1.0)
    row = t.math('FLOOR', t.math('DIVIDE', t.math('SUBTRACT', z, 1.8), pz))
    xo = t.math('ADD', x, t.math('MULTIPLY', row, px * 0.5))
    s_x = seam(t, xo, px, 0.0)
    s_z = t.math('MULTIPLY', seam(t, z, pz, 1.8), side)
    s_y = t.math('MULTIPLY', seam(t, y, py, py * 0.5), topm)
    s = t.math('MAXIMUM', t.math('MAXIMUM', s_x, s_z), s_y)
    # panel id -> tint
    cid = t.n("ShaderNodeCombineXYZ")
    t.L(t.math('FLOOR', t.math('DIVIDE', xo, px)), cid.inputs[0])
    t.L(row, cid.inputs[1])
    t.L(t.math('FLOOR', t.math('DIVIDE', y, py)), cid.inputs[2])
    wn = t.n("ShaderNodeTexWhiteNoise", noise_dimensions='3D')
    t.L(cid.outputs[0], wn.inputs["Vector"])
    tint = t.math('ADD', 1.0 - var / 2, t.math('MULTIPLY', wn.outputs["Value"], var))
    cm = t.n("ShaderNodeMix", data_type='RGBA', blend_type='MULTIPLY')
    cm.inputs[0].default_value = 1.0
    cm.inputs[6].default_value = lin(base)
    tc = t.n("ShaderNodeCombineColor")
    for i in range(3):
        t.L(tint, tc.inputs[i])
    t.L(tc.outputs[0], cm.inputs[7])
    col = cm.outputs[2]
    ins = None
    if inset:
        # shallow recessed sub-panels on ~45% of the side panels + a split line on some (bump only, no faces)
        sc = t.n("ShaderNodeSeparateColor")
        t.L(wn.outputs["Color"], sc.inputs[0])
        u = t.math('FRACT', t.math('DIVIDE', xo, px))
        w = t.math('FRACT', t.math('DIVIDE', t.math('SUBTRACT', z, 1.8), pz))
        ru = t.math('MULTIPLY', t.mrange(u, 0.07, 0.09), t.mrange(u, 0.91, 0.93, 1.0, 0.0))
        rw = t.math('MULTIPLY', t.mrange(w, 0.12, 0.14), t.mrange(w, 0.86, 0.88, 1.0, 0.0))
        sel = t.math('MULTIPLY', t.math('GREATER_THAN', sc.outputs[1], 0.55), side)
        ins = t.math('MULTIPLY', t.math('MULTIPLY', ru, rw), sel)
        dw = t.math('MULTIPLY', t.math('ABSOLUTE', t.math('SUBTRACT', w, 0.5)), pz)
        split = t.math('MULTIPLY', t.mrange(dw, 0.01, 0.025, 1.0, 0.0),
                       t.math('MULTIPLY', ins, t.math('GREATER_THAN', sc.outputs[2], 0.5)))
        s = t.math('MAXIMUM', s, t.math('MULTIPLY', split, 0.7))
        col = t.mix(t.math('MULTIPLY', ins, 0.07), col, lin("#5E5A52"))
    # grime: noise * bottom bias + streaks + AO crevices
    gn = t.n("ShaderNodeTexNoise", i_Scale=0.45, i_Detail=6.0, i_Roughness=0.6)
    t.L(pos, gn.inputs["Vector"])
    mp = t.n("ShaderNodeMapping", vector_type='POINT')
    mp.inputs["Scale"].default_value = (2.5, 2.5, 0.25)
    t.L(pos, mp.inputs["Vector"])
    st = t.n("ShaderNodeTexNoise", i_Scale=1.2, i_Detail=3.0)
    t.L(mp.outputs[0], st.inputs["Vector"])
    bottom = t.mrange(z, 2.0, -5.5, 0.15, 1.0)
    g = t.math('MULTIPLY', t.mrange(gn.outputs["Fac"], 0.42, 0.75), bottom)
    g = t.math('ADD', g, t.math('MULTIPLY', t.mrange(st.outputs["Fac"], 0.55, 0.8), 0.35))
    ao = t.n("ShaderNodeAmbientOcclusion", samples=8, i_Distance=0.6)
    g = t.math('ADD', g, t.math('MULTIPLY', t.math('SUBTRACT', 1.0, ao.outputs["AO"]), 0.9))
    g = t.math('MULTIPLY', t.math('MINIMUM', g, 1.0), grime)
    col = t.mix(g, col, lin("#6F675C"))
    col = t.mix(t.math('MULTIPLY', s, seam_dark), col, lin("#1C1D20"))
    rough_s = t.math('ADD', rough, t.math('MULTIPLY', g, 0.25))
    col, rough_s, frost = apply_fx(t, pos, col, rough_s)
    bump = t.n("ShaderNodeBump", i_Strength=0.35, i_Distance=0.02)
    hn = t.n("ShaderNodeTexNoise", i_Scale=14.0, i_Detail=4.0)
    t.L(pos, hn.inputs["Vector"])
    h = t.math('SUBTRACT', t.math('MULTIPLY', hn.outputs["Fac"], 0.08), s)
    if ins is not None:
        h = t.math('SUBTRACT', h, t.math('MULTIPLY', ins, 0.45))
    h = t.math('ADD', h, t.math('MULTIPLY', frost, t.math('MULTIPLY', hn.outputs["Fac"], 0.6)))
    t.L(h, bump.inputs["Height"])
    t.L(col, b.inputs["Base Color"])
    t.L(rough_s, b.inputs["Roughness"])
    t.L(bump.outputs[0], b.inputs["Normal"])
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Coat Weight"].default_value = coat
    return m


def _cells(t, u, v, p):
    """Grid of pitch p in (u, v): -> (seam distance (m), cell-id vector)."""
    fu, fv = t.math('DIVIDE', u, p), t.math('DIVIDE', v, p)
    du = t.math('MULTIPLY', t.math('ABSOLUTE', t.math('SUBTRACT', t.math('FRACT', fu), 0.5)), p)
    dv = t.math('MULTIPLY', t.math('ABSOLUTE', t.math('SUBTRACT', t.math('FRACT', fv), 0.5)), p)
    d = t.math('SUBTRACT', p * 0.5, t.math('MAXIMUM', du, dv))         # distance to the nearest grid line
    cid = t.n("ShaderNodeCombineXYZ")
    t.L(t.math('FLOOR', fu), cid.inputs[0])
    t.L(t.math('FLOOR', fv), cid.inputs[1])
    cid.inputs[2].default_value = p * 7.13
    return d, cid.outputs[0]


def tile_mat(name, base, rough=0.58, pitch=2.0, var=0.16, seam=0.32, stain=0.5, coat=0.04, seed=0.0):
    """v4.3 thermal tiles: 3 tile sizes (pitch, /2, /4) chosen per big cell, thin light-grey grout lines
    (not black), per-tile tone / hue jitter, a few replaced tiles, run-off streaks, soot blotches.
    Side faces tile in (x, z), belly faces in (x, y)."""
    m, t, b = new_mat(name)
    pos, (x, y, z) = coords(t)
    geo = t.n("ShaderNodeNewGeometry")
    nsep = t.n("ShaderNodeSeparateXYZ")
    t.L(geo.outputs["Normal"], nsep.inputs[0])
    flat = t.mrange(t.math('ABSOLUTE', nsep.outputs[2]), 0.6, 0.8)          # 1 = belly-facing
    v = t.mixf(flat, z, y)
    ds, ids = [], []
    for k, p in enumerate((pitch, pitch / 2, pitch / 4)):
        d, cid = _cells(t, x, v, p)
        ds.append(d); ids.append(cid)
    h0 = t.n("ShaderNodeTexWhiteNoise", noise_dimensions='3D'); t.L(ids[0], h0.inputs["Vector"])
    h1 = t.n("ShaderNodeTexWhiteNoise", noise_dimensions='3D'); t.L(ids[1], h1.inputs["Vector"])
    h2 = t.n("ShaderNodeTexWhiteNoise", noise_dimensions='3D'); t.L(ids[2], h2.inputs["Vector"])
    s1 = t.math('LESS_THAN', h0.outputs["Value"], 0.55)                       # big cell split into 2x2
    s2 = t.math('MULTIPLY', s1, t.math('LESS_THAN', h1.outputs["Value"], 0.3))   # some of those split again
    w = 0.006
    g0 = t.mrange(ds[0], w, w + 0.012, 1.0, 0.0)
    g1 = t.math('MULTIPLY', t.mrange(ds[1], w, w + 0.012, 1.0, 0.0), s1)
    g2 = t.math('MULTIPLY', t.mrange(ds[2], w * 0.8, w * 0.8 + 0.01, 1.0, 0.0), s2)
    grout = t.math('MAXIMUM', t.math('MAXIMUM', g0, g1), g2)
    # per-tile id of the finest active level -> tone / hue jitter
    hv = t.mixf(s1, h0.outputs["Value"], h1.outputs["Value"])
    hv = t.mixf(s2, hv, h2.outputs["Value"])
    hc = t.n("ShaderNodeSeparateColor")
    t.L(t.mix(s2, t.mix(s1, h0.outputs["Color"], h1.outputs["Color"]), h2.outputs["Color"]), hc.inputs[0])
    tone = t.math('ADD', 1.0 - var / 2, t.math('MULTIPLY', hv, var))
    tc = t.n("ShaderNodeCombineColor")                                      # slight warm / cool hue drift
    t.L(t.math('MULTIPLY', tone, t.math('ADD', 0.97, t.math('MULTIPLY', hc.outputs[0], 0.05))), tc.inputs[0])
    t.L(tone, tc.inputs[1])
    t.L(t.math('MULTIPLY', tone, t.math('ADD', 0.97, t.math('MULTIPLY', hc.outputs[2], 0.07))), tc.inputs[2])
    col = t.mix(1.0, lin(base), tc.outputs[0], 'MULTIPLY')
    # replaced tiles: ~6% noticeably lighter / bluer, ~5% darker
    rep = t.math('GREATER_THAN', hc.outputs[1], 0.97)
    dk = t.math('LESS_THAN', hc.outputs[1], 0.035)
    col = t.mix(t.math('MULTIPLY', rep, 0.3), col, lin("#8D949C"))
    col = t.mix(t.math('MULTIPLY', dk, 0.45), col, lin("#25282C"))
    # run-off streaks (stretched noise, mostly on the flanks) + soot / oil blotches
    mp = t.n("ShaderNodeMapping", vector_type='POINT')
    mp.inputs["Scale"].default_value = (1.6, 1.6, 0.12)
    mp.inputs["Location"].default_value = (seed, seed * 0.7, 0.0)
    t.L(pos, mp.inputs["Vector"])
    sn = t.n("ShaderNodeTexNoise", i_Scale=2.2, i_Detail=4.0, i_Roughness=0.55)
    t.L(mp.outputs[0], sn.inputs["Vector"])
    streak = t.math('MULTIPLY', t.mrange(sn.outputs["Fac"], 0.56, 0.75), t.math('SUBTRACT', 1.0, flat))
    bn = t.n("ShaderNodeTexNoise", i_Scale=0.35, i_Detail=7.0, i_Roughness=0.62)
    t.L(pos, bn.inputs["Vector"])
    blot = t.mrange(bn.outputs["Fac"], 0.55, 0.72)
    fine = t.n("ShaderNodeTexNoise", i_Scale=9.0, i_Detail=3.0)
    t.L(pos, fine.inputs["Vector"])
    # belly: exhaust / oil streaks running aft along the airflow (X)
    mb_ = t.n("ShaderNodeMapping", vector_type='POINT')
    mb_.inputs["Scale"].default_value = (0.1, 1.4, 1.4)
    mb_.inputs["Location"].default_value = (seed * 0.3, seed, 0.0)
    t.L(pos, mb_.inputs["Vector"])
    on = t.n("ShaderNodeTexNoise", i_Scale=2.0, i_Detail=5.0, i_Roughness=0.6)
    t.L(mb_.outputs[0], on.inputs["Vector"])
    streak = t.math('ADD', streak, t.math('MULTIPLY', t.mrange(on.outputs["Fac"], 0.54, 0.76), flat))
    dirt = t.math('MINIMUM', t.math('ADD', t.math('MULTIPLY', streak, 0.6), t.math('MULTIPLY', blot, 0.85)), 1.0)
    dirt = t.math('MULTIPLY', dirt, t.math('ADD', 0.6, t.math('MULTIPLY', fine.outputs["Fac"], 0.6)))
    dirt = t.math('MULTIPLY', dirt, stain)
    col = t.mix(dirt, col, lin("#1E1B18"))
    # light-grey grout (lighter than the tile, thin) -> reads as a gap filler, not a black tile grid
    col = t.mix(t.math('MULTIPLY', grout, seam), col, lin("#8A8E92"))
    r = t.math('ADD', rough, t.math('MULTIPLY', t.math('SUBTRACT', hv, 0.5), 0.12))
    r = t.math('ADD', r, t.math('MULTIPLY', dirt, 0.2))
    col, r, frost = apply_fx(t, pos, col, r)
    bump = t.n("ShaderNodeBump", i_Strength=0.3, i_Distance=0.02)
    hn = t.n("ShaderNodeTexNoise", i_Scale=16.0, i_Detail=3.0)
    t.L(pos, hn.inputs["Vector"])
    hgt = t.math('SUBTRACT', t.math('MULTIPLY', hn.outputs["Fac"], 0.05), t.math('MULTIPLY', grout, 0.6))
    hgt = t.math('ADD', hgt, t.math('MULTIPLY', t.math('SUBTRACT', hv, 0.5), 0.08))   # tiles not perfectly flush
    t.L(hgt, bump.inputs["Height"])
    t.L(col, b.inputs["Base Color"])
    t.L(r, b.inputs["Roughness"])
    t.L(bump.outputs[0], b.inputs["Normal"])
    b.inputs["Metallic"].default_value = 0.0
    b.inputs["Coat Weight"].default_value = coat
    return m


def metal_mat(name, base, rough, metallic=0.7, nscale=3.0):
    m, t, b = new_mat(name)
    pos, _ = coords(t)
    nz = t.n("ShaderNodeTexNoise", i_Scale=nscale, i_Detail=6.0)
    t.L(pos, nz.inputs["Vector"])
    col = t.mix(t.math('MULTIPLY', nz.outputs["Fac"], 0.25), lin(base), lin("#15171A"))
    r = t.math('ADD', rough - 0.08, t.math('MULTIPLY', nz.outputs["Fac"], 0.16))
    col, r, _ = apply_fx(t, pos, col, r)
    t.L(col, b.inputs["Base Color"])
    t.L(r, b.inputs["Roughness"])
    b.inputs["Metallic"].default_value = metallic
    return m


def flat_mat(name, base, rough=0.5, metallic=0.0, coat=0.0, fx=True):
    m, t, b = new_mat(name)
    if fx:
        pos, _ = coords(t)
        col, r, _ = apply_fx(t, pos, lin(base), rough)
        t.L(col, b.inputs["Base Color"])
        t.L(r, b.inputs["Roughness"])
    else:
        b.inputs["Base Color"].default_value = lin(base)
        b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Coat Weight"].default_value = coat
    return m


def emit_mat(name, color, strength, glow=None, base="#050505", metallic=0.0, rough=0.3, gpow=1.3):
    """Emissive material. glow=(deep_hex, exit_hex): emission strength and colour follow the per-vertex
    GLOW attribute (1 = deep / hot, 0 = exit / cool) — v4.2 exhaust falloff (glTF keeps the flat colour)."""
    m, t, b = new_mat(name)
    b.inputs["Base Color"].default_value = lin(base)
    b.inputs["Emission Color"].default_value = lin(color)
    b.inputs["Emission Strength"].default_value = strength
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metallic
    if glow:
        a = t.n("ShaderNodeAttribute", attribute_name="GLOW", attribute_type='GEOMETRY')
        g = a.outputs["Fac"]
        t.L(t.math('MULTIPLY', t.math('POWER', g, gpow), strength), b.inputs["Emission Strength"])
        t.L(t.mix(g, lin(glow[1]), lin(glow[0])), b.inputs["Emission Color"])
    return m
