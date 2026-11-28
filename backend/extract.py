"""Turn a video into per-frame visual features + JPG frames.

Usage:  python extract.py videos\night_lights.mp4 [--every 1] [--name night_lights]
"""
import argparse
import json
import sys
from pathlib import Path

import cv2
import numpy as np

TRACKS = Path(__file__).parent / "data" / "tracks"


def scale01(values, lo=5, hi=95):
    a = np.asarray(values, dtype=float)
    l, h = np.percentile(a, lo), np.percentile(a, hi)
    if h - l < 1e-9:
        return [0.5] * len(a)
    return [float(x) for x in np.clip((a - l) / (h - l), 0, 1)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video")
    ap.add_argument("--name")
    ap.add_argument("--every", type=float, default=1.0, help="seconds between frames")
    ap.add_argument("--width", type=int, default=720)
    ap.add_argument("--max-frames", type=int, default=240)
    args = ap.parse_args()

    cap = cv2.VideoCapture(args.video)
    if not cap.isOpened():
        sys.exit(f"Cannot open video: {args.video}")

    name = args.name or Path(args.video).stem.lower().replace(" ", "_")
    frames_dir = TRACKS / name / "frames"
    frames_dir.mkdir(parents=True, exist_ok=True)

    fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
    step = max(1, int(round(fps * args.every)))

    rows, prev_gray, idx = [], None, 0
    while len(rows) < args.max_frames:
        if idx % step == 0:
            ok, frame = cap.read()
        else:
            ok, frame = cap.grab(), None
        if not ok:
            break
        if frame is not None:
            h, w = frame.shape[:2]
            if w > args.width:
                frame = cv2.resize(frame, (args.width, int(h * args.width / w)))
            h, w = frame.shape[:2]

            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
            H = hsv[..., 0]
            S = hsv[..., 1] / 255.0
            V = hsv[..., 2] / 255.0

            weights = S * V
            if weights.sum() > 1e-6:
                hist = np.bincount(H.ravel(), weights=weights.ravel(), minlength=180)
                hue = int(hist.argmax()) * 2
            else:
                hue = 0

            g = gray.astype(float)
            total = g.sum() + 1e-9
            cx = float((g.sum(axis=0) * np.linspace(0, 1, w)).sum() / total)
            cy = float((g.sum(axis=1) * np.linspace(0, 1, h)).sum() / total)

            n = len(rows) + 1
            fname = f"f_{n:04d}.jpg"
            cv2.imwrite(str(frames_dir / fname), frame, [cv2.IMWRITE_JPEG_QUALITY, 82])

            rows.append({
                "t": round(idx / fps, 2),
                "image": f"{name}/frames/{fname}",
                "brightness": float(V.mean()),
                "saturation": float(S.mean()),
                "hue": hue,
                "edges": float((cv2.Canny(gray, 80, 160) > 0).mean()),
                "change": 0.0 if prev_gray is None else float(np.abs(g - prev_gray).mean() / 255.0),
                "peak": float((V > 0.85).mean()),
                "cx": cx,
                "cy": cy,
            })
            prev_gray = g
        idx += 1
    cap.release()

    if not rows:
        sys.exit("No frames extracted.")
    if len(rows) > 1:
        rows[0]["change"] = rows[1]["change"]

    for key in ("brightness", "edges", "change", "peak"):
        for r, v in zip(rows, scale01([r[key] for r in rows])):
            r[key] = round(v, 4)
    for r in rows:
        r["saturation"] = round(r["saturation"], 4)
        r["cx"] = round(r["cx"], 4)
        r["cy"] = round(r["cy"], 4)

    out = {"name": name, "title": name.replace("_", " ").title(), "fps": fps, "frames": rows}
    (TRACKS / f"{name}.json").write_text(json.dumps(out), encoding="utf-8")
    print(f"Done: {len(rows)} frames -> data/tracks/{name}.json")


if __name__ == "__main__":
    main()
