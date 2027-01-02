import sharp from "sharp";
import type { Outage } from "../shared/types.ts";
import { isBusy402, outageOf, retryDelay } from "./openrouter.ts";

// Image edits through OpenRouter. API notes: .claude/skills/openrouter-images/SKILL.md
const MODEL = process.env.IMAGE_MODEL || "google/gemini-nano-banana-3";
const RESOLUTION = process.env.IMAGE_RESOLUTION || "2K";
export const MOCK = process.env.MOCK_IMAGES === "1";
const TIMEOUT_MS = 120_000;
/** Keep waiting this long for a free slot at OpenRouter. */
const BUSY_MS = 180_000;

/** What browsers get to see. The full result stays on disk. */
export const toWebJpeg = (bytes: Uint8Array) =>
  sharp(bytes).rotate().resize(1920, 1920, { fit: "inside", withoutEnlargement: true }).flatten({ background: "#fff" }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();

/** For the overview of someone's own photos: phones choke on dozens of full ones. */
export const toThumb = (bytes: Uint8Array) => sharp(bytes).resize(320, 320, { fit: "cover" }).jpeg({ quality: 75 }).toBuffer();

interface Try { startedAt: string; ms: number; status: number | null; error?: unknown; cost?: number }
export interface EditResult {
  model: string;
  resolution: string;
  tries: Try[];
  cost: number;
  image: { bytes: Uint8Array; ext: string } | null;
  /** The key or credit is the problem, so every later call fails too. */
  outage: Outage | null;
}

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export async function editImage(photo: Uint8Array, prompt: string): Promise<EditResult> {
  if (MOCK) return mockEdit(photo, prompt);
  const result: EditResult = { model: MODEL, resolution: RESOLUTION, tries: [], cost: 0, image: null, outage: null };
  const body = JSON.stringify({
    model: MODEL,
    prompt,
    resolution: RESOLUTION,
    input_references: [{ type: "image_url", image_url: { url: `data:image/jpeg;base64,${Buffer.from(photo).toString("base64")}` } }],
  });
  const begin = Date.now();
  let failures = 0;
  while (true) {
    let wait = 1500;
    let busy = false;
    const started = Date.now();
    const attempt: Try = { startedAt: new Date(started).toISOString(), ms: 0, status: null };
    result.tries.push(attempt);
    try {
      const res = await fetch("https://openrouter.ai/api/v1/images", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      attempt.status = res.status;
      const text = await res.text();
      let json: any = null;
      try { json = JSON.parse(text); } catch {}
      attempt.cost = json?.usage?.cost;
      result.cost += attempt.cost ?? 0;
      const image = json?.data?.[0];
      if (res.ok && image?.b64_json) {
        result.image = { bytes: Buffer.from(image.b64_json, "base64"), ext: EXT[image.media_type] ?? "png" };
      } else {
        attempt.error = text.slice(0, 4000);
        busy = isBusy402(res.status, text) && Date.now() - begin < BUSY_MS;
        if (busy) wait = retryDelay(res, result.tries.length);
        result.outage = busy ? null : outageOf(res.status, text);
      }
    } catch (e) {
      attempt.error = String(e);
    }
    attempt.ms = Date.now() - started;
    const retry = attempt.status === null || attempt.status === 429 || attempt.status >= 500;
    if (result.image) break;
    if (!busy && (!retry || ++failures >= 2)) break;
    await Bun.sleep(wait);
  }
  return result;
}

/** Free stand-in: the photo with the prompt stamped on it. Fails when the prompt contains FAIL. */
async function mockEdit(photo: Uint8Array, prompt: string): Promise<EditResult> {
  const ms = 400 + Math.random() * 1600;
  await Bun.sleep(ms);
  const fail = prompt.includes("FAIL");
  const esc = prompt.slice(0, 40).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const hue = Math.floor(Math.random() * 360);
  const { width: w = 1152, height: h = 864 } = await sharp(photo).metadata();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#222"/><image href="data:image/jpeg;base64,${Buffer.from(photo).toString("base64")}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/><rect width="${w}" height="${h}" fill="hsl(${hue} 80% 50% / .4)"/><text x="${w / 2}" y="${h / 2}" font-size="${w / 20}" font-family="sans-serif" font-weight="bold" fill="#fff" text-anchor="middle">MOCK: ${esc}</text></svg>`;
  return {
    model: "mock", resolution: RESOLUTION, cost: 0, outage: null,
    tries: [{ startedAt: new Date().toISOString(), ms: Math.round(ms), status: fail ? 400 : 200, ...(fail ? { error: "mock failure" } : {}) }],
    image: fail ? null : { bytes: await sharp(Buffer.from(svg), { unlimited: true }).jpeg().toBuffer(), ext: "jpg" },
  };
}
