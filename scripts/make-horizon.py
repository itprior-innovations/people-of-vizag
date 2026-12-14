#!/usr/bin/env python3
"""Regenerate src/game/districts/rkbeach/horizon.json from Copernicus GLO-30.

    curl -sSLo /tmp/glo30.tif \\
      https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N17_00_E083_00_DEM/Copernicus_DSM_COG_10_N17_00_E083_00_DEM.tif
    python3 scripts/make-horizon.py /tmp/glo30.tif

The tile is 1 arc-second (30.9 x 29.4 m per sample), EPSG:4326, origin 83.0 E 18.0 N. One node per
150 m over a 12 km box centred on the district origin (17.7135 N 83.3235 E), each node the maximum of
a 3x3 window so a narrow ridge is not lost between samples. Reproduced byte-identically after the
14 Dec sandbox reset: 81 x 81 nodes, 6,561 values, peak 501.1 m, 29,996 bytes.
"""
import json, sys
from PIL import Image
import numpy as np

tif = sys.argv[1] if len(sys.argv) > 1 else '/tmp/glo30.tif'
im = Image.open(tif); a = np.array(im, dtype='float32')
LEFT, TOP, RES = 82.99986111111112, 18.000138888888888, 1/3600
H, W = a.shape
lat0, lon0 = 17.7135, 83.3235
KX, KZ = 106100.0, 111320.0
STEP, HALF = 150.0, 6000.0
n = int(2*HALF/STEP)+1

def h_at(lat, lon):
    c = int((lon-LEFT)/RES); r = int((TOP-lat)/RES)
    best = -99.0
    for dr in (-1, 0, 1):
        for dc in (-1, 0, 1):
            rr, cc = r+dr, c+dc
            if 0 <= rr < H and 0 <= cc < W:
                best = max(best, float(a[rr, cc]))
    return best

hs = []
for j in range(n):
    z = -HALF + j*STEP
    for i in range(n):
        x = -HALF + i*STEP
        hs.append(round(max(0.0, h_at(lat0 - z/KZ, lon0 + x/KX)), 1))

out = {'x0': -HALF, 'z0': -HALF, 'step': STEP, 'nx': n, 'nz': n, 'h': hs,
       'src': 'Copernicus GLO-30 DEM, 1 arc-second (30.9 x 29.4 m per sample), EPSG:4326, max of a 3x3 window per 150 m node, sampled from the district origin 17.7135 N 83.3235 E'}
json.dump(out, open('src/game/districts/rkbeach/horizon.json', 'w'), separators=(',', ':'))
print('grid', n, 'nodes', len(hs), 'max', max(hs))
