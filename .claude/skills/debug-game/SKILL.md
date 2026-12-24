---
name: debug-game
description: Where games are stored and how to investigate them. Use when something went wrong in a played game, when looking up prompts, images, errors or costs, or when changing how data is saved.
---

# Stored games

Planned layout (keep this file in sync with the code):

```
data/games/<YYYY-MM-DD_HHmm>-<id>/
  game.json        latest full state, used to restore after a restart
  events.jsonl     append-only log, one JSON object per line
  avatars/<playerId>.jpg
  turns/<001>/
    original.jpg
    <playerId>-<attempt>.jpg
    <playerId>-<attempt>.json
```

- `events.jsonl`: `{ "t": ISO time, "type": ..., "turn": ..., "playerId": ..., ... }` for joins, reconnects, disconnects, phase changes, submissions, generation start, success and failure, choices, skips and score changes.
- The attempt JSON has: prompt, model, resolution, start time, duration, HTTP status, cost, and the error body if it failed.
- Write `game.json` to a temporary file and rename it, so a crash cannot leave it half written.
- Never store the API key, base64 image data or `image_edit_details` in JSON.
- Nothing is deleted automatically.

# Investigating

1. Find the game folder by date and read `events.jsonl` in order around the problem. Trust it over `game.json`, which only shows the end state.
2. For a bad image, compare `original.jpg`, the prompt and the result.
3. Reproduce game-flow bugs as a state machine test from the events.

```bash
G=$(ls -d data/games/* | tail -1)
jq -c 'select(.type | test("fail|error"))' "$G/events.jsonl"
jq -s 'map(.cost // 0) | add' "$G"/turns/*/*.json    # total cost in USD
```

These are private family photos. Read only what the question needs, do not modify the originals, and do not commit or upload them.
