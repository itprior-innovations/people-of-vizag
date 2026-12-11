#!/usr/bin/env python3
"""Facade atlas packer for the osmkit districts.

One atlas per district, crops keyed to plot ids, a UV table the runtime reads.
Placeholder crops are generated when the crop directory is empty, so the pipeline
can be built and tested before any photograph exists.

    python3 scripts/facade/atlas.py --district rkbeach \
        --crops assets/facades/rkbeach --out public/facades/rkbeach.webp \
        --table public/facades/rkbeach.json --size 2048 --grid 4 --budget-kb 220

Ceiling (stated before the build): 2048x2048 WebP at quality 82, under 220 KB, 16 crops
of 512x512, one atlas material per district, no per-building textures.
"""
import argparse, json, os, sys
from PIL import Image, ImageDraw

CELL = 512


def placeholder(plot, i):
    """A facade stand-in of the right shape: wall, floor bands, window rhythm, a parapet.
    Deliberately plain - it exists so the pipeline runs, not so it looks like a photograph."""
    img = Image.new('RGB', (CELL, CELL), (198, 186, 168))
    d = ImageDraw.Draw(img)
    floors = 2 + (i % 4)
    band = CELL // (floors + 1)
    for f in range(floors):
        y = CELL - (f + 1) * band
        d.rectangle([0, y + band - 6, CELL, y + band], fill=(176, 164, 146))
        for w in range(3):
            x = 40 + w * 150
            d.rectangle([x, y + 26, x + 96, y + band - 26], fill=(92, 104, 116))
            d.rectangle([x, y + 26, x + 96, y + 34], fill=(70, 80, 92))
    d.rectangle([0, 0, CELL, 26], fill=(214, 204, 188))
    return img


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--district', required=True)
    ap.add_argument('--crops', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--table', required=True)
    ap.add_argument('--size', type=int, default=2048)
    ap.add_argument('--grid', type=int, default=4)
    ap.add_argument('--quality', type=int, default=82)
    ap.add_argument('--budget-kb', type=int, default=220)
    ap.add_argument('--plots', default='', help='optional json list of plot ids, in order')
    a = ap.parse_args()

    os.makedirs(os.path.dirname(a.out) or '.', exist_ok=True)
    plots = json.load(open(a.plots)) if a.plots else []
    files = []
    if os.path.isdir(a.crops):
        files = sorted(f for f in os.listdir(a.crops) if f.lower().endswith(('.jpg', '.jpeg', '.png', '.webp')))
    crops = []
    for i in range(a.grid * a.grid):
        cell = a.size // a.grid
        if i < len(files):
            src = Image.open(os.path.join(a.crops, files[i])).convert('RGB').resize((cell, cell), Image.LANCZOS)
            plot = os.path.splitext(files[i])[0]
            placeholder_used = False
        else:
            plot = plots[i] if i < len(plots) else 'placeholder-%02d' % i
            src = placeholder(plot, i).resize((cell, cell), Image.LANCZOS)
            placeholder_used = True
        crops.append({'plot': plot, 'x': (i % a.grid) * cell, 'y': (i // a.grid) * cell,
                      'w': cell, 'h': cell, 'placeholder': placeholder_used, 'image': src})

    atlas = Image.new('RGB', (a.size, a.size), (200, 192, 178))
    for c in crops:
        atlas.paste(c['image'], (c['x'], c['y']))
    atlas.save(a.out, 'WEBP', quality=a.quality, method=6)
    kb = os.path.getsize(a.out) / 1024

    table = {'district': a.district, 'size': a.size, 'grid': a.grid, 'file': os.path.basename(a.out),
             'crops': [{k: v for k, v in c.items() if k != 'image'} for c in crops]}
    json.dump(table, open(a.table, 'w'), indent=1)
    print('%s: %d crops (%d placeholder), %.1f KB -> %s' %
          (a.district, len(crops), sum(1 for c in crops if c['placeholder']), kb, a.out))
    if kb > a.budget_kb:
        print('OVER BUDGET: %.1f KB > %d KB' % (kb, a.budget_kb), file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
