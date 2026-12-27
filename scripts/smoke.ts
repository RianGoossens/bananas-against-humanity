// Plays one turn against a running game with fake images. Used to try the download on every system.
const port = process.env.PORT || "3000";
const http = `http://localhost:${port}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(what: string, ok: () => unknown, seconds = 30) {
  for (let i = 0; i < seconds * 10; i++) {
    if (await ok()) return console.log("ok", what);
    await sleep(100);
  }
  console.error("FAILED:", what);
  process.exit(1);
}
const answers = (path: string) => fetch(http + path).then((r) => r.ok, () => false);

class Client {
  view: any;
  token = "";
  constructor(private ws = new WebSocket(`ws://localhost:${port}/ws`)) {
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data));
      if (m.t === "state") this.view = m.view;
      if (m.t === "welcome") this.token = m.token;
    };
  }
  send(m: object) { this.ws.send(JSON.stringify(m)); }
  async open(host: boolean) {
    while (this.ws.readyState !== WebSocket.OPEN) await sleep(20);
    this.send({ t: "hello", token: null, host });
  }
}

await until("game started", () => answers("/speel"), 240);
await until("big screen page", () => answers("/"));
const clip = await fetch(`${http}/voice/phrase/welcome`).then((r) => r.arrayBuffer());
await until("announcer audio is real", () => clip.byteLength > 5000);
const { default: sharp } = await import("sharp");
const host = new Client();
await host.open(true);
const players = [new Client(), new Client()];
for (const [i, p] of players.entries()) {
  await p.open(false);
  p.send({ t: "join", name: `Test ${i + 1}`, token: null });
  await until(`player ${i + 1} joined`, () => p.token);
  const photo = await sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 90 * i, g: 120, b: 60 } } }).jpeg().toBuffer();
  const res = await fetch(`${http}/api/photos`, { method: "POST", headers: { "x-token": p.token }, body: new Uint8Array(photo) });
  await until(`photo ${i + 1} stored`, () => res.ok);
}
host.send({ t: "start", rounds: 1 });
await until("photo shown", () => host.view.phase === "prompting");
const judge = players.find((p) => p.view.meId === host.view.judgeId)!;
const maker = players.find((p) => p !== judge)!;
maker.send({ t: "prompt", text: "test", turn: 1 });
await until("image made", () => judge.view.phase === "judging");
judge.send({ t: "pick", id: judge.view.entries[0].id });
await until("winner chosen", () => host.view.phase === "result" && host.view.players.some((p: any) => p.score === 1));
process.exit(0);
export {};
