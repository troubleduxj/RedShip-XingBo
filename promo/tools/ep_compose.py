# Episode compositor (vertical 1080x1920): captured frames + subtitles, 「薪」 log, hook text,
# portrait close-ups, alarm glow, end card and a permanent AI-content label -> raw RGB to ffmpeg.
# Audio: voice lines at their timeline positions + synthesized beacon pings + an original drone.
# usage: python promo/tools/ep_compose.py EPISODE_JSON OUTDIR [preview_times_csv]
#   preview times (seconds) write PNG stills to OUT/preview/ instead of encoding the video.
import json, math, os, subprocess, sys, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
FB = 'C:/Windows/Fonts/msyhbd.ttc'
FL = 'C:/Windows/Fonts/msyh.ttc'
RED = (200, 16, 46)
XIN = (240, 200, 120)          # 「薪」 log amber
SR = 48000
NAMES = {'zhou_shenxing': '周慎行', 'lin_zhiwan': '林知晚', 'su_yan': '苏砚', 'a_li': '阿荔',
         'chen_mo': '陈默', 'lu_ye': '陆野'}
_fc = {}


def font(path, size):
    if (path, size) not in _fc:
        _fc[(path, size)] = ImageFont.truetype(path, size)
    return _fc[(path, size)]


def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))
def ease(x): x = clamp(x); return 1 - (1 - x) ** 3


def win(t, a, b, fi=0.3, fo=0.3):
    if t < a or t > b: return 0.0
    return min(ease((t - a) / fi) if fi else 1, ease((b - t) / fo) if fo else 1)


# ---------------------------------------------------------------- layers (cached RGBA float arrays)

class Layers:
    def __init__(self, w, h):
        self.W, self.H = w, h
        self.cache = {}

    def get(self, key, make):
        if key not in self.cache:
            self.cache[key] = np.asarray(make()).astype(np.float32)
        return self.cache[key]

    def blank(self):
        return Image.new('RGBA', (self.W, self.H), (0, 0, 0, 0))

    def text_block(self, lines, y, size, color, fp=FB, shadow=True, box=None, align='center', x0=80):
        """lines: list of str. box=(rgba) draws a rounded panel behind the block."""
        img = self.blank(); d = ImageDraw.Draw(img); f = font(fp, size)
        lh = int(size * 1.38)
        widths = [d.textlength(s, font=f) for s in lines]
        if box:
            bw = max(widths) + 72; bh = lh * len(lines) + 40
            bx = (self.W - bw) / 2 if align == 'center' else x0 - 36
            d.rounded_rectangle((bx, y - 20, bx + bw, y - 20 + bh), radius=18, fill=box)
        if shadow:
            sh = self.blank(); sd = ImageDraw.Draw(sh)
            for i, s in enumerate(lines):
                x = (self.W - widths[i]) / 2 if align == 'center' else x0
                sd.text((x, y + i * lh + 4), s, font=f, fill=(0, 0, 0, 220))
            img = Image.alpha_composite(img, sh.filter(ImageFilter.GaussianBlur(7))); d = ImageDraw.Draw(img)
        for i, s in enumerate(lines):
            x = (self.W - widths[i]) / 2 if align == 'center' else x0
            d.text((x, y + i * lh), s, font=f, fill=color)
        return img


def over(base, layer, alpha, dy=0):
    if alpha <= 0.001: return base
    L = np.roll(layer, int(dy), axis=0) if dy else layer
    a = L[..., 3:4] / 255.0 * alpha
    return base * (1 - a) + L[..., :3] * a


def wrap(text, n):
    """Split Chinese text into lines of at most n characters, preferring punctuation breaks."""
    out, cur = [], ''
    for ch in text:
        cur += ch
        if len(cur) >= n or (len(cur) >= n * 0.6 and ch in '，。？！、…'):
            out.append(cur); cur = ''
    if cur: out.append(cur)
    return out


# ---------------------------------------------------------------- compositor

class Episode:
    def __init__(self, ep, tl, out):
        # text / overlay fields come from the episode file, timing from timeline.json, so copy
        # can be edited after voice and capture without re-running either
        by_id = {s['id']: s for s in ep['shots']}
        timing = ('start', 'dur', 'lines')
        tl = {**tl, 'shots': [{**{k: v for k, v in by_id.get(s['id'], {}).items() if k not in timing},
                               **{k: s[k] for k in timing if k in s}} for s in tl['shots']]}
        self.ep, self.tl, self.out = ep, tl, out
        self.W, self.H = tl['size']; self.fps = tl['fps']
        self.L = Layers(self.W, self.H)
        yy, xx = np.mgrid[0:self.H, 0:self.W].astype(np.float32)
        r = ((xx - self.W / 2) / (self.W / 2)) ** 2 + ((yy - self.H / 2) / (self.H / 2)) ** 2
        self.vig = (1 - 0.42 * r ** 1.3).clip(0.35, 1)[..., None]
        self.bottom = np.clip((yy - self.H * 0.58) / (self.H * 0.42), 0, 1)[..., None]
        self.edge = np.clip(r ** 2, 0, 1)[..., None]           # alarm glow mask (screen edges)
        self.frames = {}

    def frame(self, shot, i):
        d = os.path.join(self.out, 'frames', shot['id'])
        fs = self.frames.setdefault(shot['id'], sorted(f for f in os.listdir(d) if f.endswith('.jpg')))
        im = Image.open(os.path.join(d, fs[min(max(i, 0), len(fs) - 1)])).convert('RGB')
        # default: zoom 4% anchored bottom-right to crop the debug FPS meter (top-left corner).
        # shot.crop {zoom, ax, ay} overrides it: room cameras framed for 16:9 see past the set
        # (black void above the ceiling) in 9:16, so those shots zoom in anchored at the bottom.
        c = shot.get('crop') or {}
        z = max(1.04, c.get('zoom', 1.04)); cw, ch = self.W / z, self.H / z
        x = (self.W - cw) * c.get('ax', 0.5 if 'zoom' in c else 1.0)
        y = (self.H - ch) * c.get('ay', 1.0)
        x = min(max(x, 0.0), self.W - cw); y = min(max(y, 0.0), self.H - ch)
        return np.asarray(im.resize((self.W, self.H), Image.LANCZOS,
                                    box=(x, y, x + cw, y + ch))).astype(np.float32)

    def shot_at(self, t):
        for s in self.tl['shots']:
            if s['start'] <= t < s['start'] + s['dur']:
                return s
        return self.tl['shots'][-1]

    def portrait(self, name):
        def make():
            im = Image.open(os.path.join(ROOT, 'public', 'portraits', f'{name}.png')).convert('RGBA')
            im = im.crop(im.getbbox()); h = 760
            im = im.resize((int(im.width * h / im.height), h), Image.LANCZOS)
            layer = self.L.blank()
            layer.alpha_composite(im, (self.W - im.width + 40, self.H - h - 300))
            return layer
        return self.L.get(('portrait', name), make)

    def render(self, t):
        shot = self.shot_at(t); lt = t - shot['start']
        i = int(round(lt * self.fps))
        img = self.frame(shot, i)
        img = img * self.vig
        img = img * (1 - 0.55 * self.bottom)
        # cut flash: 3-frame fade from black at every cut
        if lt < 0.12: img *= ease(lt / 0.12)
        if shot.get('alarm_glow'):
            pulse = 0.5 + 0.5 * math.sin(lt * 2 * math.pi / 1.6)
            img = img * (1 - 0.28 * self.edge * pulse) + np.array(RED) * 0.28 * self.edge * pulse

        if shot.get('portrait'):
            pa = win(lt, 0.25, shot['dur'], 0.5, 0.35)
            img = over(img, self.portrait(shot['portrait']), pa * 0.96, dy=(1 - ease(lt / 0.6)) * 40)

        if shot.get('hook'):
            lines = shot['hook'].split('\n')
            lay = self.L.get(('hook', shot['id']), lambda: self.L.text_block(lines, 330, 96, (255, 255, 255, 255)))
            img = over(img, lay, win(lt, 0.2, shot['dur'], 0.25, 0.3), dy=(1 - ease((lt - 0.2) / 0.4)) * 30)
            bar = self.L.get(('hookbar',), lambda: self._bar(300))
            img = over(img, bar, win(lt, 0.4, shot['dur'], 0.3, 0.3))

        if shot.get('place'):
            lay = self.L.get(('place', shot['id']), lambda: self.L.text_block(
                [shot['place']], 230, 44, (255, 255, 255, 235), fp=FL, box=(0, 0, 0, 120)))
            img = over(img, lay, win(lt, 0.2, min(shot['dur'], 3.2), 0.3, 0.4))

        if shot.get('xin'):
            lines = shot['xin'].split('\n')
            n = len(''.join(lines))
            shown = int(clamp((lt - 0.4) / max(0.03 * n, 0.6)) * n)          # typewriter
            if shown > 0:
                acc, vis = 0, []
                for s in lines:
                    vis.append(s[:max(0, shown - acc)]); acc += len(s)
                key = ('xin', shot['id'], shown)
                lay = self.L.get(key, lambda: self.L.text_block(
                    vis, 1260, 46, XIN + (255,), fp=FL, box=(10, 10, 14, 170), align='left', x0=96))
                img = over(img, lay, win(lt, 0.3, shot['dur'], 0.2, 0.3))

        for li, line in enumerate(shot['lines']):
            a, b = line['start'] - shot['start'], line['start'] - shot['start'] + line['dur'] + 0.35
            al = win(lt, a - 0.1, b, 0.15, 0.2)
            if al <= 0: continue
            name = NAMES[line['speaker']]
            def make(line=line, name=name):
                rows = wrap(line['text'], 14)
                img2 = self.L.text_block(rows, 1500, 62, (255, 255, 255, 255))
                tag = self.L.text_block([name], 1500 - 70, 38, (200, 200, 210, 255), fp=FL)
                return Image.alpha_composite(tag, img2)
            img = over(img, self.L.get(('line', shot['id'], li), make), al)

        if shot.get('end_card'):
            ec = shot['end_card']
            q = self.L.get(('endq',), lambda: self.L.text_block([ec['question']], 820, 84, (255, 255, 255, 255)))
            nx = self.L.get(('endn',), lambda: self.L.text_block([ec['next']], 960, 46, (230, 230, 230, 230), fp=FL))
            img = img * (1 - 0.45 * clamp(lt / 0.8))
            img = over(img, self.L.get(('endbar',), lambda: self._bar(790)), win(lt, 0.5, shot['dur'] + 1, 0.4, 0))
            img = over(img, q, win(lt, 0.6, shot['dur'] + 1, 0.4, 0), dy=(1 - ease((lt - 0.6) / 0.5)) * 30)
            img = over(img, nx, win(lt, 1.3, shot['dur'] + 1, 0.4, 0))

        lab = self.L.get(('aigc',), lambda: self.L.text_block(
            [self.ep['aigc_label']], 72, 30, (255, 255, 255, 200), fp=FL, box=(0, 0, 0, 110), align='left', x0=self.W - 230))
        img = over(img, lab, 1.0)
        brand = self.L.get(('brand',), lambda: self.L.text_block(
            ['红船·星泊  第 1 单元「三秒信标」'], 72, 30, (255, 255, 255, 190), fp=FL, align='left', x0=60))
        img = over(img, brand, 1.0)
        return np.clip(img, 0, 255).astype(np.uint8)

    def _bar(self, y, w=140, h=6):
        img = self.L.blank(); d = ImageDraw.Draw(img)
        d.rectangle(((self.W - w) / 2, y, (self.W + w) / 2, y + h), fill=RED + (255,))
        return img


# ---------------------------------------------------------------- audio

def build_audio(tl, out):
    n = int(SR * tl['total']) + SR
    t = np.arange(n) / SR
    mix = np.zeros(n)
    # drone: low D with slow swell; original synthesis, no third-party audio
    drone = sum(np.sin(2 * np.pi * f * t + p) * g for f, p, g in
                [(36.71, 0, 1.0), (36.95, 1.3, 0.8), (55.0, 0.4, 0.5), (73.42, 2.1, 0.25)])
    swell = np.clip(t / 3, 0, 1) * np.clip((tl['total'] + 0.5 - t) / 2.5, 0, 1)
    mix += drone * 0.05 * swell
    for s in tl['shots']:
        for fx in s.get('sfx', []):
            i0 = int((s['start'] + fx['at']) * SR)
            for k in range(3):                          # three pings, one per second
                j = i0 + k * SR; m = min(int(0.5 * SR), n - j)
                tt = np.arange(m) / SR
                mix[j:j + m] += np.sin(2 * np.pi * 1320 * tt) * np.exp(-tt * 9) * 0.22
        for line in s['lines']:
            with wave.open(os.path.join(out, line['wav'])) as w:
                v = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float64) / 32768
            j = int(line['start'] * SR); m = min(len(v), n - j)
            mix[j:j + m] += v[:m] * 0.95
    mix = mix / max(1.0, np.abs(mix).max() / 0.95)
    path = os.path.join(out, 'audio.wav')
    with wave.open(path, 'w') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((mix * 32767).astype(np.int16).tobytes())
    return path


def main(ep_path, out, preview=None):
    ep = json.load(open(ep_path, encoding='utf-8'))
    tl = json.load(open(os.path.join(out, 'timeline.json'), encoding='utf-8'))
    E = Episode(ep, tl, out)
    if preview:
        pd = os.path.join(out, 'preview'); os.makedirs(pd, exist_ok=True)
        for t in preview:
            Image.fromarray(E.render(t)).save(os.path.join(pd, f't{t:05.2f}.png'))
        print('preview', len(preview), 'stills ->', pd); return
    audio = build_audio(tl, out)
    video = os.path.join(out, f"{tl['id']}.mp4")
    ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error',
                           '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{E.W}x{E.H}', '-r', str(E.fps), '-i', '-',
                           '-i', audio, '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p',
                           '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', video],
                          stdin=subprocess.PIPE)
    total = int(round(tl['total'] * E.fps))
    for k in range(total):
        ff.stdin.write(E.render(k / E.fps).tobytes())
        if k % 150 == 0: print(f'{k}/{total}', flush=True)
    ff.stdin.close(); ff.wait()
    print('wrote', video, 'exit', ff.returncode)


if __name__ == '__main__':
    pv = [float(x) for x in sys.argv[3].split(',')] if len(sys.argv) > 3 else None
    main(sys.argv[1], sys.argv[2], pv)
