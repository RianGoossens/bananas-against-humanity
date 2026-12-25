import { useEffect, useState } from "react";
import { ranking, type AccountView, type View } from "../shared/types.ts";
import { cannons } from "./particles.ts";

const COLORS = ["#e4572e", "#2e86ab", "#a23b72", "#f18f01", "#3b8b5a", "#7353ba", "#c8553d", "#00798c"];
export const colorOf = (id: string) => COLORS[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % COLORS.length];

export function Avatar({ player }: { player: (AccountView & { connected: boolean }) | undefined }) {
  if (!player) return null;
  return (
    <span data-player={player.id} className={`avatar ${player.connected ? "" : "away"}`} style={{ background: colorOf(player.id) }}>
      {player.avatar ? <img src={player.avatar} alt="" /> : <i>{[...player.name][0]?.toUpperCase()}</i>}
    </span>
  );
}

export const playerOf = (v: View, id: string | null | undefined) => v.players.find((p) => p.id === id);
export const nameOf = (v: View, id: string | null | undefined) => playerOf(v, id)?.name ?? "Iemand";
export const points = (n: number) => `${n} ${n === 1 ? "punt" : "punten"}`;

/** "An", "An en Bo", "An, Bo en nog 3" */
export function names(list: string[]) {
  if (list.length > 3) return `${list.slice(0, 2).join(", ")} en nog ${list.length - 2}`;
  return list.length < 2 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} en ${list[list.length - 1]}`;
}

/** An image that tries again when the Wi-Fi hiccups. */
export function Img({ src, ...rest }: { src: string } & React.ImgHTMLAttributes<HTMLImageElement>) {
  const [tries, setTries] = useState(0);
  return <img {...rest} src={tries ? `${src}?r=${tries}` : src} onError={() => { if (tries < 20) setTimeout(() => setTries(tries + 1), 1000); }} />;
}

export function Loader({ children }: { children?: React.ReactNode }) {
  return (
    <div className="loader">
      <span className="banana" aria-hidden>🍌</span>
      <p>{children}</p>
    </div>
  );
}

export function Progress({ view }: { view: View }) {
  const label = { writing: "✍️ typt…", making: "🍌 bezig…", done: "✅ klaar!", failed: "✍️ probeert opnieuw" };
  return (
    <ul className="progress">
      {view.progress.map((p) => (
        <li key={p.playerId} className={p.status}>
          <Avatar player={playerOf(view, p.playerId)} />
          <span>
            <b>{nameOf(view, p.playerId)}</b>
            <small>{label[p.status]}</small>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Everyone from first to last. Your own row stands out on a phone. */
export function Ranking({ view, columns = 1 }: { view: View; columns?: number }) {
  const list = ranking(view.players);
  const rows = Math.ceil(list.length / columns);
  return (
    <ol className="ranking" style={{ gridAutoFlow: columns > 1 ? "column" : "row", gridTemplateRows: `repeat(${rows}, auto)`, "--rows": rows } as React.CSSProperties}>
      {list.map(({ rank, player }, i) => (
        <li key={player.id} className={`${player.id === view.meId ? "me" : ""} ${rank === 1 && player.score > 0 ? "first" : ""}`} style={{ animationDelay: `${(list.length - 1 - i) * Math.min(0.25, 2 / list.length)}s` }}>
          <b>{rank}</b><Avatar player={player} /><span>{player.name}</span><em>{points(player.score)}</em>
        </li>
      ))}
    </ol>
  );
}

/** Confetti on this phone, once. */
export function Celebrate() {
  useEffect(() => cannons(60), []);
  return null;
}
