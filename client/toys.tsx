// Something to do while waiting: buttons, a drawing pad and a chat on the phone that show up on the big screen.
import { useEffect, useRef, useState } from "react";
import { CHAT_EVERY, CHAT_LENGTH, FUN, TOY_PHASES, type Point, type ToyMessage, type View } from "../shared/types.ts";
import type { GameClient } from "./net.ts";
import { burst, cannons, fadeTrail, firework, floatUp, trail } from "./particles.ts";
import { Avatar, colorOf } from "./ui.tsx";

const SEND_EVERY = 50;
/** A finger that rests, or a phone that drops out, also ends the line. */
const IDLE = 1500;

/** On the phone. */
export function Toys({ game, view }: { game: GameClient; view: View }) {
  if (view.players.find((p) => p.id === view.meId)?.silenced) return <p className="hint">🤫 Tekenen en chatten staat even uit</p>;
  return <Play game={game} view={view} />;
}

function Play({ game, view }: { game: GameClient; view: View }) {
  const me = view.meId!;
  const { send } = game;
  const finger = useRef<number | null>(null);
  const points = useRef<Point[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const flush = (end: boolean) => {
    clearTimeout(timer.current);
    timer.current = undefined;
    if (points.current.length || end) send({ t: "draw", points: points.current, end });
    points.current = [];
  };
  const draw = (e: React.PointerEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    const part = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000;
    const x = part((e.clientX - box.x) / box.width), y = part((e.clientY - box.y) / box.height);
    points.current.push([x, y]);
    trail(me, box.x + x * box.width, box.y + y * box.height, colorOf(me));
    timer.current ??= setTimeout(() => flush(false), SEND_EVERY);
  };
  const stop = (e: React.PointerEvent) => {
    if (finger.current !== e.pointerId) return;
    finger.current = null;
    flush(true);
    fadeTrail(me);
  };
  useEffect(() => () => { clearTimeout(timer.current); fadeTrail(me); }, [me]);

  return (
    <div className="toys">
      <div
        className="pad"
        onPointerDown={(e) => {
          if (finger.current !== null) return;
          finger.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          draw(e);
        }}
        onPointerMove={(e) => { if (finger.current === e.pointerId) draw(e); }}
        onPointerUp={stop}
        onPointerCancel={stop}
      >
        ✏️ Teken op het grote scherm
      </div>
      <div className="fun">
        {FUN.map((emoji) => (
          <button key={emoji} aria-label={`${emoji} op het grote scherm`} onClick={(e) => { burst(e.currentTarget, [emoji], 5, 0.6); send({ t: "fun", emoji }); }}>{emoji}</button>
        ))}
      </div>
      <Chat game={game} />
    </div>
  );
}

/** Kept outside: the pad comes and goes while someone is typing. */
let draft = "";

function Chat({ game }: { game: GameClient }) {
  const [text, setText] = useState(draft);
  const [resting, setResting] = useState(false);
  const write = (value: string) => { draft = value; setText(value); };
  useEffect(() => {
    if (!resting) return;
    const t = setTimeout(() => setResting(false), CHAT_EVERY);
    return () => clearTimeout(t);
  }, [resting]);
  return (
    <form
      className="chat"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim() || resting) return;
        game.send({ t: "chat", text });
        if (!game.online) return; // the message stays, to try again
        write("");
        setResting(true);
      }}
    >
      <input value={text} onChange={(e) => write(e.target.value)} maxLength={CHAT_LENGTH} placeholder="Zeg iets…" aria-label="Bericht voor het grote scherm" enterKeyHint="send" autoComplete="off" />
      <button aria-label="Versturen" disabled={!text.trim() || resting}>📣</button>
    </form>
  );
}

type Read = (url: string) => Promise<{ wait: number; length: number } | null>;
interface Bubble { id: string; playerId: string; text: string; speaking: boolean }
const MAX_BUBBLES = 4;
const BUBBLE_TIME = 8000;

/** On the big screen: everyone's profile picture is the cursor of their own line. */
export function Doodles({ view, toys, read }: { view: View; toys: GameClient["toys"]; read: Read }) {
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const cursors = useRef(new Map<string, HTMLElement>());
  const open = TOY_PHASES.includes(view.phase);

  useEffect(() => {
    if (!open) return;
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const rest = (id: string) => {
      clearTimeout(timers.get(id));
      timers.delete(id);
      cursors.current.get(id)?.classList.remove("on");
      fadeTrail(id);
    };
    const move = (id: string, x: number, y: number) => {
      const el = cursors.current.get(id);
      if (!el) return;
      el.style.transform = `translate(${x}px, ${y}px)`;
      if (!el.classList.contains("on")) {
        void el.offsetWidth; // start here instead of gliding in from the last spot
        el.classList.add("on");
      }
      clearTimeout(timers.get(id));
      timers.set(id, setTimeout(() => rest(id), IDLE));
    };
    let closed = false;
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    /** The message stays until it has been read out, and long enough to read it yourself. */
    const chat = async (m: Extract<ToyMessage, { t: "chat" }>) => {
      setBubbles((all) => [...all, { id: m.id, playerId: m.playerId, text: m.text, speaking: false }].slice(-MAX_BUBBLES));
      const speaking = (on: boolean) => { if (!closed) setBubbles((all) => all.map((b) => (b.id === m.id ? { ...b, speaking: on } : b))); };
      const shown = sleep(BUBBLE_TIME);
      const said = m.voice ? await read(m.voice) : null;
      if (said) {
        await sleep(said.wait * 1000);
        speaking(true);
        await sleep(said.length * 1000);
        speaking(false);
        await sleep(1000);
      }
      await shown;
      if (!closed) setBubbles((all) => all.filter((b) => b.id !== m.id));
    };
    toys.current = (m: ToyMessage) => {
      if (m.t === "chat") return void chat(m);
      if (m.t === "draw") {
        for (const [px, py] of m.points) {
          const x = px * innerWidth, y = py * innerHeight;
          trail(m.playerId, x, y, colorOf(m.playerId));
          move(m.playerId, x, y);
        }
        if (m.end) rest(m.playerId);
        return;
      }
      const at = { x: (0.1 + Math.random() * 0.8) * innerWidth, y: (0.25 + Math.random() * 0.5) * innerHeight };
      fadeTrail(m.playerId);
      move(m.playerId, at.x, at.y);
      if (m.emoji === "🎉") cannons(35);
      else if (m.emoji === "🎆") firework(at);
      else if (m.emoji === "❤️") floatUp(m.emoji, 12);
      else burst(at, [m.emoji], 16, 1.2);
    };
    return () => {
      closed = true;
      setBubbles([]);
      toys.current = null;
      for (const id of [...timers.keys()]) rest(id);
    };
  }, [open, toys, read]);

  return (
    <>
    <ul className="bubbles" aria-live="polite">
      {bubbles.filter((b) => !view.players.find((p) => p.id === b.playerId)?.silenced).map((b) => (
        <li key={b.id} className={b.speaking ? "speaking" : ""}>
          <Avatar player={view.players.find((p) => p.id === b.playerId)} />
          <p>{b.text}</p>
        </li>
      ))}
    </ul>
    <div aria-hidden>
      {view.players.map((p) => (
        <div key={p.id} className="cursor" ref={(el) => { if (el) cursors.current.set(p.id, el); else cursors.current.delete(p.id); }}><Avatar player={p} /></div>
      ))}
    </div>
    </>
  );
}
