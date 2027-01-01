// Sound effects (synthesised) and the announcer (clips) for the big screen.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Phrase } from "../shared/phrases.ts";
import { ranking, TOY_PHASES, type View } from "../shared/types.ts";
import { Announcer } from "./announcer.ts";

const ctx = new AudioContext();
const master = ctx.createGain();
master.gain.value = 0.5;
master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);

const announcer = new Announcer(ctx, master);

/** Seconds after the end of the game when the audience prize appears. */
export const PRIZE_AT = 13;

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
  /** The last seconds to write: tick, tock. */
  tick: (left: number) => tone({ f: left % 2 ? 900 : 1200, len: 0.06, vol: left <= 3 ? 0.35 : 0.18, type: "square" }),
  slide: () => tone({ f: 700, to: 1000, len: 0.07, vol: 0.2, type: "sine" }),
  winner: () => { chord([C, E, G], 0, 0.16); chord([C, E, G], 0.18, 0.16); chord([C, E, G], 0.36, 0.16); chord([E, G, C2], 0.54, 1.1); noise({ at: 0.54, len: 0.9, vol: 0.25, f: 6000 }); },
  standings: () => { for (let i = 0; i < 6; i++) tone({ f: 260 + i * 60, to: 330 + i * 60, at: i * 0.3, len: 0.18, vol: 0.25 }); chord([C, E, G], 2.2, 0.8); },
  /** Timed to the podium animation: third, second, first, then the audience prize. */
  final: (prize: boolean) => {
    tone({ f: 200, to: 420, at: 0.6, len: 0.4, vol: 0.35 });
    tone({ f: 260, to: 560, at: 4.2, len: 0.4, vol: 0.35 });
    drumroll(6.6, 1.4);
    chord([C, E, G, C2], 8.05, 1.4);
    noise({ at: 8.05, len: 1.2, vol: 0.3, f: 6000 });
    // We wish you a merry Christmas
    bells([G, C2, C2, D * 2, C2, 987.77, 880, 880], 0.24, prize ? PRIZE_AT + 6 : 12);
    if (prize) { chord([F, 880, C2], PRIZE_AT, 0.3); chord([G, 987.77, D * 2], PRIZE_AT + 0.3, 1); }
  },
};

/** Announcer line: phrases by key, players by their clip. Skipped when a name has no clip (yet). */
const phrase = (key: Phrase) => `/voice/phrase/${key}`;
const voiceOf = (v: View, id: string | null | undefined) => v.players.find((p) => p.id === id)?.voice ?? null;

function announceFinal(v: View) {
  const place = (rank: number) => ranking(v.players).filter((r) => r.rank === rank && r.player.score > 0).map((r) => r.player.voice);
  const joined = (clips: (string | null)[]) => clips.flatMap((c, i) => (i && i === clips.length - 1 ? [phrase("and"), c] : [c]));
  const third = place(3), second = place(2), first = place(1);
  if (third.length && third.length <= 3) announcer.say([phrase("third"), ...joined(third)], 0.7);
  if (second.length && second.length <= 3) announcer.say([phrase("second"), ...joined(second)], 4.3);
  if (first.length > 3) announcer.say([phrase("tie")], 8.6);
  else if (first.length) announcer.say([...joined(first), phrase(first.length > 1 ? "wonTogether" : "won")], 8.6);
  const loved = v.audience.map((w) => voiceOf(v, w.playerId));
  if (loved.length && loved.length <= 3) announcer.say([phrase("audience"), ...joined(loved)], PRIZE_AT + 0.9);
}

/** Says what just happened. Starts a little after the sound effect. */
function announce(old: View, now: View) {
  if (old.gameId !== now.gameId) return announcer.drop();
  if (old.phase !== now.phase || old.turn !== now.turn) {
    announcer.drop();
    const judge = voiceOf(now, now.judgeId);
    if (now.phase === "photo") {
      if (old.phase === "lobby") announcer.say([phrase("start")], 2.3);
      announcer.say([judge, phrase("judge")], 0.6);
    } else if (now.phase === "prompting") {
      if (old.phase === "lobby") announcer.say([phrase("start")], 2.3);
      // After the photo screen they have already been called.
      if (old.phase !== "photo") announcer.say([judge, phrase("isJudge")], 0.6);
      announcer.say([phrase("think")], 0.5);
    }
    else if (now.phase === "judging") {
      announcer.say([phrase("ready")], 1.8);
      announcer.say([judge, phrase("choose")]);
    } else if (now.phase === "result") {
      const entry = now.entries.find((e) => e.id === now.winner);
      announcer.say([voiceOf(now, entry?.playerId), phrase("winsTurn")], 1.2);
    } else if (now.phase === "standings") {
      announcer.say([phrase("standings")], 0.4);
      const [first, second] = ranking(now.players);
      if (first && first.player.score > (second?.player.score ?? 0)) announcer.say([first.player.voice, phrase("leads")], 2.6);
    } else if (now.phase === "final") announceFinal(now);
    return;
  }
  if (now.phase === "final") return;
  for (const p of now.players) {
    // Welcome once the clip is there, for everyone who was not in the previous view with one.
    if (p.voice && !old.players.find((o) => o.id === p.id)?.voice) announcer.say([phrase("welcome"), p.voice], 0.4);
  }
  for (const p of now.progress)
    if (p.status === "failed" && old.progress.find((o) => o.playerId === p.playerId)?.status === "making")
      announcer.say([phrase("failed"), voiceOf(now, p.playerId)], 1.8);
}

/** Who should get a friendly reminder: the last ones still typing, or a slow judge. */
function slowpokes(v: View): (string | null)[] {
  if (v.phase === "photo" || v.phase === "judging") return [voiceOf(v, v.judgeId)];
  if (v.phase !== "prompting") return [];
  const typing = v.progress.filter((p) => p.status === "writing" || p.status === "failed");
  return typing.length <= 2 ? typing.map((p) => voiceOf(v, p.playerId)) : [];
}
const NUDGE_AFTER = 45_000;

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
    else if (now.phase === "standings") play.standings();
    else if (now.phase === "final") play.final(now.audience.length > 0);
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

/** `mutes` goes up when another big screen takes over the sound. */
export function useSounds(view: View | null, mutes: number) {
  const last = useRef<View | null>(null);
  const quietSince = useRef(Date.now());
  const timeUp = useRef(0);
  const [running, setRunning] = useState(ctx.state === "running");
  const [muted, setMuted] = useState(false);
  const on = running && !muted;
  useEffect(() => { if (mutes) setMuted(true); }, [mutes]);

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
    timeUp.current = view?.timeLeft ? Date.now() + view.timeLeft : 0;
    if (view) announcer.preload(view.players.map((p) => p.voice));
    if (!old || !view || old === view) return;
    if (old.phase !== view.phase || old.turn !== view.turn) quietSince.current = Date.now();
    if (on) {
      react(old, view);
      announce(old, view);
    }
  }, [view, on]);

  useEffect(() => {
    if (!on) { announcer.drop(true); return; }
    const timer = setInterval(() => {
      if (!last.current || Date.now() - quietSince.current < NUDGE_AFTER) return;
      quietSince.current = Date.now();
      for (const clip of slowpokes(last.current)) announcer.say([phrase("waiting"), clip]);
    }, 1000);
    return () => clearInterval(timer);
  }, [on]);

  useEffect(() => {
    if (!on) return;
    let said = 0;
    const timer = setInterval(() => {
      const left = Math.ceil((timeUp.current - Date.now()) / 1000);
      if (left === said) return;
      said = left;
      if (left > 0 && left <= 10 && last.current?.progress.some((p) => p.status === "writing")) play.tick(left);
    }, 100);
    return () => clearInterval(timer);
  }, [on]);

  const toggle = useCallback(() => {
    // The click itself may just have unlocked the sound.
    if (ctx.state !== "running") { void ctx.resume(); setMuted(false); } else setMuted((m) => (running ? !m : false));
  }, [running]);
  const live = useRef(on);
  live.current = on;
  /** Reads a chat message, unless the results came up while its clip was being made. */
  const read = useCallback(async (url: string) => {
    const playing = () => live.current && !!last.current && TOY_PHASES.includes(last.current.phase);
    const said = playing() && (await announcer.ready(url)) && playing() ? await announcer.say([url]) : null;
    announcer.forget(url);
    return said;
  }, []);
  return { on, toggle, read };
}
