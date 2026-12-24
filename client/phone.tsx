import { useEffect, useRef, useState } from "react";
import { ranking, type AccountView, type EntryView, type View } from "../shared/types.ts";
import { burst } from "./particles.ts";
import { toJpeg, uploadImage, useGame, type GameClient } from "./net.ts";
import { Avatar, Celebrate, Img, Loader, nameOf, names, playerOf, points, Progress, Ranking } from "./ui.tsx";

export function Phone() {
  const game = useGame(false);
  const { view, online, error } = game;
  return (
    <div className={`phone ${view?.meId && view.phase === "judging" ? "in-gallery" : ""}`}>
      {!view ? <Loader>Verbinden…</Loader> : view.meId ? <Playing game={game} view={view} /> : <main><Entrance game={game} view={view} /></main>}
      {view?.meId && view.votes.skip && <SkipVote game={game} view={view} />}
      {view && !online && <div className="toast">Verbinding kwijt. We proberen het opnieuw…</div>}
      {error && <div className="toast" role="alert">{error}</div>}
    </div>
  );
}

function Playing({ game, view }: { game: GameClient; view: View }) {
  const me = playerOf(view, view.meId)!;
  const judging = view.judgeId === view.meId;
  const judge = nameOf(view, view.judgeId);
  // A short buzz when it is your move (Android only).
  const myMove = view.phase === "prompting" ? !judging && !view.mine : judging && (view.phase === "photo" || view.phase === "judging");
  useEffect(() => { if (myMove) navigator.vibrate?.([80, 60, 80]); }, [myMove, view.phase, view.turn]);
  if (view.phase === "judging") return <JudgingView key={view.turn} game={game} view={view} />;
  return (
    <>
      <header>
        <Avatar player={me} />
        <b>{me?.name}</b>
        {view.phase !== "lobby" && <span className="score">{points(me?.score ?? 0)}</span>}
      </header>
      <main key={`${view.phase}-${view.turn}`}>
        {view.phase === "lobby" && <Lobby game={game} view={view} />}
        {view.phase === "photo" && (judging ? <PhotoPicker game={game} /> : <Loader>{judge} kiest een foto…</Loader>)}
        {view.phase === "prompting" && <Prompting game={game} view={view} />}
        {view.phase === "result" && <Result game={game} view={view} />}
        {view.phase === "standings" && <Standings game={game} view={view} />}
        {view.phase === "final" && <Final view={view} />}
      </main>
    </>
  );
}

/** After a while the others can decide to go on without the slow ones. */
function SkipVote({ game, view }: { game: GameClient; view: View }) {
  const vote = view.votes.skip!;
  const who = names(view.waitingFor.map((id) => nameOf(view, id)));
  return (
    <div className="skip">
      <button className="button small" disabled={vote.mine} onClick={() => game.send({ t: "vote", kind: "skip", turn: view.turn, phase: view.phase })}>
        ⏭️ Niet wachten op {who} {vote.count}/{vote.needed}
      </button>
    </div>
  );
}

function FileButton({ label, capture, className, onFile }: { label: string; capture?: "user" | "environment"; className: string; onFile: (f: File) => void }) {
  return (
    <label className={`button ${className}`}>
      {label}
      <input
        type="file"
        accept="image/*"
        capture={capture}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onFile(f);
        }}
      />
    </label>
  );
}

/** Picks a photo, converts it and keeps a preview. */
function usePhoto(max: number, square: boolean, onError: (msg: string) => void) {
  const [photo, setPhoto] = useState<{ blob: Blob; url: string; file: File } | null>(null);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);
  const choose = async (file: File) => {
    try {
      const blob = await toJpeg(file, max, square);
      setPhoto({ file, blob, url: URL.createObjectURL(blob) });
    } catch (e) {
      onError((e as Error).message);
    }
  };
  return { photo, choose };
}

/** Earlier players tap their name; new ones fill in the form. */
function Entrance({ game, view }: { game: GameClient; view: View }) {
  const known = view.accounts.find((a) => a.id === view.knownId);
  const [step, setStep] = useState<"me" | "list" | "new">(view.accounts.length ? "me" : "new");
  const enter = (a: AccountView) => game.send({ t: "rejoin", id: a.id });
  if (!view.accounts.length || step === "new")
    return (
      <div className="stack">
        <JoinForm game={game} />
        {view.accounts.length > 0 && <button className="button small quiet" onClick={() => setStep("list")}>Terug</button>}
      </div>
    );
  if (known && step === "me")
    return (
      <div className="stack hello">
        <Avatar player={{ ...known, connected: true }} />
        <h2>Dag {known.name}!</h2>
        <button className="button primary" onClick={() => enter(known)}>Meedoen!</button>
        <button className="button small quiet" onClick={() => setStep("list")}>Ik ben iemand anders</button>
      </div>
    );
  return (
    <div className="stack">
      <h2>Wie ben jij?</h2>
      <ul className="accounts">
        {view.accounts.map((a) => (
          <li key={a.id}><button onClick={() => enter(a)}><Avatar player={{ ...a, connected: true }} />{a.name}</button></li>
        ))}
      </ul>
      <button className="button primary" onClick={() => setStep("new")}>Ik ben nieuw</button>
    </div>
  );
}

function JoinForm({ game, onDone }: { game: GameClient; onDone?: () => void }) {
  const me = game.view && playerOf(game.view, game.view.meId);
  const [name, setName] = useState(me?.name ?? "");
  const { photo, choose } = usePhoto(400, true, game.setError);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    game.join(name, () => {
      if (photo) uploadImage("/api/avatar", photo.blob, photo.file).catch((err) => game.setError(err.message));
      onDone?.();
    });
  };
  const preview = photo?.url ?? me?.avatar;
  return (
    <form className="join" onSubmit={submit}>
      {!me && <h1 className="logo">Bananen<br />tegen de<br />Mensheid</h1>}
      <label className="field">
        Hoe heet je?
        <input placeholder="Je naam" value={name} onChange={(e) => setName(e.target.value)}  autoComplete="given-name" enterKeyHint="done" />
      </label>
      <div className="avatar-pick">
        {preview ? <img src={preview} alt="Jouw profielfoto" /> : <span aria-hidden>🙂</span>}
        <div>
          <FileButton className="small" label="📷 Selfie" capture="user" onFile={choose} />
          <FileButton className="small quiet" label="🖼️ Kiezen" onFile={choose} />
        </div>
      </div>
      <button className="button primary" disabled={!name.trim()}>{me ? "Klaar!" : "Meedoen!"}</button>
    </form>
  );
}

function Lobby({ game, view }: { game: GameClient; view: View }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <JoinForm game={game} onDone={() => setEditing(false)} />;
  return (
    <div className="stack">
      <h2>Je doet mee!</h2>
      <p className="hint">Nog even wachten op de rest…</p>
      <ul className="people">
        {view.players.map((p) => <li key={p.id}><Avatar player={p} />{p.name}</li>)}
      </ul>
      <button className="button small quiet" onClick={() => setEditing(true)}>Wijzigen</button>
    </div>
  );
}

function PhotoPicker({ game }: { game: GameClient }) {
  const { photo, choose } = usePhoto(2048, false, game.setError);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      await uploadImage("/api/photo", photo!.blob, photo!.file);
    } catch (e) {
      game.setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <div className="stack">
      <h2>Jij bent de jury!</h2>
      {photo ? <img className="photo" src={photo.url} alt="Gekozen foto" /> : <p className="lead">Maak een leuke foto voor de rest.</p>}
      {photo && <button className="button primary" disabled={busy} onClick={submit}>{busy ? "Versturen…" : "Deze is goed!"}</button>}
      {!busy && (
        <div className={photo ? "row" : "stack"}>
          <FileButton className={photo ? "small quiet" : "primary"} label={photo ? "📷 Opnieuw" : "📷 Foto maken"} capture="environment" onFile={choose} />
          <FileButton className={photo ? "small quiet" : ""} label={photo ? "🖼️ Andere" : "🖼️ Foto kiezen"} onFile={choose} />
        </div>
      )}
    </div>
  );
}

function Prompting({ game, view }: { game: GameClient; view: View }) {
  // Phones may reload a page that was in the background.
  const key = `draft-${view.gameId}-${view.turn}`;
  const [text, setText] = useState(() => {
    try { return sessionStorage.getItem(key) ?? view.mine?.prompt ?? ""; } catch { return view.mine?.prompt ?? ""; }
  });
  const write = (value: string) => {
    setText(value);
    try { sessionStorage.setItem(key, value); } catch {}
  };
  const { mine } = view;
  const joining = view.progress.some((p) => p.playerId === view.meId);
  const photo = <Img className="photo" src={view.photo!} alt="De foto van de jury" />;

  if (view.judgeId === view.meId)
    return <div className="stack">{photo}<Progress view={view} /></div>;
  if (!joining) return <div className="stack">{photo}<h2>Straks mag jij ook!</h2></div>;
  if (mine?.status === "making")
    return <div className="stack"><Loader>Je foto wordt gemaakt…</Loader><p className="quote">“{mine.prompt}”</p></div>;
  if (mine?.status === "done")
    return (
      <div className="stack">
        <Img className="photo" src={mine.url!} alt={mine.prompt} />
        <p className="quote">“{mine.prompt}”</p>
        <p className="hint">Nog even wachten op {names(view.waitingFor.map((id) => nameOf(view, id)))}…</p>
      </div>
    );
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); game.send({ t: "prompt", text, turn: view.turn }); }}>
      {photo}
      {mine?.error && <p className="problem">{mine.error}</p>}
      <label className="field">
        Wat wil je veranderen?
        <textarea rows={3} value={text} onChange={(e) => write(e.target.value)} placeholder="Zet iedereen op een kameel" />
      </label>
      <button className="button primary" disabled={!text.trim()}>Klaar!</button>
    </form>
  );
}

function Gallery({ entries, view, onSlide, footer }: { entries: EntryView[]; view: View; onSlide?: (e: EntryView) => void; footer: (e: EntryView) => React.ReactNode }) {
  const [index, setIndex] = useState(0);
  const [original, setOriginal] = useState(false);
  const track = useRef<HTMLDivElement>(null);
  const entry = entries[index] ?? entries[0];
  if (!entry) return null;
  const onScroll = () => {
    const el = track.current!;
    const i = Math.max(0, Math.min(entries.length - 1, Math.round(el.scrollLeft / el.clientWidth)));
    if (i !== index) { setIndex(i); onSlide?.(entries[i]!); }
  };
  const go = (i: number) => track.current?.scrollTo({ left: i * track.current.clientWidth, behavior: "smooth" });
  return (
    <div className="gallery">
      <div className="track" ref={track} onScroll={onScroll}>
        {entries.map((e) => <div className="slide" key={e.id}><Img src={e.url} alt={e.prompt} /></div>)}
      </div>
      {original && <Img className="original" src={view.photo!} alt="De originele foto" />}
      <button className="button small compare" onClick={() => setOriginal(!original)}>{original ? "Terug" : "Origineel"}</button>
      <div className="caption">
        <div className="dots">
          <button aria-label="Vorige" disabled={index === 0} onClick={() => go(index - 1)}>‹</button>
          <span>{index + 1} van {entries.length}</span>
          <button aria-label="Volgende" disabled={index === entries.length - 1} onClick={() => go(index + 1)}>›</button>
        </div>
        <p className="quote">“{entry.prompt}”</p>
        {footer(entry)}
      </div>
    </div>
  );
}

function JudgingView({ game, view }: { game: GameClient; view: View }) {
  const [sure, setSure] = useState<string | null>(null);
  const isJudge = view.judgeId === view.meId;
  return (
    <Gallery
      entries={view.entries}
      view={view}
      onSlide={isJudge ? (e) => { setSure(null); game.send({ t: "view", id: e.id }); } : undefined}
      footer={(e) =>
        isJudge ? (
          <button className="button primary" onClick={() => (sure === e.id ? game.send({ t: "pick", id: e.id }) : setSure(e.id))}>
            {sure === e.id ? "Zeker? Tik nog eens" : "🏆 Deze wint!"}
          </button>
        ) : (
          e.id === view.mine?.id
            ? <p className="own">🤫 Deze is van jou</p>
            : <button className={`button like ${e.liked ? "on" : ""}`} aria-pressed={e.liked} onClick={(ev) => { if (!e.liked) burst(ev.currentTarget, ["❤️", "💖"], 14, 0.9); game.send({ t: "like", id: e.id, on: !e.liked }); }}>{e.liked ? "❤️ Leuk!" : "🤍 Leuk?"}</button>
        )
      }
    />
  );
}

function Result({ game, view }: { game: GameClient; view: View }) {
  const winner = view.entries.find((e) => e.id === view.winner);
  if (!winner) return null;
  const won = winner.playerId === view.meId;
  return (
    <div className="stack">
      {won && <Celebrate />}
      <h2>{won ? "Jij wint! 🏆" : `${nameOf(view, winner.playerId)} wint! 🏆`}</h2>
      <Img className="photo" src={winner.url} alt={winner.prompt} />
      <p className="quote">“{winner.prompt}”</p>
      <Continue game={game} view={view} />
    </div>
  );
}

/** Between turns: everyone taps to go on, or votes to stop an infinite game. */
function Continue({ game, view }: { game: GameClient; view: View }) {
  const vote = (kind: "ready" | "stop") => game.send({ t: "vote", kind, turn: view.turn, phase: view.phase });
  return (
    <>
      {view.votes.ready && (
        <button className="button primary" disabled={view.votes.ready.mine} onClick={() => vote("ready")}>
          {view.votes.ready.mine ? "Wachten op de rest" : "Verder"} {view.votes.ready.count}/{view.votes.ready.needed} 👍
        </button>
      )}
      {view.votes.stop && (
        <button className="button small quiet" disabled={view.votes.stop.mine} onClick={() => vote("stop")}>
          🏁 Stoppen {view.votes.stop.count}/{view.votes.stop.needed}
        </button>
      )}
    </>
  );
}

function Standings({ game, view }: { game: GameClient; view: View }) {
  return (
    <div className="stack">
      <h2>Tussenstand</h2>
      <Ranking view={view} />
      <Continue game={game} view={view} />
    </div>
  );
}

function Final({ view }: { view: View }) {
  const list = ranking(view.players);
  const mine = list.find((r) => r.player.id === view.meId);
  const scored = !!list[0]?.player.score;
  return (
    <div className="stack">
      {scored && mine?.rank === 1 && <Celebrate />}
      <h2>{!scored ? "Niemand heeft punten" : mine?.rank === 1 ? "Jij hebt gewonnen!" : `Je bent ${mine?.rank}e geworden`}</h2>
      <Ranking view={view} />
      {view.favourites.length > 0 && <h3>❤️ Publieksprijs</h3>}
      {view.favourites.map((h) => (
        <figure key={h.url}>
          <img className="photo" src={h.url} alt={h.prompt} />
          <figcaption>“{h.prompt}” <b>{nameOf(view, h.playerId)}</b> ❤️ {h.likes}</figcaption>
        </figure>
      ))}
      {view.highlights.length > 0 && <h3>De winnende foto's</h3>}
      {view.highlights.map((h) => (
        <figure key={h.url}>
          <img className="photo" src={h.url} alt={h.prompt} loading="lazy" />
          <figcaption>“{h.prompt}” <b>{nameOf(view, h.playerId)}</b></figcaption>
        </figure>
      ))}
    </div>
  );
}
