// What the game leader can do, on their phone and partly on the laptop.
import { useState } from "react";
import { MIN_PLAYERS, type ClientMessage, type Outage, type View } from "../shared/types.ts";
import type { GameClient } from "./net.ts";
import { Avatar, names } from "./ui.tsx";

type Send = (m: ClientMessage) => void;

export const isAdmin = (view: View) => !!view.meId && view.adminId === view.meId;
/** Who still has too few photos to start with. */
export const shortOfPhotos = (view: View) => view.players.filter((p) => p.photos < (view.mode === "chain" ? 1 : (view.rounds ?? 1)));

export const OUTAGE: Record<Outage, string> = {
  credit: "💸 Het tegoed is op. Vul aan op openrouter.ai/credits, dan gaat het spel vanzelf verder.",
  limit: "💸 De limiet van de sleutel is bereikt. Verhoog hem op openrouter.ai/keys, dan gaat het spel vanzelf verder.",
  key: "🔑 De sleutel werkt niet meer. Start het programma opnieuw en vul een nieuwe in. Het spel gaat daarna verder.",
};

export function LowCredit({ view }: { view: View }) {
  const { lowCredit: low, outage } = view;
  if (!low || outage) return null;
  return <p className="low-credit">💸 Nog ${low.left.toFixed(2)} tegoed, nodig: ongeveer ${low.needed.toFixed(2)}. Vul aan op openrouter.ai</p>;
}

/** Kind of game, rounds and time to write. */
export function Setup({ view, send }: { view: View; send: Send }) {
  const { rounds } = view;
  const setRounds = (rounds: number | null) => send({ t: "rounds", rounds });
  return (
    <>
      <div className="rounds modes">
        {([["classic", "Klassiek"], ["chain", "Kettingspel"]] as const).map(([mode, name]) => (
          <button key={mode} className={view.mode === mode ? "on" : ""} aria-pressed={view.mode === mode} onClick={() => send({ t: "mode", mode })}>{name}</button>
        ))}
      </div>
      <div className="rounds">
        <span>Rondes</span>
        <button aria-label="Minder" disabled={rounds === null || rounds <= 1} onClick={() => setRounds(rounds! - 1)}>−</button>
        <b>{rounds ?? "∞"}</b>
        <button aria-label="Meer" disabled={rounds === null} onClick={() => setRounds(rounds! + 1)}>+</button>
        <button className={rounds === null ? "on" : ""} aria-pressed={rounds === null} onClick={() => setRounds(rounds === null ? 1 : null)}>Oneindig</button>
      </div>
      <div className="rounds timer">
        <span>⏰ Tijd per opdracht</span>
        {[60, 120, 180, null].map((seconds) => (
          <button key={seconds} className={view.promptSeconds === seconds ? "on" : ""} aria-pressed={view.promptSeconds === seconds} onClick={() => send({ t: "timer", seconds })}>{seconds ? `${seconds / 60} min` : "Geen"}</button>
        ))}
      </div>
    </>
  );
}

/** Everyone, with silence, make leader and remove. */
export function PlayerRows({ view, send }: { view: View; send: Send }) {
  const ask = (question: string, m: ClientMessage) => { if (confirm(question)) send(m); };
  return (
    <ul className="player-rows">
      {view.players.map((p) => {
        const admin = p.id === view.adminId;
        return (
          <li key={p.id}>
            <Avatar player={p} />
            <span>{p.name}</span>
            {p.id !== view.meId && (
              <button className={p.silenced ? "on" : ""} aria-pressed={p.silenced} aria-label={p.silenced ? `${p.name} mag weer tekenen en chatten` : `${p.name} stil zetten`} onClick={() => send({ t: "silence", id: p.id, on: !p.silenced })}>{p.silenced ? "🔇" : "💬"}</button>
            )}
            {admin ? <i aria-label="Spelleider">👑</i> : (
              <button className="dim" aria-label={`${p.name} spelleider maken`} onClick={() => ask(`${p.name} spelleider maken?`, { t: "admin", id: p.id })}>👑</button>
            )}
            {p.id !== view.meId && <button aria-label={`${p.name} uit het spel halen`} onClick={() => ask(`${p.name} uit het spel halen?`, { t: "remove", id: p.id })}>×</button>}
          </li>
        );
      })}
    </ul>
  );
}

export function StartButton({ view, send }: { view: View; send: Send }) {
  const missing = MIN_PLAYERS - view.players.length;
  const short = shortOfPhotos(view);
  return (
    <>
      <button className="button primary" disabled={missing > 0} onClick={() => send({ t: "start", rounds: view.rounds })}>
        {missing > 0 ? `Nog ${missing} ${missing === 1 ? "speler" : "spelers"} nodig` : short.length ? "👑 Toch starten" : "👑 Start!"}
      </button>
      {missing <= 0 && short.length > 0 && <p className="hint">📷 Nog geen foto's van {names(short.map((p) => p.name))}</p>}
    </>
  );
}

/** What moving on means now, or null when there is nothing to wait for. */
function goOnLabel(view: View) {
  if (view.phase === "photo") return "Andere jury kiezen";
  if (view.phase === "prompting") return view.progress.some((p) => p.status === "done") ? "Niet meer wachten" : null;
  if (view.phase === "judging") return "Likes laten kiezen";
  return view.phase === "result" || view.phase === "standings" ? "Nu verder" : null;
}

/** Moves on without the people who are still busy. */
export function GoOn({ view, send, className }: { view: View; send: Send; className: string }) {
  const label = goOnLabel(view);
  return label && <button className={`button ${className}`} onClick={() => send({ t: "goOn", turn: view.turn, phase: view.phase })}>⏭️ {label}</button>;
}

/** The crown on the leader's phone, and the panel behind it. */
export function AdminPanel({ game, view }: { game: GameClient; view: View }) {
  const [open, setOpen] = useState(false);
  const { send } = game;
  const playing = view.phase !== "lobby" && view.phase !== "final";
  const act = (question: string, m: ClientMessage) => { if (confirm(question)) { send(m); setOpen(false); } };
  if (!open) return <button className="crown" aria-label="Spelleider" onClick={() => setOpen(true)}>👑</button>;
  return (
    <div className="admin" role="dialog" aria-label="Spelleider">
      <div className="admin-head"><h2>👑 Spelleider</h2><button className="button small quiet" onClick={() => setOpen(false)}>Sluiten</button></div>
      {view.outage && <p className="problem">{OUTAGE[view.outage]}</p>}
      <LowCredit view={view} />
      {view.phase === "lobby" && <section><Setup view={view} send={send} /><StartButton view={view} send={send} /></section>}
      {playing && (
        <section>
          <GoOn view={view} send={send} className="primary" />
          <button className="button small quiet" onClick={() => act("Deze beurt overslaan? Niemand krijgt dan punten.", { t: "skip", turn: view.turn })}>Beurt overslaan</button>
          <button className="button small quiet" onClick={() => act("Stoppen en de uitslag tonen?", { t: "stop" })}>🏁 Stoppen en uitslag tonen</button>
        </section>
      )}
      {view.phase === "final" && (
        <section>
          <NewGame send={send} />
          <h3>Op het grote scherm</h3>
          <div className="row">
            <button className="button small quiet" onClick={() => send({ t: "remote", what: "podium" })}>🏆 Uitslag</button>
            {view.audience.length > 0 && <button className="button small quiet" onClick={() => send({ t: "remote", what: "prize" })}>❤️ Prijs</button>}
            <button className="button small quiet" onClick={() => send({ t: "remote", what: "slides" })}>🎞️ Foto's</button>
          </div>
        </section>
      )}
      <section>
        <h3>Spelers</h3>
        <PlayerRows view={view} send={send} />
        <p className="hint">💬 tekenen en chatten aan of uit</p>
      </section>
      <section>
        <button className="button small quiet" onClick={() => send({ t: "remote", what: "sound" })}>{view.sound ? "🔊 Geluid uitzetten" : "🔇 Geluid aanzetten"}</button>
        {!view.sound && <p className="hint">Lukt het niet? Klik één keer op de laptop.</p>}
      </section>
    </div>
  );
}

export function NewGame({ send }: { send: Send }) {
  return <button className="button primary" onClick={() => { if (confirm("Een nieuw spel beginnen?")) send({ t: "newGame" }); }}>👑 Nog een keer!</button>;
}
