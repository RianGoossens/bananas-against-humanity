# Bananas Against Humanity

A Dutch-language party game, shown to players as "Bananen tegen de Mensheid", for a family Christmas party. A laptop shows the shared big screen; everyone plays in their phone browser. Players edit the judge's photo with an AI prompt and the judge picks a favourite.

**Status: built and playable.** Keep this file in sync with the code.

## Game rules

1. **Lobby.** The laptop shows a QR code and URL. Players enter a name and optionally a profile picture (otherwise show their initial). The laptop shows people joining live. The host sets the number of rounds, or infinite, on the laptop; phones see it live. The host also chooses the game: "Klassiek" or "Kettingspel" (`mode`: `classic` or `chain`). Everyone chooses several photos ahead: at least one per round, or any number in an infinite game. The laptop shows who still needs photos, but the host can start anyway. The host also sets the time to write a prompt (`promptSeconds`): 1, 2 (default) or 3 minutes, or none. Two players is the technical minimum. Do not add other limits on players or rounds.
   - **Kettingspel:** everyone chooses one photo. In round 1 it is played as usual; from then on each judge gets the winner of their own previous turn. The compare button then says "Vorige". A turn without a winner is played again with the same photo. If every edit failed, the judge falls back to their last winner, or chooses a new photo when they have none.
2. **A round = every player is the judge once.** So one round with N players has N turns.
3. **A turn:**
   - (Klassiek) The game plays a random unused photo from the judge's own collection and goes straight to `prompting`. A photo is never used twice in one game, and the same file is refused per player; a new game allows played ones again. Only the owner sees their collection.
   - The announcer calls the judge by name in every turn, also when no photo has to be chosen.
   - `photo`: only when the judge has no photos left. They choose one or more, or use the camera; one is played and the rest is kept.
   - Photos can be added while waiting, from the gallery or with the camera: always in an infinite game, otherwise only when someone has too few. Unused ones move to the next game with "Nog een keer!".
   - `prompting`: everyone else sees it and writes a prompt saying what to change. Generation starts as soon as a player submits.
   - When the time is up, phones send whatever is typed. The game goes on without those who wrote nothing, but always waits for images being made. A failed image gives that player 45 s for another try. When nobody has an image, the clock starts again. After an outage too.
   - `judging`: once everyone is done, the big screen and all phones show every result in a fullscreen swipeable gallery. The judge picks one favourite on their phone.
   - `result`: the winner is revealed and gets 1 point.
   - The big screen starts with the first result fullscreen and follows the judge, so every result gets the whole screen.
   - From judging until the next turn, everyone but the judge can like results, but not their own. Makers and like counts stay hidden until the judge has chosen.
   - Waiting players (lobby, `photo`, `prompting`) can play on the big screen: emoji buttons, a drawing pad with their profile picture as the cursor, and a chat (`client/toys.tsx`). The server only passes this on to the big screens, with a limit per phone. Drawings and emoji are never stored; chat is.
   - A chat message pops up on the big screen with the sender's profile picture and is read aloud by a random Flemish voice (`CHAT_VOICES` in `server/voice.ts`). The clip is made when the big screen with sound asks for it, about 2 s, and never holds up the announcer.
4. **Standings.** After every full round except the last: `standings` shows the scores so far on the laptop and phones.
5. **End.** After the last round, or when the host presses stop: a fancy top 3 podium, everyone else listed beneath it. Then the player with the most likes over the whole game gets the "Publieksprijs", shown with their three most liked photos: honour only, no points; ties share it. The big screen ends with a slideshow of every result in random order, which repeats until a new game.

Defaults chosen by Claude, not specified by the user (easy to change):
- Asked for by the user: prompts are private. Only the writer sees their own, while waiting; nobody else gets them, also not after the choice or at the end. The server does not send them. They stay in `data/`.
- Out of credit (`Outage`, `server/openrouter.ts`): the prompt is kept and tried again every 10 s, so the game goes on after topping up. The laptop and phones say so, and the jury can vote to skip the turn. The laptop and leader are warned earlier when the credit is less than the rest of the game needs (about $0.07 per image).
- One prompt per turn, no rerolls. A failed or refused generation lets the player try again.
- Results are anonymous and shuffled until the judge has chosen.
- Ties share a rank.
- **Spelleider** (`client/admin.tsx`): the first player to join, until the laptop or the leader chooses someone else. Their phone can do all host actions, move on at any moment (`goOn`), silence players (no drawing, chat or emoji; lasts until switched on again, also in the next game), and operate the big screen (`remote`: sound, and what it shows at the end). Only the leader starts while photos are missing; the laptop can when the leader is not connected.
- After Start nobody needs the laptop (`server/flow.ts`). Its menu is only a backup.
  - Someone gone for 60 s is left out: another judge is chosen, or the finished images go on. Players who are away are called as judge last, and get 60 s to return. A judge who was skipped gets one more chance at the end of the round. If the judge leaves while choosing, the likes decide. They can come back at any time.
  - After 60 s in a phase, a majority of the others can vote to stop waiting for someone who is still connected.
  - With a timer, that vote only opens when the time is up.
  - The result goes on when everyone taps "Verder", or after 40 s; the laptop and phones show who has not tapped yet; the standings after 20 s. In an infinite game a majority can vote to stop.
  - When nobody is connected, the game pauses. After that everyone again gets 60 s to come back.
  - If the judge is already gone when judging starts, the others still get 60 s to like.
- Someone who joins mid-game plays from the next turn.

## Stack

- **Bun** for everything: runtime, package manager, bundler and tests. Do not add Node tooling, Fastify, `ws`, Vite, Vitest or dotenv.
- One server process on the laptop using `Bun.serve`: `routes` for pages and uploads, built-in `websocket` for live state. Bun loads `.env` itself.
- TypeScript and React, bundled by Bun through HTML imports. Two views: `/` for the big screen, `/speel` for phones.
- `qrcode` for the join code. `sharp` makes the small JPEG versions of results.
- No database: files on disk.
- Audio is in Git LFS. Users get a release: `.github/workflows/release.yml` builds the zip, plays a turn with it on Linux, Mac and Windows (`scripts/smoke.ts`), and publishes it from the "Run workflow" button or for a `v*` tag. Every release needs a section in `CHANGELOG.md` with the version as its title, written for players; it becomes the release notes, and the workflow fails without it. Show new features with screenshots in `docs/changelog/<version>/`, linked by their full `raw.githubusercontent.com` address on `main`, because relative links do not work on the release page. The repo is public: only use made-up names and generated photos. New files for developers only need `export-ignore` in `.gitattributes`.

`./run.sh` is what the user starts on the laptop (CachyOS): checks, key, firewall, keep awake, restart after a crash. `./run.sh mock` is free. It also runs on Mac, so keep it working in bash 3.2. Windows uses `run.cmd`, which starts `run.ps1` (plain ASCII, PowerShell 5.1). Keep the two in step.

Commands: `bun install`, `bun start`, `bun run mock` (free fake images), `bun run dev` (reloads), `bun test`, `bun run typecheck`. `NEW_GAME=1 bun start` ignores the saved game; `PUBLIC_URL` sets a tunnel address for the QR code.

Layout: `server/game.ts` (pure rules), `server/index.ts` (HTTP, sockets), `server/images.ts`, `server/store.ts`; `client/screen.tsx` (laptop, `index.html`), `client/phone.tsx` (`speel.html`, without the sound code), `client/net.ts`, `client/camera.ts` (phones whose camera closes the page), `client/sounds.ts` (synthesised effects, laptop only), `client/announcer.ts` (voice clips), `client/particles.ts` (canvas engine), `client/effects.ts` (when they fire), `client/toys.tsx` (playing while waiting), `client/admin.tsx` (the leader's panel); `server/accounts.ts`, `server/voice.ts`; `assets/voice/` (committed lines); `shared/types.ts`; `data/` (gitignored).

## Architecture rules

- **The server owns all game state.** Clients send intents and render the state they receive. Keep the game logic a pure state machine, separate from sockets and disk, so it can be unit tested.
- **Never send secrets to clients**: not the API key, nor who made which result before the judge has chosen, nor ever the prompts of others.
- **Reconnecting must work.** Phones lock, switch apps and drop Wi-Fi constantly. Keep a player token in `localStorage`; on reconnect send the full current state. A server restart should restore the game from disk.
- **Only the laptop is the host**: this needs a loopback connection to `localhost`. Other devices opening `/` go to `/speel`. Host actions are also open to one player, the leader ("spelleider", `adminId`).
- **Validate that the sender may do the action**: only the judge picks, only in the right phase.

## Accounts and announcer

- Players are remembered in `data/accounts.json`. A returning phone gets one button; another phone can pick a name from the list. There is no password, on purpose: this is a family game. An account that is connected cannot be taken.
- The announcer joins fixed clips (`shared/phrases.ts`, `assets/voice/<voice>/`) with a clip of the player's name. `bun run voice` makes missing lines. Name clips are made once, when someone joins, and kept in `data/voice/`. The game never waits for the voice: no clip, no line. With several big screens open, only the last one with sound plays it; the server mutes the others.
- `VOICE` in `.env` picks the voice. Default: `vlaamsevrouw` (Gemini, Aoede).

## Phone gotchas

- Phones open `http://<laptop-LAN-IP>:3000`, which is not a secure context, so `getUserMedia` does not work. Use `<input type="file" accept="image/*">` for upload, and one with `capture` for the camera.
- Some Android phones close the page while the camera app is open, which loses the photo. `client/camera.ts` notices this after the reload; that phone then gets only the gallery button and a tip to use its own camera app. Name drafts survive the reload.
- iPhone photos can be HEIC, which the server does not decode. Resize in the browser through a canvas to JPEG, max 2048 px on the long side, before upload. The untouched original follows in the background and is only stored.
- Font size at least 16 px in inputs, otherwise iOS zooms in. Use `100dvh` and safe-area insets.
- Bind the server to `0.0.0.0`, otherwise phones cannot reach it. The laptop's firewall may ask for permission the first time.
- The QR code must hold the LAN address, never `localhost`. Laptops can have several interfaces, so let the host choose.
- Guest Wi-Fi often isolates devices from each other. The fallback is a phone hotspot or a tunnel.

## Storage

Everything is kept for later debugging, including failures. See the `debug-game` skill for the layout. These are private family photos: never commit `data/`, never upload it anywhere except the image to be edited and the names and chat messages to be spoken, all to OpenRouter.

## Conventions

- All text players see is Dutch; see the `dutch-copy` skill. Code, comments and commits are in English.
- The key lives in `.env` as `OPENROUTER_API_KEY`, read only by the server. Never log or commit it.
- Develop with `MOCK_IMAGES=1`. Real generations cost money.
- Players have little tech experience: one obvious action per screen, big buttons, icons, very little text.
- Keep it simple: this runs for one evening on one laptop. Reliability during the party beats features.

## Skills

- `openrouter-images`: image editing API, verified request and response.
- `playtest`: check the game with simulated phones.
- `debug-game`: stored data layout and how to investigate a game.
- `dutch-copy`: tone and vocabulary for the interface.
