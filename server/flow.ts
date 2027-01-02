// Keeps the game moving without anyone touching the laptop: presence, votes and timers.
import * as G from "./game.ts";
import type { VoteKind, VoteView } from "../shared/types.ts";

// FAST=20 makes all waiting times 20 times shorter, for tests.
const speed = Number(process.env.FAST) || 1;
/** Phones lock themselves while people think, so someone only counts as gone after this. */
const AWAY_MS = 60_000 / speed;
/** After this the others may vote to stop waiting. */
const SKIP_AFTER_MS = 60_000 / speed;
/** The result moves on by itself, also when not everyone taps. */
const RESULT_MS = 40_000 / speed;
const STANDINGS_MS = 20_000 / speed;
/** Phones send what is typed when the time is up; this lets it arrive. */
const GRACE_MS = 3000;
/** After a failed image there is always this much time for another try. */
const RETRY_MS = 45_000 / speed;

export class Flow {
  /** No image can be made now, so waiting for one may take forever. */
  stuck = false;
  private left = new Map<string, number>();
  private booted = Date.now();
  private empty = true;
  private key = "";
  private since = Date.now();
  /** When the time to write is up, or null without a timer. */
  private deadline: number | null = null;
  /** More time for players whose image failed. */
  private extra = new Map<string, number>();
  private votes: Record<VoteKind, Set<string>> = { ready: new Set(), skip: new Set(), stop: new Set() };

  constructor(private connected: Set<string>) {}

  /** Call after every connect and disconnect. */
  connectionsChanged(g: G.Game) {
    // Back after everyone was gone, for example a Wi-Fi failure: the rest gets time to return too.
    if (this.empty && this.connected.size) {
      this.booted = Date.now();
      this.left.clear();
      this.startClock(g);
    }
    this.empty = !this.connected.size;
    for (const p of g.players) {
      if (this.connected.has(p.id)) this.left.delete(p.id);
      else if (!this.left.has(p.id)) this.left.set(p.id, Date.now());
    }
  }

  /** Connected, or only just gone. */
  present(g: G.Game): Set<string> {
    const now = Date.now();
    return new Set(
      G.active(g).filter((p) => this.connected.has(p.id) || now - (this.left.get(p.id) ?? this.booted) < AWAY_MS).map((p) => p.id),
    );
  }

  private limit(g: G.Game) {
    return g.phase === "prompting" && g.promptSeconds ? (g.promptSeconds * 1000) / speed : null;
  }

  private startClock(g: G.Game) {
    const limit = this.limit(g);
    this.deadline = limit && Date.now() + limit;
    this.extra.clear();
  }

  /** Milliseconds this player has left to write, or the general time for the big screen. */
  timeLeft(g: G.Game, playerId: string | null): number | null {
    this.sync(g);
    if (this.deadline === null) return null;
    return Math.max(0, Math.max(this.deadline, this.extra.get(playerId ?? "") ?? 0) - Date.now());
  }

  /** Call when an image failed. */
  retry(playerId: string) {
    this.extra.set(playerId, Date.now() + RETRY_MS);
  }

  /** Players whose time is up without an image to show for it. */
  late(g: G.Game): Set<string> {
    this.sync(g);
    const turn = G.currentTurn(g);
    if (!turn || this.deadline === null) return new Set();
    return new Set(turn.participants.filter((id) => {
      const status = turn.entries.find((e) => e.playerId === id)?.status;
      return (!status || status === "failed") && Date.now() > Math.max(this.deadline!, this.extra.get(id) ?? 0) + GRACE_MS;
    }));
  }

  /** Everyone the game still waits for when it needs them. */
  counting(g: G.Game): Set<string> {
    const late = this.late(g);
    return new Set([...this.present(g)].filter((id) => !late.has(id)));
  }

  private sync(g: G.Game) {
    const key = `${g.id}/${g.phase}/${g.turns.length}`;
    if (key === this.key) return;
    this.key = key;
    this.since = Date.now();
    for (const set of Object.values(this.votes)) set.clear();
    this.startClock(g);
  }

  /** Players who may cast this vote now, or null when it is not open. */
  private voters(g: G.Game, kind: VoteKind): string[] | null {
    const here = G.active(g).map((p) => p.id).filter((id) => this.connected.has(id));
    const pausing = g.phase === "result" || g.phase === "standings";
    if (kind === "ready") return pausing ? here : null;
    if (kind === "stop") return pausing && g.rounds === null ? here : null;
    const slow = G.waitingFor(g, this.counting(g));
    // With a timer everyone may use all of it, unless nothing works.
    if (Date.now() - this.since < (this.stuck || G.allFailed(g, slow) ? SKIP_AFTER_MS : Math.max(SKIP_AFTER_MS, this.limit(g) ?? 0))) return null;
    if (!slow.length || (g.phase === "prompting" && !G.hasResult(g) && !G.allFailed(g, slow) && !this.stuck)) return null;
    return here.filter((id) => !slow.includes(id));
  }

  view(g: G.Game, kind: VoteKind, playerId: string | null): VoteView | null {
    this.sync(g);
    const voters = this.voters(g, kind);
    if (!voters?.length || (playerId && !voters.includes(playerId))) return null;
    const count = voters.filter((id) => this.votes[kind].has(id)).length;
    const needed = kind === "ready" ? voters.length : Math.floor(voters.length / 2) + 1;
    return { count, needed, mine: !!playerId && this.votes[kind].has(playerId), waiting: kind === "ready" ? voters.filter((id) => !this.votes.ready.has(id)) : [] };
  }

  vote(g: G.Game, kind: VoteKind, playerId: string) {
    this.sync(g);
    if (this.voters(g, kind)?.includes(playerId)) this.votes[kind].add(playerId);
  }

  /** Moves the game on when it can. Returns what happened, or null. */
  step(g: G.Game): string | null {
    this.sync(g);
    // Nobody around, for example when the Wi-Fi drops: wait for them.
    if (![...this.connected].some((id) => G.active(g).some((p) => p.id === id))) return null;
    const present = this.present(g);
    const passed = (kind: VoteKind) => {
      const v = this.view(g, kind, null);
      return !!v && v.count >= v.needed;
    };
    if (passed("stop")) return G.stop(g), "voted_stop";
    const pause = g.phase === "result" ? RESULT_MS : g.phase === "standings" ? STANDINGS_MS : null;
    if (pause && (passed("ready") || Date.now() - this.since > pause)) return G.next(g, present), "next";
    if (passed("skip")) return G.stopWaiting(g, present), "voted_skip";
    // The judge was already gone when this phase began: time to pick up the phone, and for the others to like.
    if ((g.phase === "photo" || g.phase === "judging") && Date.now() - this.since < AWAY_MS) return null;
    const counting = this.counting(g);
    if (counting.size < present.size && !G.hasResult(g)) {
      if (G.waitingFor(g, counting).length) return null;
      // Nobody made anything: play the same photo again instead of ending the turn.
      this.startClock(g);
      return "more_time";
    }
    return G.settle(g, counting) ? "player_away" : null;
  }
}
