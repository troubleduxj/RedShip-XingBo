# -*- coding: utf-8 -*-
"""Create every material used by the ship."""
from .mats import new_mat, lin, coords, apply_fx, NT
from .core import MATS
from .mats_def import panel_mat, metal_mat, flat_mat, emit_mat, tile_mat

EMISSIVE = {   # name: (hex, strength)  — independent materials for three.js control
    "E_Window": ("#FFCF7A", 7.0),
    "E_Intake": ("#2F7DFF", 5.0),
    "E_Exhaust": ("#7CC4FF", 1.8),       # v4.3: x GLOW^2: white-blue deep in the bell, saturated blue at the lip
    "E_ExhaustCore": ("#C8E6FF", 3.0),
    "E_ExhaustCone": ("#9FD2FF", 0.9),   # v4.3: cone is lit by the bell, it must not read as a silver spike
    "E_BowLamp": ("#3E9BFF", 9.0),
    "E_Beacon": ("#FF2A2A", 30.0),
    "E_NavRed": ("#FF2020", 22.0),
    "E_NavGreen": ("#20FF60", 22.0),
    "E_FinGrille": ("#E0561A", 3.0),
    "E_Cryo": ("#5FF5FF", 1.2),          # v4.2 (R10.3): restrained cold status glow
    "E_Ember": ("#FF5A14", 1.6),
    "E_Atrium": ("#6CE38A", 1.9),
    "E_Dining": ("#FFB765", 2.0),
    "E_Lamp": ("#F2F6FF", 12.0),
}


def make_all():
    panel_mat("M_HullWhite", "#E8E4DA", rough=0.45, grime=0.38, inset=True)
    panel_mat("M_HullPatch", "#C9C3B6", rough=0.52, grime=0.6, var=0.1, px=1.3, pz=1.6, py=1.4)
    panel_mat("M_Armor", "#B4AFA5", rough=0.5, grime=0.55, var=0.12, px=2.3, pz=0.9, py=1.6,
              seam_dark=0.8, metallic=0.15)
    metal_mat("M_StructGray", "#3A3F48", 0.35, 0.65)
    metal_mat("M_DarkMetal", "#1A1C20", 0.5, 0.75, 6.0)
    flat_mat("M_OathRed", "#C8102E", 0.32, coat=0.35)
    flat_mat("M_HazardY", "#E2AE12", 0.5)
    flat_mat("M_HazardK", "#141518", 0.55)
    flat_mat("M_PaintDark", "#2A2E35", 0.5)
    flat_mat("M_PaintWhite", "#EDEBE4", 0.5)
    flat_mat("M_Copper", "#9C5A32", 0.4, metallic=0.9)
    flat_mat("M_Burn", "#0D0B0A", 0.9)
    metal_mat("M_EngineTi", "#4A4E55", 0.28, 0.92, 9.0)          # dark titanium (contrast to white paint)
    flat_mat("M_Primer", "#7B6E5A", 0.75)                        # exposed primer under peeled paint
    metal_mat("M_BareMetal", "#8C9096", 0.38, 0.9, 14.0)
    metal_mat("M_Chrome", "#C9CDD2", 0.12, 1.0, 20.0)            # oleo pistons
    flat_mat("M_Rubber", "#17181A", 0.85, fx=False)
    _nozzle()
    _heat_tint()
    _peel()
    _glass()
    _bubble()
    _frost()
    _frost_metal()
    # v4.3: deep colour bluer (the rear-view ring read pure white), exit colour between v4.1 #1F4FB0 and v4.2 #12307A
    GLOW = {"E_Exhaust": ("#A8D2FF", "#1A46B0"), "E_ExhaustCore": ("#EAF4FF", "#5E9EF0"),
            "E_ExhaustCone": ("#8EC0FF", "#14204A")}
    # v4.2 r2 (review #3): the tail cone is a dull, rough heat-soaked metal — less mirror-like so it does
    # not read as a bright silver cone in the 3/4 views; the GLOW falloff carries the look instead
    for k, (c, s) in EMISSIVE.items():
        cone = k == "E_ExhaustCone"
        m = emit_mat(k, c, s, GLOW.get(k), base="#0E1014" if cone else "#050505",
                     metallic=0.0, rough=0.85 if cone else 0.3, gpow=2.2 if k == "E_Exhaust" else 1.3)
        if cone:      # it sits inside the glowing bell: kill the mirror reflection of the inner wall
            for n in m.node_tree.nodes:
                if n.type == 'BSDF_PRINCIPLED':
                    n.inputs["Specular IOR Level"].default_value = 0.15
    # v4.2 two-tone hull (R9.9): dark thermal-tile belt + dark-grey belly tiles (smaller tile pitch)
    from . import params as P
    # v4.3: real thermal-tile look — 3 tile sizes, faint light grout, tone jitter, streaks / soot
    tile_mat("M_HullBelt", P.BELT_COLOR, rough=0.55, pitch=2.0, var=0.16, seam=0.28, stain=0.45, coat=0.05)
    tile_mat("M_HullBelly", P.BELLY_COLOR, rough=0.62, pitch=1.6, var=0.2, seam=0.22, stain=0.6, coat=0.03,
             seed=3.7)
    _win_glass()
    _foliage(MATS["E_Atrium"])
    _interior(MATS["E_Dining"])


def _peel():
    """Wrecked pod 03 skin: white paint peeling to primer and bare metal through a smooth noise mask,
    pushed further where the FX burn colour is high (shell tear, torn lip)."""
    from .mats import fx
    m, t, b = new_mat("M_HullPeel")
    pos, (x, y, z) = coords(t)
    burn, frost, soot = fx(t)
    nz = t.n("ShaderNodeTexNoise", i_Scale=0.55, i_Detail=9.0, i_Roughness=0.62)
    t.L(pos, nz.inputs["Vector"])
    fine = t.n("ShaderNodeTexNoise", i_Scale=7.0, i_Detail=4.0)
    t.L(pos, fine.inputs["Vector"])
    v = t.math('ADD', nz.outputs["Fac"], t.math('MULTIPLY', burn, 0.32))
    v = t.math('ADD', v, t.math('MULTIPLY', t.math('SUBTRACT', fine.outputs["Fac"], 0.5), 0.08))
    prim = t.mrange(v, 0.56, 0.585)          # paint edge
    bare = t.mrange(v, 0.64, 0.67)           # primer worn through to metal
    paint = t.mix(t.mrange(fine.outputs["Fac"], 0.3, 0.8), lin("#E8E4DA"), lin("#BDB6A8"))
    col = t.mix(prim, paint, lin("#7B6E5A"))
    col = t.mix(bare, col, lin("#8C9096"))
    rough = t.mixf(prim, 0.45, 0.75)
    rough = t.mixf(bare, rough, 0.36)
    col, rough, _ = apply_fx(t, pos, col, rough)
    t.L(col, b.inputs["Base Color"])
    t.L(rough, b.inputs["Roughness"])
    t.L(t.mixf(bare, 0.0, 0.9), b.inputs["Metallic"])
    bump = t.n("ShaderNodeBump", i_Strength=0.5, i_Distance=0.01)
    t.L(t.math('ADD', t.math('MULTIPLY', t.math('SUBTRACT', 1.0, prim), 1.0), t.math('MULTIPLY', bare, -0.5)),
        bump.inputs["Height"])
    t.L(bump.outputs[0], b.inputs["Normal"])


def _interior(m):
    """Dining band: lit interior seen through the glass — warm ceiling glow fading down, dark furniture /
    crew / rack silhouettes (glTF keeps the flat emissive colour)."""
    t = NT.__new__(NT); t.nt = m.node_tree; t.x = -600
    b = m.node_tree.nodes["Principled BSDF"]
    pos, (x, y, z) = coords(t)
    mp = t.n("ShaderNodeMapping", vector_type='POINT')
    mp.inputs["Scale"].default_value = (1.6, 1.6, 0.35)
    t.L(pos, mp.inputs["Vector"])
    sil = t.n("ShaderNodeTexNoise", i_Scale=1.4, i_Detail=2.0, i_Roughness=0.3)
    t.L(mp.outputs[0], sil.inputs["Vector"])
    blk = t.mrange(sil.outputs["Fac"], 0.5, 0.56)                              # hard-edged silhouettes
    zl = t.math('FRACT', t.math('DIVIDE', t.math('ADD', z, 4.6), 3.2))         # per-deck height 0..1
    glow = t.mrange(zl, 0.55, 0.95, 0.35, 1.0)                                  # bright ceiling, dim floor
    low = t.mrange(zl, 0.2, 0.55, 1.0, 0.0)                                     # silhouettes stand on the floor
    k = t.math('MULTIPLY', glow, t.math('SUBTRACT', 1.0, t.math('MULTIPLY', t.math('MULTIPLY', blk, low), 0.8)))
    col = t.mix(k, lin("#2A1406"), lin("#FFC27A"))
    t.L(col, b.inputs["Emission Color"])


def _foliage(m):
    """Break up the eco-atrium glow with leafy noise (glTF keeps the flat emissive colour)."""
    t = NT.__new__(NT); t.nt = m.node_tree; t.x = -600
    b = m.node_tree.nodes["Principled BSDF"]
    pos = t.n("ShaderNodeTexCoord").outputs["Object"]
    nz = t.n("ShaderNodeTexNoise", i_Scale=0.9, i_Detail=4.0, i_Roughness=0.5)
    t.L(pos, nz.inputs["Vector"])
    col = t.mix(t.mrange(nz.outputs["Fac"], 0.35, 0.65), lin("#3C9A4E"), lin("#B4F5A6"))
    t.L(col, b.inputs["Emission Color"])


def _glass():
    m, t, b = new_mat("M_Glass")
    b.inputs["Base Color"].default_value = lin("#06090F")
    b.inputs["Roughness"].default_value = 0.04
    b.inputs["Metallic"].default_value = 0.25
    b.inputs["Coat Weight"].default_value = 1.0
    b.inputs["Coat Roughness"].default_value = 0.09
    b.inputs["Specular IOR Level"].default_value = 0.8
    b.inputs["Emission Color"].default_value = lin("#1B3A57")
    b.inputs["Emission Strength"].default_value = 0.06


def _win_glass():
    """Outer pane of the big windows (v4.2, R10.4): thin tinted glass in front of the lit interior,
    so the room structure behind it reads with depth and the pane catches reflections."""
    m, t, b = new_mat("M_GlassWin")
    b.inputs["Base Color"].default_value = lin("#20303C")
    b.inputs["Roughness"].default_value = 0.04
    b.inputs["Alpha"].default_value = 0.22
    b.inputs["Coat Weight"].default_value = 1.0
    b.inputs["Specular IOR Level"].default_value = 0.9
    try:
        m.surface_render_method = 'BLENDED'
    except Exception:
        m.blend_method = 'BLEND'


def _bubble():
    m, t, b = new_mat("M_GlassBubble")
    b.inputs["Base Color"].default_value = lin("#9FC4E0")
    b.inputs["Roughness"].default_value = 0.03
    b.inputs["Alpha"].default_value = 0.32
    b.inputs["Coat Weight"].default_value = 1.0
    try:
        m.surface_render_method = 'BLENDED'
    except Exception:
        m.blend_method = 'BLEND'


def _tint_mat(name, keys, x0, x1, rough=0.3):
    """Heat-tinted titanium: colour ramp along world X (nozzle exit -> forward), brushed streaks."""
    m, t, b = new_mat(name)
    pos, (x, y, z) = coords(t)
    ramp = t.n("ShaderNodeValToRGB")
    el = ramp.color_ramp.elements
    el[0].position, el[0].color = keys[0][0], lin(keys[0][1])
    el[1].position, el[1].color = keys[-1][0], lin(keys[-1][1])
    for p, c in keys[1:-1]:
        e = el.new(p); e.color = lin(c)
    mp = t.n("ShaderNodeMapping", vector_type='POINT')
    mp.inputs["Scale"].default_value = (0.4, 6.0, 6.0)
    t.L(pos, mp.inputs["Vector"])
    st = t.n("ShaderNodeTexNoise", i_Scale=3.0, i_Detail=6.0)
    t.L(mp.outputs[0], st.inputs["Vector"])
    xx = t.math('ADD', x, t.math('MULTIPLY', t.math('SUBTRACT', st.outputs["Fac"], 0.5), 0.5))
    t.L(t.mrange(xx, x0, x1, 0.0, 1.0, False), ramp.inputs[0])
    col = t.mix(t.math('MULTIPLY', st.outputs["Fac"], 0.3), ramp.outputs[0], lin("#141416"))
    r = t.math('ADD', rough, t.math('MULTIPLY', st.outputs["Fac"], 0.15))
    col, r, _ = apply_fx(t, pos, col, r)
    t.L(col, b.inputs["Base Color"])
    t.L(r, b.inputs["Roughness"])
    b.inputs["Metallic"].default_value = 0.9
    return m


def _nozzle():
    # exit (sooty) -> blue-violet -> purple -> straw gold -> titanium grey
    _tint_mat("M_NozzleHeat", [(0.0, "#1E1D22"), (0.14, "#2E3466"), (0.36, "#5B3A78"), (0.6, "#9A7434"),
                               (0.8, "#6F6A62"), (1.0, "#4C4F55")], -3.1, 0.6, 0.3)


def _heat_tint():
    # aft pod skin X 0..3.5: gold-bronze at the nozzle collar fading to blue then plain titanium
    _tint_mat("M_HeatTint", [(0.0, "#8A6431"), (0.22, "#6B4A6E"), (0.45, "#34407A"), (0.75, "#41454C"),
                             (1.0, "#3E4248")], -0.2, 3.6, 0.32)


def _frost_metal():
    """Cryo tank steel with patchy frost (not a uniform white glow)."""
    m, t, b = new_mat("M_FrostMetal")
    pos, _ = coords(t)
    nz = t.n("ShaderNodeTexNoise", i_Scale=4.0, i_Detail=6.0, i_Roughness=0.6)
    t.L(pos, nz.inputs["Vector"])
    vor = t.n("ShaderNodeTexVoronoi", i_Scale=60.0)
    t.L(pos, vor.inputs["Vector"])
    fm = t.mrange(nz.outputs["Fac"], 0.45, 0.62)
    fcol = t.mix(vor.outputs["Distance"], lin("#A9BccB"), lin("#5C7890"))   # v4.2: dull rime, not white
    col = t.mix(fm, lin("#3A4048"), fcol)
    t.L(col, b.inputs["Base Color"])
    t.L(t.mixf(fm, 0.3, 0.75), b.inputs["Roughness"])
    t.L(t.mixf(fm, 0.85, 0.0), b.inputs["Metallic"])
    bump = t.n("ShaderNodeBump", i_Strength=0.5, i_Distance=0.01)
    t.L(t.math('MULTIPLY', vor.outputs["Distance"], fm), bump.inputs["Height"])
    t.L(bump.outputs[0], b.inputs["Normal"])


def _frost():
    m, t, b = new_mat("M_Frost")
    pos, _ = coords(t)
    vor = t.n("ShaderNodeTexVoronoi", i_Scale=55.0)
    t.L(pos, vor.inputs["Vector"])
    col = t.mix(vor.outputs["Distance"], lin("#C7D6E2"), lin("#6F8BA4"))
    t.L(col, b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.7
    b.inputs["Emission Color"].default_value = lin("#8FE9FF")
    b.inputs["Emission Strength"].default_value = 0.0      # v4.2: frost reflects, it does not glow
    bump = t.n("ShaderNodeBump", i_Strength=0.6, i_Distance=0.01)
    t.L(vor.outputs["Distance"], bump.inputs["Height"])
    t.L(bump.outputs[0], b.inputs["Normal"])
