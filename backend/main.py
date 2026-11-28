import json
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

TRACKS = Path(__file__).parent / "data" / "tracks"
TRACKS.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="Earth Jukebox API")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.get("/api/tracks")
def list_tracks():
    items = []
    for p in sorted(TRACKS.glob("*.json")):
        d = json.loads(p.read_text(encoding="utf-8"))
        items.append({"name": d["name"], "title": d["title"], "frames": len(d["frames"])})
    return items


@app.get("/api/tracks/{name}")
def get_track(name: str):
    p = (TRACKS / f"{name}.json").resolve()
    if p.parent != TRACKS.resolve() or not p.exists():
        raise HTTPException(404, "Track not found")
    return json.loads(p.read_text(encoding="utf-8"))


app.mount("/api/media", StaticFiles(directory=TRACKS), name="media")
