# Cabin interior v2 ? acceptance

## Preview
1. Start app (`npm run dev` or production build).
2. **Old:** `/?page=ship` ? bridge/mess/galley match pre-v2.
3. **New:** `/?page=ship&interior=v2` ? denser used-future look for those three.
4. Also check `&layout=portrait` and `&layout=landscape`.

## Comparison points
### Bridge (KF05)
- Dark-red emergency strips + deep-grey metal panels
- Primary pilot seat: light grey/white + red edge trim
- Right-side angled console
- Bolted floor plate cues
- Forward viewport reading as exterior space

### Mess (KF06)
- Warm amber cove / strip lighting
- Round table + six orange-grey flight chairs
- Curved panoramic viewport feel
- Dark-grey wall panels + shield emblem

### Galley (KF12)
- L-shaped prep counter
- Induction cooktop rings
- Warm-lit cold storage
- Magnetic utensil rail
- Octagonal porthole
- Same metal + amber palette

## Performance
- Target ?60 fps in OBS for `/?page=ship` (old default)
- No severe regression on `interior=v2`
- No obvious z-fight/clipping when focusing bridge / mess / galley

## Rollback
1. Drop `&interior=v2` from URL (default = old).
2. Clear `localStorage` key `redship.interior` if set.
3. Git: revert commit on `feat/cabin-interior-v2` ? old `interior/` module untouched.
