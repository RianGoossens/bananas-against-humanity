import { useEffect, useRef, useState } from "react";
import { ranking, type AccountView, type EntryView, type View } from "../shared/types.ts";
import { AdminPanel, GoOn, isAdmin, LowCredit, NewGame, OUTAGE, StartButton } from "./admin.tsx";
import { cameraBroken, cameraClosed, cameraOpened, takeSelfieLost } from "./camera.ts";
import { burst } from "./particles.ts";
import { toJpeg, uploadImage, useGame, useUploads, type GameClient, type Uploads } from "./net.ts";
import { Toys } from "./toys.tsx";
import { Avatar, Celebrate, Countdown, Img, Loader, nameOf, names, playerOf, points, Progress, Ranking, Stragglers } from "./ui.tsx";

export function Phone() {
  const game = useGame(false);
  const { view, online, error } = game;
  const uploads = useUploads();
  return (
    <div className={`phone ${view?.meId && view.phase === "judging" ? "in-gallery" : ""} ${view && isAdmin(view) ? "leads" : ""}`}>
      {!view ? <Loader>Verbinden…</Loader> : view.meId ? <Playing game={game} view={view} uploads={uploads} /> : <main><Entrance game={game} view={view} /></main>}
      {view && isAdmin(view) && <AdminPanel game={game} view={view} />}
      {view?.meId && view.votes.skip && <SkipVote game={game} view={view} />}
      {view && !online && <div className="toast">Verbinding kwijt. We proberen het opnieuw…</div>}
      {error && <div className="toast" role="alert">{error}</div>}
    </div>
  );
}

function Playing({ game, view, uploads }: { game: GameClient; view: View; uploads: Uploads }) {
  const me = playerOf(view, view.meId)!;
  const judging = view.judgeId === view.meId;
  const judge = nameOf(view, view.judgeId);
  // A short buzz when it is your move (Android only).
  const myMove = view.phase === "prompting" ? !judging && !view.mine : judging && (view.phase === "photo" || view.phase === "judging");
  useEffect(() => { if (myMove) navigator.vibrate?.([80, 60, 80]); }, [myMove, view.phase, view.turn]);
  const collection = <Collection key="photos" game={game} view={view} uploads={uploads} />;
  if (view.phase === "judging") return <JudgingView key={view.turn} game={game} view={view} />;
  return (
    <>
      <header>
        <Avatar player={me} />
        <b>{me?.name}</b>
        {view.phase !== "lobby" && <span className="score">{points(me?.score ?? 0)}</span>}
      </header>
      <main key={`${view.phase}-${view.turn}`}>
        {view.phase === "lobby" && <Lobby game={game} view={view} collection={collection} />}
        {view.phase === "photo" && (judging ? <PhotoPicker game={game} view={view} uploads={uploads} /> : <div className="stack"><Loader>{judge} kiest een foto…</Loader>{collection}<Toys game={game} view={view} /></div>)}
        {view.phase === "prompting" && <Prompting game={game} view={view} collection={collection} />}
        {view.phase === "result" && <Result game={game} view={view} />}
        {view.phase === "standings" && <Standings game={game} view={view} collection={collection} />}
        {view.phase === "final" && <Final game={game} view={view} />}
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

function FileButton({ label, capture, className, multiple, onFiles }: { label: string; capture?: "user" | "environment"; className: string; multiple?: boolean; onFiles: (files: File[]) => void }) {
  return (
    <label className={`button ${className}`}>
      {label}
      <input
        type="file"
        accept="image/*"
        capture={capture}
        multiple={multiple}
        onClick={capture && (() => cameraOpened(capture))}
        // React has no onCancel for inputs.
        ref={(el) => el?.addEventListener("cancel", cameraClosed)}
        onChange={(e) => {
          cameraClosed();
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
    </label>
  );
}

/** For phones that close the page when the camera opens. */
function CameraTip() {
  return <p className="hint">Maak je foto met de camera-app van je telefoon. Kom dan terug en kies hem hier.</p>;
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
  const [step, setStep] = useState<"me" | "list" | "new">(() => (takeSelfieLost() || !view.accounts.length ? "new" : "me"));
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

const NAME_DRAFT = "draft-name";

function JoinForm({ game, onDone }: { game: GameClient; onDone?: () => void }) {
  const me = game.view && playerOf(game.view, game.view.meId);
  // Phones may reload the page while the camera is open.
  const [name, setName] = useState(() => {
    try { return sessionStorage.getItem(NAME_DRAFT) || me?.name || ""; } catch { return me?.name ?? ""; }
  });
  const write = (value: string) => {
    setName(value);
    try { sessionStorage.setItem(NAME_DRAFT, value); } catch {}
  };
  // Leaving the form drops the draft, so it never shows up under another account. A closed page skips this.
  useEffect(() => () => { try { sessionStorage.removeItem(NAME_DRAFT); } catch {} }, []);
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
        <input placeholder="Je naam" value={name} onChange={(e) => write(e.target.value)} autoComplete="given-name" enterKeyHint="done" />
      </label>
      <div className="avatar-pick">
        {preview ? <img src={preview} alt="Jouw profielfoto" /> : <span aria-hidden>🙂</span>}
        <div>
          {!cameraBroken && <FileButton className="small" label="📷 Selfie" capture="user" onFiles={([f]) => choose(f!)} />}
          <FileButton className={cameraBroken ? "small" : "small quiet"} label={cameraBroken ? "🖼️ Foto kiezen" : "🖼️ Kiezen"} onFiles={([f]) => choose(f!)} />
        </div>
      </div>
      {cameraBroken && !photo && <CameraTip />}
      <button className="button primary" disabled={!name.trim()}>{me ? "Klaar!" : "Meedoen!"}</button>
    </form>
  );
}

function Lobby({ game, view, collection }: { game: GameClient; view: View; collection: React.ReactNode }) {
  const [editing, setEditing] = useState(takeSelfieLost);
  if (editing) return <JoinForm game={game} onDone={() => setEditing(false)} />;
  return (
    <div className="stack">
      <h2>Je doet mee!</h2>
      {collection}
      <LowCredit view={view} />
      {isAdmin(view) ? <StartButton view={view} send={game.send} /> : <p className="hint">Nog even wachten op de rest…</p>}
      <ul className="people">
        {view.players.map((p) => <li key={p.id}><Avatar player={p} />{p.name}{p.id === view.adminId && " 👑"}</li>)}
      </ul>
      <Toys game={game} view={view} />
      <button className="button small quiet" onClick={() => setEditing(true)}>Wijzigen</button>
    </div>
  );
}

const photoCount = (n: number) => `${n} ${n === 1 ? "foto" : "foto's"}`;

function Thumbs({ game, view }: { game: GameClient; view: View }) {
  if (!view.photos.length) return null;
  return (
    <ul className="thumbs">
      {view.photos.map((p) => (
        <li key={p.id}>
          <Img src={p.url} alt="Jouw foto" />
          <button aria-label="Foto weghalen" onClick={() => game.send({ t: "removePhoto", id: p.id })}>×</button>
        </li>
      ))}
    </ul>
  );
}

const Sending = ({ uploads }: { uploads: Uploads }) => (
  <>
    {uploads.left > 0 && <p className="hint">🍌 Nog {photoCount(uploads.left)} versturen…</p>}
    {uploads.problem && <p className="problem" role="alert">{uploads.problem}</p>}
  </>
);

/** Choosing photos ahead of time, so nobody has to wait for the judge. */
function Collection({ game, view, uploads }: { game: GameClient; view: View; uploads: Uploads }) {
  const have = view.photos.length;
  const short = view.photosWanted - have;
  const chain = view.mode === "chain";
  // Except in an infinite classic game, enough is enough.
  if (view.phase !== "lobby" && (chain || view.rounds !== null) && short <= 0 && !uploads.left && !uploads.problem) return null;
  return (
    <section className="collection">
      <h3>{short <= 0 ? `✅ ${photoCount(have)} klaar` : have ? `Kies nog ${photoCount(short)}` : `Kies ${chain ? "" : "minstens "}${photoCount(short)}`}</h3>
      {view.phase === "lobby" && !have && <p className="hint">{chain ? "Elke ronde wordt je foto verder veranderd." : "Ben jij de jury? Dan komt er eentje in het spel."}</p>}
      <Thumbs game={game} view={view} />
      <Sending uploads={uploads} />
      {cameraBroken && short > 0 && <CameraTip />}
      {!(chain && (have || uploads.left)) && (
        <>
          <FileButton className={short > 0 ? "primary" : "small quiet"} label={chain ? "🖼️ Foto kiezen" : have ? "🖼️ Meer foto's" : "🖼️ Foto's kiezen"} multiple={!chain} onFiles={uploads.add} />
          {!cameraBroken && <FileButton className="small quiet" label="📷 Foto maken" capture="environment" onFiles={uploads.add} />}
        </>
      )}
    </section>
  );
}

/** For a judge who has no photos ready. The rest of what they choose is kept for later. */
function PhotoPicker({ game, view, uploads }: { game: GameClient; view: View; uploads: Uploads }) {
  const have = view.photos.length;
  const ready = have > 0 && !uploads.left;
  const chain = view.mode === "chain";
  return (
    <div className="stack">
      <h2>Jij bent de jury!</h2>
      <p className="lead">{have > 1 ? "Eentje komt nu in het spel." : have ? "Deze komt in het spel." : chain ? "Kies een leuke foto." : "Kies een of meer leuke foto's."}</p>
      {cameraBroken && !have && <CameraTip />}
      <Thumbs game={game} view={view} />
      <Sending uploads={uploads} />
      {ready && <button className="button primary" onClick={() => game.send({ t: "play", turn: view.turn })}>Klaar!</button>}
      {!(chain && (have || uploads.left)) && (
        <div className={have ? "row" : "stack"}>
          <FileButton className={have ? "small quiet" : "primary"} label={have ? "🖼️ Meer" : chain ? "🖼️ Foto kiezen" : "🖼️ Foto's kiezen"} multiple={!chain} onFiles={uploads.add} />
          {!cameraBroken && <FileButton className={have ? "small quiet" : ""} label="📷 Foto maken" capture="environment" onFiles={uploads.add} />}
        </div>
      )}
    </div>
  );
}

function Prompting({ game, view, collection }: { game: GameClient; view: View; collection: React.ReactNode }) {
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
  // When the time is up, whatever is typed goes along. Not a text that just failed: that would keep failing.
  const canSend = joining && (!mine || mine.status === "failed");
  const typed = useRef("");
  typed.current = text.trim() === mine?.prompt ? "" : text.trim();
  useEffect(() => {
    if (!canSend || !view.timeLeft) return;
    const timer = setTimeout(() => { if (typed.current) game.send({ t: "prompt", text: typed.current, turn: view.turn }); }, view.timeLeft);
    return () => clearTimeout(timer);
  }, [view, canSend]);
  const photo = <Img className="photo" src={view.photo!} alt="De foto van de jury" />;
  const broke = view.outage && <p className="problem">{isAdmin(view) ? OUTAGE[view.outage] : "💸 Even pauze: er kunnen geen foto's gemaakt worden. Je opdracht blijft bewaard."}</p>;
  // The key keeps a line going when the screen above it changes.
  const toys = [collection, <Toys key="toys" game={game} view={view} />];

  if (view.judgeId === view.meId)
    return <div className="stack"><h2>Jij bent de jury!</h2>{photo}{broke}<Progress view={view} />{toys}</div>;
  if (!joining) return <div className="stack">{photo}<h2>Straks mag jij ook!</h2>{toys}</div>;
  if (mine?.status === "making")
    return <div className="stack">{broke ?? <Loader>Je foto wordt gemaakt…</Loader>}<p className="quote">“{mine.prompt}”</p>{toys}</div>;
  if (mine?.status === "done")
    return (
      <div className="stack">
        <Img className="photo" src={mine.url!} alt={mine.prompt} />
        <p className="quote">“{mine.prompt}”</p>
        <p className="hint">Nog even wachten op {names(view.waitingFor.map((id) => nameOf(view, id)))}…</p>
        {toys}
      </div>
    );
  if (view.progress.find((p) => p.playerId === view.meId)?.status === "late")
    return <div className="stack">{photo}<h2>⏰ De tijd is om!</h2><p className="hint">Volgende beurt mag je weer.</p>{toys}</div>;
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); game.send({ t: "prompt", text, turn: view.turn }); }}>
      {photo}
      <Countdown view={view} />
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
        {entries.map((e) => <div className="slide" key={e.id}><Img src={e.url} alt="Een resultaat" /></div>)}
      </div>
      {original && <Img className="original" src={view.photo!} alt="De foto van de jury" />}
      <button className="button small compare" onClick={() => setOriginal(!original)}>{original ? "Terug" : view.continued ? "Vorige" : "Origineel"}</button>
      <div className="caption">
        <div className="dots">
          <button aria-label="Vorige" disabled={index === 0} onClick={() => go(index - 1)}>‹</button>
          <span>{index + 1} van {entries.length}</span>
          <button aria-label="Volgende" disabled={index === entries.length - 1} onClick={() => go(index + 1)}>›</button>
        </div>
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
          <Like game={game} view={view} entry={e} />
        )
      }
    />
  );
}

/** Works until the next turn. Counts show once the judge has chosen. */
function Like({ game, view, entry: e }: { game: GameClient; view: View; entry: EntryView }) {
  const count = e.likes ? ` ${e.likes}` : "";
  if (e.id === view.mine?.id || view.judgeId === view.meId) {
    if (view.phase === "judging") return <p className="own">🤫 Deze is van jou</p>;
    return count ? <p className="own">❤️{count}</p> : null;
  }
  return (
    <button
      className={`button like ${e.liked ? "on" : ""}`}
      aria-pressed={e.liked}
      onClick={(ev) => {
        if (!e.liked) burst(ev.currentTarget, ["❤️", "💖"], 14, 0.9);
        game.send({ t: "like", id: e.id, on: !e.liked });
      }}
    >
      {e.liked ? "❤️ Leuk!" : "🤍 Leuk?"}{count}
    </button>
  );
}

function Result({ game, view }: { game: GameClient; view: View }) {
  const winner = view.entries.find((e) => e.id === view.winner);
  if (!winner) return null;
  const won = winner.playerId === view.meId;
  const others = view.entries.filter((e) => e !== winner);
  return (
    <div className="stack">
      {won && <Celebrate />}
      <h2>{won ? "Jij wint! 🏆" : `${nameOf(view, winner.playerId)} wint! 🏆`}</h2>
      <Img className="photo" src={winner.url} alt="De winnende foto" />
      <Like game={game} view={view} entry={winner} />
      {others.length > 0 && <h3>De andere foto's</h3>}
      {others.map((e) => (
        <figure key={e.id}>
          <Img className="photo" src={e.url} alt="" />
          <figcaption><b>{nameOf(view, e.playerId)}</b></figcaption>
          <Like game={game} view={view} entry={e} />
        </figure>
      ))}
      <div className="continue"><Continue game={game} view={view} /></div>
    </div>
  );
}

/** Between turns: everyone taps to go on, or votes to stop an infinite game. */
function Continue({ game, view }: { game: GameClient; view: View }) {
  const vote = (kind: "ready" | "stop") => game.send({ t: "vote", kind, turn: view.turn, phase: view.phase });
  return (
    <>
      <Stragglers view={view} max={6} />
      {view.votes.ready && (
        <button className="button primary" disabled={view.votes.ready.mine} onClick={() => vote("ready")}>
          {view.votes.ready.mine ? "Wachten op de rest" : "Verder"} {view.votes.ready.count}/{view.votes.ready.needed} 👍
        </button>
      )}
      {isAdmin(view) && <GoOn view={view} send={game.send} className="small quiet" />}
      {view.votes.stop && (
        <button className="button small quiet" disabled={view.votes.stop.mine} onClick={() => vote("stop")}>
          🏁 Stoppen {view.votes.stop.count}/{view.votes.stop.needed}
        </button>
      )}
    </>
  );
}

function Standings({ game, view, collection }: { game: GameClient; view: View; collection: React.ReactNode }) {
  return (
    <div className="stack">
      <h2>Tussenstand</h2>
      <Ranking view={view} />
      {collection}
      <Continue game={game} view={view} />
    </div>
  );
}

function Final({ game, view }: { game: GameClient; view: View }) {
  const list = ranking(view.players);
  const mine = list.find((r) => r.player.id === view.meId);
  const scored = !!list[0]?.player.score;
  return (
    <div className="stack">
      {scored && mine?.rank === 1 && <Celebrate />}
      <h2>{!scored ? "Niemand heeft punten" : mine?.rank === 1 ? "Jij hebt gewonnen!" : `Je bent ${mine?.rank}e geworden`}</h2>
      {isAdmin(view) && <NewGame send={game.send} />}
      <Ranking view={view} />
      {view.audience.length > 0 && <h3>❤️ Publieksprijs</h3>}
      {view.audience.map((w) => (
        <figure key={w.playerId}>
          <figcaption><b>{nameOf(view, w.playerId)}</b> ❤️ {w.likes}</figcaption>
          {w.photos.map((p) => <img key={p.url} className="photo" src={p.url} alt="" />)}
        </figure>
      ))}
      {view.highlights.length > 0 && <h3>De winnende foto's</h3>}
      {view.highlights.map((h) => (
        <figure key={h.url}>
          <img className="photo" src={h.url} alt="" loading="lazy" />
          <figcaption><b>{nameOf(view, h.playerId)}</b></figcaption>
        </figure>
      ))}
    </div>
  );
}
