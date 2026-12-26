---
name: debug-game
description: Where games are stored and how to investigate them. Use when something went wrong in a played game, when looking up prompts, images, errors or costs, or when changing how data is saved.
---

# Stored games

Layout (written by `server/store.ts` and `server/index.ts`):

```
data/accounts.json             everyone who ever played; delete an entry (server stopped) to forget someone
data/avatars/<playerId>-<version>.jpg
data/voice/<voice>/            spoken names
data/games/<YYYY-MM-DD_HHmmss>-<id>/
  game.json        latest full state, used to restore after a restart
  events.jsonl     append-only log, one JSON object per line
  chat/<chatId>.wav              chat message as read aloud; the text is in events.jsonl
  avatars/<playerId>-<version>-original.<ext>   untouched profile picture
  photos/                        everyone's collection; who owns what and what was used is in game.json
    <photoId>.jpg               2048 px version, sent to the model
    <photoId>-thumb.jpg         small version for the owner's overview
    <photoId>-original.<ext>    untouched file from the phone
  turns/<001>/                   the photo played is `photo` of the turn in game.json (older games: photo.jpg here; in a Kettingspel from round 2 the `-web.jpg` that won earlier)
    <playerId>-<attempt>.jpg    full 2K result
    <playerId>-<attempt>-web.jpg   version shown in browsers
    <playerId>-<attempt>.json
```

- `events.jsonl`: `{ "t": ISO time, "type": ..., "turn": ..., "playerId": ..., ... }` for joins, reconnects, disconnects, phase changes, submissions, generation start, success and failure, choices, skips and score changes.
- The attempt JSON has: prompt, model, resolution, total cost, and `tries` with start time, duration, HTTP status, cost and error body.
- Write `game.json` to a temporary file and rename it, so a crash cannot leave it half written.
- Never store the API key, base64 image data or `image_edit_details` in JSON.
- Nothing is deleted automatically.

# Investigating

1. Find the game folder by date and read `events.jsonl` in order around the problem. Trust it over `game.json`, which only shows the end state.
2. For a bad image, compare the photo of the turn, the prompt and the result.
3. Reproduce game-flow bugs as a state machine test from the events.

```bash
G=$(ls -d data/games/* | tail -1)
jq -c 'select(.type | test("fail|error"))' "$G/events.jsonl"
jq -s 'map(.cost // 0) | add' "$G"/turns/*/*.json    # total cost in USD
```

These are private family photos. Read only what the question needs, do not modify the originals, and do not commit or upload them.
