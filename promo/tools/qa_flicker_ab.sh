#!/usr/bin/env bash
# A/B flicker check on the same seeded walk: capture with ?seed=7 against a URL, print flicker stats.
# usage: promo/tools/qa_flicker_ab.sh BASE_URL OUTDIR
set -e
URL="$1"; OUT="$2"
A=window.__ship3d; W=window.__ship3dWorld
SETUP="(()=>{const w=$W;w.setMode('remote');for(const c of ['zhou_shenxing','lin_zhiwan','su_yan','a_li','lu_ye'])w.setDirective(c,{room:'mess',intent:'meal'});w.setDirective('chen_mo',{room:'logistics',intent:'work'});for(let i=0;i<3000;i++)w.update(0.1);w.setDirective('chen_mo',{room:'mess',intent:'meal'});for(const c of ['zhou_shenxing','lin_zhiwan','su_yan','a_li','lu_ye'])w.setDirective(c,{room:'hydro',intent:'work'});return 1})()"
SHOTS="[[\"mess_wide\", \"($SETUP,$A.focusRoom('mess',0))\", 0.5, 6], [\"follow_chen\", \"($A.followCharacter('chen_mo'))\", 1.5, 6], [\"deckB\", \"($A.focusDeck('B'))\", 2.0, 3]]"
rm -rf "$OUT"
python promo/tools/vtcap.py "$URL/?page=watch&debug=1&seed=7" "$OUT" "$SHOTS" 1920x1080 > "$OUT.log" 2>&1
python - "$OUT" <<'PY'
import sys; sys.path.insert(0,'promo/tools')
import numpy as np, flicker
out=sys.argv[1]
for shot,skip in (('mess_wide',5),('follow_chen',30),('deckB',15)):
    fs,a=flicker.load(f'{out}/{shot}',scale=2); a=a[skip:]
    p,c,n=a[:-2],a[1:-1],a[2:]
    fl=(np.abs(c-p)>40)&(np.abs(c-n)>40)&(np.abs(n-p)<14)
    per=fl.reshape(len(fl),-1).mean(1)*100
    print(f'{shot:12} flicker mean {per.mean():.3f}%  max {per.max():.3f}%  frames>0.05%: {int((per>0.05).sum())}/{len(per)}')
PY
