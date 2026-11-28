import { useCallback, useEffect, useRef, useState } from "react";
import * as Tone from "tone";
import "./App.css";

const SCALE = [0, 2, 4, 7, 9]; // major pentatonic: any mix of notes sounds consonant
const ARP = [0, 2, 4, 2, 3, 1];

const noteFromDegree = (deg, base) =>
  Tone.Frequency(base + Math.floor(deg / SCALE.length) * 12 + SCALE[deg % SCALE.length], "midi").toNote();

function hueName(h, s) {
  if (s < 0.08) return "grey";
  if (h < 20 || h >= 340) return "red";
  if (h < 45) return "orange";
  if (h < 70) return "yellow";
  if (h < 160) return "green";
  if (h < 200) return "teal";
  if (h < 260) return "blue";
  if (h < 300) return "purple";
  return "pink";
}

function describe(f, i, n) {
  const light = f.brightness > 0.66 ? "bright" : f.brightness > 0.33 ? "medium brightness" : "dark";
  const detail = f.edges > 0.66 ? "lots of fine detail" : f.edges > 0.33 ? "some detail" : "smooth, little detail";
  const move = f.change > 0.66 ? "big change since the last frame" : f.change < 0.2 ? "almost no change" : "gradual change";
  return `Frame ${i + 1} of ${n}. ${light}, ${detail}. Dominant color: ${hueName(f.hue, f.saturation)}. ${move}.`;
}

function createEngine() {
  const master = new Tone.Volume(-4).toDestination();
  const reverb = new Tone.Reverb({ decay: 5, wet: 0.35 }).connect(master);
  const panner = new Tone.Panner(0).connect(reverb);
  const pad = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: "fatsine" },
    envelope: { attack: 0.6, decay: 0.3, sustain: 0.7, release: 1.6 },
  }).connect(panner);
  pad.volume.value = -16;
  const lead = new Tone.PluckSynth({ resonance: 0.92 }).connect(panner);
  const kick = new Tone.MembraneSynth({ pitchDecay: 0.03, octaves: 6 }).connect(master);
  kick.volume.value = -8;
  const crack = new Tone.NoiseSynth({ noise: { type: "white" }, envelope: { attack: 0.001, decay: 0.12, sustain: 0 } }).connect(reverb);
  crack.volume.value = -20;
  return { master, panner, pad, lead, kick, crack };
}

function playFrame(e, f, stepSec) {
  const t0 = Tone.now() + 0.05;
  e.panner.pan.rampTo((f.cx - 0.5) * 1.6, 0.2); // where the light sits left/right
  const root = Math.min(9, Math.floor((f.hue / 360) * 10)); // hue -> scale degree
  const lift = Math.round((1 - f.cy) * 3); // higher in the picture -> higher pitch

  e.pad.volume.rampTo(-26 + f.brightness * 14, 0.3);
  e.pad.triggerAttackRelease(
    [0, 2, 4].map((d) => noteFromDegree(root + d, 48)),
    stepSec * 1.1,
    t0
  );

  const n = 1 + Math.round(f.edges * 5); // more detail -> busier rhythm
  for (let k = 0; k < n; k++) {
    e.lead.triggerAttack(noteFromDegree(root + lift + ARP[k % ARP.length], 60), t0 + (k * stepSec) / n);
  }

  if (f.change > 0.75) {
    e.kick.triggerAttackRelease("C1", "8n", t0);
    e.crack.triggerAttackRelease("16n", t0);
  }
}

function Sparkline({ frames, index }) {
  const n = frames.length;
  const x = (i) => (n > 1 ? (i / (n - 1)) * 100 : 0);
  const line = (key) => frames.map((f, i) => `${x(i).toFixed(2)},${(24 - f[key] * 22 - 1).toFixed(2)}`).join(" ");
  return (
    <svg className="spark" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={line("brightness")} className="spark-b" />
      <polyline points={line("change")} className="spark-c" />
      <line x1={x(index)} x2={x(index)} y1="0" y2="24" className="spark-now" />
    </svg>
  );
}

export default function App() {
  const [tracks, setTracks] = useState([]);
  const [track, setTrack] = useState(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [volume, setVolume] = useState(-4);
  const [error, setError] = useState("");

  const engine = useRef(null);
  const indexRef = useRef(0);
  const trackRef = useRef(null);
  const speedRef = useRef(1);
  trackRef.current = track;
  speedRef.current = speed;

  useEffect(() => {
    fetch("/api/tracks")
      .then((r) => r.json())
      .then(setTracks)
      .catch(() => setError("Can't reach the API. Start the backend: python -m uvicorn main:app --port 8000"));
  }, []);

  const ensureAudio = async () => {
    await Tone.start();
    if (!engine.current) engine.current = createEngine();
    engine.current.master.volume.value = volume;
  };

  const goTo = useCallback((i, sound = false) => {
    indexRef.current = i;
    setIndex(i);
    const t = trackRef.current;
    if (sound && engine.current && t) playFrame(engine.current, t.frames[i], 1 / speedRef.current);
  }, []);

  const openTrack = async (name) => {
    setPlaying(false);
    try {
      const d = await (await fetch(`/api/tracks/${name}`)).json();
      setTrack(d);
      goTo(0);
    } catch {
      setError("Could not load that track.");
    }
  };

  const toggle = useCallback(async () => {
    const t = trackRef.current;
    if (!t) return;
    await ensureAudio();
    if (!playing && indexRef.current >= t.frames.length - 1) goTo(0);
    setPlaying((p) => !p);
  }, [playing, goTo, volume]);

  useEffect(() => {
    if (!playing || !track) return;
    playFrame(engine.current, track.frames[indexRef.current], 1 / speed);
    const id = setInterval(() => {
      const next = indexRef.current + 1;
      if (next >= trackRef.current.frames.length) {
        setPlaying(false);
        return;
      }
      goTo(next, true);
    }, 1000 / speed);
    return () => clearInterval(id);
  }, [playing, speed, track, goTo]);

  useEffect(() => {
    if (engine.current) engine.current.master.volume.value = volume;
  }, [volume]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.target !== document.body || !track) return;
      if (e.code === "Space") { e.preventDefault(); toggle(); }
      if (e.code === "ArrowRight") goTo(Math.min(track.frames.length - 1, indexRef.current + 1), true);
      if (e.code === "ArrowLeft") goTo(Math.max(0, indexRef.current - 1), true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [track, toggle, goTo]);

  const frame = track?.frames[index];
  const text = frame ? describe(frame, index, track.frames.length) : "";

  return (
    <main className="app">
      <header className="top">
        <h1>Earth Jukebox</h1>
        <p>Choose a NASA Earth Information Center visualization. Every frame becomes a few seconds of sound.</p>
      </header>

      {error && <p className="notice" role="alert">{error}</p>}

      <div className="tracks" role="group" aria-label="Visualizations">
        {tracks.map((t) => (
          <button key={t.name} className="track" aria-pressed={track?.name === t.name} onClick={() => openTrack(t.name)}>
            {t.title}
            <span>{t.frames} frames</span>
          </button>
        ))}
        {!error && tracks.length === 0 && (
          <p className="notice">No visualizations yet. In the backend folder run: python extract.py videos\night_lights.mp4</p>
        )}
      </div>

      {track && frame && (
        <section className="stage" aria-label={track.title}>
          <figure className="view">
            <img src={`/api/media/${frame.image}`} alt={text} />
            <figcaption>{track.title} · {frame.t}s</figcaption>
          </figure>

          <div className="panel">
            <div className="row">
              <button className="play" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
                {playing ? "Pause" : "Play"}
              </button>
              <label>
                Speed
                <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
                  <option value={0.5}>0.5x</option>
                  <option value={1}>1x</option>
                  <option value={2}>2x</option>
                </select>
              </label>
              <label>
                Volume
                <input type="range" min="-30" max="0" value={volume} onChange={(e) => setVolume(Number(e.target.value))} />
              </label>
            </div>

            <label className="scrub">
              Frame {index + 1} of {track.frames.length}
              <input
                type="range"
                min="0"
                max={track.frames.length - 1}
                value={index}
                onChange={(e) => { ensureAudio().then(() => goTo(Number(e.target.value), true)); }}
              />
            </label>

            <Sparkline frames={track.frames} index={index} />
            <p className="legend"><i className="dot b" /> brightness <i className="dot c" /> change between frames</p>

            <p className="describe" aria-live="polite">{text}</p>

            <dl className="map">
              <div><dt>Color</dt><dd>sets the chord</dd></div>
              <div><dt>Brightness</dt><dd>sets loudness</dd></div>
              <div><dt>Detail</dt><dd>sets how busy the notes are</dd></div>
              <div><dt>Where the light is</dt><dd>sets pitch and left/right position</dd></div>
              <div><dt>Sudden change</dt><dd>adds a drum hit</dd></div>
            </dl>
            <p className="hint">Keyboard: Space plays or pauses, Left and Right arrows step through frames.</p>
          </div>
        </section>
      )}
    </main>
  );
}
