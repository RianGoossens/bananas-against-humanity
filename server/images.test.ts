import { afterEach, expect, mock, test } from "bun:test";
import { editImage } from "./images.ts";
import { creditLeft } from "./openrouter.ts";

const realFetch = globalThis.fetch;
const realSleep = Bun.sleep;
afterEach(() => {
  globalThis.fetch = realFetch;
  Bun.sleep = realSleep;
});
const image = () => Response.json({ data: [{ b64_json: "AAAA", media_type: "image/jpeg" }], usage: { cost: 0.06 } });
const error = (status: number, reason = "", limit_source = "") => () => Response.json({ error: { code: status, metadata: { reason, limit_source } } }, { status });
function replies(...list: (() => Response)[]) {
  Bun.sleep = (async () => {}) as typeof Bun.sleep;
  globalThis.fetch = mock(async () => list.shift()!()) as unknown as typeof fetch;
}

test("waits while OpenRouter is busy with our other images", async () => {
  const busy = error(402, "in_flight_budget_exhausted");
  replies(busy, busy, busy, busy, image);
  const r = await editImage(new Uint8Array(3), "x");
  expect(r.image).not.toBeNull();
  expect(r.outage).toBeNull();
  expect(r.tries.length).toBe(5);
});

test("an empty account is fatal at once", async () => {
  replies(error(402, "insufficient_credits"));
  const r = await editImage(new Uint8Array(3), "x");
  expect(r).toMatchObject({ image: null, outage: "credit" });
  expect(r.tries.length).toBe(1);
});

test("a spent key limit stops everything, another 403 only this image", async () => {
  replies(error(403, "", "openrouter_key_limit"));
  expect(await editImage(new Uint8Array(3), "x")).toMatchObject({ image: null, outage: "limit" });
  replies(error(403, "moderation"));
  expect(await editImage(new Uint8Array(3), "x")).toMatchObject({ image: null, outage: null });
  replies(error(401));
  expect(await editImage(new Uint8Array(3), "x")).toMatchObject({ image: null, outage: "key" });
});

test("the lowest of the key limit and the account counts as credit", async () => {
  const data = (d: object) => () => Response.json({ data: d });
  replies(data({ limit_remaining: 3 }), data({ total_credits: 20, total_usage: 12 }));
  expect(await creditLeft()).toBe(3);
  replies(data({ limit_remaining: null }), data({ total_credits: 20, total_usage: 12 }));
  expect(await creditLeft()).toBe(8);
  replies(data({ limit_remaining: null }), error(403));
  expect(await creditLeft()).toBeNull();
});

test("a server error is retried once, a refusal is not", async () => {
  replies(error(502), error(502));
  expect((await editImage(new Uint8Array(3), "x")).tries.length).toBe(2);
  replies(error(400));
  expect((await editImage(new Uint8Array(3), "x")).tries.length).toBe(1);
});
