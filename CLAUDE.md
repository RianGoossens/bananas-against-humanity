# Bananas Against Humanity

A Dutch-language party game for a family Christmas party. A laptop shows the shared big screen; everyone plays in their phone browser. Players edit the judge's photo with an AI prompt and the judge picks a favourite.

**Status: nothing is built yet.** This file describes the agreed design. Update it when the code differs.

## Game rules

1. **Lobby.** The laptop shows a QR code and URL. Players enter a name and optionally a profile picture (otherwise show their initial). The laptop shows people joining live. The host sets the number of rounds, or infinite, on the laptop. Minimum 3 players.
2. **A round = every player is the judge once.** So one round with N players has N turns.
3. **A turn:**
   - `photo`: the judge uploads an image or takes one with their camera.
   - `prompting`: everyone else sees it and writes a prompt saying what to change. Generation starts as soon as a player submits.
   - `judging`: once everyone is done, the big screen and all phones show every result with its prompt, in a fullscreen swipeable gallery. The judge picks one favourite on their phone.
   - `result`: the winner is revealed and gets 1 point.
4. **End.** After the last round, or when the host presses stop: a fancy top 3 podium, everyone else listed beneath it.

Defaults chosen by Claude, not specified by the user (easy to change):
- One prompt per turn, no rerolls. A failed or refused generation lets the player try again.
- Results are anonymous and shuffled until the judge has chosen.
- Ties share a rank.
- The host can skip a judge or a player who is stuck or gone, so one flat phone battery never blocks the party.
- Someone who joins mid-game plays from the next turn.

## Stack

- **Bun** for everything: runtime, package manager, bundler and tests. Do not add Node tooling, Fastify, `ws`, Vite, Vitest or dotenv.
- One server process on the laptop using `Bun.serve`: `routes` for pages and uploads, built-in `websocket` for live state. Bun loads `.env` itself.
- TypeScript and React, bundled by Bun through HTML imports. Two views: `/` for the big screen, `/speel` for phones.
- `qrcode` for the join code. No `sharp`: phones resize photos before upload, and the server only checks type and size.
- No database: files on disk.

Commands (once the code exists): `bun install`, `bun run dev`, `bun start`, `bun test`.

Planned layout: `server/`, `client/`, `shared/` (types for state and messages), `data/` (gitignored).

## Architecture rules

- **The server owns all game state.** Clients send intents and render the state they receive. Keep the game logic a pure state machine, separate from sockets and disk, so it can be unit tested.
- **Never send secrets to clients**: not the API key, nor who made which result before the judge has chosen.
- **Reconnecting must work.** Phones lock, switch apps and drop Wi-Fi constantly. Keep a player token in `localStorage`; on reconnect send the full current state. A server restart should restore the game from disk.
- **Validate that the sender may do the action**: only the judge picks, only in the right phase.

## Phone gotchas

- Phones open `http://<laptop-LAN-IP>:3000`, which is not a secure context, so `getUserMedia` does not work. Use `<input type="file" accept="image/*">` for upload, and one with `capture` for the camera.
- iPhone photos can be HEIC, which the server does not decode. Resize in the browser through a canvas to JPEG, max 1536 px on the long side, before upload.
- Font size at least 16 px in inputs, otherwise iOS zooms in. Use `100dvh` and safe-area insets.
- Bind the server to `0.0.0.0`, otherwise phones cannot reach it. The laptop's firewall may ask for permission the first time.
- The QR code must hold the LAN address, never `localhost`. Laptops can have several interfaces, so let the host choose.
- Guest Wi-Fi often isolates devices from each other. The fallback is a phone hotspot or a tunnel.

## Storage

Everything is kept for later debugging, including failures. See the `debug-game` skill for the layout. These are private family photos: never commit `data/`, never upload it anywhere except the image to be edited to OpenRouter.

## Conventions

- All text players see is Dutch; see the `dutch-copy` skill. Code, comments and commits are in English.
- The key lives in `.env` as `OPENROUTER_API_KEY`, read only by the server. Never log or commit it.
- Develop with `MOCK_IMAGES=1`. Real generations cost money.
- Keep it simple: this runs for one evening on one laptop. Reliability during the party beats features.

## Skills

- `openrouter-images`: image editing API, verified request and response.
- `playtest`: check the game with simulated phones.
- `debug-game`: stored data layout and how to investigate a game.
- `dutch-copy`: tone and vocabulary for the interface.
