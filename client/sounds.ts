// Synthesised sound effects for the big screen, so there are no files to load.
import { useCallback, useEffect, useRef, useState } from "react";
import type { View } from "../shared/types.ts";

const ctx = new AudioContext();
const master = ctx.createGain();
master.gain.value = 0.5;
master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);

interface Note { f: number; to?: number; at?: number; len?: number; vol?: number; type?: OscillatorType; wobble?: number }

function tone({ f, to, at = 0, len = 0.2, vol = 0.3, type = "triangle", wobble }: Note) {
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + len);
  if (wobble) {
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = wobble;
    depth.gain.value = f * 0.04;
    lfo.connect(depth).connect(osc.frequency);
    lfo.start(t);
    lfo.stop(t + len);
  }
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
  osc.connect(gain).connect(master);
  osc.start(t);
  osc.stop(t + len + 0.05);
}

function noise({ at = 0, len = 0.1, vol = 0.3, f = 2000, to = f }: { at?: number; len?: number; vol?: number; f?: number; to?: number }) {
  const t = ctx.currentTime + at;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(f, t);
  filter.frequency.exponentialRampToValueAtTime(to, t + len);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(filter).connect(gain).connect(master);
  src.start(t);
}

const bells = (notes: number[], step: number, at = 0) =>
  notes.forEach((f, i) => {
    if (!f) return;
    tone({ f, at: at + i * step, len: 0.7, vol: 0.22, type: "sine" });
    tone({ f: f * 2.76, at: at + i * step, len: 0.25, vol: 0.06, type: "sine" });
  });
const chord = (notes: number[], at: number, len: number) => notes.forEach((f) => tone({ f, at, len, vol: 0.14, type: "sawtooth" }));
const drumroll = (at: number, len: number) => {
  for (let t = 0; t < len; t += 0.045) noise({ at: at + t, len: 0.05, vol: 0.06 + 0.16 * (t / len), f: 260 });
};

const C = 523.25, D = 587.33, E = 659.25, F = 698.46, G = 783.99, C2 = 1046.5;
const pentatonic = [C, D, E, G, 880, C2, 1174.7, 1318.5];

const play = {
  /** Boing, a bit higher for every player. */
  join: (n: number) => tone({ f: 180 + (n % 10) * 25, to: 520 + (n % 10) * 50, len: 0.38, vol: 0.4, wobble: 14 }),
  leave: () => tone({ f: 420, to: 130, len: 0.45 }),
  /** Jingle Bells, first bar. */
  start: () => bells([E, E, E, 0, E, E, E, 0, E, G, C, D, E], 0.17),
  turn: () => bells([G, C2, G], 0.12),
  shutter: () => { noise({ len: 0.05, vol: 0.7, f: 3500 }); noise({ at: 0.11, len: 0.08, vol: 0.5, f: 2200 }); },
  /** Prompt sent: whoosh and pop. */
  sent: () => { noise({ len: 0.28, vol: 0.45, f: 500, to: 4500 }); tone({ f: 350, to: 900, at: 0.24, len: 0.09, vol: 0.4, type: "sine" }); },
  /** Image is back: slide whistle and ding, one step higher each time. */
  image: (n: number) => { tone({ f: 380, to: 1300, len: 0.32, vol: 0.22, type: "sine", wobble: 9 }); bells([pentatonic[n % pentatonic.length]! * 2], 0, 0.32); },
  /** Sad trombone. */
  failed: () => [311, 293, 277, 233].forEach((f, i) => tone({ f, to: i === 3 ? f * 0.9 : f, at: i * 0.27, len: i === 3 ? 0.9 : 0.25, vol: 0.2, type: "sawtooth", wobble: i === 3 ? 6 : undefined })),
  reveal: () => { drumroll(0.4, 0.9); chord([C, E, G], 1.35, 0.8); noise({ at: 1.35, len: 0.7, vol: 0.25, f: 6000 }); },
  slide: () => tone({ f: 700, to: 1000, len: 0.07, vol: 0.2, type: "sine" }),
  winner: () => { chord([C, E, G], 0, 0.16); chord([C, E, G], 0.18, 0.16); chord([C, E, G], 0.36, 0.16); chord([E, G, C2], 0.54, 1.1); noise({ at: 0.54, len: 0.9, vol: 0.25, f: 6000 }); },
  /** Timed to the podium animation: third, second, first. */
  final: () => {
    tone({ f: 200, to: 420, at: 0.6, len: 0.4, vol: 0.35 });
    tone({ f: 260, to: 560, at: 2.2, len: 0.4, vol: 0.35 });
    drumroll(2.7, 1.3);
    chord([C, E, G, C2], 4.05, 1.4);
    noise({ at: 4.05, len: 1.2, vol: 0.3, f: 6000 });
    // We wish you a merry Christmas
    bells([G, C2, C2, D * 2, C2, 987.77, 880, 880], 0.24, 5.6);
  },
};

/** Plays an effect for whatever changed between two views. */
function react(old: View, now: View) {
  if (old.gameId !== now.gameId) return;
  if (now.players.length > old.players.length && now.phase !== "final") play.join(now.players.length);
  if (now.players.length < old.players.length) play.leave();
  if (old.phase !== now.phase || old.turn !== now.turn) {
    if (old.phase === "lobby") play.start();
    else if (now.phase === "photo") play.turn();
    else if (now.phase === "prompting") play.shutter();
    else if (now.phase === "judging") play.reveal();
    else if (now.phase === "result") play.winner();
    else if (now.phase === "final") play.final();
    return;
  }
  for (const p of now.progress) {
    const before = old.progress.find((o) => o.playerId === p.playerId)?.status;
    if (before === p.status) continue;
    if (p.status === "making") play.sent();
    if (p.status === "done") play.image(now.progress.filter((x) => x.status === "done").length - 1);
    if (p.status === "failed") play.failed();
  }
  if (now.viewing && now.viewing !== old.viewing) play.slide();
}

export function useSounds(view: View | null) {
  const last = useRef<View | null>(null);
  const [running, setRunning] = useState(ctx.state === "running");
  const [muted, setMuted] = useState(false);
  const on = running && !muted;

  // Browsers only allow sound after a click or key press.
  useEffect(() => {
    const unlock = () => void ctx.resume();
    const update = () => setRunning(ctx.state === "running");
    ctx.addEventListener("statechange", update);
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      ctx.removeEventListener("statechange", update);
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  useEffect(() => {
    const old = last.current;
    last.current = view;
    if (on && old && view && old !== view) react(old, view);
  }, [view, on]);

  const toggle = useCallback(() => {
    // The click itself may just have unlocked the sound.
    if (ctx.state !== "running") { void ctx.resume(); setMuted(false); } else setMuted((m) => (running ? !m : false));
  }, [running]);
  return { on, toggle };
}
