import { expect, test } from "bun:test";
import { ranking } from "../shared/types.ts";
import * as G from "./game.ts";

/** The judge had none ready and chooses one now. */
const photo = (g: G.Game, id: string) => {
  G.addPhoto(g.players.find((p) => p.id === id)!, crypto.randomUUID(), crypto.randomUUID());
  G.playPhoto(g, id);
};

function setup(names = ["An", "Bo", "Cas", "Dirk"], rounds: number | null = 1) {
  const g = G.newGame("t");
  const on = new Set<string>();
  const ps = names.map((n) => G.join(g, n, null, on));
  ps.forEach((p) => on.add(p.id));
  G.start(g, rounds, on);
  return { g, ps, on };
}
const ctx = (on: Set<string>) => ({ connected: on, outage: null, lowCredit: { left: 1, needed: 2 }, joinUrls: [], voice: () => null, accounts: [], knownId: null, present: on, late: new Set<string>(), timeLeft: null, sound: false, votes: { ready: null, skip: null, stop: null } });

function toJudging(g: G.Game) {
  const t = G.currentTurn(g)!;
  photo(g, t.judgeId);
  for (const id of t.participants) {
    const e = G.submitPrompt(g, id, "doe iets")!;
    G.finishEntry(g, e.id, 1, { file: "x.jpg" });
  }
  return t;
}

test("every player is the judge once per round, then the game ends", () => {
  const { g, ps, on } = setup(undefined, 2);
  const judges: string[] = [];
  while (g.phase !== "final") {
    const t = toJudging(g);
    judges.push(t.judgeId);
    expect(g.phase).toBe("judging");
    G.pick(g, t.judgeId, t.order[0]!);
    G.next(g, on);
    if (g.phase === "standings") G.next(g, on);
  }
  expect(judges.length).toBe(8);
  expect(new Set(judges.slice(0, 4)).size).toBe(4);
  expect(ps.reduce((n, p) => n + p.score, 0)).toBe(8);
});

test("infinite mode goes on until stopped", () => {
  const { g, on } = setup(undefined, null);
  for (let i = 0; i < 20; i++) {
    const t = toJudging(g);
    G.pick(g, t.judgeId, t.order[0]!);
    G.next(g, on);
    if (g.phase === "standings") G.next(g, on);
  }
  expect(g.round).toBe(6);
  G.stop(g);
  expect(g.phase).toBe("final");
});

test("makers stay secret until the judge has chosen", () => {
  const { g, ps, on } = setup();
  const t = toJudging(g);
  for (const p of ps) {
    const v = G.viewFor(g, { playerId: p.id, host: false }, ctx(on));
    expect(v.entries.length).toBe(3);
    expect(v.entries.some((e) => "playerId" in e)).toBe(false);
    expect(JSON.stringify(v)).not.toContain(p.token);
  }
  G.pick(g, t.judgeId, t.order[1]!);
  const v = G.viewFor(g, { playerId: ps[1]!.id, host: false }, ctx(on));
  expect(v.entries.every((e) => e.playerId)).toBe(true);
});

test("a second submit is ignored, but a failure allows a retry", () => {
  const { g } = setup();
  const t = G.currentTurn(g)!;
  photo(g, t.judgeId);
  const id = t.participants[0]!;
  const e = G.submitPrompt(g, id, "a")!;
  expect(G.submitPrompt(g, id, "b")).toBeNull();
  G.finishEntry(g, e.id, 1, { error: "nee" });
  expect(G.submitPrompt(g, id, "c")!.attempt).toBe(2);
  G.finishEntry(g, e.id, 1, { file: "stale.jpg" });
  expect(e.status).toBe("making");
});

test("only the judge may choose, once", () => {
  const { g, ps } = setup();
  const t = toJudging(g);
  const other = ps.find((p) => p.id !== t.judgeId)!;
  expect(() => G.pick(g, other.id, t.order[0]!)).toThrow();
  G.pick(g, t.judgeId, t.order[0]!);
  expect(() => G.pick(g, t.judgeId, t.order[0]!)).toThrow();
});

test("removing players never blocks the game", () => {
  const { g, on } = setup();
  const t = G.currentTurn(g)!;
  G.remove(g, t.judgeId, on);
  const t2 = G.currentTurn(g)!;
  expect(t2.n).toBe(2);
  photo(g, t2.judgeId);
  const [a, b] = t2.participants as [string, string];
  G.finishEntry(g, G.submitPrompt(g, a, "x")!.id, 1, { file: "x.jpg" });
  G.remove(g, b, on);
  expect(g.phase).toBe("judging");
});

test("names: duplicates refused, a lost seat can be reclaimed during the game", () => {
  const { g, ps, on } = setup();
  expect(() => G.join(g, "an", null, on)).toThrow();
  on.delete(ps[0]!.id);
  expect(G.join(g, "an", null, on)).toBe(ps[0]!);
});

test("an earlier account can join a new game once, with its own id", () => {
  const g = G.newGame("new");
  const on = new Set<string>();
  const account = { id: "x", token: "tok", name: "Oma", avatar: 2 };
  const p = G.rejoin(g, account, on);
  expect(p).toMatchObject({ id: "x", token: "tok", avatar: 2, score: 0 });
  on.add("x");
  expect(() => G.rejoin(g, account, on)).toThrow();
  on.clear();
  p.score = 3;
  expect(G.rejoin(g, account, on)).toBe(p);
  expect(g.players.length).toBe(1);
});

test("likes: not your own, not by the judge, once each, secret until the choice", () => {
  const { g, ps, on } = setup();
  const t = toJudging(g);
  const [a, b, c] = t.participants as [string, string, string];
  const of = (id: string) => t.entries.find((e) => e.playerId === id)!;
  expect(t.viewing).toBe(t.order[0]!); // the first one gets the whole screen too
  expect(G.like(g, a, of(a).id, true)).toBe(false);
  expect(G.like(g, t.judgeId, of(a).id, true)).toBe(false);
  G.like(g, b, of(a).id, true);
  G.like(g, b, of(a).id, true);
  G.like(g, c, of(a).id, true);
  G.like(g, a, of(b).id, true);
  G.like(g, a, of(c).id, true);
  G.like(g, a, of(c).id, false);
  for (const p of ps) {
    const v = G.viewFor(g, { playerId: p.id, host: false }, ctx(on));
    expect(v.entries.some((e) => "likes" in e || "playerId" in e)).toBe(false);
    expect(v.entries.find((e) => e.id === of(a).id)!.liked).toBe(p.id === b || p.id === c);
    expect(v.audience).toEqual([]);
  }
  G.pick(g, t.judgeId, of(b).id);
  // Still open after the choice, by the same rules, and it does not change the score.
  expect(G.like(g, b, of(c).id, true)).toBe(true);
  expect(G.like(g, b, of(b).id, true)).toBe(false);
  expect(G.like(g, t.judgeId, of(c).id, true)).toBe(false);
  G.stop(g);
  expect(G.like(g, a, of(c).id, true)).toBe(false);
  const v = G.viewFor(g, { playerId: null, host: true }, ctx(on));
  expect(v.audience.map((w) => [w.playerId, w.likes])).toEqual([[a, 2]]);
  expect(v.players.find((p) => p.id === a)!.score).toBe(0);
});

test("an absent judge is passed over and can still have a turn later in the round", () => {
  const { g, ps, on } = setup();
  const first = G.currentTurn(g)!.judgeId;
  expect(G.settle(g, on)).toBe(false);
  on.delete(first);
  expect(G.settle(g, on)).toBe(true);
  expect(g.phase).toBe("photo");
  expect(G.currentTurn(g)!.judgeId).not.toBe(first);
  on.add(first);
  const judges: string[] = [];
  while (g.phase !== "final") {
    const t = toJudging(g);
    judges.push(t.judgeId);
    G.pick(g, t.judgeId, t.order[0]!);
    G.next(g, on);
  }
  expect(judges.length).toBe(ps.length);
  expect(new Set(judges).size).toBe(ps.length);
});

test("people who stay away are called last, once, and never block the end", () => {
  const { g, ps, on } = setup();
  on.delete(ps[1]!.id);
  on.delete(ps[2]!.id);
  const judges: string[] = [];
  while (g.phase !== "final" && judges.length < 10) {
    const t = G.currentTurn(g)!;
    judges.push(g.players.find((p) => p.id === t.judgeId)!.name);
    if (on.has(t.judgeId)) {
      photo(g, t.judgeId);
      for (const id of t.participants.filter((id) => on.has(id))) G.finishEntry(g, G.submitPrompt(g, id, "x")!.id, 1, { file: "x" });
      expect(g.phase).toBe("prompting");
      G.settle(g, on);
      G.pick(g, t.judgeId, t.order[0]!);
      G.next(g, on);
    } else expect(G.settle(g, on)).toBe(true);
  }
  expect(judges).toEqual(["An", "Dirk", "Bo", "Cas"]);
});

test("the likes decide when the judge leaves", () => {
  const { g, on } = setup();
  const t = toJudging(g);
  const [a, b, c] = t.participants as [string, string, string];
  const of = (id: string) => t.entries.find((e) => e.playerId === id)!.id;
  G.like(g, a, of(c), true);
  G.like(g, b, of(c), true);
  on.delete(t.judgeId);
  expect(G.settle(g, on)).toBe(true);
  expect(g.phase).toBe("result");
  expect(t.winner).toBe(of(c));
});

test("an image that is still being made is waited for, even if its player left", () => {
  const { g, on } = setup(["An", "Bo", "Cas"]);
  const t = G.currentTurn(g)!;
  photo(g, t.judgeId);
  const [a, b] = t.participants as [string, string];
  G.finishEntry(g, G.submitPrompt(g, a, "x")!.id, 1, { file: "x" });
  const e = G.submitPrompt(g, b, "y")!;
  on.delete(b);
  expect(G.settle(g, on)).toBe(false);
  G.finishEntry(g, e.id, 1, { file: "y" });
  expect(g.phase).toBe("judging");
  expect(t.order.length).toBe(2);
});

test("ties share a rank", () => {
  const p = (name: string, score: number) => ({ id: name, name, score, avatar: null, voice: null, connected: true, photos: 0, silenced: false });
  expect(ranking([p("a", 1), p("b", 3), p("c", 3), p("d", 0)]).map((r) => r.rank)).toEqual([1, 1, 3, 4]);
});

test("standings come after every round except the last", () => {
  const { g, on } = setup(["An", "Bo"], 2);
  const phases: G.Game["phase"][] = [];
  for (let i = 0; i < 4; i++) {
    const t = toJudging(g);
    G.pick(g, t.judgeId, t.order[0]!);
    G.next(g, on);
    phases.push(g.phase);
    if (g.phase !== "standings") continue;
    expect(g.round).toBe(1);
    G.next(g, on);
    expect(`${g.phase} ${g.round}`).toBe("photo 2");
  }
  expect(phases).toEqual(["photo", "standings", "photo", "final"]);
});

test("a slow judge gets one more chance, after everyone else", () => {
  const { g, ps, on } = setup();
  const slow = new Set([ps[0]!.id, ps[1]!.id]);
  const judges: string[] = [];
  while (g.phase !== "final" && judges.length < 20) {
    const t = G.currentTurn(g)!;
    judges.push(g.players.find((p) => p.id === t.judgeId)!.name);
    if (slow.has(t.judgeId)) G.stopWaiting(g, on);
    else {
      toJudging(g);
      G.pick(g, t.judgeId, t.order[0]!);
      G.next(g, on);
    }
  }
  expect(judges).toEqual(["An", "Bo", "Cas", "Dirk", "An", "Bo"]);
});

test("removing everyone but the judge ends the game", () => {
  const { g, ps, on } = setup();
  photo(g, ps[0]!.id);
  for (const p of ps.slice(1)) G.remove(g, p.id, on);
  expect(g.phase).toBe("final");
});

const give = (p: G.Player, ...ids: string[]) => ids.forEach((id) => G.addPhoto(p, id, id));

test("turns start with a random photo of the judge, and none comes back", () => {
  const g = G.newGame("t");
  const on = new Set<string>();
  const ps = ["An", "Bo"].map((n) => G.join(g, n, null, on));
  ps.forEach((p, i) => { on.add(p.id); give(p, `${i}a`, `${i}b`, `${i}c`); });
  G.start(g, 3, on);
  const seen: string[] = [];
  while (g.phase !== "final") {
    expect(g.phase).toBe("prompting");
    const t = G.currentTurn(g)!;
    expect(t.photoId[0]).toBe(String(ps.findIndex((p) => p.id === t.judgeId)));
    seen.push(t.photoId);
    const e = G.submitPrompt(g, t.participants[0]!, "x")!;
    G.finishEntry(g, e.id, 1, { file: "x.jpg" });
    G.pick(g, t.judgeId, e.id);
    G.next(g, on);
    if ((g.phase as string) === "standings") G.next(g, on);
  }
  expect(seen.toSorted()).toEqual(["0a", "0b", "0c", "1a", "1b", "1c"]);
});

test("the same photo is refused, also after it was played in this game, and unused ones move to the next game", () => {
  const g = G.newGame("t");
  const on = new Set<string>();
  const [an, bo] = ["An", "Bo"].map((n) => G.join(g, n, null, on)) as [G.Player, G.Player];
  on.add(an.id).add(bo.id);
  give(an, "1");
  expect(G.addPhoto(an, "2", "1")).toBeNull();
  expect(G.addPhoto(bo, "2", "1")).not.toBeNull();
  G.start(g, 1, on);
  expect(G.addPhoto(an, "3", "1")).toBeNull();
  expect(G.removePhoto(an, "1")).toBe(false);
  give(an, "4");
  const again = G.newGame("u", g);
  expect(again.players.map((p) => G.unused(p).map((x) => x.id))).toEqual([["4"], ["2"]]);
  // Refusing a played photo in a new game only confused people.
  expect(G.addPhoto(again.players[0]!, "5", "1")).not.toBeNull();
});

test("phones hear how many photos they need, and only see their own", () => {
  const g = G.newGame("t");
  const on = new Set<string>();
  const [an, bo] = ["An", "Bo"].map((n) => G.join(g, n, null, on)) as [G.Player, G.Player];
  on.add(an.id).add(bo.id);
  const see = (p: G.Player) => G.viewFor(g, { playerId: p.id, host: false }, ctx(on));
  G.setRounds(g, 3);
  give(an, "geheim");
  expect([see(an).photosWanted, see(an).photos.length, see(bo).photos.length]).toEqual([3, 1, 0]);
  expect(JSON.stringify(see(bo))).not.toContain("geheim");
  G.start(g, 3, on);
  expect([see(an).photosWanted, see(bo).photosWanted]).toEqual([2, 3]);
  g.rounds = null;
  expect(see(an).photosWanted).toBe(1);
});

test("a judge who added photos but left does not lose the turn", () => {
  const { g, ps, on } = setup();
  expect(g.phase).toBe("photo");
  give(ps[0]!, "a");
  G.stopWaiting(g, on);
  expect([g.phase, G.currentTurn(g)!.judgeId, G.currentTurn(g)!.photoId]).toEqual(["prompting", ps[0]!.id, "a"]);
});

test("nobody ever gets the prompt of someone else, also not at the end", () => {
  const { g, ps, on } = setup(["An", "Bo", "Cas"], 1);
  const check = () => {
    for (const p of [...ps, null]) {
      const seen = JSON.stringify(G.viewFor(g, { playerId: p?.id ?? null, host: !p }, ctx(on)));
      for (const other of ps) if (other !== p) expect(seen).not.toContain(`geheim van ${other.name}`);
    }
  };
  while (g.phase !== "final") {
    const t = G.currentTurn(g)!;
    photo(g, t.judgeId);
    for (const id of t.participants) {
      const e = G.submitPrompt(g, id, `geheim van ${ps.find((p) => p.id === id)!.name}`)!;
      check();
      G.finishEntry(g, e.id, 1, { file: "x.jpg" });
    }
    check();
    G.like(g, t.participants[0]!, t.entries[1]!.id, true);
    G.pick(g, t.judgeId, t.order[0]!);
    check();
    G.next(g, on);
  }
  check();
  expect(G.viewFor(g, { playerId: null, host: true }, ctx(on)).audience.length).toBeGreaterThan(0);
});

test("the audience prize goes to the most likes in total, with the three best photos", () => {
  const g = G.newGame("t");
  const [an, bo, cas] = ["An", "Bo", "Cas"].map((n) => G.join(g, n, null, new Set())) as [G.Player, G.Player, G.Player];
  const entry = (p: G.Player, id: string, likes: number): G.Entry =>
    ({ id, playerId: p.id, prompt: "x", status: "done", attempt: 1, file: "x.jpg", error: null, likes: Array.from({ length: likes }, (_, i) => `${i}`) });
  const turn = (n: number, ...entries: G.Entry[]): G.Turn =>
    ({ n, round: 1, judgeId: cas.id, photoId: `p${n}`, photo: "p.jpg", participants: [], entries, order: [], viewing: null, winner: null });
  // Bo has the single most liked photo, An the most likes together.
  g.turns = [turn(1, entry(an, "a1", 1), entry(bo, "b1", 5)), turn(2, entry(an, "a2", 3)), turn(3, entry(an, "a3", 2)), turn(4, entry(an, "a4", 2), entry(bo, "b2", 0))];
  g.phase = "final";
  const prize = () => G.viewFor(g, { playerId: null, host: true }, ctx(new Set())).audience;
  expect(prize()).toEqual([{ playerId: an.id, likes: 8, photos: [{ url: "/img/entry/a2", likes: 3 }, { url: "/img/entry/a3", likes: 2 }, { url: "/img/entry/a4", likes: 2 }] }]);
  g.turns.push(turn(5, entry(bo, "b3", 3)));
  expect(prize().map((w) => [w.playerId, w.likes, w.photos.length])).toEqual([[an.id, 8, 3], [bo.id, 8, 2]]);
});

/** A chain game in which everyone chose one photo, named after its owner. */
function chain(rounds: number | null, names = ["An", "Bo", "Cas"]) {
  const g = G.newGame("t");
  const on = new Set<string>();
  const ps = names.map((n) => G.join(g, n, null, on));
  for (const p of ps) { on.add(p.id); G.addPhoto(p, `photo-${p.name}`, p.name); }
  G.setMode(g, "chain");
  G.start(g, rounds, on);
  return { g, ps, on };
}
/** Everyone makes something; the judge picks the first. Returns the winning file. */
function playTurn(g: G.Game, on: Set<string>) {
  const t = G.currentTurn(g)!;
  for (const id of t.participants) G.finishEntry(g, G.submitPrompt(g, id, "x")!.id, 1, { file: `turns/${t.n}/${id}.jpg` });
  G.pick(g, t.judgeId, t.order[0]!);
  const file = t.entries.find((e) => e.id === t.winner)!.file!;
  G.next(g, on);
  if (g.phase === "standings") G.next(g, on);
  return file;
}

test("chain: each judge goes on with the winner of their own previous turn", () => {
  const { g, ps, on } = chain(3);
  const won = new Map<string, string>();
  const ids: string[] = [];
  while (g.phase !== "final") {
    const t = G.currentTurn(g)!;
    const judge = ps.find((p) => p.id === t.judgeId)!;
    expect(g.phase).toBe("prompting"); // nobody ever has to choose a photo again
    expect(t.photo).toBe(won.get(judge.id) ?? G.photoFile(`photo-${judge.name}`));
    expect(G.imageFile(g, "photo", t.photoId)).toBe(t.photo);
    const view = G.viewFor(g, { playerId: judge.id, host: false }, ctx(on));
    expect([view.photosWanted, view.continued]).toEqual([0, t.round > 1]);
    ids.push(t.photoId);
    won.set(judge.id, playTurn(g, on));
  }
  expect(new Set(ids).size).toBe(9);
});

test("chain: a turn without a winner is played again, unless every edit was refused", () => {
  const { g, ps, on } = chain(null, ["An", "Bo"]);
  G.skip(g, on); // An: nobody made anything
  const bo = G.currentTurn(g)!;
  G.finishEntry(g, G.submitPrompt(g, ps[0]!.id, "x")!.id, 1, { error: "refused" });
  const see = () => G.viewFor(g, { playerId: ps[1]!.id, host: false }, ctx(on)).photosWanted;
  expect([bo.judgeId, see()]).toEqual([ps[1]!.id, 0]);
  G.skip(g, on);
  expect([g.phase, see()]).toEqual(["standings", 1]);
  G.next(g, on);
  expect(G.currentTurn(g)!.photo).toBe(G.photoFile("photo-An"));
  const file = playTurn(g, on);
  expect([g.phase, G.currentTurn(g)!.judgeId]).toEqual(["photo", ps[1]!.id]);
  photo(g, ps[1]!.id);
  playTurn(g, on);
  // Refused later on: back to the last winner, not to a new photo.
  G.finishEntry(g, G.submitPrompt(g, ps[1]!.id, "x")!.id, 1, { error: "refused" });
  expect(G.currentTurn(g)!.photo).toBe(file);
  G.skip(g, on);
  playTurn(g, on);
  expect(G.currentTurn(g)!.photo).toBe(file);
});

test("the mode is only set in the lobby, asks for one photo, and stays for the next game", () => {
  const g = G.newGame("t");
  const an = G.join(g, "An", null, new Set());
  G.join(g, "Bo", null, new Set());
  G.setRounds(g, 4);
  const wanted = () => G.viewFor(g, { playerId: an.id, host: false }, ctx(new Set())).photosWanted;
  expect(wanted()).toBe(4);
  G.setMode(g, "chain");
  expect(wanted()).toBe(1);
  expect(() => G.setMode(g, "x" as never)).toThrow();
  G.start(g, 4, new Set());
  G.setMode(g, "classic");
  expect([g.mode, G.newGame("u", g).mode]).toEqual(["chain", "chain"]);
});

test("the slideshow at the end has every finished result, only for the big screen and without prompts", () => {
  const { g, on } = setup();
  const t = toJudging(g);
  G.pick(g, t.judgeId, t.order[0]!);
  const view = (host: boolean) => G.viewFor(g, { playerId: host ? null : t.judgeId, host }, ctx(on));
  expect(view(true).slides).toEqual([]);
  G.next(g, on);
  const t2 = G.currentTurn(g)!;
  photo(g, t2.judgeId);
  const [a, b] = t2.participants as [string, string];
  G.finishEntry(g, G.submitPrompt(g, a, "geheim")!.id, 1, { file: "y.jpg" });
  G.finishEntry(g, G.submitPrompt(g, b, "geheim")!.id, 1, { error: "nee" });
  G.remove(g, a, on);
  G.stop(g);
  const { slides } = view(true);
  expect(slides.length).toBe(4);
  expect(slides.at(-1)).toMatchObject({ playerId: a, name: g.players.find((p) => p.id === a)!.name, continued: false });
  expect(JSON.stringify(slides)).not.toContain("geheim");
  expect(view(false).slides).toEqual([]);
});

test("the first player leads, and someone else takes over when they are removed", () => {
  const { g, ps, on } = setup();
  const [an, bo, cas] = ps as [G.Player, G.Player, G.Player];
  expect(G.adminOf(g)).toBe(an.id);
  on.delete(bo.id);
  G.remove(g, an.id, on);
  expect(G.adminOf(g)).toBe(cas.id); // Bo is not around
  G.join(g, "An", an.token, on);
  expect(G.adminOf(g)).toBe(cas.id);
  G.setAdmin(g, bo.id);
  G.setAdmin(g, "nobody");
  G.stop(g);
  expect(G.adminOf(G.newGame("next", g))).toBe(bo.id);
});

test("the leader can move on in every phase", () => {
  const { g, ps, on } = setup();
  const first = G.currentTurn(g)!.judgeId;
  G.goOn(g, on); // no photo chosen: another judge
  expect([g.phase, G.currentTurn(g)!.judgeId === first]).toEqual(["photo", false]);
  const t = G.currentTurn(g)!;
  photo(g, t.judgeId);
  expect(() => G.goOn(g, on)).toThrow("Er is nog geen foto klaar.");
  const [a, b] = t.participants as [string, string];
  G.finishEntry(g, G.submitPrompt(g, a, "x")!.id, 1, { file: "x.jpg" });
  G.submitPrompt(g, b, "x");
  G.goOn(g, on);
  expect([g.phase, t.order.length]).toEqual(["judging", 1]);
  G.goOn(g, on);
  expect([g.phase, t.winner]).toEqual(["result", t.order[0]!]);
  G.goOn(g, on);
  expect(g.turns.length).toBe(3);
  expect(ps.length).toBe(4);
});

test("being silenced lasts into the next game, and others do not see it", () => {
  const { g, ps, on } = setup();
  G.silence(g, ps[2]!.id, true);
  const seenBy = (i: number) => G.viewFor(g, { playerId: ps[i]!.id, host: false }, ctx(on)).players[2]!.silenced;
  expect([seenBy(0), seenBy(1), seenBy(2)]).toEqual([true, false, true]);
  const again = G.newGame("next", g);
  expect(again.players[2]!.silenced).toBe(true);
  G.silence(again, ps[2]!.id, false);
  expect(again.players[2]!.silenced).toBe(false);
});

test("photos are ready when everyone has one per round", () => {
  const g = G.newGame("t");
  const ps = ["An", "Bo"].map((n) => G.join(g, n, null, new Set()));
  G.setRounds(g, 2);
  for (const p of ps) G.addPhoto(p, crypto.randomUUID(), "a");
  expect(G.photosReady(g)).toBe(false);
  for (const p of ps) G.addPhoto(p, crypto.randomUUID(), "b");
  expect(G.photosReady(g)).toBe(true);
});

test("only the laptop and the leader hear about low credit", () => {
  const { g, ps, on } = setup();
  const low = (playerId: string | null, host: boolean) => !!G.viewFor(g, { playerId, host }, ctx(on)).lowCredit;
  expect([low(null, true), low(ps[0]!.id, false), low(ps[1]!.id, false), low(null, false)]).toEqual([true, true, false, false]);
});

test("the images still needed shrink as the game goes on", () => {
  const { g, on } = setup(["An", "Bo", "Cas"], 2);
  expect(G.imagesLeft(G.newGame("next", g))).toBe(12);
  expect(G.imagesLeft(g)).toBe(10); // the first turn is being played
  toJudging(g);
  G.skip(g, on);
  expect(G.imagesLeft(g)).toBe(8);
  G.stop(g);
  expect(G.imagesLeft(g)).toBe(0);
});
