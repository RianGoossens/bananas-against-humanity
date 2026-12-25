---
name: playtest
description: Test the party game end to end with one big screen and several simulated phones. Use after changing game flow, sockets, uploads or UI, and before saying the game is ready for the party.
---

# Playtest

Use Playwright with one 1920x1080 page for the big screen and at least 4 phone contexts. Use a separate browser context per phone, since the player token is in `localStorage`; mix iPhone and Android sizes. In cloud sessions Chromium is preinstalled; do not run `playwright install`.

Start the server with `MOCK_IMAGES=1` and `DATA_DIR` set to a temporary folder. The mock has a short random delay, stamps the prompt on the image, and fails when the prompt contains `FAIL`.

## Full game

1. Players join with and without a profile picture; the big screen updates live.
2. Play one full round: every player is the judge exactly once.
3. Everyone sees all results without prompts (the mock stamps them on the image, real ones do not), and the gallery works on phone and big screen.
4. The points match the judges' choices, and the podium shows the right order with the rest beneath.
5. Infinite mode continues until the host stops it.

## Things that go wrong at parties

- A phone reloads or goes offline in every phase, then returns to the right screen with its score.
- The judge or a player disappears in each phase; the game goes on without touching the laptop. `FAST=20` makes the waiting times 20 times shorter.
- A generation fails, and the player can try again.
- Double taps on submit or choose count once.
- Someone joins halfway.
- The server restarts mid-turn.
- Long names, emoji, very long prompts, portrait and panorama photos.
- Before the choice, messages to phones do not reveal who made what.

Look at the screenshots of every phase on both screen types; passing assertions do not show an ugly or cut-off layout. Text on the big screen must be readable from the sofa.

Finish with one short game using real generations (4 players is 12 edits, about $0.70). Simulated phones do not cover iOS camera, HEIC or Wi-Fi problems: say so, and ask the user to try one real iPhone and one Android on the actual network.
