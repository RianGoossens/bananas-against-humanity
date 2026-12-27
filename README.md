# Bananen tegen de Mensheid

Nederlandstalig feestspel: iemand kiest een foto, de rest laat AI er iets geks van maken, de jury kiest de winnaar.

## Start

Download the newest [release](https://github.com/RianGoossens/bananas-against-humanity/releases/latest), unpack it and run this in the folder. When you update, copy `data/` and `.env` from the old folder.

```
./run.sh
```

It installs what is missing, asks for your [OpenRouter key](https://openrouter.ai/keys) the first time, opens the firewall, keeps the laptop awake and opens the big screen. Phones on the same Wi-Fi scan the QR code. Made for Linux; elsewhere: install [Bun](https://bun.sh), run `bun install`, copy `.env.example` to `.env`, fill in the key and run `bun start`.

Players are remembered for next time. The announcer voice is set with `VOICE` in `.env`.

`./run.sh mock` plays with free fake images. On a restart it asks whether to continue the last game. Everything is saved in `data/`.

**Phones cannot connect?** Allow Bun through the laptop's firewall, try the other address in the lobby, or put the laptop and phones on a phone hotspot. Guest Wi-Fi often blocks devices from reaching each other.

## Development

The audio is in [Git LFS](https://git-lfs.com): install `git-lfs` and run `git lfs install` once before cloning. To publish a release, push a tag: `git tag v1.0.0 && git push origin v1.0.0`.
