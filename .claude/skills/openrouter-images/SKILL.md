---
name: openrouter-images
description: How to edit images with Nano Banana 3 through OpenRouter in this project. Use when writing, changing or debugging image generation, API errors, cost, speed or model settings.
---

# Image editing through OpenRouter

Verified with real calls on 2026-12-24.

- Model: `google/gemini-nano-banana-3`
- Endpoint: `POST https://openrouter.ai/api/v1/images` (the dedicated image endpoint, not chat completions)

## Request

```json
{
  "model": "google/gemini-nano-banana-3",
  "prompt": "Geef de hond een kerstmuts",
  "resolution": "1K",
  "input_references": [
    { "type": "image_url", "image_url": { "url": "data:image/jpeg;base64,..." } }
  ]
}
```

Header: `Authorization: Bearer $OPENROUTER_API_KEY`.

- Dutch prompts work as they are; no translation needed.
- Leaving out `aspect_ratio` kept the 4:3 input shape in our test. Supported values: 1:1, 1:4, 1:8, 2:3, 3:2, 3:4, 4:1, 4:3, 4:5, 5:4, 8:1, 9:16, 16:9, 21:9.
- `resolution`: 1K, 2K, 4K or 8K. Use 1K: 4:3 gives 1152x864, enough for the gallery.
- `n` is always 1. No streaming.

## Response

```json
{
  "data": [{ "b64_json": "...", "media_type": "image/jpeg", "image_edit_details": [] }],
  "usage": { "cost": 0.0431835, "total_tokens": 3309 }
}
```

- Use `media_type` for the file extension; do not assume PNG.
- `image_edit_details` is over 1 MB of opaque state for follow-up edits. Drop it; do not store or log it.
- Errors look like `{ "error": { "code": 429, "message": "..." } }`. Documented codes: 400, 401, 402 (no credit), 403, 404, 413, 429, 500, 502, 524, 529.
- We have not seen a content refusal yet, so its shape is unknown. Treat any response without `data[0].b64_json` as a failure and store the body.

## Cost and speed

About $0.043 and 10 seconds per edit at 1K (two calls measured). A round with N players needs N x (N - 1) edits: 6 players about $1.30, 8 players about $2.40.

## Handling in the game

- Run a turn's generations in parallel, starting each when its prompt arrives.
- Timeout 90 s. Retry once on 429, 5xx or a network error; never on 400, 401, 402 or 403.
- On a final failure, tell the player in Dutch and let them write a new prompt. On 401 or 402, also warn on the big screen, since every later call will fail too.
- Store every attempt with prompt, duration, cost and error.

## In a Claude Code cloud session

The proxy adds the real key. Run the server with `OPENROUTER_API_KEY=proxy-injected`; Bun's `fetch` uses the proxy by itself. On the laptop, use the real key in `.env`.

Model details: `GET https://openrouter.ai/api/v1/images/models/google/gemini-nano-banana-3/endpoints`. Docs: https://openrouter.ai/docs/api/api-reference/images/generate-an-image.md
