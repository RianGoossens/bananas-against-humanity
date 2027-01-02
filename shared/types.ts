/** A judge and someone to judge. */
export const MIN_PLAYERS = 2;

export type Phase = "lobby" | "photo" | "prompting" | "judging" | "result" | "standings" | "final";
/** classic: a new photo every turn. chain: a judge goes on with the winner of their previous turn. */
export type Mode = "classic" | "chain";
/** Why no image can be made at all: the account is empty, the limit of the key is reached, or the key is refused. */
export type Outage = "credit" | "limit" | "key";
export type EntryStatus = "making" | "done" | "failed";

export interface PlayerView {
  id: string;
  name: string;
  avatar: string | null;
  /** Clip of the announcer saying this name, once it is ready. */
  voice: string | null;
  score: number;
  connected: boolean;
  /** How many photos they still have ready for their turns as judge. */
  photos: number;
  /** May not draw, chat or send emoji. Only the laptop, the leader and the player get to know. */
  silenced: boolean;
}

export type AccountView = Pick<PlayerView, "id" | "name" | "avatar">;

/** Prompts are never sent to others, also not at the end: they give away who made something. */
export interface EntryView {
  id: string;
  url: string;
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
  /** Who has not tapped yet. Only for "ready": the other votes stay anonymous. */
  waiting: string[];
}

export interface Highlight {
  photo: string;
  url: string;
  playerId: string;
}

/** One result in the slideshow at the very end. */
export interface Slide {
  url: string;
  photo: string;
  continued: boolean;
  playerId: string;
  /** Also for someone who left and is no longer in the list of players. */
  name: string;
  likes: number;
}

/** Who got the most likes in the whole game, with their most liked photos, best first. */
export interface AudienceWinner {
  playerId: string;
  likes: number;
  photos: { url: string; likes: number }[];
}

/** Everything one client may see. Built per client by the server. */
export interface View {
  gameId: string;
  meId: string | null;
  host: boolean;
  /** The player who leads the game from their phone. */
  adminId: string | null;
  /** Whether a big screen plays sound. */
  sound: boolean;
  phase: Phase;
  mode: Mode;
  rounds: number | null;
  round: number;
  turn: number;
  judgeId: string | null;
  players: PlayerView[];
  photo: string | null;
  /** The photo won an earlier turn, so it is not the original. */
  continued: boolean;
  /** Your own photos that have not been played yet. */
  photos: { id: string; url: string }[];
  /** How many of those you need: your turns as judge that are left. Infinite game: one. Chain: one, to begin with. */
  photosWanted: number;
  /** late: their time to write is up. */
  progress: { playerId: string; status: EntryStatus | "writing" | "late" }[];
  /** Seconds to write a prompt, or null without a timer. */
  promptSeconds: number | null;
  /** Milliseconds left to write, for this client. */
  timeLeft: number | null;
  mine: { id: string; status: EntryStatus; prompt: string; url: string | null; error: string | null } | null;
  entries: EntryView[];
  /** Entry the judge is looking at; the big screen follows. */
  viewing: string | null;
  winner: string | null;
  highlights: Highlight[];
  /** Winner of the audience prize, several when tied. Only at the end. */
  audience: AudienceWinner[];
  /** Every result of the game, for the big screen. Only at the end. */
  slides: Slide[];
  /** Open votes. For a phone: only those it may take part in. */
  votes: Record<VoteKind, VoteView | null>;
  /** Who the game is waiting for. */
  waitingFor: string[];
  outage: Outage | null;
  /** Dollars left and roughly needed for the rest of the game, when that is too little. Only for the laptop and the leader. */
  lowCredit: { left: number; needed: number } | null;
  joinUrls: string[];
  /** For phones that have not joined: people who played before. */
  accounts: AccountView[];
  /** The account this phone used last time. */
  knownId: string | null;
}

/** When phones may play on the big screen: never while results are being judged or shown. */
export const TOY_PHASES: readonly Phase[] = ["lobby", "photo", "prompting"];
export const FUN = ["🍌", "❤️", "😂", "🎅", "🎉", "🎆"] as const;
export type Fun = (typeof FUN)[number];
/** From 0 to 1 over the width and height of the big screen. */
export type Point = [x: number, y: number];
export const CHAT_LENGTH = 120;
/** Milliseconds between two chat messages of one phone: they are all read aloud. */
export const CHAT_EVERY = 3000;
/** What a waiting player does, passed on to the big screens. Only chat is stored. */
export type ToyMessage =
  | { t: "fun"; playerId: string; emoji: Fun }
  | { t: "draw"; playerId: string; points: Point[]; end: boolean }
  /** `voice`: clip of the message being read, made when it is fetched. */
  | { t: "chat"; playerId: string; id: string; text: string; voice: string | null };

export const REMOTE = ["sound", "podium", "prize", "slides"] as const;
export type Remote = (typeof REMOTE)[number];

export type ClientMessage =
  | { t: "hello"; token: string | null; host: boolean }
  | { t: "join"; name: string; token: string | null }
  | { t: "rejoin"; id: string }
  /** The judge had no photos ready, and now does. */
  | { t: "play"; turn: number }
  | { t: "removePhoto"; id: string }
  | { t: "prompt"; text: string; turn: number }
  | { t: "view"; id: string | null }
  | { t: "pick"; id: string }
  | { t: "like"; id: string; on: boolean }
  | { t: "fun"; emoji: Fun }
  | { t: "draw"; points: Point[]; end: boolean }
  | { t: "chat"; text: string }
  | { t: "vote"; kind: VoteKind; turn: number; phase: Phase }
  | { t: "next"; turn: number; phase: Phase }
  /** Shown on the phones before the start, so everyone knows how many photos to choose. */
  | { t: "rounds"; rounds: number | null }
  | { t: "mode"; mode: Mode }
  | { t: "timer"; seconds: number | null }
  | { t: "start"; rounds: number | null }
  | { t: "skip"; turn: number }
  | { t: "force"; turn: number }
  | { t: "stop" }
  | { t: "remove"; id: string }
  | { t: "newGame" }
  /** Move on now, whatever the phase is waiting for. */
  | { t: "goOn"; turn: number; phase: Phase }
  | { t: "silence"; id: string; on: boolean }
  | { t: "admin"; id: string }
  | { t: "remote"; what: Remote }
  /** Whether this big screen plays the sound. */
  | { t: "sound"; on: boolean }
  | { t: "ping" };

export type ServerMessage =
  | { t: "state"; view: View }
  | ToyMessage
  | { t: "welcome"; token: string }
  | { t: "error"; msg: string }
  /** Another big screen took over the sound. */
  | { t: "mute" }
  /** The leader operates the big screen. */
  | { t: "remote"; what: Remote }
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
