# Bananen tegen de Mensheid

Nederlandstalig feestspel: iemand kiest een foto, de rest laat AI er iets geks van maken, de jury kiest de winnaar.

## Start

1. Install [Bun](https://bun.sh).
2. `bun install`
3. Copy `.env.example` to `.env` and fill in `OPENROUTER_API_KEY`.
4. `bun start`, then open http://localhost:3000 on the laptop.
5. Phones on the same Wi-Fi scan the QR code.

Players are remembered for next time. The announcer voice is set with `VOICE` in `.env`.

`bun run mock` plays with free fake images. Restarting continues the last game; `NEW_GAME=1 bun start` starts clean. Everything is saved in `data/`.

**Phones cannot connect?** Allow Bun through the laptop's firewall, try the other address in the lobby, or put the laptop and phones on a phone hotspot. Guest Wi-Fi often blocks devices from reaching each other.
