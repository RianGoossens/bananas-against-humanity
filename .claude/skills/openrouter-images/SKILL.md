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
  "resolution": "2K",
  "input_references": [
    { "type": "image_url", "image_url": { "url": "data:image/jpeg;base64,..." } }
  ]
}
```

Header: `Authorization: Bearer $OPENROUTER_API_KEY`.

- Dutch prompts work as they are; no translation needed.
- Leave out `aspect_ratio`: the output then has exactly the shape of the input (tested with 0.75, 0.833 and 2.215). Setting it snaps to the nearest supported value: 1:1, 1:4, 1:8, 2:3, 3:2, 3:4, 4:1, 4:3, 4:5, 5:4, 8:1, 9:16, 16:9, 21:9.
- `resolution`: 1K, 2K, 4K or 8K. We use 2K (about 1750x2340, 1.5 to 2.5 MB). Browsers get a 1920 px JPEG version; the full result stays on disk.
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
- A 402 with `metadata.reason` = `in_flight_budget_exhausted` is temporary: too many requests at once for the current credit. Wait for `Retry-After` and retry (`server/openrouter.ts`). Other 402s mean the credit is gone. When the limit of the key itself (or a budget) is spent, the answer is a 403 with `metadata.limit_source` = `openrouter_key_limit`, `openrouter_guardrail_budget` or `openrouter_workspace_budget`; other 403s are about that one request. A higher balance allows more at once.
- We have not seen a content refusal yet, so its shape is unknown. Treat any response without `data[0].b64_json` as a failure and store the body.

## Cost and speed

About $0.06 and 12 to 22 seconds per edit at 2K (1K: $0.043 and 10 seconds). A round with N players needs N x (N - 1) edits: 6 players about $1.80, 8 about $3.40, 12 about $8.

## Handling in the game

- Run a turn's generations in parallel, starting each when its prompt arrives.
- Timeout 120 s. Retry once on 429, 5xx or a network error; never on 400, 401, 403 or a real 402.
- On a final failure, tell the player in Dutch and let them write a new prompt. When the key or credit is the problem (`outageOf`), keep the prompt and try again every 10 s instead.
- Store every attempt with prompt, duration, cost and error.

## Speech

`POST /api/v1/audio/speech` with `model`, `input`, `voice`, `response_format`, and `instructions` for Gemini. Returns raw audio. Voices are set up in `server/voice.ts`. Very short lines sometimes come out garbled: check new clips by transcribing them (`POST /api/v1/audio/transcriptions`, model `elevenlabs/scribe-v3`) and remake the bad ones.

## In a Claude Code cloud session

The proxy adds the real key. Run the server with `OPENROUTER_API_KEY=proxy-injected`; Bun's `fetch` uses the proxy by itself. On the laptop, use the real key in `.env`.

Model details: `GET https://openrouter.ai/api/v1/images/models/google/gemini-nano-banana-3/endpoints`. Docs: https://openrouter.ai/docs/api/api-reference/images/generate-an-image.md
