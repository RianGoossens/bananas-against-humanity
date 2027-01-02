import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { dirname, join } from "node:path";
import type { Server, ServerWebSocket } from "bun";
import { CHAT_EVERY, CHAT_LENGTH, FUN, REMOTE, TOY_PHASES, type ClientMessage, type Outage, type Point, type ServerMessage, type ToyMessage } from "../shared/types.ts";
import screenPage from "../client/index.html";
import phonePage from "../client/speel.html";
import { accounts, avatarPath, remember } from "./accounts.ts";
import * as G from "./game.ts";
import { Flow } from "./flow.ts";
import { editImage, MOCK, toThumb, toWebJpeg } from "./images.ts";
import { creditLeft } from "./openrouter.ts";
import { loadLatest, DATA, logEvent, newGameId, pathOf, saveFile, saveGame } from "./store.ts";
import { canSay, ensureName, hasPhrases, nameClip, phraseFile, sayChat, VOICE } from "./voice.ts";

const PORT = Number(process.env.PORT || 3000);
const MAX_UPLOAD = 256 * 1024 * 1024; // originals from modern phones can be large

if (!MOCK && !process.env.OPENROUTER_API_KEY) {
  console.error("\nOPENROUTER_API_KEY is missing. Copy .env.example to .env and fill it in,\nor run `bun run mock` to try the game without real images.\n");
  process.exit(1);
}

interface SocketData { playerId: string | null; knownId: string | null; host: boolean; mayHost: boolean; ready: boolean; toys: { left: number; at: number }; chatAt: number }
type Socket = ServerWebSocket<SocketData>;

const sockets = new Set<Socket>();
const connected = new Set<string>();
const flow = new Flow(connected);
/** The big screen that plays the sound, and the last one that did. */
let speaker: Socket | null = null;
let lastSpeaker: Socket | null = null;
let outage: Outage | null = null;
/** Dollars, or null when unknown. */
let credit: number | null = null;
const IMAGE_COST = 0.07;
/** How often to try again while there is no credit. Refused requests are free. */
const OUTAGE_RETRY_MS = 10_000;

const restored = process.env.NEW_GAME === "1" ? null : loadLatest();
let game = restored ?? G.newGame(newGameId());

// ---------- state out ----------

function joinUrls() {
  const lan = Object.entries(networkInterfaces())
    .filter(([name]) => !/^(docker|br-|veth|vmnet|vboxnet|utun|tun|tap)/i.test(name))
    .flatMap(([, addrs]) => addrs ?? [])
    .filter((a) => a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254."))
    .map((a) => a.address)
    .sort((a, b) => Number(b.startsWith("192.168.")) - Number(a.startsWith("192.168.")))
    .map((ip) => `http://${ip}:${server.port}`);
  return [...(process.env.PUBLIC_URL ? [process.env.PUBLIC_URL.replace(/\/$/, "")] : []), ...lan];
}

const send = (ws: Socket, msg: ServerMessage) => ws.send(JSON.stringify(msg));

function broadcast() {
  const needed = G.imagesLeft(game) * IMAGE_COST;
  const ctx = {
    connected, outage: game.phase === "prompting" ? outage : null, lowCredit: credit !== null && credit < needed ? { left: credit, needed } : null, present: flow.counting(game), late: flow.late(game), sound: !!speaker, joinUrls: joinUrls(),
    // The version makes the browser fetch a new clip after a rename.
    voice: (p: G.Player) => (nameClip(p.name) ? `/voice/name/${p.id}?v=${encodeURIComponent(p.name)}` : null),
    accounts: accounts
      .filter((a) => !connected.has(a.id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((a) => ({ id: a.id, name: a.name, avatar: a.avatar ? `/img/avatar/${a.id}?v=${a.avatar}` : null })),
  };
  for (const ws of sockets)
    if (ws.data.ready) send(ws, { t: "state", view: G.viewFor(game, ws.data, {
      ...ctx,
      knownId: ws.data.knownId,
      timeLeft: flow.timeLeft(game, ws.data.playerId),
      votes: {
        ready: flow.view(game, "ready", ws.data.playerId),
        skip: flow.view(game, "skip", ws.data.playerId),
        stop: flow.view(game, "stop", ws.data.playerId),
      },
    }) });
}

function changed(event: string, data: Record<string, unknown> = {}) {
  logEvent(game, event, data);
  saveGame(game);
  broadcast();
}

function updateConnected() {
  connected.clear();
  for (const ws of sockets) if (ws.data.playerId) connected.add(ws.data.playerId);
  flow.connectionsChanged(game);
}

/** Makes the announcer clip for a new name; the game never waits for it. */
async function prepareVoice(name: string) {
  if (nameClip(name)) return;
  try {
    await ensureName(name);
    broadcast();
  } catch (e) {
    logEvent(game, "voice_failed", { name, error: String(e) });
  }
}

function seat(ws: Socket, player: G.Player) {
  ws.data.playerId = ws.data.knownId = player.id;
  updateConnected();
  remember(player);
  send(ws, { t: "welcome", token: player.token });
  changed("join", { playerId: player.id, name: player.name });
  void prepareVoice(player.name);
}

// ---------- image generation ----------

function setOutage(now: Outage | null) {
  if (outage === now) return;
  outage = now;
  flow.stuck = !!now;
  logEvent(game, "outage", { outage });
  broadcast();
}

async function checkCredit() {
  const left = await creditLeft();
  if (left === credit) return;
  credit = left;
  broadcast();
}

async function generate(entry: G.Entry) {
  const g = game;
  const turn = G.currentTurn(g)!;
  const { attempt, prompt, playerId } = entry;
  const base = `turns/${String(turn.n).padStart(3, "0")}/${playerId}-${attempt}`;
  const about = { playerId, entryId: entry.id, attempt };
  logEvent(g, "generation_start", { ...about, prompt });
  let outcome: { file: string } | { error: string };
  try {
    const photo = new Uint8Array(await Bun.file(pathOf(g.id, turn.photo!)).arrayBuffer());
    let result = await editImage(photo, prompt);
    // Without credit another prompt would not help: keep this one and go on once there is credit again.
    while (result.outage) {
      const wanted = () => g === game && g.phase === "prompting" && G.currentTurn(g) === turn && entry.attempt === attempt;
      if (!wanted()) break;
      setOutage(result.outage);
      await Bun.sleep(OUTAGE_RETRY_MS);
      if (!wanted()) break;
      result = await editImage(photo, prompt);
    }
    if (!result.outage) setOutage(null);
    const { image, ...meta } = result;
    saveFile(g.id, `${base}.json`, JSON.stringify({ ...about, prompt, ok: !!image, ...meta }, null, 1));
    if (image) {
      saveFile(g.id, `${base}.${image.ext}`, image.bytes);
      saveFile(g.id, `${base}-web.jpg`, await toWebJpeg(image.bytes));
      outcome = { file: `${base}-web.jpg` };
    } else {
      outcome = { error: "Dat lukte niet. Probeer een andere opdracht." };
    }
    logEvent(g, image ? "generation_done" : "generation_failed", { ...about, cost: meta.cost, tries: meta.tries });
  } catch (e) {
    console.error("Generation crashed", e);
    logEvent(g, "generation_failed", { ...about, error: String(e) });
    outcome = { error: "Er ging iets mis. Probeer het nog eens." };
  }
  G.finishEntry(g, entry.id, attempt, outcome);
  if (g === game && "error" in outcome && G.currentTurn(g) === turn) flow.retry(playerId);
  saveGame(g);
  if (g === game) broadcast();
}

// ---------- moving on by itself ----------

function advance() {
  const event = flow.step(game);
  if (event) changed(event);
  return !!event;
}

if (!MOCK) {
  void checkCredit();
  setInterval(() => { if (connected.size) void checkCredit(); }, 60_000);
}

let lastFlow = "";
setInterval(() => {
  if (advance()) return;
  // Tell the clients when someone drops out or a vote opens.
  const now = JSON.stringify([[...flow.counting(game)], flow.view(game, "skip", null)]);
  if (now !== lastFlow) broadcast();
  lastFlow = now;
}, 500);

// ---------- actions in ----------

const TOYS_PER_SECOND = 30;

/** Passes play from waiting phones to the big screens: not stored, and limited so nobody floods the party. */
function toy(ws: Socket, cost: number, m: ToyMessage) {
  if (!TOY_PHASES.includes(game.phase)) return;
  const { toys } = ws.data;
  const now = Date.now();
  toys.left = Math.min(TOYS_PER_SECOND, toys.left + ((now - toys.at) / 1000) * TOYS_PER_SECOND);
  toys.at = now;
  if (toys.left < cost) return;
  toys.left -= cost;
  for (const s of sockets) if (s.data.host) send(s, m);
}

/** Chat messages that can be read aloud. The clip is made when a big screen with sound asks for it. */
const chats = new Map<string, { gameId: string; text: string; clip?: Promise<string | null> }>();

function chatClip(id: string) {
  const chat = chats.get(id);
  if (!chat) return null;
  return (chat.clip ??= (async () => {
    const file = pathOf(chat.gameId, `chat/${id}.wav`);
    try {
      await sayChat(chat.text, file);
      return file;
    } catch (e) {
      logEvent(game, "voice_failed", { chatId: id, error: String(e) });
      return null;
    }
  })());
}

/** Photos nobody has seen yet move along to the next game. */
function keepPhotos(from: string) {
  for (const player of game.players)
    for (const { id } of G.unused(player))
      try {
        for (const file of [G.photoFile(id), G.thumbFile(id)]) {
          mkdirSync(dirname(pathOf(game.id, file)), { recursive: true });
          copyFileSync(pathOf(from, file), pathOf(game.id, file));
        }
      } catch (e) {
        console.error("Could not keep a photo", e);
        G.removePhoto(player, id);
      }
}

/** For the laptop, and for the player who leads the game. */
const HOST_ACTIONS = new Set(["next", "goOn", "rounds", "mode", "timer", "start", "skip", "force", "stop", "remove", "newGame", "silence", "admin", "remote"]);

function handle(ws: Socket, m: ClientMessage) {
  const me = ws.data.playerId;
  const host = ws.data.host;
  const admin = G.adminOf(game);
  if (HOST_ACTIONS.has(m.t) && !host && !(me && me === admin)) throw new G.GameError("Dat kan alleen de spelleider.");
  const by = host ? "laptop" : me;
  const silenced = !!game.players.find((p) => p.id === me)?.silenced;
  if ("turn" in m && m.turn !== game.turns.length) return; // late or double click
  if ("phase" in m && m.phase !== game.phase) return;

  switch (m.t) {
    case "ping":
      return send(ws, { t: "pong" });
    case "sound":
      if (!host) return;
      if (m.on) {
        speaker = lastSpeaker = ws;
        for (const s of sockets) if (s !== ws && s.data.host) send(s, { t: "mute" });
      } else if (speaker === ws) speaker = null;
      else return;
      return broadcast();
    case "remote": {
      if (!REMOTE.includes(m.what)) return;
      const screens = [...sockets].filter((s) => s.data.host);
      // Only one screen plays sound, so only that one switches it.
      const one = speaker ?? screens.find((s) => s === lastSpeaker) ?? screens[0];
      for (const s of m.what === "sound" ? (one ? [one] : []) : screens) send(s, { t: "remote", what: m.what });
      return;
    }
    case "goOn":
      G.goOn(game, flow.present(game));
      return changed("go_on", { by });
    case "silence":
      G.silence(game, m.id, m.on === true);
      return changed("silence", { by, playerId: m.id, on: m.on === true });
    case "admin":
      G.setAdmin(game, m.id);
      return changed("admin", { by, playerId: m.id });
    case "hello": {
      ws.data.host = m.host === true && ws.data.mayHost;
      ws.data.playerId = ws.data.host ? null : (G.byToken(game, m.token)?.id ?? null);
      ws.data.knownId = accounts.find((a) => a.token === m.token)?.id ?? null;
      ws.data.ready = true;
      updateConnected();
      if (ws.data.playerId) logEvent(game, "connect", { playerId: ws.data.playerId });
      return broadcast();
    }
    case "join": {
      if (host) return;
      // Typing the name of an earlier account means it is the same person.
      const typed = String(m.name ?? "").replace(/\s+/g, " ").trim().toLowerCase();
      const account = accounts.find((a) => a.name.toLowerCase() === typed);
      if (account && account.id !== me && G.active(game).every((p) => p.id !== account.id)) {
        if (me) throw new G.GameError("Die naam is al bezet. Kies een andere.");
        return seat(ws, G.rejoin(game, account, connected));
      }
      return seat(ws, G.join(game, m.name, me ? m.token : null, connected));
    }
    case "rejoin": {
      if (host || me) return;
      const account = accounts.find((a) => a.id === m.id);
      if (!account) throw new G.GameError("Die speler bestaat niet meer.");
      return seat(ws, G.rejoin(game, account, connected));
    }
    case "play":
      if (!me) return;
      G.playPhoto(game, me);
      return changed("photo", { playerId: me });
    case "removePhoto": {
      const player = G.active(game).find((p) => p.id === me);
      if (player && G.removePhoto(player, m.id)) changed("photo_removed", { playerId: me, photoId: m.id });
      return;
    }
    case "prompt": {
      if (!me) return;
      if (flow.late(game).has(me)) throw new G.GameError("De tijd is om. Volgende beurt mag je weer!");
      const entry = G.submitPrompt(game, me, m.text);
      if (!entry) return;
      changed("prompt", { playerId: me, prompt: entry.prompt });
      return void generate(entry);
    }
    case "view":
      if (!host && me !== G.currentTurn(game)?.judgeId) return;
      G.setViewing(game, m.id);
      return broadcast();
    case "pick":
      if (!me) return;
      G.pick(game, me, m.id);
      return changed("pick", { playerId: me, entryId: m.id });
    case "like":
      if (me && G.like(game, me, m.id, m.on === true)) changed("like", { playerId: me, entryId: m.id, on: m.on === true });
      return;
    case "fun":
      if (me && !silenced && FUN.includes(m.emoji)) toy(ws, 6, { t: "fun", playerId: me, emoji: m.emoji });
      return;
    case "draw": {
      if (!me || silenced || !Array.isArray(m.points)) return;
      const inside = (v: unknown) => typeof v === "number" && v >= 0 && v <= 1;
      const points = m.points.slice(0, 60).filter((p): p is Point => Array.isArray(p) && p.length === 2 && p.every(inside));
      return toy(ws, 1, { t: "draw", playerId: me, points, end: m.end === true });
    }
    case "chat": {
      const text = [...String(m.text ?? "").replace(/[\s\p{Cc}]+/gu, " ").trim()].slice(0, CHAT_LENGTH).join("");
      const now = Date.now();
      // A little slack: two messages can arrive closer together than they were sent.
      if (!me || silenced || !text || !TOY_PHASES.includes(game.phase) || now - ws.data.chatAt < CHAT_EVERY - 500) return;
      ws.data.chatAt = now;
      const id = crypto.randomUUID();
      const voice = canSay(text);
      if (voice) chats.set(id, { gameId: game.id, text });
      logEvent(game, "chat", { playerId: me, chatId: id, text });
      for (const s of sockets) if (s.data.host) send(s, { t: "chat", playerId: me, id, text, voice: voice ? `/voice/chat/${id}` : null });
      return;
    }
    case "vote":
      if (!me || !["ready", "skip", "stop"].includes(m.kind)) return;
      flow.vote(game, m.kind, me);
      logEvent(game, "vote", { playerId: me, kind: m.kind });
      if (!advance()) broadcast();
      return;
    case "next":
      G.next(game, flow.present(game));
      return changed("next");
    case "rounds":
      G.setRounds(game, m.rounds);
      return changed("rounds", { rounds: m.rounds });
    case "mode":
      G.setMode(game, m.mode);
      return changed("mode", { mode: m.mode });
    case "timer":
      G.setTimer(game, m.seconds);
      return changed("timer", { seconds: m.seconds });
    case "start":
      // The laptop can only do this when the leader is not around.
      if (host && admin && connected.has(admin) && !G.photosReady(game)) throw new G.GameError("Nog niet iedereen heeft foto's. Alleen de spelleider kan toch starten.");
      G.start(game, m.rounds, flow.present(game));
      return changed("start", { by, rounds: m.rounds, mode: game.mode });
    case "skip":
      G.skip(game, flow.present(game));
      return changed("skip", { by });
    case "force":
      G.force(game);
      return changed("force");
    case "stop":
      G.stop(game);
      return changed("stop", { by });
    case "remove":
      if (m.id === me) return;
      G.remove(game, m.id, flow.present(game));
      for (const s of sockets) if (s.data.playerId === m.id) s.data.playerId = null;
      updateConnected();
      return changed("remove", { by, playerId: m.id });
    case "newGame": {
      const old = game;
      game = G.newGame(newGameId(), old);
      keepPhotos(old.id);
      return changed("new_game", { by, previous: old.id });
    }
  }
}

// ---------- http ----------

const fail = (status: number, error: string) => Response.json({ error }, { status });

/** `save` gives the address for the original, or null when we already have this photo. */
async function upload(req: Request, save: (player: G.Player, bytes: Uint8Array) => string | null | Promise<string | null>) {
  const player = G.byToken(game, req.headers.get("x-token"));
  if (!player) return fail(401, "Je bent niet meer verbonden met het spel. Ververs de pagina.");
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return fail(400, "Deze foto werkt niet. Kies een andere.");
  try {
    return Response.json({ original: await save(player, bytes) });
  } catch (e) {
    if (e instanceof G.GameError) return fail(409, e.message);
    throw e;
  }
}

/** Only a browser on the laptop itself, via localhost, can control the game. */
function isLaptop(req: Request, srv: Server<SocketData>) {
  const ip = srv.requestIP(req)?.address ?? "";
  const hostname = (req.headers.get("host") ?? "").replace(/:\d+$/, "");
  return ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(ip) && ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
}

const server = Bun.serve<SocketData>({
  port: PORT,
  idleTimeout: 120, // seconds; photo uploads stall on weak Wi-Fi
  hostname: "0.0.0.0",
  maxRequestBodySize: MAX_UPLOAD,
  development: process.env.DEV === "1",
  routes: {
    "/": screenPage,
    "/speel": phonePage,
    "/ws": (req: Request, srv: Server<SocketData>) => {
      const origin = req.headers.get("origin");
      if (origin && new URL(origin).host !== req.headers.get("host")) return fail(403, "Verkeerde herkomst.");
      const data: SocketData = { playerId: null, knownId: null, host: false, ready: false, mayHost: isLaptop(req, srv), toys: { left: 0, at: 0 }, chatAt: 0 };
      return srv.upgrade(req, { data }) ? undefined : fail(400, "WebSocket verwacht.");
    },
    "/api/avatar": {
      POST: (req: Request) => upload(req, (player, bytes) => {
        player.avatar++;
        mkdirSync(join(DATA, "avatars"), { recursive: true });
        writeFileSync(avatarPath(player.id, player.avatar), bytes);
        remember(player);
        changed("avatar", { playerId: player.id });
        return `/api/original?for=avatar&n=${player.avatar}`;
      }),
    },
    "/api/photos": {
      POST: (req: Request) => upload(req, async (_, bytes) => {
        let thumb;
        try { thumb = await toThumb(bytes); } catch { throw new G.GameError("Deze foto werkt niet. Kies een andere."); }
        // Looked up again: a new game may have begun in the meantime.
        const player = G.byToken(game, req.headers.get("x-token"));
        if (!player) throw new G.GameError("Je bent niet meer verbonden met het spel. Ververs de pagina.");
        const id = crypto.randomUUID();
        saveFile(game.id, G.photoFile(id), bytes);
        saveFile(game.id, G.thumbFile(id), thumb);
        if (!G.addPhoto(player, id, Bun.hash(bytes).toString(36))) {
          logEvent(game, "photo_refused", { playerId: player.id, reason: "same photo" });
          return null;
        }
        changed("photo_added", { playerId: player.id, photoId: id, bytes: bytes.length });
        return `/api/original?for=photo&id=${id}`;
      }),
    },
    "/api/original": {
      POST: async (req: Request) => {
        const g = game;
        const player = G.byToken(g, req.headers.get("x-token"));
        const query = new URL(req.url).searchParams;
        const n = Number(query.get("n"));
        const id = query.get("id");
        const ext = (query.get("ext") ?? "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
        const forPhoto = query.get("for") === "photo";
        const allowed = player && (forPhoto ? player.photos?.some((p) => p.id === id) : Number.isInteger(n) && n >= 1 && n <= player.avatar);
        if (!allowed) return fail(403, "Niet toegestaan.");
        const file = forPhoto ? `photos/${id}-original.${ext}` : `avatars/${player.id}-${n}-original.${ext}`;
        const bytes = new Uint8Array(await req.arrayBuffer());
        saveFile(g.id, file, bytes);
        logEvent(g, "original_saved", { playerId: player.id, file, bytes: bytes.length });
        return Response.json({ ok: true });
      },
    },
    "/voice/:kind/:id": async (req: Bun.BunRequest<"/voice/:kind/:id">) => {
      const { kind, id } = req.params;
      const player = game.players.find((p) => p.id === id);
      const path = kind === "phrase" ? phraseFile(id) : kind === "chat" ? await chatClip(id) : player && nameClip(player.name);
      if (!path || !(await Bun.file(path).exists())) return fail(404, "Niet gevonden.");
      return new Response(Bun.file(path));
    },
    "/img/:kind/:id": (req: Bun.BunRequest<"/img/:kind/:id">) => {
      const { kind, id } = req.params;
      const account = kind === "avatar" ? accounts.find((a) => a.id === id && a.avatar) : null;
      const file = G.imageFile(game, kind, id);
      const path = account ? avatarPath(id, account.avatar) : file && pathOf(game.id, file);
      if (!path) return fail(404, "Niet gevonden.");
      return new Response(Bun.file(path), {
        headers: { "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" },
      });
    },
  },
  fetch: () => new Response("Niet gevonden", { status: 404 }),
  websocket: {
    idleTimeout: 60,
    open: (ws) => void sockets.add(ws),
    close(ws) {
      sockets.delete(ws);
      if (speaker === ws) speaker = null;
      const id = ws.data.playerId;
      updateConnected();
      if (id && !connected.has(id)) logEvent(game, "disconnect", { playerId: id });
      broadcast();
    },
    message(ws, raw): void {
      try {
        handle(ws, JSON.parse(String(raw)));
      } catch (e) {
        if (e instanceof G.GameError) return void send(ws, { t: "error", msg: e.message });
        console.error("Bad message", e);
        logEvent(game, "server_error", { error: String(e), playerId: ws.data.playerId });
      }
    },
  },
});

// One unexpected error must not end the party.
for (const event of ["uncaughtException", "unhandledRejection"])
  process.on(event, (e) => console.error("Unexpected error, the game goes on:", e));

// Pick up images that were being made when the server stopped.
if (restored && game.phase === "prompting") {
  for (const e of G.currentTurn(game)!.entries) if (e.status === "making") void generate(e);
}
for (const p of G.active(game)) void prepareVoice(p.name);
if (!hasPhrases()) console.warn(`No announcer lines for voice "${VOICE}". Run: bun run voice`);
logEvent(game, restored ? "server_restart" : "server_start", { mock: MOCK });

console.log(`
  Bananen tegen de Mensheid${MOCK ? " (MOCK: no real images)" : ""}

  Big screen (this laptop):  http://localhost:${server.port}
  Phones (same Wi-Fi):       ${joinUrls().join("\n                             ") || "no network found"}

  ${restored ? `Continuing game ${game.id}. Use NEW_GAME=1 to start clean.` : `Saving to data/games/${game.id}`}
`);
