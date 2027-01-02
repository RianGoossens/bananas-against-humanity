import type { Outage } from "../shared/types.ts";

/** OpenRouter caps the cost of requests running at once, more tightly when credit is low. That 402 passes by itself. */
export function isBusy402(status: number, body: string) {
  return status === 402 && body.includes("in_flight_budget_exhausted");
}

/** How long to wait before trying again, spread out so waiting requests do not collide. */
export function retryDelay(res: Response, attempt: number) {
  const asked = Number(res.headers.get("retry-after")) * 1000;
  return Math.min(20_000, Math.max(asked || 0, 1500 * (attempt + 1))) + Math.random() * 1000;
}

const SPENT = ["openrouter_key_limit", "openrouter_guardrail_budget", "openrouter_workspace_budget"];

/** Why every later call will fail too, or null when it is about this one request. Other 403s can be a refused photo or prompt. */
export function outageOf(status: number, body: string): Outage | null {
  if (status === 401) return "key";
  if (status === 402) return "credit";
  return status === 403 && SPENT.some((s) => body.includes(s)) ? "limit" : null;
}

/** Dollars left to spend: the limit of the key or the account, whichever is lower. Null when OpenRouter does not tell. */
export async function creditLeft(): Promise<number | null> {
  const get = async (path: string) => {
    const res = await fetch(`https://openrouter.ai/api/v1/${path}`, { headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` }, signal: AbortSignal.timeout(10_000) });
    return res.ok ? ((await res.json()) as { data?: Record<string, unknown> }).data : undefined;
  };
  const [key, credits] = await Promise.all([get("key").catch(() => undefined), get("credits").catch(() => undefined)]);
  const left = [key?.limit_remaining, credits && Number(credits.total_credits) - Number(credits.total_usage)].filter((n) => typeof n === "number" && !Number.isNaN(n)) as number[];
  return left.length ? Math.max(0, Math.min(...left)) : null;
}
