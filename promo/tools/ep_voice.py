# Episode voice + timing: synthesize every line with the crew voice cast (edge-tts), measure the
# real durations and lay out the shot timeline. Writes OUT/timeline.json and OUT/voice/*.wav.
# usage: (backend venv) python promo/tools/ep_voice.py EPISODE_JSON OUTDIR
import json, os, subprocess, sys, wave

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'backend'))
from redship_engine.voice.tts import synthesize  # noqa: E402

LEAD = 0.6      # silence before a shot's first line
TAIL = 0.9      # hold after a shot's last line
GAP = 0.35      # between two lines in one shot


def wav_seconds(path):
    with wave.open(path) as w:
        return w.getnframes() / w.getframerate()


def to_wav(mp3, wav):
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', mp3, '-ar', '48000', '-ac', '1', wav], check=True)


def main(ep_path, out):
    ep = json.load(open(ep_path, encoding='utf-8'))
    vdir = os.path.join(out, 'voice'); os.makedirs(vdir, exist_ok=True)
    t = 0.0
    timeline = {'id': ep['id'], 'fps': ep['fps'], 'size': ep['size'], 'shots': []}
    for shot in ep['shots']:
        cur = LEAD if shot.get('lines') else 0.0
        lines = []
        for i, line in enumerate(shot.get('lines', [])):
            cur += line.get('gap_before', GAP if i else 0.0)
            stem = f"{shot['id']}_{i}"
            mp3 = os.path.join(vdir, stem + '.mp3'); wav = os.path.join(vdir, stem + '.wav')
            synthesize(line['speaker'], line['text'], out=mp3)
            to_wav(mp3, wav); os.remove(mp3)
            d = wav_seconds(wav)
            lines.append({**line, 'wav': os.path.relpath(wav, out), 'start': round(t + cur, 3), 'dur': round(d, 3)})
            cur += d
        dur = max(shot.get('min_dur', 0.0), cur + (TAIL if lines else 0.0))
        dur = round(round(dur * ep['fps']) / ep['fps'], 4)
        timeline['shots'].append({**shot, 'start': round(t, 3), 'dur': dur, 'lines': lines})
        print(f"{shot['id']:16} {t:6.2f}s +{dur:5.2f}s  {len(lines)} line(s)")
        t += dur
    timeline['total'] = round(t, 3)
    json.dump(timeline, open(os.path.join(out, 'timeline.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'total {t:.2f}s')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
