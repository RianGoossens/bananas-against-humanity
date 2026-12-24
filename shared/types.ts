/** A judge and someone to judge. */
export const MIN_PLAYERS = 2;

export type Phase = "lobby" | "photo" | "prompting" | "judging" | "result" | "standings" | "final";
export type EntryStatus = "making" | "done" | "failed";

export interface PlayerView {
  id: string;
  name: string;
  avatar: string | null;
  /** Clip of the announcer saying this name, once it is ready. */
  voice: string | null;
  score: number;
  connected: boolean;
}

export type AccountView = Pick<PlayerView, "id" | "name" | "avatar">;

export interface EntryView {
  id: string;
  url: string;
  prompt: string;
  /** Whether this client liked it. */
  liked: boolean;
  /** Maker and like count: only present once the judge has chosen. */
  playerId?: string;
  likes?: number;
}

/** ready: go to the next turn. skip: stop waiting for someone. stop: end an infinite game. */
export type VoteKind = "ready" | "skip" | "stop";
export interface VoteView {
  count: number;
  needed: number;
  mine: boolean;
}

export interface Highlight {
  photo: string;
  url: string;
  prompt: string;
  playerId: string;
  likes: number;
}

/** Everything one client may see. Built per client by the server. */
export interface View {
  gameId: string;
  meId: string | null;
  host: boolean;
  phase: Phase;
  rounds: number | null;
  round: number;
  turn: number;
  judgeId: string | null;
  players: PlayerView[];
  photo: string | null;
  progress: { playerId: string; status: EntryStatus | "writing" }[];
  mine: { id: string; status: EntryStatus; prompt: string; url: string | null; error: string | null } | null;
  entries: EntryView[];
  /** Entry the judge is looking at; the big screen follows. */
  viewing: string | null;
  winner: string | null;
  highlights: Highlight[];
  /** Most liked of the whole game, several when tied. Only at the end. */
  favourites: Highlight[];
  /** Open votes. For a phone: only those it may take part in. */
  votes: Record<VoteKind, VoteView | null>;
  /** Who the game is waiting for. */
  waitingFor: string[];
  warning: string | null;
  joinUrls: string[];
  /** For phones that have not joined: people who played before. */
  accounts: AccountView[];
  /** The account this phone used last time. */
  knownId: string | null;
}

export type ClientMessage =
  | { t: "hello"; token: string | null; host: boolean }
  | { t: "join"; name: string; token: string | null }
  | { t: "rejoin"; id: string }
  | { t: "prompt"; text: string; turn: number }
  | { t: "view"; id: string | null }
  | { t: "pick"; id: string }
  | { t: "like"; id: string; on: boolean }
  | { t: "vote"; kind: VoteKind; turn: number; phase: Phase }
  | { t: "next"; turn: number; phase: Phase }
  | { t: "start"; rounds: number | null }
  | { t: "skip"; turn: number }
  | { t: "force"; turn: number }
  | { t: "stop" }
  | { t: "remove"; id: string }
  | { t: "newGame" }
  | { t: "ping" };

export type ServerMessage =
  | { t: "state"; view: View }
  | { t: "welcome"; token: string }
  | { t: "error"; msg: string }
  | { t: "pong" };

export interface Ranked {
  rank: number;
  player: PlayerView;
}

/** Competition ranking: ties share a rank (1, 1, 3). */
export function ranking(players: PlayerView[]): Ranked[] {
  return [...players]
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .map((player) => ({ rank: 1 + players.filter((p) => p.score > player.score).length, player }));
}
