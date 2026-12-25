/** OpenRouter caps the cost of requests running at once, more tightly when credit is low. That 402 passes by itself. */
export function isBusy402(status: number, body: string) {
  return status === 402 && body.includes("in_flight_budget_exhausted");
}

/** How long to wait before trying again, spread out so waiting requests do not collide. */
export function retryDelay(res: Response, attempt: number) {
  const asked = Number(res.headers.get("retry-after")) * 1000;
  return Math.min(20_000, Math.max(asked || 0, 1500 * (attempt + 1))) + Math.random() * 1000;
}
