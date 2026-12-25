import { afterEach, expect, setSystemTime, test } from "bun:test";
import { Flow } from "./flow.ts";
import * as G from "./game.ts";

/** The judge had none ready and chooses one now. */
const photo = (g: G.Game, id: string) => {
  G.addPhoto(g.players.find((p) => p.id === id)!, crypto.randomUUID(), crypto.randomUUID());
  G.playPhoto(g, id);
};

const T0 = Date.parse("2026-12-24T18:00:00Z");
const at = (seconds: number) => setSystemTime(new Date(T0 + seconds * 1000));
afterEach(() => void setSystemTime());

function setup(rounds: number | null = 1) {
  at(0);
  const g = G.newGame("t");
  const on = new Set<string>();
  const flow = new Flow(on);
  const ps = ["An", "Bo", "Cas", "Dirk"].map((n) => G.join(g, n, null, on));
  const set = (...list: G.Player[]) => {
    on.clear();
    for (const p of list) on.add(p.id);
    flow.connectionsChanged(g);
  };
  set(...ps);
  G.start(g, rounds, on);
  flow.step(g);
  return { g, ps, flow, set };
}
function submitAll(g: G.Game) {
  const t = G.currentTurn(g)!;
  photo(g, t.judgeId);
  for (const id of t.participants) G.finishEntry(g, G.submitPrompt(g, id, "x")!.id, 1, { file: "x.jpg" });
  return t;
}

test("after an outage the first phone back does not leave the others behind", () => {
  const { g, ps, flow, set } = setup();
  set();
  at(300);
  flow.step(g);
  set(ps[1]!);
  flow.step(g);
  expect(flow.present(g).size).toBe(4);
  expect(G.currentTurn(g)!.judgeId).toBe(ps[0]!.id);
  set(ps[1]!, ps[2]!);
  at(361);
  expect(flow.step(g)).toBe("player_away");
  expect(G.currentTurn(g)!.judgeId).toBe(ps[1]!.id);
});

test("a judge who is gone before judging leaves the others time to like", () => {
  const { g, ps, flow, set } = setup();
  set(ps[1]!, ps[2]!, ps[3]!);
  at(59);
  const t = submitAll(g);
  at(100);
  expect(flow.step(g)).toBe(null);
  expect(g.phase).toBe("judging");
  G.like(g, ps[1]!.id, t.entries[1]!.id, true);
  at(161);
  flow.step(g);
  expect(t.winner).toBe(t.entries[1]!.id);
});

test("standings go on by themselves, and an infinite game can stop there", () => {
  const { g, ps, flow } = setup(null);
  for (let i = 0; i < 4; i++) {
    const t = submitAll(g);
    G.pick(g, t.judgeId, t.order[0]!);
    for (const p of ps) flow.vote(g, "ready", p.id);
    flow.step(g);
  }
  expect(g.phase).toBe("standings");
  expect(flow.view(g, "ready", ps[0]!.id)).toEqual({ count: 0, needed: 4, mine: false });
  expect(flow.view(g, "stop", ps[0]!.id)?.needed).toBe(3);
  at(21);
  flow.step(g);
  expect([g.phase, g.round]).toEqual(["photo", 2]);
});

test("a locked phone does not cost someone their turn as judge", () => {
  const { g, ps, flow, set } = setup();
  const [an, bo, cas, dirk] = ps as [G.Player, G.Player, G.Player, G.Player];
  for (let i = 0; i < 3; i++) {
    const t = submitAll(g);
    if (i === 2) set(an, bo, cas);
    at(i === 2 ? 100 : 0);
    G.pick(g, t.judgeId, t.order[0]!);
    for (const p of ps) flow.vote(g, "ready", p.id);
    flow.step(g);
  }
  expect(g.phase).toBe("photo");
  expect(G.currentTurn(g)!.judgeId).toBe(dirk.id);
  at(150);
  expect(flow.step(g)).toBe(null);
  set(...ps);
  at(300);
  expect(flow.step(g)).toBe(null);
  photo(g, dirk.id);
  expect(g.phase).toBe("prompting");
});

test("when every image fails the judge can move on from their phone", () => {
  const { g, ps, flow } = setup();
  const t = G.currentTurn(g)!;
  photo(g, t.judgeId);
  flow.step(g);
  const fail = (id: string) => G.finishEntry(g, G.submitPrompt(g, id, "x")!.id, 1, { error: "nee" });
  fail(ps[1]!.id);
  fail(ps[2]!.id);
  at(61);
  expect(flow.view(g, "skip", t.judgeId)).toBe(null); // someone is still typing
  fail(ps[3]!.id);
  expect(flow.view(g, "skip", t.judgeId)?.needed).toBe(1);
  flow.vote(g, "skip", t.judgeId);
  expect(flow.step(g)).toBe("voted_skip");
  expect(`${g.phase} ${g.turns.length}`).toBe("photo 2");
});
