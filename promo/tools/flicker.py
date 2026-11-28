# Flicker / pop detector for a captured frame sequence (vtcap / ep_capture output).
# A pixel "flickers" at frame i when it jumps away from frame i-1 and comes back at frame i+1
# (|f[i]-f[i-1]| and |f[i]-f[i+1]| both large while |f[i+1]-f[i-1]| is small). Smooth camera
# motion and walking change pixels monotonically and do not count. "pop" = large one-way jump
# between two consecutive frames over a big area (objects appearing / vanishing at once).
# usage: python promo/tools/flicker.py FRAMES_DIR [--png OUT.png]
import os, sys
import numpy as np
from PIL import Image

TH = 40          # luminance jump that counts (0..255)
BACK = 14        # how close f[i+1] must come back to f[i-1]


def load(d, scale=4):
    fs = sorted(f for f in os.listdir(d) if f.endswith('.jpg'))
    out = []
    for f in fs:
        im = Image.open(os.path.join(d, f)).convert('L')
        out.append(np.asarray(im.resize((im.width // scale, im.height // scale))).astype(np.int16))
    return fs, np.stack(out)


def main(d, png=None):
    fs, a = load(d)
    if len(a) < 3:
        print('need >= 3 frames'); return
    prev, cur, nxt = a[:-2], a[1:-1], a[2:]
    flick = (np.abs(cur - prev) > TH) & (np.abs(cur - nxt) > TH) & (np.abs(nxt - prev) < BACK)
    per = flick.reshape(len(flick), -1).mean(axis=1) * 100            # % of pixels per frame
    jump = (np.abs(a[1:] - a[:-1]) > TH).reshape(len(a) - 1, -1).mean(axis=1) * 100
    print(f'{d}: {len(a)} frames')
    print(f'  flicker: mean {per.mean():.3f}%  max {per.max():.3f}% at {fs[1 + per.argmax()]}'
          f'  frames > 0.05%: {(per > 0.05).sum()}')
    big = [(fs[i + 1], round(j, 2)) for i, j in enumerate(jump) if j > 6]
    print(f'  pops (> 6% of pixels jump in one frame): {len(big)}', big[:8])
    if png:
        heat = flick.sum(axis=0).astype(np.float32)
        heat = (255 * np.clip(heat / max(1, heat.max()), 0, 1)).astype(np.uint8)
        base = (a[len(a) // 2] * 0.5).astype(np.uint8)
        rgb = np.stack([np.maximum(base, heat), base, base], axis=-1)
        Image.fromarray(rgb).resize((rgb.shape[1] * 2, rgb.shape[0] * 2)).save(png)
    return per, jump


if __name__ == '__main__':
    png = sys.argv[sys.argv.index('--png') + 1] if '--png' in sys.argv else None
    main(sys.argv[1], png)
