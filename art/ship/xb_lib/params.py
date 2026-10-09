# -*- coding: utf-8 -*-
"""星泊号 XINGBO v4.1 — all dimensions in metres (see xingbo_v4_spec.md, v4.1 revisions R0-R8).
Blender axes: +X bow, +Y port, -Y starboard, +Z up. Stern face X=0, bow tip X=45."""

# ---- fuselage (R1: varying section, chine, waist, slender jawed bow) ------
HULL_LEN = 45.0
X_NOSE0 = 33.0          # bow taper starts
X_NOSE_END = 44.4       # end of loft taper, rounded cap 44.4..45
MAIN_W = 14.0
MAIN_TOP = 5.4
MAIN_BOT = -5.0
Z_CENTER = (MAIN_TOP + MAIN_BOT) / 2.0   # 0.2 (stern axis of main nozzle)
Z_CHINE = -0.5          # widest line / chine on the mid-body
# (x, full width) key stations aft of the main section. v4.2 (R9.3 / R9.4): clamped C2 cubic spline
# through the keys (no smoothstep plateaus); the stern swells into engine "shoulders" wider than the
# mid-body, then a gentle waist, then the mid-body width carried to the bow taper.
WIDTH_KEYS = [(0.0, 12.4), (1.8, 14.4), (5.0, 15.1), (9.0, 14.8), (14.5, 13.8), (21.0, 13.9), (X_NOSE0, 14.0)]
TOP_KEYS = [(0.0, 4.5), (1.8, 5.2), (5.0, 5.45), (12.0, 5.4), (X_NOSE0, 5.4)]
BOT_KEYS = [(0.0, -3.2), (2.6, -4.35), (7.0, -5.0), (X_NOSE0, -5.0)]   # keel sweeps up into the stern
# ---- v4.2 dorsal hump, lofted INTO the hull surface (R9.4 / R9.5): one continuous G2 roof from the
# canopy rear edge over the upper deck to the stern shoulders (no separate fairing, no steps).
# (x, extra height over the base roof at the centreline) — clamped spline, zero slope at both ends
HUMP_KEYS = [(-0.4, 1.5), (1.8, 1.95), (5.0, 2.05), (10.0, 1.9), (17.0, 1.55), (24.0, 1.15), (29.5, 0.62),
             (34.9, 0.0)]
# (x, hump half width) — wide over the shoulders where it carries the upper pylons, narrow at the canopy
HUMP_HW_KEYS = [(-0.4, 4.0), (2.5, 4.9), (7.0, 5.1), (14.0, 4.5), (24.0, 4.3), (31.0, 3.6), (34.9, 2.8)]
HUMP_P = 3.0            # lateral falloff w = (1 - |y/hw|^p)^3  (C2 at the hump edge)
# ---- v4.2 two-tone (R9.9): dark thermal-tile belt from the chine down the flank, dark-grey belly tiles.
# Ring angle below the chine (rad): 0 .. BELT_TH -> belt, BELT_TH .. pi/2 -> belly
BELT_ON = True
BELT_TH = 0.78          # v4.2 r2 (review #4): narrower belt (was 0.95)
BELT_COLOR, BELLY_COLOR = "#5E636B", "#3B3F45"   # v4.3: belt / belly one value step apart so the belt reads as a band
BOW_LAMPS = [(37.2 + 0.85 * k) for k in range(7)]       # blue lamp row along the lower bow edge (R9.8)
BOW_LAMP_TH = 0.3                                        # ring angle below the chine
# stepped / chamfered stern engine section behind X 0 (x, scale about the section centre)
STERN_STEPS = [(-0.12, 0.975), (-0.3, 0.92), (-0.34, 0.9), (-0.38, 0.66), (-0.85, 0.64), (-1.0, 0.56),
               (-1.04, 0.52)]
STERN_FRAME = (0.665, 0.895)   # dark structural frame ring on the stern step (scale range)
NOZZLE_SHIFT = -0.6      # main nozzle pushed aft so it stands proud of the stepped stern
TIP_W = 2.0
TIP_H = 1.5
TIP_ZC = -1.4
JAW_X = 38.2            # lower jaw break line (side profile)
N_TOP = 2.5             # superellipse exponent above the chine (rounder shoulders)
N_BOT = 4.2             # below the chine (slab-sided, flat belly)
HULL_RING = 96          # v4.2: finer ring so the hump flanks stay smooth
DECKS = {"C": (-4.6, -1.4), "B": (-1.4, 1.8), "A": (1.8, 5.0)}
CHINE_W = 0.22          # chine strake outset

# ---- canopy ---------------------------------------------------------------
CANOPY_X0 = 35.0
CANOPY_X1 = 42.6
CANOPY_ZLOW = 0.1

# ---- dorsal (R5) ----------------------------------------------------------
# v4.2: the separate upper-deck fairing is gone — it is the HUMP_* term of the hull loft (see above).
FAIR_TOP = 7.45                     # crest height over the shoulders (FX / reference only)
FAIR_HW = 4.4                       # nominal hump half width (detail placement)
DISH_X, DISH_Y, DISH_D, DISH_TILT_DEG = 17.6, -2.6, 2.2, 32.0
BUBBLE_X, BUBBLE_R, BUBBLE_BASE_Z = 27.4, 1.6, 6.45
MAST_X, MAST_TOP = 31.3, 9.5
TURRET_X, TURRET_R = 33.3, 0.85
# v4.3 (decks): hatch over the lift shaft (X 23.5-26); R 0.85 -> 0.7 so its hazard ring clears the
# observation-bubble collar (bubble frame starts at X 25.58)
HATCH_X, HATCH_Y, HATCH_R = 24.7, 0.0, 0.7
DOCK_X, DOCK_Y, DOCK_R_OUT, DOCK_R_IN = 19.3, 0.0, 2.0, 1.55   # v4.3 (decks): over the security room
FIN_ROOT_Z, FIN_TIP_Z = 6.5, 10.6     # v4.2: root buried in the hump, the hull fillet makes the junction
FIN_ROOT_LE, FIN_ROOT_TE = 10.4, 1.4
FIN_TIP_LE, FIN_TIP_TE = 5.4, 2.7
FIN_T_ROOT, FIN_T_TIP = 0.95, 0.36
FIN_DORSAL_EXT, FIN_DORSAL_S = 6.0, 0.5   # dorsal fillet (R9.6): LE swept forward by EXT at the root, gone at S
FIN_DORSAL_T = 0.7                        # extra root thickness fraction inside the dorsal fillet

# ---- engines (R3 / R4) ----------------------------------------------------
NOZZLE_X0, NOZZLE_D = -3.0, 5.0
POD_SCALE = 1.16        # pods enlarged ~16% toward the reference proportions (dia ~5.1 m, len ~15 m)
POD_X0, POD_X1, POD_R = -2.0 * POD_SCALE, 11.0 * POD_SCALE, 2.2 * POD_SCALE
POD_Y = 11.6             # v4.2: a little further out so the wider shoulders leave room for the fillets
POD_ZU, POD_ZL = 4.2, -3.0   # v4.2 (R9.3): upper pair raised onto the shoulders (pod top above the base roof)
PODS = {  # name: (y, z, intact)
    "upper_port": (POD_Y, POD_ZU, True),
    "lower_port": (POD_Y, POD_ZL, True),
    "upper_stbd": (-POD_Y, POD_ZU, False),   # damaged: present but wrecked, pylon bent 8 deg down
    "lower_stbd": (-POD_Y, POD_ZL, True),
}
POD_NUM = {"upper_port": "01", "lower_port": "02", "upper_stbd": "03", "lower_stbd": "04"}
# pylon wing: root (le, te, y, z) -> tip (le, te, y, z), thickness root / tip. v4.2: thick stub wings
# (R9.1 / R9.2): long root chord swept back to a shorter tip chord that "hugs" the pod mid-section;
# upper pylons still run through the dorsal hump as one yoke.
PYLON = {
    # v4.2 r2 (review #1): upper stub wings thicker (>= 1/3 pod dia in the front view) and longer chord
    "upper": ((11.6, 0.9, 0.0, 6.2), (11.0, 3.4, POD_Y, POD_ZU), 2.35, 1.95),
    "lower": ((11.2, 1.4, 4.6, -2.6), (10.4, 4.4, POD_Y, POD_ZL), 1.45, 1.15),
}
# fillets (R9.1 / R9.2): (foot offset on the host surface, extent along the pylon span) in metres
FILLET_HULL = (1.5, 0.75)
FILLET_HULL_UP = (2.0, 0.95)      # v4.2 r2: upper wing roots (shoulders) get a wider fairing
FILLET_POD = (0.95, 0.45)
FILLET_POD_UP = (1.7, 0.85)       # v4.2 r2: upper wings visibly "hug" the pod in the front view
DAMAGE_BEND_DEG = 8.0
NAV_X = 2.0
TIE_X = 4.8              # vertical tie strut between upper / lower pods

# ---- belly ----------------------------------------------------------------
VAULT_X0, VAULT_X1, VAULT_W, VAULT_BOT, VAULT_TOP = 12.0, 26.0, 8.0, -6.8, -4.4
# v4.2 (R9.7): long fairing cones fore / aft (aft one stays narrow, clear of the rear gear bays) and
# concave side fillets into the belly, so the vault reads as a keel of the hull, not a box under it
VAULT_FAIR_AFT, VAULT_FAIR_FWD = 6.2, 4.4     # v4.2 r2: long keel cones (width pinched between the gear bays)
VAULT_CONE_PW = (4.8, 3.0)                    # width falloff exponent (aft, fwd): aft hw <= 2.1 m at the rear bays
VAULT_CONE_PZ = 0.6                           # depth falloff exponent (< 1: the keel ridge fades slowly)
VAULT_RAMP = 3.8                              # in-body taper length at both ends of the armoured box
VAULT_FILLET = 1.1
BREACH_X, BREACH_Z, BREACH_W, BREACH_H = 18.2, -5.75, 2.8, 1.7
BREACH_NRM = (0.0, -0.62, -0.78)   # torn through the lower-starboard corner: reads from below AND from the side

# ---- landing gear (R6) ----------------------------------------------------
# pos: (bay centre x, bay centre y, fold direction along x (+1 leg stows toward bow, -1 toward stern), pad r)
# Z-fold legs (see p_gear.py); pads Ø2.8 m. Rear legs sit at Y ±4.2 so the 3.2 m bays stay on the
# flat part of the belly aft of the seed vault (spec ±5.0 would put the bay on the curving bilge).
# v4.2 (R10.2): 5th value = strut thickness factor; rear legs carry the heavy stern + engines
GEAR = {
    # v4.3 (decks rev.): front legs fold FORWARD (fd +1) from a hinge at X 36.2; the bay is fitted to the
    # stowed leg (GEAR_BAY_FIT) so its aft wall stays >= X 35.35 (cabin_chen ends at 35.3)
    "fl": (36.2, 3.2, 1, 1.25, 1.0),
    "fr": (36.2, -3.2, 1, 1.25, 1.0),
    "rl": (9.0, 4.4, -1, 1.75, 1.3),
    "rr": (9.0, -4.4, -1, 1.75, 1.3),
}
GEAR_BAY_W = 3.2          # bay width (door pair spans this; the level-stowed pad fits across it)
GEAR_BAY_W_REAR = 3.8
# v4.3: front bay ceiling under the bridge / B-deck floor (Z -1.4): fitted legs use hinge z = GEAR_CEIL_MAX - 1.0
# (front pads Ø2.5 m, knee pulled inboard / shorter so the stowed leg clears the raked jaw)
GEAR_CEIL_MAX = -1.6
GEAR_BAY_FIT = ("fl", "fr")     # bay extent computed from the stowed strut / pad instead of BAY_AFT / BAY_FWD
GEAR_KNEE_X_FRONT = 1.3         # front legs: shorter knee offset -> shorter stowed package (nose clearance)
GEAR_KNEE_Y_FRONT = -0.6        # front knees sit 0.6 m inboard of the bay centre line (raked jaw bilge)
GEAR_BAY_MIN_X = 35.35          # front bays may not reach aft of this (C-deck cabins)
GROUND_Z = -10.4          # landed: pad soles touch this plane (vault keel clears the ground by ~3.6 m)
GEAR_FRAMES = (0, 60)

# ---- sides (R2) -----------------------------------------------------------
ROW_Z = {"A": 3.35, "B": 0.35, "C": -3.1}
# starboard: narrow continuous A band (star-chart room), grouped B windows (medbay, galley),
# one window per crew cabin on C (6, uneven spacing). Port side: few.
# v4.3 (decks): A band over the nav room, B windows on medbay / galley, one C window per cabin centre
A_BAND_X = (29.8, 34.6); A_BAND_H = 0.42
WIN_STBD = [("B", x) for x in (18.6, 19.9)] + [("B", x) for x in (27.0, 28.0)] + \
           [("C", x) for x in (12.75, 16.25, 19.75, 27.55, 30.65, 33.75)]
WIN_PORT = [("A", x) for x in (18.0, 19.2, 27.6)]
WIN_W, WIN_H = 0.85, 0.5
# eco-atrium: curved skylight band on the starboard shoulder (clear of pod 03's side-view silhouette);
# the hull flank behind pod 03 stays a windowless structure face
ATRIUM_X = (12.2, 17.4)    # v4.2: moved forward, clear of the upper-pylon root
ATRIUM_TH = 2.2; ATRIUM_ARC = 1.05     # centre ring angle (rad), arc height (m)
# dining: one panoramic arc band on B deck + a short low band on C deck (no door-like 2x2 panes)
DINING_X = (31.4, 35.2); DINING_Z = (-3.0, 0.9)
DINING_BANDS = [(0.15, 0.95)]                    # (centre z, height) — v4.3: B deck band only (mess is B deck)
AIRLOCK_X = (13.0, 15.5); AIRLOCK_Z = (-1.2, 1.2)
ESCAPE_X = (14.8, 16.8); ESCAPE_Z = -3.0; ESCAPE_D = 1.4   # fwd of the (enlarged) pod 02 so both read in port view (R7)
STRIPE_W = 0.5; STRIPE_Z = -1.6
NAME_X = (18.0, 28.0); NAME_Z = 0.5
NAME_Z_STBD = 3.0       # v4.3 (decks rev.): starboard name lifted to A-deck height (B windows below it)

CREW = 6
