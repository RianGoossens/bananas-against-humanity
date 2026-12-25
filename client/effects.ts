// When to show which particles on the big screen.
import { useEffect, useRef } from "react";
import type { View } from "../shared/types.ts";
import { burst, cannons, firework, floatUp, snow } from "./particles.ts";
import { PRIZE_AT } from "./sounds.ts";

const avatarOf = (id: string | null | undefined) => (id ? document.querySelector(`[data-player="${id}"]:not(:is(.cursor, .bubbles) *)`) : null);

export function useEffects(view: View | null) {
  const last = useRef<View | null>(null);
  useEffect(() => snow(), []);

  useEffect(() => {
    const old = last.current;
    last.current = view;
    if (!old || !view || old.gameId !== view.gameId) return;
    for (const p of view.players) if (!old.players.some((o) => o.id === p.id)) burst(avatarOf(p.id), ["🍌", "🎄", "⭐"], 12, 0.8);
    if (old.phase === "lobby" && view.phase !== "lobby") {
      cannons(70);
      burst({ x: innerWidth / 2, y: innerHeight / 2 }, ["🍌"], 40, 2);
    }
    for (const p of view.progress) {
      const status = old.progress.find((o) => o.playerId === p.playerId)?.status;
      if (status === "making" && p.status === "done") burst(avatarOf(p.playerId), ["✨", "🍌", "⭐"], 14);
      if (status === "making" && p.status === "failed") burst(avatarOf(p.playerId), ["💨", "🙈"], 8, 0.6);
    }
    if (old.phase === "prompting" && view.phase === "judging") burst({ x: innerWidth / 2, y: innerHeight / 2 }, ["✨", "⭐"], 36, 2);
  }, [view]);

  const phase = view?.phase;
  const key = view && `${view.gameId}/${view.turn}/${view.phase}`;
  const prize = !!view?.favourites.length;
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (seconds: number, run: () => void) => timers.push(setTimeout(run, seconds * 1000));
    if (phase === "result") {
      at(0.55, () => cannons());
      at(1.1, () => burst(document.querySelector(".maker .avatar"), ["🏆", "⭐", "🍌"], 18));
    }
    if (phase === "standings") at(2.3, () => { cannons(50); burst(document.querySelector(".ranking .first .avatar"), ["👑", "⭐"], 18); });
    if (phase === "final") {
      // Same timing as the podium animation and its sounds.
      at(1, () => burst(document.querySelector(".step-3 .winners"), ["🥉", "⭐"], 16));
      at(4.6, () => burst(document.querySelector(".step-2 .winners"), ["🥈", "⭐"], 20));
      at(8.1, () => { cannons(150); burst(document.querySelector(".step-1 .winners"), ["🥇", "👑", "🍌"], 30, 1.4); });
      for (let i = 0; i < 8; i++) at(8.8 + i * 0.45, firework);
      if (prize) for (let i = 0; i < 4; i++) at(PRIZE_AT + 0.2 + i * 1.4, () => floatUp("❤️"));
    }
    return () => timers.forEach(clearTimeout);
  }, [key, prize]);
}
