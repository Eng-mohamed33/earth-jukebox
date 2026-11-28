"""Makes a demo video so you can test the app without NASA files.
Run from the backend folder:  python make_demo.py
"""
from pathlib import Path
import cv2
import numpy as np

out = Path(__file__).parent / "videos" / "demo.mp4"
out.parent.mkdir(exist_ok=True)
W, H, FPS, SECONDS = 640, 320, 10, 40
rng = np.random.default_rng(7)
pts = rng.random((400, 2)) * [W, H]
vw = cv2.VideoWriter(str(out), cv2.VideoWriter_fourcc(*"mp4v"), FPS, (W, H))

for i in range(FPS * SECONDS):
    t = i / (FPS * SECONDS)
    f = np.full((H, W, 3), (30, 15, 10), np.uint8)
    n = int(40 + 360 * t)
    hue = int(10 + 150 * t)
    color = cv2.cvtColor(np.uint8([[[hue, 220, 255]]]), cv2.COLOR_HSV2BGR)[0, 0].tolist()
    for x, y in pts[:n]:
        cv2.circle(f, (int(x), int(y)), 2 + int(3 * np.sin(i / 5 + x)) ** 2 // 4, color, -1)
    f = cv2.GaussianBlur(f, (0, 0), 2)
    if i % (FPS * 6) == 0:
        f = cv2.addWeighted(f, 0.3, np.full_like(f, 255), 0.7, 0)
    vw.write(f)
vw.release()
print("Created", out)