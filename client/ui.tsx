import type { AccountView, View } from "../shared/types.ts";

const COLORS = ["#e4572e", "#2e86ab", "#a23b72", "#f18f01", "#3b8b5a", "#7353ba", "#c8553d", "#00798c"];
const colorOf = (id: string) => COLORS[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % COLORS.length];

export function Avatar({ player }: { player: (AccountView & { connected: boolean }) | undefined }) {
  if (!player) return null;
  return (
    <span className={`avatar ${player.connected ? "" : "away"}`} style={{ background: colorOf(player.id) }}>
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
  return list.length < 2 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} en ${list.at(-1)}`;
}

/** Who the prompting phase is waiting for. */
export const waitingFor = (v: View) => v.progress.filter((p) => p.status !== "done").map((p) => nameOf(v, p.playerId));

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

export function Confetti() {
  return (
    <div className="confetti" aria-hidden>
      {Array.from({ length: 70 }, (_, i) => (
        <i
          key={i}
          style={{
            left: `${(i * 37) % 100}%`,
            background: ["#ffd23f", "#e63946", "#fff6dc", "#5ec48f"][i % 4],
            animationDelay: `${((i * 53) % 100) / 30}s`,
            animationDuration: `${3 + ((i * 29) % 20) / 10}s`,
          }}
        />
      ))}
    </div>
  );
}
