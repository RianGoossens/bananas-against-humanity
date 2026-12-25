import { afterEach, expect, mock, test } from "bun:test";
import { editImage } from "./images.ts";

const realFetch = globalThis.fetch;
const realSleep = Bun.sleep;
afterEach(() => {
  globalThis.fetch = realFetch;
  Bun.sleep = realSleep;
});
const image = () => Response.json({ data: [{ b64_json: "AAAA", media_type: "image/jpeg" }], usage: { cost: 0.06 } });
const error = (status: number, reason = "") => () => Response.json({ error: { code: status, metadata: { reason } } }, { status });
function replies(...list: (() => Response)[]) {
  Bun.sleep = (async () => {}) as typeof Bun.sleep;
  globalThis.fetch = mock(async () => list.shift()!()) as unknown as typeof fetch;
}

test("waits while OpenRouter is busy with our other images", async () => {
  const busy = error(402, "in_flight_budget_exhausted");
  replies(busy, busy, busy, busy, image);
  const r = await editImage(new Uint8Array(3), "x");
  expect(r.image).not.toBeNull();
  expect(r.fatal).toBe(false);
  expect(r.tries.length).toBe(5);
});

test("an empty account is fatal at once", async () => {
  replies(error(402, "insufficient_credits"));
  const r = await editImage(new Uint8Array(3), "x");
  expect(r).toMatchObject({ image: null, fatal: true });
  expect(r.tries.length).toBe(1);
});

test("a server error is retried once, a refusal is not", async () => {
  replies(error(502), error(502));
  expect((await editImage(new Uint8Array(3), "x")).tries.length).toBe(2);
  replies(error(400));
  expect((await editImage(new Uint8Array(3), "x")).tries.length).toBe(1);
});
