#!/usr/bin/env python3
"""Cuts the works out of a daily post image (the 2 x 2 sheet with cream mats).

    python3 scripts/split-post.py inbox/daily/2026-12-10/post.jpg inbox/daily/2026-12-10

Writes 01.png, 02.png ... in reading order. Needs opencv-python-headless and numpy.
The crops are only as large as the post, so prefer the original images when you have them.
Captions (artist, title, price, type) are not read here: transcribe them into sales.json.
"""
import sys, os
import cv2, numpy as np

src, out = sys.argv[1], sys.argv[2]
im = cv2.imread(src)
if im is None: sys.exit(f"cannot read {src}")
hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
mat = ((hsv[:, :, 2] > 215) & (hsv[:, :, 1] < 40)).astype(np.uint8) * 255          # the cream mats
mat = cv2.morphologyEx(mat, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
cnts, _ = cv2.findContours(mat, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
min_area = im.shape[0] * im.shape[1] * 0.04
boxes = [cv2.boundingRect(c) for c in cnts if cv2.contourArea(c) > min_area]
if not boxes: sys.exit("no mats found: is this a daily post sheet?")
row_h = max(b[3] for b in boxes)
boxes.sort(key=lambda b: (round(b[1] / row_h), b[0]))                               # reading order
os.makedirs(out, exist_ok=True)
for i, (x, y, w, h) in enumerate(boxes, 1):
    sub = im[y:y + h, x:x + w].astype(int)
    colour = np.median(sub[8:18, 8:18].reshape(-1, 3), axis=0)
    m = (np.abs(sub - colour).sum(2) > 30).astype(np.uint8)
    m[:6, :] = 0; m[-6:, :] = 0; m[:, :6] = 0; m[:, -6:] = 0
    cols = np.where(m.sum(0) > h * 0.25)[0]; rows = np.where(m.sum(1) > w * 0.12)[0]
    if not len(cols) or not len(rows): print(f"{i:02d}: nothing found inside the mat, skipped"); continue
    x0, x1, y0, y1 = x + cols.min() + 6, x + cols.max() - 8, y + rows.min() + 6, y + rows.max() - 8   # inside the thin frame
    cv2.imwrite(os.path.join(out, f"{i:02d}.png"), im[y0:y1, x0:x1])
    print(f"{i:02d}.png  {x1 - x0} x {y1 - y0}")
