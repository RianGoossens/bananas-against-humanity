import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import { MIN_PLAYERS, ranking, type ClientMessage, type View } from "../shared/types.ts";
import { useEffects } from "./effects.ts";
import { useGame } from "./net.ts";
import { PRIZE_AT, useSounds } from "./sounds.ts";
import { Doodles } from "./toys.tsx";
import { Avatar, Countdown, Loader, nameOf, names, playerOf, points, Progress, Ranking, Stragglers } from "./ui.tsx";

type Send = (m: ClientMessage) => void;
type Sound = ReturnType<typeof useSounds>;

export function Screen() {
  const { view, online, error, mutes, toys, send } = useGame(true);
  const [urlIndex, setUrlIndex] = useState(0);
  const sound = useSounds(view, mutes);
  // Two open tabs would both talk, so the last one with sound keeps it.
  useEffect(() => { if (sound.on && online) send({ t: "sound" }); }, [sound.on, online, send]);
  useStayAwake();
  useEffects(view);
  if (!view) return <div className="screen"><Loader>Verbinden…</Loader></div>;
  const url = view.joinUrls[urlIndex % Math.max(1, view.joinUrls.length)] ?? "";
  return (
    <div className={`screen phase-${view.phase}`}>
      {view.phase === "lobby"
        ? <Lobby view={view} send={send} sound={sound} url={url} onOtherUrl={() => setUrlIndex(urlIndex + 1)} />
        : <Game view={view} send={send} sound={sound} url={url} />}
      <Doodles view={view} toys={toys} read={sound.read} />
      {view.warning && <div className="toast">{view.warning}</div>}
      {!online && <div className="toast">Verbinding met het spel kwijt. Draait het programma nog?</div>}
      {error && <div className="toast" role="alert">{error}</div>}
    </div>
  );
}

/** Keeps the laptop screen on while the game is open. */
function useStayAwake() {
  useEffect(() => {
    const ask = () => { if (document.visibilityState === "visible") navigator.wakeLock?.request("screen").catch(() => {}); };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => document.removeEventListener("visibilitychange", ask);
  }, []);
}

function Qr({ url }: { url: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (url) QRCode.toDataURL(url, { margin: 1, width: 640, color: { dark: "#10241c", light: "#fff6dc" } }).then(setSrc);
  }, [url]);
  return src ? <img className="qr" src={src} alt={`QR-code naar ${url}`} /> : null;
}

const shortUrl = (url: string) => url.replace(/^https?:\/\//, "");

function Lobby({ view, send, sound, url, onOtherUrl }: { view: View; send: Send; sound: Sound; url: string; onOtherUrl: () => void }) {
  const { rounds } = view;
  const setRounds = (rounds: number | null) => send({ t: "rounds", rounds });
  // They can choose during the game too, so this never blocks the start.
  const chain = view.mode === "chain";
  const needed = chain ? 1 : rounds;
  const short = view.players.filter((p) => p.photos < (needed ?? 1));
  const missing = MIN_PLAYERS - view.players.length;
  return (
    <div className="lobby">
      <section className="invite">
        <h1 className="logo">Bananen<br />tegen de<br />Mensheid</h1>
        {url ? (
          <>
            <Qr url={`${url}/speel`} />
            <p><span className="scan">Scan mij!</span><br /><b className="url">{shortUrl(url)}</b></p>
            {view.joinUrls.length > 1 && <button className="link" onClick={onOtherUrl}>Lukt het niet? Ander adres</button>}
          </>
        ) : <p>Geen netwerk gevonden. Verbind de laptop met de wifi.</p>}
      </section>
      <section className="crowd">
        <h2>{view.players.length ? `${view.players.length} ${view.players.length === 1 ? "speler doet" : "spelers doen"} mee` : "Wie doet er mee?"}</h2>
        <ul className={`people ${view.players.length > 10 ? "many" : ""}`}>
          {view.players.map((p) => (
            <li key={p.id}>
              <Avatar player={p} />
              {p.name}
              <small className={short.includes(p) ? "" : "enough"}>📷 {p.photos}{needed !== null && `/${needed}`}</small>
              <button className="remove" aria-label={`${p.name} verwijderen`} onClick={() => send({ t: "remove", id: p.id })}>×</button>
            </li>
          ))}
        </ul>
        {short.length > 0 && <p className="short">📷 Nog {chain ? "een foto" : "foto's"} kiezen op je telefoon: <b>{names(short.map((p) => p.name))}</b></p>}
        {chain && <p className="mode-hint">{rounds === 1 ? "🔗 Kies minstens 2 rondes voor een ketting" : "🔗 De winnende foto komt de volgende ronde terug"}</p>}
        <div className="setup">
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
          <button className="button primary" disabled={missing > 0} onClick={() => { document.documentElement.requestFullscreen?.().catch(() => {}); send({ t: "start", rounds }); }}>
            {missing > 0 ? `Nog ${missing} ${missing === 1 ? "speler" : "spelers"} nodig` : short.length ? "Toch starten" : "Start!"}
          </button>
          {!sound.on && <button className="button small quiet" onClick={sound.toggle}>🔊 Geluid aan</button>}
        </div>
      </section>
    </div>
  );
}

function Game({ view, send, sound, url }: { view: View; send: Send; sound: Sound; url: string }) {
  const judge = nameOf(view, view.judgeId);
  return (
    <>
      {view.phase !== "final" && (
        <header>
          <span className="logo">Bananen tegen de Mensheid</span>
          <span>Ronde {view.round}{view.rounds ? ` van ${view.rounds}` : ""}</span>
          <span className="grow">Meedoen? <b>{shortUrl(url)}</b></span>
          <Menu view={view} send={send} sound={sound} />
        </header>
      )}
      {view.phase === "photo" && (
        <div className="center">
          <div className="big-avatar"><Avatar player={playerOf(view, view.judgeId)} /></div>
          <h1>{judge} kiest een foto</h1>
          <Scores view={view} />
        </div>
      )}
      {view.phase === "prompting" && (
        <div className="prompting">
          <img src={view.photo!} alt="De foto van de jury" />
          <aside>
            <h1>Verzin iets geks!</h1>
            <p className="owner"><Avatar player={playerOf(view, view.judgeId)} /><span><b>{judge}</b> is de jury</span></p>
            {view.progress.some((p) => p.status === "writing" || p.status === "failed") && <Countdown view={view} />}
            <Progress view={view} />
            {view.progress.some((p) => p.status === "done") && (
              <button className="button small quiet" onClick={() => send({ t: "force", turn: view.turn })}>Niet meer wachten</button>
            )}
          </aside>
        </div>
      )}
      {(view.phase === "judging" || view.phase === "result") && <Wall key={`${view.turn}-${view.phase}`} view={view} send={send} />}
      {view.phase === "standings" && (
        <div className="standings">
          <h1>Tussenstand</h1>
          <Ranking view={view} columns={Math.ceil(view.players.length / 8)} />
          <NextButton view={view} send={send} />
        </div>
      )}
      {view.phase === "final" && <Final view={view} send={send} />}
    </>
  );
}

function Menu({ view, send, sound }: { view: View; send: Send; sound: Sound }) {
  const [open, setOpen] = useState(false);
  const act = (question: string, m: ClientMessage) => {
    if (confirm(question)) { send(m); setOpen(false); }
  };
  return (
    <div className="menu">
      <button className="button small quiet" aria-expanded={open} onClick={() => setOpen(!open)}>Menu</button>
      {open && (
        <div className="panel">
          <button onClick={() => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()); setOpen(false); }}>Volledig scherm</button>
          <button onClick={sound.toggle}>{sound.on ? "Geluid uitzetten" : "Geluid aanzetten"}</button>
          <button onClick={() => act("Deze beurt overslaan? Niemand krijgt dan punten.", { t: "skip", turn: view.turn })}>Beurt overslaan</button>
          <button onClick={() => act("Stoppen en de uitslag tonen?", { t: "stop" })}>Stoppen en uitslag tonen</button>
          <hr />
          {view.players.map((p) => (
            <button key={p.id} onClick={() => act(`${p.name} uit het spel halen?`, { t: "remove", id: p.id })}>{p.name} verwijderen</button>
          ))}
        </div>
      )}
    </div>
  );
}

function Scores({ view }: { view: View }) {
  return (
    <ul className="scores">
      {ranking(view.players).map(({ player }) => (
        <li key={player.id}><Avatar player={player} /><span>{player.name}</span><b>{player.score}</b></li>
      ))}
    </ul>
  );
}

/** The column count that shows the images largest on a wide screen. */
function bestColumns(count: number, ratio: number) {
  const height = (cols: number) => Math.min(2.3 / cols / ratio, 1 / Math.ceil(count / cols));
  let best = 1;
  for (let c = 2; c <= count; c++) if (height(c) > height(best)) best = c;
  return best;
}

function NextButton({ view, send }: { view: View; send: Send }) {
  const { ready } = view.votes;
  return (
    <>
      <Stragglers view={view} max={5} />
      <button className="button primary" onClick={() => send({ t: "next", turn: view.turn, phase: view.phase })}>Verder{ready && ` ${ready.count}/${ready.needed} 👍`}</button>
    </>
  );
}

/** All results: a grid, or one image fullscreen. Follows the judge while judging. */
function Wall({ view, send }: { view: View; send: Send }) {
  const result = view.phase === "result";
  const [local, setLocal] = useState<string | null>(result ? view.winner : null);
  const shown = result ? local : view.viewing;
  const show = (id: string | null) => (result ? setLocal(id) : send({ t: "view", id }));
  const index = view.entries.findIndex((e) => e.id === shown);
  const entry = view.entries[index];
  const [ratio, setRatio] = useState(4 / 3);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const n = view.entries.length;
      if (e.key === "ArrowRight") show(view.entries[(index + 1) % n]!.id);
      else if (e.key === "ArrowLeft") show(view.entries[(Math.max(index, 0) - 1 + n) % n]!.id);
      else if (e.key === "Escape") show(null);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // After the winner has had its moment, show everything with names and likes.
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setLocal(null), 10_000);
    return () => clearTimeout(timer);
  }, [result]);

  const nextButton = result && <NextButton view={view} send={send} />;
  if (!entry) {
    const cols = bestColumns(view.entries.length, ratio);
    return (
      <div className="wall">
        <div className="wall-head">
          <h1>{result ? "Alle foto's" : `${nameOf(view, view.judgeId)} kiest de winnaar`}</h1>
          {nextButton}
        </div>
        <div className="grid" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${Math.ceil(view.entries.length / cols)}, 1fr)` }}>
          {view.entries.map((e, i) => (
            <button key={e.id} className={e.id === view.winner ? "won" : ""} style={{ animationDelay: `${i * 0.15}s` }} onClick={() => show(e.id)}>
              <img src={e.url} alt="" onLoad={(ev) => setRatio(ev.currentTarget.naturalWidth / ev.currentTarget.naturalHeight)} />
              {result && <span><b>{nameOf(view, e.playerId)}</b></span>}
              {!!e.likes && <em className="hearts">❤️ {e.likes}</em>}
            </button>
          ))}
        </div>
      </div>
    );
  }
  const won = entry.id === view.winner;
  return (
    <div className={`spotlight ${won ? "won" : ""}`}>
      <div className="stage">
        <img key={entry.id} src={entry.url} alt="Een resultaat" />
        <figure className="before"><img src={view.photo!} alt="" /><figcaption>{view.continued ? "Vorige" : "Origineel"}</figcaption></figure>
      </div>
      <footer>
        {result && <div className="maker"><Avatar player={playerOf(view, entry.playerId)} /><b>{nameOf(view, entry.playerId)}{won ? " wint!" : ""}</b></div>}
        {!!entry.likes && <em className="hearts">❤️ {entry.likes}</em>}
        <button className="button small quiet grow" onClick={() => show(null)}>Alle foto's</button>
        {nextButton}
      </footer>
    </div>
  );
}

const SLIDE_MS = 6000;

/** The list in random order, not starting with the one that was just shown. */
function shuffled<T>(list: T[], last?: T) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  if (out.length > 1 && out[0] === last) out.push(out.shift()!);
  return out;
}

/** Every result of the game, over and over. Each comes by once before any is repeated. */
function Slideshow({ view, children }: { view: View; children: React.ReactNode }) {
  // Nothing changes any more after the end, so the list from the start stays good.
  const [{ order, index }, setState] = useState(() => ({ order: shuffled(view.slides), index: 0 }));
  useEffect(() => {
    const timer = setInterval(() => setState((s) => (s.index + 1 < s.order.length ? { ...s, index: s.index + 1 } : { order: shuffled(s.order, s.order[s.index]), index: 0 })), SLIDE_MS);
    return () => clearInterval(timer);
  }, []);
  const slide = order[index]!;
  const next = order[index + 1];
  return (
    <div className="spotlight slides">
      <div className="stage">
        <img key={slide.url} src={slide.url} alt="Een resultaat" />
        {next && <link rel="preload" as="image" href={next.url} />}
        <figure className="before"><img src={slide.photo} alt="" /><figcaption>{slide.continued ? "Vorige" : "Origineel"}</figcaption></figure>
      </div>
      <footer>
        <div className="maker" key={slide.url}><Avatar player={playerOf(view, slide.playerId)} /><b>{slide.name}</b></div>
        {slide.likes > 0 && <em className="hearts">❤️ {slide.likes}</em>}
        <span className="grow" />
        {children}
      </footer>
    </div>
  );
}

function Final({ view, send }: { view: View; send: Send }) {
  const list = ranking(view.players);
  const onPodium = list.filter((r) => r.rank <= 3 && r.player.score > 0);
  const rest = list.filter((r) => !onPodium.includes(r));
  const hasPrize = view.audience.length > 0;
  const hasSlides = view.slides.length > 0;
  // Podium, audience prize, then the slideshow until someone starts a new game.
  const [show, setShow] = useState<"podium" | "prize" | "slides">("podium");
  const first = useRef(true);
  const afterPrize = hasSlides ? "slides" : "podium";
  useEffect(() => {
    const [next, seconds] = show === "prize" ? [afterPrize, 14] as const
      : show === "podium" && first.current && hasPrize ? ["prize", PRIZE_AT] as const
      : show === "podium" && hasSlides ? ["slides", first.current ? 20 : 30] as const
      : [null, 0] as const;
    if (!next) return;
    const timer = setTimeout(() => { first.current = false; setShow(next); }, seconds * 1000);
    return () => clearTimeout(timer);
  }, [show, hasPrize, hasSlides]);
  const open = (what: typeof show) => { first.current = false; setShow(what); };
  const again = <button className="button small quiet again" onClick={() => send({ t: "newGame" })}>Nog een keer!</button>;
  return (
    <div className="final">
      <h1>{onPodium.length ? "De uitslag" : "Niemand heeft punten"}</h1>
      <div className="podium">
        {[2, 1, 3].map((rank) => {
          const winners = onPodium.filter((r) => r.rank === rank);
          return winners.length > 0 && (
            <div key={rank} className={`step step-${rank}`}>
              <div className={`winners ${["", "", "two"][winners.length] ?? "many"}`}>
                {winners.map(({ player }) => <div key={player.id}><Avatar player={player} /><b>{player.name}</b></div>)}
              </div>
              <div className="block"><strong>{rank}</strong><span>{points(winners[0]!.player.score)}</span></div>
            </div>
          );
        })}
      </div>
      {rest.length > 0 && (
        <ol className="scores rest">
          {rest.map(({ rank, player }) => (
            <li key={player.id}><i>{rank}</i><Avatar player={player} /><span>{player.name}</span><b>{player.score}</b></li>
          ))}
        </ol>
      )}
      {view.highlights.length > 0 && (
        <div className="reel">
          {view.highlights.map((h) => (
            <figure key={h.url}><img src={h.url} alt="" /><figcaption><b>{nameOf(view, h.playerId)}</b></figcaption></figure>
          ))}
        </div>
      )}
      {show === "prize" && (
        <div className="prize" onClick={() => open(afterPrize)}>
          <h1>❤️ Publieksprijs</h1>
          <div className="prize-photos">
            {view.audience.map((w) => (
              <figure key={w.playerId}>
                <div className={view.audience.length > 1 ? "stacked" : ""}>
                  {w.photos.map((p) => <span key={p.url} className="liked"><img src={p.url} alt="" /><em className="hearts">❤️ {p.likes}</em></span>)}
                </div>
                <figcaption><Avatar player={playerOf(view, w.playerId)} /><b>{nameOf(view, w.playerId)}</b><em>❤️ {w.likes}</em></figcaption>
              </figure>
            ))}
          </div>
        </div>
      )}
      {show === "slides" && (
        <Slideshow view={view}>
          <button className="button small quiet" onClick={() => open("podium")}>De uitslag</button>
          {again}
        </Slideshow>
      )}
      <div className="prize-again">
        {hasPrize && <button className="button small quiet" onClick={() => open("prize")}>❤️ Publieksprijs</button>}
        {hasSlides && <button className="button small quiet" onClick={() => open("slides")}>🎞️ Alle foto's</button>}
      </div>
      {again}
    </div>
  );
}
