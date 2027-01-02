// Pure game rules: no sockets, disk or network in here.
import { MIN_PLAYERS, type AccountView, type EntryStatus, type Mode, type Phase, type View } from "../shared/types.ts";

export const MAX_NAME = 40;
/** Only guards against accidental huge pastes. */
export const MAX_PROMPT = 5000;

/** A photo a player has ready for when they are the judge. */
export interface Photo {
  id: string;
  /** Of the content, to refuse the same photo twice. */
  hash: string;
  used: boolean;
}
export interface Player {
  id: string;
  token: string;
  name: string;
  /** Avatar version, 0 when there is none. */
  avatar: number;
  score: number;
  removed: boolean;
  /** Used ones stay listed until the next game, so they cannot come back. Missing in older games. */
  photos?: Photo[];
  /** May not draw, chat or send emoji until the leader allows it again. */
  silenced?: boolean;
}
export interface Entry {
  id: string;
  playerId: string;
  prompt: string;
  status: EntryStatus;
  attempt: number;
  file: string | null;
  error: string | null;
  /** Player ids. Missing in games saved before likes existed. */
  likes?: string[];
}
export interface Turn {
  n: number;
  round: number;
  judgeId: string;
  /** Random id used in image URLs. */
  photoId: string;
  photo: string | null;
  participants: string[];
  entries: Entry[];
  /** Shuffled ids of finished entries, set when judging starts. */
  order: string[];
  viewing: string | null;
  winner: string | null;
}
export interface Game {
  id: string;
  phase: Phase;
  /** The player who leads from their phone. Read it with adminOf(). */
  adminId?: string | null;
  /** Missing in games saved before there was a choice: classic. */
  mode?: Mode;
  rounds: number | null;
  /** Time to write a prompt, null for no timer. Missing in older games: none. */
  promptSeconds?: number | null;
  round: number;
  /** Players who have been the judge this round. */
  judged: string[];
  players: Player[];
  turns: Turn[];
}

/** A rejected action. The message is shown to the player, so it is Dutch. */
export class GameError extends Error {}

const uid = () => crypto.randomUUID();
const PROMPT_SECONDS = 120;

export function newGame(id: string, from?: Game): Game {
  const players = (from?.players ?? []).filter((p) => !p.removed).map((p) => ({ ...p, score: 0, photos: unused(p) })); // what was played may be chosen again
  return { id, phase: "lobby", adminId: from && adminOf(from), mode: from?.mode ?? "classic", rounds: from?.rounds ?? 1, promptSeconds: from?.promptSeconds === undefined ? PROMPT_SECONDS : from.promptSeconds, round: 0, judged: [], players, turns: [] };
}

export const active = (g: Game) => g.players.filter((p) => !p.removed);
/** The first player to join leads, until someone else is chosen. */
export const adminOf = (g: Game): string | null => (active(g).find((p) => p.id === g.adminId) ?? active(g)[0])?.id ?? null;
export function setAdmin(g: Game, id: unknown) {
  if (active(g).some((p) => p.id === id)) g.adminId = id as string;
}
export function silence(g: Game, id: unknown, on: boolean) {
  const player = active(g).find((p) => p.id === id);
  if (player) player.silenced = on;
}
export const currentTurn = (g: Game): Turn | undefined => (g.phase === "lobby" ? undefined : g.turns.at(-1));
export const byToken = (g: Game, token: string | null | undefined) =>
  token ? g.players.find((p) => p.token === token && !p.removed) : undefined;

export function join(g: Game, rawName: unknown, token: string | null, connected: Set<string>): Player {
  const name = String(rawName ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
  if (!name) throw new GameError("Vul eerst je naam in.");
  const known = token ? g.players.find((p) => p.token === token) : undefined;
  const same = active(g).find((p) => p !== known && p.name.toLowerCase() === name.toLowerCase());
  if (same) {
    // Someone whose browser forgot them can take their own seat back during the game.
    if (!known && g.phase !== "lobby" && !connected.has(same.id)) return same;
    throw new GameError("Die naam is al bezet. Kies een andere.");
  }
  // Kept, so someone who was removed does not lead again when they return.
  g.adminId = adminOf(g);
  if (known) {
    known.name = name;
    known.removed = false;
    return known;
  }
  const player: Player = { id: uid(), token: uid(), name, avatar: 0, score: 0, removed: false };
  g.players.push(player);
  return player;
}

/** Someone who played before takes their account, in this game or a new one. */
export function rejoin(g: Game, account: Pick<Player, "id" | "token" | "name" | "avatar">, connected: Set<string>): Player {
  if (connected.has(account.id)) throw new GameError(`${account.name} speelt al mee op een andere telefoon.`);
  g.adminId = adminOf(g);
  const known = g.players.find((p) => p.id === account.id);
  if (known) {
    known.removed = false;
    return known;
  }
  const { id, token, name, avatar } = account;
  const player: Player = { id, token, name, avatar, score: 0, removed: false };
  g.players.push(player);
  return player;
}

export function setRounds(g: Game, rounds: number | null) {
  if (g.phase !== "lobby") return;
  if (rounds !== null && !(Number.isInteger(rounds) && rounds >= 1)) throw new GameError("Ongeldig aantal rondes.");
  g.rounds = rounds;
}

export function setMode(g: Game, mode: Mode) {
  if (g.phase !== "lobby") return;
  if (mode !== "classic" && mode !== "chain") throw new GameError("Dit spel bestaat niet.");
  g.mode = mode;
}

export function setTimer(g: Game, seconds: number | null) {
  if (g.phase !== "lobby") return;
  if (seconds !== null && !(Number.isInteger(seconds) && seconds >= 10)) throw new GameError("Ongeldige tijd.");
  g.promptSeconds = seconds;
}

// ---------- photo collections ----------

export const photoFile = (id: string) => `photos/${id}.jpg`;
export const thumbFile = (id: string) => `photos/${id}-thumb.jpg`;
export const unused = (p: Player) => (p.photos ?? []).filter((x) => !x.used);

/** Returns null when this player already chose this photo, also when it has been played. */
export function addPhoto(p: Player, id: string, hash: string): Photo | null {
  if (p.photos?.some((x) => x.hash === hash)) return null;
  const photo = { id, hash, used: false };
  (p.photos ??= []).push(photo);
  return photo;
}

export function removePhoto(p: Player, id: unknown) {
  const before = p.photos?.length;
  p.photos = p.photos?.filter((x) => x.used || x.id !== id);
  return p.photos?.length !== before;
}

/**
 * Chain: what this judge goes on with, or null when they still need a photo to begin with.
 * A turn without a winner is played again, unless every edit failed: the image service may refuse that photo.
 */
function chainPhoto(g: Game, judgeId: string): Pick<Turn, "photoId" | "photo"> | null {
  const refused = (t: Turn) => t.entries.length > 0 && t.entries.every((e) => e.status === "failed");
  const last = g.turns.findLast((t) => t.judgeId === judgeId && t.photo && !refused(t));
  if (!last) return null;
  const winner = last.entries.find((e) => e.id === last.winner);
  return winner ? { photoId: uid(), photo: winner.file } : { photoId: last.photoId, photo: last.photo };
}

/** Photos this player still needs. */
function photosWanted(g: Game, p: Player) {
  const turns = turnsLeft(g, p);
  if (g.mode !== "chain") return turns;
  // While people are still trying, a failure says nothing yet.
  const playing = g.phase === "prompting" && currentTurn(g)?.judgeId === p.id;
  return playing || chainPhoto(g, p.id) ? 0 : Math.min(turns, 1);
}

/** Turns as judge still to come. An infinite game only counts the next one. */
function turnsLeft(g: Game, p: Player) {
  if (g.phase === "final") return 0;
  if (g.rounds === null) return 1;
  return g.phase === "lobby" ? g.rounds : g.rounds - g.round + (g.judged.includes(p.id) ? 0 : 1);
}

/** Images the rest of this game still needs. An infinite game counts one more round. */
export function imagesLeft(g: Game) {
  const n = active(g).length;
  if (g.phase === "final") return 0;
  const rounds = g.rounds === null ? 1 : g.phase === "lobby" ? g.rounds : g.rounds - g.round;
  const now = g.phase === "lobby" || g.rounds === null ? 0 : active(g).filter((p) => !g.judged.includes(p.id)).length;
  return (rounds * n + now) * Math.max(0, n - 1);
}

/** Whether everyone has the photos they need to start. */
export const photosReady = (g: Game) => active(g).every((p) => unused(p).length >= photosWanted(g, p));

/** Starts the turn with a random photo of the judge, or the next link of their chain. False when they have none. */
function playNext(g: Game, turn: Turn) {
  const chained = g.mode === "chain" ? chainPhoto(g, turn.judgeId) : null;
  if (chained) Object.assign(turn, chained);
  else {
    const pool = unused(g.players.find((p) => p.id === turn.judgeId)!);
    const photo = pool[Math.floor(Math.random() * pool.length)];
    if (!photo) return false;
    photo.used = true;
    turn.photoId = photo.id;
    turn.photo = photoFile(photo.id);
  }
  turn.participants = active(g).filter((p) => p.id !== turn.judgeId).map((p) => p.id);
  g.phase = "prompting";
  return true;
}

/** The judge had no photos when the turn began, and has added some. */
export function playPhoto(g: Game, playerId: string) {
  const turn = currentTurn(g);
  if (!turn || g.phase !== "photo" || turn.judgeId !== playerId) throw new GameError("Je kunt nu geen foto kiezen.");
  if (!playNext(g, turn)) throw new GameError("Kies eerst een foto.");
}

export function start(g: Game, rounds: number | null, connected: Set<string>) {
  if (g.phase !== "lobby") return;
  if (active(g).length < MIN_PLAYERS) throw new GameError(`Je hebt minstens ${MIN_PLAYERS} spelers nodig.`);
  setRounds(g, rounds);
  g.round = 1;
  beginTurn(g, connected);
}

/** How often someone was called as judge this round. */
const called = (g: Game, id: string) => g.turns.filter((t) => t.round === g.round && t.judgeId === id).length;

/** `present` holds everyone who is connected or only just gone. */
function beginTurn(g: Game, present: Set<string>) {
  const players = active(g);
  if (players.length < 2) return void (g.phase = "final");
  const here = players.some((p) => present.has(p.id)) ? players.filter((p) => present.has(p.id)) : players;
  // Players who are away go last. They are still called, because a locked phone is not a goodbye.
  const todo = (list: Player[]) => list.filter((p) => !g.judged.includes(p.id));
  const waiting = todo(here).length ? todo(here) : todo(players);
  if (!waiting.length) {
    // The round is over: the scores first, then next() starts a new round.
    return void (g.phase = g.rounds !== null && g.round >= g.rounds ? "final" : "standings");
  }
  // Someone who was skipped gets a second chance after everyone else.
  const judge = waiting.find((p) => !called(g, p.id)) ?? waiting[0]!;
  g.judged.push(judge.id);
  g.turns.push({
    n: g.turns.length + 1, round: g.round, judgeId: judge.id, photoId: uid(), photo: null,
    participants: [], entries: [], order: [], viewing: null, winner: null,
  });
  g.phase = "photo";
  playNext(g, g.turns.at(-1)!);
}

export function submitPrompt(g: Game, playerId: string, rawText: unknown): Entry | null {
  const turn = currentTurn(g);
  if (!turn || g.phase !== "prompting" || !turn.participants.includes(playerId)) throw new GameError("Je kunt nu geen opdracht versturen.");
  const text = String(rawText ?? "").trim().slice(0, MAX_PROMPT);
  if (!text) throw new GameError("Schrijf eerst een opdracht.");
  const existing = turn.entries.find((e) => e.playerId === playerId);
  if (existing) {
    if (existing.status !== "failed") return null; // double tap
    Object.assign(existing, { prompt: text, status: "making", attempt: existing.attempt + 1, error: null });
    return existing;
  }
  const entry: Entry = { id: uid(), playerId, prompt: text, status: "making", attempt: 1, file: null, error: null };
  turn.entries.push(entry);
  return entry;
}

export function finishEntry(g: Game, entryId: string, attempt: number, result: { file: string } | { error: string }) {
  const turn = currentTurn(g);
  const entry = turn?.entries.find((e) => e.id === entryId);
  // Too late: the host moved on or a new game started.
  if (!turn || !entry || g.phase !== "prompting" || entry.attempt !== attempt || entry.status !== "making") return;
  if ("file" in result) Object.assign(entry, { status: "done", file: result.file });
  else Object.assign(entry, { status: "failed", error: result.error });
  checkAllDone(g);
}

/** Players the current phase cannot go on without. Images being made count even if their player left. */
export function waitingFor(g: Game, present: Set<string>): string[] {
  const turn = currentTurn(g);
  if (!turn) return [];
  if (g.phase === "photo" || g.phase === "judging") return [turn.judgeId];
  if (g.phase !== "prompting") return [];
  const here = new Set(active(g).map((p) => p.id));
  return turn.participants.filter((id) => {
    const status = turn.entries.find((e) => e.playerId === id)?.status;
    return here.has(id) && status !== "done" && (present.has(id) || status === "making");
  });
}

export const hasResult = (g: Game) => !!currentTurn(g)?.entries.some((e) => e.status === "done");

/** Nothing works, for example because the image service is down or refuses the photo. */
export const allFailed = (g: Game, ids: string[]) =>
  ids.every((id) => currentTurn(g)?.entries.find((e) => e.playerId === id)?.status === "failed");

function checkAllDone(g: Game, present = new Set(g.players.map((p) => p.id))) {
  const turn = currentTurn(g);
  if (!turn || g.phase !== "prompting" || !hasResult(g) || waitingFor(g, present).length) return false;
  beginJudging(g, turn);
  return true;
}

/** Goes on without people who are away. Returns whether anything changed. */
export function settle(g: Game, present: Set<string>): boolean {
  const turn = currentTurn(g);
  if (!turn) return false;
  if (g.phase === "prompting") {
    if (checkAllDone(g, present)) return true;
    // Everyone who could still make something has left: give up on this turn.
    if (waitingFor(g, present).length || present.size < 2) return false;
    beginTurn(g, present);
    return true;
  }
  if (["photo", "judging"].includes(g.phase) && !present.has(turn.judgeId) && present.size >= (g.phase === "photo" ? 2 : 1)) {
    stopWaiting(g, present);
    return true;
  }
  return false;
}

/** Leaves the slow ones behind: another judge, only the finished images, or the likes decide. */
export function stopWaiting(g: Game, present: Set<string>) {
  const turn = currentTurn(g);
  if (!turn) return;
  if (g.phase === "photo") {
    // They added photos but did not get to starting.
    if (playNext(g, turn)) return;
    const others = new Set([...present].filter((id) => id !== turn.judgeId));
    beginTurn(g, others);
    // They get one more chance later in the round, unless only people who are away remain.
    if (called(g, turn.judgeId) < 2 && others.has(g.turns.at(-1)!.judgeId)) g.judged = g.judged.filter((id) => id !== turn.judgeId);
  } else if (g.phase === "prompting") {
    if (hasResult(g)) beginJudging(g, turn);
    else beginTurn(g, present);
  } else if (g.phase === "judging") {
    const results = turn.entries.filter((e) => turn.order.includes(e.id));
    const most = Math.max(...results.map((e) => e.likes?.length ?? 0));
    const best = results.filter((e) => (e.likes?.length ?? 0) === most);
    award(g, turn, best[Math.floor(Math.random() * best.length)]!);
  }
}

function award(g: Game, turn: Turn, entry: Entry) {
  turn.winner = entry.id;
  g.players.find((p) => p.id === entry.playerId)!.score++;
  g.phase = "result";
}

function beginJudging(g: Game, turn: Turn) {
  const ids = turn.entries.filter((e) => e.status === "done").map((e) => e.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
  }
  turn.order = ids;
  // Straight to the first one, so every result gets the whole screen.
  turn.viewing = ids[0] ?? null;
  g.phase = "judging";
}

/** Host: judge what is finished without waiting for the rest. */
export function force(g: Game) {
  const turn = currentTurn(g);
  if (!turn || g.phase !== "prompting") return;
  if (!turn.entries.some((e) => e.status === "done")) throw new GameError("Er is nog geen foto klaar.");
  beginJudging(g, turn);
}

export function setViewing(g: Game, id: string | null) {
  const turn = currentTurn(g);
  if (turn && g.phase === "judging" && (id === null || turn.order.includes(id))) turn.viewing = id;
}

export function pick(g: Game, playerId: string, entryId: string) {
  const turn = currentTurn(g);
  if (!turn || g.phase !== "judging" || turn.judgeId !== playerId) throw new GameError("Je kunt nu niet kiezen.");
  if (!turn.order.includes(entryId)) throw new GameError("Die foto bestaat niet.");
  award(g, turn, turn.entries.find((e) => e.id === entryId)!);
}

/** Everyone but the judge may like results until the next turn, except their own. */
export function like(g: Game, playerId: string, entryId: string, on: boolean) {
  const turn = currentTurn(g);
  if (!turn || (g.phase !== "judging" && g.phase !== "result")) return false;
  const entry = turn.order.includes(entryId) ? turn.entries.find((e) => e.id === entryId) : undefined;
  if (!entry || entry.playerId === playerId || turn.judgeId === playerId) return false;
  const others = (entry.likes ?? []).filter((id) => id !== playerId);
  entry.likes = on ? [...others, playerId] : others;
  return true;
}

export function next(g: Game, present: Set<string>) {
  if (g.phase === "standings") {
    g.round++;
    g.judged = [];
  } else if (g.phase !== "result") return;
  beginTurn(g, present);
}

/** The leader: move on now, whatever the game is waiting for. */
export function goOn(g: Game, present: Set<string>) {
  if (g.phase === "prompting" && !hasResult(g)) throw new GameError("Er is nog geen foto klaar.");
  if (g.phase === "result" || g.phase === "standings") next(g, present);
  else stopWaiting(g, present);
}

/** Host: abandon this turn without points. */
export function skip(g: Game, connected: Set<string>) {
  if (g.phase === "standings") return next(g, connected);
  if (["photo", "prompting", "judging", "result"].includes(g.phase)) beginTurn(g, connected);
}

export function stop(g: Game) {
  if (g.phase !== "lobby") g.phase = "final";
}

export function remove(g: Game, playerId: string, connected: Set<string>) {
  const player = active(g).find((p) => p.id === playerId);
  if (!player) return;
  player.removed = true;
  if (g.adminId === playerId) g.adminId = active(g).find((p) => connected.has(p.id))?.id ?? null;
  g.adminId = adminOf(g);
  if (currentTurn(g)?.judgeId === playerId && ["photo", "prompting", "judging"].includes(g.phase)) return beginTurn(g, connected);
  if (g.phase === "prompting" && active(g).length < 2 && !hasResult(g)) return beginTurn(g, connected);
  checkAllDone(g);
}

/** Finds the file behind a public image id. */
export function imageFile(g: Game, kind: string, id: string): string | null {
  if (kind === "thumb") return g.players.some((p) => p.photos?.some((x) => x.id === id)) ? thumbFile(id) : null;
  for (const t of g.turns) {
    if (kind === "photo" && t.photoId === id) return t.photo;
    if (kind === "entry") {
      const e = t.entries.find((e) => e.id === id);
      if (e) return e.file;
    }
  }
  return null;
}

/** The photo won an earlier turn. */
const isContinued = (g: Game, t: Turn) => g.mode === "chain" && !!t.photo?.startsWith("turns/");

const PRIZE_PHOTOS = 3;

/** The most likes over the whole game, all photos added up. Skipped turns count too: their results were shown and liked. */
function audienceWinners(g: Game) {
  const makers = new Map<string, { playerId: string; likes: number; photos: { id: string; likes: number }[] }>();
  for (const { id, playerId, likes } of g.turns.flatMap((t) => t.entries)) {
    if (!likes?.length) continue;
    const maker = makers.get(playerId) ?? { playerId, likes: 0, photos: [] };
    maker.likes += likes.length;
    maker.photos.push({ id, likes: likes.length });
    makers.set(playerId, maker);
  }
  const most = Math.max(0, ...[...makers.values()].map((m) => m.likes));
  return [...makers.values()]
    .filter((m) => m.likes === most)
    .map((m) => ({ ...m, photos: m.photos.sort((a, b) => b.likes - a.likes).slice(0, PRIZE_PHOTOS) }));
}

export function viewFor(
  g: Game,
  who: { playerId: string | null; host: boolean },
  ctx: { connected: Set<string>; outage: View["outage"]; lowCredit: View["lowCredit"]; joinUrls: string[]; voice: (p: Player) => string | null; accounts: AccountView[]; knownId: string | null; votes: View["votes"]; present: Set<string>; late: Set<string>; timeLeft: number | null; sound: boolean },
): View {
  const turn = currentTurn(g);
  const entryUrl = (id: string) => `/img/entry/${id}`;
  const revealed = g.phase === "result" || g.phase === "final";
  const showEntries = !!turn && (g.phase === "judging" || g.phase === "result");
  const me = active(g).find((p) => p.id === who.playerId);
  const mine = turn && who.playerId ? turn.entries.find((e) => e.playerId === who.playerId) : undefined;
  // Someone who left can still have won a turn or the audience prize, so keep them for the name lookup.
  const audience = g.phase === "final" ? audienceWinners(g).map((w) => ({ ...w, photos: w.photos.map(({ id, likes }) => ({ url: entryUrl(id), likes })) })) : [];
  const listed = g.players.filter((p) => !p.removed || (revealed && (p.score > 0 || audience.some((w) => w.playerId === p.id))));
  return {
    gameId: g.id,
    meId: who.playerId,
    host: who.host,
    adminId: adminOf(g),
    sound: ctx.sound,
    phase: g.phase,
    mode: g.mode ?? "classic",
    rounds: g.rounds,
    round: g.round,
    turn: turn?.n ?? 0,
    judgeId: turn?.judgeId ?? null,
    players: listed.map((p) => ({
      id: p.id, name: p.name, score: p.score, connected: ctx.connected.has(p.id), photos: unused(p).length,
      silenced: !!p.silenced && (who.host || p.id === who.playerId || adminOf(g) === who.playerId),
      avatar: p.avatar ? `/img/avatar/${p.id}?v=${p.avatar}` : null,
      voice: who.host ? ctx.voice(p) : null,
    })),
    photo: turn?.photo ? `/img/photo/${turn.photoId}` : null,
    continued: !!turn && isContinued(g, turn),
    photos: me ? unused(me).map(({ id }) => ({ id, url: `/img/thumb/${id}` })) : [],
    photosWanted: me ? photosWanted(g, me) : 0,
    progress: turn && g.phase === "prompting"
      ? turn.participants
          .filter((id) => listed.some((p) => p.id === id))
          .map((playerId) => ({ playerId, status: ctx.late.has(playerId) ? "late" as const : turn.entries.find((e) => e.playerId === playerId)?.status ?? "writing" }))
      : [],
    promptSeconds: g.promptSeconds ?? null,
    timeLeft: ctx.timeLeft,
    mine: mine
      ? { id: mine.id, status: mine.status, prompt: mine.prompt, error: mine.error, url: mine.status === "done" ? entryUrl(mine.id) : null }
      : null,
    entries: showEntries
      ? turn.order.map((id) => {
          const e = turn.entries.find((e) => e.id === id)!;
          return { id, url: entryUrl(id), liked: !!who.playerId && !!e.likes?.includes(who.playerId), ...(revealed ? { playerId: e.playerId, likes: e.likes?.length ?? 0 } : {}) };
        })
      : [],
    viewing: turn?.viewing ?? null,
    winner: g.phase === "result" ? (turn?.winner ?? null) : null,
    highlights: g.phase === "final"
      ? g.turns.flatMap((t) => {
          const e = t.entries.find((e) => e.id === t.winner);
          return e ? [{ photo: `/img/photo/${t.photoId}`, url: entryUrl(e.id), playerId: e.playerId }] : [];
        })
      : [],
    audience,
    slides: g.phase === "final" && who.host
      ? g.turns.flatMap((t) => t.entries.filter((e) => e.status === "done").map((e) => ({
          url: entryUrl(e.id), photo: `/img/photo/${t.photoId}`, continued: isContinued(g, t), playerId: e.playerId,
          name: g.players.find((p) => p.id === e.playerId)?.name ?? "Iemand", likes: e.likes?.length ?? 0,
        })))
      : [],
    votes: ctx.votes,
    waitingFor: waitingFor(g, ctx.present),
    outage: ctx.outage,
    lowCredit: who.host || (!!who.playerId && adminOf(g) === who.playerId) ? ctx.lowCredit : null,
    joinUrls: who.host ? ctx.joinUrls : [],
    accounts: who.host || who.playerId ? [] : ctx.accounts,
    knownId: ctx.knownId,
  };
}
